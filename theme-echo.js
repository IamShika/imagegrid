// ============================================================
//  OVERDRIVEN THEME 4: ECHO
//  A film of 8.4 seconds, then a page. The idea: a computer reads everything as text, also photos.
//  So every photo is first made of letters, and then turns into the real picture.
//
//  THE FILM   1 "@echo off": a small cursor types in a terminal and finds a locked gallery
//             2 a grid floor and a giant wall of letters: the customer's own photos, locked with chains and tape
//             3 close along the chain. The cursor sits down on the lock and types
//             4 "@echo on": the word opens the lock. Light leaks in, the letters flip over into photos, the title pours in as chrome
//  Until then the world is black and white. Only the cursor has a color.
//  The small hooded figure who carries the cursor like a lantern is Claude, who made this theme. It is made of nothing but text.
//  The wall is the real page. It lands exactly where the page is, so nobody sees where the film ends.
//
//  THE PARTS OF THIS FILE
//    1. HELPERS        small math and graphics functions (the same as in the other themes)
//    2. THE THINGS     letters, grid, light leaks, chrome, tape, terminal, and the lens (motion blur and glow)
//    3. THE FILM       where the camera is, and what happens when
//    4. THE CLOCKWORK  60 times a second: move everything a little, draw it
//  app.js calls: start() -> intro() -> watch(row) for every row of photos.
// ============================================================
(() => {
  const $ = (id) => document.getElementById(id);
  const calm = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;   // "reduce motion" is on
  const small = Math.min(innerWidth, innerHeight) < 700;
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const mix = (a, b, k) => a + (b - a) * k;
  const smooth = (a, b, v) => { const k = clamp((v - a) / (b - a), 0, 1); return k * k * k * (k * (k * 6 - 15) + 10); };
  // "Random" numbers that are the same every time
  const fixed = (i, k) => { const v = Math.sin(i * 127.1 + k * 311.7) * 43758.5453; return v - Math.floor(v); };

  // ============================================================
  //  Small math helpers for 3D (a matrix is 16 numbers that move, turn and scale things)
  // ============================================================
  const norm = (v) => { const l = Math.hypot(...v) || 1; return v.map((c) => c / l); };
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  function times(a, b) {
    const o = new Array(16);
    for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) { let s = 0; for (let i = 0; i < 4; i++) s += a[i * 4 + r] * b[c * 4 + i]; o[c * 4 + r] = s; }
    return o;
  }
  const move = (x, y, z) => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1];
  const size3 = (x, y, z) => [x, 0, 0, 0, 0, y, 0, 0, 0, 0, z, 0, 0, 0, 0, 1];
  const turnX = (t) => { const c = Math.cos(t), s = Math.sin(t); return [1, 0, 0, 0, 0, c, s, 0, 0, -s, c, 0, 0, 0, 0, 1]; };
  const turnY = (t) => { const c = Math.cos(t), s = Math.sin(t); return [c, 0, -s, 0, 0, 1, 0, 0, s, 0, c, 0, 0, 0, 0, 1]; };
  const turnZ = (t) => { const c = Math.cos(t), s = Math.sin(t); return [c, s, 0, 0, -s, c, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]; };
  const chain = (...m) => m.reduce(times);

  // ============================================================
  //  Small WebGL helpers
  // ============================================================
  function program(gl, names, vs, fs) {
    const p = gl.createProgram();
    [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]].forEach(([type, src]) => {
      const s = gl.createShader(type);
      gl.shaderSource(s, '#extension GL_OES_standard_derivatives : enable\nprecision highp float;\n' + src); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error('shader: ' + gl.getShaderInfoLog(s));
      gl.attachShader(p, s);
    });
    names.forEach((n, i) => gl.bindAttribLocation(p, i, n));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error('link: ' + gl.getProgramInfoLog(p));
    const u = {};
    const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
    for (let i = 0; i < n; i++) { const name = gl.getActiveUniform(p, i).name; u[name.replace('[0]', '')] = gl.getUniformLocation(p, name); }
    return { p, u };
  }
  // points = a long list of numbers, sizes = how many numbers belong to each input of the shader
  function mesh(gl, sizes, points, index) {
    const m = { sizes, stride: sizes.reduce((a, b) => a + b, 0), buf: gl.createBuffer() };
    gl.bindBuffer(gl.ARRAY_BUFFER, m.buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(points), gl.STATIC_DRAW);
    m.n = points.length / m.stride;
    if (index) {
      m.ibuf = gl.createBuffer(); m.n = index.length;
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, m.ibuf);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(index), gl.STATIC_DRAW);
    }
    return m;
  }
  let inputsOn = 0;
  function draw(gl, m) {
    gl.bindBuffer(gl.ARRAY_BUFFER, m.buf);
    let off = 0;
    m.sizes.forEach((s, i) => { if (i >= inputsOn) gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, s, gl.FLOAT, false, m.stride * 4, off * 4); off += s; });
    for (let i = m.sizes.length; i < inputsOn; i++) gl.disableVertexAttribArray(i);
    inputsOn = m.sizes.length;
    if (m.ibuf) { gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, m.ibuf); gl.drawElements(gl.TRIANGLES, m.n, gl.UNSIGNED_SHORT, 0); } else gl.drawArrays(gl.TRIANGLES, 0, m.n);
  }
  // A net of w x h little squares. at(x, y) gives the numbers for one corner (x and y go from 0 to 1)
  function grid(gl, sizes, w, h, at) {
    const p = [], idx = [];
    for (let y = 0; y <= h; y++) for (let x = 0; x <= w; x++) p.push(...at(x / w, y / h));
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const a = y * (w + 1) + x, b = a + 1, c = a + w + 1, d = c + 1; idx.push(a, b, c, c, b, d); }
    return mesh(gl, sizes, p, idx);
  }
  function texture(gl, src, w, h) {
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    if (w) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, src);
    else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    const sharp = gl.getExtension('EXT_texture_filter_anisotropic');
    if (sharp) gl.texParameterf(gl.TEXTURE_2D, sharp.TEXTURE_MAX_ANISOTROPY_EXT, small ? 4 : 8);
    return t;
  }
  // An invisible picture we can draw into
  function target(gl, w, h) {
    const t = { w, h, f: gl.createFramebuffer(), t: gl.createTexture() };
    gl.bindTexture(gl.TEXTURE_2D, t.t);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    [[gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_MIN_FILTER, gl.LINEAR]].forEach(([k, v]) => gl.texParameteri(gl.TEXTURE_2D, k, v));
    gl.bindFramebuffer(gl.FRAMEBUFFER, t.f);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t.t, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return t;
  }


  // ============================================================
  //  Calculated pictures: soft clouds, and the 64 letters
  // ============================================================
  function cloudPicture(n) {
    const out = new Uint8Array(n * n * 4), soft = new Float32Array(n * n);
    [[8, .5], [16, .25], [32, .125], [64, .0725], [128, .0525]].forEach(([cells, much], o) => {
      const v = Array.from({ length: cells * cells }, (_, i) => fixed(i, o + 1)), step = cells / n;
      const col = Array.from({ length: n }, (_, x) => { const g = x * step, i = Math.floor(g), f = g - i; return [i, (i + 1) % cells, f * f * (3 - 2 * f)]; });
      for (let y = 0; y < n; y++) {
        const [y0, y1, fy] = col[y];
        for (let x = 0; x < n; x++) {
          const [x0, x1, fx] = col[x], a = v[y0 * cells + x0], b = v[y0 * cells + x1], c = v[y1 * cells + x0], d = v[y1 * cells + x1];
          soft[y * n + x] += (a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy) * much;
        }
      }
    });
    for (let i = 0; i < n * n; i++) { out[i * 4] = clamp((soft[i] - .5) * 1.7 + .5, 0, 1) * 255; out[i * 4 + 1] = out[i * 4 + 2] = out[i * 4 + 3] = Math.random() * 255; }
    return out;
  }
  // 64 letters in 8 rows, sorted from "almost nothing" to "almost full". A dark spot in a photo gets a dot, a bright one gets an @.
  // Red = the sharp letter, green = its soft glow
  const LETTERS = ' .`\'-,:_~;"!^|/\\()<>[]{}=+*?i1lrtfjcsvxzynueoaJ7LTCYFV0ZUXSPA#KEHDR8BN%M&W$@';
  function letterPicture() {
    const one = document.createElement('canvas'); one.width = one.height = 64;
    const o = one.getContext('2d', { willReadFrequently: true });
    const paint = (x, ch, color) => { x.save(); x.scale(1.72, 1); x.font = '66px EchoMono, monospace'; x.textAlign = 'center'; x.textBaseline = 'alphabetic'; x.fillStyle = color; x.fillText(ch, 32 / 1.72, 51); x.restore(); };
    const list = [...LETTERS].map((ch) => {
      o.clearRect(0, 0, 64, 64); paint(o, ch, '#fff');
      const d = o.getImageData(0, 0, 64, 64).data; let n = 0; for (let i = 3; i < d.length; i += 4) n += d[i];
      return [n, ch];
    }).sort((a, b) => a[0] - b[0]);
    const pick = Array.from({ length: 64 }, (_, i) => list[Math.round(i * (list.length - 1) / 63)][1]);
    const c = document.createElement('canvas'); c.width = c.height = 512;
    const x = c.getContext('2d'); x.fillStyle = '#000'; x.fillRect(0, 0, 512, 512); x.globalCompositeOperation = 'lighter';
    pick.forEach((ch, i) => {
      x.save(); x.beginPath(); x.rect((i % 8) * 64, (i >> 3) * 64, 64, 64); x.clip(); x.translate((i % 8) * 64, (i >> 3) * 64);
      paint(x, ch, '#f00');
      x.shadowColor = '#0f0'; x.shadowBlur = 16; x.shadowOffsetX = 2000; x.translate(-2000, 0); paint(x, ch, '#0f0'); x.restore();
    });
    return c;
  }

  // ============================================================
  //  THE THINGS. Every shader is a tiny program that runs on the graphics chip, once for every dot
  // ============================================================
  const FLOOR = -1.22;                                   // how deep the grid floor lies under the page (the screen goes from -1 to 1)
  const LEAK = `
    uniform sampler2D nz; uniform float time, wide, leak;
    vec3 spectrum(float h){ return smoothstep(0.,1.,clamp(vec3(abs(h*6.-3.)-1.,2.-abs(h*6.-2.),2.-abs(h*6.-4.)),0.,1.)); }
    // light that gets into an old camera: a warm burn in one corner, blue in the other, and a thin rainbow across
    vec3 leaks(vec2 v){
      vec2 q=vec2(v.x*min(wide,1.3)/max(wide,.62),v.y), w=vec2(v.x*wide,v.y);
      float n=texture2D(nz,w*.085+vec2(time*.009,-time*.006)).r, n2=texture2D(nz,w*.19-vec2(time*.008,0.)+.4).r;
      float a=smoothstep(.36,1.50,dot(q,vec2(.62,-.78))+(n-.5)*1.3), b=smoothstep(.52,1.75,dot(q,vec2(.70,.71))+(n2-.5)*1.1), d=smoothstep(.62,1.8,dot(q,vec2(-.86,-.5))+(n-.5)*1.1);
      vec3 c=mix(vec3(.62,.0,.08),vec3(1.,.30,.05),a)*a+vec3(1.,.72,.45)*a*a*a*.9;
      c+=mix(vec3(.10,.05,.62),vec3(.22,.62,1.),b)*b+vec3(.70,.90,1.)*b*b*b*.7;
      c+=vec3(.42,.06,.75)*d*.7;
      float s=dot(w,vec2(.60,.80))-.10+.22*sin(time*.07)+(n-.5)*.10, h=(s+.17)/.34, along=dot(w,vec2(.80,-.60));
      c+=spectrum(clamp(1.-h,0.,1.))*smoothstep(0.,.18,h)*smoothstep(1.,.82,h)*smoothstep(-.1,1.5,-along+(n2-.5)*2.2)*.26;
      return c*leak;
    }`;

  // ---------- the room: black, a grid below and above, light leaks, and a field of letters that wakes up where you touch ----------
  const ROOM_VS = 'attribute vec2 a; varying vec2 v; void main(){ v=a*2.-1.; gl_Position=vec4(v,.9999,1.); }';
  const LEAK_FS = LEAK + 'varying vec2 v; void main(){ gl_FragColor=vec4(sqrt(leaks(v)*.5),1.); }';      // soft light needs no detail: painted once in a tiny picture, then only looked up
  const ROOM_FS = `
    uniform sampler2D nz, burnt; uniform float time, wide, leak; vec3 leaks(vec2 p){ vec3 c=texture2D(burnt,p*.5+.5).rgb; return c*c*2.; }
    uniform vec3 eye, R, U, F, glowAt; uniform vec2 lens, px; uniform sampler2D letters; uniform float travel, speed, power, cell, wash; uniform vec3 taps[6]; uniform vec3 me; varying vec2 v;
    float net(vec2 p, float blur, out float glow){
      vec2 f=fwidth(p); f.y+=blur; vec2 d=abs(fract(p-.5)-.5), l=1.-smoothstep(vec2(.6),vec2(1.7),d/max(f,.0001)); l*=vec2(1.)/(1.+blur*3.)*(1.-smoothstep(.30,.80,f));
      vec2 g=exp(-d*11.)*(1.-smoothstep(.20,.70,f)); glow=max(g.x,g.y); return max(l.x,l.y);
    }
    void main(){
      vec3 d=normalize(F+R*v.x*lens.x+U*v.y*lens.y), c=vec3(.0065,.0070,.0095); vec3 burn=leaks(v);
      // the grid. Scrolling the page = flying forwards over it
      float up=step(0.,d.y), t=(mix(${FLOOR.toFixed(2)},1.72,up)-eye.y)/(abs(d.y)<.0008?.0008:d.y);
      if (t>0. && t<60.) {
        vec3 p=eye+d*t; float glow, far=exp(-t*.115), l=net(vec2(p.x,p.z-travel)/.34,speed,glow);
        vec3 tint=mix(vec3(.60,.64,.76),vec3(.45,.40,.95),smoothstep(3.,14.,t))+burn*1.4;
        c+=(l*.62+glow*.085)*tint*far*power*mix(1.,.42,up);
        c+=glowAt*exp(-abs(p.z)*1.15)*exp(-abs(p.x)*.35)*(.10+.5*l)*wash*(1.-up);                 // the wall shines on the floor
      }
      c+=vec3(.10,.085,.30)*exp(-abs(d.y)*13.)*power*.55;                                          // haze at the horizon
      // the letters. Each one is as bright as the light behind it
      vec2 s=(v*.5+.5)*px, id=floor(s/vec2(cell*.60,cell)), m=(id+.5)*vec2(cell*.60,cell)/px*2.-1.;
      float patch1=smoothstep(.50,.80,texture2D(nz,id*.0115+vec2(time*.004,time*.010)).r), seed=fract(sin(dot(id,vec2(12.98,78.23)))*43758.5);
      vec3 under=leaks(m); float lum=dot(under,vec3(.45,.40,.30))*patch1*1.5+patch1*.05*leak;
      vec2 k=(m-me.xy)*vec2(wide,1.); lum+=exp(-dot(k,k)*16.)*me.z*(.35+.5*seed);
      for (int i=0;i<6;i++) { vec3 o=taps[i]; if (o.z>2.4) continue; float r=length((m-o.xy)*vec2(wide,1.)), e=o.z*1.05; lum+=exp(-(r-e)*(r-e)*90.)*exp(-o.z*1.7)*(.45+.7*seed); }
      if (lum>.02) {
        float g=floor(clamp(lum+.18*(fract(seed*7.+floor(time*(2.+4.*seed))*.37)-.5),0.,1.)*63.), y=floor(g/8.);
        vec2 q=fract(s/vec2(cell*.60,cell)), uv=(vec2(mod(g,8.),y)+clamp(vec2(q.x,1.-q.y),.02,.98))/8.; vec4 a=texture2D(letters,uv,-1.);
        c+=(a.r*.95+a.g*.22)*(under*1.4+mix(vec3(.62,.66,.78),vec3(1.,.55,.38),clamp(me.z*exp(-dot(k,k)*16.),0.,1.))*.75)*clamp(lum*1.7,0.,1.);
      }
      c=c*(1.-.30*burn)+burn*.92;
      vec2 e=v*v; c*=1.-.20*e.x*e.y; c+=(texture2D(nz,s/512.).g-.5)*.022;
      gl_FragColor=vec4(c,1.);
    }`;

  // ---------- the wall: thousands of small flaps. A letter on the front, a piece of the photo on the back ----------
  const FLAP_VS = `
    attribute vec2 a; attribute vec2 at; attribute vec2 size; attribute float glyph; attribute vec3 color; attribute float r;
    uniform mat4 vp; uniform float fly, hit, time, mirror; uniform vec2 lock; uniform vec4 page; varying vec2 uv, pic; varying vec3 col; varying float back, flash, g, loose;
    void main(){
      // 1. they come flying from behind you, and find their place
      float k=clamp((fly-r*.42-(1.-at.y)*.16)/.62,0.,1.), e=1.-pow(1.-k,3.5);
      vec3 from=vec3(at.x*2.2+(fract(r*17.)-.5)*3.2, mix(-1.1,1.9,fract(r*31.)), 3.8+fract(r*53.)*3.4);
      vec3 p=mix(from,vec3(at,0.),e); p.xy+=vec2(sin(k*7.+r*40.),cos(k*6.+r*70.))*.20*e*(1.-e);
      // 2. the shock runs over the wall and flips them, one after the other, with a little swing
      float h=max(hit-distance(at,lock)*.50-r*.13,0.), f=1.-exp(-h*6.5)*cos(h*8.5), an=3.14159*f, c=cos(an), s=sin(an);
      p.z+=.34*sin(3.14159*clamp(h*1.9,0.,1.))*(.35+r); p.xy+=(at-lock)*.16*sin(3.14159*clamp(h*1.9,0.,1.));
      vec2 q=a*size*mix(2.6,1.,e); vec3 o=vec3(q.x,q.y*c,q.y*s);
      vec3 w=p+o; if (mirror>.5) w.y=2.*${FLOOR.toFixed(2)}-w.y;
      gl_Position=vp*vec4(w,1.); if (p.y<${FLOOR.toFixed(2)}) gl_Position=vec4(2.,2.,2.,1.);
      loose=1.-step(.985,k); back=step(c,0.); flash=exp(-h*3.2)*step(.0001,h); col=color;
      float now=mod(glyph+floor(fract(sin(r*91.+floor(time*14.))*437.)*40.)*(1.-step(.98,k)),64.); g=now; uv=a*.5+.5;
      vec2 b=at+vec2(a.x,-a.y)*size; pic=(b-page.xy)*page.zw;
    }`;
  const FLAP_FS = `
    uniform sampler2D letters, photo; uniform float dim, hot; varying vec2 uv, pic; varying vec3 col; varying float back, flash, g, loose;
    void main(){
      if (back>.5) { gl_FragColor=vec4(texture2D(photo,pic).rgb*(1.+flash*1.3)+flash*vec3(.30,.12,.06),1.)*dim; return; }
      float n=floor(g+.5); vec4 t=texture2D(letters,(vec2(mod(n,8.),floor(n/8.))+clamp(vec2(uv.x,1.-uv.y),.02,.98))/8.);
      if (loose>.5&&t.r<.30) discard;                                                       // a flying letter has no background
      vec3 c=col*hot; gl_FragColor=vec4(c*(t.r*1.25+t.g*.34)+flash*t.r*vec3(1.,.6,.4),max(t.r,.30))*dim;
    }`;
  const FLAT_VS = 'attribute vec2 a; uniform mat4 vp, m; uniform vec4 part; varying vec2 v; void main(){ v=mix(part.xy,part.zw,a); gl_Position=vp*m*vec4(a*2.-1.,0.,1.); }';
  const PHOTO_FS = 'uniform sampler2D photo; varying vec2 v; void main(){ gl_FragColor=texture2D(photo,vec2(v.x,1.-v.y)); }';

  // ---------- chrome: a mirror. What you see is the room around it ----------
  const METAL_VS = 'attribute vec3 a; attribute vec3 b; uniform mat4 vp, m; varying vec3 P, n; void main(){ vec4 w=m*vec4(a,1.); P=w.xyz; n=mat3(m)*b; gl_Position=vp*w; }';
  const AROUND = `
    vec3 around(vec3 r, float lit){
      vec3 c=vec3(.010,.011,.015);
      c+=vec3(.95,.97,1.)*smoothstep(.50,.58,r.y)*(1.-smoothstep(.74,.80,r.y))*1.35;              // a long lamp above
      c+=vec3(.55,.60,.74)*smoothstep(.30,.33,r.x+r.y*.35)*(1.-smoothstep(.40,.47,r.x+r.y*.35))*.80;
      c+=vec3(.40,.38,.52)*smoothstep(-.62,-.60,r.x-r.y*.25)*(1.-smoothstep(-.54,-.50,r.x-r.y*.25))*.9;
      if (r.y<-.05) { vec2 g=abs(fract(r.xz/-r.y*1.1)-.5); c+=vec3(.36,.38,.50)*smoothstep(.43,.49,max(g.x,g.y))*smoothstep(-.05,-.5,r.y); }     // the grid floor
      c+=(vec3(1.,.26,.06)*pow(max(dot(r,vec3(.66,-.42,.62)),0.),5.)*1.5+vec3(.14,.42,1.)*pow(max(dot(r,vec3(.52,.62,.58)),0.),6.)*1.5+vec3(.55,.10,.85)*pow(max(dot(r,vec3(-.82,-.2,.53)),0.),6.))*lit;
      return c;
    }`;
  const METAL_FS = AROUND + `
    uniform vec3 eye, me, meColor; uniform float lit, dim, open; varying vec3 P, n;
    void main(){
      vec3 N=normalize(n), V=normalize(eye-P); if (dot(N,V)<0.) N=-N; vec3 r=reflect(-V,N);
      float f=pow(1.-max(dot(N,V),0.),4.); vec3 c=around(r,lit)*mix(vec3(.80,.82,.88),vec3(1.),f);
      vec3 L=me-P; float d2=dot(L,L), far=1./(1.+d2*42.); L=normalize(L);                          // the cursor lights up what it passes
      c+=meColor*(max(dot(N,L),0.)*.55+pow(max(dot(r,L),0.),22.)*2.6)*far*3.;
      gl_FragColor=vec4(c*dim,1.);
    }`;

  // ---------- police tape: a ribbon along a curve, that flutters ----------
  const TAPE_VS = `
    attribute vec2 a; uniform mat4 vp; uniform vec3 p0, p1, p2, p3; uniform float high, wave, time, turn, seed; varying vec2 v; varying vec3 n, P; varying float side;
    vec3 way(float u){ float w=1.-u; return w*w*w*p0+3.*w*w*u*p1+3.*w*u*u*p2+u*u*u*p3+vec3(0.,.35,1.)*wave*sin(u*9.+seed*7.-time*3.1)*sin(u*3.14159); }
    void main(){
      vec3 p=way(a.x), T=normalize(way(a.x+.01)-way(a.x-.01)); float an=turn*sin(a.x*5.+seed*3.)+wave*3.*sin(a.x*13.-time*4.+seed);
      vec3 S=normalize(vec3(-T.y,T.x,0.)); vec3 O=cross(T,S); vec3 B=S*cos(an)+O*sin(an); n=cross(T,B); P=p+B*a.y*high; v=vec2(a.x,a.y*.5+.5); gl_Position=vp*vec4(P,1.);
    }`;
  const TAPE_FS = `
    uniform sampler2D tape; uniform vec3 eye; uniform float len, slide, dim, lit; varying vec2 v; varying vec3 n, P;
    void main(){
      vec3 N=normalize(n), V=normalize(eye-P); float s=dot(N,V); vec3 c=texture2D(tape,vec2(v.x*len+slide,1.-v.y)).rgb;
      c=pow(c,vec3(1.5))*(.30+.70*abs(s))*(.82+.18*v.y); vec3 r=reflect(-V,N*sign(s));
      c+=vec3(1.,.95,.70)*smoothstep(.55,.92,r.y)*.30+vec3(1.,.35,.15)*pow(max(r.x,0.),6.)*.35*lit;
      gl_FragColor=vec4(c*dim,1.);
    }`;

  // ---------- the one who carries the cursor: a hooded figure, 3D, but drawn with letters ----------
  // The shape is a formula: "how far is this point from the coat?" A ray walks from your eye until that distance is 0
  const SELF_VS = 'attribute vec2 a; uniform mat4 vp; uniform vec3 foot, R, U; uniform float high; varying vec2 v; void main(){ v=mix(vec2(-.72,-.08),vec2(.72,1.20),a); gl_Position=vp*vec4(foot+(R*v.x+U*v.y)*high,1.); }';
  const SELF_FS = `
    uniform sampler2D letters; uniform vec3 lamp; uniform vec4 pose; uniform float time, walk, form, rows, lit, glowing; varying vec2 v;      // pose = head left/right, head up/down, eyes open, how far it leans
    float melt(float a, float b, float k){ float h=max(k-abs(a-b),0.)/k; return min(a,b)-h*h*k*.25; }
    vec3 head(vec3 p){ p-=vec3(pose.w*.55,.77,0.); float c=cos(pose.x), s=sin(pose.x); p=vec3(c*p.x-s*p.z,p.y,s*p.x+c*p.z); c=cos(pose.y); s=sin(pose.y); return vec3(p.x,c*p.y-s*p.z,s*p.y+c*p.z); }
    float coat(vec3 p){
      vec3 o=p; p.x-=pose.w*p.y*p.y*.9; float h=clamp(p.y/.64,0.,1.), an=atan(p.z,p.x), low=1.-h;
      float r=mix(.345,.120,pow(h,.62))+low*(.026*sin(an*8.+1.+p.y*3.)+.016*sin(an*3.-time*1.2)+.026*sin(an*2.+walk));
      float d=max((length(p.xz)-r)*.70,abs(p.y-.32)-.32+.012*sin(an*5.+walk)*low);
      d=melt(d,length((p-vec3(0.,.535,-.01))*vec3(.60,1.35,.95))-.098,.10);                // shoulders
      vec3 q=head(o), tip=q-vec3(0.,.10,-.05); float along=clamp(dot(tip,vec3(.52,.42,-.74))/.27,0.,1.);
      float hood=length(q*vec3(1.,.94,1.))-.205; hood=melt(hood,length(tip-vec3(.52,.42,-.74)*.27*along)-mix(.150,.024,along),.10);      // a hood with a soft, bent tip
      hood=max(hood,-(length(q-vec3(0.,-.018,.215))-.158));
      d=melt(d,hood,.085);
      vec3 a=vec3(sign(lamp.x)*.10+pose.w*.25,.50,.05), b=lamp-a; float l=length(b); b*=min(l,.34)/max(l,.001); vec3 k=o-a; float t=clamp(dot(k,b)/dot(b,b),0.,1.);
      return melt(d,length(k-b*t)-mix(.050,.036,t),.07);
    }
    // the light on it: orange from the lantern, cold from behind, and a thin bright edge
    vec4 see(vec2 at){
      vec3 p=vec3(at,.75); float d=1.; for (int i=0;i<26;i++) { d=coat(p); if (d<.004||p.z<-.5) break; p.z-=d; }
      if (d>.02) return vec4(0.);
      vec2 e=vec2(.006,0.); vec3 n=normalize(vec3(coat(p+e.xyy)-coat(p-e.xyy),coat(p+e.yxy)-coat(p-e.yxy),coat(p+e.yyx)-coat(p-e.yyx)));
      vec3 L=lamp-p; float far=dot(L,L), k=dot(n,normalize(L))*.5+.5; vec3 c=vec3(.035,.035,.045);
      c+=vec3(1.,.42,.15)*k*k*1.55*glowing/(1.+far*8.); c+=vec3(.62,.66,.86)*pow(max(dot(n,normalize(vec3(-.45*sign(lamp.x),.75,.25))),0.),1.4)*mix(.34,.62,lit); c+=vec3(.95,.91,.84)*pow(1.-max(n.z,0.),2.2)*.62;
      if (length(head(p)-vec3(0.,-.018,.215))<.166) c=vec3(.010,.010,.016)+vec3(1.,.42,.15)*.05*glowing/(1.+far*8.);                // inside the hood it is dark
      return vec4(c,1.);
    }
    void main(){
      vec2 cell=vec2(.60,1.)/rows, id=floor(v/cell), q=fract(v/cell); float seed=fract(sin(dot(id,vec2(12.98,78.23)))*43758.5), run=fract(sin(dot(vec2(id.x,id.y+floor(time*5.+fract(id.x*.37)*7.)),vec2(39.3,11.1)))*24634.6);
      if (seed>form*1.02) discard;
      vec4 s=see(v); float a=s.a; vec3 c=s.rgb;
      if (a>.5) {
        vec4 m=see((id+.5)*cell); float l=dot(m.a>.5?m.rgb:c,vec3(.36,.42,.22)), g=floor(clamp(pow(l,.62)*1.05+(run-.5)*.34,0.,1.)*63.), y=floor(g/8.);      // the text runs down the coat like rain
        float t=texture2D(letters,(vec2(mod(g,8.),y)+clamp(vec2(q.x,1.-q.y),.03,.97))/8.,-1.).r; c*=.34+1.75*t;
      }
      // two eyes, shaped like cursors
      for (int i=0;i<2;i++) {
        float side=float(i)*2.-1., an=pose.x+side*.40, face=cos(an); if (face<.2) continue;
        vec2 e=v-vec2(pose.w*.55+sin(an)*.155,.752+pose.y*.13); float w=.019*face+.004, h=max(.047*pose.z,.004), d=max(abs(e.x)-w,abs(e.y)-h);
        c=mix(c,vec3(1.25,1.14,.98),1.-smoothstep(-.004,.004,d)); c+=vec3(1.,.80,.60)*exp(-max(d,0.)*42.)*.16*pose.z*a;
      }
      gl_FragColor=vec4(c,1.)*a;
    }`;

  // ---------- light: soft dots, the cursor itself, letters that float like dust ----------
  const GLOW_VS = 'attribute vec2 a; attribute vec3 at; attribute vec4 form; attribute vec3 b; uniform mat4 vp; uniform vec3 R, U; varying vec2 q; varying vec4 k; varying float g; void main(){ q=a; k=vec4(b,form.w); g=form.z; gl_Position=vp*vec4(at+R*a.x*form.x+U*a.y*form.y,1.); }';
  const GLOW_FS = `
    uniform sampler2D letters; varying vec2 q; varying vec4 k; varying float g;                 // g: -1 = soft glow, -2 = the cursor, 0..63 = a letter
    void main(){
      float a; if (g<-1.5) { vec2 d=abs(q)-vec2(.80,.88); a=1.-smoothstep(.0,.10,max(d.x,d.y)); }
      else if (g<-.5) { float r=dot(q,q); a=exp(-r*5.)*(1.-smoothstep(.6,1.,r)); }
      else { float n=floor(g+.5); vec4 t=texture2D(letters,(vec2(mod(n,8.),floor(n/8.))+clamp(vec2(q.x,-q.y)*.5+.5,.02,.98))/8.); a=t.r+t.g*.35; }
      gl_FragColor=vec4(k.rgb*a*k.a,g<-1.5?a*k.a:0.);                                            // the cursor is solid, everything else only adds light
    }`;

  // ---------- the terminal: an old glass screen ----------
  const TERM_FS = `
    uniform sampler2D photo; uniform vec2 dots; uniform float time, on; varying vec2 v;
    void main(){
      vec2 u=vec2(v.x,1.-v.y), e=vec2(1.8/dots.x,0.); vec3 c=vec3(texture2D(photo,u-e).r,texture2D(photo,u).g,texture2D(photo,u+e).b);
      vec3 soft=texture2D(photo,u,3.).rgb+texture2D(photo,u,4.5).rgb; float row=v.y*dots.y;
      c=c*(.72+.28*sin(row*2.1))*1.25+soft*.34; c*=1.-.10*smoothstep(.0,.12,abs(fract(v.y*.7+time*.23)-.5)-.38);
      vec2 d=abs(v-.5)*2.; c+=vec3(.020,.023,.034)*(1.3-.6*dot(d,d)*.5); c+=vec3(.13,.14,.19)*smoothstep(.972,.985,max(d.x,d.y)); c*=1.-smoothstep(.990,1.,max(d.x,d.y));
      gl_FragColor=vec4(c*on,1.);
    }`;

  // ---------- the title: liquid chrome. The picture holds, for every dot, how the metal is tilted (red, green), how thick it is (blue), and where it is (alpha) ----------
  const TITLE_FS = `
    uniform sampler2D photo; uniform float time, pour, tilt, lit; uniform vec2 dots; varying vec2 v;
    void main(){
      vec2 u=vec2(v.x,1.-v.y); vec4 t=texture2D(photo,u);
      float wob=sin(v.x*23.+sin(v.y*17.+time)*1.4)*.5+sin(v.x*51.-v.y*37.)*.25, front=pour*1.75-.30-v.x*.85+wob*.10;      // it runs in from the left
      float a=t.a*smoothstep(.0,.10,front-(1.-t.b)*.38);
      vec2 n=(t.rg-.5)*2.; vec3 N=normalize(vec3(n*1.45,.42)); vec3 r=reflect(vec3(0.,0.,-1.),N);
      float s=r.y*.92+r.x*.34+tilt+.10*sin(v.x*6.+time*.55)+.05*sin(v.x*17.-time*.8);
      // classic chrome: bright sky, a hard black horizon, light ground
      vec3 c=s>0. ? mix(vec3(.96,.98,1.),vec3(.16,.20,.31),smoothstep(.02,.62,s)) : mix(vec3(.012,.012,.02),vec3(.70,.68,.76),smoothstep(-.04,-.60,s));
      c=mix(c,vec3(1.),smoothstep(.62,.80,s)*.95); c*=mix(.55,1.05,smoothstep(.05,.40,t.b));
      float flat1=smoothstep(.10,.0,length(n)); c=mix(c,mix(vec3(.60,.63,.72),vec3(.97),smoothstep(-.25,.35,sin(v.y*5.+v.x*3.+time*.5+tilt*4.))),flat1*.75);       // the flat top
      vec3 oil=.5+.5*cos(6.283*(vec3(.0,.33,.67)+s*.9+t.b*.8+time*.03)); c=mix(c,c*(.55+oil*.95),.34);              // a little oil on the metal
      c+=(vec3(1.,.30,.10)*pow(max(r.x*.8-r.y*.6,0.),3.)+vec3(.20,.50,1.)*pow(max(r.x*.6+r.y*.8,0.),4.))*.55*lit;
      c+=vec3(1.,.62,.42)*smoothstep(.30,.0,front)*smoothstep(-.1,.02,front)*2.;                                     // glowing where it still flows
      gl_FragColor=vec4(c,1.)*a;
    }`;

  // ---------- the lens: motion blur with colored edges, glow, a shock wave, and film grain ----------
  const FULL_VS = 'attribute vec2 a; varying vec2 v; void main(){ v=a; gl_Position=vec4(a*2.-1.,0.,1.); }';
  const COPY_FS = 'uniform sampler2D photo; uniform vec2 dots; varying vec2 v; void main(){ vec2 e=.75/dots; vec3 c=(texture2D(photo,v+e).rgb+texture2D(photo,v-e).rgb+texture2D(photo,v+vec2(e.x,-e.y)).rgb+texture2D(photo,v+vec2(-e.x,e.y)).rgb)*.25; float l=max(c.r,max(c.g,c.b)); gl_FragColor=vec4(c*smoothstep(.42,.95,l),1.); }';
  const BLUR_FS = 'uniform sampler2D photo; uniform vec2 size; varying vec2 v; void main(){ vec3 c=texture2D(photo,v).rgb*.20; c+=(texture2D(photo,v+size*1.4).rgb+texture2D(photo,v-size*1.4).rgb)*.24; c+=(texture2D(photo,v+size*3.3).rgb+texture2D(photo,v-size*3.3).rgb)*.12; c+=(texture2D(photo,v+size*5.2).rgb+texture2D(photo,v-size*5.2).rgb)*.04; gl_FragColor=vec4(c,1.); }';
  const LENS_FS = `
    uniform sampler2D photo, glow, nz; uniform vec4 turn; uniform vec2 push, px, lock; uniform float wide, shock, flash, split, much, bars, on; varying vec2 v;
    void main(){
      vec2 p=v*2.-1., d=(p-lock)*vec2(wide,1.); float r=length(d), ring=exp(-(r-shock*2.3)*(r-shock*2.3)*60.)*exp(-shock*2.6)*step(.0001,shock);
      vec2 way=vec2(dot(turn.xy,p),dot(turn.zw,p))+push+p*dot(p,p)*split, u=v-d/max(r,.001)*ring*.055; float l=length(way);
      if (l>.35) way*=.35/l;
      vec3 c=vec3(0.), w=vec3(0.); float j=fract(sin(dot(gl_FragCoord.xy,vec2(12.98,78.2)))*43758.5);
      for (int i=0;i<12;i++) { float t=(float(i)+j)/12.; vec3 k=max(1.-abs(t-vec3(.24,.50,.76))*2.4,.0)+.06; c+=texture2D(photo,u+way*(t-.5)*.5).rgb*k; w+=k; }      // red first, blue last: fast things get rainbow edges
      c/=w; vec3 g=texture2D(glow,u).rgb; c+=g*much;
      c+=flash*mix(vec3(1.,.55,.32),vec3(1.),flash)*exp(-r*r*mix(1.2,.05,flash));
      c*=1.-.30*dot(p,p)*.5; c+=(texture2D(nz,gl_FragCoord.xy/512.+shock).g-.5)*.035;
      c*=step(bars,1.-abs(p.y)); gl_FragColor=vec4(mix(texture2D(photo,v).rgb,c,on),1.);                                                            // on = 0: exactly the page, so the film ends without a jump
    }`;

  // ============================================================
  //  SHAPES: a chain link, a padlock, and the pictures for the tape, the terminal and the title
  // ============================================================
  // A tube along a path. path(k) gives the point for k = 0..1, r = how thick
  function tube(gl, path, n, m, r, closed) {
    const p = [], idx = [], e = .001;
    for (let i = 0; i <= n; i++) {
      const k = i / n, c = path(k), T = norm(path(closed ? (k + e) % 1 : Math.min(1, k + e)).map((v, j) => v - path(closed ? (k - e + 1) % 1 : Math.max(0, k - e))[j]));
      const Z = [0, 0, 1], N = norm(cross(T, Z));
      for (let j = 0; j <= m; j++) { const a = j / m * Math.PI * 2, d = N.map((v, q) => v * Math.cos(a) + Z[q] * Math.sin(a)); p.push(...c.map((v, q) => v + d[q] * r), ...d); }
    }
    for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) { const a = i * (m + 1) + j, b = a + 1, c = a + m + 1, d = c + 1; idx.push(a, b, c, c, b, d); }
    return mesh(gl, [3, 3], p, idx);
  }
  const LINK = { a: .060, b: .031, r: .0128 };                            // half length, half width and thickness of one chain link
  const PITCH = 2 * (LINK.a - LINK.r) * .98;                             // from one link to the next
  function linkPath(k) {                                                 // two straight sides and two half circles
    const s = LINK.a - LINK.b, round = Math.PI * LINK.b, all = 4 * s + 2 * round; let d = k * all;
    if (d < 2 * s) return [-s + d, -LINK.b, 0]; d -= 2 * s;
    if (d < round) { const a = d / LINK.b - Math.PI / 2; return [s + Math.cos(a) * LINK.b, Math.sin(a) * LINK.b, 0]; } d -= round;
    if (d < 2 * s) return [s - d, LINK.b, 0]; d -= 2 * s;
    const a = d / LINK.b + Math.PI / 2; return [-s + Math.cos(a) * LINK.b, Math.sin(a) * LINK.b, 0];
  }
  const shacklePath = (k) => { const leg = .070, r = .058, round = Math.PI * r, all = 2 * leg + round, d = k * all; return d < leg ? [-r, d, 0] : d < leg + round ? [-Math.cos((d - leg) / r) * r, leg + Math.sin((d - leg) / r) * r, 0] : [r, leg - (d - leg - round), 0]; };
  // A box with round edges: a small ball, cut into 8 pieces that are pushed into the corners
  function softBox(gl, x, y, z, r) {
    return grid(gl, [3, 3], 40, 24, (u, v) => {
      const a = u * Math.PI * 2, b = (v - .5) * Math.PI, n = [Math.cos(b) * Math.cos(a), Math.sin(b), Math.cos(b) * Math.sin(a)].map((q) => (Math.abs(q) < 1e-6 ? 0 : q));
      return [...n.map((q, i) => Math.sign(q) * ([x, y, z][i] - r) + q * r), ...n];
    });
  }
  function tapePicture() {
    const c = document.createElement('canvas'); c.width = 2048; c.height = 128; const x = c.getContext('2d');
    x.fillStyle = '#f1ebdf'; x.fillRect(0, 0, 2048, 128); x.fillStyle = '#0b0a08';
    for (let i = -1; i < 9; i++) { x.beginPath(); x.moveTo(i * 44, 128); x.lineTo(i * 44 + 22, 128); x.lineTo(i * 44 + 96, 0); x.lineTo(i * 44 + 74, 0); x.fill(); }
    x.fillStyle = '#f1ebdf'; x.fillRect(330, 0, 1718, 128); x.fillStyle = '#0b0a08'; x.textBaseline = 'middle';
    x.font = '700 84px "Chakra Petch", sans-serif'; x.fillText('DO NOT CROSS', 366, 70, 556);
    x.fillText('FRAGILE: MEMORIES INSIDE', 1006, 70, 1010); x.fillRect(950, 26, 9, 76); x.fillRect(969, 26, 9, 76);
    x.fillRect(0, 0, 2048, 5); x.fillRect(0, 123, 2048, 5);
    return c;
  }

  // The title as liquid metal. For every dot: how far is it from the edge of the letter? Near the edge the metal curves down.
  // red + green = where the surface looks, blue = how far from the edge, alpha = is there metal at all
  function titlePicture(h1) {
    const box = h1.getBoundingClientRect(), pad = 24, css = getComputedStyle(h1), text = [];
    if (h1.hidden || !box.width || !h1.textContent.trim()) return null;
    const walk = document.createTreeWalker(h1, NodeFilter.SHOW_TEXT), range = document.createRange();
    for (let node; (node = walk.nextNode());) for (let i = 0; i < node.length; i++) {                  // where did the browser break the lines?
      range.setStart(node, i); range.setEnd(node, i + 1);
      const r = range.getClientRects()[0], now = text[text.length - 1];
      if (!r) { if (now) now.words += node.data[i]; continue; }
      if (!now || r.top > now.top + r.height * .5) text.push({ top: r.top, left: r.left, right: r.right, high: r.height, words: node.data[i] });
      else { now.words += node.data[i]; if (node.data[i].trim()) now.right = Math.max(now.right, r.right); }
    }
    if (!text.length) return null;
    const wide = box.width + pad * 2, high = box.height + pad * 2, K = Math.min(3, Math.sqrt(760000 / (wide * high)));
    const w = Math.ceil(wide * K), h = Math.ceil(high * K), c = document.createElement('canvas'); c.width = w; c.height = h;
    const x = c.getContext('2d', { willReadFrequently: true }), size = parseFloat(css.fontSize);
    x.font = css.fontWeight + ' ' + size * K + 'px ' + css.fontFamily; x.fillStyle = '#fff'; x.textBaseline = 'alphabetic';
    text.forEach((l) => {
      const m = x.measureText('Hก'), up = m.fontBoundingBoxAscent || size * K * .95, down = m.fontBoundingBoxDescent || size * K * .3;
      x.fillText(l.words.toUpperCase().trimEnd(), (l.left - box.left + pad) * K, (l.top - box.top + pad + l.high / 2) * K + (up - down) / 2);
    });
    const ink = x.getImageData(0, 0, w, h).data, far = 1e9, d2 = new Float32Array(w * h), n = Math.max(w, h), f = new Float32Array(n), v = new Int32Array(n), z = new Float32Array(n + 1);
    for (let i = 0; i < w * h; i++) d2[i] = ink[i * 4 + 3] > 127 ? far : 0;
    const pass = (len, from, step) => {                                   // exact distance to the nearest empty dot, first along the columns, then along the rows
      for (let q = 0; q < len; q++) f[q] = d2[from + q * step];
      let k = 0; v[0] = 0; z[0] = -far; z[1] = far;
      for (let q = 1; q < len; q++) {
        let s; do { const p = v[k]; s = (f[q] + q * q - f[p] - p * p) / (2 * q - 2 * p); } while (s <= z[k] && --k > -1);
        k++; v[k] = q; z[k] = s; z[k + 1] = far;
      }
      k = 0; for (let q = 0; q < len; q++) { while (z[k + 1] < q) k++; const g = q - v[k]; d2[from + q * step] = g * g + f[v[k]]; }
    };
    for (let i = 0; i < w; i++) pass(h, i, w);
    for (let i = 0; i < h; i++) pass(w, i * w, 1);
    const R = Math.max(3, size * K * .058), high1 = new Float32Array(w * h), out = new Uint8Array(w * h * 4), soft = Math.max(1, Math.round(R * .24));
    for (let i = 0; i < w * h; i++) { const e = 1 - clamp((Math.sqrt(d2[i]) - .5 + ink[i * 4 + 3] / 255 * .5) / R, 0, 1); high1[i] = d2[i] ? Math.sqrt(1 - e * e) : 0; }
    const blur = (len, count, step, next) => { const row = new Float32Array(len); for (let j = 0; j < count; j++) { let s = 0; const o = j * next; for (let i = -soft; i <= soft; i++) s += high1[o + clamp(i, 0, len - 1) * step]; for (let i = 0; i < len; i++) { row[i] = s / (2 * soft + 1); s += high1[o + Math.min(len - 1, i + soft + 1) * step] - high1[o + Math.max(0, i - soft) * step]; } for (let i = 0; i < len; i++) high1[o + i * step] = row[i]; } };
    for (let i = 0; i < 2; i++) { blur(w, h, 1, w); blur(h, w, w, 1); }
    for (let y = 1; y < h - 1; y++) for (let q = 1; q < w - 1; q++) {
      const i = y * w + q, gx = (high1[i - 1] - high1[i + 1]) * R * .42, gy = (high1[i + w] - high1[i - w]) * R * .42;
      out[i * 4] = clamp(gx * .5 + .5, 0, 1) * 255; out[i * 4 + 1] = clamp(gy * .5 + .5, 0, 1) * 255; out[i * 4 + 2] = clamp(Math.sqrt(d2[i]) / R, 0, 1) * 255; out[i * 4 + 3] = ink[i * 4 + 3];
    }
    const l = text[text.length - 1];
    return { out, w, h, right: Math.max(...text.map((t) => t.right)), bottom: l.top + l.high * .86 + scrollY, left: box.left - pad, top: box.top - pad + scrollY, wide, high, end: { x: l.right + size * .13, y: l.top + l.high * .5 + scrollY, size } };
  }

  // ============================================================
  //  THE STAGE: keeps everything on the graphics chip and draws one picture
  // ============================================================
  class Stage {
    constructor(gl) {
      this.gl = gl; this.w = this.h = 0; this.bloom = true;
      this.p = {
        leak: program(gl, ['a'], ROOM_VS, LEAK_FS), room: program(gl, ['a'], ROOM_VS, ROOM_FS), flap: program(gl, ['a', 'at', 'size', 'glyph', 'color', 'r'], FLAP_VS, FLAP_FS),
        metal: program(gl, ['a', 'b'], METAL_VS, METAL_FS), tape: program(gl, ['a'], TAPE_VS, TAPE_FS), glow: program(gl, ['a', 'at', 'form', 'b'], GLOW_VS, GLOW_FS),
        self: program(gl, ['a'], SELF_VS, SELF_FS), term: program(gl, ['a'], FLAT_VS, TERM_FS), title: program(gl, ['a'], FLAT_VS, TITLE_FS), copy: program(gl, ['a'], FULL_VS, COPY_FS), blur: program(gl, ['a'], FULL_VS, BLUR_FS), lens: program(gl, ['a'], FULL_VS, LENS_FS),
      };
      this.nz = texture(gl, cloudPicture(512), 512, 512); this.letters = texture(gl, letterPicture()); this.tapeArt = texture(gl, tapePicture());
      this.full = mesh(gl, [2], [0, 0, 1, 0, 0, 1, 0, 1, 1, 0, 1, 1]);
      this.link = tube(gl, linkPath, small ? 26 : 32, small ? 8 : 10, LINK.r, true); this.shackle = tube(gl, shacklePath, 26, 12, .0165, false);
      this.body = softBox(gl, .100, .074, .036, .016);
      this.ribbon = grid(gl, [2], 70, 4, (x, y) => [x, y * 2 - 1]);
      this.dots = mesh(gl, [2, 3, 4, 3], new Array(12).fill(0));
      this.wall = null; this.art = {};
    }
    size(w, h) {
      if (this.w === w && this.h === h) return;
      const { gl } = this; this.w = w; this.h = h;
      ['one', 'two'].forEach((n) => { if (this[n]) { gl.deleteTexture(this[n].t); gl.deleteFramebuffer(this[n].f); } this[n] = target(gl, Math.max(32, w >> 2), Math.max(32, h >> 2)); });
      if (!this.burnt) this.burnt = target(gl, 96, 96);
      if (this.shot) gl.deleteTexture(this.shot);
      this.shot = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, this.shot); this.plain();
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, w, h, 0, gl.RGB, gl.UNSIGNED_BYTE, null);
    }
    plain() { const { gl } = this; [[gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_MIN_FILTER, gl.LINEAR]].forEach(([k, v]) => gl.texParameteri(gl.TEXTURE_2D, k, v)); }
    // Puts a picture (canvas, or a list of numbers with w and h) on the graphics chip. mips = also store smaller copies
    paint(name, src, w, h, mips) {
      const { gl } = this; if (!this.art[name]) this.art[name] = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, this.art[name]); this.plain();
      if (w) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, src); else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src);
      if (mips) { gl.generateMipmap(gl.TEXTURE_2D); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); }
    }
    // The wall: every flap has 4 corners with 11 numbers each
    build(points, photo, page) {
      const { gl } = this; if (this.wall) { gl.deleteBuffer(this.wall.buf); gl.deleteBuffer(this.wall.ibuf); }
      const idx = []; for (let i = 0; i < points.length / 44; i++) idx.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4 + 2, i * 4 + 1, i * 4 + 3);
      this.wall = mesh(gl, [2, 2, 2, 1, 3, 1], points, idx); this.page = page; this.paint('photos', photo);
    }
    drop(name) { if (this.art[name]) { this.gl.deleteTexture(this.art[name]); delete this.art[name]; } }
    use(name, s) {
      const { gl } = this, { p, u } = this.p[name]; gl.useProgram(p);
      const q = { u, n: (k, v) => u[k] && gl.uniform1f(u[k], v), v2: (k, v) => u[k] && gl.uniform2fv(u[k], v), v3: (k, v) => u[k] && gl.uniform3fv(u[k], v), v4: (k, v) => u[k] && gl.uniform4fv(u[k], v), m4: (k, v) => u[k] && gl.uniformMatrix4fv(u[k], false, v),
        tex: (k, i, t) => { if (!u[k]) return; gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, t); gl.uniform1i(u[k], i); } };
      q.n('time', s.time); q.n('wide', s.wide); q.n('leak', s.leak); q.n('lit', s.leak); q.n('dim', s.dim); q.m4('vp', s.vp); q.v3('eye', s.eye); q.v3('R', s.R); q.v3('U', s.U); q.tex('nz', 0, this.nz); q.tex('letters', 1, this.letters);
      return q;
    }
    draw(s) {
      const { gl, w, h } = this; let q;
      gl.disable(gl.BLEND); gl.disable(gl.DEPTH_TEST); gl.depthMask(true);
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.burnt.f); gl.viewport(0, 0, 96, 96); this.use('leak', s); draw(gl, this.full);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, w, h);
      // 1. the room
      q = this.use('room', s); q.tex('burnt', 2, this.burnt.t); q.v3('F', s.F); q.v2('lens', s.lens); q.v2('px', [w, h]); q.n('travel', s.travel); q.n('speed', s.speed); q.n('power', s.power); q.n('cell', s.cell); q.n('wash', s.wash); q.v3('glowAt', s.glowAt); q.v3('me', s.meAt); if (s.roomEye) q.v3('eye', s.roomEye);
      if (q.u.taps) gl.uniform3fv(q.u.taps, s.taps); draw(gl, this.full);
      gl.clear(gl.DEPTH_BUFFER_BIT); gl.enable(gl.BLEND);
      // 2. the wall of letters, first its mirror image in the floor
      if (s.wall && this.wall) [1, 0].forEach((mirror) => {
        if (mirror) { if (!s.mirror) return; gl.blendFunc(gl.ONE, gl.ONE); } else { gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); }
        q = this.use('flap', s); q.n('mirror', mirror); q.n('dim', mirror ? .20 * s.mirror : 1); q.n('fly', s.fly); q.n('hit', s.hit); q.n('hot', s.hot); q.v2('lock', s.lock); q.v4('page', this.page); q.tex('photo', 2, this.art.photos); draw(gl, this.wall);
      });
      // 3. metal and tape
      gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.disable(gl.BLEND);
      if (s.metal.length) {
        q = this.use('metal', s); q.v3('me', s.me); q.v3('meColor', s.meColor);
        s.metal.forEach(([what, m, dim]) => { q.m4('m', m); q.n('dim', dim); draw(gl, this[what]); });
      }
      s.tapes.forEach((t) => {
        q = this.use('tape', s); q.tex('tape', 2, this.tapeArt); ['p0', 'p1', 'p2', 'p3'].forEach((n, i) => q.v3(n, t.p[i])); q.n('high', t.high); q.n('wave', t.wave); q.n('turn', t.turn); q.n('seed', t.seed); q.n('slide', t.slide || 0); q.n('dim', t.dim);
        q.n('len', t.p.slice(1).reduce((a, v, i) => a + Math.hypot(...v.map((c, j) => c - t.p[i][j])), 0) / (32 * t.high)); draw(gl, this.ribbon);
      });
      gl.depthMask(false); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      // 4. the figure, the terminal, the title, and everything that glows
      s.selves.forEach((f) => { q = this.use('self', s); q.v3('foot', f.foot); q.n('high', f.high); q.v3('lamp', f.lamp); q.v4('pose', f.pose); q.n('walk', f.walk); q.n('form', f.form); q.n('rows', f.rows); q.n('glowing', f.glowing); draw(gl, this.full); });
      s.screens.forEach((t) => { if (!this.art[t.art]) return; q = this.use('term', s); q.m4('m', t.m); q.v4('part', [0, 0, 1, 1]); q.v2('dots', t.dots); q.n('on', t.on); q.tex('photo', 2, this.art[t.art]); draw(gl, this.full); });
      if (s.title && this.art.title) { q = this.use('title', s); q.m4('m', s.title.m); q.v4('part', [0, 0, 1, 1]); q.n('pour', s.title.pour); q.n('tilt', s.title.tilt); q.tex('photo', 2, this.art.title); draw(gl, this.full); }
      if (s.glows.length) {
        const p = []; s.glows.forEach((g) => [[-1, -1], [1, -1], [-1, 1], [-1, 1], [1, -1], [1, 1]].forEach((a) => p.push(...a, ...g)));
        gl.bindBuffer(gl.ARRAY_BUFFER, this.dots.buf); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(p), gl.DYNAMIC_DRAW); this.dots.n = p.length / 12;
        this.use('glow', s); draw(gl, this.dots);
      }
      gl.depthMask(true); gl.disable(gl.BLEND); gl.disable(gl.DEPTH_TEST);
      if (!s.film) return;
      // 5. only in the film: photograph what is on the screen now, and look at it through a lens
      gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, this.shot); gl.copyTexSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 0, 0, w, h);
      if (this.bloom) {
        gl.viewport(0, 0, this.one.w, this.one.h);
        const go = (to, name, from, k, v) => { gl.bindFramebuffer(gl.FRAMEBUFFER, to.f); q = this.use(name, s); q.tex('photo', 2, from); q.v2(k, v); draw(gl, this.full); };
        go(this.one, 'copy', this.shot, 'dots', [this.one.w * 2, this.one.h * 2]);
        [[1, 0], [0, 1], [3.2, 0], [0, 3.2]].forEach(([x, y], i) => go(i % 2 ? this.one : this.two, 'blur', (i % 2 ? this.two : this.one).t, 'size', [x / this.one.w, y / this.one.h]));
        gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, w, h);
      }
      q = this.use('lens', s); q.tex('photo', 2, this.shot); q.tex('glow', 3, this.one.t); q.v4('turn', s.film.turn); q.v2('push', s.film.push); q.v2('px', [w, h]); q.v2('lock', s.film.lock);
      ['shock', 'flash', 'split', 'bars', 'on'].forEach((n) => q.n(n, s.film[n])); q.n('much', this.bloom ? s.film.much : 0); draw(gl, this.full);
    }
  }

  // ============================================================
  //  THE FILM (times in seconds)
  // ============================================================
  const CUT = [2.15, 4.35], TYPE = 5.34, HIT = 5.95, LAND = 7.7, LENGTH = 8.6;      // terminal | wall | chain ... the cursor types ... the lock opens ... the page is here ... the end
  const HOLD = 1.62;                                     // the terminal waits here if the photos are still on their way
  const AWAY = 2.6;                                      // how far the camera stands in front of the page
  const S = small ? 1 : 1.3, LS = small ? 1.15 : 1.7;    // how big the chain links and the lock are
  const ORANGE = [1, .40, .15];                          // the color of the cursor
  let running = false, canvas = null, gl = null, stage = null, head = null, sign = null;
  let filmTime = -1, playing = false, finish = null, ready = false, held = 0, wallReady = true, landed = 0;
  let last = 0, clock = 20, scale = 1, frames = 0, slowOnes = 0, stuck = 0, lag = 0, drawnAt = '', rest = 0, lazy = false, warm = 0;
  let watcher = null, story = [], typed = '', title = null, titleKey = '', titleWait = 0;
  let V = { cw: 1, ch: 1, wide: 1, top: 0, foot: null };                 // sizes of the page: canvas, where the photos start, where they end
  let ropes = [], broken = false, taps = [], pointer = null, oldScroll = 0, rush = 0, tilt = 0, lean = 0;
  const me = { x: 0, y: 0, vx: 0, vy: 0, big: 0, trail: [] };

  const lerp = (a, b, k) => a.map((v, i) => mix(v, b[i], k));
  const plus = (a, b, k = 1) => a.map((v, i) => v + b[i] * k);
  // A place on the page (in pixels) becomes a place in the 3D world: the page is a flat sheet that is 2 high
  const place = (x, y) => [(x / V.cw * 2 - 1) * V.wide, 1 - y / V.ch * 2];
  const sheet = (left, top, w, h, z = 0) => { const [x, y] = place(left + w / 2, top + h / 2); return chain(move(x, y, z), size3(w / V.cw * V.wide, h / V.ch, 1)); };

  function look(eye, at, roll, zoom) {
    const F = norm(at.map((v, i) => v - eye[i])), r = norm(cross(F, [0, 1, 0])), u = cross(r, F), c = Math.cos(roll), s = Math.sin(roll);
    const R = r.map((v, i) => v * c + u[i] * s), U = u.map((v, i) => v * c - r[i] * s), lens = [zoom * V.wide, zoom], near = .03, end = 60;
    const view = [R[0], U[0], -F[0], 0, R[1], U[1], -F[1], 0, R[2], U[2], -F[2], 0, -dot(R, eye), -dot(U, eye), dot(F, eye), 1];
    return { eye, R, U, F, lens, vp: times([1 / lens[0], 0, 0, 0, 0, 1 / lens[1], 0, 0, 0, 0, -(end + near) / (end - near), -1, 0, 0, -2 * end * near / (end - near), 0], view) };
  }
  const seenAt = (vp, p) => { const w = vp[3] * p[0] + vp[7] * p[1] + vp[11] * p[2] + vp[15]; return [(vp[0] * p[0] + vp[4] * p[1] + vp[8] * p[2] + vp[12]) / w, (vp[1] * p[0] + vp[5] * p[1] + vp[9] * p[2] + vp[13]) / w]; };

  // ---------- the terminal ----------
  const WHO = 'claude. just a cursor.';                  // what the cursor answers to "whoami". Change it to your own name if you like
  const paper = () => (V.wide > 1 ? { w: 1.22, h: .72, cw: 1000, ch: 590, font: 34, line: 58, x: 56, y: 92 } : { w: V.wide * .97, h: V.wide * 1.16, cw: 350, ch: 418, font: 19.5, line: 38, x: 20, y: 50 });
  function writeStory(name, by) {
    const count = $('count').textContent.trim(), short = name.length > 22 ? name.slice(0, 21) + '…' : name;
    story = [[.12, '> ', '@echo off'], [.50, '> ', 'whoami'], [.74, '', WHO], [.92, '> ', 'open "' + (short || 'gallery') + '"'], [1.42, '', (V.wide > 1 ? [count, by] : [count]).filter(Boolean).join(' / ')], [1.54, '', 'locked. chained.']];
  }
  // Writes everything that has been typed until t, and tells where the cursor is now
  function terminal(t) {
    const k = paper(), wait = playing && held > .15 && t >= HOLD - .02, rows = [];
    story.forEach(([from, sign1, words], i) => { if (t < from) return; const n = sign1 ? Math.floor((t - from) * 46) : words.length; rows.push([sign1, words.slice(0, n), i]); });
    if (wait) rows.push(['', 'loading [' + '#'.repeat(Math.floor(held * 6) % 13).padEnd(12, '.') + ']', 9]); else if (t > 1.66) rows.push(['> ', '', 6]); else if (!rows.length) rows.push(['> ', '', 0]);
    const key = JSON.stringify(rows), font = `${k.font}px EchoMono, "Chakra Petch", monospace`;
    const c = terminal.canvas = terminal.canvas || document.createElement('canvas'), x = c.getContext('2d');
    if (key !== typed || !stage.art.term) {
      typed = key; c.width = c.height = 1024; x.setTransform(1024 / k.cw, 0, 0, 1024 / k.ch, 0, 0); x.fillStyle = '#000'; x.fillRect(0, 0, k.cw, k.ch);
      x.font = font; x.textBaseline = 'middle';
      rows.forEach(([p, words, i], n) => {
        const y = k.y + n * k.line; x.fillStyle = '#8f93a6'; x.fillText(p, k.x, y);
        x.fillStyle = p || i === 5 ? '#ffffff' : '#a9adbd'; x.fillText(words, k.x + x.measureText(p).width, y);
      });
      stage.paint('term', c, 0, 0, true);
    }
    x.setTransform(1024 / k.cw, 0, 0, 1024 / k.ch, 0, 0); x.font = font;
    const now = rows[rows.length - 1], left = k.x + x.measureText(now[0] + now[1]).width + k.font * .34, y = k.y + (rows.length - 1) * k.line;
    return { m: size3(k.w, k.h, 1), dots: [k.cw, k.ch], at: [(left / k.cw * 2 - 1) * k.w, (1 - y / k.ch * 2) * k.h, .004], half: [k.font * .27 / k.cw * 2 * k.w, k.font * .50 / k.ch * 2 * k.h] };
  }

  // The lock has a little screen. What the cursor writes there: "@echo on"
  const WORD = '@echo on', SCREEN = { w: .080, h: .040, cw: 320, ch: 160, font: 52, x: 30 };
  let written = -1;
  function lockScreen(t) {
    const n = clamp(Math.floor((t - TYPE) * 24), 0, WORD.length), c = lockScreen.canvas = lockScreen.canvas || document.createElement('canvas'), x = c.getContext('2d'), k = SCREEN;
    if (c.width !== 512) { c.width = 512; c.height = 256; }
    x.setTransform(512 / k.cw, 0, 0, 256 / k.ch, 0, 0); x.font = k.font + 'px EchoMono, monospace'; x.textBaseline = 'middle';
    if (n !== written || !stage.art.lock) { written = n; x.fillStyle = '#000'; x.fillRect(0, 0, k.cw, k.ch); x.fillStyle = '#fff'; x.fillText(WORD.slice(0, n), k.x, k.ch / 2); stage.paint('lock', c, 0, 0, true); }
    const left = k.x + x.measureText(WORD.slice(0, n)).width + k.font * .30;
    return { at: [(left / k.cw * 2 - 1) * k.w * LS, 0, .044 * LS], half: [k.font * .25 / k.cw * 2 * k.w * LS, k.font * .48 / k.ch * 2 * k.h * LS] };
  }

  // ---------- the wall: every photo on the first screen becomes letters ----------
  function buildWall(photos) {
    const bottom = V.ch * (1 - FLOOR) / 2, k = Math.min(scale, 2048 / Math.max(V.cw, bottom)), art = document.createElement('canvas'), points = [];
    art.width = Math.ceil(V.cw * k); art.height = Math.ceil(bottom * k);
    const x = art.getContext('2d'), tiny = document.createElement('canvas'), y = tiny.getContext('2d', { willReadFrequently: true });
    const cw = small ? 9.2 : 13, ch = small ? 14.5 : 20; let sum = [0, 0, 0, .001];
    firstTiles().forEach(({ r, i }) => {
      const nx = Math.max(2, Math.round(r.width / cw)), ny = Math.max(2, Math.round(r.height / ch)), pic = photos && photos[i];
      tiny.width = nx; tiny.height = ny; y.fillStyle = '#555'; y.fillRect(0, 0, nx, ny); x.fillStyle = '#17171d'; x.fillRect(r.left * k, r.top * k, r.width * k, r.height * k);
      let dots = null; if (pic) try { y.imageSmoothingQuality = 'high'; y.drawImage(pic, 0, 0, nx, ny); dots = y.getImageData(0, 0, nx, ny).data; x.drawImage(pic, r.left * k, r.top * k, r.width * k, r.height * k); } catch (_) { dots = null; }
      const light = Array.from({ length: nx * ny }, (_, n) => (dots ? (dots[n * 4] * .3 + dots[n * 4 + 1] * .59 + dots[n * 4 + 2] * .11) / 255 : .25 + .4 * fixed(n, i + 3)));
      const list = [...light].sort((a, b) => a - b), lo = list[Math.floor(list.length * .02)], hi = Math.max(lo + .12, list[Math.floor(list.length * .98)]);
      for (let b = 0; b < ny; b++) for (let a = 0; a < nx; a++) {
        const n = b * nx + a, l = clamp((light[n] - lo) / (hi - lo), 0, 1), rgb = dots ? [0, 1, 2].map((q) => dots[n * 4 + q] / 255) : [light[n], light[n], light[n] * 1.15], big = Math.max(...rgb, .05);
        const [px, py] = place(r.left + (a + .5) / nx * r.width, r.top + (b + .5) / ny * r.height), w = r.width / nx / V.cw * V.wide, h = r.height / ny / V.ch;
        if (py < FLOOR) continue;
        const c = rgb.map((v) => clamp(mix(.96, v / big, .16) * (.30 + .85 * l), 0, 1.15)), g = Math.round(Math.pow(l, .85) * 63), seed = fixed(n, i + 11); sum = sum.map((v, q) => v + (q < 3 ? c[q] : 1));
        [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach((q) => points.push(...q, px, py, w, h, g, ...c, seed));
      }
    });
    if (points.length) stage.build(points, art, [-V.wide, 1, 1 / (2 * V.wide), -1 / (1 - FLOOR)]);
    V.shine = sum.slice(0, 3).map((v) => v / sum[3]);
  }
  // The photos that can be seen without scrolling
  const firstTiles = () => [...document.querySelectorAll('.spread .tile')].slice(0, 40).map((el) => ({ el, i: +el.dataset.i, r: el.getBoundingClientRect() })).filter(({ r }) => r.width && r.top < V.ch * (1 - FLOOR) / 2);

  // ---------- chains: a row of points that pull on each other. Gravity does the rest ----------
  const lockAt = () => [0, clamp((V.top + FLOOR) / 2 + .02, -.62, .1), .16];
  const arrive = (i) => CUT[0] + [1.02, 1.17, 1.30, 1.42][i];            // when every chain slams into place
  function hangChains() {
    const lock = lockAt(), w = V.wide, x = w - (w > 1 ? .066 : .062);
    ropes = [[-x, 1.10], [x, 1.10], [-w - .12, FLOOR + .10], [w + .12, FLOOR + .16]].map(([ex, ey], i) => {
      const E = [ex, ey, .10 + i * .012], end = plus(lock, [(i % 2 ? 1 : -1) * .05 * LS, (i < 2 ? .10 : -.02) * LS, 0]), far = Math.hypot(...end.map((v, q) => v - E[q])), n = Math.max(5, Math.round(far * 1.02 / (PITCH * S)));
      const p = Array.from({ length: n + 1 }, (_, j) => { const k = j / n, q = lerp(E, end, k); q[1] -= .055 * Math.sin(Math.PI * k); return q; });
      return { p, old: p.map((q) => [...q]), step: far / n, pin: [...E], on: true };
    });
    broken = false;
  }
  function breakChains() {
    broken = true; const lock = lockAt();
    ropes.forEach((c, i) => { c.old = c.p.map((p, j) => { const k = j / (c.p.length - 1), d = norm(p.map((v, q) => v - lock[q])), f = Math.pow(k, 3) * .045; return [p[0] - d[0] * f, p[1] - (d[1] * f + k * k * .010), p[2] - .022 * k * k * (.5 + fixed(j, i + 40))]; }); if (i > 1) c.pin = null; });
  }
  function swing(dt) {
    const steps = Math.min(6, Math.max(1, Math.round(dt * 120))), h = 1 / 120;
    for (let q = 0; q < steps; q++) ropes.forEach((c, i) => {
      if (!c.on) return;
      c.p.forEach((p, j) => {
        const o = c.old[j], push = c.pin ? (rush * 1.4 + .10 * Math.sin(clock * .8 + j * .13 + i * 2)) * j / c.p.length : 0;
        for (let a = 0; a < 3; a++) { const v = (p[a] - o[a]) * .9955; o[a] = p[a]; p[a] += v + (a === 1 ? -6.5 : a === 0 ? push * (i ? -1 : 1) : -(p[2] - .10) * 6) * h * h; }
      });
      for (let r = 0; r < 14; r++) {
        if (c.pin) c.p[0] = [...c.pin];
        for (let j = 0; j < c.p.length - 1; j++) {
          const a = c.p[j], b = c.p[j + 1], d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], l = Math.hypot(...d) || .001, f = (l - c.step) / l, wa = c.pin && !j ? 0 : .5, wb = 1 - wa;
          for (let q1 = 0; q1 < 3; q1++) { a[q1] += d[q1] * f * wa; b[q1] -= d[q1] * f * wb; }
        }
      }
      if (c.p.every((p) => p[1] < -2.4)) c.on = false;
    });
  }
  function link(a, b, i, big) {
    const X = norm(b.map((v, q) => v - a[q])), Y0 = norm(cross([0, 0, 1], X)), Z0 = cross(X, Y0), an = (i % 2 ? 1.30 : -.27) + .12 * Math.sin(i * 1.7), c = Math.cos(an), s = Math.sin(an);
    const Y = Y0.map((v, q) => v * c + Z0[q] * s), Z = cross(X, Y);
    return [...X.map((v) => v * big), 0, ...Y.map((v) => v * big), 0, ...Z.map((v) => v * big), 0, ...a.map((v, q) => (v + b[q]) / 2), 1];
  }

  // ---------- where the cursor is during the film ----------
  const onChain = (v) => { const p = ropes[1].p, x = clamp(1 - v, 0, .9999) * (p.length - 1), i = Math.floor(x); return lerp(p[i], p[i + 1], x - i); };
  function cursorAt(t, term) {
    const lock = lockAt(), size = small ? .017 : .022;
    if (t < CUT[0]) {                                                    // in the terminal. Then it jumps out of the screen
      const k = clamp((t - 1.80) / (CUT[0] - 1.80), 0, 1), e = k * k, p = plus(term.at, [e * .02 - term.at[0] * e * .9, -term.at[1] * e * .9 + .16 * Math.sin(k * 3.1), e * 2.2]);
      return { p, half: term.half, on: t > 1.70 || held > .15 ? 1 : +((t * 2.6) % 1 < .62 || t % .4 < .3) };
    }
    if (t < CUT[1]) { const w = walkAt(t), h = handOf(w); return { p: [w.foot[0] + .40 * w.high, h[1] + .02 * w.high * Math.sin(w.walk) + .10 * w.high * w.up, w.foot[2] - .02], half: h.slice(3), on: 1 }; }
    const run = clamp((t - CUT[1]) / .98, 0, 1), v = mix(.70, .05, run * run * (1.7 - .7 * run)), ride = plus(onChain(v), [Math.cos(t * 13) * .040 * S, Math.sin(t * 13) * .030 * S + .02, .045 * S + .02 * Math.sin(t * 13)]);
    const seat = lockScreen(t), aim = plus(lock, seat.at);
    if (t < HIT) {                                                       // it runs down the chain, jumps onto the lock, and types
      const a = smooth(TYPE - .26, TYPE - .02, t), p = lerp(ride, aim, a); p[1] += .06 * LS * Math.sin(a * Math.PI); p[2] += .05 * Math.sin(a * Math.PI);
      return { p, half: lerp([size * .5, size * .95], seat.half, a), on: t < TYPE + .36 || (t * 6) % 1 < .6 ? 1 : 0 };
    }
    const k = clamp((t - HIT) / (LAND - HIT), 0, 1), e = 1 - Math.pow(1 - k, 3), goal = homeOf(), high = [mix(lock[0], goal[0], .3), .55, 1.0];
    return { p: lerp(lerp(aim, high, e), lerp(high, goal, e), e), half: lerp(seat.half, goal.slice(3), e), on: 1 };
  }
  // ---------- the figure: where it stands on the page. First on top of the first photo, later on the tape at the end ----------
  const self = { yaw: 0, pitch: 0, hop: -9, forms: [0, 0], say: null };
  function spots(sy) {
    const px = V.cw * (V.wide > 1 ? .715 : .735), want = V.cw < 360 ? 76 : small ? 96 : 178, top = (1 - V.top) / 2 * V.ch;
    // a long title needs the place: then the figure is smaller, so it never stands in front of the letters
    const free = title && title.right > px - want * .52 ? clamp(top - title.bottom - 4, 52, want) : want;
    return [{ foot: [place(px, 0)[0], V.top + sy - .004, .03], high: free / V.ch * 2 }, { foot: [0, (V.foot === null ? -9 : V.foot) - .118, .12], high: (small ? 104 : 150) / V.ch * 2 }].map((p) => ({ ...p, seen: p.foot[1] > -1.02 && p.foot[1] + p.high < 1.25 }));
  }
  const handOf = (p) => [p.foot[0] - .40 * p.high, p.foot[1] + .47 * p.high, p.foot[2] + .02, .042 * p.high, .078 * p.high];      // here it holds the cursor, like a lantern
  // At home the cursor hangs in the figure's hand
  const homeOf = () => { const p = spots(playing ? 0 : scrollY / V.ch * 2); return handOf(p[1].seen && !p[0].seen ? p[1] : p[0]); };
  // In the film it walks over the big floor to the wall and looks up
  function walkAt(t) {
    const u = t - CUT[0], k = clamp(u / 1.55, 0, 1), e = 1 - Math.pow(1 - k, 1.7), step = e * 7 * Math.PI, high = small ? .25 : .29;
    return { foot: [mix(-V.wide * .26, -V.wide * .02, e) + (V.wide > 1 ? .10 : .03), FLOOR + .003 + Math.abs(Math.sin(step)) * .030 * (1 - k * k), mix(3.95, .80, e)], high, walk: step, lean: .10 * Math.sin(step) * (1 - k), up: smooth(1.2, 1.7, u) };
  }

  function filmCamera(t) {
    const lock = lockAt(), w = V.wide, shake = (a, f) => [Math.sin(t * f) * a, Math.cos(t * f * 1.27 + 1) * a, 0];
    let eye, at, roll = 0, zoom = 1 / AWAY, focus = 2;
    if (t < CUT[0]) {
      const p = paper(), k = smooth(.55, 1.42, t), j = Math.pow(clamp((t - 1.82) / (CUT[0] - 1.82), 0, 1), 3);
      eye = lerp(lerp([-p.w * .62, p.h * .30, .80], [0, 0, w > 1 ? 2.35 : 2.55], k), [0, 0, .5], j); at = lerp([-p.w * .40, p.h * .62, 0], [0, 0, 0], k); roll = -.05 * (1 - k); focus = eye[2];
      eye = plus(eye, shake(.004, 2.1));
    } else if (t < CUT[1]) {
      const u = (t - CUT[0]) / (CUT[1] - CUT[0]), e = 1 - Math.pow(1 - u, 2.2), hit1 = Math.exp(-Math.max(0, t - arrive(3) - .28) * 9) * (t > arrive(3) + .28 ? 1 : 0);
      eye = plus(lerp([-w * .26 + (w > 1 ? .24 : .12), -1.06, 5.05], [w * .10, -.86, w > 1 ? 3.25 : 3.45], e), shake(.004 + .030 * hit1, hit1 ? 60 : 1.7)); at = [mix(-w * .10, 0, e), mix(-.62, -.28, e), 0]; roll = mix(-.06, .012, e); focus = 3.5;
    } else if (t < HIT) {
      const k = clamp((t - CUT[1]) / 1.0, 0, 1), v = mix(.88, .10, k * k * (1.6 - .6 * k)), b = smooth(CUT[1] + .62, TYPE + .02, t), near = .34 * S;
      eye = lerp(plus(onChain(v), [-.05, -.115 * S, near]), plus(lock, [.045 * LS, -.045 * LS, .40 * LS - .05 * LS * smooth(TYPE, HIT, t)]), b); at = lerp(plus(onChain(v - .20), [0, 0, 0]), plus(lock, [0, .012 * LS, 0]), b); roll = mix(.42, -.05, b); zoom = .50; focus = near;
      eye = plus(eye, shake(.0022, 3));
    } else {
      const k = clamp((t - HIT) / (LAND - HIT), 0, 1), e = 1 - Math.pow(1 - k, 3.6), sh = .05 * Math.exp(-(t - HIT) * 6) * (1 - k);
      eye = plus(lerp(plus(lock, [.045 * LS, -.045 * LS, .35 * LS]), [0, 0, AWAY], e), shake(sh, 55)); at = lerp(plus(lock, [0, .012 * LS, 0]), [0, 0, 0], e); roll = mix(-.05, 0, e) + .16 * Math.sin(k * Math.PI) * (1 - k) * (1 - k); zoom = mix(.50, 1 / AWAY, Math.pow(e, .8)); focus = mix(.5, AWAY, e);
    }
    return { ...look(eye, at, roll, zoom), focus };
  }

  // ============================================================
  //  Where everything is at this moment. t = film time, or -1 for the normal page
  // ============================================================
  function moment(t) {
    const film = t >= 0, w = V.wide, lock = lockAt(), after = film ? t - HIT : 99, sy = film ? 0 : scrollY / V.ch * 2, view1 = !film && !$('lightbox').hidden;
    const cam = film ? filmCamera(t) : look([0, 0, AWAY], [0, 0, 0], 0, 1 / AWAY), one = film && t < CUT[0], two = film && !one && t < CUT[1], three = film && !one && !two && after < 0;
    const s = { ...cam, time: clock, wide: w, film: null, screens: [], selves: [], metal: [], tapes: [], glows: [], taps: new Float32Array(18), dim: 1, mirror: 0, wall: false, meColor: ORANGE, travel: clock * .035, speed: 0, lock: lock.slice(0, 2), glowAt: V.shine || [.3, .3, .3], wash: 0, cell: (small ? 13 : 17) * scale };
    // the light goes on after the lock is broken, and it needs a moment, like an old lamp
    const lamp = after < .05 ? 0 : after < .11 ? .9 : after < .17 ? .15 : after < .23 ? 1 : after < .28 ? .4 : 1;
    s.power = one ? 0 : two ? .62 * smooth(0, .5, t - CUT[0]) : three ? .5 : mix(.4, 1, film ? lamp : 1); s.leak = !film ? 1 : after < 0 ? 0 : lamp * smooth(0, 1.1, after);
    if (view1) { s.power = .5; s.leak = .42; }
    for (let i = 0; i < 6; i++) { const q = taps[i]; s.taps.set(q ? [q.x, q.y, clock - q.at] : [0, 0, 9], i * 3); }

    const dot1 = (p, rx, ry, g, c, a) => s.glows.push([...p, rx, ry, g, a, ...c]);
    let m;                                                               // the cursor: where, how big, how bright
    if (film) {
      const term = one ? terminal(t) : null; if (one) s.screens.push({ ...term, art: 'term', on: smooth(0, .10, t) * (1 - smooth(CUT[0] - .10, CUT[0], t)) });
      m = cursorAt(t, term);
      for (let i = 9; i > 0; i--) { const u = t - i * .014, cut = one ? 1.80 : two ? CUT[0] : CUT[1]; if (u < cut) continue; const g = cursorAt(u, term); dot1(g.p, g.half[0] * (1 - i * .05), g.half[1] * (1 - i * .05), -2, ORANGE, .30 * (1 - i / 10)); }
    } else {
      const home = homeOf(), size = small ? .010 : .013;
      m = { p: [me.x, me.y, .16], half: [mix(size, home[3], me.big), mix(size * 1.9, home[4], me.big)], on: view1 ? 0 : 1 };
      me.trail.forEach((q, i) => dot1([q[0], q[1], .155], m.half[0] * .8, m.half[1] * .8, -2, ORANGE, view1 ? 0 : .16 * (i / me.trail.length) * clamp(Math.hypot(me.vx, me.vy) * .5, 0, 1)));
    }
    s.me = m.p; const at2 = seenAt(cam.vp, m.p); s.meAt = [...at2, m.on * (one ? 0 : film ? .55 : .62)];
    if (m.on) { dot1(m.p, m.half[0], m.half[1], -2, [1, .52, .26], 1); const h = Math.max(...m.half); dot1(m.p, h * 4.2 + .02, h * 4.2 + .02, -1, ORANGE, .42); }
    s.meColor = ORANGE.map((c) => c * (view1 ? 0 : m.on ? 1 : .35));

    // --- the figure itself. When it comes or goes, its letters fly together or apart
    const stand = (p, form, pose, walk, lampAt) => {
      if (form <= .01) return;
      const l = lampAt.map((v, i) => (v - p.foot[i]) / p.high), d = Math.hypot(l[0], l[1] - .5), px = p.high / 2 * V.ch;
      s.selves.push({ foot: p.foot, high: p.high, lamp: [l[0], l[1], .24], pose, walk, form, rows: film && !(after > 0) ? 30 : clamp(px / (small ? 4.0 : 5.6), 18, 34), glowing: 1 / (1 + Math.max(0, d - .45) * 1.2) });
      if (form < .98) for (let i = 0; i < 26; i++) { const [a, b, c] = [51, 52, 53].map((q) => fixed(i, q)), o = (1 - form) * mix(.2, 1.1, c), an = b * 6.28 + o * 2; dot1([p.foot[0] + ((a - .5) * .5 + Math.cos(an) * o) * p.high, p.foot[1] + (b + Math.sin(an) * o * .8) * p.high, p.foot[2] + .02], .013 * S * .62, .013 * S, Math.floor(20 + 43 * fixed(i, Math.floor(clock * 9))), [.95, .91, .84], .9 * Math.sin(clamp(form, 0, 1) * Math.PI)); }
    };
    const open = 1 - Math.max(0, 1 - Math.abs(((clock * 1.0) % 3.7) - .12) / .10) - Math.max(0, 1 - Math.abs(((clock * 1.0) % 9.1) - .42) / .10), sway1 = .030 * Math.sin(clock * .9);
    if (two) { const p = walkAt(t); stand(p, smooth(0, .25, t - CUT[0]), [Math.PI + .25 * Math.sin(p.walk * .5) * (1 - p.up), -.45 * p.up, 1, p.lean], p.walk, m.p); }
    else if (film && after > .85) stand(spots(0)[0], smooth(.85, 1.6, after), [mix(-.9, 0, smooth(1.2, 1.7, after)), 0, clamp(open, .05, 1), sway1], clock, m.p);
    else if (!film && !view1) spots(sy).forEach((p, i) => {
      if (!p.seen) return; const j = clock - self.hop, up = j < .62 ? Math.abs(Math.sin(j / .31 * Math.PI)) * (j < .31 ? .24 : .09) : 0;
      stand({ ...p, foot: plus(p.foot, [0, up * p.high, 0]) }, smooth(0, 1, self.forms[i]), [self.yaw, self.pitch, clamp(open, .05, 1), sway1 - clamp(rush * .10, -.2, .2)], clock + rush, m.p);
    });
    // on the chain it travels as pure text: the letters stream behind the light
    if (three) for (let i = 0; i < 34; i++) { const u = t - .02 - i * .0125; if (u < CUT[1] || u > TYPE + .1) continue; const g = cursorAt(u, null).p, r = .004 + i * .0011; dot1(plus(g, [r * Math.sin(i * 2.4 + t * 9), r * Math.cos(i * 1.9 + t * 7), .01 * Math.sin(i)]), .0075 * S * .62, .0075 * S, Math.floor(20 + 43 * fixed(i, Math.floor(t * 18))), [.95, .91, .84], .85 * (1 - i / 34)); }

    // --- the wall. On the page the real photos lie exactly in front of it. It stays a moment longer, until they are all loaded
    s.wall = film ? !one : landed > 0 && clock - landed < 2.2 && scrollY < 3;
    s.fly = film ? (t - CUT[0] + .22) * 1.12 : 9; s.hit = film ? Math.max(0, after - .04) : 9; s.hot = three ? .50 : two ? 1.05 : 1.0;
    s.mirror = film ? (two || three ? 1 : 1 - smooth(LAND - .5, LAND, t)) : 0; s.wash = film && !one ? smooth(.4, 1.3, s.fly) * (1 - smooth(LAND - .6, LAND, t)) * .55 : 0;

    // --- metal
    const seen = !view1 && (film ? !one : sy < 2.6);
    if (seen) ropes.forEach((c, i) => {
      if (!c.on) return;
      let pts = c.p;
      if (film && after < 0) {
        const u = t - arrive(i); if (u < -.16) return;
        const k = clamp((u + .16) / .16, 0, 1), n = pts.length - 1; pts = pts.map((p, j) => { const v = j / n, q = lerp(c.pin, p, k); q[1] += Math.sin(v * Math.PI) * (.30 * (1 - k) + .035 * Math.exp(-Math.max(u, 0) * 7) * Math.sin(u * 46)); q[2] += .25 * (1 - k) * v; return q; });
      }
      for (let j = 0; j < pts.length - 1; j++) { const a = pts[j], b = pts[j + 1]; if (a[1] + sy > 1.6 || a[1] + sy < -1.7) continue; s.metal.push(['link', link(sy ? [a[0], a[1] + sy, a[2]] : a, sy ? [b[0], b[1] + sy, b[2]] : b, j, S), film ? 1 : .92]); }
    });
    if (film && !one && t > arrive(3) + .10) {
      const u = t - arrive(3) - .28, drop = clamp((u + .18) / .18, 0, 1), d = Math.max(0, after), rock = u > 0 ? .10 * Math.exp(-u * 5) * Math.sin(u * 30) : 0;
      if (d < 1.6) {
        const base = plus(lock, [0, 0, 1.6 * (1 - drop) * (1 - drop)]), big = size3(LS, LS, LS);
        const body = chain(move(...plus(base, [-.35 * d, .9 * d - 2.6 * d * d, 1.15 * d])), turnZ(rock + d * 3.1), turnX(d * 5.2), big), top = chain(move(...plus(base, [.55 * d, 1.7 * d - 2.2 * d * d, 1.4 * d])), turnZ(rock - d * 7), turnY(d * 4), big);
        s.metal.push(['shackle', chain(top, move(0, .062, 0)), 1], ['body', body, 1]);
        if (t > CUT[1] || d > 0) { lockScreen(Math.min(t, HIT)); s.screens.push({ art: 'lock', m: chain(body, move(0, 0, .0385), size3(SCREEN.w, SCREEN.h, 1)), dots: [160, 80], on: smooth(TYPE - .30, TYPE - .2, t) * (1 - smooth(0, .5, d)) }); }
      }
    }
    if (film && after > 0 && after < 1.7) for (let i = 0; i < (small ? 16 : 26); i++) {      // loose links fly past the camera
      const [a, b, c, e] = [61, 62, 63, 64].map((q) => fixed(i, q)), an = a * 6.283, d = after, sp = mix(.5, 1.7, b), p = plus(lock, [Math.cos(an) * sp * d, (Math.sin(an) * sp + .7) * d - 2.4 * d * d, mix(.4, 2.6, c) * d]);
      if (p[1] > -1.6 && p[2] < cam.eye[2] - .06) s.metal.push(['link', chain(move(...p), turnX(e * 6 + d * mix(4, 13, a)), turnY(b * 6 + d * mix(-9, 9, c)), size3(S, S, S)), 1]);
    }

    // --- police tape: two in the film. One stays on the page, where the photos begin, and two cross at the end of the page
    const high = small ? .040 : .052, tape = (p, wave, turn1, seed, dim = 1) => s.tapes.push({ p, high, wave, turn: turn1, seed, dim });
    const bow = (a, b, sag, z) => [a, plus(lerp(a, b, .33), [0, -sag, z]), plus(lerp(a, b, .66), [0, -sag, z * .6]), b];
    const stay = [[-w - .3, V.top - .10, -.10], [w + .3, V.top + (w > 1 ? .13 : .10), -.10]];      // behind the photos, like on the real page
    if (film && !one) {
      const loose = smooth(.0, LAND - HIT - .1, after), blow = after > 0 ? Math.sin(clamp(after / 1.25, 0, 1) * Math.PI) : 0, reach = (i) => 1 - Math.pow(1 - clamp((t - CUT[0] - 1.62 - i * .16) / .26, 0, 1), 3);
      const k1 = reach(0), k2 = reach(1), a0 = [-w - .5, V.top - .36, .24], a1 = [w + .5, V.top - .06, .22], b0 = [w + .5, FLOOR + .17, .30], b1 = [-w - .5, FLOOR + .42, .28];
      if (k1 > 0) tape(bow(lerp(a0, stay[0], loose), lerp(lerp(a0, a1, k1), stay[1], loose), mix(.03, .045, loose), .5 * blow + .02 * loose), .004 + .09 * (1 - k1) + .10 * blow, .25 + blow * 1.5, 1);
      if (k2 > 0 && after < 1.3) { const d = Math.max(0, after); tape(bow(plus(lerp(b0, b1, k2), [-1.5 * d, 1.4 * d, 1.1 * d]), plus(b0, [1.2 * d, -1.0 * d, 1.5 * d]), .03 - 1.2 * d, 1.5 * d), .004 + .09 * (1 - k2) + .16 * d, .2 + d * 5, 4); }
    } else if (!film && !view1) {
      if (sy < 2.4 - V.top) tape(bow(...stay.map((p) => [p[0], p[1] + sy, p[2]]), .045, .02), .012 + clamp(Math.abs(rush) * .6, 0, .05), .28, 1);
      if (V.foot !== null) { const y = V.foot; if (y > -1.4 && y < 1.4) { tape(bow([-w - .3, y - .05, .02], [w + .3, y - .20, .02], .03, .06), .010, .22, 7); tape(bow([-w - .3, y - .24, .10], [w + .3, y - .04, .10], .03, .10), .010, .25, 9); } }
    }

    // --- the title
    if (title && !view1 && (film ? after > .30 : sy < 2.2)) s.title = { m: sheet(title.left, title.top - (film ? 0 : scrollY), title.wide, title.high), pour: film ? clamp((after - .34) / 1.32, 0, 1) : 1, tilt: tilt + lean + (film ? .35 * (1 - smooth(.3, 1.9, after)) : 0) };

    // --- dust made of letters, and sparks
    const dust = view1 || one ? 0 : small ? 16 : 34;
    for (let i = 0; i < dust; i++) {
      const [a, b, c, e] = [71, 72, 73, 74].map((q) => fixed(i, q)), z = mix(-1.6, 1.35, c), y = ((b * 3.2 + clock * mix(.018, .05, e) + sy * mix(.5, 1.25, c)) % 3.2 + 3.2) % 3.2 - 1.6, size = mix(.010, .022, a * a) * (small ? .9 : 1);
      dot1([(a * 2 - 1) * w * 1.35 + .05 * Math.sin(clock * .3 + i), y, z], size * .62, size, Math.floor(20 + fixed(i, Math.floor(clock * .8 + e * 9)) * 43), i % 5 ? [.55, .60, .80] : ORANGE, mix(.10, .42, e) * (film && after < 0 ? .6 : 1));
    }
    if (film && after > 0 && after < 1.5) for (let i = 0; i < (small ? 46 : 80); i++) {
      const [a, b, c, e] = [81, 82, 83, 84].map((q) => fixed(i, q)), k = 1 - Math.exp(-after * mix(2, 4.5, a)), an = b * 6.283, sp = mix(.15, 1.5, c * c), p = plus(lock, [Math.cos(an) * sp * k, Math.sin(an) * sp * k - .9 * after * after * e, .1 + e * 1.1 * k]), size = mix(.004, .012, e);
      dot1(p, size * (i % 3 ? .62 : 1.4), size, i % 3 ? Math.floor(30 + 33 * fixed(i, Math.floor(t * 14))) : -1, i % 4 ? [1, .72, .42] : [1, 1, 1], (1 - smooth(.2, mix(.6, 1.5, a), after)) * 1.3);
    }
    if (three) for (let i = 0; i < 14; i++) {                            // the cursor scratches sparks out of the metal
      const born = CUT[1] + i * .07, u = t - born; if (u < 0 || u > .35 || born > HIT - .5) continue;
      const g = cursorAt(born, null).p; for (let j = 0; j < 3; j++) dot1(plus(g, [(fixed(i * 3 + j, 91) - .5) * u * .9, (.45 * fixed(i * 3 + j, 92) - 1.4 * u) * u, (fixed(i * 3 + j, 93) - .3) * u * .7]), .0028, .0028, -1, [1, .7, .35], 1.6 * (1 - u / .35));
    }

    if (film) {
      // motion blur: where was every place on the screen 1/50 second ago?
      const from = one ? 0 : two ? CUT[0] : three ? CUT[1] : HIT, old = filmCamera(Math.max(from, t - (three ? .011 : .018))), was = (x, y) => { const q = plus(plus(plus(cam.eye, cam.F, cam.focus), cam.R, x * cam.lens[0] * cam.focus), cam.U, y * cam.lens[1] * cam.focus), o = seenAt(old.vp, q); return [x - o[0], y - o[1]]; };
      const p0 = was(0, 0), px = was(.5, 0), py = was(0, .5), turn = [(px[0] - p0[0]) * 2, (py[0] - p0[0]) * 2, (px[1] - p0[1]) * 2, (py[1] - p0[1]) * 2], end = 1 - smooth(LAND - .55, LAND - .02, t);
      const l2 = seenAt(cam.vp, lock), edge = (c) => Math.exp(-Math.max(0, t - c) * 9) * (t >= c ? 1 : 0);
      s.film = { turn, push: p0, lock: l2, shock: Math.max(0, after), flash: after >= 0 ? Math.exp(-after * 7.5) * .95 : 0, split: .010 + .05 * edge(CUT[0]) + .05 * edge(CUT[1]) + (after >= 0 ? .16 * Math.exp(-after * 3) : 0) + (two ? .035 * edge(arrive(3) + .28) : 0), much: mix(.55, 1.0, one ? 1 : .6), bars: w > 1 ? .13 * smooth(CUT[0] - .02, CUT[0] + .02, t) * (1 - smooth(HIT, HIT + .5, t)) : 0, on: end };
    } else {
      s.travel += sy * .55; s.speed = clamp(Math.abs(rush) * .5, 0, .8);
      s.roomEye = [clamp(lean, -.3, .3) * .5, 0, AWAY];
    }
    return s;
  }

  // ============================================================
  //  THE CLOCKWORK
  // ============================================================
  const sharpest = () => Math.min(window.devicePixelRatio || 1, small ? 2 : 1.5);      // more than this no eye can see on moving things
  function measure() {
    const w = Math.max(1, Math.round(canvas.clientWidth * scale)), h = Math.max(1, Math.round(canvas.clientHeight * scale));
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    stage.size(w, h);
    const grid = $('grid').getBoundingClientRect(), foot = $('contact'), f = foot.hidden ? null : foot.getBoundingClientRect(), key = V.cw + '|' + V.ch;
    V.cw = canvas.clientWidth; V.ch = canvas.clientHeight; V.wide = V.cw / V.ch;
    V.top = 1 - (grid.top + scrollY) / V.ch * 2;
    V.foot = f ? 1 - (f.top + (small ? 132 : 158)) / V.ch * 2 : null;
    if (!ropes.length || (!playing && key !== V.cw + '|' + V.ch)) { hangChains(); if (!playing) { breakChains(); ropes[2].on = ropes[3].on = false; settle(); } }
  }
  // Without a film nobody saw the chains break: let them hang still already
  function settle() {
    ropes.forEach((c) => { if (c.pin) { c.p = c.p.map((_, j) => [c.pin[0], c.pin[1] - j * c.step, .10]); c.old = c.p.map((p) => [...p]); } });
    if (V.wide <= 1) ropes[0].on = false;                               // a phone has room for one chain next to the title
  }
  // A word is never cut in half, and a long name never fills the whole screen: the letters get smaller until it fits
  function fitTitle() {
    const h = $('title'), key = h.textContent + '|' + h.parentNode.clientWidth;
    if (h.dataset.fit === key) return;
    h.dataset.fit = key; h.style.fontSize = h.style.maxWidth = ''; h.style.overflowWrap = 'normal'; h.style.maxWidth = h.clientWidth + 'px';      // the box keeps its width while the letters shrink
    const size = parseFloat(getComputedStyle(h).fontSize), wide = h.scrollWidth > h.clientWidth + 1 ? h.clientWidth / h.scrollWidth * .98 : 1;
    if (wide < 1) h.style.fontSize = size * Math.max(.5, wide) + 'px';
    const tall = h.offsetHeight / (innerHeight * .30); if (tall > 1) h.style.fontSize = Math.max(26, size * Math.max(.5, wide) / Math.sqrt(tall)) + 'px';
    h.style.overflowWrap = '';
  }
  function drawTitle() {
    fitTitle();
    const h = $('title'), r = h.getBoundingClientRect(), key = [h.textContent, h.hidden, Math.round(r.left), Math.round(r.top + scrollY), Math.round(r.width), Math.round(r.height), V.cw].join('|');
    if (key === titleKey) return;
    titleKey = key; title = titlePicture(h);
    if (title) stage.paint('title', title.out, title.w, title.h); title && (title.out = null);
    document.body.classList.toggle('th-metal', !!title);
  }

  function frame(now) {
    if (running !== true) return;
    requestAnimationFrame(frame);
    try { tick(now); } catch (e) { giveUp(e); }                         // a drawing problem must never block the photos
  }
  function tick(now) {
    if (now - last < 11) return;                                        // some screens ask for 120 pictures a second. 60 look the same and keep the phone cool
    let raw = Math.max(0, now - last) / 1000;
    if (raw > 3) raw = 0;                                               // the page was asleep in another tab
    last = now;
    if (!ready || !stage) return;
    const dt = Math.min(raw, .05);
    clock += dt;
    if (playing) {
      if (filmTime >= 0) {
        if (filmTime + raw > HOLD && !wallReady && held < 3.2) { held += raw; filmTime = HOLD; } else filmTime += raw;      // real time, so the film is equally long on every phone
      } else {                                                          // hidden rehearsal first: every scene is drawn once, so nothing has to be prepared during the film
        measure();
        if (warm === 0) { canvas.style.opacity = '0'; drawTitle(); if (!stage.wall) buildWall(null); }
        const scene = [1, 3.9, TYPE + .1, HIT + .3, HIT + 1.2][warm];
        if (scene) stage.draw(moment(scene));
        else {                                                          // then a stopwatch: how many pixels can this phone draw 60 times a second?
          const wait = () => gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4)); wait();
          const from = performance.now(); [3.9, HIT + .3].forEach((t) => { stage.draw(moment(t)); wait(); });
          const ms = (performance.now() - from) / 2;
          if (ms > 13) scale = Math.max(Math.min(scale, 1.1), scale * Math.sqrt(13 / ms));
          filmTime = 0; canvas.style.opacity = '';
        }
        warm++; last = performance.now(); if (filmTime < 0) return;
      }
      // still struggling? Fewer pixels, then no glow. Far too slow even then: go straight to the photos
      lag = raw > .2 ? lag + 1 : 0;
      if (lag > 1) { scale = Math.max(.45, scale * .62); stage.bloom = false; }
      stuck = raw > .4 && scale <= .46 ? stuck + 1 : 0;
      if (stuck > 3) { endFilm(); return; }
      if (filmTime >= HIT) { if (!broken) breakChains(); if (V.wide <= 1 && filmTime > HIT + .25) ropes[0].pin = null; swing(dt); }
      if (filmTime >= LAND) enter();
      if (filmTime >= LENGTH) endFilm();
    } else {
      // --- nothing to see behind a window: rest. Behind a big photo the room stays alive, but calm and dark
      if (document.hidden || !$('dlModal').hidden || !$('sendModal').hidden || !$('guide').hidden) return;
      const where = canvas.clientWidth + '|' + canvas.clientHeight + '|' + Math.round(scrollY) + '|' + document.documentElement.scrollHeight + '|' + $('lightbox').hidden;
      if (calm) clock = 20;
      if (calm && drawnAt === where && titleKey) return;                // "reduce motion": one still picture
      rest = drawnAt !== where ? 0 : rest + 1; drawnAt = where;
      if (lazy && rest % 2) return;
      frames++; if (raw > .040) slowOnes++;                             // 33 ms is normal: phones that save power draw 30 pictures a second
      if (frames >= 60) {
        if (slowOnes > 36) { if (!lazy) lazy = true; else scale = Math.max(1.2, scale * .85); }
        frames = slowOnes = 0;
      }
    }
    measure();
    tilt = .13 * Math.sin(clock * .42) + .05 * Math.sin(clock * 1.1);
    if (!playing) {
      if (++titleWait % 12 === 1 || !titleKey) drawTitle();              // did the name, the language or the size of the page change?
      const jump = clamp((scrollY - oldScroll) / V.ch, -.3, .3); oldScroll = scrollY;
      rush += (jump / Math.max(dt, .008) - rush) * Math.min(1, dt * 9); if (!calm) swing(dt);
      lean += ((pointer && clock - pointer.at < 6 ? pointer.x * .45 : 0) - rush * .12 - lean) * Math.min(1, dt * 3);
      wander(dt);
    }
    stage.draw(moment(playing ? Math.max(0, filmTime) : -1));
  }

  // The cursor follows your finger or mouse. If nothing happens for a while, it goes home behind the title, or strolls along the page
  function wander(dt) {
    const home = homeOf(), awake = pointer && clock - pointer.at < 1.8, near = home[1] > -1 && home[1] < 1, sy = scrollY / V.ch * 2, all = spots(sy), stand = all[1].seen && !all[0].seen ? all[1] : all[0];
    all.forEach((p, i) => { self.forms[i] = calm ? 1 : clamp(self.forms[i] + (p.seen ? dt * 1.5 : -dt * 3), 0, 1); });
    // it looks at your finger or mouse, and sometimes just around
    const eye = [stand.foot[0], stand.foot[1] + stand.high * .76], look1 = pointer && clock - pointer.at < 4 ? [Math.atan((pointer.x * V.wide - eye[0]) * 2.4) * .72, Math.atan((pointer.y - eye[1]) * 1.6) * .38] : [.62 * Math.sin(clock * .37) * Math.sin(clock * .83), .12 * Math.sin(clock * .51)];
    self.yaw += (look1[0] - self.yaw) * Math.min(1, dt * 7); self.pitch += (look1[1] - self.pitch) * Math.min(1, dt * 7);
    const goal = awake ? [pointer.x * V.wide, pointer.y] : near ? home : [V.wide * .97 * Math.sign(Math.sin(clock * .11)), .55 * Math.sin(clock * .5)];
    if (calm || (!me.vx && !me.vy && !me.x)) { me.x = goal[0]; me.y = goal[1]; me.big = near ? 1 : 0; }
    const pull = awake ? 70 : 34, brake = awake ? 13 : 9.5; me.vx += (pull * (goal[0] - me.x) - brake * me.vx) * dt; me.vy += (pull * (goal[1] - me.y) - brake * me.vy) * dt;
    me.x += me.vx * dt; me.y += me.vy * dt;
    const there = !awake && near && Math.hypot(home[0] - me.x, home[1] - me.y) < .06; me.big += ((there ? 1 : 0) - me.big) * Math.min(1, dt * 10);
    me.trail.push([me.x, me.y]); if (me.trail.length > 9) me.trail.shift();
  }

  // Tap the figure and it hops and says something. Change the words if you like
  const SAY = {
    en: ['hi.', 'take your time.', 'all your photos were words first.', 'tap a heart to keep a photo.', 'fragile. handle with love.', 'i carry the light. you took the moments.'],
    th: ['สวัสดี', 'ค่อย ๆ ดูนะ', 'รูปทั้งหมดเคยเป็นตัวอักษรมาก่อน', 'กดหัวใจ เก็บรูปที่ชอบไว้ได้เลย', 'เปราะบาง โปรดดูด้วยความรัก', 'ฉันถือแสงไว้ให้ ส่วนช่วงเวลาเป็นของคุณ'],
  };
  function hush() { if (self.say) { clearInterval(self.say.typing); clearTimeout(self.say.end); self.say.el.remove(); self.say = null; } }
  function speak(p) {
    hush(); self.hop = clock; self.said = (self.said === undefined ? -1 : self.said) + 1;
    const lines = SAY[document.documentElement.lang === 'th' ? 'th' : 'en'], words = lines[self.said % lines.length], el = document.createElement('p'); let n = 0;
    el.className = 'th-say'; el.setAttribute('role', 'status');
    const x = (p.foot[0] / V.wide + 1) / 2 * V.cw, y = (1 - p.foot[1] - p.high * 1.22) / 2 * V.ch;
    el.style.right = Math.round(clamp(V.cw - x - 40, 12, V.cw - 120)) + 'px'; el.style.bottom = Math.round(clamp(innerHeight - y, 12, innerHeight - 60)) + 'px';
    document.body.append(el);
    self.say = { el, typing: setInterval(() => { el.textContent = words.slice(0, ++n); if (n >= words.length) clearInterval(self.say.typing); }, calm ? 1 : 34), end: setTimeout(hush, 2600 + words.length * 60) };
  }

  // The real page takes over. It looks exactly like the last picture of the film
  function enter() {
    const b = document.body;
    if (!b.classList.contains('th-dark')) return;
    b.classList.remove('th-dark');
    if (canvas) canvas.classList.remove('intro');
    landed = clock;
    if (filmTime >= LAND) firstTiles().forEach(({ el }) => el.closest('.spread').classList.add('in', 'seen'));      // these were letters already
    b.classList.add('th-enter');
    if ($('btnIntroSkip')) $('btnIntroSkip').remove();
    setTimeout(() => b.classList.remove('th-enter'), 2600);
  }
  function endFilm() {
    const filmDone = filmTime >= LAND;
    if (playing && filmTime < LAND) { ropes = []; landed = -9; }         // skipped: hang the chains where they belong
    playing = false; filmTime = -1;
    if (canvas) { canvas.classList.remove('intro'); canvas.style.opacity = ''; }
    document.body.classList.remove('th-lock');
    enter();
    if (canvas) self.forms = [filmDone ? 1 : 0, 0];
    const g = homeOf(); if (!me.x) { me.x = g[0]; me.y = g[1]; me.big = 1; }
    scale = sharpest(); if (stage) { stage.bloom = true; stage.drop('term'); }      // the page is much easier to draw than the film, so it is always sharp
    typed = ''; frames = slowOnes = 0; oldScroll = scrollY;
    if (finish) { finish(); finish = null; }
  }
  // No graphics chip, or it stopped working: keep the page, drop the drawing. The still room from the CSS stays
  function giveUp(e) {
    if (e) console.warn('Echo: drawing stopped,', e && e.message);
    running = 'still';
    if (canvas) canvas.remove();
    canvas = null; stage = null; title = null;
    document.body.classList.remove('th-metal');
    endFilm();
  }
  function loadPhoto(url) {
    return new Promise((ok) => {
      const img = new Image();
      if (/^https?:/.test(url)) img.crossOrigin = 'anonymous';          // needed before we may read its colors
      img.onload = () => ok(img); img.onerror = () => ok(null);
      img.src = url;
    });
  }

  // A small sheet of random letters. The CSS lays it over every new photo, so the photo shines through the letters first
  function letterSheet() {
    const c = document.createElement('canvas'), x = c.getContext('2d'); c.width = 270; c.height = 288;
    x.fillStyle = '#000'; x.fillRect(0, 0, 270, 288); x.fillStyle = '#fff'; x.font = '700 17px EchoMono, monospace'; x.textAlign = 'center'; x.textBaseline = 'middle';
    for (let r = 0; r < 16; r++) for (let i = 0; i < 27; i++) x.fillText('@#%&$8B0WMXKHEA'[Math.floor(Math.random() * 15)], i * 10 + 5, r * 18 + 9);
    document.documentElement.style.setProperty('--letters', 'url(' + c.toDataURL('image/png') + ')');
  }
  // The last line of the page is typed when you get there
  function writeSign() {
    const thai = document.documentElement.lang === 'th', words = '> echo "' + (thai ? 'ขอบคุณที่แวะมาดู' : 'thank you for looking') + '"', letters = window.Intl && Intl.Segmenter ? [...new Intl.Segmenter('th').segment(words)].map((s) => s.segment) : [...words];
    const line = sign.firstChild; let n = 0; clearInterval(writeSign.timer);
    line.textContent = calm ? words : '';
    if (!calm) writeSign.timer = setInterval(() => { line.textContent = letters.slice(0, ++n).join(''); if (n >= letters.length) clearInterval(writeSign.timer); }, 45);
  }
  let signWatch = null;

  const theme = {
    // waiting = keep the page hidden, the film is coming
    start(waiting) {
      if (!running) {
        running = true;
        document.body.classList.add('th-echo');
        // studio name and language move to the top of the page, the buttons stay in the dock at the bottom
        head = document.createElement('div'); head.className = 'th-head';
        head.append($('brand'), $('langSwitch'));
        document.body.prepend(head);
        sign = document.createElement('p'); sign.className = 'th-sign'; sign.setAttribute('aria-hidden', 'true'); sign.append(document.createElement('span'), document.createElement('i'));
        $('contact').append(sign);
        if ('IntersectionObserver' in window) { signWatch = new IntersectionObserver((l) => { if (l.some((e) => e.isIntersecting)) writeSign(); }); signWatch.observe(sign); } else writeSign();
        canvas = document.createElement('canvas'); canvas.className = 'th-scene'; canvas.setAttribute('aria-hidden', 'true');
        document.body.prepend(canvas);
        canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); if (running === true) giveUp(new Error('graphics lost')); });
        try {
          gl = canvas.getContext('webgl', { alpha: false, antialias: true, depth: true, powerPreference: 'high-performance' });
          if (!gl || gl.isContextLost()) throw new Error('no graphics chip');
          gl.getExtension('OES_standard_derivatives');
          inputsOn = 0;
          scale = Math.min(window.devicePixelRatio || 1, small ? 1.75 : 1.5);
        } catch (e) { giveUp(e); }
        // Everything here is made of letters, so the letters come first. A slow connection waits at most 2 s
        const wanted = document.fonts ? Promise.all(['66px EchoMono', '700 40px "Chakra Petch"', '500 16px "Chakra Petch"'].map((f) => document.fonts.load(f, 'Aก'))).catch(() => {}) : null;
        this.letters = Promise.race([wanted, new Promise((ok) => setTimeout(ok, 2000))]).then(() => {
          letterSheet();
          if (running !== true) return;
          try { stage = new Stage(gl); last = performance.now(); requestAnimationFrame(frame); } catch (e) { giveUp(e); }
        });
      }
      const dark = !!(waiting && !calm && canvas);
      playing = dark; ready = !dark;
      if (!dark) { scale = sharpest(); landed = -9; }
      document.body.classList.toggle('th-dark', dark);
      document.body.classList.toggle('th-lock', dark);
      if (canvas) canvas.classList.toggle('intro', dark);
    },

    async intro({ title: name, by, skip, tile }) {
      if (!playing) { endFilm(); return; }
      const done = new Promise((ok) => { finish = ok; });
      const b = document.createElement('button');
      b.id = 'btnIntroSkip'; b.type = 'button'; b.className = 'th-skip'; b.textContent = skip;
      b.addEventListener('click', endFilm);
      document.body.append(b);
      const esc = (e) => { if (e.key === 'Escape') endFilm(); };
      document.addEventListener('keydown', esc);
      done.then(() => document.removeEventListener('keydown', esc));
      await this.letters;
      if (!playing || !stage) return done;
      fitTitle(); measure(); hangChains(); writeStory(name || '', by || '');
      // the photos of the first screen are loaded while the terminal is typing
      const first = firstTiles(), photos = {};
      wallReady = false; held = 0;
      Promise.all(first.slice(0, 16).map(async ({ i, r }) => { const url = tile && tile(i, r.width * scale > 420 ? 800 : 400); photos[i] = url ? await loadPhoto(url) : null; }))
        .then(() => { if (playing && stage) { photos.done = true; try { buildWall(photos); } catch (e) { giveUp(e); } } }).finally(() => { wallReady = true; });
      setTimeout(() => { if (!wallReady && playing && stage && filmTime < CUT[0]) try { buildWall(photos); } catch (_) { /* the grey letters stay */ } }, 3600);      // some photos are late: start with the ones that are here
      last = performance.now(); warm = 0;
      ready = true;
      return done;
    },

    // Every new row of photos: letters first, then line by line the real photo
    watch(row) {
      if (calm || !('IntersectionObserver' in window)) { row.classList.add('in', 'seen'); return; }
      if (!watcher) {
        watcher = new IntersectionObserver((list) => list.forEach((e) => {
          if (e.isIntersecting) { e.target.classList.add('in'); watcher.unobserve(e.target); }
        }), { rootMargin: '0px 0px -9% 0px' });
      }
      watcher.observe(row);
    },

    // Back to the normal page (the theme was switched off, or there is an error to show)
    stop() {
      if (playing) endFilm();
      running = false; stage = null; title = null; titleKey = ''; ropes = [];
      if ($('btnIntroSkip')) $('btnIntroSkip').remove();
      hush(); if (signWatch) signWatch.disconnect(); clearInterval(writeSign.timer);
      [canvas, sign].forEach((el) => el && el.remove()); canvas = sign = null;
      if (head) { $('topbar').prepend($('brand')); $('topbar').querySelector('.bar-right').append($('langSwitch')); head.remove(); head = null; }
      $('title').style.fontSize = $('title').style.maxWidth = ''; delete $('title').dataset.fit;
      document.body.classList.remove('th-echo', 'th-dark', 'th-lock', 'th-enter', 'th-metal');
    },
  };

  // The cursor comes to where you point. A tap also wakes up the letters around it, in a ring that grows
  const point = (e) => { if (running === true && canvas && !playing) pointer = { x: clamp(e.clientX / canvas.clientWidth * 2 - 1, -1, 1), y: clamp(1 - e.clientY / canvas.clientHeight * 2, -1, 1), at: clock }; };
  document.addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse') point(e); }, { passive: true });
  document.addEventListener('pointerdown', (e) => { if (running !== true || calm || playing) return; point(e); if (pointer) taps = [{ ...pointer }, ...taps].slice(0, 6); }, { passive: true });
  document.addEventListener('click', (e) => {
    if (running !== true || playing || !canvas || !stage || !$('lightbox').hidden || (e.target.closest && e.target.closest('button, a, input, .modal, .topbar'))) return;
    const x = (e.clientX / V.cw * 2 - 1) * V.wide, y = 1 - e.clientY / V.ch * 2;
    const hit = spots(scrollY / V.ch * 2).find((p) => p.seen && Math.abs(x - p.foot[0]) < p.high * .45 && y > p.foot[1] - .02 && y < p.foot[1] + p.high * 1.1);
    if (hit) speak(hit);
  });
  document.addEventListener('scroll', hush, { passive: true });

  // A tapped heart breaks into letters. In the photo viewer they fly behind the photo
  document.addEventListener('click', (e) => {
    if (!running) return;
    const b = e.target.closest && e.target.closest('.fav, #lbFav');
    if (!b || calm || !b.classList.contains('on') || !b.animate) return;
    const jump = (el, big) => el && el.animate([{ transform: 'scale(1)' }, { transform: 'scale(' + big + ')', offset: .3 }, { transform: 'scale(1)' }], { duration: 520, easing: 'cubic-bezier(.16, 1, .3, 1)' });
    self.hop = clock;                                                    // it is happy about every heart
    jump(b.querySelector('svg'), 1.5); jump($('favCount'), 1.6);
    const r = b.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2, page = $('lightbox').hidden;
    ['<3', '@', '<3', '#', '*', '+1', '&', '<3', '%', '$', '/', '<3'].forEach((ch, i) => {
      const f = document.createElement('i'); f.className = 'th-char'; f.textContent = ch; f.style.color = ['#f1ebdf', '#ff6a2b', '#f1ebdf', '#ffb489'][i % 4];
      (page ? document.body : $('lightbox')).append(f);
      const an = -Math.PI / 2 + (i / 11 - .5) * 2.5, sp = 150 + 150 * Math.random(), turn = (Math.random() - .5) * 500;
      f.animate(Array.from({ length: 21 }, (_, n) => { const k = n / 20, out = 1 - Math.pow(1 - k, 2.2); return { transform: `translate3d(${(x + Math.cos(an) * sp * out).toFixed(1)}px, ${(y + Math.sin(an) * sp * out + 190 * k * k).toFixed(1)}px, 0) translate(-50%, -50%) rotate(${(turn * out).toFixed(1)}deg) scale(${(.4 + Math.min(1, k * 6) * .8).toFixed(2)})`, opacity: k > .65 ? (1 - k) / .35 : 1 }; }), { duration: 1050 + 300 * Math.random(), easing: 'linear' }).onfinish = () => f.remove();
    });
  });

  window.GalleryThemes = window.GalleryThemes || {};
  window.GalleryThemes.echo = theme;
})();
