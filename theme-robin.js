// ============================================================
//  Overdriven Theme 3: ROBIN
//  Pearl flowers, silk ribbons, white feathers. Inspired by the feeling of the song
//  "Hope Is the Thing With Feathers": quiet, one held breath, and then everything opens at once.
//  All shapes are our own and drawn live by the graphics chip (WebGL). No picture, video or music file is used.
//
//  In simple words:
//    1. THE PICTURES   soft clouds and one feather, calculated when the page opens
//    2. THE THINGS     air and water, water drops, feathers, flowers, ribbons, stars, and the glow ("bloom")
//    3. THE FILM       8 seconds, cut on the beat of the song (129 beats per minute, one beat = 0.46 s)
//    4. THE PAGE       bouquets in the corners that scroll away, and open again at the end
//  The page's look (colors, letters, buttons) is in theme-robin.css.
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
  //  Calculated pictures: soft clouds, and one white feather
  // ============================================================
  function cloudPicture(n) {
    const out = new Uint8Array(n * n * 4), soft = new Float32Array(n * n);
    [[8, .5], [16, .25], [32, .125], [64, .0725], [128, .0525]].forEach(([cells, much], o) => {
      const v = Array.from({ length: cells * cells }, (_, i) => fixed(i, o + 1)), step = cells / n;
      const col = Array.from({ length: n }, (_, x) => { const g = x * step, i = Math.floor(g), f = g - i; return [i, (i + 1) % cells, f * f * (3 - 2 * f)]; });
      for (let y = 0; y < n; y++) {
        const [y0, y1, fy] = col[y];
        for (let x = 0; x < n; x++) {
          const [x0, x1, fx] = col[x];
          const a = v[y0 * cells + x0], b = v[y0 * cells + x1], c = v[y1 * cells + x0], d = v[y1 * cells + x1];
          soft[y * n + x] += (a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy) * much;
        }
      }
    });
    for (let i = 0; i < n * n; i++) { out[i * 4] = clamp((soft[i] - .5) * 1.7 + .5, 0, 1) * 255; out[i * 4 + 1] = out[i * 4 + 2] = out[i * 4 + 3] = Math.random() * 255; }
    return out;
  }
  // The feather is drawn hair by hair, like a real one: a shaft, and hundreds of fine barbs that stick together in groups
  function featherPicture(w, h, color) {
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const x = c.getContext('2d'), mid = h * .54;
    const wide = (u) => Math.pow(clamp((u - .10) / .17, 0, 1), .7) * Math.pow(clamp((1.0 - u) / .52, 0, 1), .80);
    const shaft = (u) => mid - Math.sin(u * 2.6) * h * .035;
    const tone = (l, a) => color ? `hsla(${262 + (1 - l) * 20}, ${30 + (1 - l) * 60}%, ${74 + l * 25}%, ${a})` : `rgba(${Math.round(l * 255)},${Math.round(l * 255)},${Math.round(l * 255)},${a})`;
    x.lineCap = 'round';
    // soft down near the foot
    for (let i = 0; i < 150; i++) {
      const u = .07 + fixed(i, 1) * .19, s = i % 2 ? 1 : -1, l = h * (.14 + .26 * fixed(i, 2)) * clamp((u - .04) / .1, 0, 1);
      x.strokeStyle = tone(.78 + .2 * fixed(i, 3), .32); x.lineWidth = h / 210;
      x.beginPath(); x.moveTo(u * w, shaft(u)); x.bezierCurveTo((u + .02) * w, shaft(u) + s * l * .5, (u - .03 + .06 * fixed(i, 4)) * w, shaft(u) + s * l * .8, (u + .10 * fixed(i, 5)) * w, shaft(u) + s * l); x.stroke();
    }
    // the vane
    const N = 430;
    [-1, 1].forEach((s) => {
      let shift = 0;
      for (let i = 0; i < N; i++) {
        const u = .125 + .872 * i / N, group = Math.floor(i / (9 + 12 * fixed(Math.floor(i / 21), 6 + s)));
        if (fixed(i, 8 + s) < .02) shift = (fixed(i, 9 + s) - .5) * .05;                   // a small split
        const l = wide(u) * h * (s < 0 ? .37 : .43) * (.95 + .07 * fixed(group, 10 + s) + .03 * fixed(i, 11 + s));
        const lean = (.095 + .05 * u + shift * .5) * Math.min(1, .10 + (1 - u) * 2.6), x0 = u * w, y0 = shaft(u);
        const light = .80 + .13 * fixed(group, 12 + s) + .07 * fixed(i, 13 + s) - (s > 0 ? .05 : 0);
        x.strokeStyle = tone(light, .72); x.lineWidth = h / 128;
        x.beginPath(); x.moveTo(x0, y0); x.quadraticCurveTo(x0 + lean * w * .35, y0 + s * l * .62, x0 + lean * w, y0 + s * l); x.stroke();
        if (i % 3 === 0) { x.strokeStyle = tone(.62, .22); x.lineWidth = h / 260; x.stroke(); }   // thin shadow between the barbs
      }
    });
    // the shaft
    for (const [dy, l, t] of [[1.2, .60, 1.25], [0, .97, 1]]) {
      x.fillStyle = tone(l, 1); x.beginPath();
      for (let i = 0; i <= 40; i++) { const u = .008 + .95 * i / 40; x.lineTo(u * w, shaft(u) + dy * h / 256 - t * h * .017 * (1 - u * .9)); }
      for (let i = 40; i >= 0; i--) { const u = .008 + .95 * i / 40; x.lineTo(u * w, shaft(u) + dy * h / 256 + t * h * .017 * (1 - u * .9)); }
      x.fill();
    }
    return c;
  }

  // ============================================================
  //  LIGHT: mother-of-pearl changes its color with the direction you look from
  // ============================================================
  const LIGHT = `
    uniform float time, lit; uniform sampler2D nz;
    vec3 pearl(float x){
      vec3 a=.5+.5*cos(6.28318*(x+vec3(0.,.333,.667))); a*=a; a/=a.x+a.y+a.z;
      return vec3(1.,.70,.90)*a.x + vec3(.68,.88,1.)*a.y + vec3(.80,.71,1.)*a.z;
    }
    const vec3 SUN = vec3(.18,.80,.57);
    // glow = 1: only the brightest parts are painted. That picture is blurred and laid on top: the light "blooms"
    uniform float glow;
    vec4 out4(vec3 c, float shine, float a){ return glow>.5 ? vec4((max(c-1.0,0.)*.9+vec3(1.,.93,1.)*shine)*a, a) : vec4(c*a, a); }`;
  const FULL_VS = 'attribute vec2 a; varying vec2 v; void main(){ v=a; gl_Position=vec4(a*2.-1.,.9999,1.); }';
  // The same, but seen through the zoom lens. lens = how far zoomed in, and how far moved sideways and up. v = place in the scene, v1 = place on the screen
  const ZOOM_VS = 'attribute vec2 a; uniform vec3 lens; varying vec2 v, v1; void main(){ v1=a; v=((a*2.-1.-lens.yz)/lens.x)*.5+.5; gl_Position=vec4(a*2.-1.,.9999,1.); }';

  // ---------- ripples on the page. drops = up to 8 places where water landed: x, y, seconds ago, how strong ----------
  // The answer is how steep the water is at this spot, and in which direction
  const WAVES = `
    uniform vec4 drops[8];
    vec2 waves(vec2 v, float wide){
      vec2 o=vec2(0.);
      for (int i=0;i<8;i++) { vec4 k=drops[i]; if (k.w<=0.) continue;
        vec2 q=(v-k.xy)*vec2(wide,1.); float d=length(q)+.0001, w=.034+.030*k.z, x=d-k.z*.30;
        o+=q/d*sin(x*175.)*exp(-(x+.7*w)*(x+.7*w)/(w*w))*exp(-k.z*1.05)*smoothstep(0.,.07,k.z)*k.w; }
      return o;
    }`;

  // ---------- the air: storm at night, pearl mist in the morning, and still water ----------
  const AIR_FS = LIGHT + `
    uniform vec4 drops[8]; uniform float wide, dawn, horizon, ring, blast; uniform vec2 spot; varying vec2 v, v1;
    float fog(vec2 p){ return texture2D(nz,p).r*.60+texture2D(nz,p*2.3+.3).r*.27+texture2D(nz,p*5.1).r*.13; }
    vec3 air(vec2 uv){
      vec2 p=vec2((uv.x-.5)*wide,uv.y);
      vec2 w=vec2(texture2D(nz,p*.13+time*.0035).r,texture2D(nz,p*.13+vec2(.4,-time*.0045)).r)-.5;
      float n=fog(p*vec2(.15,.24)+w*.55+vec2(time*.0025,0.)), n2=fog(p*.36-w*mix(.30,.8,dawn)+mix(.62,.3,dawn));     // little twist at night, so the clouds never look like faces
      float up=uv.y-horizon; vec3 night=vec3(0.), day=vec3(0.);
      if (dawn<1.) {                                                                       // only paint the sky that is needed right now
      night=mix(vec3(.145,.105,.285),vec3(.022,.016,.070),smoothstep(-.02,.50,up));
      night=mix(night,vec3(.26,.19,.44),smoothstep(.42,.80,n)*.62*smoothstep(.6,.05,up)); night*=.45+1.05*smoothstep(.2,.8,n2);
      night+=vec3(.62,.50,.95)*exp(-abs(up)*15.)*.30;                                       // a thin line of light far away: hope
      }
      if (dawn>0.) {
      day=mix(vec3(.885,.850,.965), pearl(.80+n*.40+uv.y*.30-uv.x*.16+.06*sin(time*.05)), .36);
      day=mix(day,vec3(.99,.975,1.),smoothstep(.40,.86,n2)*.55); day*=.94+.06*n;
      vec2 s=p-vec2(.16*wide,1.10); float r=length(s), an=atan(s.x,-s.y);
      float ray=texture2D(nz,vec2(an*.42+time*.0035,.2)).r*.6+texture2D(nz,vec2(an*1.25-time*.005,.7)).r*.4;
      day+=vec3(1.,.95,.99)*(exp(-r*2.1)*.22+smoothstep(.47,.72,ray)*exp(-r*1.05)*.15);
      day*=mix(vec3(.94,.91,1.),vec3(1.),smoothstep(-.1,.8,uv.y));
      }
      return mix(night,day,dawn);
    }
    void main(){
      vec3 c; vec2 q=(v-spot)*vec2(wide,1.);
      if (v.y>horizon) c=air(v);
      else {                                                                               // still water: the sky upside down. The lens is a hand above it, so every ring looks very flat
        float dep=1./(horizon-v.y+.015), dep0=1./(horizon-spot.y+.015), fine=dep*dep*fwidth(v.y)*1.9, soft=1./(1.+fine*fine);
        vec2 at=vec2((v.x-.5)*wide*dep,dep)*.133, at0=vec2((spot.x-.5)*wide*dep0,dep0)*.133; float d=length(at-at0);
        float edge=ring*1.05, wave=sin(d*19.-ring*13.)*exp(-d*.85)*smoothstep(edge+.05,edge-.35,d)*step(.001,ring)*exp(-max(ring-1.4,0.)*.8);
        float small=(texture2D(nz,at*vec2(.05,.14)+time*.004).r-.5), light=0.;
        if (dawn<.5) for (int i=0;i<8;i++) { vec4 k=drops[i]; if (k.w<=0.) continue;        // rings from the falling drops
          float dk=1./(horizon-k.y+.015), x=length(at-vec2((k.x-.5)*wide*dk,dk)*.133)-k.z*.62, w=.10+.10*k.z;
          float h=sin(x*34.)*exp(-(x+.8*w)*(x+.8*w)/(w*w))*exp(-k.z*1.15)*k.w; wave+=h*.8; light+=max(h,0.)*max(h,0.)+exp(-abs(x)*26.)*exp(-k.z*2.4)*.55*k.w; }
        wave*=soft; light*=mix(.35,1.,soft);
        c=air(vec2(v.x+wave*.012+small*.006, 2.*horizon-v.y+wave*.07+small*.03))*mix(vec3(.62,.62,.74),vec3(.92,.90,.96),exp(-(horizon-v.y)*9.));
        c+=vec3(.74,.66,1.)*max(wave,0.)*max(wave,0.)*1.15*(1.-dawn);
        c+=vec3(.80,.74,1.)*light*.85*(1.-dawn);
        c+=vec3(.95,.90,1.)*exp(-abs(d-edge)*7.)*exp(-ring*1.5)*step(.001,ring)*1.25;       // the ring of light runs outwards
      }
      if (dawn<.5) {                                                                       // the water right in front of the lens: out of focus, it swells up and down
        float x=v1.x*wide, top=.070+.020*sin(x*5.2+time*1.15)+.012*sin(x*11.7-time*1.7), near=smoothstep(top+.075,top-.055,v1.y), line=(v1.y-top-.030)/.034;
        c=mix(c,vec3(.085,.060,.200)+vec3(.20,.15,.40)*fog(vec2(x*.10+time*.010,.3))*smoothstep(-.02,.13,v1.y),near*.90);
        c+=vec3(.50,.42,.90)*exp(-line*line)*(.10+.22*fog(vec2(x*.22-time*.012,.6)));
      }
      float r=length(q*vec2(1.,2.4));
      c+=vec3(.90,.84,1.)*exp(-r*r*260.)*smoothstep(0.,.12,ring)*exp(-max(ring-.5,0.)*.4)*.9*(1.-dawn);
      if (blast>.0) {                                                                      // the burst
        r=length(q); float an=atan(q.y,q.x), ray=texture2D(nz,vec2(an*.55,.13)).r*.6+texture2D(nz,vec2(an*1.9,.57)).r*.4;
        float k=exp(-blast*1.5);
        c+=vec3(1.,.94,1.)*k*(exp(-r*(5.5-3.3*min(blast*3.,1.)))*1.5+smoothstep(.44,.70,ray)*exp(-r*1.5)*1.15);
      }
      gl_FragColor=vec4(c*.5,1.);                                                          // half as bright, so very bright light still fits in
    }`;
  const SHOW_FS = `
    uniform sampler2D tex, nz; uniform float hush, time; uniform vec2 px; varying vec2 v;
    void main(){ vec3 c=texture2D(tex,v).rgb*2.*hush; vec4 g=texture2D(nz,v*px/512.);
      c+=(g.g-.5)*.020; c+=smoothstep(.985,1.,g.b)*smoothstep(.72,1.,c.r)*.05;      // fine grain and a little glitter, like good paper
      gl_FragColor=vec4(c,1.); }`;

  // ---------- feathers ----------
  const PLUME = `
    mat3 rx(float t){ float c=cos(t),s=sin(t); return mat3(1.,0.,0., 0.,c,s, 0.,-s,c); }
    mat3 ry(float t){ float c=cos(t),s=sin(t); return mat3(c,0.,-s, 0.,1.,0., s,0.,c); }
    mat3 rz(float t){ float c=cos(t),s=sin(t); return mat3(c,s,0., -s,c,0., 0.,0.,1.); }
    // a flat grid becomes a bent feather. o = place, n = which way the surface looks
    // twist = the tip turns further than the foot. flut = a small wave that runs from the foot to the tip: how strong, and where it is now
    void plume(vec2 a, float len, float wid, float bend, float sweep, float twist, vec2 flut, out vec3 o, out vec3 n){
      float u=a.x, w=a.y, k=u-.35, c=cos(twist*(u-.15)), s=sin(twist*(u-.15)), h=u*6.-flut.y;
      float y=w*wid, z=-.35*w*w*wid;
      o=vec3((u-.5)*len, y*c-z*s+sweep*u*u*len, y*s+z*c+(bend*k*k+flut.x*u*u*sin(h))*len);
      vec3 T=normalize(vec3(1.,2.*sweep*u,2.*bend*k+flut.x*(2.*u*sin(h)+6.*u*u*cos(h)))), B=normalize(vec3(0.,c+.7*w*s,s-.7*w*c)); n=normalize(cross(T,B));
    }`;
  const PLUME_VS = PLUME + 'attribute vec2 a; uniform mat4 vp, m; uniform float bend, sweep, twist; uniform vec2 flut; varying vec2 uv; varying vec3 P, n; varying float fade; void main(){ vec3 o; plume(a,1.,.17,bend,sweep,twist,flut,o,n); vec4 q=m*vec4(o,1.); P=q.xyz; n=normalize(mat3(m[0].xyz,m[1].xyz,m[2].xyz)*n); uv=vec2(a.x,a.y*.5+.5); fade=1.; gl_Position=vp*q; }';
  // Many feathers in one go. Each one knows only its four lucky numbers (b) and the time
  const FLOCK_VS = PLUME + `
    attribute vec2 a; attribute vec4 b; uniform mat4 vp; uniform float time, age, storm, move; uniform vec2 room; uniform vec3 from; varying vec2 uv; varying vec3 P, n; varying float fade;
    // A real feather never falls straight. It swings from side to side like a hammock: fast through the middle, almost still at the ends,
    // where it even rises a little. "swing" is where it is in that movement, "late" how much it already falls instead of flying
    float swing(float t){ return b.y*40.+t*mix(1.9,3.1,b.x)+.5*sin(t*.9+b.w*20.); }
    vec3 way(float t){                                                                      // the burst: thrown up, slowed down by the air, then it starts to swing
      float k=1.-exp(-t*2.3), az=b.y*6.28318, sp=mix(.35,1.,b.z), late=smoothstep(.45,1.9,t), f=swing(t), wide=mix(.45,1.0,b.w), d=max(t-.7,0.);
      vec3 dir=vec3(cos(az)*(.55+2.3*sp), 4.2+4.6*b.w, sin(az)*1.6+5.2*sp);
      return from+dir*k*1.95+vec3(sin(f)*wide*late+sin(t*1.9+az)*.40*k, .42*wide*sin(f)*sin(f)*late-mix(.8,1.5,b.z)*(d-(1.-exp(-d*1.3))/1.3), .3*k*cos(t*1.6+az*2.));
    }
    void main(){
      vec3 o, at; mat3 r; float len=mix(.62,1.35,b.z*b.z), bend, twist; vec2 flut; fade=1.;
      if (storm>.5) {                                                                       // up, outwards, and past your eyes
        float t=max(age-b.x*b.x*.9+.05,0.), late=smoothstep(.35,1.7,t), f=swing(t); at=way(t);
        vec3 v=at-way(max(t-.06,0.))+vec3(0.,.0001,0.);                                     // it points where it flies ...
        r=rz(mix(atan(v.y,v.x),(b.w-.5)*1.6+.62*sin(f-.45),late))*ry(late*.55*sin(f*.5+b.x*9.))*rx(b.y*20.+mix(1.6,3.6,b.x)*(1.-exp(-t*.9))*1.6+late*.45*cos(f-.3));      // ... and rolls slower and slower
        len*=1.2*(1.+.7*exp(-t*1.1)); bend=mix(.42,-.30-.18*cos(f*2.),late); twist=mix(.5*(b.w-.5),.55*sin(f*.5+b.z*20.),late); flut=vec2(.012+.045*exp(-t*1.6),t*15.+b.x*40.);
        fade=smoothstep(0.,.10,t)*smoothstep(-1.1,-2.4,at.z)*(1.-smoothstep(2.7,4.2,age));
      } else {                                                                              // calm: they rock from side to side and sink
        float z=mix(-15.,-7.5,b.z), h=room.y*-z, w=room.x*-z, f=b.y*30.+time*mix(.95,1.45,b.w)+.6*sin(time*.41+b.x*17.), wide=mix(.45,1.05,b.w);
        float y=mod(b.x*2.*(h+1.)-time*mix(.16,.34,b.z)-move*h*mix(.35,.8,b.z), 2.*(h+1.))-h-1.;
        at=vec3((b.y*2.-1.)*w*1.05+sin(f)*wide+.5*sin(time*.19+b.x*9.), y+.40*wide*sin(f)*sin(f), z);
        r=rz((b.w-.5)*1.5+.62*sin(f-.45))*ry(.5*sin(f*.5+b.x*9.))*rx(.75+b.x*6.+.45*cos(f-.3));
        bend=-.26-.16*cos(f*2.); twist=.5*sin(f*.5+b.z*20.); flut=vec2(.010,time*5.+b.x*40.);
      }
      plume(a,len,len*.17,bend,.10*(b.w-.5),twist,flut,o,n); P=at+r*o; n=r*n; uv=vec2(a.x,a.y*.5+.5); gl_Position=vp*vec4(P,1.);
    }`;
  const PLUME_FS = LIGHT + `
    uniform sampler2D plumeMap; uniform float alpha, seed; varying vec2 uv; varying vec3 P, n; varying float fade;
    void main(){
      vec4 t=texture2D(plumeMap,uv); float a=t.a*alpha*fade; if (a<.01) discard;
      float l=t.r/max(t.a,.02); vec3 V=normalize(-P), N=normalize(n); if (dot(N,V)<0.) N=-N;
      float side=abs(uv.y-.52)*2., back=max(dot(-N,SUN),0.), front=max(dot(N,SUN),0.);
      float turn=dot(N,V);
      vec3 film=pearl(turn*1.15+uv.x*.75+side*.25+seed+P.x*.05);
      vec3 day=mix(vec3(1.),film,.26+.44*side); day=mix(day*vec3(.84,.80,.97),day*1.06,clamp(.30+.75*front+.45*back,0.,1.)); day*=mix(vec3(.86,.82,.98),vec3(1.04),smoothstep(.58,.98,l));
      vec3 dark=mix(vec3(.30,.26,.48),film,.35)*(.30+.75*pow(1.-turn,2.))*smoothstep(.45,1.,l) + vec3(.82,.76,1.)*(.34*smoothstep(.55,1.,l)+.6*pow(side,3.)*smoothstep(.6,1.,l));
      vec3 c=mix(dark,day,lit);
      float gleam=pow(max(dot(N,normalize(SUN+V)),0.),24.)*smoothstep(.6,1.,l);
      c+=vec3(1.,.96,1.)*gleam*.30;
      gl_FragColor=out4(c, gleam*.5+mix(.22,.05,lit)*smoothstep(.7,1.,l), a);
    }`;

  // ---------- flowers of mother-of-pearl ----------
  // One flower = 26 petals in four rings. "bloom" goes from 0 (a closed bud) to 1 (wide open)
  const FLOWER_VS = LIGHT + `
    attribute vec4 a; uniform mat4 vp, m; uniform float bloom, seed; varying vec2 uv; varying vec3 P, n; varying float layer, deep;
    vec3 petal(float u, float w, float az, float ly){
      // ring:        0 outer    1 middle    2 inner    3 threads in the middle
      float len, open, curl, wid;
      if (ly<.5) { len=1.; open=1.34; curl=.62; wid=.50; } else if (ly<1.5) { len=.84; open=1.02; curl=.42; wid=.42; } else if (ly<2.5) { len=.58; open=.66; curl=.10; wid=.30; } else { len=.46; open=.46+.22*sin(az*3.7); curl=.4; wid=.010+.026*smoothstep(.88,.96,u); }
      float later=clamp(bloom*1.2-.10*(2.-min(ly,2.)),0.,1.08), th0=mix(.07,open,later), c1=curl*later, r=.035, y=0., st=u*len/6.;
      // the petal leaves the middle steeply, leans outwards, and its tip rolls back
      for(int i=0;i<6;i++){ float s=(float(i)+.5)/6.*u, th=th0*smoothstep(-.15,.62,s)+c1*s*s*s; r+=sin(th)*st; y+=cos(th)*st; }
      float th=th0*smoothstep(-.15,.62,u)+c1*u*u*u;
      float width=ly>2.5 ? wid : len*wid*mix(.55,1.,later)*(.10+.90*sin(1.5708*min(1.,u/.66)))*sqrt(max(0.,1.-pow(max(0.,(u-.52)/.48),2.6)));       // narrow foot, broad shoulders, round tip
      vec3 e=vec3(cos(az),0.,sin(az)), t=vec3(-e.z,0.,e.x), up=vec3(0.,1.,0.), N=-e*cos(th)+up*sin(th);
      float ph=az*5.+seed*7., ruffle=(.050*sin(w*4.2+ph)+.030*sin(w*9.5+u*5.+ph*1.7))*w*w*smoothstep(.25,1.,u)*later*len + .012*sin(time*.9+az*2.+seed*9.)*u*u;
      vec3 q=e*r+up*y+t*w*width+N*(.30*w*w*width*(1.7-later)+ruffle)*step(ly,2.5);
      return q;
    }
    void main(){
      float az=a.z+a.w*.52+seed*2., ly=a.w, du=a.x<.04?.03:-.03; vec3 q=petal(a.x,a.y,az,ly), q1=petal(a.x+du,a.y,az,ly), w1=petal(a.x,a.y+.05,az,ly);
      n=normalize(mat3(m[0].xyz,m[1].xyz,m[2].xyz)*cross(w1-q,(q1-q)*sign(du))); vec4 w=m*vec4(q,1.); P=w.xyz; uv=a.xy; layer=ly; deep=length(q.xz);
      gl_Position=vp*w;
    }`;
  const FLOWER_FS = LIGHT + `
    uniform float seed; varying vec2 uv; varying vec3 P, n; varying float layer, deep;
    void main(){
      vec3 V=normalize(-P), N=normalize(n); bool inside=dot(N,V)>0.; if (!inside) N=-N; float turn=dot(N,V);
      if (layer>2.5) { float tip=smoothstep(.84,.92,uv.x); vec3 g=mix(vec3(.96,.88,1.),vec3(1.,.87,.62),tip)*(.80+.4*max(dot(N,SUN),0.))*mix(.25,1.,lit); gl_FragColor=out4(g,tip*.55*lit,1.); return; }
      float cloud=texture2D(nz,uv*vec2(.22,.10)+seed*.37+layer*.21).r, u=uv.x, w=abs(uv.y);
      vec3 film=pearl(turn*.55+cloud*.55+u*.30+seed+layer*.10);
      // light on silk: bright where the petal faces the sun, lilac in the folds, never grey
      float sun=dot(N,SUN), day=clamp(.36+.62*sun+.20*max(-sun,0.)+.12*u,0.,1.);
      vec3 shade=mix(vec3(.66,.52,.90),film*vec3(.80,.74,.96),.55), bright=mix(vec3(1.),film,.46)*1.0;
      vec3 c=mix(shade,bright,smoothstep(.12,.95,day));
      // very fine lines from the foot to the tip, like veins
      float fan=uv.y*6.5/(.55+.45*u), f=fwidth(fan)*1.2, d=abs(fract(fan)-.5), vein=(1.-smoothstep(.02,.02+f+.05,.5-d))*smoothstep(.04,.3,u)*(1.-smoothstep(.72,.98,max(u,w)));
      c=mix(c,shade*1.05,vein*.22);
      float rim=smoothstep(.90,.985,max(w,smoothstep(.55,1.,u)*(.88+.12*w*w)+.0));
      c=mix(c,mix(vec3(1.),film,.18)*1.06,rim*.75);
      vec3 heart=mix(vec3(.78,.36,.78),vec3(.58,.42,.95),cloud); c=mix(heart,c,smoothstep(.02,.40,deep+.10*cloud));                    // deeper color in the heart
      vec3 H=normalize(SUN+V); float gleam=pow(max(dot(N,H),0.),22.)*.8+.35*pow(max(dot(N,normalize(vec3(-.6,.3,.6)+V)),0.),36.);
      c+=mix(vec3(1.),film,.5)*gleam*.22+film*pow(1.-turn,3.)*.14;
      c*=mix(vec3(.16,.13,.28),vec3(1.),lit);
      gl_FragColor=out4(c, gleam*.45+rim*.06, 1.);
    }`;

  // ---------- silk ribbons and stems ----------
  const RIBBON_VS = LIGHT + `
    attribute vec2 a; uniform mat4 vp; uniform vec3 p0, p1, p2, p3; uniform vec4 form; uniform float grow, stem; varying vec2 uv; varying vec3 P, n;      // form = width, twist at the start, twist, seed
    vec3 way(float s){ float t=1.-s; vec3 q=p0*t*t*t+p1*3.*t*t*s+p2*3.*t*s*s+p3*s*s*s; return q+(1.-stem)*vec3(0.,.09*sin(s*6.-time*.8+form.w*6.),.25*sin(s*4.+time*.6+form.w*9.)); }
    void main(){
      float s=a.x*grow; vec3 q=way(s), T=normalize(way(s+.01)-q), S=normalize(cross(T,vec3(0.,0.,1.)));
      float tw=form.y+form.z*s+(1.-stem)*.42*sin(s*5.+time*.55+form.w*7.), w=form.x*mix(smoothstep(0.,.10,grow-s+.02),1.-.6*s,stem);
      vec3 B=S*cos(tw)+cross(T,S)*sin(tw); n=cross(T,B); P=q+B*a.y*w; uv=vec2(s,a.y); gl_Position=vp*vec4(P,1.);
    }`;
  const RIBBON_FS = LIGHT + `
    uniform vec4 form; uniform float stem; varying vec2 uv; varying vec3 P, n;
    void main(){
      vec3 V=normalize(-P), N=normalize(n); if (dot(N,V)<0.) N=-N; float turn=dot(N,V);
      vec3 film=pearl(uv.x*1.7+uv.y*.20+turn*.85+form.w+time*.025);
      float thread=.5+.5*sin(uv.y*46.+sin(uv.x*9.)*2.), fold=.5+.5*sin(uv.y*7.+uv.x*11.+form.w*5.);
      vec3 c=mix(vec3(1.),film,.62); c=mix(c*vec3(.86,.78,.99),c*1.05,clamp(.28+.52*fold+.35*max(dot(N,SUN),0.),0.,1.)); c*=.975+.025*thread;
      float gleam=pow(max(0.,sin(uv.x*15.-time*1.1+uv.y*1.6+form.w*8.)),14.)*(.35+.65*fold);
      c+=gleam*.24; float edge=smoothstep(.90,.99,abs(uv.y)); c=mix(c,vec3(1.),edge*.75);
      if (stem>.5) { c=mix(vec3(.80,.73,.97),film,.45)*(.90+.14*(1.-abs(uv.y))); gleam=0.; }
      c*=mix(vec3(.14,.11,.24),vec3(1.),lit);
      gl_FragColor=out4(c, gleam*.42+edge*.08*lit, mix(.93,1.,stem));
    }`;

  // ---------- water drops: little glass balls. You see the sky in them, upside down ----------
  const BEAD_VS = 'attribute vec2 a; attribute vec3 at; attribute vec4 form; uniform mat4 vp; varying vec2 q; varying vec3 k; void main(){ float c=cos(form.z), s=sin(form.z); q=a*1.08; k=vec3(form.y,form.z,form.w); vec2 p=q*form.x*vec2(1.-.25*form.y,1.+1.5*form.y); gl_Position=vp*vec4(at+vec3(c*p.x-s*p.y,s*p.x+c*p.y,0.),1.); }';
  const BEAD_FS = LIGHT + `
    uniform sampler2D tex; uniform vec2 px; varying vec2 q; varying vec3 k;                // k = how long the drop is pulled, its direction, how visible
    void main(){
      vec2 p=q; p.x/=1.-.70*k.x*smoothstep(-.3,1.05,p.y);                                  // a falling drop has a thin tail
      float d=dot(p,p), a=1.-smoothstep(1.-fwidth(d)*1.4,1.,d); if (a<.01) discard;
      float c1=cos(k.y), s1=sin(k.y); vec3 n=vec3(c1*p.x-s1*p.y,s1*p.x+c1*p.y,sqrt(max(1.-d,0.)));
      vec3 c=texture2D(tex,gl_FragCoord.xy/px-n.xy*.15*(1.35-n.z)).rgb*2.;
      float up=dot(n.xy,vec2(.30,.954)), rim=pow(1.-n.z,2.4);
      c=mix(c*1.12+.07*lit, c*vec3(.70,.62,.90), smoothstep(-.65,.80,up)*.85);              // dark at the top, the light collects at the bottom
      c=mix(c,pearl(up*.45+.25)*mix(.55,1.05,lit),rim*mix(.75,.45,lit)); c+=vec3(.62,.56,1.)*rim*.55*(1.-lit);
      float dotted=smoothstep(.968,.985,dot(n,normalize(vec3(.34,.52,.78)))), low=smoothstep(.45,.95,-up)*smoothstep(.55,.95,d)*.6;
      c+=dotted+low*.5; gl_FragColor=out4(c, dotted*.9+low*.3, a*k.z);
    }`;

  // ---------- an open bouquet, painted once as a picture. It bends like something alive: the tips follow a little later than the foot ----------
  const CARD_VS = `
    attribute vec2 a; uniform mat4 vp; uniform vec4 box; uniform vec3 foot; uniform float time, seed, sway; varying vec2 v;
    void main(){ v=a; vec2 q=mix(box.xy,box.zw,a); float r=length(q)*foot.z;
      q+=vec2(-q.y,q.x)*sway*smoothstep(.2,2.6,r)*(.021*sin(time*.85+seed*9.-r*.6)+.009*sin(time*1.9+seed*5.-r*1.1));
      gl_Position=vp*vec4(foot.xy+q,-10.,1.); }`;
  const CARD_FS = 'uniform sampler2D tex; varying vec2 v; void main(){ gl_FragColor=texture2D(tex,v); }';

  // ---------- tiny stars ----------
  const STAR_VS = 'attribute vec2 a; attribute vec4 b; uniform float time, wide, move; uniform vec3 lens; varying vec2 q; varying float k; void main(){ float tw=sin(time*mix(1.2,3.2,b.z)+b.x*40.); k=pow(max(tw,0.),3.)*mix(.4,1.,b.w); vec2 at=vec2(b.x*2.-1.+.02*sin(time*.3+b.y*9.), mod(b.y*2.4+time*.012+move*mix(.3,.9,b.z),2.4)-1.2); float r=mix(.010,.046,b.w*b.w)*(.6+.4*k); q=a; gl_Position=vec4(at*lens.x+lens.yz+a*vec2(r/wide,r),0.,1.); }';
  const STAR_FS = LIGHT + 'varying vec2 q; varying float k; void main(){ vec2 p=abs(q); float r=length(q), s=max(0.,1.-r)*(.016/(p.x*p.y*5.+.016))*max(0.,1.-max(p.x,p.y))+.55*exp(-r*r*50.); float a=clamp(s*k,0.,1.)*max(lit,.25); gl_FragColor=vec4(vec3(1.,.97,1.)*a,glow>.5?a:a*.85); }';

  // ---------- blur, and the last layer of light ----------
  const BLUR_FS = WAVES + 'uniform sampler2D tex; uniform vec2 size; uniform float wide, wet; varying vec2 v, v1; void main(){ vec3 c=texture2D(tex,v1).rgb*.196; c+=(texture2D(tex,v1+size*1.41).rgb+texture2D(tex,v1-size*1.41).rgb)*.297*.9+(texture2D(tex,v1+size*3.29).rgb+texture2D(tex,v1-size*3.29).rgb)*.094+(texture2D(tex,v1+size*5.2).rgb+texture2D(tex,v1-size*5.2).rgb)*.04; gl_FragColor=vec4(c,wet>.5?.5+.5*clamp(dot(waves(v,wide),vec2(-.32,.947)),-1.,1.):1.); }';
  const LENS_FS = `
    uniform sampler2D tex; uniform float much, flash, wide, wet; varying vec2 v, v1;
    void main(){ vec4 t=texture2D(tex,v1); vec3 c=t.rgb*much; vec2 q=(v1-.5)*vec2(min(wide,1.2),1.);
      float edge=smoothstep(.45,1.05,length(q)); c+=vec3(1.,.90,.99)*edge*.10*much;           // light creeps in from the corners
      float l=0., k=0.;
      if (wet>.5) { float s=t.a*2.-1.-.0039; l=clamp(s,0.,1.)*.85; k=clamp(-s,0.,1.)*.42; }      // one side of a wave shines, the other is in the shade
      gl_FragColor=vec4(c+vec3(1.,.985,1.)*(flash+l)+vec3(.47,.34,.80)*k, clamp(flash+l+k,0.,1.)); }`;

  // ============================================================
  //  THE STAGE
  // ============================================================
  const TALL = .42;                                      // how much the lens sees upwards at one metre
  class Stage {
    constructor(gl) {
      this.gl = gl;
      this.p = {
        air: program(gl, ['a'], ZOOM_VS, AIR_FS), show: program(gl, ['a'], FULL_VS, SHOW_FS),
        plume: program(gl, ['a'], PLUME_VS, PLUME_FS), flock: program(gl, ['a', 'b'], FLOCK_VS, PLUME_FS),
        flower: program(gl, ['a'], FLOWER_VS, FLOWER_FS), ribbon: program(gl, ['a'], RIBBON_VS, RIBBON_FS),
        star: program(gl, ['a', 'b'], STAR_VS, STAR_FS), bead: program(gl, ['a', 'at', 'form'], BEAD_VS, BEAD_FS), blur: program(gl, ['a'], ZOOM_VS, BLUR_FS), lens: program(gl, ['a'], ZOOM_VS, LENS_FS),
        card: program(gl, ['a'], CARD_VS, CARD_FS), copy: program(gl, ['a'], FULL_VS, CARD_FS),
      };
      this.full = mesh(gl, [2], [0, 0, 1, 0, 0, 1, 0, 1, 1, 0, 1, 1]);
      this.plume = grid(gl, [2], 32, 6, (x, y) => [x, y * 2 - 1]);
      this.strip = grid(gl, [2], small ? 60 : 90, 4, (x, y) => [x, y * 2 - 1]);
      // petals: [along, across, direction, ring]
      const flower = (NU, NV) => { const pts = [], idx = [];
      [[6, 0], [6, 1], [5, 2], [9, 3]].forEach(([n, ring]) => { for (let i = 0; i < n; i++) {
        const nv = ring === 3 ? 1 : NV, base = pts.length / 4;
        for (let y = 0; y <= nv; y++) for (let x = 0; x <= NU; x++) pts.push(1 - Math.pow(1 - x / NU, 1.7), Math.sin((y / nv * 2 - 1) * Math.PI / 2), i / n * Math.PI * 2, ring);     // more points near the edge, so it is round
        for (let y = 0; y < nv; y++) for (let x = 0; x < NU; x++) { const a = base + y * (NU + 1) + x, b = a + 1, c = a + NU + 1; idx.push(a, b, c, c, b, c + 1); }
      } });
      return mesh(gl, [4], pts, idx); };
      this.petals = flower(small ? 9 : 12, small ? 6 : 8); this.petalsFar = flower(5, 3);      // the second one only for the glow, which is blurred anyway
      this.sheet = grid(gl, [2], 14, 14, (x, y) => [x, y]); this.cards = {};
      const many = (n, cut, seed) => {                                   // n feathers in one mesh, far ones first
        const all = Array.from({ length: n }, (_, i) => [fixed(i, seed), fixed(i, seed + 1), fixed(i, seed + 2), fixed(i, seed + 3)]).sort((a, b) => a[2] - b[2]), p = [];
        all.forEach((b) => { for (let i = 0; i < cut; i++) { const u = i / cut, w = (i + 1) / cut; [[u, -1], [w, -1], [u, 1], [u, 1], [w, -1], [w, 1]].forEach((a) => p.push(...a, ...b)); } });
        return mesh(gl, [2, 4], p);
      };
      this.storm = many(small ? 110 : 190, 7, 21); this.calm = many(small ? 11 : 20, 9, 31);
      const st = []; for (let i = 0; i < (small ? 46 : 90); i++) [[-1, -1], [1, -1], [-1, 1], [-1, 1], [1, -1], [1, 1]].forEach((a) => st.push(...a, fixed(i, 41), fixed(i, 42), fixed(i, 43), fixed(i, 44)));
      this.stars = mesh(gl, [2, 4], st);
      this.wet = mesh(gl, [2, 3, 4], new Array(9).fill(0));              // the water drops: filled again for every picture
      this.nz = texture(gl, cloudPicture(512), 512, 512);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
      this.plumeMap = texture(gl, featherPicture(1024, 256));
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      this.bloom = true;
    }
    size(w, h) {
      if (this.w === w && this.h === h) return;
      this.w = w; this.h = h;
      ['lake', 'haze', 'one', 'two'].forEach((k) => { if (this[k]) { this.gl.deleteTexture(this[k].t); this.gl.deleteFramebuffer(this[k].f); } });
      const part = (cut) => target(this.gl, Math.max(32, Math.round(w / cut)), Math.max(32, Math.round(h / cut)));
      this.lake = part(2); this.haze = part(3);                          // the lake has fine rings, the morning mist is soft everywhere
      this.one = target(this.gl, Math.max(32, w >> 2), Math.max(32, h >> 2)); this.two = target(this.gl, Math.max(32, w >> 2), Math.max(32, h >> 2));
    }
    use(name, s, glow) {
      const { gl } = this, { p, u } = this.p[name];
      gl.useProgram(p);
      const n = (k, v) => { if (u[k]) gl.uniform1f(u[k], v); }, v2 = (k, v) => { if (u[k]) gl.uniform2f(u[k], v[0], v[1]); }, v3 = (k, v) => { if (u[k]) gl.uniform3f(u[k], v[0], v[1], v[2]); }, v4 = (k, v) => { if (u[k]) gl.uniform4f(u[k], v[0], v[1], v[2], v[3]); };
      const tex = (k, slot, t) => { if (u[k]) { gl.activeTexture(gl.TEXTURE0 + slot); gl.bindTexture(gl.TEXTURE_2D, t); gl.uniform1i(u[k], slot); } };
      const m4 = (k, m) => { if (u[k]) gl.uniformMatrix4fv(u[k], false, m); };
      n('time', s.time); n('lit', s.dawn); v3('lens', s.lens); n('glow', glow ? 1 : 0); n('wide', this.w / this.h); m4('vp', s.vp); tex('nz', 0, this.nz); tex('plumeMap', 1, this.plumeMap);
      return { u, n, v2, v3, v4, tex, m4 };
    }
    // Everything that is a thing: painted once for the picture, and once more small for the glow
    things(s, glow) {
      const { gl } = this; let q;
      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      const flat = () => { gl.depthMask(false); }, solid = () => { gl.depthMask(true); };
      flat();
      if (s.calm) { q = this.use('flock', s, glow); q.n('storm', 0); q.n('alpha', .95 * s.calm); q.n('seed', .2); q.n('move', s.move); q.v2('room', [TALL * this.w / this.h, TALL]); draw(gl, this.calm); }
      if (s.ribbons.length) {
        q = this.use('ribbon', s, glow); q.n('stem', 0);
        s.ribbons.forEach((r) => { if (r.grow < .005) return; r.p.forEach((c, i) => q.v3('p' + i, c)); q.v4('form', r.form); q.n('grow', r.grow); draw(gl, this.strip); });
      }
      s.cards.forEach((c) => {
        const p = this.cards[c.seed]; q = this.use('card', s, glow);
        q.tex('tex', 2, (glow ? p.glow : p.pic).t); q.v4('box', p.box); q.v3('foot', [c.x, c.y, 1 / c.U]); q.n('seed', c.seed); q.n('sway', c.sway); draw(gl, this.sheet);
      });
      if (s.plumes.length) {
        q = this.use('plume', s, glow);
        s.plumes.forEach((f) => { q.m4('m', f.m); q.n('bend', f.bend); q.n('sweep', f.sweep); q.n('twist', f.twist || 0); q.v2('flut', f.flut || [0, 0]); q.n('alpha', f.alpha === undefined ? 1 : f.alpha); q.n('seed', f.seed || 0); draw(gl, this.plume); });
      }
      solid();
      if (s.stems.length) { q = this.use('ribbon', s, glow); q.n('stem', 1); s.stems.forEach((r) => { if (r.grow < .02) return; r.p.forEach((c, i) => q.v3('p' + i, c)); q.v4('form', r.form); q.n('grow', r.grow); draw(gl, this.strip); }); }
      if (s.flowers.length) {
        q = this.use('flower', s, glow);
        s.flowers.forEach((f) => { if (f.size < .02) return; q.m4('m', f.m); q.n('bloom', f.bloom); q.n('seed', f.seed); draw(gl, glow ? this.petalsFar : this.petals); });
      }
      flat();
      if (s.age >= 0 && s.age < 4.2) { q = this.use('flock', s, glow); q.n('storm', 1); q.n('age', s.age); q.v3('from', s.from); q.n('alpha', 1); q.n('seed', .6); draw(gl, this.storm); }
      if (s.beads.length) { q = this.use('bead', s, glow); q.tex('tex', 2, this.mist.t); q.v2('px', s.px || (glow ? [this.one.w, this.one.h] : [this.w, this.h])); draw(gl, this.wet); }
      if (s.px) return;                                                  // painting a bouquet: no stars on it
      q = this.use('star', s, glow); q.n('move', s.move); draw(gl, this.stars);
      solid();
    }
    draw(s) {
      const { gl, w, h } = this;
      gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.depthMask(true); gl.clearColor(0, 0, 0, 0);
      let q;
      const drops = new Float32Array(32); s.rings.slice(-8).forEach((r, i) => drops.set(r, i * 4));
      this.pour(s.beads);
      this.mist = s.dawn < 1 || s.horizon > -.5 ? this.lake : this.haze;
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.mist.f); gl.viewport(0, 0, this.mist.w, this.mist.h);
      q = this.use('air', s); q.n('dawn', s.dawn); q.n('horizon', s.horizon); q.n('ring', s.ring); q.n('blast', s.age >= 0 ? s.age + .001 : 0); q.v2('spot', s.spot); if (q.u.drops) gl.uniform4fv(q.u.drops, drops); draw(gl, this.full);
      const bloom = this.bloom && s.bloom > .01;
      if (bloom) {
        gl.bindFramebuffer(gl.FRAMEBUFFER, this.one.f); gl.viewport(0, 0, this.one.w, this.one.h); gl.clear(gl.COLOR_BUFFER_BIT);
        this.things(s, true); gl.disable(gl.BLEND);
      }
      const wet = s.dawn > .5 && s.rings.length > 0;
      if (bloom || wet) {                                                // the last round also writes down the ripples, so the big picture only has to look them up
        gl.viewport(0, 0, this.one.w, this.one.h);
        [[this.two, this.one, 1, 0], [this.one, this.two, 0, 1], [this.two, this.one, 2.6, 0], [this.one, this.two, 0, 2.6]].forEach(([to, from, x, y], i) => {
          if (!bloom && i < 3) return;
          gl.bindFramebuffer(gl.FRAMEBUFFER, to.f); q = this.use('blur', s); q.tex('tex', 2, from.t); q.v2('size', [x / to.w, y / to.h]); q.n('wet', wet && i === 3 ? 1 : 0); if (q.u.drops) gl.uniform4fv(q.u.drops, drops); draw(gl, this.full);
        });
      }
      gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, w, h); gl.clear(gl.DEPTH_BUFFER_BIT);
      q = this.use('show', s); q.tex('tex', 2, this.mist.t); q.n('hush', s.hush); q.v2('px', [w, h]); draw(gl, this.full);
      gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL);
      this.things(s, false);
      gl.disable(gl.DEPTH_TEST);
      if (bloom || wet || s.flash > .003) {
        gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
        q = this.use('lens', s); q.tex('tex', 2, this.one.t); q.n('much', bloom ? s.bloom : 0); q.n('flash', s.flash); q.n('wet', wet ? 1 : 0); draw(gl, this.full);
      }
      gl.disable(gl.BLEND);
    }
    pour(beads) {                                                        // every drop is one small square, turned towards you
      if (!beads.length) return;
      const { gl } = this, p = []; beads.forEach((b) => [[-1, -1], [1, -1], [-1, 1], [-1, 1], [1, -1], [1, 1]].forEach((a) => p.push(...a, ...b)));
      gl.bindBuffer(gl.ARRAY_BUFFER, this.wet.buf); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(p), gl.DYNAMIC_DRAW); this.wet.n = p.length / 9;
    }
    // Paints one open bouquet into a picture: twice as big first, then made smaller, so every edge is smooth.
    // From then on 13 flowers, feathers and dew cost as little as one photo
    bake(s, seed, box, px) {
      const { gl } = this, old = this.cards[seed]; delete this.cards[seed];
      if (old) [old.pic, old.glow].forEach((t) => { gl.deleteTexture(t.t); gl.deleteFramebuffer(t.f); });
      const n = Math.min(px, gl.getParameter(gl.MAX_TEXTURE_SIZE) >> 1, gl.getParameter(gl.MAX_RENDERBUFFER_SIZE) >> 1), big = target(gl, n * 2, n * 2), pic = target(gl, n, n), glow = target(gl, n >> 2, n >> 2), deep = gl.createRenderbuffer();
      gl.bindRenderbuffer(gl.RENDERBUFFER, deep); gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT16, n * 2, n * 2);
      gl.bindFramebuffer(gl.FRAMEBUFFER, big.f); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, deep);
      const fine = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
      if (fine) {
        this.mist = this.haze; this.pour(s.beads);
        gl.depthMask(true); gl.clearColor(0, 0, 0, 0); gl.viewport(0, 0, n * 2, n * 2); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
        gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); this.things({ ...s, px: [n * 2, n * 2] }, false); gl.disable(gl.DEPTH_TEST);
        gl.bindFramebuffer(gl.FRAMEBUFFER, glow.f); gl.viewport(0, 0, glow.w, glow.h); gl.clear(gl.COLOR_BUFFER_BIT); this.things({ ...s, px: [glow.w, glow.h] }, true); gl.disable(gl.BLEND);
        gl.bindFramebuffer(gl.FRAMEBUFFER, pic.f); gl.viewport(0, 0, n, n); this.use('copy', s).tex('tex', 2, big.t); draw(gl, this.full);
        this.cards[seed] = { pic, glow, box };
      }
      gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.deleteTexture(big.t); gl.deleteFramebuffer(big.f); gl.deleteRenderbuffer(deep);
    }
  }

  // ============================================================
  //  THE FILM: 17 beats of a song at 129 beats per minute
  // ============================================================
  const BEAT = 60 / 129.2;
  const TOUCH = 4.6 * BEAT;                              // the feather touches the water
  const BREATH = 6 * BEAT;                               // everything holds still ...
  const BURST = 6.5 * BEAT;                              // ... for half a beat. Then the light breaks through
  const PHOTOS = 11.5 * BEAT;                            // the frame is closed, the photos float in
  const LENGTH = 17 * BEAT;                              // the end: 7.9 seconds
  const at = (n) => BURST + n * BEAT;                    // "on beat n after the burst"
  const pop = (a, len, t) => { const k = clamp((t - a) / len, 0, 1); return k <= 0 ? 0 : 1 + 1.9 * Math.pow(k - 1, 3) + .9 * Math.pow(k - 1, 2); };      // opens quickly, goes a little too far, settles

  // How the one feather falls. It swings like a hammock, and its body always follows a little late, like something light in thick air:
  // every angle hangs on a spring that pulls it to where it should be. Worked out once, 120 steps a second
  const swingAt = (t) => { const left = TOUCH - t; return 2 * Math.PI - 4.1 * left - .35 * Math.sin(1.9 * left); };      // 2 pi = through the middle, right when it lands
  const wideAt = (t) => mix(.20, 1, Math.pow(clamp((TOUCH - t) / TOUCH, 0, 1), 1.35));
  const FALL = (() => {
    const list = [], now = { tilt: 0, pitch: .5, yaw: 0, bend: -.5 }, speed = { tilt: 0, pitch: 0, yaw: 0, bend: 0 };
    for (let i = -120; i < 120 * (BURST + .1); i++) {                     // one second of practice before the film starts
      const t = i / 120, f = swingAt(t), a = wideAt(t), k = clamp(t / TOUCH, 0, 1), down = t >= TOUCH;
      const goal = down ? { tilt: .03, pitch: 1.22, yaw: 0, bend: -.36 }
        : { tilt: .66 * Math.sin(f) * (.35 + .65 * a), pitch: mix(.62, 1.16, k * k) - .42 * Math.cos(f) * a, yaw: .50 * Math.sin(f * .5 + .8) * a, bend: -.34 - .46 * Math.pow(Math.cos(f), 2) * (.3 + .7 * a) };
      const pull = down ? { tilt: 8, pitch: 7, yaw: 6, bend: 13 } : { tilt: 9, pitch: 8, yaw: 6, bend: 12 }, calmDown = down ? .28 : .55;
      Object.keys(now).forEach((n) => { speed[n] += (pull[n] * pull[n] * (goal[n] - now[n]) - 2 * calmDown * pull[n] * speed[n]) / 120; now[n] += speed[n] / 120; });
      if (i >= 0) list.push({ ...now });
    }
    return (t) => { const x = clamp(t * 120, 0, list.length - 1.001), i = Math.floor(x), k = x - i, a = list[i], b = list[i + 1] || a, o = {}; Object.keys(a).forEach((n) => { o[n] = mix(a[n], b[n], k); }); return o; };
  })();

  // Turns something that points up (y) so that it points along "axis"
  function aim(axis, roll) {
    const y = norm(axis), x = norm(cross(y, Math.abs(y[2]) > .95 ? [0, 1, 0] : [0, 0, 1])), z = cross(x, y);
    return times([...x, 0, ...y, 0, ...z, 0, 0, 0, 0, 1], turnY(roll));
  }
  // A bouquet that grows out of a corner. Places are measured from that corner, going inwards. [x, y, size, how open, beat]
  const BOUQUET = [[.42, .46, 1.12, 1, 0], [1.62, .16, .74, .96, .35], [.10, 1.70, .78, .98, .5], [1.42, 1.22, .52, .84, .9], [2.52, .50, .44, .34, 1.1], [.62, 2.52, .42, .30, 1.2], [2.16, 1.08, .30, .16, 1.4], [1.42, 2.02, .28, .12, 1.5]];
  const FAN = [[.18, 2.7, 0], [.55, 3.1, .3], [.93, 3.3, .15], [1.28, 2.9, .4], [1.52, 2.4, .1]];                                                    // feathers behind it: [direction, length, beat]
  function bouquet(s, x, y, fx, fy, U, start, t, seed) {
    // Open now? Then show the painted picture (stage.bake). The live flowers come to rest first, so nobody sees the change
    const open1 = t - start - 1.75, still = s.px ? 0 : 1 - smooth(-.1, .5, open1), card = stage.cards[seed];
    const z = -10, P = (a, b, c) => [x + fx * a * U, y + fy * b * U, z + (c || 0)];
    if (y > TALL * 10 + 4.4 * U || y < -TALL * 10 - 4.4 * U) return;                      // scrolled away
    if (open1 > .5 && card && !s.px) { s.cards.push({ x, y, U, seed, sway: s.film ? smooth(.5, 2.4, open1) : 1 }); return; }
    FAN.forEach(([dir, len, b], i) => {
      const k = pop(start + b * BEAT, .9, t); if (k <= 0) return;
      const sway = still * .035 * Math.sin(s.time * .9 + i * 1.7 + seed), a = Math.atan2(fy * Math.sin(dir + sway), fx * Math.cos(dir + sway)), L = len * U * k;
      s.plumes.push({ m: chain(move(x + Math.cos(a) * L * .46, y + Math.sin(a) * L * .46, z - .9 - i * .05), turnZ(a), turnX(.35 + .25 * Math.sin(i * 2 + s.time * .5 * still)), size3(L, L * 1.15, L)), bend: .22, sweep: .16 * (i % 2 ? -1 : 1), seed: i * .17 + seed });
    });
    BOUQUET.forEach(([a, b, size, open, beat], i) => {
      const k = pop(start + beat * BEAT, 1.0, t); if (k <= 0) return;
      const breath = still * .025 * Math.sin(s.time * .8 + i * 1.3 + seed * 5), side = fixed(i, 61 + seed) - .5;
      const axis = [fx * (.30 + .16 * a) + side * .5, fy * (.30 + .14 * b), open < .5 ? .35 : 1.05];
      const foot = [x - fx * .8 * U, y - fy * .8 * U, z - .6], to = P(a, b, .25 * (size - .5));
      s.stems.push({ p: [foot, P(a * .25, b * .1, -.6), P(a * .72, b * .78, -.45), to], form: [.030 * U, .4, 1, i * .1], grow: clamp(k * 1.05, 0, 1) });
      s.flowers.push({ m: chain(move(...to), aim(axis, i * 1.7), size3(size * U * clamp(k, 0, 1.2), size * U * clamp(k, 0, 1.2), size * U * clamp(k, 0, 1.2))), size: size * k, bloom: clamp(open * clamp(k * 1.05 - .05, 0, 1.08) + breath, 0, 1.1), seed: i * .23 + seed });
      if (open > .8) for (let j = 0; j < 3; j++) {                       // dew on the petals
        const a1 = fixed(i * 5 + j, 81 + seed) * 6.28, far = size * U * mix(.34, .66, fixed(i * 5 + j, 82 + seed));
        s.beads.push([to[0] + Math.cos(a1) * far, to[1] + Math.sin(a1) * far, to[2] + size * U * .7, U * mix(.028, .075, fixed(i * 5 + j, 83 + seed)) * clamp(k * 2 - 1, 0, 1), 0, 0, .92]);
      }
    });
  }
  const SHORE = .335, LOW = .265;                        // the camera lies on the water: where the lake ends, and where the feather lands (0 = bottom, 1 = top)
  // One drop that falls into the dark lake: [beat it lands on, x, y]. Beats 1.5 to 3.5, like the first quiet notes
  const FIRST = [[1.5, .22, .205], [2.5, .73, .282], [3.5, .37, .302]];
  // Water jumps up from [x, y] and falls back. t = seconds since the hit, big = size, n = how many
  function splash(s, X, Y, t, big, n, seed) {
    const pull = 6.5 * big, one = (vx, vy, dy, r, t1) => {
      const y = vy * t1 - .5 * pull * t1 * t1; if (t1 <= 0 || y < 0) return;
      const long = clamp(Math.abs(vy - pull * t1) / big * .16, 0, .5), dir = Math.atan2(vy - pull * t1, vx) + Math.PI / 2;
      s.beads.push([X + vx * t1, Y + dy + y, -9.9, r, long, dir, 1], [X + vx * t1, Y + dy - y, -9.95, r, long, Math.PI - dir, .32]);     // and its mirror image
    };
    for (let i = 0; i < n; i++) {
      const a = (i + fixed(i, seed)) / n * 6.283, sp = mix(.9, 2.3, fixed(i, seed + 1)) * big;
      one(Math.cos(a) * sp, mix(1.2, 2.7, fixed(i, seed + 2)) * big, Math.sin(a) * (.03 + .16 * t) * big, mix(.022, .068, fixed(i, seed + 3)) * big * (1 - .4 * Math.sin(a)), t);
    }
    one(0, 2.7 * big, 0, .085 * big, t - .15);                            // the last drop jumps straight up, right in the middle
  }
  function fallingDrop(s, [when, x, y], t, W, H) {
    const d = t - when, X = (x * 2 - 1) * W, Y = (y * 2 - 1) * H, big = clamp((SHORE - y) * 11, .3, 2.2);
    if (d > -.62 && d <= 0) {
      const k = (d + .62) / .62, h = (H - Y + .5) * (1 - k * k);
      s.beads.push([X, Y + h, -9.9, .085 * big, .35 + .5 * k, 0, 1], [X, Y - h, -9.95, .085 * big, .35 + .5 * k, Math.PI, .32 * k]);
    }
    if (d > 0) {
      splash(s, X, Y, d, big, 9, when * 7);
      s.rings.push([x, y, d, 1]); if (d > .98) s.rings.push([x, y, d - .98, .5]);           // the second ring comes from the drop that jumped up
    }
  }

  // One bow = three silk ribbons that run next to each other
  function bow(s, pts, W, H, grow, wide1, seed) {
    if (grow <= 0) return;
    [[0, 1, 0], [.62, .55, .35], [-.55, .42, .7]].forEach(([off, w, sd], i) => {
      const g = clamp(grow * 1.12 - i * .06, 0, 1);
      s.ribbons.push({ p: pts.map(([px, py]) => [px * W * 1.1, (py + off * wide1 * .11) * H * 1.1, -11 - i * .12]), form: [wide1 * w * H * .072, .15 + i * .5, .9 - i * .7, sd + seed], grow: g * g * (3 - 2 * g) });
    });
  }

  // ============================================================
  //  PUTTING IT TOGETHER
  // ============================================================
  let running = false, canvas = null, gl = null, stage = null, head = null, fall = null, line = null;
  let filmTime = -1, playing = false, finish = null, ready = false;
  let last = 0, clock = 12, scale = 1, frames = 0, slowOnes = 0, stuck = 0, lag = 0, drawnAt = '', rest = 0, lazy = false, warm = 0, settled = 0, place1 = '';
  let watcher = null, gridTop = 0;
  let lens = [1, 0, 0], pond = [], nextDrop = 0, touched = [];               // drops on the page, when the next one falls, taps on the dark lake

  const eye = (lx, ly, near = .1, end = 60) => [1 / lx, 0, 0, 0, 0, 1 / ly, 0, 0, 0, 0, -(end + near) / (end - near), -1, 0, 0, -2 * end * near / (end - near), 0];
  // Paints the four open bouquets (two at the top, two at the end of the page). Again only if the screen changes its size
  function paintCards() {
    const cw = canvas.clientWidth, ch = canvas.clientHeight, key = cw + '|' + ch;
    if (stage.painted === key) return;
    stage.painted = key;
    const wide = cw / ch, H = TALL * 10, W = H * wide, U = Math.min(W * .50, H * .34), px = clamp(Math.ceil(4.7 * U / (2 * H) * ch * sharpest()), 256, small ? 1024 : 1536);
    stage.draw(moment(-1));                                              // the dew needs a sky to mirror
    [[0, -W * 1.02, H * 1.01, 1, -1, U], [.4, W * 1.02, -H, -1, 1, U], [.7, -W * 1.02, -H * 1.02, 1, 1, U * 1.05], [.2, W * 1.02, -H * 1.02, -1, 1, U * .95]].forEach(([seed, x, y, fx, fy, u]) => {
      const s = { time: 12, dawn: 1, lens: [1, 0, 0], move: 0, age: -1, px: [1, 1], ribbons: [], cards: [], stems: [], flowers: [], plumes: [], beads: [], rings: [] };
      bouquet(s, x, y, fx, fy, u, 0, 99, seed);
      const side = (f) => (f > 0 ? [-1.2 * u, 3.5 * u] : [-3.5 * u, 1.2 * u]), [x0, x1] = side(fx), [y0, y1] = side(fy);
      const kx = 2 / ((x1 - x0) / W), ky = 2 / ((y1 - y0) / H);           // a camera that looks only at this bouquet
      s.vp = times([kx, 0, 0, 0, 0, ky, 0, 0, 0, 0, 1, 0, -kx * (2 * x + x0 + x1) / 2 / W, -ky * (2 * y + y0 + y1) / 2 / H, 0, 1], eye(TALL * wide, TALL, 6, 16));      // looks only from 6 to 16 metres: more exact for thin threads
      stage.bake(s, seed, [x0, y0, x1, y1], px);
    });
  }
  const sharpest = () => Math.min(window.devicePixelRatio || 1, small ? 2 : 1.5);      // more than this no eye can see on moving things

  // Where everything is at this moment. t = seconds of the film, or -1 on the page
  function moment(t) {
    const wide = canvas.width / canvas.height, film = t >= 0, now = film ? t : 99, H = TALL * 10, W = H * wide, U = Math.min(W * .50, H * .34);
    const after = now - BURST, beat = film && after >= 0 && t < PHOTOS + 2 * BEAT ? Math.exp(-(after % BEAT) * 7) : 0;
    const settle = film ? smooth(PHOTOS - .1, PHOTOS + 1.3, t) : 1;
    const zoom = 1 / (1 + .020 * beat), lx = TALL * wide * zoom, ly = TALL * zoom;
    const dx = Math.sin(clock * .31) * .06, dy = Math.sin(clock * .43) * .05;                   // nobody holds a camera perfectly still
    // The camera stays where it is, only the lens moves: wide at first, slowly zooming in on the feather, and wide open again on the burst
    const low = LOW, inn = smooth(-.5, BREATH + .5, now) / smooth(-.5, BREATH + .5, BURST), L = Math.min(W * .78, 1.75), far = Math.min(3.8, 2.3 * W / L);      // so close that the feather is a bit wider than a phone
    const Z = !film ? 1 : after < 0 ? Math.pow(far, inn) : 1 + (far - 1) * Math.exp(-after * 3.4) * (1 + after * 1.2), tight = Math.log(Z) / Math.log(far);
    const float = film && after < 0 ? .011 * Math.sin(t * 2.1) + .006 * Math.sin(t * 3.7 + 1) : 0;                 // it floats, so it goes up and down a little
    lens = [Z, 0, -(2 * mix(.5, low + .14 / far, clamp(tight, 0, 1)) - 1) * Z + float];
    const seen = times(times([Z, 0, 0, 0, 0, Z, 0, 0, 0, 0, 1, 0, lens[1], lens[2], 0, 1], eye(lx, ly)), move(dx, dy, 0));
    const horizon = !film || after > 1.2 ? -.6 : after < 0 ? SHORE : mix(SHORE, -.6, 1 - Math.pow(1 - clamp(after / 1.2, 0, 1), 3));
    const spot = [.5, low - Math.max(0, SHORE - horizon) * .85], touchY = (low * 2 - 1) * H;
    const down = Math.max(0, scrollY) * 2 / innerHeight * .8;
    const s = {
      time: clock, vp: seen, lens, dawn: film ? smooth(BURST - .05, BURST + .16, t) : 1, horizon, spot, ring: film && t > TOUCH ? Math.min(t - TOUCH, 9) : 0,
      hush: !film ? 1 : t < BURST ? smooth(0, .7, t) * mix(1, .10, smooth(BREATH - .14, BREATH + .02, t)) : 1,
      age: film ? after : -1, from: [0, (spot[1] * 2 - 1) * H, -10], flash: film && after >= 0 ? .95 * Math.exp(-after * 6.5) : 0,
      bloom: film && after < 0 ? 1.1 * (1 - smooth(BREATH - .14, BREATH + .02, t)) : .62 + .34 * beat, calm: film ? smooth(1.4, 3, after) : 1, move: down * .5, film,
      ribbons: [], cards: [], stems: [], flowers: [], plumes: [], beads: [], rings: [],
    };
    if (film && after < 0) {
      FIRST.forEach(([b, x, y]) => fallingDrop(s, [b * BEAT, x, y], t, W, H));
      touched.forEach((d) => fallingDrop(s, d, t, W, H));
      // the splash of the feather. Time slows down for it: the drops hang in the air while everything holds its breath
      if (t > TOUCH) splash(s, 0, touchY, .52 * (1 - Math.exp(-(t - TOUCH) / .34)), 1.25, small ? 18 : 28, 5);
    }
    if (film && after >= 0 && after < 3.4) {                            // the burst throws water up too
      s.rings.push([spot[0], low, after * 1.7, 1.6]);
      for (let i = 0; i < (small ? 30 : 60); i++) {
        const [a, b, c, d] = [91, 92, 93, 94].map((k) => fixed(i, k)), go = 1 - Math.exp(-after * mix(1.6, 2.9, a)), z = -10 + 6.4 * c * go;
        const x = Math.cos(b * 6.283) * mix(.5, 3.4, d) * go * (.45 + .3 * wide), y = s.from[1] + mix(2.4, 8.5, a) * go - 1.5 * Math.pow(Math.max(0, after - .7), 2);
        s.beads.push([x, y, z, mix(.022, .10, d * d), .55 * Math.exp(-after * 3), Math.atan2(4 + 4 * a, x) + Math.PI / 2, smooth(0, .12, after) * (1 - smooth(1.9, 3.4, after))]);
      }
    }
    // drops that fall on the page, seen from above: they get smaller, land, and the rings run outwards
    if (after > 0) pond.forEach((d) => {
      const k = clock - d.hit, P = (x, y) => [(x * 2 - 1) * TALL * wide * 5, (y * 2 - 1) * TALL * 5, -5];
      if (k < 0) { const near = -k / .5; s.beads.push([...P(d.x + near * .05, d.y + near * near * .16), mix(.022, .15, near * near), 0, 0, 1 - smooth(.8, 1, near)]); return; }
      s.rings.push([d.x, d.y, k, d.force]);
      if (k < .5) for (let i = 0; i < 7; i++) {
        const a = (i + fixed(i, d.hit)) * .9, far = (.03 + .07 * fixed(i, d.hit + 1)) * Math.sqrt(k / .5);
        s.beads.push([...P(d.x + Math.cos(a) * far / wide, d.y + Math.sin(a) * far), .020 * Math.sin(Math.PI * k / .5) * mix(.6, 1.3, fixed(i, d.hit + 2)), 0, 0, 1]);
      }
    });
    if (film && after < 0) {                                           // the one feather in the dark, and its mirror image in the water
      const k = clamp(t / TOUCH, 0, 1), f = swingAt(Math.min(t, TOUCH)), late = Math.max(0, t - TOUCH), wide1 = W * Math.min(.46, .30 + .1 / wide), drop = H * .74 - touchY - .20;
      const slide = wide1 * .20 * 4.77 / 6;                              // it lands while still moving: the water lets it slide on and stop slowly
      const x = wide1 * wideAt(t) * Math.sin(f) - slide * Math.exp(-late * 6);
      const y = touchY + .20 + drop * (1 - 1.45 * k + .45 * k * k) + .40 * wide1 * wideAt(t) * Math.sin(f) * Math.sin(f) - drop * .55 / TOUCH / 10 * Math.exp(-late * 3.6) * Math.sin(late * 10);      // and it bobs up and down on the water
      const g = FALL(t), m = chain(move(x, y, -10), turnZ(g.tilt), turnX(g.pitch), turnY(g.yaw), size3(L, L * 1.15, L));
      const one = { bend: g.bend, twist: .55 * g.tilt, flut: [.016 * Math.exp(-late * 5), t * 9], sweep: .13, seed: .1 + k * .35 };
      s.plumes.push({ ...one, m: chain(move(0, 2 * touchY, 0), size3(1, -1, 1), m), alpha: .30 * smooth(.25, .9, k) }, { ...one, m });
    }
    if (after > 0) {
      const top = H * (1 + down), line1 = 1 - (gridTop - scrollY * .8) * 2 / innerHeight, right = mix(-1, line1, settle);
      bow(s, [[-1.28, .30 + down], [-.72, .60 + down], [.02, .90 + down], [1.3, 1.02 + down]], W, H, film ? clamp((t - at(2)) / .95, 0, 1) : 1, 1, .1);
      const lift = right + 1;
      bow(s, [[-1.3, -1.02 + lift], [-.25, -.95 + lift], [.55, -.76 + lift], [1.3, -.34 + lift]], W, H, film ? clamp((t - at(3)) / .95, 0, 1) : 1, 1, .5);
      bouquet(s, -W * 1.02, top * 1.01, 1, -1, U, at(.5), now, 0);
      bouquet(s, W * 1.02, right * H, -1, 1, U, at(1.5), now, .4);
      // at the end of the page two more bouquets open, the closer you come
      const total = document.documentElement.scrollHeight - innerHeight, left = (total - scrollY) * 2 / innerHeight;
      if (!film && total > innerHeight * 1.2 && left < 1.6) {
        const open = (1.45 - left) * 2.2;
        bow(s, [[1.3, -.62 - left * .8], [.6, -.86 - left * .8], [-.2, -1.0 - left * .8], [-1.3, -.70 - left * .8]], W, H, clamp(open / 2, 0, 1), 1.1, .8);
        bouquet(s, -W * 1.02, -H * (1.02 + left * .8), 1, 1, U * 1.05, 0, open, .7); bouquet(s, W * 1.02, -H * (1.02 + left * .8), -1, 1, U * .95, .3, open, .2);
      }
    }
    return s;
  }

  function measure() {
    const w = Math.max(1, Math.round(canvas.clientWidth * scale)), h = Math.max(1, Math.round(canvas.clientHeight * scale));
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    stage.size(w, h);
    gridTop = $('grid').getBoundingClientRect().top + scrollY || innerHeight * .6;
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
    if (!ready) return;
    const dt = Math.min(raw, .05);
    clock += dt;
    if (playing) {
      if (filmTime >= 0) filmTime += raw;                               // real time, so every cut stays on the beat
      else {                                                            // hidden rehearsal first: every scene is drawn once, so nothing has to be prepared during the film
        measure();
        if (warm === 0) { canvas.style.opacity = '0'; paintCards(); }
        const scene = [BURST + .5, at(2), at(3.4), TOUCH + .3][warm];
        if (scene) stage.draw(moment(scene));
        else {                                                          // then a stopwatch: how many pixels can this phone draw 60 times a second?
          const wait = () => gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4)); wait();
          const from = performance.now(); [BURST + .5, at(2)].forEach((t) => { stage.draw(moment(t)); wait(); });
          const ms = (performance.now() - from) / 2;
          if (ms > 13) scale = Math.max(Math.min(scale, 1.1), scale * Math.sqrt(13 / ms));
          filmTime = 0; canvas.style.opacity = '';
        }
        warm++; last = performance.now(); if (filmTime < 0) return;
      }
      // still struggling? Fewer pixels, then no bloom. Far too slow even then: go straight to the photos
      lag = raw > .2 ? lag + 1 : 0;
      if (lag > 1) { scale = Math.max(.45, scale * .62); stage.bloom = false; }
      stuck = raw > .4 && scale <= .46 ? stuck + 1 : 0;
      if (stuck > 3) { endFilm(); return; }
      if (filmTime >= PHOTOS) enter();
      if (filmTime >= LENGTH) endFilm();
    } else {
      // --- nothing to see behind a window or the photo viewer: rest
      if (document.hidden || !$('dlModal').hidden || !$('sendModal').hidden || !$('guide').hidden || !$('lightbox').hidden) return;
      const place = canvas.clientWidth + '|' + canvas.clientHeight + '|' + Math.round(scrollY) + '|' + document.documentElement.scrollHeight;
      if (calm) clock = 12;
      if (calm && drawnAt === place) return;                            // "reduce motion": one still picture
      const moved = drawnAt !== place; drawnAt = place;
      rest = moved ? 0 : rest + 1;                                      // standing still, 30 pictures a second are enough
      if (lazy && rest % 2) return;
      frames++; if (raw > .040) slowOnes++;                             // 33 ms is normal: phones that save power draw 30 pictures a second
      if (frames >= 60) {
        if (slowOnes > 36) { if (!lazy) lazy = true; else if (scale > 1.2) scale = Math.max(1.2, scale * .8); else if (stage.bloom) stage.bloom = false; else scale = Math.max(.8, scale * .8); }
        frames = slowOnes = 0;
      }
    }
    if (!calm && !document.body.classList.contains('th-dark')) {         // now and then a drop falls by itself
      pond = pond.filter((d) => clock - d.hit < 3.6);
      if (clock > nextDrop) { pond.push({ x: mix(.08, .92, Math.random()), y: mix(.12, .92, Math.random()), hit: clock + .5, force: .8 }); nextDrop = clock + mix(1.6, 3.8, Math.random()); }
    }
    measure();
    if (!playing) settled = place1 === canvas.clientWidth + '|' + canvas.clientHeight ? settled + 1 : 0;
    place1 = canvas.clientWidth + '|' + canvas.clientHeight;
    if (!playing && (settled > 20 || !stage.painted)) paintCards();
    stage.draw(moment(playing ? Math.max(0, filmTime) : -1));
  }

  // The photos float in from below, one on every half beat, like feathers that found their place
  function enter() {
    const b = document.body;
    if (!b.classList.contains('th-dark')) return;
    b.classList.remove('th-dark');
    if (canvas) canvas.classList.remove('intro');
    let n = 0;
    document.querySelectorAll('.spread .tile').forEach((tile) => {
      const r = tile.getBoundingClientRect();
      if (r.top > innerHeight * 1.15 || n > 23) return;
      const s = tile.style, side = fixed(n, 301) - .5;
      s.setProperty('--dx', Math.round(side * innerWidth * .9) + 'px'); s.setProperty('--dr', (side * 26).toFixed(1) + 'deg'); s.setProperty('--dd', (n * BEAT / 2).toFixed(3) + 's');
      tile.classList.add('dealt'); n++;
    });
    b.classList.add('th-enter');
    if ($('btnIntroSkip')) $('btnIntroSkip').remove();
    setTimeout(() => { b.classList.remove('th-enter'); document.querySelectorAll('.tile.dealt').forEach((t) => t.classList.remove('dealt')); }, 5200);
  }
  function endFilm() {
    playing = false; filmTime = -1;
    if (canvas) { canvas.classList.remove('intro'); canvas.style.opacity = ''; }
    document.body.classList.remove('th-lock');
    enter();
    scale = sharpest(); if (stage) stage.bloom = true;                    // the page is much easier to draw than the film, so it is always sharp
    frames = slowOnes = 0;
    if (finish) { finish(); finish = null; }
  }
  // No graphics chip, or it stopped working: keep the page, drop the drawing. The still morning from the CSS stays
  function giveUp(e) {
    if (e) console.warn('Robin: drawing stopped,', e && e.message);
    running = 'still';
    if (canvas) canvas.remove();
    canvas = null; stage = null;
    endFilm();
  }

  // The feather picture for the page, with its soft shadow already painted in. far = out of focus
  function pagePlume(far) {
    const c = document.createElement('canvas'), x = c.getContext('2d'); c.width = 560; c.height = 176;
    x.shadowColor = 'rgba(80, 50, 150, .42)'; x.shadowBlur = 12; x.shadowOffsetY = 9;
    x.drawImage(featherPicture(512, 128, true), 24, 18);
    if (!far) return c.toDataURL('image/png');
    const tiny = document.createElement('canvas'); tiny.width = 56; tiny.height = 18;              // small and big again = blurred
    const y = tiny.getContext('2d'); y.imageSmoothingQuality = 'high'; y.drawImage(c, 0, 0, 56, 18);
    c.width = 560; x.imageSmoothingQuality = 'high'; x.drawImage(tiny, 0, 0, 560, 176);
    return c.toDataURL('image/png');
  }
  // Feathers in front of the photos. They swing down like a hammock: quick through the middle, almost still at the ends.
  // The whole way is written down once. After that the browser moves them by itself, so they cost almost nothing
  function letFall() {
    const root = document.documentElement.style;
    root.setProperty('--plume', 'url(' + pagePlume(false) + ')'); root.setProperty('--plume-far', 'url(' + pagePlume(true) + ')');
    fall = document.createElement('div'); fall.className = 'th-fall'; fall.setAttribute('aria-hidden', 'true');
    const tall = Math.max(innerHeight, 600);
    if (!calm) for (let i = 0; i < (small ? 6 : 10); i++) {
      const f = document.createElement('i'), [a, b, c, d] = [71, 72, 73, 74].map((k) => fixed(i, k)), long = mix(17, 29, a), swings = Math.round(long / mix(2.6, 3.8, d)), wide = mix(26, 58, c), lean = (b - .5) * 50;
      f.style.left = Math.round(((i + .2 + .6 * b) / (small ? 6 : 10)) * 96) + '%'; f.style.setProperty('--big', Math.round(mix(44, small ? 88 : 122, c * c)) + 'px');
      if (c > .86) f.className = 'far';
      if (f.animate) f.animate(Array.from({ length: swings * 16 + 1 }, (_, n) => {
        const k = n / (swings * 16), t = k * swings * 2 * Math.PI + .7 * Math.sin(k * 2 * Math.PI * 3 + i), w = wide * (.75 + .25 * Math.sin(k * 2 * Math.PI * 2 + a * 9));
        return { transform: `translate3d(${(w * Math.sin(t) + 30 * Math.sin(k * 2 * Math.PI + b * 9)).toFixed(1)}px, ${(tall * (-.16 + 1.34 * k) - .42 * w * Math.sin(t) ** 2).toFixed(1)}px, 0) rotate(${(lean + 36 * Math.sin(t - .45)).toFixed(1)}deg) scaleY(${(.66 + .34 * Math.cos(t - .2)).toFixed(3)})` };
      }), { duration: long * 1000, iterations: Infinity, delay: -long * 1000 * fixed(i, 76) });
      fall.append(f);
    }
    document.body.append(fall);
    // the thin line that is written through the title
    line = document.createElement('div'); line.className = 'th-line'; line.setAttribute('aria-hidden', 'true');
    line.innerHTML = '<svg viewBox="0 0 640 220" fill="none"><defs><linearGradient id="thLine"><stop stop-color="#f3a6df"/><stop offset=".5" stop-color="#b79cf5"/><stop offset="1" stop-color="#8fc4f7"/></linearGradient></defs><path pathLength="1" stroke="url(#thLine)" stroke-width="2.6" stroke-linecap="round" d="M6 176C70 96 168 44 214 82c40 34-28 104-58 78-34-30 60-120 164-118 84 2 96 62 52 80-40 16-58-34-16-62 74-48 178-34 278-52"/></svg>';
    document.querySelector('.hero').append(line);
  }

  const theme = {
    // waiting = keep the page hidden, the film is coming
    start(waiting) {
      if (!running) {
        running = true;
        document.body.classList.add('th-robin');
        // studio name and language move to the top of the page, the buttons stay in the dock at the bottom
        head = document.createElement('div'); head.className = 'th-head';
        head.append($('brand'), $('langSwitch'));
        document.body.prepend(head);
        letFall();
        canvas = document.createElement('canvas'); canvas.className = 'th-scene'; canvas.setAttribute('aria-hidden', 'true');
        document.body.prepend(canvas);
        canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); if (running === true) giveUp(new Error('graphics lost')); });
        try {
          gl = canvas.getContext('webgl', { alpha: false, antialias: true, depth: true, powerPreference: 'high-performance' });
          if (!gl || gl.isContextLost()) throw new Error('no graphics chip');
          gl.getExtension('OES_standard_derivatives');
          inputsOn = 0;
          scale = Math.min(window.devicePixelRatio || 1, small ? 1.75 : 1.5);
          stage = new Stage(gl);
          last = performance.now();
          requestAnimationFrame(frame);
        } catch (e) { giveUp(e); }
      }
      const dark = !!(waiting && !calm && stage);
      playing = dark; ready = !dark && !!stage;
      if (!dark) scale = sharpest();
      document.body.classList.toggle('th-dark', dark);
      document.body.classList.toggle('th-lock', dark);
      if (canvas) canvas.classList.toggle('intro', dark);
    },

    async intro({ title, skip }) {
      if (!playing) { endFilm(); return; }
      const done = new Promise((ok) => { finish = ok; });
      const b = document.createElement('button');
      b.id = 'btnIntroSkip'; b.type = 'button'; b.className = 'th-skip'; b.textContent = skip;
      b.addEventListener('click', endFilm);
      document.body.append(b);
      const esc = (e) => { if (e.key === 'Escape') endFilm(); };
      document.addEventListener('keydown', esc);
      done.then(() => document.removeEventListener('keydown', esc));
      // The letters should be there when the name appears. A slow connection waits at most 2 s
      const letters = document.fonts ? Promise.all([document.fonts.load('200 40px Trirong', title + 'A'), document.fonts.load('200 40px Trirong', 'ก')]).catch(() => {}) : null;
      await Promise.race([letters, new Promise((ok) => setTimeout(ok, 2000))]);
      last = performance.now(); warm = 0;
      ready = true;
      return done;
    },

    // Every new row of photos: floats up into place when it reaches the screen
    watch(row) {
      if (calm || !('IntersectionObserver' in window)) { row.classList.add('in'); return; }
      if (!watcher) {
        watcher = new IntersectionObserver((list) => list.forEach((e) => {
          if (e.isIntersecting) { e.target.classList.add('in'); watcher.unobserve(e.target); }
        }), { rootMargin: '0px 0px -6% 0px' });
      }
      watcher.observe(row);
    },

    // Back to the normal page (the theme was switched off, or there is an error to show)
    stop() {
      if (playing) endFilm();
      running = false; stage = null;
      if ($('btnIntroSkip')) $('btnIntroSkip').remove();
      [canvas, fall, line].forEach((el) => el && el.remove()); canvas = fall = line = null;
      if (head) { $('topbar').prepend($('brand')); $('topbar').querySelector('.bar-right').append($('langSwitch')); head.remove(); head = null; }
      document.body.classList.remove('th-robin', 'th-dark', 'th-lock', 'th-enter');
    },
  };

  // Touch the page, or the dark lake in the film: a ring of water runs out from your finger
  document.addEventListener('pointerdown', (e) => {
    if (running !== true || calm || !canvas) return;
    const x = e.clientX / canvas.clientWidth, y = 1 - e.clientY / canvas.clientHeight;
    if (!document.body.classList.contains('th-dark')) pond = [...pond, { x, y, hit: clock, force: 1.1 }].slice(-8);
    else if (filmTime > 0 && filmTime < BURST) {
      const at = [((x * 2 - 1 - lens[1]) / lens[0] + 1) / 2, ((y * 2 - 1 - lens[2]) / lens[0] + 1) / 2];      // back through the zoom lens
      if (at[1] < SHORE - .02) touched = [...touched, [filmTime, ...at]].slice(-4);
    }
  }, { passive: true });

  // A tapped heart lets a feather fly up. In the photo viewer it passes behind the photo
  document.addEventListener('click', (e) => {
    if (!running) return;
    const b = e.target.closest && e.target.closest('.fav, #lbFav');
    if (!b || calm || !b.classList.contains('on') || !b.animate) return;
    const jump = (el, big) => el && el.animate([{ transform: 'scale(1)' }, { transform: 'scale(' + big + ')', offset: .3 }, { transform: 'scale(1)' }], { duration: 650, easing: 'cubic-bezier(.16, 1, .3, 1)' });
    jump(b.querySelector('svg'), 1.45); jump($('favCount'), 1.6);
    const r = b.getBoundingClientRect(), x = r.left + r.width / 2, y0 = r.top + r.height / 2, big = $('lightbox').hidden;
    [0, 1].forEach((i) => {                                               // two rings of water around the heart
      const o = document.createElement('i'); o.className = 'th-ring'; o.style.left = x + 'px'; o.style.top = y0 + 'px';
      (big ? document.body : $('lightbox')).append(o);
      o.animate([{ transform: 'scale(.12)', opacity: 1 }, { transform: 'scale(1)', opacity: 0 }], { duration: 1000 + i * 250, delay: i * 170, easing: 'cubic-bezier(.16, .8, .4, 1)', fill: 'backwards' }).onfinish = () => o.remove();
    });
    [0, 1, 2].forEach((i) => {
      const f = document.createElement('i'); f.className = 'th-plume'; f.style.setProperty('--big', [74, 48, 38][i] + 'px');
      (big ? document.body : $('lightbox')).append(f);
      // thrown up, slowed down by the air, and at the top it starts to swing
      const drift = (i - 1) * 60, up = [270, 200, 230][i];
      f.animate(Array.from({ length: 31 }, (_, n) => {
        const k = n / 30, t = k * 8 + i * 2.1, free = k * k * (3 - 2 * k), y = up * (1 - Math.pow(1 - k, 2.6)) - 46 * free * k;
        return { transform: `translate3d(${(x + drift * (1 - Math.pow(1 - k, 2)) + 30 * free * Math.sin(t)).toFixed(1)}px, ${(y0 - y - 12 * free * Math.sin(t) ** 2).toFixed(1)}px, 0) translate(-50%, -50%) rotate(${(mix(-90 + (i - 1) * 24, (i - 1) * 20, free) + 38 * free * Math.sin(t - .45)).toFixed(1)}deg) scale(${(.35 + .65 * Math.min(1, k * 4)).toFixed(3)}, ${((.35 + .65 * Math.min(1, k * 4)) * (1 - .4 * free * (.5 - .5 * Math.cos(t)))).toFixed(3)})`, opacity: k === 0 ? 0 : k > .72 ? (1 - k) / .28 : 1 };
      }), { duration: 2300 + i * 300, delay: i * 70, easing: 'linear', fill: 'backwards' }).onfinish = () => f.remove();
    });
  });

  window.GalleryThemes = window.GalleryThemes || {};
  window.GalleryThemes.robin = theme;
})();
