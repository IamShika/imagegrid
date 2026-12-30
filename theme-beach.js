// ============================================================
//  Overdriven Theme 2: BEACH VOLLEYBALL
//  Nine in the morning, clear sea, a net, a ball. Drawn live by the graphics chip (WebGL), no video file.
//
//  In simple words:
//    1. THE BEACH    one real 3D place: ground, sea with foam, sky, palm trees, net, ball, wind chime, seagulls
//    2. THE CAMERA   the 7 second intro is one camera that visits three spots of that same beach:
//                      scene 1  high above the shore, the gallery's name is written in the sand
//                      scene 2  under the palm tree, behind the wind chime
//                      scene 3  it glides down to the ball, and the photos slide in
//    3. THE PAGE     the camera keeps following the customer: scrolling down looks at the sand,
//                    and at the end of the page the sea comes back
//  The page's look (colors, letters, buttons) is in theme-beach.css.
//  app.js calls: start() -> intro() -> watch(row) for every row of photos.
//
//  Materials: beach-sand.jpg and beach-bark.jpg are packed maps
//    red + green = which way every little bump leans (normal map), blue = light and dark
//  Sea foam, waves, clouds, islands, leaves and ball leather are calculated, so there is nothing more to download.
//
//  Measures are in metres. x = right, y = up, z = towards the camera (the sea is at minus z).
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
  const plain = (gl, r, g, b, a) => texture(gl, new Uint8Array([r, g, b, a]), 1, 1);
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
  //  Calculated pictures: one with clouds, bubbles and grain, one with small sea waves. Both repeat without a seam.
  // ============================================================
  function noisePicture(n) {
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
    // bubbles: how far is the nearest point, and how far the second nearest?
    const cells = 22, px = Array.from({ length: cells * cells }, (_, i) => [.08 + .84 * fixed(i, 31), .08 + .84 * fixed(i, 32)]);
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const gx = x / n * cells, gy = y / n * cells, ix = Math.floor(gx), iy = Math.floor(gy);
      let one = 9, two = 9;
      for (let j = -1; j < 2; j++) for (let i = -1; i < 2; i++) {
        const q = px[((iy + j + cells) % cells) * cells + (ix + i + cells) % cells];
        const dx = ix + i + q[0] - gx, dy = iy + j + q[1] - gy, d = dx * dx + dy * dy;
        if (d < one) { two = one; one = d; } else if (d < two) two = d;
      }
      const k = (y * n + x) * 4, a = Math.sqrt(one), b = Math.sqrt(two);
      out[k] = clamp((soft[y * n + x] - .5) * 1.7 + .5, 0, 1) * 255; out[k + 1] = Math.min(1, a) * 255; out[k + 2] = Math.min(1, b - a) * 255; out[k + 3] = Math.random() * 255;
    }
    return out;
  }
  function wavePicture(n) {
    const out = new Uint8Array(n * n * 4), dx = new Float32Array(n * n), dy = new Float32Array(n * n);
    for (let i = 0; i < 22; i++) {
      const a = fixed(i, 41) * 6.283, len = 2 + Math.pow(fixed(i, 42), 1.6) * 17;
      const kx = Math.round(Math.cos(a) * len), ky = Math.round(Math.sin(a) * len), ph = fixed(i, 43) * 6.283, amp = 1 / Math.pow(Math.hypot(kx, ky) + 1, .55);
      // the sine of every step, once: much faster than asking 65,000 times
      const wave = Float32Array.from({ length: n }, (_, j) => Math.cos(j / n * 6.28318 + ph));
      for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
        const c = wave[(((kx * x + ky * y) % n) + n) % n] * amp;
        dx[y * n + x] += c * kx; dy[y * n + x] += c * ky;
      }
    }
    let far = 0; for (let i = 0; i < n * n; i++) far = Math.max(far, Math.abs(dx[i]), Math.abs(dy[i]));
    for (let i = 0; i < n * n; i++) { out[i * 4] = 128 + dx[i] / far * 127; out[i * 4 + 1] = 128 + dy[i] / far * 127; out[i * 4 + 2] = 128; out[i * 4 + 3] = 255; }
    return out;
  }

  // ============================================================
  //  THE LIGHT AND THE GROUND: used by almost every shader
  // ============================================================
  const LIGHT = `
    uniform vec3 eye, sun; uniform float time; uniform sampler2D nz;
    const vec3 SUNC = vec3(2.62,2.34,1.92), SKYC = vec3(.30,.43,.60);
    vec3 sky(vec3 d){
      float h = max(d.y,0.), s = max(dot(d,sun),0.);
      vec3 c = mix(vec3(.52,.83,1.05), vec3(.075,.335,.93), 1.-exp(-h*4.2));
      c += vec3(.10,.055,.0)*exp(-h*11.);
      c = mix(c, vec3(.030,.150,.62), smoothstep(.35,1.,h));
      c += vec3(1.,.88,.66)*(.15*pow(s,8.) + .42*pow(s,64.));
      return c;
    }
    // everything a shiny thing sees around itself: sky above, sea and sand below
    vec3 around(vec3 r){
      vec3 low = mix(vec3(.70,.55,.36)*1.25, vec3(.10,.50,.56), smoothstep(.1,-.5,r.z)*smoothstep(-.45,-.05,r.y));
      return mix(low, sky(r), smoothstep(-.03,.04,r.y));
    }
    float shine(vec3 N, vec3 V, vec3 L, float r){ vec3 H=normalize(L+V); float a=r*r, d=max(0.,dot(N,H)); d=d*d*(a*a-1.)+1.; return a*a/(3.14159*d*d); }
    // like film: very bright light rolls off softly instead of turning flat white
    vec3 film(vec3 c){
      c *= .80; c = (c*(2.51*c+.03))/(c*(2.43*c+.59)+.14);
      float l = dot(c,vec3(.3,.59,.11)); c = max(mix(vec3(l), c, 1.17), 0.);
      return pow(clamp(c,0.,1.), vec3(.4545));
    }`;
  const GROUND = `
    uniform vec4 shore;                                                    // where the waterline is, which side the sea is on, extra water, wetness
    float coast(float x){ return .90*sin(x*.33+.6) + .45*sin(x*.83+2.) + .16*sin(x*2.1); }
    float inland(vec2 p){ return (p.y-shore.x)*shore.y + coast(p.x); }     // metres away from the water (minus = in the sea)
    float bed(vec2 p, float s){
      float y = s > 0. ? -.55+.62*(1.-exp(-s*.105)) : max(-.55+.18*s, -4.);
      float dry = smoothstep(1.5,7.,s);
      y += dry*(.045*sin(p.x*1.3+p.y*.5)*sin(p.y*1.1-p.x*.3) + .018*sin(p.x*3.1-p.y*2.3));
      vec2 m = (p-vec2(-.50,-.74))/vec2(.40,.30);                          // a small dune at the left, in front of the camera of scene 3
      return y + .115*exp(-dot(m,m));
    }
    float sweep(float q){ q = fract(q); return smoothstep(0.,.30,q)*(1.-smoothstep(.33,1.,q)); }   // a wave runs up fast and flows back slowly
    float sea(vec2 p, float s, out float crest){
      float o = -s, ph = o*.80 + time*.95 + .7*sin(p.x*.24+1.) + .35*sin(p.x*.61);
      float c = .5+.5*sin(ph); c *= c; c *= c;
      crest = c*smoothstep(.4,3.2,o)*(1.-smoothstep(16.,60.,o)*.85);
      float run = .105*sweep(time*.17+.09*sin(p.x*.36)) + .035*sweep(time*.24+.45+.1*sin(p.x*.63+1.));
      return -.58 + run*smoothstep(-9.,-1.,s) + shore.z + .25*crest;
    }`;
  // shade = 1 in the sun, 0 in the shadow. The shadows were drawn into a picture that lies flat on the beach
  const SHADE = `
    uniform sampler2D shadows; uniform vec3 shadowAt;
    float shade(vec3 P, float soft){
      vec2 q = (P.xz - sun.xz/sun.y*P.y - shadowAt.xy)/shadowAt.z*.5+.5;
      vec2 e = abs(q-.5); if (max(e.x,e.y) > .495) return 1.;
      vec2 o = vec2(.0030,.0012)*soft, o2 = vec2(.0022,-.0052)*soft;           // the sun is a disc, so shadows of high leaves are soft
      float s = texture2D(shadows,q).r*.20;
      s += (texture2D(shadows,q+o).r + texture2D(shadows,q-o).r + texture2D(shadows,q+vec2(-o.y,o.x)).r + texture2D(shadows,q+vec2(o.y,-o.x)).r)*.125;
      s += (texture2D(shadows,q+o2).r + texture2D(shadows,q-o2).r + texture2D(shadows,q+vec2(-o2.y,o2.x)).r + texture2D(shadows,q+vec2(o2.y,-o2.x)).r)*.075;
      return s;
    }`;

  // ---------- the ground: sand, wet sand, sea and foam in one ----------
  const LAND_VS = `
    attribute vec2 a; uniform mat4 vp; varying vec3 P; varying vec2 slope;` + LIGHT + GROUND + `      // slope = how steep the ground is. It changes slowly, so once per point is enough
    void main(){
      float r = a.y < .001 ? 0. : .05*pow(12000., a.y);                    // small steps near the camera, large ones far away
      vec2 p = eye.xz + r*vec2(cos(a.x),sin(a.x));
      float s = inland(p), c, b = bed(p,s); P = vec3(p.x, max(b, sea(p,s,c)), p.y); vec2 e = vec2(.12,0.);
      slope = vec2(bed(p+e.xy,inland(p+e.xy))-b, bed(p+e.yx,inland(p+e.yx))-b)/.12;
      gl_Position = vp*vec4(P,1.);
    }`;
  const LAND_FS = LIGHT + GROUND + SHADE + `
    uniform sampler2D sandMap, waves, words; uniform vec4 ball, nut, jetA, jetB, wordsAt; uniform float hasWords; varying vec3 P; varying vec2 slope;
    // white lines between bubbles, large and small
    float lace(vec2 p){
      p += (vec2(texture2D(nz,p*.09).r,texture2D(nz,p*.09+.5).r)-.5)*.50;
      vec4 a = texture2D(nz,p*.21), b = texture2D(nz,p*.61+.37);
      return (1.-smoothstep(.0,.42,a.b))*.56 + (1.-smoothstep(.0,.52,b.b))*.44;
    }
    // footprints: somebody walked from the net to the water, somebody else to the parasol
    void feet(vec2 p, float cx, float lean, inout vec2 hill, inout float dark){
      float c = cx+lean*p.y+.20*sin(p.y*.55+cx); if (abs(p.x-c) > .30) return;
      float id = floor(p.y/.66), foot = mod(id,2.)*2.-1.;
      vec2 q = vec2(p.x-c-foot*.105, fract(p.y/.66)*.66-.33)/vec2(.048,.128);
      q.x *= 1.+.32*q.y; float r = length(q);                                // wider at the toes
      hill += q/max(r,.01)*exp(-(r-.95)*(r-.95)*14.)*.55*vec2(1.,.45); dark *= 1.-.26*smoothstep(1.05,.55,r);
    }
    // white water behind a jet ski: a V that opens, and foam in the middle
    float wake(vec2 p, vec4 j){
      float back = (j.x-p.x)*j.z, side = abs(p.y-j.y); if (back < -1.5 || back > 34.) return 0.;
      float arm = smoothstep(.55,.0,abs(side-max(back,0.)*.20-.35)), mid = smoothstep(.75+back*.03,.0,side);
      return max(arm*.75,mid)*exp(-max(back,0.)*.085)*1.25;
    }
    void main(){
      vec2 p = P.xz; vec3 V = eye-P; float far = length(V); V /= far;
      float s = inland(p), crest = 0., b = bed(p,s), level = -9.;
      if (s < 9.) level = sea(p,s,crest);                                  // further up the beach there is never any water
      float rag = texture2D(nz,p*.055).r-.5, rag2 = texture2D(nz,p*.31).r-.5;
      level += (rag*.055+rag2*.016)*smoothstep(-5.,-.5,s);
      float d = level-b;

      // ----- the sand: your texture, once large and once small
      vec3 t1 = texture2D(sandMap, p*.42).rgb, t2 = texture2D(sandMap, p.yx*2.3+.31).rgb;
      float near = 1.-smoothstep(1.,9.,far);
      float wetLine = smoothstep(-.445, -.490, b+rag*.05 - shore.w);
      vec2 lean = (t1.rg-.5)*mix(2.9,.5,wetLine) + (t2.rg-.5)*(1.5*near)*mix(1.,.35,wetLine);
      lean.y *= -1.;
      vec2 hill = slope;
      float dark = 1.;
      if (hasWords > .5) {                                                 // the gallery's name, written with a finger
        vec2 w = vec2(wordsAt.y-p.y, p.x-wordsAt.x)/wordsAt.zw+.5;         // (seen from scene 1, "up" on the screen is minus x)
        w.y = 1.-w.y; w.y = 1.-w.y;
        if (w.x>0. && w.x<1. && w.y>0. && w.y<1.) {
          vec2 h = vec2(1./512.,0.);
          float m = texture2D(words,w).r;
          vec2 g = vec2(texture2D(words,w+h.xy).r-texture2D(words,w-h.xy).r, texture2D(words,w+h.yx).r-texture2D(words,w-h.yx).r);
          hill += vec2(-g.y, g.x)*3.4; dark = 1.-.62*smoothstep(.25,.95,m);
        }
      }
      float line = 0.;
      if (shore.y > 0. && s > 1.7 && far < 16.) {
        feet(p, .95, .10, hill, dark); feet(p, -1.35, .16, hill, dark);
        // the blue line of the court, half covered by sand
        line = smoothstep(.030,.024,abs(p.x+.74+.012*sin(p.y*1.7)))*step(-4.4,p.y)*step(p.y,1.1)*smoothstep(.36,.46,texture2D(nz,p*vec2(.9,.34)).r+.03);
      }
      vec3 N = normalize(vec3(lean.x-hill.x, 1., lean.y-hill.y));
      float grain = mix(t1.b, t2.b, .55*near)*.9+.05;
      vec3 albedo = vec3(.80,.585,.355)*(.50+.86*grain)*dark;
      albedo *= .93+.20*texture2D(nz,p*.021).r;
      albedo = mix(albedo, vec3(.02,.12,.52)*(.8+.4*grain), line*.92);

      // ----- light on it
      float sh = shade(vec3(p.x,b,p.y), 1.6);
      vec3 o = ball.xyz-vec3(p.x,b,p.y); float along = dot(o,sun), off = length(o-sun*along);
      sh *= 1.-smoothstep(ball.w+.02, ball.w-.022, off)*step(0.,along);     // the ball's own shadow
      vec3 o2 = nut.xyz-vec3(p.x,b,p.y); float al2 = dot(o2,sun);
      sh *= 1.-smoothstep(nut.w+.03, nut.w-.03, length(o2-sun*al2))*step(0.,al2);
      float under = 1.-.80*exp(-dot(o.xz,o.xz)/(ball.w*ball.w)*1.25)*smoothstep(ball.w*2.6,ball.w*.8,o.y);
      vec3 light = SUNC*max(dot(N,sun),0.)*sh, amb = (SKYC*(.62+.38*N.y)*under + vec3(.16,.12,.07))*mix(.70,1.,sh);
      vec3 sand = albedo*(light+amb);
      // grains that sparkle
      float spark = step(.9935, texture2D(nz,p*7.3).a)*near*max(0.,dot(reflect(-sun,normalize(N+vec3(t2.r-.5,0.,t2.g-.5)*1.5)),V));
      sand += SUNC*spark*spark*.55*sh;

      // ----- wet sand: darker, and it mirrors the sky
      vec3 c = sand;
      if (wetLine > .001) {
      vec3 wetAlbedo = albedo*vec3(.50,.47,.45);
      vec3 Nw = normalize(vec3(N.x*.22,1.,N.z*.22));
      float fr = .03+.97*pow(1.-max(dot(Nw,V),0.),5.);
      vec3 mirror = sky(normalize(reflect(-V,Nw)*vec3(1.,1.,1.)+vec3(0.,.02,0.)));
      vec3 wet = wetAlbedo*(light+amb) + mirror*fr*.85 + SUNC*shine(Nw,V,sun,.24)*.035*sh;
      c = mix(sand, wet, wetLine);
      }

      // ----- the sea
      if (d > -.02) {
        float calmFar = 1./(1.+far*.045);
        vec2 w1 = texture2D(waves, p*.13+time*vec2(.012,.021)).rg-.5, w2 = texture2D(waves, p.yx*.37+time*vec2(-.026,.017)).rg-.5, w3 = texture2D(waves, p*.93+time*vec2(.05,-.031)).rg-.5;
        vec2 w = w1*.55+w2*.60*calmFar+w3*.38*near;
        float slope = crest*(1.-crest)*1.5*shore.y;
        vec3 W = normalize(vec3(w.x*.62, 1., w.y*.62-slope));
        float deep = max(d,0.);
        // what we see through the water: sand, moved a little, with dancing light on it
        vec2 bp = p + W.xz*min(deep,1.5)*.55 - V.xz/max(V.y,.25)*min(deep,1.2)*.25;
        vec3 g1 = texture2D(sandMap,bp*.42).rgb;
        float ca = texture2D(nz,bp*.125+time*vec2(.016,.011)).b, cb = texture2D(nz,bp.yx*.147-time*vec2(.013,.018)).b;
        float dance = pow(1.-min(1.,min(ca,cb)*2.2+abs(ca-cb)*.8),3.5);
        vec3 bottom = vec3(.70,.56,.38)*(.55+.62*g1.b)*(SUNC*(.62+1.15*dance*smoothstep(.02,.35,deep)*exp(-deep*.55))*mix(.32,1.,shade(vec3(bp.x,b,bp.y),2.4)) + SKYC*.8);
        float path = deep*(1.+.55/max(V.y,.16));
        vec3 through = exp(-path*vec3(2.3,.17,.15));
        vec3 body = mix(vec3(.010,.60,.66), vec3(.006,.215,.50), smoothstep(1.4,4.2,deep+far*.012));
        vec3 water = bottom*through + body*(1.-through)*vec3(1.15,1.75,1.75);
        water += vec3(.05,.50,.44)*crest*crest*.42;                          // the sun shines through a rising wave
        vec3 R = reflect(-V,W); R.y = abs(R.y);
        float fw = .02+.98*pow(1.-max(dot(W,V),0.),5.);
        water = mix(water, sky(normalize(R)), min(fw,.72));
        float glint = shine(W,V,sun,mix(.11,.20,smoothstep(5.,60.,far)));
        water += SUNC*min(glint,9.)*.055*mix(.4,1.,sh);
        // the sun dances on the sea: thousands of short sparkles, most of them right under the sun
        vec2 toward = normalize(vec2(-V.x,-V.z)); float line2 = pow(max(dot(toward,normalize(sun.xz)),0.),14.);
        float tw = texture2D(nz,p*vec2(.55,1.6)+time*vec2(.05,.11)).a*texture2D(nz,p.yx*vec2(1.3,.47)-time*vec2(.09,.04)).a;
        water += SUNC*smoothstep(.60,.86,tw)*(.25+1.9*line2)*smoothstep(4.,16.,far)*(1.-smoothstep(120.,300.,far))*.80;

        // ----- white foam: a thin edge, lace behind it, and on breaking waves
        float l = lace(p + W.xz*.10 + vec2(0.,time*.03*shore.y));
        float edge = exp(-deep/.022), trail = exp(-deep/.13)*(.80+1.1*rag+.45*rag2);
        float roll = smoothstep(.30,.86,crest+rag2*.35)*smoothstep(-26.,-3.,s);
        float back = smoothstep(.02,.35,crest)*(1.-smoothstep(.35,.9,crest))*.52*smoothstep(-16.,-2.,s)*(.7+rag);
        float much = clamp(max(max(edge*1.02,trail),max(roll*1.15,back)),0.,1.25) + clamp(shore.z*1.6,0.,.55)*exp(-deep*1.3);
        if (shore.y > 0. && s < -8.) much = max(much, max(wake(p,jetA),wake(p,jetB)));
        float foam = smoothstep(1.-much, 1.36-much, l+.05*rag2)*smoothstep(-.02,.0,d);
        float up = lace(p+vec2(.012,.02)+W.xz*.10+vec2(0.,time*.03*shore.y));
        float bubble = texture2D(nz,p*2.1).g;                               // single bubbles, seen from close by
        vec3 white = vec3(.93,.96,.97)*(SUNC*(.31+.30*clamp((l-up)*3.+.35,0.,1.))*mix(.45,1.,sh)+SKYC*.62);
        white *= mix(1., .80+.34*smoothstep(.10,.55,bubble), near);
        water = mix(water, white, clamp(foam,0.,1.)*.96);
        c = mix(c, water, smoothstep(-.004,.010,d));
        // foam throws a thin shadow on the sand in front of it
      }
      c *= 1.-.22*smoothstep(-.030,-.002,d)*(1.-smoothstep(-.002,.004,d));
      // far away everything melts into the light at the horizon
      if (far > 14.) c = mix(c, sky(normalize(vec3(-V.x,.015,-V.z))), 1.-exp(-(far-14.)*.0052));
      gl_FragColor = vec4(film(c),1.);
    }`;

  // ---------- the sky with morning clouds ----------
  const FULL_VS = 'attribute vec2 a; varying vec2 v; void main(){ v = a*2.-1.; gl_Position = vec4(v, .99999, 1.); }';
  const SKY_FS = LIGHT + `
    uniform vec3 R, U, F; uniform vec2 lens; varying vec2 v;
    // Limestone islands like in Krabi: steep walls, green on top, pale blue the further away they are.
    // c = direction, w = how wide, h = how high, haze = how far
    void isle(inout vec3 col, float az, float el, float c, float w, float h, float haze, vec3 air){
      float x=(az-c)/w; if (abs(x)>1. || el>h) return;
      float n=texture2D(nz,vec2(az*1.7+c*3.,.13)).r, n2=texture2D(nz,vec2(az*7.+c,.61)).r;
      float top=h*pow(1.-x*x*x*x,.55)*(.42+.62*smoothstep(.22,.78,n)+.20*(n2-.5));
      float inside=smoothstep(top,top-.0022,el); if (inside<=0.) return;
      float up=el/max(top,.001), cliff=texture2D(nz,vec2(az*11.,el*3.2+c)).r, cracks=texture2D(nz,vec2(az*34.,el*5.+c)).r;
      float green=smoothstep(.34,.80,texture2D(nz,vec2(az*9.+.4,el*12.)).r*.62+up*.50+.02);
      vec3 rock=mix(vec3(.20,.185,.16),vec3(.55,.50,.43),smoothstep(.25,.8,cliff*.6+cracks*.4));
      rock=mix(rock,vec3(.44,.27,.15),smoothstep(.62,.80,cracks)*.5);        // rusty streaks
      vec3 c2=mix(rock, mix(vec3(.045,.115,.035),vec3(.16,.27,.07),cracks), green);
      c2*=.50+.55*smoothstep(-.9,.9,x+(cliff-.5)*1.2);                       // the sun comes from the right
      c2*=.62+.38*smoothstep(0.,.10,up);                                     // dark, washed out foot
      col=mix(col, mix(c2,air,haze), inside);
    }
    float puff(vec2 q){ return texture2D(nz,q).r*.56 + texture2D(nz,q*2.7+.21).r*.28 + texture2D(nz,q*7.1-.4).r*.16; }
    void main(){
      vec3 d = normalize(R*v.x*lens.x + U*v.y*lens.y + F);
      vec3 c = sky(d);
      if (d.y > .0) {
        // cotton clouds that stand above the sea, and thin high ones
        vec2 q = vec2(atan(d.x,-d.z)*.36, d.y*.62) + vec2(time*.0011,0.);
        float band = smoothstep(.015,.09,d.y)*(1.-smoothstep(.20,.62,d.y));
        float s = max(dot(d,sun),0.), need = mix(.74,.545,band), m = puff(q), thick = smoothstep(need, need+.15, m);
        if (thick > 0.) {
        vec2 to = normalize(vec2(atan(sun.x,-sun.z)-atan(d.x,-d.z), (sun.y-d.y)*1.4))*.022;
        float lit = clamp(.62+(m-puff(q+to))*4.2, 0., 1.);
        vec3 cloud = mix(vec3(.58,.70,.84), vec3(1.42,1.36,1.27), lit) + vec3(1.,.82,.55)*pow(s,10.)*.45*(1.-thick*.4);
        c = mix(c, cloud, thick*.93*smoothstep(.0,.05,d.y));
        }
        vec2 h = d.xz/(d.y+.22)*.085+time*.0007;
        float thin = smoothstep(.50,.86, texture2D(nz,h*vec2(1.,2.6)).r*.6+texture2D(nz,h*vec2(3.1,7.)).r*.4)*smoothstep(.12,.5,d.y);
        c = mix(c, vec3(1.15,1.16,1.16), thin*.34);
        float disc = smoothstep(.99935,.99975,dot(d,sun));
        c += vec3(1.,.95,.84)*disc*9. + vec3(1.,.90,.70)*pow(s,900.)*2.6;
      }
      if (d.y < .16) {
        float az=atan(d.x,-d.z), el=d.y/length(d.xz)+.0035; vec3 air=sky(normalize(vec3(d.x,.03,d.z)));
        isle(c,az,el, .02,.17,.036,.66,air); isle(c,az,el, -.52,.20,.044,.62,air); isle(c,az,el, .66,.24,.040,.64,air);
        isle(c,az,el, -.205,.085,.082,.30,air); isle(c,az,el, .245,.070,.105,.22,air); isle(c,az,el, .150,.040,.060,.26,air);
        isle(c,az,el, -.70,.12,.110,.24,air); isle(c,az,el, .80,.13,.120,.22,air); isle(c,az,el, .505,.045,.070,.24,air);
      }
      gl_FragColor = vec4(film(c),1.);
    }`;

  // For the shadow picture and the light-ray picture things are drawn flat black
  const MASK = 'uniform float mask;';
  const BLACK = 'if (mask > .5) { gl_FragColor = vec4(0.,0.,0.,1.); return; }';

  // ---------- palm trees ----------
  // Every frond is a bent stem with small leaves on both sides. The wind bends the stem, and every leaf trembles by itself
  const FROND_VS = LIGHT + `
    attribute vec4 a, b; uniform mat4 vp; uniform vec3 crown; uniform float big, wild, fat; varying vec3 P, n;  varying vec3 k; varying float deepIn;
    void main(){
      float t=a.x, side=a.y, u=a.z, w=a.w, len=b.z*big, sd=b.w;
      float gust = .55+.45*sin(time*.8+crown.x) + .35*sin(time*1.9+sd*9.);
      float az = b.x + (.045*sin(time*1.25+sd*20.) + .05*gust)*wild;
      float el = b.y + (.05*sin(time*1.05+sd*31.) + .04*gust*sin(az))*wild, droop = .62+.30*sd + .03*sin(time*1.6+sd*17.)*wild;
      vec3 o = vec3(cos(az),0.,sin(az)), y = vec3(0.,1.,0.);
      vec3 c = o*len*(t*cos(el)-.16*t*t*t) + y*len*(t*sin(el)-droop*t*t);
      vec3 T = normalize(o*(cos(el)-.48*t*t) + y*(sin(el)-2.*droop*t));
      vec3 S = normalize(cross(T,y)), Nr = cross(S,T);
      vec3 q, N;
      if (side == 0.) {                                                      // the stem
        float r = .022*big*(1.-.85*t); q = c + (S*w + Nr*(1.-abs(w))*.7)*r; N = normalize(Nr+S*w);
      } else {
        float ll = big*.72*pow(clamp(sin(3.05*pow(t*.93+.05,.72)),0.,1.),.75)*(.86+.28*fract(sd*13.+t*37.));
        float flutter = (.05+.05*gust)*sin(time*7.3+sd*40.+t*23.+side)*u*u*wild;
        vec3 dir = normalize(T*(.62+.5*t) + S*side*.90 + Nr*(.30-.35*t));
        q = c + dir*ll*u - y*ll*(u*u*(.34+.22*sd)) + Nr*flutter*ll*1.6 + S*flutter*ll;
        vec3 along = normalize(dir - y*2.*u*(.34+.22*sd)), across = normalize(cross(along, cross(S*side,T)+Nr*.4));
        float wide = .021*fat*big*pow(max(0.,1.-u),.55)*min(1.,u*7.+.35);
        q += across*w*wide; N = normalize(cross(across,along)*side + across*w*.45);
      }
      P = crown+q; n = N; k = vec3(t,u,w); deepIn = 1.-exp(-length(q)/(big*.55));
      gl_Position = vp*vec4(P,1.);
    }`;
  const FROND_FS = LIGHT + MASK + `
    uniform float dim; varying vec3 P, n; varying vec3 k; varying float deepIn;
    void main(){ ` + BLACK + `
      vec3 V = normalize(eye-P), N = normalize(n); if (dot(N,V) < 0.) N = -N;
      float lit = max(dot(N,sun),0.), behind = max(-dot(N,sun),0.);
      float rib = 1.-smoothstep(.0,.22,abs(k.z));
      vec3 leaf = mix(vec3(.035,.125,.022), vec3(.085,.200,.034), fract(k.x*7.3)*.5+.35*k.y);
      leaf = mix(leaf, vec3(.36,.27,.09), smoothstep(.78,1.,k.y)*.55);       // dry tips
      if (k.y == 0.) leaf = vec3(.26,.27,.07);
      leaf *= 1.+.35*rib;
      vec3 c = leaf*(SUNC*lit + SKYC*(.55+.45*N.y) + vec3(.20,.16,.09)*max(0.,-N.y));
      c += vec3(.27,.46,.030)*SUNC*behind*.21*(1.-.35*rib);                  // sun through the leaf: glowing yellow green
      c += SUNC*shine(N,V,sun,.42)*lit*.10 + sky(reflect(-V,N))*(.02+.30*pow(1.-max(dot(N,V),0.),5.));
      c *= mix(.30,1.,deepIn)*dim;
      gl_FragColor = vec4(film(c),1.);
    }`;
  const TRUNK_VS = `
    attribute vec2 a; uniform mat4 vp; uniform vec3 crown, foot; uniform float big; varying vec3 P, n, T; varying vec2 uv;
    vec3 way(float t){ vec3 d=crown-foot; return foot+vec3(d.x*t*t, d.y*t, d.z*t*t) + vec3(.10,0.,.06)*sin(t*3.1)*big; }
    void main(){
      float t=a.y, an=a.x*6.28318; vec3 c=way(t); T=normalize(way(t+.01)-c);
      vec3 S=normalize(cross(T,vec3(0.,0.,1.))), B=cross(S,T);
      n = S*cos(an)+B*sin(an);
      float r = big*(.105+.075*exp(-t*14.)-.030*t)*(1.+.045*abs(sin(t*62.)));      // rings where old leaves used to be
      P=c+n*r; uv=vec2(a.x*2.,t*length(crown-foot)*.85); gl_Position=vp*vec4(P,1.);
    }`;
  const TRUNK_FS = LIGHT + MASK + SHADE + `
    uniform sampler2D bark; varying vec3 P, n, T; varying vec2 uv;
    void main(){ ` + BLACK + `
      vec3 V=normalize(eye-P), m=texture2D(bark,uv).rgb;
      vec3 N0=normalize(n), S=normalize(cross(T,N0)), N=normalize(N0+S*(m.r-.5)*1.5+T*(m.g-.5)*1.9);
      vec3 c=mix(vec3(.17,.13,.095),vec3(.50,.43,.34),m.b);
      vec3 bounce=vec3(.42,.33,.21)*(.55-.45*N.y);
      c*=SUNC*max(dot(N,sun),0.)*.95 + SKYC*(.45+.4*N.y) + bounce;
      gl_FragColor=vec4(film(c),1.);
    }`;

  // ---------- the net ----------
  // Official beach size: 8.5 m long and 1 m high, squares of 10 cm, top at 2.43 m. The posts stand 9.3 m apart, ropes hold the net between them
  const NET_VS = `
    attribute vec2 a; uniform mat4 vp; uniform vec3 postA, postB; uniform float time; varying vec2 uv; varying vec3 P;
    void main(){
      vec3 d=postB-postA, side=normalize(vec3(-d.z,0.,d.x)); float hold=sin(a.x*3.14159), g=.55+.45*sin(time*.7), loose=1.-a.y;
      float blow=(.075*sin(a.x*9.-time*1.9)+.035*sin(a.x*23.-time*3.4+a.y*3.)+.07*g)*pow(hold,.6)*(.15+1.05*loose*(1.-.25*loose));
      float gap=smoothstep(.043,.0,min(a.x,1.-a.x));                         // at the ends only the ropes: they run up to the post
      float y=mix(1.43-.10*hold+.02*sin(a.x*13.-time*2.3)*hold+gap*.10, 2.43-.045*hold+gap*.05, a.y);
      P=postA+d*a.x+vec3(0.,y,0.)+side*blow;
      uv=a; gl_Position=vp*vec4(P,1.);
    }`;
  const NET_FS = LIGHT + MASK + `
    varying vec2 uv; varying vec3 P;
    float cord(float x, float w){ float f=max(fwidth(x),.0001), d=abs(fract(x-.5)-.5); return mix(clamp((w-d)/f+.5,0.,1.), w*2., smoothstep(.35,1.,f)); }
    float band(float x, float w){ float f=max(fwidth(x),.0001); return clamp((w-x)/f+.5,0.,1.); }
    void main(){
      float x=(uv.x-.043)/.914, end=min(uv.x-.043,.957-uv.x);                // 0..1 along the net itself
      float net=step(0.,end), a, tape=0.;
      if (net>.5) {
        a=1.-(1.-cord(x*85.,.036))*(1.-cord(uv.y*10.,.036));
        tape=max(max(band(1.-uv.y,.085),band(uv.y,.065)),band(end,.0065));   // canvas on top, at the bottom and at both ends
        a=max(a*.96,tape);
      } else a=max(max(band(abs(uv.y-.965),.010),band(abs(uv.y-.03),.010)), band(abs(uv.y-.5),.006)*.0);
      if (a<.02) discard;
      if (mask>.5) { gl_FragColor=vec4(0.,0.,0.,a*.8); return; }
      vec3 c=vec3(.80,.82,.86)*(SKYC*.62+SUNC*.07);                          // white cord. The sun is behind the net, so we see its shaded side
      float weave=.95+.05*sin(uv.x*2600.)*sin(uv.y*700.), seam=1.-.45*clamp(band(abs(1.-uv.y-.080),.006)+band(abs(uv.y-.060),.006)+band(1.-uv.y,.006)+band(uv.y,.006)+band(abs(end-.0058),.0008),0.,1.);
      c=mix(c, vec3(.93,.92,.89)*weave*seam*(SUNC*.26+SKYC*.78), tape);
      if (net<.5) c=vec3(.42,.38,.32)*(SUNC*.16+SKYC*.7);
      gl_FragColor=vec4(film(c)*a,a);
    }`;

  // ---------- the wind chime and the posts ----------
  const THING_VS = `
    attribute vec3 a, b; uniform mat4 vp, m; varying vec3 P, n, L;
    void main(){ vec4 q=m*vec4(a,1.); P=q.xyz; L=a; vec3 s=vec3(dot(m[0].xyz,m[0].xyz),dot(m[1].xyz,m[1].xyz),dot(m[2].xyz,m[2].xyz)); n=normalize(mat3(m[0].xyz,m[1].xyz,m[2].xyz)*(b/s)); gl_Position=vp*q; }`;
  const THING_FS = LIGHT + MASK + `
    uniform float kind; uniform vec3 paint, paint2; varying vec3 P, n, L;
    void main(){ ` + BLACK + `
      vec3 V=normalize(eye-P), N=normalize(n), R=reflect(-V,N); float up=max(dot(N,V),0.), lit=max(dot(N,sun),0.);
      vec3 c;
      if (kind<.5) c=vec3(.0022)+vec3(.012)*pow(1.-up,4.);                    // the chime: black, because it hangs in the shade and the light is behind it
      else if (kind>4.5) {                                                   // boats, jet skis, parasols: painted things in the distance
        vec3 w=paint; float glow=0.;
        if (kind>7.5) w=mix(paint, paint2, smoothstep(.30,.36,L.y)*(1.-smoothstep(.62,.68,L.y)))*(.80+.4*texture2D(nz,vec2(L.x*.05,L.y*.6)).r);      // a hull with a painted stripe
        else if (kind>6.5) { w*=.45+1.1*texture2D(nz,L.xy*.8+L.z*.4).r; }    // a coconut
        else if (kind>5.5) { w=mix(paint,paint2,smoothstep(-.12,.12,sin(atan(L.z,L.x)*5.))); glow=.55; }      // striped cloth, the sun shines through
        c=w*(SUNC*(lit*.85+glow*.55*max(0.,1.-lit))+SKYC*(.62+.38*N.y)+vec3(.20,.22,.20)*(.5-.5*N.y));
        if (kind<5.5) c+=around(R)*(.03+.5*pow(1.-up,5.))+SUNC*shine(N,V,sun,.30)*.10;
        float away=length(eye-P); c=mix(c, sky(normalize(vec3(P.x-eye.x,2.,P.z-eye.z))), 1.-exp(-max(away-14.,0.)*.0060));
      }
      else {                                                                 // the posts: weathered wood
        float g=texture2D(nz,vec2(atan(L.x,L.z)*.35,L.y*.16)).r, ring=texture2D(nz,vec2(L.x*2.+L.z,L.y*.03)).r;
        vec3 w=mix(vec3(.17,.125,.09),vec3(.50,.40,.29),smoothstep(.25,.8,g*.6+ring*.4));
        c=w*(SUNC*lit+SKYC*(.55+.35*N.y)+vec3(.40,.31,.20)*(.5-.35*N.y)) + around(R)*pow(1.-up,5.)*.25;
      }
      gl_FragColor=vec4(film(c),1.);
    }`;

  // ---------- the ball ----------
  // Eighteen curved panels of white leather with tiny dimples
  const BALL_FS = LIGHT + MASK + SHADE + `
    uniform mat4 m; uniform float low; varying vec3 P, n, L;
    // which panel is this? gives: place on the panel (xy), middle stripe or not (z), distance to the nearest seam (w)
    vec4 panel(vec3 p, out float side){
      vec3 q=abs(p); vec2 f;
      if (q.x>q.y && q.x>q.z) { f=p.yz/q.x; side=p.x>0.?1.:2.; } else if (q.y>q.z) { f=p.zx/q.y; side=p.y>0.?3.:4.; } else { f=p.xy/q.z; side=p.z>0.?5.:6.; }
      f=atan(f)*1.27324;
      float bow=f.y+.10*(1.-f.x*f.x)*sign(f.y), stripe=abs(bow)-.36;
      float seam=min(abs(stripe), min(1.-abs(f.x),1.-abs(f.y)));
      return vec4(f, step(stripe,0.), seam);
    }
    float tall(vec3 p){                                                      // height of the leather: seams go in, dimples too
      float sd; vec4 a=panel(p,sd);
      float h=-1.25*exp(-a.w*a.w*2100.) - .35*exp(-a.w*a.w*260.);
      vec2 g=a.xy*vec2(12.5,14.4); g.x+=.5*mod(floor(g.y),2.); vec2 c=fract(g)-.5; c.y*=.87;
      h-=.23*smoothstep(.31,.10,length(c))*smoothstep(.03,.10,a.w);
      return h+.10*(texture2D(nz,a.xy*1.9+sd*.17).r-.5)+.055*(texture2D(nz,a.xy*4.7+sd*.3).g-.5);
    }
    void main(){ ` + BLACK + `
      vec3 V=normalize(eye-P), p=normalize(L), N0=normalize(n);
      vec3 T=normalize(cross(p,vec3(.31,.92,.17))), B=cross(p,T); float e=.0042, h=tall(p), sd;
      vec2 g=vec2(tall(normalize(p+T*e))-h, tall(normalize(p+B*e))-h)/e*.0165;
      mat3 r=mat3(normalize(m[0].xyz),normalize(m[1].xyz),normalize(m[2].xyz));
      vec3 N=normalize(N0-r*(T*g.x+B*g.y));
      vec4 a=panel(p,sd);
      vec3 c=vec3(.86,.845,.80)*(.97+.03*a.z);
      c*=.93+.12*texture2D(nz,a.xy*.9+sd*.3).r;
      c*=1.-.58*exp(-a.w*a.w*1700.);
      float dust=smoothstep(.60,.78,texture2D(nz,p.xy*1.7+p.z).r*.5+texture2D(nz,p.zy*6.).r*.3+smoothstep(-.1,-.95,N0.y)*.42);
      c=mix(c, vec3(.72,.54,.33), dust*.50);                                 // some sand sticks to it
      float sh=mix(.55,1.,shade(P,2.5)), lit=max(dot(N,sun),0.), wrap=max(0.,(dot(N,sun)+.35)/1.35);
      float ao=smoothstep(-.03,.16,P.y-low);
      vec3 bounce=vec3(.86,.74,.58)*1.05*max(0.,.62-.55*N.y)*mix(.22,1.,ao);
      vec3 l=SUNC*mix(lit,wrap,.34)*sh + SKYC*1.30*(.62+.42*N.y)*mix(.4,1.,ao) + bounce;
      float F=.040+.55*pow(1.-max(dot(N,V),0.),5.);
      vec3 R=reflect(-V,N);
      c=c*l + around(R)*F*mix(.3,1.,ao) + SUNC*(shine(N,V,sun,.36)*lit*.115)*sh + vec3(1.,.96,.9)*shine(N,V,normalize(vec3(-.5,.9,.75)),.44)*.085;
      gl_FragColor=vec4(film(c),1.);
    }`;

  // ---------- seagulls ----------
  const GULL_VS = `
    attribute vec3 a; uniform mat4 vp; uniform vec3 at; uniform vec4 fly; varying vec3 P, k;             // fly = direction, flap, size, tilt
    void main(){
      float x=abs(a.x), s=sign(a.x), f=fly.y; vec3 q;
      float in1=min(x,.45), out1=max(x-.45,0.);
      float a1=.18+.52*f, a2=a1*.25-.28-.30*f;
      q=vec3(s*(in1*cos(a1)+out1*cos(a2)), in1*sin(a1)+out1*sin(a2)+a.y, a.z+out1*.32); q.yz=vec2(q.y*.80-q.z*.60, q.y*.60+q.z*.80);   // nose up: we see the wings
      float c=cos(fly.w), d=sin(fly.w); q=vec3(q.x*c-q.y*d, q.x*d+q.y*c, q.z);
      c=cos(fly.x); d=sin(fly.x); q=vec3(q.x*c+q.z*d, q.y, q.z*c-q.x*d);
      P=at+q*fly.z; k=a; gl_Position=vp*vec4(P,1.);
    }`;
  const GULL_FS = LIGHT + `
    varying vec3 P, k;
    void main(){ vec3 N=normalize(cross(dFdx(P),dFdy(P))); if (N.y<0.) N=-N;
      vec3 c=mix(vec3(.90),vec3(.42,.46,.50),smoothstep(.12,.3,abs(k.x))); c=mix(c,vec3(.03),smoothstep(.80,.90,abs(k.x)));
      c*=SUNC*.30+SKYC*.85; gl_FragColor=vec4(film(c),1.); }`;

  // ---------- light: rays through the leaves, lens flare ----------
  const GLOW_FS = 'uniform vec2 at; uniform float wide; varying vec2 v; void main(){ vec2 d=(v-at)*vec2(wide,1.); float r=length(d); gl_FragColor=vec4(vec3(1.,.90,.70)*(exp(-r*4.2)*.62+exp(-r*13.)),1.); }';
  const RAYS_FS = `
    uniform sampler2D tex, nz; uniform vec2 at; varying vec2 v;
    void main(){ vec2 uv=v*.5+.5, d=(at*.5+.5-uv)/26.; vec3 c=vec3(0.); float w=1.;
      uv+=d*texture2D(nz,v*3.1).a;
      for(int i=0;i<26;i++){ c+=texture2D(tex,clamp(uv,.002,.998)).rgb*w; w*=.955; uv+=d; }
      gl_FragColor=vec4(c/15.5,1.); }`;
  const LENS_FS = `
    uniform sampler2D rays, open; uniform vec2 at; uniform float wide, much; varying vec2 v;
    float ring(vec2 p, vec2 c, float r, float soft){ float d=length((p-c)*vec2(wide,1.)); return smoothstep(r,r*(1.-soft),d)*(.55+.45*smoothstep(r*.45,r*.98,d)); }
    void main(){
      vec2 s=at*.5+.5; vec3 c=texture2D(rays,v*.5+.5).rgb; c*=c*.32;
      // is the sun really visible, or behind a leaf?
      float o=0.; for(int i=0;i<5;i++){ float a=float(i)*1.257; o+=texture2D(open,s+vec2(cos(a)/wide,sin(a))*.012).r; } o=smoothstep(.9,4.2,o);
      vec2 d=(v-at)*vec2(wide,1.); float r=length(d), an=atan(d.y,d.x);
      vec3 f=vec3(1.,.93,.78)*(exp(-r*5.5)*.30 + pow(abs(sin(an*4.+.4)),60.)*exp(-r*3.2)*.55 + pow(abs(cos(an*7.+1.1)),90.)*exp(-r*5.)*.30);
      f+=vec3(1.,.55,.30)*exp(-pow((r-.52)*26.,2.))*.05+vec3(.35,.75,1.)*exp(-pow((r-.55)*26.,2.))*.05;   // a thin rainbow ring
      // three round reflections, going away from the sun through the middle of the picture
      vec2 to=vec2(-.12,-.10)-at;
      f+=vec3(.50,.62,.95)*ring(v,at+to*.98,.085,.10)*.16;
      f+=vec3(.66,.52,.85)*ring(v,at+to*1.42,.155,.08)*.13;
      f+=vec3(.45,.72,.95)*ring(v,at+to*2.02,.33,.16)*.11;
      f+=vec3(1.,.80,.45)*ring(v,at+to*.62,.030,.35)*.22 + vec3(.55,1.,.75)*ring(v,at+to*1.20,.042,.3)*.10;
      gl_FragColor=vec4((c+f*o)*much,0.);
    }`;
  // Lens blur, like a 55 mm lens at f/1.8: every point becomes a small round disc of light
  const BLUR_FS = `
    uniform sampler2D tex; uniform vec2 size; varying vec2 v;
    void main(){ vec2 uv=v*.5+.5; vec4 c=vec4(0.);
      for(int i=0;i<40;i++){ float a=float(i)*2.39996, r=sqrt((float(i)+.5)/40.); c+=texture2D(tex,uv+vec2(cos(a),sin(a))*r*size); }
      gl_FragColor=c/40.; }`;
  // Scene 2: morning light falls into the lens from the upper right, and small gaps between the leaves become round lights
  const VEIL_FS = `
    uniform float wide, time; varying vec2 v;
    void main(){
      vec2 a=vec2(wide,1.), d=(v-vec2(1.10,1.20))*a; vec3 c=vec3(1.,.86,.60)*(exp(-length(d)*1.05)*.20+exp(-length(d)*2.8)*.34);
      for(int i=0;i<15;i++){ float f=float(i), x=fract(f*.6180+.13), y=fract(f*.4142+.37);
        vec2 at=vec2(x*2.-1., .28+.80*y); float r=.028+.045*fract(f*.73), l=length((v-at)*a)/r;
        float on=.5+.5*sin(time*(1.1+fract(f*.37)*1.6)+f*2.4); on*=on;
        c+=mix(vec3(1.,.93,.70),vec3(.80,1.,.62),fract(f*.29))*smoothstep(1.,.86,l)*(.55+.45*smoothstep(.4,.95,l))*on*.17*smoothstep(.15,.75,at.y); }
      gl_FragColor=vec4(c,0.);
    }`;
  // Water thrown up by the jet skis: many soft white puffs
  const SPRAY_VS = 'attribute vec4 a; attribute vec2 b; uniform mat4 vp; uniform vec3 right, up; varying vec2 q; varying float k; void main(){ q=b; k=a.w; float r=.16+.95*(1.-a.w); gl_Position=vp*vec4(a.xyz+(right*b.x+up*b.y)*r,1.); }';
  const SPRAY_FS = 'uniform sampler2D nz; varying vec2 q; varying float k; void main(){ float r=length(q), n=texture2D(nz,q*.10+k*3.).r; float a=smoothstep(1.,.15,r+(n-.5)*1.5)*k*.62; gl_FragColor=vec4(vec3(1.)*a,a); }';

  // ============================================================
  //  WHERE THINGS ARE
  // ============================================================
  const SHORE = -14.5, BALL_R = .105;
  const coast = (x) => .90 * Math.sin(x * .33 + .6) + .45 * Math.sin(x * .83 + 2) + .16 * Math.sin(x * 2.1);
  // the same hills as in the shader (GROUND, bed), so the camera and the ball stand on the sand and not inside it
  function groundAt(x, z) {
    const s = z - SHORE + coast(x);
    let y = s > 0 ? -.55 + .62 * (1 - Math.exp(-s * .105)) : Math.max(-.55 + .18 * s, -4);
    const k = clamp((s - 1.5) / 5.5, 0, 1), dry = k * k * (3 - 2 * k);
    y += dry * (.045 * Math.sin(x * 1.3 + z * .5) * Math.sin(z * 1.1 - x * .3) + .018 * Math.sin(x * 3.1 - z * 2.3));
    const mx = (x + .50) / .40, mz = (z + .74) / .30;
    return y + .115 * Math.exp(-mx * mx - mz * mz);
  }

  class Beach {
    constructor(gl) {
      this.gl = gl;
      gl.getExtension('OES_standard_derivatives');
      const cut = small ? .75 : 1;                                       // phones get a few triangles less
      this.p = {
        land: program(gl, ['a'], LAND_VS, LAND_FS), sky: program(gl, ['a'], FULL_VS, SKY_FS),
        frond: program(gl, ['a', 'b'], FROND_VS, FROND_FS), trunk: program(gl, ['a'], TRUNK_VS, TRUNK_FS),
        net: program(gl, ['a'], NET_VS, NET_FS), thing: program(gl, ['a', 'b'], THING_VS, THING_FS), ball: program(gl, ['a', 'b'], THING_VS, BALL_FS),
        gull: program(gl, ['a'], GULL_VS, GULL_FS), glow: program(gl, ['a'], FULL_VS, GLOW_FS), rays: program(gl, ['a'], FULL_VS, RAYS_FS),
        lens: program(gl, ['a'], FULL_VS, LENS_FS), veil: program(gl, ['a'], FULL_VS, VEIL_FS), spray: program(gl, ['a', 'b'], SPRAY_VS, SPRAY_FS), blur: program(gl, ['a'], FULL_VS, BLUR_FS),
      };
      this.full = mesh(gl, [2], [0, 0, 1, 0, 0, 1, 0, 1, 1, 0, 1, 1]);
      this.land = grid(gl, [2], Math.round(112 * cut), Math.round(120 * cut), (x, y) => [x * Math.PI * 2, y]);
      this.cloth = grid(gl, [2], 56, 8, (x, y) => [x, y]);
      this.tube = grid(gl, [2], 14, 26, (x, y) => [x, y]);
      this.round = grid(gl, [3, 3], small ? 48 : 72, small ? 32 : 48, (x, y) => { const a = x * Math.PI * 2, b = y * Math.PI, p = [Math.sin(b) * Math.cos(a), Math.cos(b), Math.sin(b) * Math.sin(a)]; return [...p, ...p]; });
      // a cylinder from y = 0 down to y = -1, closed at both ends
      const c = [], ring = 24;
      for (let i = 0; i < ring; i++) {
        const [a, b] = [i, i + 1].map((j) => { const t = j / ring * Math.PI * 2; return [Math.cos(t), Math.sin(t)]; });
        const v = (p, y, n) => c.push(p[0], y, p[1], ...n), s = (p) => [p[0], 0, p[1]];
        v(a, 0, s(a)); v(b, 0, s(b)); v(a, -1, s(a)); v(a, -1, s(a)); v(b, 0, s(b)); v(b, -1, s(b));
        [[0, 1], [-1, -1]].forEach(([y, n]) => { v([0, 0], y, [0, n, 0]); v(a, y, [0, n, 0]); v(b, y, [0, n, 0]); });
      }
      this.stick = mesh(gl, [3, 3], c);
      // one crown: fronds in all directions, the upper ones short and steep, the lower ones long and hanging
      const crown = (leaves, cutU) => {
      const f = [], fronds = 19;
      for (let i = 0; i < fronds; i++) {
        const b = [i * 2.39996 + fixed(i, 51) * .4, mix(1.12, -.16, Math.pow(i / (fronds - 1), .8)) + (fixed(i, 52) - .5) * .2, mix(1.9, 2.75, fixed(i, 53)), fixed(i, 54)];
        const quad = (p, q, r, s) => [p, q, r, r, q, s].forEach((v) => f.push(...v, ...b));
        for (let j = 0; j < 9; j++) { const t = j / 9, t2 = (j + 1) / 9; quad([t, 0, 0, -1], [t, 0, 0, 0], [t2, 0, 0, -1], [t2, 0, 0, 0]); quad([t, 0, 0, 0], [t, 0, 0, 1], [t2, 0, 0, 0], [t2, 0, 0, 1]); }
        for (let j = 0; j < leaves; j++) [-1, 1].forEach((side) => {
          const t = .10 + .89 * (j + .5 * (side > 0) + fixed(i * 50 + j, 55) * .4) / leaves;
          for (let k = 0; k < cutU; k++) { const u = k / cutU, u2 = (k + 1) / cutU; quad([t, side, u, -1], [t, side, u, 1], [t, side, u2, -1], [t, side, u2, 1]); }
        });
      }
      return mesh(gl, [4, 4], f);
      };
      this.crown = crown(small ? 30 : 38, 3);
      this.rough = crown(17, 2);                                         // for shadows and light rays: fewer but wider leaves, nobody sees the difference
      // a seagull: two wings and a body
      const w = [], wing = (x) => [mix(.15, .02, Math.pow(x, 1.3)), mix(-.17, -.07, x)];
      for (let i = 0; i < 8; i++) [-1, 1].forEach((s) => {
        const x = i / 8, x2 = (i + 1) / 8, [a, b] = wing(x), [d, e] = wing(x2), q = (xx, z) => w.push(s * xx, .02 * (1 - xx), z);
        q(x, a); q(x2, d); q(x, b); q(x, b); q(x2, d); q(x2, e);
      });
      [[-1, 0], [1, 0], [0, 1], [0, -1]].forEach((p, i, all) => { const q = all[[2, 3, 1, 0][i]]; [[-.30, 0], [.30, 0]].forEach(([z]) => w.push(0, 0, z, p[0] * .045, p[1] * .05, -.04, q[0] * .045, q[1] * .05, -.04)); });
      this.bird = mesh(gl, [3], w);

      // small round things, a parasol, a box, and the hull of a longtail boat (its nose points to plus x)
      this.bead = grid(gl, [3, 3], 14, 10, (x, y) => { const a = x * Math.PI * 2, b = y * Math.PI, p = [Math.sin(b) * Math.cos(a), Math.cos(b), Math.sin(b) * Math.sin(a)]; return [...p, ...p]; });
      this.shade = grid(gl, [3, 3], 40, 7, (x, y) => { const a = x * Math.PI * 2, r = y, h = 1 - Math.pow(r, 1.7) + .05 * r * Math.abs(Math.cos(a * 5)); return [r * Math.cos(a), h, r * Math.sin(a), ...norm([r * 1.5 * Math.cos(a), 1, r * 1.5 * Math.sin(a)])]; });
      const box = [];
      [[0, 1, 2], [1, 2, 0], [2, 0, 1]].forEach(([i, j, k]) => [-1, 1].forEach((d) => [[-1, -1], [1, -1], [-1, 1], [-1, 1], [1, -1], [1, 1]].forEach(([u, v]) => { const q = [0, 0, 0], n = [0, 0, 0]; q[i] = d * .5; q[j] = u * .5; q[k] = v * .5; n[i] = d; box.push(...q, ...n); })));
      this.box = mesh(gl, [3, 3], box);
      const side = (u, v) => {
        const nose = Math.max(0, (u - .66) / .34), wide1 = .60 * Math.pow(Math.sin(Math.PI * clamp(u * .86 + .13, 0, 1)), .55) * (1 - .55 * nose * nose), a = v * Math.PI;
        const rim = .50 + .10 * (1 - u) + 1.55 * Math.pow(nose, 2.1), keel = -.28 + 1.55 * Math.pow(nose, 1.7);
        return [(u - .45) * 7.4 + .35 * nose * nose, mix(keel, rim, Math.pow(Math.abs(Math.cos(a)), 1.5)), -Math.cos(a) * wide1];
      };
      this.hull = grid(gl, [3, 3], 26, 12, (u, v) => { const q = side(u, v), e = .004, a = side(Math.min(1, u + e), v).map((c, i) => c - side(Math.max(0, u - e), v)[i]), b = side(u, Math.min(1, v + e)).map((c, i) => c - side(u, Math.max(0, v - e))[i]); return [...q, ...norm(cross(b, a))]; });
      this.puffs = { sizes: [4, 2], stride: 6, buf: gl.createBuffer(), n: 0 };

      this.nz = texture(gl, noisePicture(512), 512, 512); this.waves = texture(gl, wavePicture(256), 256, 256);
      this.sand = plain(gl, 128, 128, 128, 255); this.bark = plain(gl, 128, 128, 110, 255); this.none = plain(gl, 0, 0, 0, 255);
      this.shadow = target(gl, small ? 640 : 1024, small ? 640 : 1024);
      this.chime = Array.from({ length: 6 }, (_, i) => ({ a: i / 6 * Math.PI * 2 + .3, len: [.52, .40, .60, .46, .56, .36][i] }));
      this.spin = turnY(-.35);
      this.rays = true;
    }
    material(name, img) { if (img) { this.gl.deleteTexture(this[name]); this[name] = texture(this.gl, img); } }
    size(w, h) {
      if (this.w === w && this.h === h) return;
      this.w = w; this.h = h;
      const lw = Math.max(32, Math.round(w / 5)), lh = Math.max(32, Math.round(h / 5));
      [this.open, this.beams, this.front].forEach((t) => { if (t) { this.gl.deleteTexture(t.t); this.gl.deleteFramebuffer(t.f); } });
      this.open = target(this.gl, lw, lh); this.beams = target(this.gl, lw, lh);
      this.front = target(this.gl, Math.max(32, w >> 1), Math.max(32, h >> 1));
    }

    // The gallery's name as white, slightly blurred letters on black: the shader presses them into the sand
    write(text) {
      if (!text) return;
      const w = 1024, h = 1024, most = 5;
      const c = document.createElement('canvas'); c.width = w; c.height = h;
      const x = c.getContext('2d');
      x.fillStyle = '#000'; x.fillRect(0, 0, w, h); x.fillStyle = x.strokeStyle = '#fff'; x.textAlign = 'center'; x.textBaseline = 'alphabetic'; x.lineJoin = x.lineCap = 'round';
      const font = (s) => { x.font = '600 ' + s + 'px Kanit, "Noto Sans Thai", sans-serif'; };
      // Thai has no spaces between words, so ask the browser where words end when it can tell us
      const words = window.Intl && Intl.Segmenter ? [...new Intl.Segmenter('th', { granularity: 'word' }).segment(text)].map((s) => s.segment) : text.split(/(\s)/);
      let s = 230, lines;
      for (; s > 22; s -= 6) {
        font(s); lines = [''];
        words.forEach((o) => { const l = lines[lines.length - 1]; if (l && x.measureText(l + o).width > w * .88) lines.push(o.trimStart()); else lines[lines.length - 1] = l + o; });
        if (lines.length <= most && lines.length * s * 1.32 < h * .92 && lines.every((l) => x.measureText(l).width < w * .92)) break;
      }
      lines = lines.slice(0, most);
      if ('filter' in x) x.filter = 'blur(7px)';
      const top = (h - lines.length * s * 1.32) / 2 + s * 1.02;
      lines.forEach((l, i) => { x.fillText(l.trim(), w / 2, top + i * s * 1.32); x.lineWidth = s * .035; x.strokeText(l.trim(), w / 2, top + i * s * 1.32); });
      this.words = texture(this.gl, c);
    }

    // Everything a shader may ask for. Each shader takes what it knows
    use(name, s, flat) {
      const { gl } = this, { p, u } = this.p[name];
      gl.useProgram(p);
      const n = (k, v) => { if (u[k]) gl.uniform1f(u[k], v); }, v3 = (k, v) => { if (u[k]) gl.uniform3f(u[k], v[0], v[1], v[2]); }, v4 = (k, v) => { if (u[k]) gl.uniform4f(u[k], v[0], v[1], v[2], v[3]); };
      const tex = (k, slot, t) => { if (u[k]) { gl.activeTexture(gl.TEXTURE0 + slot); gl.bindTexture(gl.TEXTURE_2D, t); gl.uniform1i(u[k], slot); } };
      const m4 = (k, m) => { if (u[k]) gl.uniformMatrix4fv(u[k], false, m); };
      m4('vp', flat === 'shadow' ? s.shadowVp : s.vp); v3('eye', s.eye); v3('sun', s.sun); n('time', s.time); n('mask', flat ? 1 : 0);
      v4('shore', s.shore); v3('shadowAt', s.shadowAt);
      tex('nz', 0, this.nz); if (!flat) tex('shadows', 1, this.shadow.t);
      return { u, n, v3, v4, tex, m4 };
    }
    palms(s, list, flat) {
      const { gl } = this;
      let q = this.use('frond', s, flat);
      list.forEach((t) => { q.v3('crown', t.crown); q.n('big', t.big); q.n('wild', t.wild || 1); q.n('dim', t.dim || 1); q.n('fat', flat ? 1.7 : t.fat || 1); draw(gl, flat ? this.rough : this.crown); });
      q = this.use('trunk', s, flat); q.tex('bark', 2, this.bark);
      list.forEach((t) => { if (!t.foot) return; q.v3('crown', t.crown); q.v3('foot', t.foot); q.n('big', t.big); draw(gl, this.tube); });
    }
    posts(s, flat) {
      const q = this.use('thing', s, flat);
      s.net.forEach(([x, y, z]) => {
        q.n('kind', 3); q.m4('m', times(move(x, y + 2.55, z), size3(.068, 2.7, .068))); draw(this.gl, this.stick);
      });
    }
    cloths(s, flat) {
      const { gl } = this, q = this.use('net', s, flat);
      q.v3('postA', s.net[0]); q.v3('postB', s.net[1]);
      gl.enable(gl.BLEND); gl.blendFunc(flat ? gl.SRC_ALPHA : gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false);
      draw(gl, this.cloth);
      gl.depthMask(true); gl.disable(gl.BLEND);
    }
    // The wind chime: six black tubes under a disc. Every tube is a small pendulum of its own
    bells(s, flat) {
      const { gl } = this, q = this.use('thing', s, flat), t = s.time, w = .6 + .4 * Math.sin(t * .8);
      const swing = (len, ph, much) => [Math.sin(t * 2.4 / Math.sqrt(len) * .62 + ph) * much * w + .02, Math.cos(t * 2.1 / Math.sqrt(len) * .62 + ph * 1.7) * much * w];
      const [ax, az] = swing(2.2, 0, .035);
      const top = chain(move(...s.chime), turnZ(ax), turnX(az));
      q.n('kind', 0);
      const put = (m, sx, sy, sz) => { q.m4('m', times(m, size3(sx, sy, sz))); draw(gl, this.stick); };
      put(times(top, move(0, 1.4, 0)), .0022, 1.4, .0022);
      put(top, .092, .022, .092);
      this.chime.forEach((o, i) => {
        const hang = chain(top, move(Math.cos(o.a) * .070, -.02, Math.sin(o.a) * .070));
        const [bx, bz] = swing(.8 + o.len, i * 1.9, .050);
        const arm = chain(hang, turnZ(bx), turnX(bz));
        put(arm, .0014, .07, .0014);
        put(times(arm, move(0, -.055, 0)), .0125, o.len, .0125);
      });
      const [cx, cz] = swing(1.5, 2.2, .055), clap = chain(top, turnZ(cx), turnX(cz));
      put(clap, .0014, .82, .0014);
      put(times(clap, move(0, -.27, 0)), .044, .022, .044);
      // the sail at the bottom catches the wind and turns
      put(chain(clap, move(0, -.80, 0), turnY(Math.sin(t * .9) * .9), move(0, -.045, .004), turnX(Math.PI / 2)), .040, .008, .058);
    }

    // Everything that makes the beach lively: boats, jet skis, a parasail, parasols, buoys, a coconut
    life(s, flat) {
      const { gl } = this, q = this.use('thing', s, flat), t = s.time;
      const RED = [.78, .045, .03], WHITE = [.90, .88, .84], YELLOW = [.98, .60, .03], BLUE = [.02, .16, .62], WOOD = [.30, .13, .05], DARK = [.025, .028, .035], SKIN = [.52, .28, .17], TEAL = [.02, .42, .46], PINK = [.85, .10, .28];
      const put = (shape, m, kind, a, b) => { q.n('kind', kind); q.v3('paint', a); q.v3('paint2', b || a); q.m4('m', m); draw(gl, this[shape]); };

      // a parasol, two beds and a surfboard in the sand
      s.parasols.forEach(([x, z, a, b], i) => {
        const y = groundAt(x, z), base = chain(move(x, y, z), turnY(.5 + i * 1.3), turnZ(.13 + .012 * Math.sin(t * 1.3 + i)));
        put('stick', chain(base, move(0, 2.15, 0), size3(.022, 2.3, .022)), 5, WHITE);
        put('shade', chain(base, move(0, 1.72, 0), size3(1.12, .46, 1.12)), 6, a, b);
        [-1, 1].forEach((d) => {
          const bed = chain(move(x + d * .62, y, z + .35), turnY(-.12 * d));
          put('box', chain(bed, move(0, .26, 0), size3(.58, .05, 1.35)), 5, WHITE);
          put('box', chain(bed, move(0, .47, .83), turnX(-.85), size3(.58, .05, .62)), 5, d > 0 ? a : WHITE);
          put('box', chain(bed, move(0, .12, 0), size3(.50, .22, 1.1)), 5, WOOD);
        });
        put('bead', chain(move(x - 1.75, y + .72, z - .1), turnZ(.14), size3(.24, 1.02, .035)), 5, i ? YELLOW : TEAL);
      });
      if (flat) return;

      put('bead', chain(move(...s.nut), turnZ(.5), size3(.105, .092, .095)), 7, [.33, .19, .09]);
      // the rope of buoys around the swimming area
      for (let i = 0; i < 9; i++) { const x = -10.5 + i * 2.6; put('bead', chain(move(x, -.56 + .05 * Math.sin(t * 1.5 + i * 1.7), -23 + .35 * Math.sin(i * 2.1)), size3(.15, .15, .15)), 5, i % 2 ? WHITE : [.95, .22, .02]); }

      // the longtail boat, rocking on the waves, with ribbons at its nose for good luck
      const boat = chain(move(s.boat[0], -.52 + .05 * Math.sin(t * 1.1), s.boat[1]), turnY(s.boat[2]), turnX(.045 * Math.sin(t * .9)), turnZ(.018 * Math.sin(t * 1.1 + 1)));
      put('hull', boat, 8, WOOD, TEAL);
      put('box', chain(boat, move(-.35, .30, 0), size3(5.2, .05, 1.0)), 5, [.42, .24, .12]);
      for (let i = 0; i < 6; i++) put('stick', chain(boat, move(-2.1 + Math.floor(i / 2) * 1.35, 1.72, i % 2 ? .46 : -.46), size3(.022, 1.4, .022)), 5, WOOD);
      put('bead', chain(boat, move(-.75, 1.72, 0), size3(1.72, .15, .66)), 5, [.86, .80, .66]);
      put('box', chain(boat, move(-.75, 1.69, .655), size3(2.9, .13, .02)), 5, BLUE);
      put('box', chain(boat, move(-3.25, .78, 0), size3(.62, .38, .36)), 5, DARK);
      put('stick', chain(boat, move(-3.4, .72, 0), turnZ(-1.32), size3(.03, 2.5, .03)), 5, DARK);
      [PINK, YELLOW, [.05, .50, .14]].forEach((c, i) => {
        put('bead', chain(boat, move(3.66 + i * .085, 1.28 + i * .20, 0), turnZ(-.5), size3(.10, .10, .17)), 5, c);
        put('box', chain(boat, move(3.80 + i * .07, 1.02 + i * .12, .10), turnZ(.12 * Math.sin(t * 3 + i)), size3(.05, .62, .02)), 5, c);
      });

      // two jet skis with riders
      s.jets.forEach((j, i) => {
        const bump = Math.sin(t * 6.5 + i * 2), m = chain(move(j[0], -.38 + .07 * bump, j[1]), turnY(j[2] > 0 ? 0 : Math.PI), turnZ(.13 + .05 * bump), turnX(.10 * Math.sin(t * 1.3 + i)), size3(1.12, 1.12, 1.12));
        const paint = i ? YELLOW : RED, vest = i ? PINK : [.95, .30, .02];
        put('bead', chain(m, size3(1.45, .30, .50)), 5, WHITE);
        put('bead', chain(m, move(.28, .20, 0), size3(1.08, .27, .40)), 5, paint);
        put('bead', chain(m, move(-.52, .44, 0), size3(.62, .15, .20)), 5, DARK);
        put('bead', chain(m, move(.42, .52, 0), turnZ(.75), size3(.34, .12, .17)), 5, paint);
        put('stick', chain(m, move(.28, .74, .34), turnX(-Math.PI / 2), size3(.022, .68, .022)), 5, DARK);
        [-1, 1].forEach((d) => {
          put('bead', chain(m, move(-.22, .56, .20 * d), turnZ(-.30), size3(.30, .10, .10)), 5, i ? TEAL : BLUE);            // thigh
          put('bead', chain(m, move(-.02, .30, .27 * d), turnZ(.35), size3(.085, .26, .085)), 5, SKIN);                          // lower leg
          put('stick', chain(m, move(-.28, 1.18, .19 * d), turnZ(.92), size3(.040, .68, .040)), 5, SKIN);                      // arm
        });
        put('bead', chain(m, move(-.36, .94, 0), turnZ(-.20), size3(.165, .36, .215)), 5, vest);
        put('bead', chain(m, move(-.24, 1.40, 0), size3(.115, .140, .110)), 5, SKIN);
        put('bead', chain(m, move(-.262, 1.455, 0), size3(.122, .115, .118)), 5, i ? [.09, .045, .02] : DARK);
      });

      // a parasail far out, pulled by a small white boat
      const [px1, py1, pz1] = s.sail, sway = .10 * Math.sin(t * .7);
      const wing = chain(move(px1, py1, pz1), turnZ(sway), turnX(.35));
      put('shade', chain(wing, size3(3.6, 2.5, 3.6)), 6, RED, YELLOW);
      [-1, 1].forEach((d) => put('stick', chain(wing, move(2.6 * d, .1, 0), turnZ(-.52 * d), size3(.03, 5.0, .03)), 5, DARK));
      put('bead', chain(wing, move(0, -4.55, 0), size3(.20, .52, .20)), 5, BLUE); put('bead', chain(wing, move(0, -3.88, 0), size3(.15, .18, .15)), 5, SKIN);
      put('bead', chain(move(px1 + 12, -.2, pz1 - 4), size3(2.6, .55, .9)), 5, WHITE); put('box', chain(move(px1 + 11.6, .55, pz1 - 4), size3(1.5, .7, 1.1)), 5, BLUE);
    }
    // Drops fly up behind a jet ski, spread out and fall
    spray(s) {
      const { gl } = this, p = [], t = s.time;
      s.jets.forEach(([x, z, d], i) => {
        for (let k = 0; k < (small ? 34 : 54); k++) {
          const a = (t * 1.25 + fixed(k, 71 + i)) % 1, tail = k % 3, r1 = fixed(k, 73), r2 = fixed(k, 74) - .5;
          const up = tail ? 1.9 + 1.7 * r1 : 3.4 + 1.6 * r1, back = tail ? .6 + a * 3.2 : 1.5 + a * 4.6;
          const q = [x - d * (back - (tail ? .9 : 0)), -.45 + up * a - 4.3 * a * a, z + (tail ? Math.sign(r2) * (.35 + a * 1.9 * (.5 + r1)) : r2 * 1.3 * a), Math.pow(1 - a, 1.2) * Math.min(1, a * 9)];
          [[-1, -1], [1, -1], [-1, 1], [-1, 1], [1, -1], [1, 1]].forEach((c) => p.push(...q, ...c));
        }
      });
      this.puffs.n = p.length / 6;
      gl.bindBuffer(gl.ARRAY_BUFFER, this.puffs.buf); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(p), gl.DYNAMIC_DRAW);
      const q = this.use('spray', s); q.v3('right', s.right); q.v3('up', s.up);
      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false);
      draw(gl, this.puffs);
      gl.depthMask(true); gl.disable(gl.BLEND);
    }

    draw(s) {
      const { gl, w, h } = this;
      gl.disable(gl.BLEND); gl.disable(gl.CULL_FACE); gl.disable(gl.DEPTH_TEST); gl.depthMask(true);
      // --- 1. shadows, seen from the sun
      gl.clearColor(1, 1, 1, 1);
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.shadow.f); gl.viewport(0, 0, this.shadow.w, this.shadow.h);
      gl.clear(gl.COLOR_BUFFER_BIT);
      this.palms(s, s.casters, 'shadow');
      if (s.near) { this.posts(s, 'shadow'); this.life(s, 'shadow'); this.cloths(s, 'shadow'); }

      // --- 2. what stands between us and the sun? Blurred outwards, that becomes rays of light
      const rays = this.rays && s.sunSeen > .01;
      if (rays) {
        gl.bindFramebuffer(gl.FRAMEBUFFER, this.open.f); gl.viewport(0, 0, this.open.w, this.open.h);
        let q = this.use('glow', s); gl.uniform2f(q.u.at, s.sunAt[0], s.sunAt[1]); q.n('wide', w / h); draw(gl, this.full);
        this.palms(s, s.trees.concat(s.leaves), 'light');
        if (s.showChime) this.bells(s, 'light');
        if (s.near) this.posts(s, 'light');
        gl.bindFramebuffer(gl.FRAMEBUFFER, this.beams.f);
        q = this.use('rays', s); q.tex('tex', 1, this.open.t); gl.uniform2f(q.u.at, s.sunAt[0], s.sunAt[1]); draw(gl, this.full);
      }

      // --- 3. the picture itself, near things first
      gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, w, h);
      gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.clear(gl.DEPTH_BUFFER_BIT);
      if (s.near) {
        const q = this.use('ball', s);
        q.m4('m', chain(move(...s.ball), this.spin, size3(BALL_R, BALL_R, BALL_R)));
        q.n('low', s.ball[1] - BALL_R); draw(gl, this.round);
        this.posts(s);
        this.life(s);
      }
      this.palms(s, s.trees);
      let q = this.use('land', s);
      q.tex('sandMap', 2, this.sand); q.tex('waves', 3, this.waves); q.tex('words', 4, this.words || this.none);
      q.n('hasWords', this.words && s.wordsAt ? 1 : 0); q.v4('wordsAt', s.wordsAt || [0, 0, 1, 1]); q.v4('ball', [...s.ball, BALL_R]); q.v4('nut', [...s.nut, .095]); q.v4('jetA', s.jets[0]); q.v4('jetB', s.jets[1]);
      draw(gl, this.land);
      q = this.use('sky', s); q.v3('R', s.right); q.v3('U', s.up); q.v3('F', s.fwd); gl.uniform2f(q.u.lens, s.lens[0], s.lens[1]); draw(gl, this.full);
      if (s.near) this.spray(s);
      if (s.gulls) {
        q = this.use('gull', s);
        s.gulls.forEach((g) => { q.v3('at', g.at); q.v4('fly', g.fly); draw(gl, this.bird); });
      }
      if (s.near) this.cloths(s);                                        // the net last: birds, boats and sky are all behind it

      // --- 4. things close to the lens are out of focus: draw them apart, blur them, and lay them over the sharp beach
      gl.disable(gl.DEPTH_TEST);
      const soft = (away, paint) => {
        gl.bindFramebuffer(gl.FRAMEBUFFER, this.front.f); gl.viewport(0, 0, this.front.w, this.front.h);
        gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
        paint();
        gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, w, h);
        gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
        // how large is the disc? opening of the lens (55 mm / 1.8 = 30 mm) and how far from the sharp distance (12 m)
        const r = Math.max(.0006, .0305 * Math.abs(1 / Math.max(away, .5) - 1 / 12) / (4 * s.lens[1]));
        const b = this.use('blur', s); b.tex('tex', 1, this.front.t); gl.uniform2f(b.u.size, r * h / w, r); draw(gl, this.full);
        gl.disable(gl.BLEND);
      };
      if (s.leaves.length) soft(3.6, () => this.palms(s, s.leaves));
      if (s.veil) { const l = this.use('veil', s); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); l.n('wide', w / h); draw(gl, this.full); gl.disable(gl.BLEND); }
      if (s.showChime) soft(s.eye[2] - s.chime[2], () => this.bells(s));

      // --- 5. light on the lens
      gl.enable(gl.BLEND);
      if (rays) {
        q = this.use('lens', s); gl.blendFunc(gl.ONE, gl.ONE);
        q.tex('rays', 1, this.beams.t); q.tex('open', 2, this.open.t); gl.uniform2f(q.u.at, s.sunAt[0], s.sunAt[1]); q.n('wide', w / h); q.n('much', s.sunSeen); draw(gl, this.full);
      }
      gl.disable(gl.BLEND);
    }
  }

  // ============================================================
  //  THE CAMERA
  // ============================================================
  const LENGTH = 7;                                      // the whole intro, in seconds
  const CUT = [2.2, 4.1];                                // hard cuts: scene 1 | scene 2 | scene 3
  const DOLLY = [4.0, 5.5];                              // in scene 3 the camera comes down to the ball
  const PHOTOS = 5.70;                                   // the photos start to slide in
  const seen = (wide) => (wide > 1 ? .53 : .7265);       // how much the lens sees upwards. Wide screens get a longer lens, or round things at the side look like eggs

  // A place for the camera: where it is, and where it looks (yaw = left/right, pitch = up/down, roll = tilt, in radians), and the lens
  const between = (a, b, k) => a.map((v, i) => mix(v, b[i], k));

  function sceneOne(t, wide) {
    const up = mix(5.4, 4.2, smooth(-.5, CUT[0] + .6, t)) * (wide > 1 ? 1.12 : 1);
    return [-24.3 - t * .30, up - .5, SHORE - coast(-24.6) + .42 + (wide > 1 ? .4 : 0), -Math.PI / 2, -1.33, .015 * Math.sin(t), seen(wide)];
  }
  // 55 mm on a full frame camera: 36 mm of picture held upright, 24 mm held sideways
  const LONG = (wide) => (wide > 1 ? 12 : 18) / 55;
  const sceneTwo = (t, wide) => { const k = t - CUT[0]; return [-.16 + k * .015, 1.48 + .008 * Math.sin(k * 2.1), 2.75 - k * .06, wide > 1 ? -.13 : -.122, (wide > 1 ? -.028 : .080) + .003 * Math.sin(k * 1.7), 0, LONG(wide)]; };
  function sceneThree(wide) { return [0, groundAt(0, 0) + .212, 0, wide > 1 ? .04 : 0, wide > 1 ? .215 : .315, 0, seen(wide)]; }
  // the same spot, but the lens points lower: now the ball and the net are above the photos
  function pageTop(wide) { return [0, groundAt(0, 0) + .235, .05, wide > 1 ? .04 : 0, wide > 1 ? -.045 : -.02, 0, seen(wide)]; }

  function introCamera(t, wide) {
    if (t < CUT[0]) return sceneOne(t, wide);
    if (t < CUT[1]) return sceneTwo(t, wide);
    const k = smooth(DOLLY[0], DOLLY[1], t), b = sceneThree(wide), high = b.slice();
    high[1] += 1.15; high[2] += .95; high[4] -= .20; high[5] = .02;       // starts higher and further back
    const c = between(high, b, k);
    return between(c, pageTop(wide), smooth(PHOTOS - .1, LENGTH - .1, t));
  }

  let stay = 0;                                          // 0 = looking at the net, 1 = looking down at the sand
  function pageCamera(wide) {
    const h = innerHeight, y = Math.max(0, scrollY);
    stay = smooth(.05, 1, y / (h * .95));
    const metres = 2 * seen(wide) * 2.3 / h;                   // one pixel on the screen is this much sand
    const top = pageTop(wide), down = [0, 1.75, 1.6 + y * metres * .55, 0, -1.50, 0, seen(wide)];
    return between(top, down, stay);
  }

  // ============================================================
  //  PUTTING IT TOGETHER
  // ============================================================
  let running = false, canvas = null, gl = null, beach = null, head = null;
  let introTime = -1, playing = false, finish = null, ready = false;
  let last = 0, clock = 0, scale = 1, frames = 0, slowOnes = 0, stuck = 0, lag = 0, drawnAt = '', rest = 0, lazy = false;
  let watcher = null, bounce = null, warm = 0;

  const START = 34.0;                                    // the sea starts at a moment when a wave is about to run up

  function measure() {
    const w = Math.max(1, Math.round(canvas.clientWidth * scale)), h = Math.max(1, Math.round(canvas.clientHeight * scale));
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    beach.size(w, h);
  }

  // Collects where everything is in this moment
  function moment(t) {
    const wide = canvas.width / canvas.height, intro = t >= 0;
    const cam = intro ? introCamera(t, wide) : pageCamera(wide);
    const one = intro && t < CUT[0], two = intro && !one && t < CUT[1];
    const [x, y, z, yaw, pitch, roll, zoom] = cam;
    // nobody holds a camera perfectly still
    const hand = (one ? .3 : .55) * (zoom < .5 ? .7 : 1), ya = yaw + Math.sin(clock * .9) * .0045 * hand, pi = pitch + Math.sin(clock * 1.27 + 1) * .0040 * hand;
    const fwd = [Math.sin(ya) * Math.cos(pi), Math.sin(pi), -Math.cos(ya) * Math.cos(pi)];
    const flat = [Math.cos(ya), 0, Math.sin(ya)], high = cross(flat, fwd);
    const right = flat.map((v, i) => v * Math.cos(roll) + high[i] * Math.sin(roll)), up = cross(right, fwd);
    const lens = [zoom * wide, zoom], eye = [x, y, z], near = .035, end = 700;
    const project = [1 / lens[0], 0, 0, 0, 0, 1 / lens[1], 0, 0, 0, 0, -(end + near) / (end - near), -1, 0, 0, -2 * end * near / (end - near), 0];
    const look = [right[0], up[0], -fwd[0], 0, right[1], up[1], -fwd[1], 0, right[2], up[2], -fwd[2], 0, -dot(right, eye), -dot(up, eye), dot(fwd, eye), 1];
    const vp = times(project, look);

    // nine in the morning: the sun stands over the sea, on the right
    const side = wide > 1 ? .40 : .235, tall = wide > 1 ? .66 : .80;
    const sun = norm([Math.sin(side) * Math.cos(tall), Math.sin(tall), -Math.cos(side) * Math.cos(tall)]);
    const f = dot(sun, fwd), sunAt = [dot(sun, right) / Math.max(f, .01) / lens[0], dot(sun, up) / Math.max(f, .01) / lens[1]];
    const sunSeen = one ? 0 : smooth(.15, .5, f) * smooth(2.4, 1.2, Math.max(Math.abs(sunAt[0]), Math.abs(sunAt[1])));

    // --- the trees
    const beside = wide > 1 ? -1.6 : 0;
    // scene 2 looks out from under two crowns, close and out of focus, in the upper corners
    const mine = wide > 1 ? [[1.30, 2.72, -1.0, .66], [-2.25, 2.80, -.9, .62]] : [[.72, 3.22, -1.0, .60], [-1.52, 3.42, -.8, .52]];
    const left = { crown: [-2.05 + beside, 4.55, -3.9], foot: [-2.05 + beside * 1.15, -.15, -3.3], big: 1.62 };       // scene 3, on the left
    const trees = [left], leaves = [], page = !intro;
    if (two) leaves.push(...mine.map(([cx, cy, cz, big]) => ({ crown: [cx, cy, cz], big, dim: .40, fat: 2.3 })));
    if (wide > 1 && stay < .9) trees.push({ crown: [-10.5, 5.9, -8.2], foot: [-9.4, -.3, -8.5], big: 1.75 }, { crown: [-16.5, 6.6, -10.8], foot: [-15.3, -.4, -10.6], big: 1.9 });
    // trees that are never seen, only their shadow
    const casters = one ? [{ crown: [-27.4, 4.6, SHORE - .9], big: 1.45, wild: 1.3 }, { crown: [-20.9, 5.0, SHORE + .1], big: 1.5, wild: 1.3 }]
      : [left, { crown: [2.05, 4.6, -3.7], big: 1.5, wild: 1.2 }, { crown: [wide > 1 ? -1.6 : -.35, 4.4, -1.55], big: 1.35, wild: 1.2 }, { crown: [wide > 1 ? 5.6 : 3.6, 4.9, -6.6], big: 1.4, wild: 1.2 }];
    // further down the page the shade walks along with the customer, so there are always leaves moving on the sand
    if (stay > .3) casters.splice(1, 3, { crown: [mix(2.05, 1.6, stay), 4.6, z - 3.9], big: 1.5, wild: 1.2 }, { crown: [-1.9, 4.7, z - 6.4], big: 1.45, wild: 1.2 });
    const at = one ? [-24.6, SHORE + 2] : stay > .3 ? [0, z - .4] : [0, mix(-1.4, -2.2, smooth(DOLLY[0], DOLLY[1], intro ? t : 9))], ex = one ? 7 : wide > 1 ? 7.5 : 5.2;
    const k = sun[0] / sun[1], l = sun[2] / sun[1];
    const shadowVp = [1 / ex, 0, 0, 0, -k / ex, -l / ex, 0, 0, 0, 1 / ex, 0, 0, -at[0] / ex, -at[1] / ex, 0, 1];

    // --- the ball rolls in during the dolly and comes to rest. A tap makes it jump
    const rest = wide > 1 ? [.31, -.76] : [.118, -.445], still = intro ? smooth(DOLLY[0], DOLLY[1] + .1, t) : 1, roll2 = (1 - still) * 1.5;
    const bx = rest[0] + roll2, bz = rest[1] - roll2 * .42;
    let hop = 0, extra = 0;
    if (bounce !== null) {
      const b = clock - bounce, one1 = .62, two = one1 + .36, three = two + .2;
      const arc = (from, len, high1) => { const q = (b - from) / len; return q > 0 && q < 1 ? 4 * q * (1 - q) * high1 : 0; };
      hop = arc(0, one1, .34) + arc(one1, .36, .10) + arc(two, .2, .028); extra = smooth(0, three, b) * Math.PI * 2;
      if (b > three) bounce = null;
    }
    const ball = [bx, groundAt(bx, bz) + BALL_R - .012 + hop, bz];
    beach.spin = chain(turnZ(-(bx - rest[0]) / BALL_R), turnX(-extra), turnY(.42), turnX(-.34), turnZ(Math.PI + .30));

    // --- the net, and the sea. At the end of a long page the sea comes from the other side: the page ends at the water
    const far = wide > 1 ? [5.9, -10.8] : [3.95, -12.3], a = wide > 1 ? [-1.15, -4.7] : [-.72, -4.2];
    const net = [a, far].map(([nx, nz]) => [nx, groundAt(nx, nz), nz]);
    let shore = [SHORE, 1, 0, 0];
    const total = document.documentElement.scrollHeight - innerHeight;
    if (page && stay >= 1 && total > innerHeight * 2.6) shore = [z - .62 + (total - scrollY) * 2 * seen(wide) * 2.3 / innerHeight * .55, -1, 0, 0];
    if (one) shore[2] = .145 * smooth(1.0, CUT[0] + .1, t) - .05 * (1 - smooth(-.2, .9, t));

    const gulls = one || stay > .9 ? null : Array.from({ length: small ? 5 : 7 }, (_, i) => {
      const q = clock * .055 * mix(.8, 1.2, fixed(i, 61)) + fixed(i, 62) * 1.7 + i * .13, u = ((q % 1.7) + 1.7) % 1.7 - .35;
      const flap = Math.sin(clock * mix(6, 8, fixed(i, 63)) + i) * smooth(-.2, .5, Math.sin(clock * .7 + i * 2)), w = wide > 1 ? 24 : 11;
      return { at: [mix(-w, w, u) + Math.sin(clock * .5 + i) * .3, 7.5 + fixed(i, 64) * 7.5 + Math.sin(clock * .8 + i * 3) * .3, -20 - fixed(i, 65) * 12], fly: [-.75 + .5 * fixed(i, 67), flap, mix(1.2, 1.7, fixed(i, 66)), Math.sin(clock * .6 + i) * .30] };
    });
    // jet skis cross the bay from both sides. In the film they are timed to pass in scene 2 and in scene 3
    const lap = (v, from) => ((from + v * (clock - START)) % 76 + 76 * 3) % 76 - 38;
    const jets = [[lap(6.2, 14.4), -26, 1, 0], [-lap(6.6, 1.7), -37, -1, 0]];
    const wordsWide = wide > 1 ? 2.9 : 1.42;
    return {
      time: clock, eye, right, up, fwd, lens, vp, sun, sunAt, sunSeen, shore, trees, leaves, casters, shadowVp, shadowAt: [at[0], at[1], ex], net, ball, gulls,
      near: !one && stay < .95, showChime: two, veil: two, chime: wide > 1 ? [-.70, 1.72, 1.02] : [-.462, 1.93, 1.10],
      jets, nut: [-.60, groundAt(-.60, -2.5) + .075, -2.5], boat: wide > 1 ? [-7.5, -33, .30] : [-4.3, -33, .30], sail: [mix(-9, 9, .5 + .5 * Math.sin(clock * .045 - 1.9)), 11.5, -62],
      parasols: [[-2.75, -10.4, [.86, .06, .04], [.92, .90, .86]], [8.4, -9.4, [.03, .22, .72], [.92, .90, .86]]],
      wordsAt: one ? [wide > 1 ? -25.0 : -24.75, SHORE - coast(-24.6) + (wide > 1 ? 3.0 : 1.22), wordsWide, wordsWide] : null,
    };
  }

  function frame(now) {
    if (running !== true) return;
    requestAnimationFrame(frame);
    try { tick(now); } catch (e) { giveUp(e); }                         // a drawing problem must never block the photos
  }
  function tick(now) {
    let raw = Math.max(0, now - last) / 1000;
    if (now - last < 11) return;                                        // some screens ask for 120 pictures a second. 60 look the same and keep the phone cool
    if (raw > 3) raw = 0;                                               // the page was asleep in another tab
    last = now;
    if (!ready) return;                                                 // textures are still on their way
    const dt = Math.min(raw, .05);

    if (playing) {
      if (introTime >= 0) introTime += raw;                             // real time, so it is 7 seconds on every phone
      else if (++warm > 2) introTime = 0;                               // two hidden frames first: the graphics chip is warming up
      clock = START + Math.max(0, introTime);
      // struggling? Fewer pixels, then no rays. Far too slow even then: go straight to the photos
      lag = raw > .2 ? lag + 1 : 0;
      if (lag > 1) { scale = Math.max(.45, scale * .62); beach.rays = false; }
      else if (raw > .040 && raw <= .2 && introTime > .3) scale = Math.max(Math.min(1, scale), scale * .94);      // never so few that you can see them
      stuck = raw > .4 && scale <= .46 ? stuck + 1 : 0;
      if (stuck > 3) { endIntro(); return; }
      document.body.classList.toggle('th-open', introTime > CUT[1]);              // the film bars open for scene 3
      if (introTime >= PHOTOS) enter();
      if (introTime >= LENGTH) endIntro();
    } else {
      clock += dt;
      // --- nothing to see behind a window or the photo viewer: rest
      if (document.hidden || !$('dlModal').hidden || !$('sendModal').hidden || !$('guide').hidden || !$('lightbox').hidden) return;
      const place = canvas.clientWidth + '|' + canvas.clientHeight + '|' + Math.round(scrollY);
      if (calm && drawnAt === place) return;                            // "reduce motion": one still picture
      // Standing still, 30 pictures a second are enough for waves and leaves. That keeps the phone cool
      const moved = drawnAt !== place; drawnAt = place;
      rest = moved || bounce !== null ? 0 : rest + 1;
      if (rest % (lazy ? 3 : 2) && (lazy || raw < .024)) return;
      if (calm) clock = START + 9;
      // --- is this phone keeping up? If not, draw less
      frames++; if (raw > .040) slowOnes++;                             // 33 ms is normal: phones that save power draw 30 pictures a second
      if (frames >= 60) {
        if (slowOnes > 36) { if (scale > 1.2) scale = Math.max(1.2, scale * .85); else if (!lazy) lazy = true; else if (beach.rays) beach.rays = false; else scale = Math.max(.9, scale * .9); }
        frames = slowOnes = 0;
      }
    }
    measure();
    beach.draw(moment(playing ? Math.max(0, introTime) : -1));
  }

  // The photos slide in: one after another, from the right, the way a ball boy slides a ball along the sand
  function enter() {
    const b = document.body;
    if (!b.classList.contains('th-dark')) return;
    b.classList.remove('th-dark');
    if (canvas) canvas.classList.remove('intro');
    let n = 0;
    document.querySelectorAll('.spread .tile').forEach((tile) => {
      const r = tile.getBoundingClientRect();
      if (r.top > innerHeight * 1.15 || n > 23) return;
      const s = tile.style, row = Math.round(r.top / 60) % 2 ? -1 : 1;
      s.setProperty('--dx', Math.round((innerWidth * 1.15) * row) + 'px');
      s.setProperty('--dr', ((fixed(n, 301) * 9 + 5) * row).toFixed(1) + 'deg');
      s.setProperty('--dd', (n * .085).toFixed(3) + 's');
      tile.classList.add('dealt'); n++;
    });
    b.classList.add('th-enter');
    if ($('btnIntroSkip')) $('btnIntroSkip').remove();
    setTimeout(() => { b.classList.remove('th-enter'); document.querySelectorAll('.tile.dealt').forEach((t) => t.classList.remove('dealt')); }, 3800);
  }
  function endIntro() {
    playing = false; introTime = -1;
    if (canvas) canvas.classList.remove('intro');
    document.body.classList.remove('th-lock');
    enter();
    if (beach && beach.words) { gl.deleteTexture(beach.words); beach.words = null; }
    scale = Math.min(window.devicePixelRatio || 1, 1.5); if (beach) beach.rays = true;      // a slow moment in the film must not make the page blurry
    frames = slowOnes = 0;
    if (finish) { finish(); finish = null; }
  }
  // No graphics chip, or it stopped working: keep the page, drop the drawing. The still beach from the CSS stays
  function giveUp(e) {
    if (e) console.warn('Beach: drawing stopped,', e && e.message);
    running = 'still';
    if (canvas) canvas.remove();
    canvas = null; beach = null;
    endIntro();
  }
  function loadPicture(url) {
    return new Promise((ok) => { const img = new Image(); img.onload = () => ok(img); img.onerror = () => ok(null); img.src = url; });
  }

  let materials = null;
  const theme = {
    // waiting = keep the page hidden, the intro is coming
    start(waiting) {
      if (!running) {
        running = true;
        document.body.classList.add('th-beach');
        // studio name and language move to the top of the page, the buttons stay in the dock at the bottom
        head = document.createElement('div'); head.className = 'th-head';
        head.append($('brand'), $('langSwitch'));
        document.body.prepend(head);
        canvas = document.createElement('canvas'); canvas.className = 'th-scene'; canvas.setAttribute('aria-hidden', 'true');
        document.body.prepend(canvas);
        canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); if (running === true) giveUp(new Error('graphics lost')); });
        try {
          gl = canvas.getContext('webgl', { alpha: false, antialias: true, depth: true, powerPreference: 'high-performance' });
          if (!gl || gl.isContextLost()) throw new Error('no graphics chip');
          inputsOn = 0;
          scale = Math.min(window.devicePixelRatio || 1, small ? 1.4 : 1.5);
          beach = new Beach(gl);
          clock = START + 9;
          const mine = beach;
          materials = Promise.all(['sand', 'bark'].map((n) => loadPicture('beach-' + n + '.jpg').then((img) => { if (beach === mine) mine.material(n, img); })));
          last = performance.now();
          requestAnimationFrame(frame);
        } catch (e) { giveUp(e); }
      }
      const dark = !!(waiting && !calm && beach);
      playing = dark; ready = !dark && !!beach;
      document.body.classList.toggle('th-dark', dark);
      document.body.classList.toggle('th-lock', dark);
      if (canvas) canvas.classList.toggle('intro', dark);
    },

    async intro({ title, skip }) {
      if (!playing) { endIntro(); return; }
      const done = new Promise((ok) => { finish = ok; });
      const b = document.createElement('button');
      b.id = 'btnIntroSkip'; b.type = 'button'; b.className = 'th-skip'; b.textContent = skip;
      b.addEventListener('click', endIntro);
      document.body.append(b);
      const esc = (e) => { if (e.key === 'Escape') endIntro(); };
      document.addEventListener('keydown', esc);
      done.then(() => document.removeEventListener('keydown', esc));
      // Start when sand and letters are there. A slow connection waits at most 2.5 s
      const letters = document.fonts ? Promise.all([document.fonts.load('600 40px Kanit', title + 'A'), document.fonts.load('600 40px Kanit', 'ก')]).catch(() => {}) : null;
      await Promise.race([Promise.all([materials, letters]), new Promise((ok) => setTimeout(ok, 2500))]);
      if (beach && playing) { try { beach.write(title); } catch (_) {} }
      last = performance.now(); warm = 0;
      ready = true;
      return done;
    },

    // Every new row of photos: slides into place when it reaches the screen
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
      if (playing) endIntro();
      running = false; beach = null;
      if ($('btnIntroSkip')) $('btnIntroSkip').remove();
      if (canvas) { canvas.remove(); canvas = null; }
      if (head) { $('topbar').prepend($('brand')); $('topbar').querySelector('.bar-right').append($('langSwitch')); head.remove(); head = null; }
      document.body.classList.remove('th-beach', 'th-dark', 'th-lock', 'th-enter', 'th-open');
    },
  };

  // A tapped heart serves a small ball into the Favorites button, and the number there jumps
  const BALL = '<svg viewBox="0 0 40 40" aria-hidden="true"><circle cx="20" cy="20" r="19" fill="#fff"/><path d="M3 12c10-3 24-2 35 6M1 20c11-4 25-3 37 5M12 38c1-9 5-17 12-22M27 38c1-6 3-11 8-15" fill="none" stroke="#8fa3b3" stroke-width="1.5"/><circle cx="20" cy="20" r="19" fill="none" stroke="#5f7688" stroke-width="1.6"/></svg>';
  document.addEventListener('click', (e) => {
    if (running !== true && running !== 'still') return;
    const b = e.target.closest && e.target.closest('.fav, #lbFav');
    if (b) {
      if (calm || !b.classList.contains('on') || !b.animate) return;
      const r = b.getBoundingClientRect(), goal = $('lightbox').hidden ? $('favCount') : b, g = goal.getBoundingClientRect();
      const x = r.left + r.width / 2, y = r.top + r.height / 2, x2 = goal === b ? x : g.left + g.width / 2, y2 = goal === b ? y : g.top + g.height / 2;
      const ball = document.createElement('span'); ball.className = 'th-ball'; ball.innerHTML = BALL; document.body.append(ball);
      const high = Math.min(y, y2) - 110, steps = 14;
      const path = Array.from({ length: steps + 1 }, (_, i) => { const k = i / steps, a = (1 - k) * (1 - k), m = 2 * k * (1 - k), c = k * k; return { transform: `translate(${a * x + m * (x + x2) / 2 + c * x2}px, ${a * y + m * high + c * y2}px) rotate(${k * 540}deg) scale(${1 - .35 * k})` }; });
      ball.animate(path, { duration: 720, easing: 'cubic-bezier(.35, .1, .65, .95)' }).onfinish = () => {
        ball.remove();
        goal.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.7)', offset: .25 }, { transform: 'scale(1)' }], { duration: 520, easing: 'cubic-bezier(.16, 1, .3, 1)' });
      };
      return;
    }
    // A tap on the big ball: it jumps
    if (!canvas || !beach || playing || calm || stay > .3 || bounce !== null || (e.target.closest && e.target.closest('a, button, input, .tile, .modal'))) return;
    const s = moment(-1), v = s.ball.map((c, i) => c - s.eye[i]), f = dot(v, s.fwd);
    const bx = (dot(v, s.right) / f / s.lens[0] * .5 + .5) * innerWidth, by = (.5 - dot(v, s.up) / f / s.lens[1] * .5) * canvas.clientHeight, size = BALL_R / f / s.lens[1] * .5 * canvas.clientHeight;
    if (Math.hypot(e.clientX - bx, e.clientY - by) < size * 1.1) bounce = clock;
  });

  window.GalleryThemes = window.GalleryThemes || {};
  window.GalleryThemes.beach = theme;
})();
