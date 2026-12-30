// ============================================================
//  Overdriven Theme 1: ETHEREAL
//  A calm dusk inspired by the mood of the song "ethereal" by txmy.
//
//  In simple words, this file draws three things with the graphics chip (WebGL):
//    1. THE LIGHT   a dark green evening with warm light from one corner   (canvas behind the photos)
//    2. THE PETALS  falling slowly, blurry up close and sharp far away     (behind and in front of the photos)
//    3. THE BOOK    the 5 second intro: a picture book whose pages turn slowly, then fast (canvas in front)
//  The page's look (colors, letters, buttons) is in theme-ethereal.css.
//  app.js calls: start() -> intro() -> watch(row) for every row of photos.
// ============================================================
(() => {
  const root = document.documentElement;
  const $ = (id) => document.getElementById(id);
  const calm = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;   // "reduce motion" is on
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const mix = (a, b, k) => a + (b - a) * k;
  const smooth = (a, b, v) => { const k = clamp((v - a) / (b - a), 0, 1); return k * k * k * (k * (k * 6 - 15) + 10); };
  const rnd = (a, b) => a + Math.random() * (b - a);

  // Five colors used until we have read the real ones from the customer's photos
  let palette = [[.12, .20, .17], [.27, .38, .31], [.58, .50, .42], [.86, .68, .64], [.96, .89, .78]];

  // ============================================================
  //  Small WebGL helpers
  // ============================================================
  function glOn(canvas, opts) {
    const gl = canvas.getContext('webgl', Object.assign({ alpha: true, premultipliedAlpha: true, antialias: false, depth: false, powerPreference: 'low-power' }, opts));
    return gl && !gl.isContextLost() ? gl : null;
  }
  function program(gl, vs, fs) {
    const p = gl.createProgram();
    [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]].forEach(([type, src]) => {
      const s = gl.createShader(type);
      gl.shaderSource(s, 'precision highp float;\n' + src); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error('shader: ' + gl.getShaderInfoLog(s));
      gl.attachShader(p, s);
    });
    gl.bindAttribLocation(p, 0, 'a');
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error('link: ' + gl.getProgramInfoLog(p));
    const u = {};
    const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
    for (let i = 0; i < n; i++) { const name = gl.getActiveUniform(p, i).name; u[name.replace('[0]', '')] = gl.getUniformLocation(p, name); }
    return { p, u };
  }
  // A flat sheet of w x h little squares, so it can bend
  function sheet(gl, w, h) {
    const d = [];
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const a = x / w, b = (x + 1) / w, c = y / h - .5, e = (y + 1) / h - .5;
      d.push(a, c, b, c, a, e, a, e, b, c, b, e);
    }
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(d), gl.STATIC_DRAW);
    return { buf, n: d.length / 2 };
  }
  function draw(gl, s) {
    gl.bindBuffer(gl.ARRAY_BUFFER, s.buf);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.drawArrays(gl.TRIANGLES, 0, s.n);
  }

  // ============================================================
  //  1. THE LIGHT
  // ============================================================
  const FULL_VS = 'attribute vec2 a; void main(){ gl_Position = vec4(a.x*2.-1., a.y*2., 0., 1.); }';
  const LIGHT_FS = `
    uniform vec2 res; uniform float time, scroll; uniform vec3 pal[5];
    float hash(vec2 p){ p = fract(p*vec2(123.34, 456.21)); p += dot(p, p+45.32); return fract(p.x*p.y); }
    void main(){
      vec2 p = gl_FragCoord.xy/res; float asp = res.x/res.y;
      vec2 q = vec2(p.x*asp, p.y);
      vec3 c = mix(vec3(.046,.074,.062), vec3(.092,.145,.120), smoothstep(0., 1., p.y));
      // the low sun behind the branches, breathing slowly like the strings
      vec2 sun = vec2(asp*.93, 1.06);
      float d = distance(q, sun)/max(1., asp*.8);
      float breath = .92 + .08*sin(time*.42);
      c += vec3(1.,.87,.60)*exp(-d*3.0)*.78*breath;
      c += vec3(.62,.50,.37)*exp(-d*1.5)*.22*breath;
      // soft out-of-focus lights in the colors of this gallery
      for (int i=0;i<9;i++){
        float f = float(i);
        vec2 o = vec2(fract(f*.618+.13+time*.0016*(1.+f*.2))*asp, fract(f*.377+.21+sin(time*.05+f)*.02+scroll*(.05+f*.008)));
        float r = .035+.055*fract(f*.73);
        float m = distance(q,o);
        float disc = smoothstep(r, r*.80, m)*(.55+.45*smoothstep(r*.45, r*.95, m));
        vec3 k = i<3?pal[4]:(i<6?pal[3]:pal[2]);
        c += k*disc*(.075+.045*sin(time*.23+f*2.1));
      }
      c += (hash(gl_FragCoord.xy+fract(time)*61.)-.5)*.022;      // film grain, also hides color steps
      gl_FragColor = vec4(c, 1.);
    }`;

  // ============================================================
  //  2. THE PETALS
  // ============================================================
  const PETAL_VS = `
    attribute vec2 a; uniform vec2 res, pos; uniform float size, cup; uniform vec3 rot; varying vec2 uv; varying vec3 n;
    mat3 rx(float t){ float c=cos(t),s=sin(t); return mat3(1.,0.,0., 0.,c,s, 0.,-s,c); }
    mat3 ry(float t){ float c=cos(t),s=sin(t); return mat3(c,0.,-s, 0.,1.,0., s,0.,c); }
    mat3 rz(float t){ float c=cos(t),s=sin(t); return mat3(c,s,0., -s,c,0., 0.,0.,1.); }
    void main(){
      uv = vec2(a.x-.5, a.y)*1.5;
      vec3 p = vec3(uv, cup*(uv.x*uv.x*1.6 - uv.y*uv.y*.7));      // petals are little cups, not flat paper
      vec3 m = normalize(vec3(-cup*3.2*uv.x, cup*1.4*uv.y, 1.));
      mat3 r = rz(rot.z)*ry(rot.y)*rx(rot.x);
      p = r*p; n = r*m;
      vec2 s = pos + p.xy*size;
      gl_Position = vec4(s.x/res.x*2.-1., 1.-s.y/res.y*2., 0., 1.);
    }`;
  const PETAL_FS = `
    uniform float soft, alpha, tone; varying vec2 uv; varying vec3 n;
    void main(){
      // a cherry petal: narrow foot, round shoulders, small notch at the tip
      float y = uv.y + .5;
      float half_w = .47*pow(clamp(sin(3.14159*pow(clamp(y,0.,1.),.70)),0.,1.),.62);
      float tip = 1. - .15*(1.-smoothstep(0.,.13,abs(uv.x)));
      float edge = min(half_w-abs(uv.x), min(y, tip-y)*.9);
      float a = smoothstep(-soft, soft, edge);
      if (a < .004) discard;
      vec3 N = normalize(n);
      vec3 L = normalize(vec3(.62,-.70,-.42));                     // light comes from behind, top right
      float through = pow(abs(dot(N,L)), 1.2);                     // light shining through the petal
      vec3 col = mix(vec3(.84,.49,.53), vec3(.98,.86,.83), smoothstep(.02,.62,y));
      col = mix(col, vec3(1.,.95,.86), tone*.45);
      float vein = .5+.5*cos(uv.x*52./(.35+y));
      col *= .95+.05*vein*(1.-smoothstep(0.,.12,soft));
      col *= .58 + .66*through;
      col += vec3(1.,.86,.62)*pow(through,6.)*.22;
      a *= alpha;
      gl_FragColor = vec4(col*a, a);
    }`;

  class Petals {
    constructor(gl, count, near) {
      this.gl = gl; this.near = near; this.list = [];
      this.prog = program(gl, PETAL_VS, PETAL_FS);
      this.mesh = sheet(gl, 6, 6);
      for (let i = 0; i < count; i++) this.list.push(this.make(true));
    }
    make(anywhere) {
      const z = this.near ? rnd(.72, 1) : Math.pow(Math.random(), 1.5) * .62;     // 0 = far away, 1 = close to your eyes
      return {
        z, x: rnd(-.05, 1.05), y: anywhere ? rnd(-.1, 1.05) : rnd(-.25, -.06),    // part of the screen (0..1)
        r: [rnd(0, 6.3), rnd(0, 6.3), rnd(0, 6.3)], spin: [rnd(.25, .8), rnd(.2, .65), rnd(-.3, .3)],
        sway: rnd(.35, .8), phase: rnd(0, 6.3), cup: rnd(.35, .8), tone: Math.random(),
      };
    }
    // One petal let go by a tapped heart (x, y in pixels)
    drop(x, y) {
      const p = this.make(false);
      Object.assign(p, { z: .56, px: x, py: y, vy: -46, once: true, born: 0 });
      this.list.push(p);
    }
    step(dt, w, h, wind, scrolled) {
      this.list = this.list.filter((p) => {
        p.phase += dt * p.sway;
        for (let i = 0; i < 3; i++) p.r[i] += p.spin[i] * dt * (1 + Math.abs(wind) * .02);
        const drift = Math.sin(p.phase) * mix(9, 30, p.z) - mix(5, 13, p.z) + wind * mix(.25, 1, p.z);
        const fall = mix(13, 42, p.z) * (1 + .28 * Math.sin(p.phase * 2));
        if (p.once) {
          p.born += dt;
          p.vy += (fall * 1.7 - p.vy) * Math.min(1, dt * 1.7);
          p.px += drift * dt * 1.2; p.py += p.vy * dt - scrolled;
          return p.py < h + 60;
        }
        p.x += drift * dt / w;
        p.y += (fall * dt - scrolled * mix(.10, .50, p.z)) / h;
        if (p.y > 1.12) { Object.assign(p, this.make(false)); p.y = -.12; }
        if (p.y < -.3) p.y = 1.1;
        if (p.x < -.12) p.x = 1.1; if (p.x > 1.12) p.x = -.1;
        return true;
      });
    }
    draw(w, h, ground) {
      const { gl, prog: { p, u } } = this;
      gl.useProgram(p);
      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.uniform2f(u.res, w, h);
      const one = (x, y, size, r, soft, alpha, cup, tone) => {
        gl.uniform2f(u.pos, x, y); gl.uniform1f(u.size, size); gl.uniform3f(u.rot, r[0], r[1], r[2]);
        gl.uniform1f(u.soft, Math.max(soft, 1.1 / size)); gl.uniform1f(u.alpha, alpha); gl.uniform1f(u.cup, cup); gl.uniform1f(u.tone, tone);
        draw(gl, this.mesh);
      };
      const k = clamp(Math.min(w, h * .8) / 420, .85, 1.7);
      this.list.slice().sort((a, b) => a.z - b.z).forEach((q) => {
        const size = mix(9, 40, q.z * q.z) * k;
        const soft = q.z > .7 ? mix(.10, .24, (q.z - .7) / .3) : mix(.05, .022, q.z);
        const alpha = q.once ? Math.min(1, q.born * 5) : this.near ? .62 : mix(.45, .95, q.z);
        one(q.once ? q.px : q.x * w, q.once ? q.py : q.y * h, size, q.r, soft, alpha, q.cup, q.tone);
      });
      if (ground) ground.forEach((g) => one(g.x, g.y, g.size * k, g.r, .03, .95, g.cup, g.tone));
    }
  }

  // ============================================================
  //  3. THE BOOK
  //  Real bending pages. Motion blur is made the way a film camera does it: every picture on the screen
  //  is the average of several moments, so the faster a page moves, the more it smears.
  // ============================================================
  const VIEW = `
    uniform vec2 res, off, jit; uniform float S; uniform vec3 view;     // view = tilt, roll, lift
    vec3 turn(vec3 p){
      float c=cos(view.x), s=sin(view.x); p = vec3(p.x, p.y*c - p.z*s*-1., p.z*c - p.y*s);
      c=cos(view.y); s=sin(view.y); return vec3(p.x*c-p.y*s, p.x*s+p.y*c, p.z);
    }
    vec4 project(vec3 q){ q.xy += off; float w = 1.-q.z/3.6; return vec4(q.xy*S*2./res + jit*w, -q.z*.25, w); }`;
  const LEAF_VS = VIEW + `
    attribute vec2 a; uniform float th, curl, z0, z1; uniform vec2 size;
    varying vec2 uv; varying vec3 n; varying float face;
    void main(){
      float x=0., z=0., st=a.x*size.x/10.;
      for(int i=0;i<10;i++){ float f=clamp(th+curl*(.4-(float(i)+.5)/10.*a.x),0.,3.14159); x+=cos(f)*st; z+=sin(f)*st; }
      float f=clamp(th+curl*(.4-a.x),0.,3.14159);
      n = turn(vec3(-sin(f),0.,cos(f)));
      vec3 q = turn(vec3(x, a.y*size.y, z+mix(z0,z1,th/3.14159)));
      face = dot(n, vec3(-off,3.6)-q);
      uv = vec2(a.x, a.y+.5);
      gl_Position = project(q);
    }`;
  const PALETTE_FS = `
    uniform vec3 pal[5]; uniform float time;
    vec3 flow(vec2 p, float seed){                                      // the five colors, always moving
      float k = p.x*(.9+.5*cos(seed*2.4)) + p.y*1.15*sin(seed*1.7+.9) + .20*sin(p.y*4.+time*2.+seed*3.) + time*.55 + seed*.41;
      k = abs(fract(k*.5)*2.-1.)*4.;
      vec3 c = mix(pal[0],pal[1],smoothstep(0.,1.,k)); c = mix(c,pal[2],smoothstep(1.,2.,k));
      c = mix(c,pal[3],smoothstep(2.,3.,k)); return mix(c,pal[4],smoothstep(3.,4.,k));
    }`;
  const LEAF_FS = PALETTE_FS + `
    uniform int kind; uniform sampler2D tex; uniform float has, ratio, seed, glow, shade, gone; uniform vec2 size;
    varying vec2 uv; varying vec3 n; varying float face;
    float hash(vec2 p){ p = fract(p*vec2(123.34,456.21)); p += dot(p,p+45.32); return fract(p.x*p.y); }
    void main(){
      bool front = face > 0.;
      vec3 N = normalize(n)*(front?1.:-1.);
      vec3 L = normalize(vec3(.62,.58,.62));
      float lit = max(0., dot(N,L)), behind = max(0., -dot(N,L));
      vec3 c;
      if (kind==1) {                                                    // the cover: green cloth, letters in pale foil
        bool outside = front ? (seed>0.) : (seed<0.);
        if (outside) {
          float w = sin(uv.x*size.x*620.)*sin(uv.y*size.y*620.);
          c = vec3(.155,.245,.200)*(1.+.07*w) + (hash(floor(uv*420.))-.5)*.018;
          if (has>.5) { vec4 t = texture2D(tex, vec2(uv.x,1.-uv.y)); c = mix(c, vec3(.97,.83,.78), t.a); }
          c *= mix(.55,1.,smoothstep(0.,.05,abs(uv.x-.035)));           // the fold next to the spine
        } else c = mix(vec3(.92,.86,.80), flow(uv*.7,1.3), .55);
        c *= .42 + .75*lit*glow + .12;
      } else {                                                          // a page
        vec3 paper = vec3(.965,.925,.875);
        vec2 m = has>.5 ? (uv-vec2(.045,.036))/vec2(.91,.928) : uv;
        float inside = step(0.,m.x)*step(m.x,1.)*step(0.,m.y)*step(m.y,1.);
        vec3 pic = flow(uv, seed);
        if (has>.5) {
          float want = size.x*.91/(size.y*.928);                        // fill the page without stretching the photo
          vec2 t = (m-.5)*(ratio>want ? vec2(want/ratio,1.) : vec2(1.,ratio/want))+.5;
          pic = texture2D(tex, vec2(t.x,1.-t.y)).rgb;
        }
        c = front ? mix(paper, pic, inside) : mix(paper, mix(paper,pic,has>.5?.30:.86)*.97, inside);   // the back: the picture shines through
        c *= .50 + .50*lit + .10*glow;
        c += vec3(1.,.84,.58)*behind*.26*glow;                          // evening light through the paper
        c *= mix(.52,1.,smoothstep(0.,.17,uv.x));                       // darker towards the fold
      }
      c *= 1.-shade*smoothstep(gone+.34,gone-.12,uv.x);                 // shadow of the page above
      gl_FragColor = vec4(c,1.);
    }`;
  const EDGE_VS = VIEW + `
    attribute vec2 a; uniform vec3 o, ex, ez; varying vec2 uv;
    void main(){ uv=vec2(a.x,a.y+.5); gl_Position = project(turn(o+ex*uv.x+ez*uv.y)); }`;
  const EDGE_FS = `
    uniform float glow; varying vec2 uv;
    void main(){ float l=.86+.14*sin(uv.y*170.); gl_FragColor=vec4(vec3(.86,.80,.74)*l*(.42+.30*glow),1.); }`;
  const DARK_FS = `
    uniform vec2 res; uniform float glow, dark;
    void main(){
      vec2 p=gl_FragCoord.xy/res; float asp=res.x/res.y; float d=distance(vec2(p.x*asp,p.y),vec2(asp*.95,1.08))/max(1.,asp*.8);
      vec3 c=vec3(.028,.044,.037)+vec3(.95,.84,.58)*exp(-d*3.0)*.40*glow+vec3(.30,.34,.25)*exp(-d*1.2)*.16*glow;
      gl_FragColor=vec4(c*dark,dark);
    }`;
  const COPY_FS = 'uniform sampler2D tex; uniform vec2 res; void main(){ gl_FragColor = texture2D(tex, gl_FragCoord.xy/res); }';

  // --- the timing, in seconds. Slow pages first, then faster and faster
  const LENGTH = 5;
  const LEAVES = 30;
  const TURNS = [[1.20, .84], [1.84, .62], [2.30, .46]];                 // photo pages 1, 2, 3: [start, how long]
  for (let i = 3, at = 2.64, gap = .115; i < LEAVES; i++) { TURNS.push([at, Math.max(.19, .38 - i * .011)]); at += gap; gap = Math.max(.028, gap * .925); }
  const LAST = TURNS[LEAVES - 1][0] + TURNS[LEAVES - 1][1];
  const COVER = [.10, .95];
  const SHUT = [LAST - .16, .42];                                       // the back cover closes the book
  const FALL = SHUT[0] + SHUT[1] - .05;                                 // the book is brought down
  const turnAt = ([s, d], t) => Math.PI * smooth(s, s + d, t);

  class Book {
    constructor(gl, canvas) {
      this.gl = gl; this.canvas = canvas;
      this.leaf = program(gl, LEAF_VS, LEAF_FS);
      this.edge = program(gl, EDGE_VS, EDGE_FS);
      this.dark = program(gl, FULL_VS, DARK_FS);
      this.copy = program(gl, FULL_VS, COPY_FS);
      this.mesh = sheet(gl, 22, 1); this.quad = sheet(gl, 1, 1);
      this.pics = [];
      this.moments = 8;                                                 // how many moments are averaged for the blur
      this.blank = this.texture(new Uint8Array([0, 0, 0, 0]));
    }
    texture(src) {
      const gl = this.gl, t = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, t);
      if (src instanceof Uint8Array) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, src);
      else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      return t;
    }
    // The title, written on the cover
    title(text, by) {
      const c = document.createElement('canvas'); c.width = 800; c.height = 1000;
      const x = c.getContext('2d');
      x.fillStyle = '#fff'; x.textBaseline = 'alphabetic';
      const font = (w, s) => w + ' ' + s + 'px Anuphan, "Noto Sans Thai", sans-serif';
      let size = 96, lines = [];
      const wrap = () => {
        x.font = font(400, size); lines = [''];
        // Thai has no spaces between words, so ask the browser where words end when it can tell us
        const words = window.Intl && Intl.Segmenter ? [...new Intl.Segmenter('th', { granularity: 'word' }).segment(text)].map((s) => s.segment) : text.split(/(\s)/);
        words.forEach((w) => {
          const line = lines[lines.length - 1];
          if (line && x.measureText(line + w).width > 610) lines.push(w.trimStart()); else lines[lines.length - 1] = line + w;
        });
        return lines.length > 4 || lines.some((l) => x.measureText(l).width > 640);
      };
      while (text && wrap() && size > 40) size -= 6;
      if (text) lines.forEach((l, i) => x.fillText(l, 108, 210 + size * .5 + i * size * 1.28));
      if (by) { x.font = font(400, 36); x.fillText(by, 108, 890, 610); }
      this.cover = this.texture(c);
    }
    addPhoto(img) { this.pics.push({ tex: this.texture(img), ratio: img.naturalWidth / img.naturalHeight }); }

    resize(w, h) {
      const gl = this.gl;
      if (this.w === w && this.h === h) return;
      this.w = w; this.h = h;
      if (!this.fbo) { this.fbo = gl.createFramebuffer(); this.color = this.texture(new Uint8Array(4)); this.depth = gl.createRenderbuffer(); }
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbo);
      gl.bindTexture(gl.TEXTURE_2D, this.color);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.color, 0);
      gl.bindRenderbuffer(gl.RENDERBUFFER, this.depth);
      gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT16, w, h);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, this.depth);
    }

    // One finished picture: the average of several moments
    draw(t, clock, glow) {
      const gl = this.gl, fast = smooth(1.9, 3.1, t);
      const n = Math.round(this.moments * mix(1, 2, fast)), open = mix(.010, .025, fast);             // the camera's shutter stays open longer when it goes fast
      for (let i = 0; i < n; i++) {
        const k = (i + Math.random() * .6) / n;
        gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbo);
        gl.viewport(0, 0, this.w, this.h);
        this.moment(t - open * (1 - k), clock, glow, [((i * .618) % 1 - .5) * 2 / this.w, ((i * .382 + .25) % 1 - .5) * 2 / this.h]);
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        gl.viewport(0, 0, this.w, this.h);
        gl.disable(gl.DEPTH_TEST); gl.enable(gl.BLEND);
        gl.blendColor(0, 0, 0, 1 / (i + 1)); gl.blendFunc(gl.CONSTANT_ALPHA, gl.ONE_MINUS_CONSTANT_ALPHA);
        gl.useProgram(this.copy.p); gl.uniform2f(this.copy.u.res, this.w, this.h);
        gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.color); gl.uniform1i(this.copy.u.tex, 0);
        draw(gl, this.quad);
      }
    }

    moment(t, clock, glow, jit) {
      const { gl, w, h } = this;
      gl.disable(gl.BLEND); gl.disable(gl.DEPTH_TEST);
      gl.useProgram(this.dark.p);
      gl.uniform2f(this.dark.u.res, w, h); gl.uniform1f(this.dark.u.glow, glow);
      gl.uniform1f(this.dark.u.dark, 1 - smooth(FALL + .06, LENGTH, t));
      gl.clear(gl.DEPTH_BUFFER_BIT);
      draw(gl, this.quad);
      if (t > LENGTH - .02) return;
      gl.enable(gl.DEPTH_TEST);

      // where the camera is. On a phone the right page fills the screen, on a computer you see the whole book
      const phone = w < h * .9;
      const scale = phone ? Math.min(w * .69, h * .42) : Math.min(w * .27, h * .54);
      const opening = smooth(COVER[0], COVER[0] + COVER[1], t), closing = smooth(SHUT[0] - .25, SHUT[0] + SHUT[1], t);
      const x = mix(mix(-.5, phone ? -.42 : 0, opening), .5, closing);
      const down = Math.max(0, t - FALL) / (LENGTH - .06 - FALL);
      const y = .02 * Math.sin(clock * .9) * (1 - opening) + .05 * smooth(FALL - .2, FALL + .08, t) - 3.1 * Math.pow(down, 2.3);
      const view = [mix(.26, .50, opening) - .12 * closing + down * .5, mix(-.035, .012, opening) + down * .16, 0];
      const setView = (u) => {
        gl.uniform2f(u.res, w, h); gl.uniform2f(u.off, x, y); gl.uniform2f(u.jit, jit[0], jit[1]);
        gl.uniform1f(u.S, scale); gl.uniform3f(u.view, view[0], view[1], view[2]); gl.uniform1f(u.glow, glow);
      };

      const PH = 1.25, THICK = .115;
      const angles = TURNS.map((turn) => turnAt(turn, t));
      const done = angles.reduce((s, a) => s + a / Math.PI, 0) / LEAVES;
      const right = THICK * (1 - done) + .012, left = THICK * done + .012;
      const cover = turnAt(COVER, t), back = turnAt(SHUT, t);

      // --- page edges of the two halves
      let u = this.edge.u;
      gl.useProgram(this.edge.p); setView(u);
      const edge = (o, ex, ez) => { gl.uniform3f(u.o, ...o); gl.uniform3f(u.ex, ...ex); gl.uniform3f(u.ez, ...ez); draw(gl, this.quad); };
      if (done < .995) { edge([0, -PH / 2, .012], [1, 0, 0], [0, 0, right - .012]); edge([1, -PH / 2, .012], [0, PH, 0], [0, 0, right - .012]); }
      if (done > .005) { edge([-1, -PH / 2, .012], [1, 0, 0], [0, 0, left - .012]); edge([-1, -PH / 2, .012], [0, PH, 0], [0, 0, left - .012]); }

      // --- covers and pages
      u = this.leaf.u;
      gl.useProgram(this.leaf.p); setView(u);
      gl.uniform3fv(u.pal, palette.flat()); gl.uniform1f(u.time, clock); gl.uniform1i(u.tex, 0);
      gl.activeTexture(gl.TEXTURE0);
      const leaf = (o) => {
        gl.uniform1i(u.kind, o.cover ? 1 : 0); gl.uniform2f(u.size, o.cover ? 1.035 : 1, o.cover ? PH + .05 : PH);
        gl.uniform1f(u.th, o.th); gl.uniform1f(u.curl, o.curl || 0); gl.uniform1f(u.z0, o.z0); gl.uniform1f(u.z1, o.z1);
        gl.uniform1f(u.seed, o.seed); gl.uniform1f(u.shade, o.shade || 0); gl.uniform1f(u.gone, o.gone || 0);
        gl.uniform1f(u.has, o.tex ? 1 : 0); gl.uniform1f(u.ratio, o.ratio || 1);
        gl.bindTexture(gl.TEXTURE_2D, o.tex || this.blank);
        draw(gl, this.mesh);
      };
      const page = (i) => ({ seed: i, tex: this.pics[i] && this.pics[i].tex, ratio: this.pics[i] && this.pics[i].ratio });

      leaf({ cover: true, th: back, z0: 0, z1: THICK + .035, seed: -1 });
      leaf({ cover: true, th: cover, z0: THICK + .03, z1: 0, seed: 1, tex: this.cover });
      // the shadow of the lowest page in the air falls on the pages lying flat
      const flying = angles.map((a, i) => i).filter((i) => angles[i] > .002 && angles[i] < Math.PI - .002);
      const low = flying.length ? angles[flying[flying.length - 1]] : cover, high = flying.length ? angles[flying[0]] : cover;
      const next = angles.findIndex((a) => a <= .002);
      if (next >= 0) leaf({ ...page(next), th: 0, z0: right, z1: right, shade: .5 * Math.max(0, Math.sin(low)), gone: Math.max(0, Math.cos(low)) });
      const before = flying.length ? flying[0] - 1 : next < 0 ? LEAVES - 1 : next - 1;
      if (before >= 0) leaf({ ...page(before), th: Math.PI, z0: left, z1: left, shade: .5 * Math.max(0, Math.sin(high)), gone: Math.max(0, -Math.cos(high)) });
      flying.forEach((i, k) => leaf({
        ...page(i), th: angles[i], curl: Math.sin(angles[i]) * (i < 3 ? 1.05 : 1.5), z0: right + .002, z1: left + .002 + k * .0006,
        shade: k < flying.length - 1 || k > 0 ? .16 : 0, gone: .6,
      }));
    }
    free() {
      const gl = this.gl;
      [this.color, this.cover, this.blank, ...this.pics.map((p) => p.tex)].forEach((t) => t && gl.deleteTexture(t));
      if (this.fbo) { gl.deleteFramebuffer(this.fbo); gl.deleteRenderbuffer(this.depth); }
    }
  }

  // ---------- five colors from the photos (a small "k-means": group similar colors, five times) ----------
  function readColors(images) {
    const c = document.createElement('canvas'); c.width = c.height = 24;
    const x = c.getContext('2d', { willReadFrequently: true });
    const px = [];
    images.forEach((img) => {
      x.drawImage(img, 0, 0, 24, 24);
      const d = x.getImageData(0, 0, 24, 24).data;
      for (let i = 0; i < d.length; i += 4) px.push([d[i] / 255, d[i + 1] / 255, d[i + 2] / 255]);
    });
    const light = (p) => p[0] * .3 + p[1] * .59 + p[2] * .11;
    px.sort((a, b) => light(a) - light(b));
    let mid = [.06, .28, .5, .72, .94].map((q) => px[Math.floor(q * (px.length - 1))]);
    for (let round = 0; round < 8; round++) {
      const sum = mid.map(() => [0, 0, 0, 0]);
      px.forEach((p) => {
        let best = 0, min = 9;
        mid.forEach((m, i) => { const d = (p[0] - m[0]) ** 2 + (p[1] - m[1]) ** 2 + (p[2] - m[2]) ** 2; if (d < min) { min = d; best = i; } });
        const s = sum[best], w = .06 + Math.max(...p) - Math.min(...p);   // colorful dots count more than grey ones
        s[0] += p[0] * w; s[1] += p[1] * w; s[2] += p[2] * w; s[3] += w;
      });
      mid = mid.map((m, i) => (sum[i][3] ? sum[i].slice(0, 3).map((v) => v / sum[i][3]) : m));
    }
    // photos average out to grey-brown, so bring back some of the color
    return mid.map((m) => { const l = light(m); return m.map((v) => clamp(l + (v - l) * 1.7, 0, 1) * .94 + .03); }).sort((a, b) => light(a) - light(b));
  }

  function loadPhoto(url) {
    return new Promise((ok) => {
      const img = new Image();
      img.crossOrigin = 'anonymous';                                    // needed before the graphics chip may use it
      img.onload = () => ok(img); img.onerror = () => ok(null);
      img.src = url;
    });
  }

  // ============================================================
  //  PUTTING IT TOGETHER
  // ============================================================
  let running = false;
  let backC, frontC, backGl, frontGl, light, quad, far, near, book = null;
  let head = null;
  let bookTime = -1, glowFrom = 0, finish = null;
  let last = 0, clock = 0, lastScroll = 0, wind = 0, stillDone = false;
  let slow = 0, frames = 0, quality = 1;
  let ground = [], groundKey = '';
  let watcher = null, viewerClean = false;

  function size(canvas, scale) {
    const w = Math.max(1, Math.round(canvas.clientWidth * scale)), h = Math.max(1, Math.round(canvas.clientHeight * scale));
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    return [w, h];
  }

  // The petals lying on the ground at the end of the page: one for every favorite, plus a few
  function groundPetals(rect, w) {
    const n = Math.min(70, 16 + (parseInt($('favCount').textContent, 10) || 0));
    const key = n + '|' + Math.round(w);
    if (key !== groundKey) {
      groundKey = key; ground = [];
      for (let i = 0; i < n; i++) {
        const s = (k) => { const v = Math.sin(i * 91.7 + k * 37.3) * 43758.5; return v - Math.floor(v); };   // same places every time
        const deep = s(1);
        ground.push({ fx: s(2), dy: deep, size: mix(13, 27, deep), r: [mix(1.0, 1.25, s(3)), (s(4) - .5) * .7, s(5) * 6.3], cup: mix(.2, .5, s(6)), tone: s(7) });
      }
      ground.sort((a, b) => a.dy - b.dy);
    }
    ground.forEach((g) => { g.x = g.fx * w; g.y = rect.bottom - 178 + g.dy * 78; });
    return ground;
  }

  function drawFront(dt, w, h, scrolled) {
    const [fw, fh] = size(frontC, Math.min(window.devicePixelRatio || 1, 1.5));
    frontGl.viewport(0, 0, fw, fh);
    frontGl.clearColor(0, 0, 0, 0); frontGl.clear(frontGl.COLOR_BUFFER_BIT);
    if (!calm) { near.step(dt, w, h, wind, scrolled); near.draw(w, h); }
  }

  function frame(now) {
    if (!running) return;
    requestAnimationFrame(frame);
    const raw = (now - last) / 1000;
    last = now;
    const dt = Math.min(raw, .05);
    clock += dt;

    // --- the intro
    if (book && bookTime >= 0) {
      bookTime += Math.min(raw, .25);                                   // real time, so it is 5 seconds on every phone
      if (raw > .030 && book.moments > 4) book.moments--;               // struggling? average fewer moments
    }
    if (book) {
      const s = Math.min(window.devicePixelRatio || 1, book.moments < 6 ? 1 : 1.5);
      const [w, h] = size(frontC, s);
      book.resize(w, h);
      book.draw(Math.max(0, bookTime), clock, smooth(0, 1.5, (now - glowFrom) / 1000));
      if (bookTime > FALL + .12) enter();
      if (bookTime >= LENGTH) endIntro();
      if (bookTime < FALL - .2) return;                                 // the page behind is still completely covered
    }

    // --- nothing to see behind a window: rest. In the photo viewer only a petal from a tapped heart moves
    if (document.hidden || !$('dlModal').hidden || !$('sendModal').hidden || !$('guide').hidden) { lastScroll = scrollY; return; }
    if (!$('lightbox').hidden) {
      lastScroll = scrollY;
      const all = near.list;
      near.list = all.filter((p) => p.once);
      if (near.list.length || !viewerClean) { drawFront(dt, innerWidth, backC.clientHeight, 0); viewerClean = !near.list.length; }
      near.list = all.filter((p) => !p.once).concat(near.list);
      return;
    }
    viewerClean = false;
    if (calm && stillDone && lastScroll === scrollY) return;            // "reduce motion": one still picture

    // --- is this phone keeping up? If not, draw less
    if (!book && !calm) {
      frames++; if (raw > .030 && raw < .25) slow++;
      if (frames >= 90) {
        if (slow > 45 && quality > 0) { quality -= .5; far.list.length = Math.ceil(far.list.length / 2); if (!quality) near.list.length = 0; }
        frames = slow = 0;
      }
    }

    const scrolled = clamp(scrollY - lastScroll, -200, 200);
    lastScroll = scrollY;
    wind += (clamp(scrolled * 5, -90, 90) - wind) * Math.min(1, dt * 3);
    const cw = innerWidth, ch = backC.clientHeight;

    const [w, h] = size(backC, quality < 1 ? .7 : Math.min(window.devicePixelRatio || 1, 1.5));
    backGl.viewport(0, 0, w, h);
    backGl.disable(backGl.BLEND);
    backGl.useProgram(light.p);
    backGl.uniform2f(light.u.res, w, h); backGl.uniform1f(light.u.time, clock);
    backGl.uniform1f(light.u.scroll, scrollY / Math.max(1, ch)); backGl.uniform3fv(light.u.pal, palette.flat());
    draw(backGl, quad);
    const foot = $('contact').getBoundingClientRect();
    if (!calm) far.step(dt, cw, ch, wind * .4, scrolled);
    far.draw(cw, ch, !$('contact').hidden && foot.top < ch ? groundPetals(foot, cw) : null);

    if (!book) drawFront(dt, cw, ch, scrolled);
    stillDone = true;
  }

  // The photos slide in from both sides and come into focus
  function enter() {
    const b = document.body;
    if (!b.classList.contains('th-dark')) return;
    b.classList.remove('th-dark');
    b.classList.add('th-enter');
    if ($('btnIntroSkip')) $('btnIntroSkip').remove();
    setTimeout(() => b.classList.remove('th-enter'), 2600);
  }
  function endIntro() {
    if (book) { book.free(); book = null; }
    frontC.classList.remove('intro');
    document.body.classList.remove('th-lock');
    enter();
    if (finish) { finish(); finish = null; }
  }

  const theme = {
    // waiting = keep the page dark, the book is coming
    start(waiting) {
      if (!running) {
        running = true;
        backC = document.createElement('canvas'); backC.className = 'th-back'; backC.setAttribute('aria-hidden', 'true');
        frontC = document.createElement('canvas'); frontC.className = 'th-front'; frontC.setAttribute('aria-hidden', 'true');
        document.body.prepend(backC); document.body.append(frontC);
        document.body.classList.add('th-ethereal');
        // studio name and language move to the top of the page, the buttons stay in the dock at the bottom
        head = document.createElement('div'); head.className = 'th-head';
        head.append($('brand'), $('langSwitch'));
        document.body.prepend(head);
        try {
          backGl = glOn(backC); frontGl = glOn(frontC);
          light = program(backGl, FULL_VS, LIGHT_FS); quad = sheet(backGl, 1, 1);
          far = new Petals(backGl, innerWidth < 700 ? 20 : 34, false);
          near = new Petals(frontGl, innerWidth < 700 ? 2 : 4, true);
          if (waiting && !calm) book = new Book(frontGl, frontC);
          last = glowFrom = performance.now(); lastScroll = scrollY;
          requestAnimationFrame(frame);
        } catch (e) {                                                   // no WebGL: the still background from the CSS stays
          running = 'still'; book = null;
          backC.remove(); frontC.remove();
        }
      }
      const dark = !!(waiting && book);
      document.body.classList.toggle('th-dark', dark);
      document.body.classList.toggle('th-lock', dark);
      frontC.classList.toggle('intro', dark);
      if (!waiting && book) { book.free(); book = null; }
    },

    async intro({ title, by, skip, photos }) {
      if (!book) { endIntro(); return; }
      const done = new Promise((ok) => { finish = ok; });
      const b = document.createElement('button');
      b.id = 'btnIntroSkip'; b.type = 'button'; b.className = 'th-skip'; b.textContent = skip;
      b.addEventListener('click', endIntro);
      document.body.append(b);
      const esc = (e) => { if (e.key === 'Escape') endIntro(); };
      document.addEventListener('keydown', esc);
      done.then(() => document.removeEventListener('keydown', esc));

      // Only three photos are loaded. A slow connection waits at most 2.5 s, then late pages show the colors instead
      const late = new Promise((ok) => setTimeout(ok, 2500));
      const got = photos.map(() => null);
      const loads = photos.map((u, i) => loadPhoto(u).then((img) => { got[i] = img; }));
      const font = document.fonts ? Promise.all([document.fonts.load('400 40px Anuphan', title + by + 'A'), document.fonts.load('400 40px Anuphan', 'ก')]).catch(() => {}) : null;
      await Promise.race([Promise.all([...loads, font]), late]);
      if (!book) return done;                                           // skipped while loading
      const ready = got.filter(Boolean);
      try {
        ready.forEach((img) => book.addPhoto(img));
        if (ready.length) palette = readColors(ready);
      } catch (_) {}
      book.title(title, by);
      bookTime = 0;
      return done;
    },

    // Every new row of photos: come into focus when it reaches the screen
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
      if (book) endIntro();
      running = false;
      if ($('btnIntroSkip')) $('btnIntroSkip').remove();
      if (backC) { backC.remove(); frontC.remove(); }
      if (head) { $('topbar').prepend($('brand')); $('topbar').querySelector('.bar-right').append($('langSwitch')); head.remove(); head = null; }
      document.body.classList.remove('th-ethereal', 'th-dark', 'th-lock', 'th-enter');
    },
  };

  // A tapped heart lets one petal go
  document.addEventListener('click', (e) => {
    const b = e.target.closest && e.target.closest('.fav, #lbFav');
    if (running !== true || calm || !b || !b.classList.contains('on')) return;
    const r = b.getBoundingClientRect();
    near.drop(r.left + r.width / 2, r.top + r.height / 2);
  });

  window.GalleryThemes = window.GalleryThemes || {};
  window.GalleryThemes.ethereal = theme;
})();
