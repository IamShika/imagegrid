// ============================================================
//  Overdriven Theme 1: ETHEREAL
//  A calm dusk under a blossom tree, inspired by the mood of the song "ethereal" by txmy.
//
//  In simple words, this file draws a small film with the graphics chip (WebGL):
//    1. THE SCENE   evening light, rays, blossom branches, floating lights - always moving
//    2. THE PETALS  falling and gliding in the wind, blurry up close and sharp far away
//    3. THE BOOK    the 5 second intro: a leather photo album whose pages turn slowly, then race by
//  There are two canvases: one behind the photos, one in front. Both draw the same scene, so when the
//  dark of the intro fades, the evening behind it is already there.
//  The page's look (colors, letters, buttons) is in theme-ethereal.css.
//  app.js calls: start() -> intro() -> watch(row) for every row of photos.
//
//  Materials: ethereal-leather.jpg and ethereal-paper.jpg are packed maps
//    leather: red = height (bump + displacement), green = roughness, blue = color
//    paper:   red = color with its fibers, green = height
// ============================================================
(() => {
  const $ = (id) => document.getElementById(id);
  const calm = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;   // "reduce motion" is on
  const small = Math.min(innerWidth, innerHeight) < 700;
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const mix = (a, b, k) => a + (b - a) * k;
  const smooth = (a, b, v) => { const k = clamp((v - a) / (b - a), 0, 1); return k * k * k * (k * (k * 6 - 15) + 10); };
  const rnd = (a, b) => a + Math.random() * (b - a);
  // "Random" numbers that are the same every time, so both canvases agree
  const fixed = (i, k) => { const v = Math.sin(i * 127.1 + k * 311.7) * 43758.5453; return v - Math.floor(v); };

  // Five colors used until we have read the real ones from the customer's photos
  let palette = [[.12, .20, .17], [.27, .38, .31], [.58, .50, .42], [.86, .68, .64], [.96, .89, .78]];

  // ============================================================
  //  Small WebGL helpers
  // ============================================================
  function glOn(canvas) {
    const gl = canvas.getContext('webgl', { alpha: true, premultipliedAlpha: true, antialias: false, depth: false });
    return gl && !gl.isContextLost() ? gl : null;
  }
  function program(gl, vs, fs, names = ['a']) {
    const p = gl.createProgram();
    [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]].forEach(([type, src]) => {
      const s = gl.createShader(type);
      gl.shaderSource(s, 'precision highp float;\n' + src); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error('shader: ' + gl.getShaderInfoLog(s));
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
    for (let i = 1; i < 4; i++) gl.disableVertexAttribArray(i);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.drawArrays(gl.TRIANGLES, 0, s.n);
  }
  function texture(gl, src, repeat) {
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    if (src) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src);
    else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([128, 128, 128, 0]));
    const wrap = repeat ? gl.REPEAT : gl.CLAMP_TO_EDGE;
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);
    if (repeat && src) {
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      const sharp = gl.getExtension('EXT_texture_filter_anisotropic');
      if (sharp) gl.texParameterf(gl.TEXTURE_2D, sharp.TEXTURE_MAX_ANISOTROPY_EXT, 4);
    } else gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    return t;
  }
  // An invisible picture we can draw into
  function target(gl, w, h, depth) {
    const t = { w, h, f: gl.createFramebuffer(), t: gl.createTexture() };
    gl.bindTexture(gl.TEXTURE_2D, t.t);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    [[gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_MIN_FILTER, gl.LINEAR]].forEach(([k, v]) => gl.texParameteri(gl.TEXTURE_2D, k, v));
    gl.bindFramebuffer(gl.FRAMEBUFFER, t.f);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t.t, 0);
    if (depth) {
      t.d = gl.createRenderbuffer();
      gl.bindRenderbuffer(gl.RENDERBUFFER, t.d);
      gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT16, w, h);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, t.d);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return t;
  }
  function freeTarget(gl, t) { if (!t) return; gl.deleteTexture(t.t); gl.deleteFramebuffer(t.f); if (t.d) gl.deleteRenderbuffer(t.d); }

  const NOISE = `
    float hash(vec2 p){ p = fract(p*vec2(123.34, 456.21)); p += dot(p, p+45.32); return fract(p.x*p.y); }
    float noise(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
      return mix(mix(hash(i),hash(i+vec2(1,0)),f.x), mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x), f.y); }
    float fbm(vec2 p){ return noise(p)*.55 + noise(p*2.03+7.1)*.29 + noise(p*4.1+3.7)*.16; }`;
  const FULL_VS = 'attribute vec2 a; void main(){ gl_Position = vec4(a.x*2.-1., a.y*2., 0., 1.); }';

  // ============================================================
  //  THE WIND: a soft breeze, and now and then a gust that travels over the page
  // ============================================================
  const wind = { now: 0, scroll: 0, touch: 0 };
  function blow(clock, dt, scrolled) {
    const gust = Math.pow(Math.max(0, Math.sin(clock * .43) * Math.sin(clock * .171 + 1.1)), 2);
    wind.scroll += (clamp(scrolled * 5, -90, 90) - wind.scroll) * Math.min(1, dt * 3);
    wind.touch *= Math.exp(-dt * 1.8);
    wind.now = -9 + Math.sin(clock * .7) * 6 - gust * 95 + wind.touch;
  }

  // ============================================================
  //  1. THE SCENE
  //  The air is painted small and stretched (it is soft anyway), so even slow phones can do it.
  //  On top come "dots": soft round things for branches, blossoms, floating lights and dust.
  // ============================================================
  const AIR_FS = NOISE + `
    uniform vec2 res; uniform float time, sink;
    void main(){
      vec2 p = gl_FragCoord.xy/res; float asp = res.x/res.y, wide = max(1., asp*.8);
      vec2 q = vec2(p.x*asp, p.y);
      vec2 flow = vec2(fbm(q*1.3+vec2(time*.021,3.)), fbm(q*1.3+vec2(8.,-time*.017)));
      float fog = fbm(q*1.7 + flow*1.5 + vec2(-time*.034, time*.008));
      vec3 c = mix(vec3(.032,.056,.048), vec3(.078,.128,.108), smoothstep(0.,1.,p.y));
      c = mix(c, vec3(.125,.180,.148), smoothstep(.38,.80,fog)*(.30+.45*p.y));
      // the low sun. It sinks and turns pink while the customer scrolls down
      vec2 sun = vec2(asp*.94, 1.07 - sink*.16);
      vec2 way = q-sun; float d = length(way)/wide, ang = atan(way.y, way.x);
      float breath = .90 + .10*sin(time*.42);
      vec3 gold = mix(vec3(1.,.83,.53), vec3(.98,.60,.52), sink);
      c += gold*exp(-d*2.7)*.74*breath*(1.-sink*.35);
      c += mix(vec3(.62,.50,.36), vec3(.50,.34,.40), sink)*exp(-d*1.15)*.24*(.6+.8*fog);
      // rays of light, slowly turning
      float ray = noise(vec2(ang*7.+time*.045, 1.))*.55 + noise(vec2(ang*17.-time*.07, 9.))*.45;
      c += gold*smoothstep(.46,.92,ray)*exp(-d*1.25)*smoothstep(.02,.35,d)*.36*(.55+.75*fog);
      // dark hills of leaves far away, and mist on the ground
      float leaves = fbm(vec2(q.x*2.1, q.y*1.4)+vec2(time*.010,20.));
      c *= mix(1., .58, smoothstep(.50,.74, leaves + (.42-p.y)*.55));
      c += vec3(.070,.094,.076)*pow(1.-p.y,3.)*smoothstep(.25,.75,fog)*1.4;
      gl_FragColor = vec4(c,1.);
    }`;
  const SKY_FS = NOISE + `
    uniform sampler2D tex; uniform vec2 res; uniform float time, night;
    void main(){
      vec3 c = texture2D(tex, gl_FragCoord.xy/res).rgb;
      c = mix(c, c*vec3(.44,.47,.50) , night);
      c += (hash(gl_FragCoord.xy*.731+fract(time)*61.)-.5)*.020;          // film grain, also hides color steps
      gl_FragColor = vec4(c,1.);
    }`;
  // dot = place(2) size(2) | turn, kind, soft, glow | color(4)
  const DOT_VS = `
    attribute vec2 a; attribute vec4 b, c, d; uniform vec2 res; varying vec2 v, w; varying vec4 col; varying vec3 k;
    void main(){ v=a; col=d; k=c.yzw; float s=sin(c.x), o=cos(c.x); w=vec2(a.x*o-a.y*s, a.x*s+a.y*o); vec2 p=a*b.zw; p=vec2(p.x*o-p.y*s, p.x*s+p.y*o)+b.xy;
      gl_Position=vec4(p.x/res.x*2.-1., 1.-p.y/res.y*2., 0., 1.); }`;
  const DOT_FS = `
    varying vec2 v, w; varying vec4 col; varying vec3 k;
    void main(){
      float r = length(v), m; vec3 c = col.rgb;
      if (k.x < .5) m = smoothstep(1., 1.-k.y, r);                                       // soft blob
      else if (k.x < 1.5) {                                                              // light through a lens: bright rim, thin color edge
        m = smoothstep(1., .90, r)*(.42 + .58*smoothstep(.35,.96,r) + .16*smoothstep(.5,0.,r));
        c *= mix(vec3(1.), vec3(1.10,.98,.86), smoothstep(.72,.98,r));
      } else if (k.x < 2.5) m = exp(-r*r*7.)+.6*exp(-r*r*60.);                           // tiny spark
      else {                                                                             // a blossom with five petals
        float f = abs(cos(atan(v.y,v.x)*2.5)), rim = .50+.44*pow(f,.55)-.07*smoothstep(.95,1.,f);
        m = smoothstep(rim+k.y*.25, rim-k.y, r);
        float side = dot(w, vec2(.70,-.71));                                             // the petals towards the sun glow, the others fall into shade
        c *= mix(vec3(.52,.44,.50), vec3(1.16,1.08,1.), smoothstep(-.75,.75,side)) * mix(.80, 1.06, smoothstep(.05,.7,r)) * mix(.80, 1., smoothstep(.0,.55,f));
        c = mix(c, c*vec3(.80,.36,.42), exp(-r*r*22.)*(1.-k.y*.7));
        c += vec3(.50,.38,.18)*exp(-r*r*170.)*(1.-k.y)*c.r;
      }
      m *= col.a;
      gl_FragColor = vec4(c*m, m*(1.-k.z));                                              // glow 1 = adds light, 0 = covers
    }`;

  // Everything in the scene, in parts of the screen. Filled once, moved every frame
  const lights = [], dust = [], twigs = [], flowers = [];
  (() => {
    const n = small ? 15 : 26;
    for (let i = 0; i < n; i++) {
      const z = fixed(i, 1);
      lights.push({ x: fixed(i, 2), y: fixed(i, 3) * 1.3, z, r: mix(13, small ? 48 : 74, z * z), up: mix(4, 15, fixed(i, 4)), w: mix(.25, .75, fixed(i, 5)), ph: fixed(i, 6) * 6.3, tint: fixed(i, 7) });
    }
    for (let i = 0; i < (small ? 26 : 54); i++) dust.push({ x: fixed(i, 11), y: fixed(i, 12), z: fixed(i, 13), up: mix(3, 14, fixed(i, 14)), ph: fixed(i, 15) * 6.3, w: mix(.5, 1.6, fixed(i, 16)) });
    // branches: from, bend, to (x and y in parts of the screen), thickness
    [[[1.10, -.04], [.92, .13], [.60, .085], 13, 1], [[.90, .05], [.80, .17], [.83, .27], 8, .8], [[-.10, .02], [.10, .05], [.27, .19], 11, .7], [[1.10, .60], [.98, .55], [.88, .62], 9, .7], [[-.10, .84], [.00, .77], [.13, .80], 9, .6]].forEach(([p, q, r, thick, many], b) => {
      const at = (k) => [0, 1].map((i) => (1 - k) * (1 - k) * p[i] + 2 * k * (1 - k) * q[i] + k * k * r[i] + Math.sin(k * 9 + b * 2 + i) * .007);
      for (let i = 0; i < 12; i++) {
        const k = i / 12, [x, y] = at(k), [x2, y2] = at(k + 1 / 12);
        twigs.push({ x: (x + x2) / 2, y: (y + y2) / 2, dx: x2 - x, dy: y2 - y, t: mix(thick, thick * .35, k), k, b });
      }
      // blossoms sit in little bunches, the way they grow
      const n = Math.round((small ? 17 : 25) * many);
      for (let i = 0; i < n; i++) {
        const bunch = Math.floor(i / 4), k = .10 + .90 * fixed(bunch, 20 + b), [x, y] = at(k), a = fixed(i, 30 + b) * 6.3, far = .012 + .030 * fixed(i, 40 + b);
        flowers.push({ x, y, ox: Math.cos(a) * far, oy: Math.sin(a) * far, r: mix(8, 22, Math.pow(fixed(i, 50 + b), 1.2)), k, b, ph: fixed(i, 60 + b) * 6.3, tint: fixed(i, 70 + b), blur: fixed(i, 80 + b), flat: mix(.55, 1, fixed(i, 85 + b)) });
      }
    });
    flowers.sort((a, b) => b.blur - a.blur);
  })();
  const wrap = (v, a, b) => a + ((((v - a) % (b - a)) + (b - a)) % (b - a));

  class Scene {
    constructor(gl) {
      this.gl = gl;
      this.air = program(gl, FULL_VS, AIR_FS); this.sky = program(gl, FULL_VS, SKY_FS);
      this.dot = program(gl, DOT_VS, DOT_FS, ['a', 'b', 'c', 'd']);
      this.quad = sheet(gl, 1, 1);
      this.buf = gl.createBuffer(); this.data = new Float32Array(14 * 6 * 260); this.n = 0;
    }
    add(x, y, w, h, turn, kind, soft, glow, c, a) {
      if (this.n >= 260 || a < .004) return;
      let i = this.n++ * 84; const d = this.data;
      [[-1, -1], [1, -1], [-1, 1], [-1, 1], [1, -1], [1, 1]].forEach(([u, v]) => { d.set([u, v, x, y, w, h, turn, kind, soft, glow, c[0], c[1], c[2], a], i); i += 14; });
    }
    flush(w, h) {
      if (!this.n) return;
      const { gl } = this;
      gl.useProgram(this.dot.p); gl.uniform2f(this.dot.u.res, w, h);
      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.buf);
      gl.bufferData(gl.ARRAY_BUFFER, this.data.subarray(0, this.n * 84), gl.DYNAMIC_DRAW);
      [[2, 0], [4, 2], [4, 6], [4, 10]].forEach(([size, off], i) => { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, size, gl.FLOAT, false, 56, off * 4); });
      gl.drawArrays(gl.TRIANGLES, 0, this.n * 6);
      this.n = 0;
    }
    // into = where to draw (null = the screen), pw/ph = real pixels, w/h = CSS pixels
    draw(into, pw, ph, w, h, clock, night, scrollY, sink) {
      const { gl } = this;
      const aw = Math.max(48, Math.round(pw / 5)), ah = Math.max(48, Math.round(ph / 5));
      if (!this.low || this.low.w !== aw || this.low.h !== ah) { freeTarget(gl, this.low); this.low = target(gl, aw, ah); }
      gl.disable(gl.BLEND); gl.disable(gl.DEPTH_TEST);
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.low.f); gl.viewport(0, 0, aw, ah);
      gl.useProgram(this.air.p);
      gl.uniform2f(this.air.u.res, aw, ah); gl.uniform1f(this.air.u.time, clock); gl.uniform1f(this.air.u.sink, sink);
      draw(gl, this.quad);
      gl.bindFramebuffer(gl.FRAMEBUFFER, into); gl.viewport(0, 0, pw, ph);
      gl.useProgram(this.sky.p); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.low.t);
      gl.uniform1i(this.sky.u.tex, 0); gl.uniform2f(this.sky.u.res, pw, ph); gl.uniform1f(this.sky.u.time, clock); gl.uniform1f(this.sky.u.night, night);
      draw(gl, this.quad);

      const k = clamp(Math.min(w, h * .8) / 420, .85, 1.9), lit = 1 - night * .55, blow = wind.now * .16;
      const sway = (o) => Math.sin(clock * .8 + o.b * 2 + o.k * 1.4) * 5 * o.k + blow * o.k;
      // branches stay with the page: they scroll away slower than the photos (depth)
      const up = scrollY * .35;
      twigs.forEach((o) => {
        const len = Math.hypot(o.dx * w, o.dy * h);
        this.add(o.x * w + sway(o), o.y * h + sway(o) * .5 - up, len * .62 + o.t * k, o.t * k, Math.atan2(o.dy * h, o.dx * w), 0, .95, 0, [.040, .046, .036], .46);
      });
      flowers.forEach((o) => {
        const s = sway(o), near = clamp(1.10 - Math.hypot(1 - o.x, o.y * .8), .22, 1);     // brighter next to the sun
        const pink = [mix(.88, 1, o.tint), mix(.66, .88, o.tint), mix(.66, .83, o.tint)].map((v) => v * mix(.30, .98, near * near) * mix(1, .56, night));
        const u = Math.min(w, h), r = o.r * k * (1 + o.blur * .75);
        this.add(o.x * w + o.ox * u * 1.6 + s * 1.25, o.y * h + o.oy * u * 1.6 + s * .5 + Math.sin(clock * 1.1 + o.ph) * 1.6 - up, r, r * o.flat, o.ph + Math.sin(clock * .9 + o.ph) * .05, 3, mix(.16, .85, o.blur), 0, pink, mix(.90, .36, o.blur));
      });
      lights.forEach((o) => {
        const y = wrap(o.y * h - clock * o.up - scrollY * mix(.05, .22, o.z), -.18 * h, 1.18 * h);
        const x = wrap(o.x * w + Math.sin(clock * o.w * .55 + o.ph) * mix(9, 34, o.z) + clock * mix(-2.5, 3.5, o.tint), -.12 * w, 1.12 * w);
        const focus = 1 + .16 * Math.sin(clock * .31 + o.ph);                               // the lens hunts for focus
        const pulse = .5 + .5 * Math.sin(clock * o.w * 1.35 + o.ph * 3);
        const c = palette[o.tint < .4 ? 4 : o.tint < .78 ? 3 : 2].map((v, i) => mix(v, [1, .84, .58][i], .6));
        const r = o.r * k * focus, edge = Math.abs(x / w - .5) * .34;                       // towards the edge of a lens, circles become almonds
        this.add(x, y, r * (1 - edge), r, (x / w - .5) * .5, 1, 0, 1, c, mix(.045, .21, pulse * pulse) / (focus * focus) * mix(1.25, .75, o.z) * lit);
      });
      dust.forEach((o) => {
        const y = wrap(o.y * h - clock * o.up - scrollY * mix(.1, .5, o.z), -20, h + 20);
        const x = wrap(o.x * w + Math.sin(clock * o.w * .5 + o.ph) * 22 + blow * 3 * o.z, -20, w + 20);
        const blink = Math.pow(.5 + .5 * Math.sin(clock * o.w * 2 + o.ph), 3);
        this.add(x, y, mix(2.4, 6.5, o.z) * k, mix(2.4, 6.5, o.z) * k, 0, 2, 0, 1, [1, .88, .62], (.10 + .75 * blink) * lit);
      });
      this.flush(w, h);
    }
  }

  // ============================================================
  //  2. THE PETALS
  // ============================================================
  const PETAL_VS = `
    attribute vec2 a; uniform vec2 res, pos; uniform float size, cup, lie; uniform vec3 rot; varying vec2 uv; varying vec3 n;
    mat3 rx(float t){ float c=cos(t),s=sin(t); return mat3(1.,0.,0., 0.,c,s, 0.,-s,c); }
    mat3 ry(float t){ float c=cos(t),s=sin(t); return mat3(c,0.,-s, 0.,1.,0., s,0.,c); }
    mat3 rz(float t){ float c=cos(t),s=sin(t); return mat3(c,s,0., -s,c,0., 0.,0.,1.); }
    void main(){
      uv = vec2(a.x-.5, a.y)*1.5;
      float wave = .10*sin(uv.x*9.+uv.y*3.);                          // a slightly wavy edge
      vec3 p = vec3(uv, cup*(uv.x*uv.x*1.7 - uv.y*uv.y*.8) + wave*uv.y*.35);
      vec3 m = normalize(vec3(-cup*3.4*uv.x, cup*1.6*uv.y - wave*.35, 1.));
      mat3 r = lie>.5 ? rx(rot.x)*rz(rot.z)*ry(rot.y) : rz(rot.z)*ry(rot.y)*rx(rot.x);
      p = r*p; n = r*m;
      vec2 s = pos + p.xy*size;
      gl_Position = vec4(s.x/res.x*2.-1., 1.-s.y/res.y*2., 0., 1.);
    }`;
  const PETAL_FS = `
    uniform float soft, alpha, tone, lit; varying vec2 uv; varying vec3 n;
    void main(){
      // a cherry petal: narrow foot, round shoulders, small notch at the tip
      float y = uv.y + .5;
      float half_w = .47*pow(clamp(sin(3.14159*pow(clamp(y,0.,1.),.70)),0.,1.),.62);
      float tip = 1. - .15*(1.-smoothstep(0.,.13,abs(uv.x)));
      float edge = min(half_w-abs(uv.x), min(y, tip-y)*.9);
      float a = smoothstep(-soft, soft, edge);
      if (a < .004) discard;
      vec3 N = normalize(n), L = normalize(vec3(.62,-.70,-.42));       // light comes from behind, top right
      float through = pow(abs(dot(N,L)), 1.2);                         // light shining through the petal
      vec3 col = mix(vec3(.82,.44,.50), vec3(.985,.85,.83), smoothstep(.0,.60,y));
      col = mix(col, vec3(1.,.95,.87), tone*.5);
      float vein = .5+.5*cos(uv.x*52./(.35+y));
      col *= .94+.06*vein*(1.-smoothstep(0.,.12,soft));
      col *= .50 + .74*through;
      col += vec3(1.,.84,.60)*pow(through,6.)*.26 + vec3(1.,.90,.80)*smoothstep(.10,.0,edge)*.10;
      a *= alpha;
      gl_FragColor = vec4(col*lit*a, a);
    }`;

  class PetalPainter {
    constructor(gl) { this.gl = gl; this.prog = program(gl, PETAL_VS, PETAL_FS); this.mesh = sheet(gl, 7, 7); }
    begin(w, h, lit) {
      const { gl, prog: { p, u } } = this;
      gl.useProgram(p); gl.disable(gl.DEPTH_TEST); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.uniform2f(u.res, w, h); gl.uniform1f(u.lit, lit); gl.uniform1f(u.lie, 0);
      this.k = clamp(Math.min(w, h * .8) / 420, .85, 1.7);
    }
    one(x, y, size, r, soft, alpha, cup, tone) {
      const { gl, prog: { u } } = this;
      gl.uniform2f(u.pos, x, y); gl.uniform1f(u.size, size); gl.uniform3f(u.rot, r[0], r[1], r[2]);
      gl.uniform1f(u.soft, Math.max(soft, 1.1 / size)); gl.uniform1f(u.alpha, alpha); gl.uniform1f(u.cup, cup); gl.uniform1f(u.tone, tone);
      draw(gl, this.mesh);
    }
    list(petals, w, h) {
      petals.slice().sort((a, b) => a.z - b.z).forEach((q) => {
        const size = mix(9, 42, q.z * q.z) * this.k * q.big;
        const soft = q.z > .7 ? mix(.10, .24, (q.z - .7) / .3) : mix(.05, .022, q.z);
        const alpha = Math.min(1, q.age * 5) * (q.z > .7 ? .60 : mix(.55, .96, q.z));
        const x = q.px, y = q.py;
        if (q.whole) for (let i = 0; i < 5; i++) {                        // sometimes a whole blossom comes down
          const a = q.r[2] + i * 1.2566;
          this.one(x + Math.sin(a) * size * .47, y - Math.cos(a) * size * .47, size * .92, [q.r[0] * .25 + .45, 0, a], soft, alpha, .5, q.tone);
        } else this.one(x, y, size, q.r, soft, alpha, q.cup, q.tone);
      });
    }
    ground(list) {
      const { gl, prog: { u } } = this;
      gl.uniform1f(u.lie, 1);
      list.forEach((g) => {
        const s = g.size * this.k;
        gl.uniform1f(u.lit, 0); this.one(g.x - s * .10, g.y + s * .13, s * 1.12, g.r, .22, .42, 0, 0);    // its shadow
        gl.uniform1f(u.lit, 1); this.one(g.x, g.y, s, g.r, .03, .96, g.cup, g.tone);
      });
      gl.uniform1f(u.lie, 0);
    }
  }

  // Petals don't just drop: they glide to one side, stall, tip over and glide back
  class Petals {
    constructor(count, near) { this.near = near; this.count = count; this.list = []; }
    fill(w, h) { while (this.list.filter((p) => !p.once).length < this.count) this.list.push(this.make(w, h, true)); }
    make(w, h, anywhere) {
      const z = this.near ? rnd(.72, 1) : Math.pow(Math.random(), 1.4) * .64;       // 0 = far away, 1 = close to your eyes
      return {
        z, px: rnd(-.05, 1.12) * w, py: anywhere ? rnd(-.1, 1.05) * h : rnd(-.22, -.06) * h, vx: 0, vy: 20, age: anywhere ? 1 : 0,
        r: [rnd(0, 6.3), rnd(0, 6.3), rnd(0, 6.3)], roll: rnd(-.5, .5), glide: Math.random() < .68, tumble: rnd(.6, 1.9),
        w: rnd(1.0, 1.9), phase: rnd(0, 6.3), cup: rnd(.35, .85), tone: Math.random(), big: rnd(.75, 1.25), whole: !this.near && z > .22 && Math.random() < .07,
      };
    }
    // Petals that belong to a moment: a tapped heart, or flying out of the book
    drop(x, y, vx, vy, z) { this.list.push(Object.assign(this.make(1, 1, false), { z, px: x, py: y, vx, vy, once: true, whole: false })); }
    step(dt, w, h, scrolled) {
      this.fill(w, h);
      this.list = this.list.filter((p) => {
        p.age += dt; p.phase += dt * p.w;
        const far = mix(.35, 1.25, p.z), s = Math.sin(p.phase), c = Math.cos(p.phase);
        const push = wind.now * far * (.75 + .5 * Math.sin(p.px * .006 + p.phase * .3));     // the gust doesn't hit all at once
        const vx = c * 40 * far * (p.glide ? 1 : .35) + push;
        const vy = (p.glide ? 12 + 34 * Math.abs(s) : 30) * far + Math.abs(push) * .10;
        const ease = Math.min(1, dt * (p.once ? 1.5 : 4));
        p.vx += (vx - p.vx) * ease; p.vy += (vy - p.vy) * ease;
        p.px += p.vx * dt; p.py += p.vy * dt - scrolled * (p.once ? 1 : mix(.10, .50, p.z));
        const quick = 1 + Math.min(3, Math.hypot(p.vx, p.vy) / 160);
        if (p.glide) { p.r[0] = .55 + c * .75; p.r[1] = s * .85; p.r[2] += (p.roll + p.vx * .004) * dt * quick; }
        else { p.r[0] += p.tumble * dt * quick; p.r[1] += p.tumble * .6 * dt * quick; p.r[2] += p.roll * dt * quick; }
        if (p.once) return p.py < h + 70 && p.px > -90 && p.px < w + 90;
        if (p.py > h * 1.1) { Object.assign(p, this.make(w, h, false)); p.age = 1; }
        if (p.py < -.3 * h) p.py = h * 1.08;
        if (p.px < -.12 * w) p.px = 1.1 * w; else if (p.px > 1.14 * w) p.px = -.1 * w;
        return true;
      });
    }
  }

  // ============================================================
  //  3. THE BOOK
  // ============================================================
  const VIEW = `
    uniform vec2 res, off, jit; uniform float S; uniform vec3 view;       // view = tilt, roll, yaw
    vec3 turn(vec3 p){
      float c=cos(view.z), s=sin(view.z); p = vec3(p.x*c+p.z*s, p.y, p.z*c-p.x*s);
      c=cos(view.x); s=sin(view.x); p = vec3(p.x, p.y*c+p.z*s, p.z*c-p.y*s);
      c=cos(view.y); s=sin(view.y); return vec3(p.x*c-p.y*s, p.x*s+p.y*c, p.z);
    }
    vec4 project(vec3 q){ q.xy += off; float w = 1.-q.z/3.6; return vec4(q.xy*S*2./res + jit*w, -q.z*.25, w); }`;
  // How paper behaves: it is pulled up at a corner, bends, trembles, and rests in a soft bulge next to the fold
  const LEAF_VS = VIEW + `
    attribute vec2 a; uniform float th, curl, lead, flap, z0, z1, bulge0, bulge1, time; uniform vec2 size;
    varying vec2 uv; varying vec3 n, T, B, P; varying float face;
    const float PI = 3.14159265;
    vec3 paper(vec2 q){
      float t = clamp(th + lead*(.5-(q.y+.5))*sin(th), 0., PI), lift = sin(t);
      float x=0., z=0., st=q.x*size.x/10.;
      for(int i=0;i<10;i++){
        float s=(float(i)+.5)/10.*q.x;
        float f=clamp(t + curl*lift*(.42-s) + flap*lift*sin(s*6.5-time*21.+q.y*2.)*s, 0., PI);
        x+=cos(f)*st; z+=sin(f)*st;
      }
      float side = cos(t), b = side>0. ? bulge0 : bulge1;
      z += b*4.4*q.x*exp(-4.6*q.x)*side*side;
      return vec3(x, q.y*size.y, z+mix(z0,z1,t/PI));
    }
    void main(){
      vec3 p = paper(a), pu = paper(a+vec2(.012,0.))-p, pv = paper(a+vec2(0.,.02))-p;
      T = normalize(turn(pu)); B = normalize(turn(pv)); n = normalize(cross(T,B));
      vec3 q = turn(p);
      P = q; P.xy += off; face = dot(n, vec3(0.,0.,3.6)-P);
      uv = vec2(a.x, a.y+.5);
      gl_Position = project(q);
    }`;
  // Light that falls through leaves: soft patches that wander over the book
  const LIGHT = NOISE + `
    uniform float time, glow;
    const vec3 SUN = vec3(.566,.530,.632);
    float dapple(vec3 p){ vec2 q = p.xy*1.5 + vec2(time*.10+sin(time*.7)*.05, sin(time*.55)*.10);
      return mix(.50, 1.16, smoothstep(.33,.66, noise(q)*.62+noise(q*2.3+4.)*.38)); }
    float shine(vec3 N, vec3 V, vec3 L, float r){ vec3 H=normalize(L+V); float a=r*r, d=max(0.,dot(N,H)); d=d*d*(a*a-1.)+1.; return a*a/(3.14159*d*d); }`;
  const FLOW = `
    uniform vec3 pal[5];
    vec3 flow(vec2 p, float seed){                                          // the five colors of the gallery, always moving
      float k = p.x*(.9+.5*cos(seed*2.4)) + p.y*1.15*sin(seed*1.7+.9) + .20*sin(p.y*4.+time*2.+seed*3.) + time*.55 + seed*.41;
      k = abs(fract(k*.5)*2.-1.)*4.;
      vec3 c = mix(pal[0],pal[1],smoothstep(0.,1.,k)); c = mix(c,pal[2],smoothstep(1.,2.,k));
      c = mix(c,pal[3],smoothstep(2.,3.,k)); return mix(c,pal[4],smoothstep(3.,4.,k));
    }`;
  const LEAF_FS = LIGHT + FLOW + `
    uniform sampler2D texF, texB, fiber; uniform float hasF, hasB, seed, shade, gone, leak;
    varying vec2 uv; varying vec3 n, T, B, P; varying float face;
    void main(){
      bool front = face > 0.;
      vec2 at = front ? uv : vec2(1.-uv.x, uv.y);
      vec2 g = at*vec2(1.,1.25)*1.15 + seed*.37;
      vec3 f = texture2D(fiber, g).rgb;                                      // the real paper: fibers, specks, tiny hills
      vec2 e = vec2(1.5/512.,0.);
      vec2 hill = vec2(texture2D(fiber,g+e.xy).g-f.g, texture2D(fiber,g+e.yx).g-f.g);
      vec3 V = normalize(vec3(0.,0.,3.6)-P);
      vec3 paper = vec3(.945,.895,.835)*(.80+.26*f.r);
      vec4 pic = front ? texture2D(texF, vec2(at.x,1.-at.y)) : texture2D(texB, vec2(at.x,1.-at.y));
      pic *= front ? hasF : hasB;
      vec3 N = normalize(n*(front?1.:-1.) - (T*hill.x + B*hill.y)*mix(.55,.10,pic.a));
      vec3 c = mix(paper, pic.rgb*(.95+.07*f.r), pic.a);
      vec4 other = front ? texture2D(texB, vec2(1.-at.x,1.-at.y))*hasB : texture2D(texF, vec2(1.-at.x,1.-at.y))*hasF;
      c = mix(c, c*mix(vec3(1.), other.rgb*1.25, .8), other.a*.10);           // the picture on the other side shines through a little
      c = mix(c, flow(at,seed), leak);                                        // when the pages race: streaks of the five colors
      float lit = max(0.,dot(N,SUN)), behind = max(0.,-dot(N,SUN)), d = dapple(P);
      float spec = shine(N,V,SUN,mix(.62,.38,pic.a))*lit*mix(.05,.11,pic.a);
      vec3 l = vec3(.30,.335,.345) + vec3(1.,.90,.74)*lit*.86*glow*d + vec3(1.,.72,.44)*behind*.42*glow;
      c = c*l + vec3(1.,.90,.74)*spec*glow*d;
      c *= mix(.36,1.,smoothstep(0.,.20,uv.x));                               // darker towards the fold
      c *= 1.-shade*smoothstep(gone+.36,gone-.14,uv.x);                       // shadow of the page above
      gl_FragColor = vec4(c,1.);
    }`;
  // The cover: PU leather with bump and displacement, a pressed frame, and the title in warm foil
  const COVER_FS = LIGHT + `
    uniform sampler2D texF, skin, fiber; uniform float hasF, outer, sheen; uniform vec2 size; uniform vec3 tint;
    varying vec2 uv; varying vec3 n, T, B, P; varying float face;
    float box(vec2 p, vec2 b, float r){ vec2 q=abs(p)-b+r; return length(max(q,0.))+min(max(q.x,q.y),0.)-r; }
    float press(vec2 at){                                                    // a double frame pressed into the leather
      vec2 p=(at-vec2(.53,.5))*size; float d=box(p,vec2(.425,.565),.03), e=box(p,vec2(.398,.538),.02);
      return -exp(-d*d*26000.)*.9 - exp(-e*e*52000.)*.5;
    }
    void main(){
      bool front = face > 0.;
      vec3 V = normalize(vec3(0.,0.,3.6)-P), N0 = n*(front?1.:-1.);
      if ((front ? 1. : -1.)*outer < 0.) {                                   // inside: plain blossom colored paper
        vec3 f = texture2D(fiber, uv*vec2(1.,1.25)*1.2).rgb;
        vec2 at = vec2(uv.x,uv.y-.5)*size;
        vec2 cell = at*7.; cell.x += .5*mod(floor(cell.y),2.); vec2 id = floor(cell), q = fract(cell)-.5;
        float a0 = atan(q.y,q.x)+hash(id)*6.3, ro = length(q), bloom = smoothstep(.02,-.02, ro-(.14+.15*pow(abs(cos(a0*2.5)),.6)));
        vec3 c = mix(vec3(.60,.435,.415), vec3(.70,.53,.50), bloom*.75)*(.70+.40*f.r);
        float turnin = max(abs(at.y)-size.y*.5+.052, uv.x*size.x-size.x+.052);
        vec3 hide = texture2D(skin, at*1.32).rgb;
        c = mix(c, tint*(.55+.8*hide.b)*mix(.5,1.,smoothstep(.02,.55,hide.r)), smoothstep(-.002,.002,turnin));
        c *= 1.-.35*smoothstep(-.03,-.002,turnin)*step(turnin,0.);
        float lit = max(0.,dot(N0,SUN));
        c *= vec3(.30,.33,.34)+vec3(1.,.89,.73)*lit*.80*glow*dapple(P);
        c *= mix(.42,1.,smoothstep(0.,.14,uv.x));
        gl_FragColor=vec4(c,1.); return;
      }
      vec2 at = vec2(front ? uv.x : 1.-uv.x, uv.y);
      vec3 Tn = front ? T : -T;
      vec2 g = at*size*1.32;
      // displacement: walk along the line of sight until it meets the hills of the leather
      vec2 walk = vec2(dot(V,Tn),dot(V,B))/max(.25,dot(V,N0))*.017; float h=1., t; vec2 q=g;
      for(int i=0;i<7;i++){ t=texture2D(skin,q).r; if(t>=h) break; h-=.143; q=g-walk*(1.-h); }
      vec3 s = texture2D(skin,q).rgb;
      // bump: which way every little hill leans
      vec2 e = vec2(1.4/512.,0.);
      vec2 hill = vec2(texture2D(skin,q+e.xy).r-texture2D(skin,q-e.xy).r, texture2D(skin,q+e.yx).r-texture2D(skin,q-e.yx).r)*.85;
      vec2 o = vec2(.0016,0.);
      hill += vec2(press(at+o.xy)-press(at-o.xy), press(at+o.yx)-press(at-o.yx))*.62;
      float foil = 0.;
      if (hasF>.5 && front) {
        vec2 w = vec2(1.6/800.,1.6/1000.); vec2 m=vec2(at.x,1.-at.y);
        foil = texture2D(texF,m).a;
        hill += vec2(texture2D(texF,m+vec2(w.x,0.)).a-texture2D(texF,m-vec2(w.x,0.)).a, texture2D(texF,m-vec2(0.,w.y)).a-texture2D(texF,m+vec2(0.,w.y)).a)*-.55;
      }
      // soft round edges, and the groove where the cover folds
      vec2 rim = vec2(smoothstep(.965,1.,at.x)-smoothstep(.02,0.,at.x), smoothstep(.972,1.,at.y)-smoothstep(.028,0.,at.y));
      float groove = exp(-pow((at.x-.062)*62.,2.)), lean = -(at.x-.062)*62.*groove*.9;
      vec3 N = normalize(N0 - (Tn*hill.x + B*hill.y)*mix(1.,.55,foil) + Tn*(rim.x*.8+lean) + B*rim.y*.8);
      float d = dapple(P), lit = max(0.,dot(N,SUN));
      float deep = smoothstep(.02,.55,s.r);                                  // cracks stay dark
      vec3 c = tint*(.50+.85*s.b)*mix(.42,1.,deep);
      float rough = mix(.34,.62,s.g);
      vec3 sweep = normalize(vec3(mix(-1.5,1.6,sheen),.75,.95));             // a light that glides over the cover before it opens
      float sp = min(.75,shine(N,V,SUN,rough)*lit)*.27*d*glow + min(1.2,shine(N,V,sweep,rough*.8)*max(0.,dot(N,sweep)))*.30*glow;
      float side = pow(1.-max(0.,dot(N,V)),3.)*.20;
      vec3 l = vec3(.34,.40,.42)+vec3(1.,.88,.70)*lit*1.05*glow*d;
      vec3 r = c*l + vec3(1.,.90,.76)*sp*mix(.35,1.,deep) + vec3(.55,.66,.70)*side*(.4+.6*glow);
      if (foil>.01) {
        vec3 R = reflect(-V,N); float band = .5+.5*sin(R.x*5.+R.y*7.+time*.5);
        vec3 metal = mix(vec3(.66,.44,.35),vec3(1.,.85,.72),smoothstep(.15,.95,band*.55+lit*.6))*(.58+.70*glow*d) + vec3(1.,.90,.78)*min(1.6,shine(N,V,sweep,.36))*.62*glow;
        r = mix(r, metal*(.88+.12*s.b), foil);
      }
      r *= 1.-.55*groove;
      gl_FragColor = vec4(r,1.);
    }`;
  const EDGE_VS = VIEW + `
    attribute vec2 a; uniform vec3 o, ex, ez; uniform float bulge; varying vec2 uv; varying vec3 P;
    void main(){ uv=vec2(a.x,a.y+.5); vec3 p=o+ex*uv.x+ez*uv.y; if(bulge!=0.) p.z += bulge*4.4*uv.x*exp(-4.6*uv.x)*uv.y; P=turn(p); gl_Position=project(P); P.xy+=off; }`;
  const EDGE_FS = LIGHT + `
    uniform float kind; varying vec2 uv; varying vec3 P;
    void main(){
      float l = hash(vec2(floor(uv.y*46.),3.))*.5+.5; l *= .82+.18*sin(uv.y*290.+uv.x*3.);      // hundreds of sheets
      vec3 c = mix(vec3(.80,.72,.62), vec3(.98,.80,.62), smoothstep(.35,.9,noise(vec2(uv.x*5.+time*.6,1.)))*glow)*l;   // a thin golden edge catches the light
      if (kind>.5) c = vec3(.045,.055,.050);
      gl_FragColor = vec4(c*(.34+.62*glow*dapple(P)),1.);
    }`;
  // Loose prints that fly out while the pages race
  const PRINT_VS = VIEW + `
    attribute vec2 a; uniform vec3 at, rot; uniform vec2 size; uniform float bend; varying vec2 uv; varying vec3 n, P;
    mat3 rx(float t){ float c=cos(t),s=sin(t); return mat3(1.,0.,0., 0.,c,s, 0.,-s,c); }
    mat3 ry(float t){ float c=cos(t),s=sin(t); return mat3(c,0.,-s, 0.,1.,0., s,0.,c); }
    mat3 rz(float t){ float c=cos(t),s=sin(t); return mat3(c,s,0., -s,c,0., 0.,0.,1.); }
    void main(){ uv=vec2(a.x,a.y+.5); vec2 q=vec2(a.x-.5,a.y)*size; mat3 r=rz(rot.z)*ry(rot.y)*rx(rot.x);
      vec3 p=vec3(q, bend*q.x*q.x); n=r*normalize(vec3(-2.*bend*q.x,0.,1.)); p=r*p+at; P=p; P.xy+=off; gl_Position=project(p); }`;
  const PRINT_FS = LIGHT + `
    uniform sampler2D tex, fiber; uniform vec2 size; uniform float has, ratio; varying vec2 uv; varying vec3 n, P;
    void main(){
      vec3 V=normalize(vec3(0.,0.,3.6)-P), N=normalize(n); bool front=dot(N,V)>0.; if(!front) N=-N;
      vec3 f=texture2D(fiber,uv*.7).rgb, c=vec3(.95,.91,.86)*(.86+.2*f.r)*(front?1.:.62);
      vec2 b=vec2(.035)/size, m=(uv-b)/(1.-2.*b);
      if (front && has>.5 && m.x>0. && m.x<1. && m.y>0. && m.y<1.) {
        float want=(size.x-.07)/(size.y-.07); vec2 t=(m-.5)*(ratio>want?vec2(want/ratio,1.):vec2(1.,ratio/want))+.5;
        c=texture2D(tex,vec2(t.x,1.-t.y)).rgb;
      }
      float lit=max(0.,dot(N,SUN)), back=max(0.,-dot(N,SUN));
      c = c*(vec3(.34,.37,.38)+vec3(1.,.90,.74)*lit*.85*glow+vec3(1.,.72,.45)*back*.3*glow)+vec3(1.,.9,.75)*shine(N,V,SUN,.36)*lit*.12*glow;
      gl_FragColor=vec4(c,1.);
    }`;
  const COPY_FS = 'uniform sampler2D tex; uniform vec2 res; uniform float dark; void main(){ gl_FragColor = vec4(texture2D(tex, gl_FragCoord.xy/res).rgb*dark, dark); }';

  // --- the timing, in seconds. Slow pages first, then faster and faster
  const LENGTH = 5;
  const LEAVES = 38, SLOW = 3;
  const COVER = [.34, .86];
  const TURNS = [[1.36, .86], [1.88, .68], [2.28, .52]];                 // the three pages you can look at: [start, how long]
  for (let i = SLOW, at = 2.50, gap = .092; i < LEAVES; i++) { TURNS.push([at, Math.max(.20, .40 - i * .014) * mix(.88, 1.16, fixed(i, 90))]); at += gap; gap = Math.max(.0250, gap * .915); }
  const LAST = Math.max(...TURNS.map(([s, d]) => s + d));
  const SHUT = [LAST - .24, .40];                                       // the back cover closes the book
  const FALL = SHUT[0] + SHUT[1] - .07;                                 // the book is brought down
  // paper is lifted gently, whips over, and lands softly
  const turnAt = ([s, d], t) => { const k = clamp((t - s) / d, 0, 1); return Math.PI * smooth(0, 1, Math.pow(k, 1.12)); };

  // ---------- the album pages: photos arranged like someone glued them in ----------
  // Every layout is a list of [left, top, width, height, turn], in parts of the page. "p" = an instant photo with a white border
  const ALBUM = [
    [[.07, .055, .86, .56], [.07, .64, .27, .30], [.365, .64, .27, .30], [.66, .64, .27, .30]],
    [[.07, .055, .52, .89], [.62, .055, .31, .43], [.62, .515, .31, .43]],
    [[.07, .055, .86, .43], [.07, .515, .415, .43], [.515, .515, .415, .43]],
    [[.09, .08, .50, .38, -4, 'p'], [.42, .33, .50, .38, 5, 'p'], [.10, .56, .50, .38, -2.5, 'p']],
    [[.07, .055, .415, .28], [.515, .055, .415, .28], [.07, .36, .415, .28], [.515, .36, .415, .28], [.07, .665, .415, .28], [.515, .665, .415, .28]],
    [[.07, .055, .30, .285], [.07, .365, .30, .285], [.07, .675, .30, .27], [.40, .055, .53, .595], [.40, .675, .53, .27]],
    [[.07, .055, .86, .28], [.07, .36, .86, .28], [.07, .665, .86, .28]],
    [[.07, .055, .415, .43], [.515, .055, .415, .43], [.07, .515, .415, .43], [.515, .515, .415, .43]],
    [[.10, .07, .44, .34, 3, 'p'], [.48, .12, .42, .32, -5, 'p'], [.08, .40, .42, .32, -3, 'p'], [.47, .46, .45, .34, 4, 'p'], [.24, .66, .42, .31, -1.5, 'p']],
  ];
  let printed = 0;                                                      // so every page starts with other photos
  function albumPage(photos, layout, w, h, number) {
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const x = c.getContext('2d');
    const pool = photos.filter(Boolean);
    const used = new Set();
    layout.forEach(([l, t, cw, ch, deg, kind]) => {
      const W = cw * w, H = ch * h;
      // take the photo whose shape fits this place best, among the next few
      let best = null, bad = 9;
      for (let i = 0; i < pool.length && i < 9; i++) {
        const o = pool[(printed + i) % pool.length];
        const off = Math.abs(Math.log((o.w / o.h) / (W / H))) + (used.has(o) ? 3 : 0) + i * .02;
        if (off < bad) { bad = off; best = o; }
      }
      printed++;
      x.save();
      x.translate(l * w + W / 2, t * h + H / 2); x.rotate((deg || 0) * Math.PI / 180); x.translate(-W / 2, -H / 2);
      x.shadowColor = 'rgba(40,24,14,.42)'; x.shadowBlur = w * .018; x.shadowOffsetY = w * .007;
      const b = kind ? W * .055 : 0, low = kind ? H * .13 : 0;
      if (kind) { x.fillStyle = '#f7f2ea'; x.fillRect(0, 0, W, H); x.shadowColor = 'transparent'; }
      const iw = W - b * 2, ih = H - b - Math.max(b, low);
      if (best) {
        used.add(best);
        const s = Math.max(iw / best.w, ih / best.h), sw = iw / s, sh = ih / s;
        x.drawImage(best.img, (best.w - sw) / 2, (best.h - sh) * .42, sw, sh, b, b, iw, ih);
      } else {                                                          // still loading: a soft picture made of the gallery's colors
        const g = x.createLinearGradient(b, b, iw, ih);
        [1, 3, 4, 2].forEach((p, i) => g.addColorStop(i / 3, 'rgb(' + palette[p].map((v) => Math.round(v * 255)).join() + ')'));
        x.fillStyle = g; x.fillRect(b, b, iw, ih);
      }
      x.restore();
    });
    if (number) {
      x.font = '400 ' + Math.round(w * .026) + 'px Anuphan, sans-serif'; x.fillStyle = 'rgba(60,44,34,.62)'; x.textAlign = 'center';
      x.fillText(number, w / 2, h * .982);
    }
    return c;
  }

  class Book {
    constructor(gl) {
      this.gl = gl;
      this.leaf = program(gl, LEAF_VS, LEAF_FS); this.board = program(gl, LEAF_VS, COVER_FS);
      this.edge = program(gl, EDGE_VS, EDGE_FS); this.print = program(gl, PRINT_VS, PRINT_FS);
      this.copy = program(gl, FULL_VS, COPY_FS);
      this.mesh = sheet(gl, 20, 6); this.flat = sheet(gl, 22, 1); this.little = sheet(gl, 6, 1); this.quad = sheet(gl, 1, 1);
      this.none = texture(gl);
      this.skin = texture(gl, null, true); this.fiber = texture(gl, null, true);
      this.photos = []; this.loose = []; this.faces = {};
      this.moments = small ? 7 : 9;                                     // how many moments are averaged for the motion blur
      this.scale = Math.min(window.devicePixelRatio || 1, small ? 1.4 : 1.5);
      this.made = 0;
    }
    material(name, img) { if (img) { this.gl.deleteTexture(this[name]); this[name] = texture(this.gl, img, true); } }
    addPhoto(i, img) {
      const o = { img, w: img.naturalWidth, h: img.naturalHeight };
      this.photos[i] = o;
      if (i > 0 && this.loose.length < 11) this.loose.push({ tex: texture(this.gl, img), ratio: o.w / o.h });
    }
    // The title, pressed into the leather in foil
    title(text, by) {
      const c = document.createElement('canvas'); c.width = 800; c.height = 1000;
      const x = c.getContext('2d');
      x.fillStyle = '#fff'; x.textBaseline = 'alphabetic';
      const font = (w, s) => w + ' ' + s + 'px Anuphan, "Noto Sans Thai", sans-serif';
      let size = 92, lines = [];
      const wrapText = () => {
        x.font = font(500, size); lines = [''];
        // Thai has no spaces between words, so ask the browser where words end when it can tell us
        const words = window.Intl && Intl.Segmenter ? [...new Intl.Segmenter('th', { granularity: 'word' }).segment(text)].map((s) => s.segment) : text.split(/(\s)/);
        words.forEach((w) => {
          const line = lines[lines.length - 1];
          if (line && x.measureText(line + w).width > 540) lines.push(w.trimStart()); else lines[lines.length - 1] = line + w;
        });
        return lines.length > 4 || lines.some((l) => x.measureText(l).width > 560);
      };
      while (text && wrapText() && size > 34) size -= 6;
      if (lines.length > 6) { lines.length = 6; lines[5] = lines[5].trimEnd() + '…'; }
      if (text) lines.forEach((l, i) => x.fillText(l, 150, 178 + size * .8 + i * size * 1.26, 560));
      if (by) { x.font = font(500, 32); x.fillText(by, 150, 868, 430); }
      // a small blossom, stamped in the corner
      x.translate(652, 856);
      for (let i = 0; i < 5; i++) {
        x.beginPath(); x.moveTo(0, -5); x.bezierCurveTo(-26, -20, -23, -50, -5, -54); x.lineTo(0, -47); x.lineTo(5, -54); x.bezierCurveTo(23, -50, 26, -20, 0, -5);
        x.fill(); x.rotate(Math.PI * 2 / 5);
      }
      x.globalCompositeOperation = 'destination-out'; x.beginPath(); x.arc(0, 0, 8, 0, 7); x.fill();
      this.cover = texture(this.gl, c);
    }
    // Print one page. The first ones are large because you can look at them, the racing ones can be small
    makePage(i) {
      const big = i < SLOW * 2 + 2, W = big ? (small ? 560 : 720) : 320;
      const layout = big ? ALBUM[i % 6] : ALBUM[(i * 4 + 1) % ALBUM.length];
      const c = albumPage(this.photos, layout, W, Math.round(W * 1.25), big && i ? String(i + 1) : '');
      if (this.faces[i]) this.gl.deleteTexture(this.faces[i]);
      this.faces[i] = texture(this.gl, c);
    }
    // front and back of sheet number i. After the first sheets, a set of 12 pages repeats: nobody can count them at that speed
    face(i) { const first = SLOW * 2 + 2; return this.faces[i < first ? i : first + ((i - first) % 12)]; }
    prepare() { for (let i = 0; i < SLOW * 2 + 2; i++) this.makePage(i); }
    printNext() { if (this.made < 12) this.makePage(SLOW * 2 + 2 + this.made++); }

    resize(w, h) {
      const gl = this.gl;
      if (this.w === w && this.h === h) return;
      this.w = w; this.h = h;
      freeTarget(gl, this.one); freeTarget(gl, this.sky);
      this.one = target(gl, w, h, true); this.sky = target(gl, w, h);
    }

    // One finished picture: the average of several moments, like the open shutter of a film camera
    draw(t, clock, glow) {
      const gl = this.gl, fast = smooth(2.0, 3.0, t);
      const n = Math.round(this.moments * mix(1, 1.8, fast)), open = mix(.010, .017, fast);
      gl.disable(gl.CULL_FACE);
      for (let i = 0; i < n; i++) {
        gl.bindFramebuffer(gl.FRAMEBUFFER, this.one.f);
        gl.viewport(0, 0, this.w, this.h);
        const k = (i + Math.random() * .8) / n;
        this.moment(t - open * (1 - k), clock, glow, [((i * .618) % 1 - .5) * 2 / this.w, ((i * .382 + .25) % 1 - .5) * 2 / this.h]);
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        gl.viewport(0, 0, this.w, this.h);
        gl.disable(gl.DEPTH_TEST); gl.enable(gl.BLEND);
        gl.blendColor(0, 0, 0, 1 / (i + 1)); gl.blendFunc(gl.CONSTANT_ALPHA, gl.ONE_MINUS_CONSTANT_ALPHA);
        this.paste(this.one.t, 1);
      }
    }
    paste(tex, dark) {
      const gl = this.gl;
      gl.useProgram(this.copy.p); gl.uniform2f(this.copy.u.res, this.w, this.h); gl.uniform1f(this.copy.u.dark, dark);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, tex); gl.uniform1i(this.copy.u.tex, 0);
      draw(gl, this.quad);
    }

    // Where the camera is. A phone starts close to the right page, then steps back to show the whole book racing
    camera(t, clock) {
      const { w, h } = this, phone = w < h * .9;
      const opening = smooth(COVER[0], COVER[0] + COVER[1] * .95, t), closing = smooth(SHUT[0] - .22, SHUT[0] + SHUT[1], t), race = smooth(2.15, 3.15, t);
      const near = phone ? Math.min(w * mix(.68, .465, race), h * .42) : Math.min(w * .275, h * .55) * mix(1, 1.05, race);
      const S = near * mix(1.05, 1, opening) * mix(1, phone ? 1.30 : .95, closing);
      const x = mix(mix(-.5, phone ? mix(-.43, 0, race) : 0, opening), .5, closing);
      const down = Math.max(0, t - FALL) / .46;
      const shake = race * (1 - closing) * .006;
      const y = -.02 + .016 * Math.sin(clock * 1.1) + shake * Math.sin(t * 61) + .055 * smooth(FALL - .22, FALL + .09, t) - 2.6 * Math.pow(down, 2.1);
      const view = [
        mix(.20 + .03 * Math.sin(clock * .8), .56, opening) - .10 * race + .02 * closing + down * .55,
        mix(-.05, .015, opening) + shake * Math.sin(t * 47) + down * .20,
        mix(-.30 + .10 * Math.sin(clock * .6), .05, opening) * (1 - race * .5) + .05 * Math.sin(t * 1.4) * opening - down * .35,
      ];
      return { S, x, y, view };
    }

    moment(t, clock, glow, jit) {
      const { gl, w, h } = this;
      gl.disable(gl.BLEND); gl.disable(gl.DEPTH_TEST);
      gl.clear(gl.DEPTH_BUFFER_BIT);
      this.paste(this.sky.t, 1);
      if (t > FALL + .62) return;
      gl.enable(gl.DEPTH_TEST);

      const { S, x, y, view } = this.camera(t, clock);
      const use = (p) => {
        const { u } = p; gl.useProgram(p.p);
        gl.uniform2f(u.res, w, h); gl.uniform2f(u.off, x, y); gl.uniform2f(u.jit, jit[0], jit[1]); gl.uniform1f(u.S, S);
        gl.uniform3f(u.view, view[0], view[1], view[2]); gl.uniform1f(u.glow, glow); gl.uniform1f(u.time, clock);
        return u;
      };
      const bind = (slot, tex, loc) => { gl.activeTexture(gl.TEXTURE0 + slot); gl.bindTexture(gl.TEXTURE_2D, tex || this.none); gl.uniform1i(loc, slot); };

      const PH = 1.25, THICK = .135, BOARD = .017;
      const angles = TURNS.map((turn) => turnAt(turn, t));
      const done = angles.reduce((s, a) => s + a / Math.PI, 0) / LEAVES;
      const cover = turnAt(COVER, t), back = turnAt(SHUT, t), openNow = Math.sin(clamp(cover, 0, Math.PI / 2)) * (1 - smooth(0, Math.PI * .8, back));
      const right = THICK * (1 - done) + BOARD, left = THICK * done + BOARD;
      const bulgeR = .085 * openNow * (.35 + .65 * (1 - done)), bulgeL = .085 * openNow * (.35 + .65 * done);

      // --- the edges of the two halves: hundreds of sheets
      let u = use(this.edge);
      const edge = (o, ex, ez, bulge) => { gl.uniform3f(u.o, ...o); gl.uniform3f(u.ex, ...ex); gl.uniform3f(u.ez, ...ez); gl.uniform1f(u.bulge, bulge || 0); draw(gl, this.flat); };
      gl.uniform1f(u.kind, 0);
      if (done < .99) { edge([0, -PH / 2, BOARD], [1, 0, 0], [0, 0, right - BOARD], bulgeR); edge([1, -PH / 2, BOARD], [0, PH, 0], [0, 0, right - BOARD]); }
      if (done > .01) { edge([0, -PH / 2, BOARD], [-1, 0, 0], [0, 0, left - BOARD], bulgeL); edge([-1, -PH / 2, BOARD], [0, PH, 0], [0, 0, left - BOARD]); }

      // --- the covers: a few thin layers on top of each other make a thick board
      u = use(this.board);
      gl.uniform2f(u.size, 1.04, PH + .06); gl.uniform3f(u.tint, .150, .208, .176); gl.uniform1f(u.sheen, smooth(-.9, 1.15, t - .1));
      ['curl', 'lead', 'flap', 'bulge0', 'bulge1'].forEach((k) => gl.uniform1f(u[k], 0));
      bind(1, this.skin, u.skin); bind(2, this.fiber, u.fiber);
      const cloth = (th, z0, z1, outer, tex) => {
        gl.uniform1f(u.outer, outer); gl.uniform1f(u.hasF, tex ? 1 : 0); bind(0, tex, u.texF);
        // the side we look at goes first, then the chip skips what is hidden behind it
        for (const i of (th < Math.PI / 2 ? [2, 1, 0] : [0, 1, 2])) { gl.uniform1f(u.th, th); gl.uniform1f(u.z0, z0 + BOARD * i / 2); gl.uniform1f(u.z1, z1 + BOARD * (2 - i) / 2); draw(gl, this.mesh); }
      };
      cloth(back, 0, THICK + BOARD * 1.6, -1);
      cloth(cover, THICK + BOARD * 1.6, 0, 1, this.cover);

      // --- the pages
      u = use(this.leaf);
      gl.uniform3fv(u.pal, palette.flat()); gl.uniform2f(u.size, 1, PH);
      gl.uniform1f(u.bulge0, bulgeR); gl.uniform1f(u.bulge1, bulgeL);
      gl.uniform1f(u.leak, .20 * smooth(2.5, 3.2, t) * (1 - smooth(SHUT[0], SHUT[0] + .2, t)));
      bind(2, this.fiber, u.fiber);
      const leaf = (i, th, z0, z1, o = {}) => {
        const f = this.face(i * 2), b = this.face(i * 2 + 1);
        bind(0, f, u.texF); bind(1, b, u.texB); gl.uniform1f(u.hasF, f ? 1 : 0); gl.uniform1f(u.hasB, b ? 1 : 0);
        gl.uniform1f(u.th, th); gl.uniform1f(u.curl, o.curl || 0); gl.uniform1f(u.lead, o.lead || 0); gl.uniform1f(u.flap, o.flap || 0);
        gl.uniform1f(u.z0, z0); gl.uniform1f(u.z1, z1); gl.uniform1f(u.seed, i); gl.uniform1f(u.shade, o.shade || 0); gl.uniform1f(u.gone, o.gone || 0);
        draw(gl, this.mesh);
      };
      const flying = angles.map((a, i) => i).filter((i) => angles[i] > .002 && angles[i] < Math.PI - .002);
      const low = flying.length ? angles[flying[flying.length - 1]] : cover, high = flying.length ? angles[flying[0]] : cover;
      const next = angles.findIndex((a) => a <= .002);
      if (next >= 0) leaf(next, 0, right, right, { shade: .55 * Math.max(0, Math.sin(low)), gone: Math.max(0, Math.cos(low)) });
      const before = flying.length ? flying[0] - 1 : next < 0 ? LEAVES - 1 : next - 1;
      if (before >= 0) leaf(before, Math.PI, left, left, { shade: .55 * Math.max(0, Math.sin(high)), gone: Math.max(0, -Math.cos(high)) });
      flying.forEach((i, k) => leaf(i, angles[i], right + .002, left + .002 + k * .0007, {
        curl: i < SLOW ? 1.45 : mix(1.15, 1.75, fixed(i, 91)), lead: (i < SLOW ? .62 : mix(-.35, .75, fixed(i, 92))), flap: i < SLOW ? .035 : mix(.05, .15, fixed(i, 93)),
        shade: flying.length > 1 ? .20 : 0, gone: .55,
      }));

      // --- loose prints
      if (t > 2.9 && t < LENGTH - .1 && this.loose.length) {
        u = use(this.print); bind(1, this.fiber, u.fiber);
        this.loose.forEach((p, i) => {
          const a = t - (2.95 + i * .105); if (a <= 0) return;
          const side = i % 2 ? 1 : -1, k = 1 - Math.exp(-a * 1.7), big = mix(.26, .40, fixed(i, 95));
          gl.uniform3f(u.at, side * mix(.05, .35, fixed(i, 96)) + side * k * mix(.7, 2.0, fixed(i, 97)), -.25 + k * mix(1.0, 2.3, fixed(i, 98)) - a * a * .16, .25 + k * mix(.2, 1.05, fixed(i, 99)));
          gl.uniform3f(u.rot, -.5 + a * mix(-2.6, 2.6, fixed(i, 100)), a * mix(-3.4, 3.4, fixed(i, 101)), side * a * mix(.4, 2, fixed(i, 102)));
          gl.uniform2f(u.size, p.ratio > 1 ? big : big * .76, p.ratio > 1 ? big * .76 : big); gl.uniform1f(u.bend, mix(.3, 1.4, fixed(i, 103)));
          gl.uniform1f(u.ratio, p.ratio); gl.uniform1f(u.has, 1); bind(0, p.tex, u.tex);
          draw(gl, this.little);
        });
      }
    }
    // Where the fold of the book is on the screen right now (CSS pixels), so petals can fly out of it
    fold(t, clock, cssW, cssH) {
      const { S, x, y } = this.camera(t, clock), k = cssW / this.w;
      return [cssW / 2 + x * S * k, cssH / 2 - (y + .1) * S * k, S * k];
    }
    free() {
      const gl = this.gl;
      [this.cover, this.none, this.skin, this.fiber, ...Object.values(this.faces), ...this.loose.map((p) => p.tex)].forEach((t) => t && gl.deleteTexture(t));
      freeTarget(gl, this.one); freeTarget(gl, this.sky);
      this.photos = [];
    }
  }

  // ---------- five colors from the photos (a small "k-means": group similar colors, eight times) ----------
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
      if (/^https?:/.test(url)) img.crossOrigin = 'anonymous';          // needed before the graphics chip may use it
      img.onload = () => ok(img); img.onerror = () => ok(null);
      img.src = url;
    });
  }

  // ============================================================
  //  PUTTING IT TOGETHER
  // ============================================================
  let running = false;
  let backC, frontC, backGl, frontGl, scene, frontScene, painter, frontPainter, far, near, book = null;
  let head = null;
  let bookTime = -1, glowFrom = 0, finish = null, burst = 0;
  let last = 0, clock = 20, lastScroll = 0, stillDone = false, drawnW = 0;
  let slow = 0, frames = 0, quality = 1, stuck = 0, lag = 0;
  let ground = [], groundKey = '';
  let watcher = null;

  function size(canvas, scale) {
    const w = Math.max(1, Math.round(canvas.clientWidth * scale)), h = Math.max(1, Math.round(canvas.clientHeight * scale));
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    return [w, h];
  }
  const sinkNow = () => clamp(scrollY / Math.max(1, document.documentElement.scrollHeight - innerHeight), 0, 1);

  // The petals lying on the ground at the end of the page: one for every favorite, plus a few
  function groundPetals(rect, w) {
    const n = Math.min(150, Math.round(w / 9) + 24 + (parseInt($('favCount').textContent, 10) || 0));
    const key = n + '|' + Math.round(w);
    if (key !== groundKey) {
      groundKey = key; ground = [];
      for (let i = 0; i < n; i++) {
        const deep = Math.pow(fixed(i, 201), .8);
        ground.push({ fx: fixed(i, 202) * 1.06 - .03, dy: deep, size: mix(8, 25, deep) * mix(.8, 1.2, fixed(i, 203)), r: [mix(1.02, 1.22, fixed(i, 204)), (fixed(i, 205) - .5) * .5, fixed(i, 206) * 6.3], cup: mix(.04, .26, fixed(i, 207)), tone: fixed(i, 208) });
      }
      ground.sort((a, b) => a.dy - b.dy);
    }
    ground.forEach((g) => { g.x = g.fx * w; g.y = rect.bottom - 196 + g.dy * 104; });
    return ground;
  }

  function drawFront(dt, w, h, scrolled, all) {
    const [fw, fh] = size(frontC, Math.min(window.devicePixelRatio || 1, small ? 2 : 1.5));
    frontGl.bindFramebuffer(frontGl.FRAMEBUFFER, null); frontGl.viewport(0, 0, fw, fh);
    frontGl.clearColor(0, 0, 0, 0); frontGl.clear(frontGl.COLOR_BUFFER_BIT);
    if (calm) return;
    near.step(dt, w, h, scrolled);
    frontPainter.begin(w, h, 1);
    if (all) frontPainter.list(far.list, w, h);                         // in the viewer the back canvas is covered, so the far petals are drawn here
    frontPainter.list(near.list, w, h);
  }

  // The intro: the scene at night, the book, and petals flying out of it
  function drawIntro(dt, now, cw, ch) {
    const [w, h] = size(frontC, book.scale);
    book.resize(w, h);
    const t = Math.max(0, bookTime), glow = mix(.5, 1, smooth(0, .9, (now - glowFrom) / 1000));
    const day = smooth(FALL - .1, LENGTH - .1, t), night = 1 - day * .8;
    frontScene.draw(book.sky.f, w, h, cw, ch, clock, night, scrollY, 0);
    frontPainter.begin(cw, ch, mix(.62, 1, day)); frontPainter.list(far.list, cw, ch);
    book.draw(t, clock, glow);
    // petals that were pressed between the pages
    if (t > 2.45 && t < SHUT[0] + .1) {
      burst += dt * (small ? 26 : 40);
      const [fx, fy, S] = book.fold(t, clock, cw, ch);
      while (burst > 1) { burst--; near.drop(fx + rnd(-.25, .25) * S, fy + rnd(-.45, .5) * S, rnd(-1, 1) * 330, rnd(-520, -150), rnd(.30, .92)); }
    }
    near.step(dt, cw, ch, 0);
    frontPainter.begin(cw, ch, mix(.86, 1, day)); frontPainter.list(near.list, cw, ch);
    // the dark fades: make the whole canvas see-through, but keep the petals moving on
    const see = smooth(FALL + .30, LENGTH, t);
    if (see > 0) {
      const gl = frontGl;
      gl.enable(gl.BLEND); gl.blendColor(0, 0, 0, 1 - see); gl.blendFunc(gl.ZERO, gl.CONSTANT_ALPHA);
      book.paste(book.one.t, 1);
    }
  }

  function frame(now) {
    if (running !== true) return;
    requestAnimationFrame(frame);
    try { tick(now); } catch (e) { giveUp(e); }                         // a drawing problem must never block the photos
  }
  function tick(now) {
    let raw = Math.max(0, now - last) / 1000;
    if (raw > 3) raw = 0;                                               // the page was asleep in another tab
    if (now - last < 11) return;                                        // some screens ask for 120 pictures a second. 60 look the same and keep the phone cool
    last = now;
    const dt = Math.min(raw, .05);
    clock += dt;
    const cw = backC.clientWidth, ch = backC.clientHeight;

    if (book) {
      if (bookTime >= 0) {
        bookTime += raw;                                                // real time, so it is 5 seconds on every phone
        if (bookTime < 2.4) book.printNext();                           // print the racing pages while the slow ones turn
      }
      // struggling? First less motion blur, then fewer pixels. Far too slow even then: go straight to the photos
      // (one slow frame can be just a photo arriving, so wait for the second)
      lag = raw > .2 ? lag + 1 : 0;
      if (lag > 1) { book.moments = 3; book.scale = Math.max(.5, book.scale * .6); }
      else if (raw > .2) { /* wait and see */ } else if (raw > .040 && bookTime >= 0) { if (book.moments > 4) book.moments--; else if (book.scale > 1.1) book.scale = Math.max(1.1, book.scale - .1); }
      stuck = raw > .4 && book.scale <= .5 ? stuck + 1 : 0;
      if (stuck > 3) { endIntro(); return; }
      blow(clock, dt, 0);
      far.step(dt, cw, ch, 0);
      drawIntro(dt, now, cw, ch);
      if (bookTime > FALL + .30) enter();
      if (bookTime >= LENGTH) endIntro();
      if (bookTime < FALL - .2) return;                                 // the page behind is still completely covered
    }

    // --- nothing to see behind a window or the photo viewer: rest.
    if (document.hidden || !$('dlModal').hidden || !$('sendModal').hidden || !$('guide').hidden) { lastScroll = scrollY; return; }
    // --- the photo viewer is open: petals keep falling, but behind the photo (theme-ethereal.css puts this canvas between the dark and the photo)
    if (!$('lightbox').hidden) {
      lastScroll = scrollY;
      if (!calm) { blow(clock, dt, 0); far.step(dt, cw, ch, 0); }
      drawFront(dt, cw, ch, 0, true);
      return;
    }
    if (calm && stillDone && lastScroll === scrollY && drawnW === cw) return;   // "reduce motion": one still picture

    // --- is this phone keeping up? If not, draw less
    if (!book && !calm) {
      frames++; if (raw > .040) slow++;                                 // 33 ms is normal: phones that save power draw 30 pictures a second
      if (frames >= 80) {
        if (slow > 40 && quality > 0) { quality -= .5; far.count = Math.ceil(far.count / 2); far.list.length = Math.min(far.list.length, far.count); if (!quality) { near.count = 0; near.list = near.list.filter((p) => p.once); } }
        frames = slow = 0;
      }
    }

    const scrolled = clamp(scrollY - lastScroll, -200, 200);
    lastScroll = scrollY; drawnW = cw;
    if (!book) blow(clock, dt, scrolled);
    if (!book && !calm) far.step(dt, cw, ch, scrolled);
    if (calm) far.fill(cw, ch);

    const [w, h] = size(backC, Math.min(window.devicePixelRatio || 1, [1.1, 1.4, small ? 2 : 1.5][quality * 2]));      // fewer petals first, always sharp
    scene.draw(null, w, h, cw, ch, clock, 0, scrollY, sinkNow());
    painter.begin(cw, ch, 1); painter.list(far.list, cw, ch);
    const foot = $('contact').getBoundingClientRect();
    if (!$('contact').hidden && foot.top < ch) painter.ground(groundPetals(foot, cw));
    if (!book) drawFront(dt, cw, ch, scrolled);
    stillDone = true;
  }

  // The photos are dealt out from where the book went down, and slide into their places
  function enter() {
    const b = document.body;
    if (!b.classList.contains('th-dark')) return;
    b.classList.remove('th-dark');
    let n = 0;
    document.querySelectorAll('.spread .tile').forEach((tile) => {
      const r = tile.getBoundingClientRect();
      if (r.top > innerHeight * 1.15 || n > 23) return;
      const s = tile.style;
      s.setProperty('--dx', Math.round(innerWidth / 2 - r.left - r.width / 2) + 'px');
      s.setProperty('--dy', Math.round(innerHeight * 1.25 - r.top - r.height / 2) + 'px');
      s.setProperty('--dr', Math.round((fixed(n, 301) - .5) * 70) + 'deg');
      s.setProperty('--dd', (n * .055).toFixed(3) + 's');
      tile.classList.add('dealt'); n++;
    });
    b.classList.add('th-enter');
    if ($('btnIntroSkip')) $('btnIntroSkip').remove();
    setTimeout(() => { b.classList.remove('th-enter'); document.querySelectorAll('.tile.dealt').forEach((t) => t.classList.remove('dealt')); }, 3600);
  }
  function endIntro() {
    if (book) { book.free(); book = null; }
    frontC.classList.remove('intro');
    document.body.classList.remove('th-lock');
    enter();
    if (finish) { finish(); finish = null; }
  }
  // No graphics chip, or it stopped working: keep the page, drop the drawing. The still evening from the CSS stays
  function giveUp(e) {
    if (e) console.warn('Ethereal: drawing stopped,', e && e.message);
    running = 'still'; book = null;
    if (backC) { backC.remove(); frontC.remove(); }
    endIntro();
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
        [backC, frontC].forEach((c) => c.addEventListener('webglcontextlost', (e) => { e.preventDefault(); if (running === true) giveUp(new Error('graphics lost')); }));
        try {
          backGl = glOn(backC); frontGl = glOn(frontC);
          scene = new Scene(backGl); painter = new PetalPainter(backGl); frontPainter = new PetalPainter(frontGl);
          far = new Petals(small ? 32 : 58, false); near = new Petals(small ? 3 : 5, true);
          far.fill(innerWidth, innerHeight);
          if (waiting && !calm) { frontScene = new Scene(frontGl); book = new Book(frontGl); }
          last = glowFrom = performance.now(); lastScroll = scrollY;
          requestAnimationFrame(frame);
        } catch (e) { giveUp(); }
      }
      const dark = !!(waiting && book);
      document.body.classList.toggle('th-dark', dark);
      document.body.classList.toggle('th-lock', dark);
      frontC.classList.toggle('intro', dark);
      if (!waiting && book) { book.free(); book = null; }
    },

    // photos = addresses, the first ones are larger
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

      const mine = book, seen = [];
      const arrived = (img, i) => { if (img && book === mine) { try { mine.addPhoto(i, img); seen.push(img); } catch (_) {} } };
      const loads = photos.map((u, i) => loadPhoto(u).then((img) => arrived(img, i)));
      const materials = ['leather', 'paper'].map((n, i) => loadPhoto('ethereal-' + n + '.jpg').then((img) => { if (book === mine) mine.material(i ? 'fiber' : 'skin', img); }));
      const font = document.fonts ? Promise.all([document.fonts.load('500 40px Anuphan', title + by + 'A'), document.fonts.load('500 40px Anuphan', 'ก')]).catch(() => {}) : null;
      // The title goes on the cover as soon as the letters are there
      const cover = Promise.resolve(font).then(() => { if (book === mine) mine.title(title, by); });
      // Open the book when the first 12 photos are here. A slow connection waits at most 2.5 s; the others may arrive while pages turn
      await Promise.race([Promise.all([...loads.slice(0, 12), ...materials, cover]), new Promise((ok) => setTimeout(ok, 2500))]);
      if (book !== mine) return done;                                   // skipped while loading
      try {
        if (!mine.cover) mine.title(title, by);
        if (seen.length) palette = readColors(seen.slice(0, 5));
        mine.prepare();
      } catch (_) {}
      last = performance.now();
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

  // A tapped heart jumps, the number next to it too, and a few petals are let go
  document.addEventListener('click', (e) => {
    const b = e.target.closest && e.target.closest('.fav, #lbFav');
    if (running !== true || calm || !b || !b.classList.contains('on')) return;
    const jump = (el, big) => el && el.animate && el.animate([{ transform: 'scale(1)' }, { transform: 'scale(' + big + ')', offset: .3 }, { transform: 'scale(1)' }], { duration: 650, easing: 'cubic-bezier(.16, 1, .3, 1)' });
    jump(b.querySelector('svg'), 1.45); jump($('favCount'), 1.6);
    const r = b.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
    [[-60, -150, .56], [70, -190, .42], [15, -240, .34]].forEach(([vx, vy, z]) => near.drop(x, y, vx, vy, z));
  });
  // Moving the mouse or a finger stirs the air
  let px = null, pt = 0;
  window.addEventListener('pointermove', (e) => {
    if (px !== null && e.timeStamp - pt < 90) wind.touch = clamp(wind.touch + (e.clientX - px) * .5, -130, 130);
    px = e.clientX; pt = e.timeStamp;
  }, { passive: true });

  window.GalleryThemes = window.GalleryThemes || {};
  window.GalleryThemes.ethereal = theme;
})();
