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
  // Can the camera see this thing at all? Asks for the ball around it. Things outside the picture are not drawn
  function inside(thing, m, s) {
    if (!thing.far) return true;
    const [x, y, z] = [0, 1, 2].map((i) => m[i] * thing.middle[0] + m[i + 4] * thing.middle[1] + m[i + 8] * thing.middle[2] + m[i + 12]), v = s.vp, r = thing.far * Math.hypot(m[0], m[1], m[2]);
    const deepIn = v[3] * x + v[7] * y + v[11] * z + v[15], room = [0, 1].map((i) => deepIn + r * Math.hypot(1, 1 / s.lens[i]));
    return deepIn > -r && Math.abs(v[0] * x + v[4] * y + v[8] * z + v[12]) < room[0] && Math.abs(v[1] * x + v[5] * y + v[9] * z + v[13]) < room[1];
  }
  // Gives an invisible picture a sense of depth, so near things cover far things
  function deep(gl, t) {
    t.d = gl.createRenderbuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, t.f); gl.bindRenderbuffer(gl.RENDERBUFFER, t.d);
    gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT16, t.w, t.h); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, t.d); gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return t;
  }
  // A small model maker: curved nets (skin) and round sticks from A to B (limb), each with its own color [red, green, blue, how shiny].
  // Everything together becomes ONE shape: a jet ski with its rider is one order for the graphics chip instead of thirty
  const curve = (points) => {                            // a soft line through a few points: curve([[0, 1], [1, 3]])(.5) = 2
    const at = (u) => { const n = points.findIndex((p) => p[0] >= u), i = n < 0 ? points.length - 1 : Math.max(1, n), [a, b] = [points[i - 1], points[i]]; return mix(a[1], b[1], clamp((u - a[0]) / (b[0] - a[0]), 0, 1)); };
    const line = Float32Array.from({ length: 201 }, (_, i) => (at(i / 200 - .025) + 2 * at(i / 200) + at(i / 200 + .025)) / 4);      // worked out once, then only looked up
    return (u) => { const x = clamp(u, 0, 1) * 200, i = Math.min(199, Math.floor(x)); return mix(line[i], line[i + 1], x - i); };
  };
  let detail = 1;                                        // smaller = fewer triangles. Phones use it for things far away, where nobody can see the difference
  function sculpt() {
    const out = [], less = (a, b) => a.map((v, i) => v - b[i]);
    const skin = (w, h, at, color, soft, exact) => {                       // soft: the color may change inside a square. exact: its stripes need all squares across
      if (detail < 1) { if (!exact) w = Math.max(Math.min(w, 5), Math.round(w * detail)); h = Math.max(Math.min(h, 3), Math.round(h * detail)); }
      const corner = (x, y) => { const e = .004, v = clamp(y, .012, .988); return [...at(x, y), ...norm(cross(less(at(x, v + e), at(x, v - e)), less(at(x + e, v), at(x - e, v))))]; };
      const net = Array.from({ length: h + 1 }, (_, y) => Array.from({ length: w + 1 }, (_, x) => corner(x / w, y / h)));
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const c = typeof color === 'function' ? color((x + .5) / w, (y + .5) / h) : color;
        [[0, 0], [1, 0], [0, 1], [0, 1], [1, 0], [1, 1]].forEach(([i, j]) => { const p = net[y + j][x + i], q = soft ? color((x + i) / w, (y + j) / h) : c; out.push(p[0], p[1], p[2], p[3], p[4], p[5], q[0], q[1], q[2], q[3]); });
      }
    };
    const egg = ([x, y, z], [a, b, c], color, w = 12, h = 9) => skin(w, h, (u, v) => [x + a * Math.sin(v * Math.PI) * Math.cos(u * Math.PI * 2), y + b * Math.cos(v * Math.PI), z + c * Math.sin(v * Math.PI) * Math.sin(u * Math.PI * 2)], color);
    const limb = (A, B, thick, thin, color, w = 8) => {
      const way = norm(less(B, A)), one = norm(cross(way, Math.abs(way[1]) < .9 ? [0, 1, 0] : [1, 0, 0])), two = cross(way, one);
      skin(w, 5, (u, v) => { const end = v < .5 ? A : B, r = v < .5 ? thick : thin, a = u * Math.PI * 2, s = Math.sin(v * Math.PI) * r, c = -Math.cos(v * Math.PI) * r; return end.map((p, i) => p + way[i] * c + (one[i] * Math.cos(a) + two[i] * Math.sin(a)) * s); }, color);
    };
    const done = (gl) => {                                                 // the finished shape, and a ball around it: middle and size
      const m = mesh(gl, [3, 3, 4], out), low = [9e9, 9e9, 9e9], high = [-9e9, -9e9, -9e9];
      for (let i = 0; i < out.length; i += 10) for (let j = 0; j < 3; j++) { low[j] = Math.min(low[j], out[i + j]); high[j] = Math.max(high[j], out[i + j]); }
      m.middle = low.map((v, j) => (v + high[j]) / 2); m.far = Math.hypot(...less(high, low)) / 2; return m;
    };
    return { skin, egg, limb, done };
  }
  // A jet ski with its rider. Its nose points to plus x, 1 = 1 metre
  function jetSki(gl, paint, vest, shorts, hair, long) {
    const { skin, egg, limb, done } = sculpt(), WHITE = [.90, .89, .86, 1], DARK = [.022, .024, .030, .7], PAINT = [...paint, 1], BODY = [.50, .27, .165, .12], VEST = [...vest, .15], HAIR = [...hair, .25];
    const X = (u) => -1.55 + 3.2 * u, front = (u, from, p) => Math.pow(clamp((u - from) / (1 - from), 0, 1), p);
    const wide = (u) => (.49 + .07 * Math.sin(Math.PI * clamp(u / .75, 0, 1))) * Math.pow(1 - front(u, .42, 2.3), .75) + .025;
    const rail = (u) => .07 + .31 * Math.pow(clamp(u, 0, 1), 2.4), keel = (u) => -.30 + .60 * front(u, .55, 2.1);
    // the white hull, a V under water
    skin(12, 20, (v, u) => { const s = v * 2 - 1, a = Math.abs(s); return [X(u) - .10 * (1 - a) * front(u, .8, 1), mix(keel(u), rail(u), Math.pow(a, 1.5)), Math.sign(s) * wide(u) * Math.sin(Math.min(1, a) * Math.PI / 2)]; }, (v) => Math.abs(v * 2 - 1) > .78 ? PAINT : WHITE);
    skin(2, 1, (v, u) => [X(0), mix(keel(0), rail(0) + .02, u), (v * 2 - 1) * wide(0) * mix(.45, 1, u)], DARK);
    [-1, 1].forEach((d) => skin(6, 22, (v, u) => { const a = v * Math.PI * 2; return [X(u) + .02 * front(u, .95, 1), rail(u) + .032 * Math.sin(a), d * (wide(u) + .022 * Math.cos(a))]; }, DARK));       // the rubber edge
    // the deck: low at the feet, then the seat, the bonnet with the handlebar, and down to the nose
    const top = curve([[0, .20], [.05, .24], [.09, .50], [.18, .58], [.34, .55], [.46, .54], [.53, .60], [.60, .77], [.67, .77], [.77, .64], [.90, .51], [1, .41]]);
    const slim = curve([[0, .34], [.10, .20], [.20, .17], [.46, .155], [.56, .21], [.68, .33], [.82, .28], [1, .03]]);
    const deck = (v, u) => {
      const s = v * 2 - 1, a = Math.min(1, Math.abs(s)), low = rail(u) + .015 + .16 * smooth(.55, .75, u) * (1 - front(u, .8, 1)), w = Math.min(slim(u), wide(u) * .85);
      const z = a < .62 ? w * Math.pow(a / .62, .8) : mix(w, wide(u), (a - .62) / .38), y = a < .62 ? mix(low, top(u), Math.pow(1 - Math.pow(a / .62, 3.2), .6)) : mix(low, rail(u) + .03, Math.pow((a - .62) / .38, 1.5));
      return [X(u), y, Math.sign(s) * z];
    };
    skin(26, 40, deck, (v, u) => { const a = Math.abs(v * 2 - 1); return u < .53 && u > .10 && a < .56 ? DARK : u < .56 && a > .62 ? [.10, .11, .12, .2] : u > .58 && a > .30 && a < .42 ? WHITE : u > .57 && u < .66 && a < .22 ? DARK : PAINT; });
    skin(8, 3, (v, u) => { const a = (v - .5) * 2.3; return [.50 + .16 * Math.cos(a) - .13 * u, .80 + .21 * u, .27 * Math.sin(a) * (1 - .18 * u)]; }, [.05, .07, .09, 1.6]);                                            // the little windshield
    limb([.44, .80, 0], [.28, .98, 0], .055, .045, DARK); limb([.26, .99, -.40], [.26, .99, .40], .022, .022, DARK, 6);
    [-1, 1].forEach((d) => { limb([.44, .84, d * .24], [.40, .95, d * .37], .014, .014, DARK, 5); egg([.40, .97, d * .39], [.03, .045, .075], PAINT, 8, 6); });
    // the rider: knees at the seat, hands at the handlebar, leaning into the wind
    [-1, 1].forEach((d) => {
      limb([-.43, .67, d * .10], [-.06, .64, d * .27], .098, .070, [...shorts, .1]); limb([-.10, .645, d * .255], [-.04, .635, d * .28], .066, .062, BODY);
      limb([-.04, .63, d * .28], [-.17, .24, d * .345], .062, .040, BODY); limb([-.19, .185, d * .345], [.03, .165, d * .365], .045, .032, BODY);
      limb([-.235, 1.125, d * .185], [-.02, .955, d * .345], .058, .043, BODY); limb([-.02, .955, d * .345], [.235, .995, d * .30], .043, .030, BODY); egg([.265, .995, d * .29], [.045, .038, .05], BODY, 8, 6);
    });
    const broad = curve([[0, .14], [.12, .18], [.35, .175], [.62, .22], [.82, .225], [.92, .16], [1, .06]]), deep = curve([[0, .11], [.12, .145], [.35, .145], [.62, .175], [.82, .15], [.92, .095], [1, .055]]);
    skin(14, 14, (v, u) => { const a = v * Math.PI * 2, r = deep(u) * Math.cos(a); return [-.45 + .25 * Math.pow(u, 1.25) + r * .92, .60 + .62 * u - r * .36, broad(u) * Math.sin(a)]; }, (v, u) => u < .16 ? [...shorts, .1] : u > .93 ? BODY : (u > .40 && u < .47) || (u > .62 && u < .69) ? DARK : VEST);
    limb([-.20, 1.19, 0], [-.145, 1.30, 0], .052, .048, BODY);
    egg([-.115, 1.375, 0], [.094, .122, .080], (v, u) => { const x = Math.cos(v * Math.PI * 2) * Math.sin(u * Math.PI), y = Math.cos(u * Math.PI); return x > .55 && y > -.02 && y < .30 ? [.01, .01, .012, 1.8] : BODY; }, 18, 14);        // with sunglasses
    skin(16, 8, (v, u) => { const a = v * Math.PI * 2, b = u * 1.95; return [-.135 + .112 * Math.sin(b) * Math.cos(a) * (Math.cos(a) > 0 ? .72 : 1.05), 1.395 + .118 * Math.cos(b) + .028 * Math.cos(a) * Math.sin(b), .096 * Math.sin(b) * Math.sin(a)]; }, HAIR);
    if (long) { limb([-.24, 1.42, 0], [-.40, 1.40, .02], .045, .040, HAIR); limb([-.40, 1.40, .02], [-.60, 1.33, .05], .040, .012, HAIR); }
    return done(gl);
  }
  // The longtail boat of the south: a hull made of planks, a tall nose, a cloth roof, and a car engine with a long pole as its propeller. Nose = plus x
  function longtail(gl) {
    const { skin, egg, limb, done } = sculpt(), wood = (k) => [.50 * k, .205 * k, .070 * k, 2.4];                    // (a shine above 2 means: wood, the shader adds the grain)
    const TEAL = [.02, .42, .46, .8], WHITE = [.90, .88, .82, .8], RED = [.70, .05, .04, .8], DARK = [.030, .032, .038, .6], STEEL = [.35, .36, .38, 1.2], SKIN = [.45, .235, .14, .1], CLOTH = [.86, .80, .64, .08], BLUE = [.03, .17, .55, .08];
    const nose = (u) => clamp((u - .58) / .42, 0, 1), X = (u) => (u - .45) * 7.8 + .55 * nose(u) * nose(u);
    const wide = (u) => .78 * Math.pow(Math.sin(Math.PI * clamp(u * .80 + .17, 0, 1)), .6) * (1 - .78 * Math.pow(nose(u), 1.8)) + .015;
    const rim = (u) => .50 + .16 * (1 - u) * (1 - u) + 1.70 * Math.pow(nose(u), 2.1), keel = (u) => -.34 + 1.72 * Math.pow(nose(u), 1.75);
    const slab = ([x, y, z], [a, b, c], color) => [[[1, 0, 0], [0, 0, 1], [0, 1, 0]], [[1, 0, 0], [0, 1, 0], [0, 0, 1]], [[0, 0, 1], [0, 1, 0], [1, 0, 0]]].forEach(([p, q, n]) => [-1, 1].forEach((d) =>
      skin(1, 1, (u, v) => [x + a * (p[0] * (u - .5) + q[0] * (v - .5) + n[0] * d * .5), y + b * (p[1] * (u - .5) + q[1] * (v - .5) + n[1] * d * .5), z + c * (p[2] * (u - .5) + q[2] * (v - .5) + n[2] * d * .5)], color)));

    // seven planks on each side, every one lies a little over the next: that gives the lines of light and shadow
    const planks = 7, lap = curve([[0, 0], [.333, .10], [.667, .5], [1, 1]]);
    [-1, 1].forEach((d) => {
      skin(planks * 3, 34, (v, u) => {
        const r = Math.min(v, .9999) * planks, j = Math.floor(r), f = lap(r - j), k = (j + f) / planks;
        return [X(u), mix(keel(u), rim(u), Math.pow(k, 1.2)), d * (wide(u) * Math.pow(Math.sin(k * Math.PI / 2), .75) + .030 * (1 - f) * (1 - nose(u) * .7))];
      }, (v) => { const r = v * planks, j = Math.floor(r); return r - j < .333 ? (j === 6 ? WHITE : wood(.16)) : j === 6 ? TEAL : j < 2 ? [.02, .13, .17, .6] : wood(.80 + .42 * fixed(j, 95 + d)); }, false, true);
      skin(4, 34, (v, u) => { const k = mix(.45, 1, v); return [X(u), mix(keel(u), rim(u), Math.pow(k, 1.2)), d * (wide(u) - .05) * Math.pow(Math.sin(k * Math.PI / 2), .75)]; }, (v) => wood(.12 + .40 * v));      // inside: darker further down
      skin(6, 34, (v, u) => { const a = v * Math.PI * 2; return [X(u), rim(u) + .042 * Math.sin(a), d * (wide(u) + .042 * Math.cos(a))]; }, wood(1.25));                                                                  // the rail
    });
    skin(6, 4, (v, u) => { const s = v * 2 - 1, k = mix(Math.abs(s), 1, u); return [X(0), mix(keel(0), rim(0), Math.pow(k, 1.2)), Math.sign(s) * wide(0) * Math.pow(Math.sin(Math.abs(s) * Math.PI / 2), .75)]; }, wood(.6));
    skin(2, 20, (v, u) => [X(u * .8), .10 + .9 * Math.pow(nose(u * .8), 2.1), (v * 2 - 1) * wide(u * .8) * .84], wood(.28));
    limb([X(1) - .06, rim(1) - .30, 0], [X(1) + .13, rim(1) + .30, 0], .060, .030, wood(.9));
    [-1.55, -.55, .45, 1.45].forEach((x) => slab([x, .40, 0], [.30, .045, 1.40], wood(1)));

    // the roof: cloth over bent bamboo, dark on the inside, with a colored edge that hangs down
    const from = -1.95, to = 1.30, arch = (a) => [1.60 + .30 * (Math.cos(a) - Math.cos(1.2)) / (1 - Math.cos(1.2)), .84 * Math.sin(a) / Math.sin(1.2)];
    const roof = (low) => (v, u) => { const [y, z] = arch((v - .5) * 2.4); return [mix(from, to, u), y - low - .035 * Math.abs(Math.sin(u * Math.PI * 3)), z * (1 - low * .4)]; };
    skin(16, 18, roof(0), (v) => Math.abs(v - .5) > .36 && Math.abs(v - .5) < .44 ? BLUE : CLOTH, false, true); skin(8, 6, roof(.03), [.30, .245, .16, 0]);
    [-1, 1].forEach((d) => skin(26, 2, (u, v) => [mix(from, to, u), 1.60 - .035 * Math.abs(Math.sin(u * Math.PI * 3)) - v * (.13 + .05 * Math.abs(Math.sin(u * Math.PI * 13))), d * (.845 + .012 * Math.sin(u * 40) * v)], (u) => Math.floor(u * 13) % 2 ? BLUE : WHITE, false, true));
    [0, 1, 2, 3].forEach((i) => { const x = mix(from + .06, to - .06, i / 3), u = x / 7.8 + .45; [-1, 1].forEach((d) => limb([x, rim(u), d * wide(u)], [x, 1.62, d * .82], .022, .020, wood(.9), 6)); });

    // the engine at the back, on a hinge, and the long pole that goes into the water
    limb([-3.05, .45, 0], [-3.05, .98, 0], .055, .045, STEEL, 6); slab([-3.08, 1.16, 0], [.66, .30, .32], [.05, .15, .34, .8]); slab([-3.06, 1.35, 0], [.50, .10, .20], RED);
    egg([-2.76, 1.44, 0], [.10, .09, .10], STEEL, 8, 6); limb([-3.24, 1.30, .17], [-3.40, 1.62, .19], .030, .026, STEEL, 6); limb([-3.30, 1.42, -.08], [-2.92, 1.44, -.08], .045, .045, DARK, 6); egg([-3.44, 1.14, 0], [.05, .19, .19], DARK, 10, 6);
    limb([-3.42, 1.06, 0], [-6.05, -.16, 0], .034, .026, STEEL, 6); limb([-2.76, 1.08, .02], [-2.30, 1.04, .22], .020, .018, STEEL, 5);

    // people: the captain with his straw hat, and two guests
    [[-2.10, BLUE, true], [-.62, [.88, .86, .82, .1], false], [.42, [.80, .16, .30, .1], false]].forEach(([x, shirt, captain], i) => {
      const y = captain ? .62 : .54, z = captain ? .05 : i % 2 ? .22 : -.20;
      if (captain) slab([x, .50, z], [.34, .08, .60], wood(.8));
      [-1, 1].forEach((d) => {
        limb([x, y + .08, z + d * .09], [x + .40, y + .09, z + d * .13], .085, .062, captain ? DARK : [.10, .16, .30, .1], 7); limb([x + .40, y + .08, z + d * .13], [x + .38, .17, z + d * .14], .055, .038, SKIN, 6);
        const back = captain && d > 0, elbow = [x + (back ? -.08 : .12), y + .34, z + d * .27]; limb([x + .01, y + .58, z + d * .17], elbow, .052, .042, shirt, 6); limb(elbow, back ? [-2.32, 1.05, .22] : [x + .34, y + .18, z + d * .13], .040, .030, SKIN, 6);
      });
      skin(10, 8, (v, u) => { const a = v * Math.PI * 2, w = Math.sin(Math.PI * mix(.17, .93, u)); return [x + .03 * u + .125 * w * Math.cos(a), y + .72 * u, z + (.175 + .035 * smooth(.3, .8, u)) * w * Math.sin(a)]; }, shirt);
      limb([x + .03, y + .66, z], [x + .05, y + .76, z], .048, .045, SKIN, 6); egg([x + .06, y + .87, z], [.092, .118, .080], SKIN, 10, 8);
      if (captain) skin(14, 4, (v, u) => { const a = v * Math.PI * 2, r = mix(.01, .27, u); return [x + .05 + r * Math.cos(a), y + 1.10 - .17 * Math.pow(u, .8), z + r * Math.sin(a)]; }, [.74, .56, .28, .05]);
      else egg([x + .035, y + .905, z], [.102, .110, .092], [.035, .020, .014, .2], 10, 8);
    });
    // marigolds around the nose, for good luck
    for (let i = 0; i < 12; i++) { const a = i / 12 * Math.PI * 2, u = .915; egg([X(u) + .10 * Math.cos(a) * .5, mix(keel(u), rim(u), .60) + .30 * Math.sin(a) + .06, (wide(u) + .05) * Math.cos(a)], [.048, .048, .048], [.95, .36, .01, .05], 6, 4); }
    return { mesh: done(gl), knot: [X(.945), rim(.945) - .10, 0] };
  }
  // A sunbed: a wooden frame with legs, a thick soft mattress with a raised back, a small pillow and a towel
  function sunbed(gl, color) {
    const { skin, limb, done } = sculpt(), wood = (k) => [.42 * k, .20 * k, .085 * k, 2.1], CLOTH = [...color, .05];
    const line = curve([[0, .36], [.60, .36], [.68, .40], [1, .98]]), Z = (v) => -.86 + 1.62 * v - .10 * smooth(.62, 1, v);               // seen from the side
    [-1, 1].forEach((d) => { limb([d * .27, .27, -.86], [d * .27, .27, .52], .030, .030, wood(1), 6); [-.72, .40].forEach((z) => limb([d * .27, .27, z], [d * .29, -.04, z], .030, .026, wood(.9), 6)); limb([d * .26, .27, .22], [d * .26, .86, .70], .026, .026, wood(1), 6); });
    [-.72, -.30, .12, .45].forEach((z) => limb([-.27, .27, z], [.27, .27, z], .022, .022, wood(.8), 5));
    skin(20, 26, (v, u) => {                                               // the mattress: a flat tube that follows the line, with a seam every 30 cm
      const a = v * Math.PI * 2, c = Math.cos(a), h = Math.sin(a), e = .02, up = norm([line(clamp(u + e, 0, 1)) - line(clamp(u - e, 0, 1)), Z(clamp(u + e, 0, 1)) - Z(clamp(u - e, 0, 1))]), end = Math.pow(Math.sin(Math.PI * clamp(u, .0, 1)), .12);
      const puff = .055 * end * (.80 + .20 * Math.pow(Math.abs(Math.sin(u * Math.PI * 5)), .5)), t = puff * Math.sign(h) * Math.pow(Math.abs(h), .7);
      return [.29 * end * Math.sign(c) * Math.pow(Math.abs(c), .45), line(u) + up[1] * t, Z(u) - up[0] * t];
    }, CLOTH);
    skin(10, 6, (v, u) => [.20 * Math.sign(Math.cos(v * 6.2832)) * Math.pow(Math.abs(Math.cos(v * 6.2832)), .6) * Math.sin(Math.PI * mix(.1, .9, u)), .93 + .09 * (u - .5) * 1.6 - .04 * Math.sin(v * 6.2832), .58 + .08 * (u - .5) - .06 * Math.sin(v * 6.2832)], [.90, .88, .83, .05]);
    skin(5, 12, (v, u) => [mix(-.13, .17, v), line(u * .55) + .066 + .006 * Math.sin(v * 9 + u * 14), Z(u * .55 - .02)], (v, u) => Math.floor(u * 12) % 4 === 1 ? [.95, .72, .12, .02] : [.88, .87, .82, .02]);
    return done(gl);
  }
  // A surfboard that stands in the sand: a bent nose, a wooden line in the middle, two stripes and a fin
  function surfboard(gl, color, stripe) {
    const { skin, done } = sculpt(), half = (u) => .245 * Math.pow(Math.sin(Math.PI * Math.pow(mix(.03, .985, u), .86)), .62), C = [...color, .9];
    skin(24, 34, (v, u) => { const a = v * Math.PI * 2, w = half(u); return [w * Math.cos(a), -1.02 + 2.04 * u, .032 * Math.sign(Math.sin(a)) * Math.pow(Math.abs(Math.sin(a)), .6) * Math.min(1, w * 9) - .10 * Math.pow(u, 5)]; },
      (v, u) => { const x = Math.abs(Math.cos(v * Math.PI * 2)); return x < .10 ? [.45, .24, .10, .9] : (u > .62 && u < .68) || (u > .71 && u < .74) ? [...stripe, .9] : u > .74 ? [.90, .88, .82, .9] : C; });
    skin(1, 5, (v, u) => [0, -.74 + .16 * v - .05 * u, .02 + .15 * u * (1 - .35 * v)], [.03, .03, .035, .8]);
    return done(gl);
  }
  // The person under the parasail, sitting in the belts
  function flyer(gl) {
    const { egg, limb, done } = sculpt(), SKIN = [.50, .27, .165, .1], VEST = [.95, .34, .02, .1], BLUE = [.03, .14, .50, .1];
    limb([0, -.30, 0], [0, .22, 0], .16, .19, VEST); egg([0, .56, 0], [.11, .14, .11], (v, u) => (u < .45 ? [.03, .018, .012, .2] : SKIN), 10, 8); limb([0, .30, 0], [0, .46, 0], .06, .06, SKIN, 6);
    [-1, 1].forEach((d) => { limb([d * .10, -.36, 0], [d * .13, -.40, .38], .10, .075, BLUE, 7); limb([d * .13, -.40, .38], [d * .13, -.84, .44], .065, .045, SKIN, 6); limb([d * .20, .20, 0], [d * .34, .42, .10], .055, .045, SKIN, 6); limb([d * .34, .42, .10], [d * .22, .74, .06], .045, .035, SKIN, 6); });
    return done(gl);
  }
  // A young coconut, cut open to drink: green husk, white flesh, a straw, an orchid, and the piece that was cut off
  function coconut(gl) {
    const { skin, done } = sculpt(), HUSK = [.150, .300, .045, 3.5], FIBER = [.80, .70, .48, .05], SHELL = [.20, .095, .040, .3], FLESH = [.95, .94, .89, .5], WATER = [.70, .74, .70, 1.8];
    const r = curve([[0, .004], [.06, .042], [.18, .076], [.36, .100], [.55, .108], [.74, .100], [.90, .080], [1, .070]]), round = (a) => 1 + .045 * Math.cos(a * 3 + .5);      // a coconut has three soft corners
    skin(30, 18, (v, u) => { const a = v * Math.PI * 2; return [r(u) * round(a) * Math.cos(a), -.110 + .192 * u, r(u) * round(a) * Math.sin(a)]; }, HUSK);
    // the cut, from outside to inside
    const ring = [[.070, .082], [.047, .101], [.043, .102], [.041, .101], [.031, .097], [.029, .080], [0, .080]], what = [FIBER, SHELL, SHELL, FLESH, FLESH, WATER];
    what.forEach((color, i) => skin(30, 1, (v, u) => { const a = v * Math.PI * 2, [p, q] = [ring[i], ring[i + 1]], k = mix(p[0], q[0], u); return [k * mix(round(a), 1, i ? 1 : u) * Math.cos(a), mix(p[1], q[1], u) + (i ? 0 : .003 * Math.sin(a * 7) * u * (1 - u) * 4), k * mix(round(a), 1, i ? 1 : u) * Math.sin(a)]; }, i ? color : (v) => FIBER.map((c, n) => c * (n < 3 ? .74 + .34 * fixed(Math.round(v * 60), 99) : 1))));
    // a paper straw with red stripes. It bends near the top
    const pipe = (u) => [-.004 + .050 * u + .045 * smooth(.72, 1, u), .070 + .165 * u - .030 * smooth(.80, 1, u), -.008];
    skin(10, 44, (v, u) => { const a = v * Math.PI * 2, p = pipe(u), q = pipe(u + .01), w = norm([q[0] - p[0], q[1] - p[1], 0]); return [p[0] - w[1] * .0062 * Math.cos(a), p[1] + w[0] * .0062 * Math.cos(a), p[2] + .0062 * Math.sin(a)]; }, (v, u) => (((v + u * 9) % 1) + 1) % 1 < .45 ? [.80, .04, .04, .4] : [.93, .92, .88, .4]);
    // the orchid: five petals and a dark lip, white in the middle and purple at the edge
    const middle = [-.046, .112, .034], look = norm([-.20, .55, .80]), over = norm(cross([0, 1, 0], look)), high = cross(look, over);
    const petal = (turn, long, wide, bend, inside, edge) => skin(6, 7, (v, u) => {
      const s = (v - .5) * 2, x = s * wide * Math.pow(Math.sin(Math.PI * Math.pow(mix(.04, .985, u), .80)), .8), y = u * long, z = bend * u * u + .16 * wide * s * s - .004 * (1 - u), [p, q] = [x * Math.cos(turn) - y * Math.sin(turn), x * Math.sin(turn) + y * Math.cos(turn)];
      return middle.map((m, i) => m + over[i] * p + high[i] * q + look[i] * z);
    }, (v, u) => { const k = smooth(.05, .75, u + Math.abs(v - .5) * .5); return inside.map((c, i) => mix(c, edge[i], k)); }, true);
    [[0, .040, .0125], [2.25, .040, .0125], [-2.25, .040, .0125]].forEach(([t, l, w]) => petal(t, l, w, -.004, [.95, .88, .93, .1], [.62, .07, .50, .1]));
    [[1.22, .042, .019], [-1.22, .042, .019]].forEach(([t, l, w]) => petal(t, l, w, .003, [.97, .92, .95, .1], [.70, .10, .56, .1])); petal(Math.PI, .024, .012, .014, [.98, .80, .20, .1], [.36, .01, .28, .1]);
    // the cap that was cut off lies in the sand
    skin(20, 5, (v, u) => { const a = v * Math.PI * 2, k = .060 * Math.sin(u * 1.45); return [.185 + k * Math.cos(a), -.082 + .034 * Math.cos(u * 1.45) + .35 * k * Math.cos(a), .055 + k * Math.sin(a)]; }, HUSK);
    skin(20, 2, (v, u) => { const a = v * Math.PI * 2, k = .060 * u; return [.185 + k * Math.cos(a), -.079 + .35 * k * Math.cos(a), .055 + k * Math.sin(a)]; }, (v, u) => u > .5 ? FIBER : FLESH);
    return done(gl);
  }
  // The wind chime: a teak top on a rope, thick brass tubes, a wooden knocker in the middle, and a bodhi leaf that catches the wind, like the bells of a Thai temple.
  // A shine above 4 means: metal, the shader lets it mirror the beach
  const TUBES = [.44, .35, .52, .39, .48, .31], RING = .090;                  // how long the six tubes are, and how far from the middle they hang (in metres)
  function windChime(gl) {
    const BRASS = (k) => [.86 * k, .56 * k, .20 * k, 4.5], TEAK = (k) => [.36 * k, .150 * k, .055 * k, .55], CORD = [.62, .50, .33, .02], INSIDE = [.030, .017, .008, .1];
    // turned like on a potter's wheel: a list of [how far from the middle, how high, color]
    const turned = (skin, list, n = 36) => list.slice(1).forEach(([r, y, color], i) => { const [q, z] = list[i]; skin(n, 1, (v, u) => [mix(q, r, u) * Math.cos(v * Math.PI * 2), mix(z, y, u), mix(q, r, u) * Math.sin(v * Math.PI * 2)], color); });
    const parts = {};
    {
      const { skin, egg, limb, done } = sculpt();
      turned(skin, [[.001, .078], [.018, .075, TEAK(.8)], [.030, .064, TEAK(.9)], [.034, .050, TEAK(1)], [.030, .044, TEAK(.5)], [.050, .037, TEAK(1.1)], [.058, .030, TEAK(1.2)], [.060, .026, TEAK(.35)],
        [.090, .023, TEAK(1.05)], [.092, .021, TEAK(.4)], [.118, .017, TEAK(1.2)], [.126, .010, TEAK(1.3)], [.129, .008, BRASS(.8)], [.129, -.006, BRASS(1)], [.126, -.008, BRASS(.7)], [.122, -.016, TEAK(.9)], [.112, -.020, TEAK(.6)], [.001, -.020, TEAK(.38)]], 48);
      skin(20, 8, (v, u) => { const a = v * Math.PI * 2, b = u * Math.PI * 2, r = .021 + .0042 * Math.cos(b); return [r * Math.cos(a), .098 + r * Math.sin(a), .0042 * Math.sin(b)]; }, BRASS(1));                          // the ring
      const strand = (v, y) => .0078 * (1 + .22 * Math.cos((v * 3 + y * 26) * Math.PI * 2));                 // the rope: three twisted strands
      skin(12, 260, (v, u) => { const y = .122 + 1.3 * u, r = strand(v, y), a = v * Math.PI * 2; return [r * Math.cos(a), y, r * Math.sin(a)]; }, (v, u) => { const k = .62 + .42 * (.5 + .5 * Math.cos((v * 3 + (.122 + 1.3 * u) * 26) * Math.PI * 2)); return CORD.map((c, i) => (i < 3 ? c * k : c)); });
      egg([0, .126, 0], [.015, .013, .015], CORD, 10, 7); egg([0, .142, 0], [.011, .009, .011], CORD, 10, 6);
      TUBES.forEach((_, i) => { const a = i / TUBES.length * Math.PI * 2 + .3; egg([Math.cos(a) * RING, -.021, Math.sin(a) * RING], [.007, .005, .007], BRASS(.9), 8, 5); });
      parts.chimeTop = done(gl);
    }
    TUBES.forEach((long, i) => {                                           // every tube hangs on two cords through its sides, and is open below
      const { skin, egg, limb, done } = sculpt(), r = .0195, y0 = -.055, end = y0 - long, B = BRASS(.94 + .10 * fixed(i, 71));
      turned(skin, [[.001, y0], [r * .82, y0, BRASS(.55)], [r, y0 - .003, B], [r, y0 - .026, B], [r * 1.07, y0 - .028, BRASS(.6)], [r * 1.07, y0 - .034, BRASS(1.05)], [r, y0 - .036, BRASS(.55)], [r, (y0 + end) / 2, B], [r, end + .030, B],
        [r * 1.05, end + .028, BRASS(.6)], [r * 1.05, end + .022, BRASS(1.05)], [r, end + .020, BRASS(.55)], [r, end + .001, B], [r * .97, end, BRASS(1.1)], [r * .80, end, BRASS(.9)], [r * .78, end + .045, INSIDE], [.001, end + .045, INSIDE]], 28);
      [-1, 1].forEach((d) => { egg([d * r * .985, y0 - .014, 0], [.0022, .0042, .0042], INSIDE, 8, 5); limb([d * r * 1.02, y0 - .013, 0], [d * .001, 0, 0], .0019, .0019, CORD, 6); });
      parts['chimeTube' + i] = done(gl);
    });
    {
      const { skin, egg, limb, done } = sculpt();
      limb([0, -.02, 0], [0, -.545, 0], .0020, .0020, CORD, 6);
      turned(skin, [[.001, -.226], [.030, -.227, TEAK(1.1)], [.044, -.231, TEAK(1.2)], [.049, -.237, TEAK(1.3)], [.0505, -.239, BRASS(.8)], [.0505, -.247, BRASS(1)], [.049, -.249, BRASS(.7)], [.044, -.256, TEAK(.8)], [.001, -.258, TEAK(.4)]], 32);
      egg([0, -.218, 0], [.010, .009, .010], BRASS(1), 12, 8); egg([0, -.266, 0], [.008, .007, .008], BRASS(1), 12, 8);
      parts.chimeKnock = done(gl);
    }
    {                                                                      // the leaf: a heart with a long tip and raised veins. It hangs from its own top
      const { skin, egg, done } = sculpt(), half = curve([[0, .003], [.03, .032], [.09, .053], [.20, .064], [.34, .060], [.50, .043], [.62, .025], [.72, .012], [.84, .005], [1, .001]]);
      const vein = (s, v) => Math.max(Math.exp(-s * s * 260), .75 * Math.pow(.5 + .5 * Math.cos((v * 8.5 - Math.abs(s) * 1.1) * Math.PI * 2), 7) * (1 - smooth(.56, .70, v)) * (1 - smooth(.75, 1, Math.abs(s))));
      skin(40, 96, (u, v) => { const s = u * 2 - 1; return [s * half(v), -.008 - .180 * v, .012 * s * s * (1 - v) + .010 * Math.sin(v * 3) + .0016 * vein(s, v)]; }, (u, v) => BRASS(.86 + .22 * vein(u * 2 - 1, v)), true);
      egg([0, -.006, .001], [.007, .008, .007], BRASS(1), 10, 7);
      parts.chimeLeaf = done(gl);
    }
    return parts;
  }
  // The long colored cloths at its nose. They hang from one knot, so the wind can swing them
  function ribbons(gl) {
    const { skin, limb, done } = sculpt(), COLORS = [[.85, .06, .28, .1], [.98, .62, .03, .1], [.05, .46, .14, .1], [.04, .22, .72, .1], [.90, .88, .84, .1], [.78, .04, .04, .1]];
    COLORS.forEach((c, i) => {
      limb([-.10 + i * .042, .10 - i * .034, -.13], [-.10 + i * .042, .10 - i * .034, .13], .040, .040, c, 7);
      [-1, 1].forEach((d) => skin(2, 9, (u, v) => { const wave = v * (.05 * Math.sin(v * 5 + i * 1.3 + d) + .06); return [-.12 + i * .046 + (u - .5) * (.075 + .03 * v) - wave, .08 - i * .034 - v * (.86 + .22 * fixed(i, 97 + d)), d * (.13 + .035 * Math.sin(v * 6 + i * 2) + .05 * v)]; }, c));
    });
    return done(gl);
  }
  // A small white speedboat, far away: it pulls the parasail
  function speedBoat(gl) {
    const { skin, limb, egg, done } = sculpt(), WHITE = [.90, .89, .86, 1], BLUE = [.03, .16, .50, 1], DARK = [.03, .04, .06, 1.4];
    const X = (u) => -2.7 + 5.8 * u, bow = (u, p) => Math.pow(clamp((u - .45) / .55, 0, 1), p), wide = (u) => .98 * Math.pow(1 - bow(u, 2.2), .7) + .02, rail = (u) => .42 + .42 * u * u;
    skin(12, 18, (v, u) => { const s = v * 2 - 1, a = Math.min(1, Math.abs(s)); return [X(u), mix(-.45 + .95 * bow(u, 2.4), rail(u), Math.pow(a, 1.4)), Math.sign(s) * wide(u) * Math.sin(a * Math.PI / 2)]; }, (v) => { const a = Math.abs(v * 2 - 1); return a > .60 && a < .78 ? BLUE : WHITE; }, false, true);
    skin(8, 18, (v, u) => { const s = v * 2 - 1; return [X(u), rail(u) + (u > .52 ? .22 * (1 - s * s) * (1 - bow(u, 3)) : -.25 * smooth(1, .8, Math.abs(s))), s * wide(u)]; }, WHITE);
    skin(8, 2, (v, u) => { const a = (v - .5) * 2.6; return [.15 + .55 * Math.cos(a) - .28 * u, .68 + .50 * u, .78 * Math.sin(a)]; }, DARK);
    [-1, 1].forEach((d) => limb([-.9, .5, d * .8], [-1.0, 1.75, d * .62], .035, .035, WHITE, 5)); limb([-1.0, 1.75, -.62], [-1.0, 1.75, .62], .035, .035, WHITE, 5);
    limb([-.35, .55, .25], [-.30, 1.05, .25], .17, .13, [.75, .20, .08, .1]); egg([-.28, 1.32, .25], [.10, .13, .09], [.40, .22, .13, .1], 8, 6);
    return done(gl);
  }
  // A seagull with straight wings, its beak points to minus z. The shader bends the wings. The last number says what it is: 0 = body, 1 = wing
  function seagull(gl) {
    const { skin, done } = sculpt(), WHITE = [.93, .92, .90, 0];
    const wide = curve([[0, .003], [.06, .014], [.10, .036], [.17, .050], [.25, .050], [.36, .066], [.50, .084], [.64, .074], [.78, .044], [.86, .046], [1, .070]]);
    const tall = curve([[0, .004], [.06, .017], [.10, .038], [.17, .053], [.25, .052], [.36, .068], [.50, .088], [.64, .072], [.78, .036], [.86, .016], [1, .005]]);
    skin(10, 24, (v, u) => { const a = v * Math.PI * 2; return [wide(u) * Math.cos(a), -.025 + tall(u) * Math.sin(a) + .02 * smooth(.35, .1, u) - .012 * smooth(.08, 0, u), -.46 + .90 * u + .03 * Math.cos(a) * Math.cos(a) * smooth(.9, 1, u)]; }, (v, u) => u < .085 ? [.95, .50, .05, 0] : WHITE);
    const lead = curve([[0, -.10], [.15, -.135], [.40, -.185], [.50, -.165], [.65, -.080], [.82, .020], [.95, .105], [1, .160]]), trail = curve([[0, .155], [.15, .150], [.40, .095], [.55, .098], [.75, .135], [.90, .172], [1, .182]]);
    [-1, 1].forEach((d) => skin(18, 5, (u, v) => { const x = clamp(u, 0, 1), k = v * 2 - 1; return [d * mix(.03, 1, u), .012 + .030 * (1 - k * k) * (1 - .7 * x), mix(lead(x), trail(x), v)]; }, (u, v) => [u, v, 0, 1], true));
    return done(gl);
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
    uniform float shadowN;                                                 // how many dots the shadow picture has in one row
    float shade(vec3 P){
      vec2 q = (P.xz - sun.xz/sun.y*P.y - shadowAt.xy)/shadowAt.z*.5+.5;
      vec2 e = abs(q-.5); if (max(e.x,e.y) > .495) return 1.;
      // a soft curve through 16 dots instead of straight lines between 4, so even very close no single dot can be seen
      q = q*shadowN-.5; vec2 i = floor(q), f = q-i, g = 1.-f, w0 = g*g*g/6., w3 = f*f*f/6., w1 = 2./3.-.5*f*f*(2.-f), w2 = 1.-w0-w1-w3;
      vec2 s0 = w0+w1, s1 = w2+w3, a = (i-.5+w1/s0)/shadowN, b = (i+1.5+w3/s1)/shadowN;
      float s = (texture2D(shadows,a).r*s0.x+texture2D(shadows,vec2(b.x,a.y)).r*s1.x)*s0.y + (texture2D(shadows,vec2(a.x,b.y)).r*s0.x+texture2D(shadows,b).r*s1.x)*s1.y;
      return mix(s, 1., smoothstep(.45,.495,max(e.x,e.y)));                 // no hard line where the picture ends
    }`;

  // ---------- the ground: sand, wet sand, sea and foam in one ----------
  // Sand and sea are the most work for the graphics chip, and they are soft anyway. So phones paint them in a smaller picture first (this.soil),
  // and this shader lays that picture onto the same ground. Everything with a hard edge is painted sharp on top
  const LAID_FS = 'uniform sampler2D done; uniform vec3 dots; void main(){ gl_FragColor = vec4(texture2D(done, gl_FragCoord.xy*dots.xy-vec2(0.,dots.z)).rgb, 1.); }';
  const LAND_VS = `
    attribute vec2 a; uniform mat4 vp; uniform vec2 fan; varying vec3 P; varying vec2 slope;` + LIGHT + GROUND + `      // slope = how steep the ground is. It changes slowly, so once per point is enough
    void main(){
      float r = a.y < .001 ? 0. : .05*pow(12000., a.y);                    // small steps near the camera, large ones far away
      float to = fan.x+a.x*fan.y; vec2 p = eye.xz + r*vec2(cos(to),sin(to));      // fan = which part of the circle around us: only what the camera sees
      float s = inland(p), c, b = bed(p,s); P = vec3(p.x, max(b, sea(p,s,c)), p.y); vec2 e = vec2(.12,0.);
      slope = vec2(bed(p+e.xy,inland(p+e.xy))-b, bed(p+e.yx,inland(p+e.yx))-b)/.12;
      gl_Position = vp*vec4(P,1.);
    }`;
  const LAND_FS = LIGHT + GROUND + SHADE + `
    uniform sampler2D sandMap, waves, words, still; uniform vec3 stillAt, boat; uniform vec4 ball, nut, jetA, jetB, wordsAt; uniform float hasWords; varying vec3 P; varying vec2 slope;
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
      float near = 1.-smoothstep(1.,9.,far), close = 1.-smoothstep(.4,1.6,far);
      vec3 t3 = vec3(.5), dust = vec3(.5);
      if (close > 0.) { t3 = texture2D(sandMap, p*6.7+.17).rgb; dust = vec3(texture2D(nz,p*2.3).a, texture2D(nz,p.yx*2.3+.37).a, 0.); dust.b = dust.r; }      // right in front of the lens: the same bumps very small, and single grains, not even 1 mm big
      float wetLine = smoothstep(-.445, -.490, b+rag*.05 - shore.w);
      vec2 lean = (t1.rg-.5)*mix(2.9,.5,wetLine) + ((t2.rg-.5)*1.7*near + ((t3.rg-.5)*1.1 + (dust.rg-.5)*.95)*close)*mix(1.,.30,wetLine);
      lean.y *= -1.;
      vec2 hill = slope;
      float dark = 1.;
      if (hasWords > .5) {                                                 // the gallery's name, written with a finger
        vec2 w = vec2(wordsAt.y-p.y, p.x-wordsAt.x)/wordsAt.zw+.5;         // (seen from scene 1, "up" on the screen is minus x)
        if (w.x>0. && w.x<1. && w.y>0. && w.y<1.) {
          vec2 h = vec2(1./512.,0.), h2 = vec2(0.,1./1024.);                // the picture is twice as tall as wide
          float m = texture2D(words,w).r;
          vec2 g = vec2(texture2D(words,w+h.xy).r-texture2D(words,w-h.xy).r, texture2D(words,w+h2).r-texture2D(words,w-h2).r);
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
      float grain = mix(t1.b, t2.b, .55*near)*.9+.05+(dust.b-.5)*.30*close;
      vec3 albedo = vec3(.80,.585,.355)*(.50+.86*grain)*dark;
      albedo *= .93+.20*texture2D(nz,p*.021).r;
      albedo = mix(albedo, vec3(.02,.12,.52)*(.8+.4*grain), line*.92);

      // ----- light on it
      float sh = shade(vec3(p.x,b,p.y));
      if (shore.y > 0. && p.y < -3.) { vec2 u = (p-sun.xz/sun.y*b-stillAt.xy)/stillAt.z*.5+.5, e = vec2(.0010,.0004); sh *= .5*(texture2D(still,u+e).r+texture2D(still,u-e).r); }      // parasols, beds, surfboard
      vec3 o = ball.xyz-vec3(p.x,b,p.y); float along = dot(o,sun), off = length(o-sun*along);
      sh *= 1.-smoothstep(ball.w+.02, ball.w-.022, off)*step(0.,along);     // the ball's own shadow
      vec3 o2 = nut.xyz-vec3(p.x,b,p.y); float al2 = dot(o2,sun);
      sh *= 1.-smoothstep(nut.w+.03, nut.w-.03, length(o2-sun*al2))*step(0.,al2);
      float under = 1.-.80*exp(-dot(o.xz,o.xz)/(ball.w*ball.w)*1.25)*smoothstep(ball.w*2.6,ball.w*.8,o.y);
      vec3 light = SUNC*max(dot(N,sun),0.)*sh, amb = (SKYC*(.62+.38*N.y)*under + vec3(.16,.12,.07))*mix(.70,1.,sh);
      amb *= 1.+.45*dot(N.xz,normalize(sun.xz));                            // the sky is brighter on the side of the sun, so you see the bumps in the shade too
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
        vec3 bottom = vec3(.70,.56,.38)*(.55+.62*g1.b)*(SUNC*(.62+1.15*dance*smoothstep(.02,.35,deep)*exp(-deep*.55))*mix(.32,1.,shade(vec3(bp.x,b,bp.y))) + SKYC*.8);
        float path = deep*(1.+.55/max(V.y,.16));
        vec3 through = exp(-path*vec3(2.3,.17,.15));
        vec3 body = mix(vec3(.010,.60,.66), vec3(.006,.215,.50), smoothstep(1.4,4.2,deep+far*.012));
        vec3 water = bottom*through + body*(1.-through)*vec3(1.15,1.75,1.75);
        water += vec3(.05,.50,.44)*crest*crest*.42;                          // the sun shines through a rising wave
        vec3 R = reflect(-V,W); R.y = abs(R.y);
        float fw = .02+.98*pow(1.-max(dot(W,V),0.),5.);
        vec3 mirror = sky(normalize(R));
        if (shore.y > 0. && s < -5.) {                                     // does this bit of water see the longtail boat? Then it mirrors planks, not sky
          vec2 ax = vec2(cos(boat.z),-sin(boat.z)), across = vec2(-ax.y,ax.x); float k = dot(boat.xy-p,across)/dot(R.xz,across);
          float u = dot(p+R.xz*k-boat.xy,ax), y = R.y*k, nose = max(0.,(u-1.)/3.3);
          if (k > 0. && u > -3.5 && u < 4.8) mirror = mix(mirror, mix(vec3(.10,.055,.030),vec3(.03,.22,.25),smoothstep(.30,.36,y-1.5*nose*nose)), .85*step(1.5*nose*nose*nose,y+.02)*smoothstep(.10,-.10,y-.55-1.7*nose*nose));
          water *= 1.-.45*exp(-pow(dot(p-boat.xy,across)/.95,2.))*smoothstep(3.9,3.,abs(dot(p-boat.xy,ax)));      // and right under it, it is dark
        }
        water = mix(water, mirror, min(fw,.72));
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
  // ---------- the islands: "baked". All the hard work (bumps, trees, shadows) is done only once and saved as a long picture.
  // After that an island costs one look into that picture, no matter how detailed it is ----------
  const ISLES = `
    uniform sampler2D isles;
    vec4 islands(vec3 d){
      float el = d.y/length(d.xz)+.0035; vec2 q = vec2((atan(d.x,-d.z)+.92)/1.86, el/.128);
      if (q.x<.002||q.x>.998||q.y<.004||q.y>.996) return vec4(0.);
      vec4 t = texture2D(isles,q); return vec4(t.rgb*t.rgb*1.5, t.a);
    }`;
  // The painter of that long picture. It runs one single time
  const BAKE_FS = LIGHT + `
    varying vec2 v;
    float n1(vec2 q){ return texture2D(nz,q).r; }
    float crowns(vec2 p){ p+=(vec2(n1(p*13.),n1(p*13.+.4))-.5)*.020; return n1(vec2(p.x*83.+p.y*47.,p.y*91.-p.x*39.))*.68+n1(vec2(p.x*171.-p.y*70.,p.y*160.+p.x*60.))*.32; }      // round tree tops, no straight rows
    // how high the island is at this place (c = direction, w = how wide, h = how high)
    float ridge(float az, float c, float w, float h){
      float x=(az-c)/w; if (abs(x)>=1.) return 0.;
      return h*pow(1.-x*x*x*x,.55)*(.42+.62*smoothstep(.22,.78,n1(vec2(az*1.7+c*3.,.13)))+.20*(n1(vec2(az*7.+c,.61))-.5)) + h*.045*(n1(vec2(az*31.,.27+c))-.5) + .0016*(n1(vec2(az*140.,.71))-.5);
    }
    // how far the rock comes towards you: a round body, deep gullies, ledges, small cracks, and tree crowns
    float body(vec2 p, float c, float w, float h, float wood){
      float top=ridge(p.x,c,w,h); if (p.y>top) return -1.;
      float x=(p.x-c)/w, up=p.y/max(top,.001), r=w*.75*sqrt(max(1.-x*x,0.))*(.45+.55*top/h)*(1.-.45*up*up*up);
      r+=h*.34*(n1(vec2(p.x*5.3+c,p.y*1.6))-.5);
      float g=abs(n1(vec2(p.x*17.+c,p.y*2.6))-.5); r-=h*.16*(1.-smoothstep(0.,.16,g));
      r+=h*.10*(n1(vec2(p.x*11.,p.y*21.+c))-.5)+h*.045*(n1(vec2(p.x*47.,p.y*39.))-.5);
      return r+wood*.0062*(crowns(p)-.35);
    }
    float woods(vec2 p, float c, float top){ float up=p.y/max(top,.001); return smoothstep(.46,.66,n1(vec2(p.x*9.+.4,p.y*13.+c))*.72+up*.46-.10*step(up,.10)); }
    void isle(inout vec3 col, inout float a, vec2 p, float c, float w, float h, float haze, vec3 air){
      if (abs(p.x-c)>=w || p.y>h*1.3) return;
      float top=ridge(p.x,c,w,h), in1=smoothstep(top+.00025,top-.00025,p.y); if (in1<=0.) return;
      p.y=min(p.y,top-.0002); float up=p.y/max(top,.001), wood=woods(p,c,top), z=body(p,c,w,h,wood); vec2 e=vec2(.0007,0.);
      float zx=body(p+e.xy,c,w,h,wood), zy=body(p-e.yx,c,w,h,wood); if (zx<0.) zx=z; if (zy<0.) zy=z;
      vec3 N=normalize(vec3((z-zx)/e.x,(zy-z)/e.x,1.15)), L=normalize(vec3(.66,.56,.50));
      // the shadow: walk towards the sun. Is there rock in the way?
      float sh=1.; for (int i=1;i<=16;i++) { float t=h*.030*float(i)*(1.+float(i)*.05); vec2 q=p+L.xy*t; float o=body(q,c,w,h,0.); if (o>0.) sh=min(sh,1.-smoothstep(0.,h*.07,o-z-L.z*t)); }
      float deep=smoothstep(-h*.10,h*.05,z-(body(p+vec2(h*.09,0.),c,w,h,0.)+body(p-vec2(h*.09,0.),c,w,h,0.))*.5);      // gullies get less light from the sky
      vec3 rock=mix(vec3(.40,.35,.29),vec3(.86,.79,.67),smoothstep(.25,.75,n1(vec2(p.x*11.,p.y*3.2+c))*.6+n1(vec2(p.x*60.,p.y*44.))*.4));
      rock*=1.-.50*smoothstep(.56,.80,n1(vec2(p.x*39.,p.y*2.1+c)))*smoothstep(1.,.4,up);                                // dark lines where rain runs down
      rock=mix(rock,vec3(.70,.40,.20),.55*smoothstep(.58,.76,n1(vec2(p.x*23.+.3,p.y*5.+c))));                           // rust
      vec3 leaf=mix(vec3(.040,.110,.026),vec3(.22,.34,.075),smoothstep(.25,.75,crowns(p)));
      vec3 c2=mix(rock,leaf,wood)*(vec3(1.34,1.22,.98)*max(dot(N,L),0.)*sh+vec3(.30,.38,.52)*(.45+.55*deep)*(.75+.25*N.y));
      c2*=mix(1.,.36,smoothstep(.0052,.0036,p.y)*(1.-wood*.3));                                                          // the sea has eaten away the foot
      c2=mix(c2,vec3(.80,.86,.84),.55*smoothstep(.0040,.0034,p.y));                                                      // and a thin line of foam
      c2=mix(c2,air,clamp(haze+.12*(1.-up)*(1.-up),0.,1.)); col=mix(col,c2,in1); a=max(a,in1);
    }
    void main(){
      vec2 p=(v*.5+.5)*vec2(1.86,.128)-vec2(.92,0.); vec3 d=normalize(vec3(sin(p.x),.03,-cos(p.x))), air=sky(d), c=air; float a=0.;
      isle(c,a,p, .02,.17,.036,.62,air); isle(c,a,p, -.52,.20,.044,.56,air); isle(c,a,p, .66,.24,.040,.60,air);
      isle(c,a,p, -.205,.085,.082,.24,air); isle(c,a,p, .245,.070,.105,.15,air); isle(c,a,p, .150,.040,.060,.20,air);
      isle(c,a,p, -.70,.12,.110,.17,air); isle(c,a,p, .80,.13,.120,.15,air); isle(c,a,p, .505,.045,.070,.18,air);
      gl_FragColor=vec4(sqrt(clamp(c/1.5,0.,1.)),a);
    }`;
  const SKY_FS = LIGHT + ISLES + `
    uniform vec3 R, U, F; uniform vec2 lens; varying vec2 v;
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
      if (d.y < .13) { vec4 i = islands(d); c = mix(c, i.rgb, i.a); }
      gl_FragColor = vec4(film(c),1.);
    }`;
  // Clouds are soft: on phones they are in the small picture with the sand and the sea. Then this shader only adds the islands, sharp
  const SKYLAID_FS = LIGHT + ISLES + `
    uniform sampler2D done; uniform vec3 dots, R, U, F; uniform vec2 lens; varying vec2 v;
    void main(){
      vec3 d = normalize(R*v.x*lens.x + U*v.y*lens.y + F), c = texture2D(done, gl_FragCoord.xy*dots.xy).rgb;
      if (d.y < .13) { vec4 i = islands(d); c = mix(c, film(i.rgb), i.a); }
      gl_FragColor = vec4(c,1.);
    }`;

  // For the shadow picture and the light-ray picture things are drawn flat black
  // mask 1 = only a black shape. mask 2 = the shadow picture: black, and in green how high above the sand it is
  const MASK = 'uniform float mask;';
  const BLACK = 'if (mask > .5) { gl_FragColor = vec4(0.,mask>1.5?1.-clamp(P.y*.1,0.,1.):0.,0.,1.); return; }';
  // Does something higher up stand between this point and the sun? Then leaves throw their shadow on other leaves, on posts, on the coconut
  const OVER = `
    uniform sampler2D heights; uniform vec3 shadowAt;
    float over(vec3 P){
      vec2 q=(P.xz-sun.xz/sun.y*P.y-shadowAt.xy)/shadowAt.z*.5+.5, e=abs(q-.5); if (max(e.x,e.y)>.49) return 1.;
      vec4 h=vec4(texture2D(heights,q+vec2(.0011,.0004)).g,texture2D(heights,q+vec2(-.0004,.0011)).g,texture2D(heights,q+vec2(-.0011,-.0004)).g,texture2D(heights,q+vec2(.0004,-.0011)).g);
      return 1.-dot(smoothstep(.15,.50,(1.-h)*10.-P.y),vec4(.25));
    }`;

  // ---------- palm trees ----------
  // Every frond is a bent stem with small leaves on both sides. The wind bends the stem, and every leaf trembles by itself
  const FROND_VS = LIGHT + `
    attribute vec4 a, b; uniform mat4 vp; uniform vec3 crown; uniform float big, wild, fat; varying vec3 P, n;  varying vec3 k; varying float deepIn, free;
    uniform sampler2D heights; uniform vec3 shadowAt;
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
      vec2 g=(P.xz-sun.xz/sun.y*P.y-shadowAt.xy)/shadowAt.z*.5+.5, e=abs(g-.5);     // free = no other leaf between this one and the sun
      free = max(e.x,e.y)>.49 ? 1. : 1.-smoothstep(.12,.42,(1.-texture2D(heights,g).g)*10.-P.y);
      gl_Position = vp*vec4(P,1.);
    }`;
  const FROND_FS = LIGHT + MASK + `
    uniform float dim; varying vec3 P, n; varying vec3 k; varying float deepIn, free;
    void main(){ ` + BLACK + `
      vec3 V = normalize(eye-P), N = normalize(n); if (dot(N,V) < 0.) N = -N;
      float lit = max(dot(N,sun),0.)*mix(.10,1.,free), behind = max(-dot(N,sun),0.)*mix(.22,1.,free);
      float rib = 1.-smoothstep(.0,.22,abs(k.z));
      vec3 leaf = mix(vec3(.035,.125,.022), vec3(.085,.200,.034), fract(k.x*7.3)*.5+.35*k.y);
      leaf = mix(leaf, vec3(.36,.27,.09), smoothstep(.78,1.,k.y)*.55);       // dry tips
      if (k.y == 0.) leaf = vec3(.26,.27,.07);
      leaf *= 1.+.35*rib;
      vec3 c = leaf*(SUNC*lit + SKYC*(.55+.45*N.y) + vec3(.20,.16,.09)*max(0.,-N.y));
      c += vec3(.27,.46,.030)*SUNC*behind*.21*(1.-.35*rib);                  // sun through the leaf: glowing yellow green
      c += SUNC*shine(N,V,sun,.42)*lit*.10 + sky(reflect(-V,N))*(.02+.30*pow(1.-max(dot(N,V),0.),5.));
      c *= mix(.30,1.,deepIn)*mix(.80,1.,free)*dim;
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
  const TRUNK_FS = LIGHT + MASK + OVER + `
    uniform sampler2D bark; varying vec3 P, n, T; varying vec2 uv;
    void main(){ ` + BLACK + `
      vec3 V=normalize(eye-P), m=texture2D(bark,uv).rgb;
      vec3 N0=normalize(n), S=normalize(cross(T,N0)), N=normalize(N0+S*(m.r-.5)*1.5+T*(m.g-.5)*1.9);
      vec3 c=mix(vec3(.17,.13,.095),vec3(.50,.43,.34),m.b);
      vec3 bounce=vec3(.42,.33,.21)*(.55-.45*N.y);
      c*=SUNC*max(dot(N,sun),0.)*.95*over(P) + SKYC*(.45+.4*N.y) + bounce;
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
    attribute vec3 a, b; attribute vec4 c; uniform mat4 vp, m, sunIn; varying vec3 P, n, L, inSun; varying vec4 tint;
    void main(){ tint=c; inSun=(sunIn*vec4(a,1.)).xyz*.5+.5; vec4 q=m*vec4(a,1.); P=q.xyz; L=a; vec3 s=vec3(dot(m[0].xyz,m[0].xyz),dot(m[1].xyz,m[1].xyz),dot(m[2].xyz,m[2].xyz)); n=normalize(mat3(m[0].xyz,m[1].xyz,m[2].xyz)*(b/s)); gl_Position=vp*q; }`;
  const THING_FS = LIGHT + MASK + OVER + `
    uniform float kind; uniform vec3 paint, paint2; uniform sampler2D baked; uniform vec4 tile; varying vec3 P, n, L, inSun; varying vec4 tint;
    void main(){ ` + BLACK + `
      bool own = kind>5.1 && kind<5.4;                                       // the shape brings its own colors (jet skis, speedboat)
      vec3 V=normalize(eye-P), N=normalize(n); if (own && dot(N,V)<0.) N=-N; vec3 R=reflect(-V,N); float up=max(dot(N,V),0.), lit=max(dot(N,sun),0.);
      vec3 c;
      if (own && tint.a>3.95) {                                              // polished metal: it has nearly no color of its own, it mirrors the beach. Behind us is the dark shade of the palms
        float brush=texture2D(nz,vec2(atan(L.z,L.x)*.9,L.y*.35)).r-.5, sh=over(P); N=normalize(N+vec3(brush*.10,0.,brush*.10)); R=reflect(-V,N);
        vec3 mirror=around(R); mirror=mix(vec3(dot(mirror,vec3(.3,.5,.2))),mirror,.30);       // (blue sky on yellow brass would look green)
        mirror*=mirror*1.1; mirror+=1.5*smoothstep(.10,.0,abs(R.x-.62))+.55*smoothstep(.16,.0,abs(R.x+.72));      // polished: hard light and dark, and two bright lines along the tubes
        c=tint.rgb*(mirror*mix(1.35,.20,smoothstep(-.25,.75,R.z))+SKYC*.10+SUNC*shine(N,V,sun,.24)*.22*mix(.25,1.,sh))+vec3(.9)*pow(1.-up,5.)*.25;
      }
      else if (kind>4.5) {                                                   // boats, jet skis, parasols: painted things in the distance
        vec3 w=own?tint.rgb:paint; float glow=0., gloss=own?tint.a:1.;
        if (gloss>2.95) {                                                  // the green husk: fine lines from top to bottom, yellow and brown spots, small bumps
          gloss=.45; vec3 q=L*9.; float turn=atan(L.z,L.x), a=texture2D(nz,q.xy*.34+q.z*.21).r, b=texture2D(nz,vec2(turn*1.3,q.y*.10)).r, d=texture2D(nz,q.xy*.9+q.zy*.5).r;
          w=mix(w,vec3(.46,.40,.07),smoothstep(.45,.80,a)*.60); w=mix(w,vec3(.22,.12,.04),smoothstep(.66,.86,d)*.55+.5*smoothstep(-.06,-.11,L.y)); w*=.62+.75*b;
          N=normalize(N+(vec3(a,b,d)-.5)*.22); R=reflect(-V,N); lit=max(dot(N,sun),0.);
        }
        else if (gloss>1.95) { gloss-=1.95; w*=.42+1.15*texture2D(nz,vec2(L.x*.045,L.y*.55+L.z*.3)).r; }      // the grain of wood
        if (kind>5.5) { w=mix(paint,paint2,smoothstep(-.12,.12,sin(atan(L.z,L.x)*5.))); glow=.55; }      // striped cloth, the sun shines through
        float open=1.;
        if (own) {                                                         // its shadow on itself: a small picture, seen from the sun, says how far the light comes
          if (tile.z>.5) {
            float skew=.007+.012*(1.-lit); vec4 h; vec2 o=vec2(.0016,.0007), u=clamp(inSun.xy,.004,.996);
            h.x=texture2D(baked,(tile.xy+u+o)*vec2(.25,.5)).r; h.y=texture2D(baked,(tile.xy+u-o)*vec2(.25,.5)).r; o=vec2(-o.y,o.x); h.z=texture2D(baked,(tile.xy+u+o)*vec2(.25,.5)).r; h.w=texture2D(baked,(tile.xy+u-o)*vec2(.25,.5)).r;
            open=1.-dot(smoothstep(skew,skew*1.8,h-inSun.z),vec4(.25));
          }
          open*=over(P); lit*=open;
        }
        c=w*(SUNC*(lit*.85+glow*.55*max(0.,1.-lit))+(SKYC*(.62+.38*N.y)+vec3(.20,.22,.20)*(.5-.5*N.y))*mix(.70,1.,open));
        if (kind<5.5) c+=(around(R)*(.03+.5*pow(1.-up,5.))+SUNC*shine(N,V,sun,.30)*.10*open)*gloss*mix(.6,1.,open);
        float away=length(eye-P); c=mix(c, sky(normalize(vec3(P.x-eye.x,2.,P.z-eye.z))), 1.-exp(-max(away-14.,0.)*.0060));
      }
      else {                                                                 // the posts: weathered wood
        float g=texture2D(nz,vec2(atan(L.x,L.z)*.35,L.y*.16)).r, ring=texture2D(nz,vec2(L.x*2.+L.z,L.y*.03)).r;
        vec3 w=mix(vec3(.17,.125,.09),vec3(.50,.40,.29),smoothstep(.25,.8,g*.6+ring*.4));
        c=w*(SUNC*lit*over(P)+SKYC*(.55+.35*N.y)+vec3(.40,.31,.20)*(.5-.35*N.y)) + around(R)*pow(1.-up,5.)*.25;
      }
      if (kind>5.25 && own) c*=(.17+2.1*pow(1.-up,1.8)+.22*max(0.,-N.y))*mix(.45,1.,smoothstep(.0,-.13,L.y));      // the wind chime hangs in the dark shade with the light behind it: black, with a golden edge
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
      float sh=mix(.55,1.,shade(P)), lit=max(dot(N,sun),0.), wrap=max(0.,(dot(N,sun)+.35)/1.35);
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
    attribute vec3 a, b; attribute vec4 c; uniform mat4 vp; uniform vec3 at; uniform vec4 fly; uniform vec2 beat; varying vec3 P, n, top; varying vec4 k;   // fly = direction, nose up, size, tilt. beat = the angles of arm and hand
    void main(){
      float x=abs(a.x), s=sign(a.x), arm=beat.x, hand=beat.y;                                        // the wing bends softly around the elbow, not like a door
      float d=clamp(x-.28,0.,.34), turn=mix(arm,hand,d/.34)*step(.045,x);
      vec3 q=vec3(s*x*(1.-.22*turn*turn), a.y+arm*min(x,.28)+arm*d+(hand-arm)*d*d/.68+hand*max(x-.62,0.), a.z+.16*max(arm-hand,0.)*max(x-.45,0.)), m=b;
      float e=turn*s; m.xy=vec2(m.x*cos(e)-m.y*sin(e), m.x*sin(e)+m.y*cos(e)); vec3 u=vec3(-sin(e),cos(e),0.);
      float g=cos(fly.y), h=sin(fly.y);  q.yz=vec2(q.y*g-q.z*h,q.y*h+q.z*g); m.yz=vec2(m.y*g-m.z*h,m.y*h+m.z*g); u.yz=vec2(u.y*g-u.z*h,u.y*h+u.z*g);
      g=cos(fly.w); h=sin(fly.w);  q.xy=vec2(q.x*g-q.y*h,q.x*h+q.y*g); m.xy=vec2(m.x*g-m.y*h,m.x*h+m.y*g); u.xy=vec2(u.x*g-u.y*h,u.x*h+u.y*g);
      g=cos(fly.x); h=sin(fly.x);  q.xz=vec2(q.x*g+q.z*h,q.z*g-q.x*h); m.xz=vec2(m.x*g+m.z*h,m.z*g-m.x*h); u.xz=vec2(u.x*g+u.z*h,u.z*g-u.x*h);
      P=at+q*fly.z; n=m; top=u; k=c; gl_Position=vp*vec4(P,1.);
    }`;
  const GULL_FS = LIGHT + `
    varying vec3 P, n, top; varying vec4 k;
    void main(){
      vec3 V=normalize(eye-P), N=normalize(n), c=k.rgb; float thru=0.;
      if (k.a>.5) {                                                        // a wing: gray from above, white from below, black at the end
        float x=k.x, v=k.y; bool under=dot(top,V)<0.; if (dot(N,top)<0.) N=-N; if (under) N=-N;
        c=under?vec3(.90,.90,.89):mix(vec3(.86),vec3(.40,.44,.49),smoothstep(.0,.10,x));
        c*=1.-.13*smoothstep(.40,.95,v)*abs(sin((x*1.0+v*.12)*58.))*smoothstep(.12,.2,x);                // single feathers at the back edge
        if (!under) c=mix(c,vec3(.93),smoothstep(.86,.93,v)*(1.-smoothstep(.60,.75,x)));
        float ink=smoothstep(.76,.84,x+.07*v); c=mix(c,under?vec3(.10):vec3(.025),ink); 
        thru=under?.42*(1.-ink)*(.55+.45*v):0.;                              // thin feathers: the sun shines through
      }
      float lit=max(dot(N,sun),0.);
      c*=SUNC*(lit*.80+thru*.55)+SKYC*(.70+.30*N.y)+vec3(.42,.44,.38)*(.5-.5*N.y);      // the bright beach lights it from below
      c=mix(c, sky(normalize(vec3(P.x-eye.x,4.,P.z-eye.z))), .08); gl_FragColor=vec4(film(c),1.); }`;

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
  // The sun is a disc, so the edge of a leaf's shadow is a little soft. Done once for the whole shadow picture, first sideways, then up and down
  const SOFT_FS = 'uniform sampler2D tex; uniform vec2 size; varying vec2 v; void main(){ vec2 u=v*.5+.5; float c=texture2D(tex,u).r*.1964; c+=(texture2D(tex,u+size*1.411).r+texture2D(tex,u-size*1.411).r)*.2969; c+=(texture2D(tex,u+size*3.294).r+texture2D(tex,u-size*3.294).r)*.0945; c+=(texture2D(tex,u+size*5.176).r+texture2D(tex,u-size*5.176).r)*.0104; gl_FragColor=vec4(vec3(c),1.); }';
  const SELF_VS = 'attribute vec3 a; uniform mat4 m; varying float d; void main(){ vec4 q=m*vec4(a,1.); d=q.z*.5+.5; gl_Position=vec4(q.xy,-q.z,1.); }', SELF_FS = 'varying float d; void main(){ gl_FragColor=vec4(d,d,d,1.); }';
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
  // (a.w: the whole number = which drop, the rest = how fresh it is)
  const SPRAY_VS = 'attribute vec4 a; attribute vec2 b; uniform mat4 vp; uniform vec3 right, up; varying vec2 q; varying float k, id; void main(){ q=b; id=floor(a.w); k=fract(a.w); float r=(.13+.62*(1.-k))*(mod(id,4.)<.5?1.5:.8); gl_Position=vp*vec4(a.xyz+(right*b.x+up*b.y)*r,1.); }';
  // torn water: a thin mist, and in it hundreds of drops
  const SPRAY_FS = 'uniform sampler2D nz; varying vec2 q; varying float k, id; void main(){ float r=length(q), full=smoothstep(1.,.1,r); vec2 o=vec2(id*.137,id*.291); float n=texture2D(nz,q*.07+o).r, d=texture2D(nz,q*.021+o.yx).a; float a=full*k*(.20*smoothstep(.35,.75,n)+.95*smoothstep(.62,.95,d*.72+n*.50)*smoothstep(.0,.5,full)); a=min(a,.92); gl_FragColor=vec4(mix(vec3(.80,.90,.95),vec3(1.),n+.2)*a,a); }';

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
        land: program(gl, ['a'], LAND_VS, LAND_FS), laid: program(gl, ['a'], LAND_VS, LAID_FS), bake: program(gl, ['a'], FULL_VS, BAKE_FS), sky: program(gl, ['a'], FULL_VS, SKY_FS), skyLaid: program(gl, ['a'], FULL_VS, SKYLAID_FS),
        frond: program(gl, ['a', 'b'], gl.getParameter(gl.MAX_VERTEX_TEXTURE_IMAGE_UNITS) ? FROND_VS : FROND_VS.replace('texture2D(heights,g).g', '1.'), FROND_FS), trunk: program(gl, ['a'], TRUNK_VS, TRUNK_FS),
        net: program(gl, ['a'], NET_VS, NET_FS), thing: program(gl, ['a', 'b', 'c'], THING_VS, THING_FS), ball: program(gl, ['a', 'b', 'c'], THING_VS, BALL_FS),
        gull: program(gl, ['a', 'b', 'c'], GULL_VS, GULL_FS), glow: program(gl, ['a'], FULL_VS, GLOW_FS), rays: program(gl, ['a'], FULL_VS, RAYS_FS),
        lens: program(gl, ['a'], FULL_VS, LENS_FS), veil: program(gl, ['a'], FULL_VS, VEIL_FS), spray: program(gl, ['a', 'b'], SPRAY_VS, SPRAY_FS), blur: program(gl, ['a'], FULL_VS, BLUR_FS), soft: program(gl, ['a'], FULL_VS, SOFT_FS), over: program(gl, ['a'], FULL_VS, 'uniform sampler2D tex; varying vec2 v; void main(){ gl_FragColor = texture2D(tex, v*.5+.5); }'), self: program(gl, ['a'], SELF_VS, SELF_FS),
      };
      this.full = mesh(gl, [2], [0, 0, 1, 0, 0, 1, 0, 1, 1, 0, 1, 1]);
      this.land = grid(gl, [2], Math.round(112 * cut), Math.round(120 * cut), (x, y) => [x * Math.PI * 2, y]); this.fan = grid(gl, [2], small ? 26 : 50, Math.round(120 * cut), (x, y) => [x * Math.PI * 2, y]);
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
      // small round things, a parasol, and a box
      this.bead = grid(gl, [3, 3], 14, 10, (x, y) => { const a = x * Math.PI * 2, b = y * Math.PI, p = [Math.sin(b) * Math.cos(a), Math.cos(b), Math.sin(b) * Math.sin(a)]; return [...p, ...p]; });
      this.shade = grid(gl, [3, 3], 40, 7, (x, y) => { const a = x * Math.PI * 2, r = y, h = 1 - Math.pow(r, 1.7) + .05 * r * Math.abs(Math.cos(a * 5)); return [r * Math.cos(a), h, r * Math.sin(a), ...norm([r * 1.5 * Math.cos(a), 1, r * 1.5 * Math.sin(a)])]; });
      const box = [];
      [[0, 1, 2], [1, 2, 0], [2, 0, 1]].forEach(([i, j, k]) => [-1, 1].forEach((d) => [[-1, -1], [1, -1], [-1, 1], [-1, 1], [1, -1], [1, 1]].forEach(([u, v]) => { const q = [0, 0, 0], n = [0, 0, 0]; q[i] = d * .5; q[j] = u * .5; q[k] = v * .5; n[i] = d; box.push(...q, ...n); })));
      this.box = mesh(gl, [3, 3], box);
      this.puffs = { sizes: [4, 2], stride: 6, buf: gl.createBuffer(), n: 0 };

      this.nz = texture(gl, noisePicture(512), 512, 512); this.waves = texture(gl, wavePicture(256), 256, 256);
      this.sand = plain(gl, 128, 128, 128, 255); this.bark = plain(gl, 128, 128, 110, 255); this.none = plain(gl, 0, 0, 0, 255);
      const dots = Math.min(small ? 1280 : 2048, gl.getParameter(gl.MAX_TEXTURE_SIZE));
      this.shadow = target(gl, dots, dots); this.softA = target(gl, dots >> 1, dots >> 1); this.softB = target(gl, dots >> 1, dots >> 1);
      const long = Math.min(4096, gl.getParameter(gl.MAX_TEXTURE_SIZE)); this.isles = target(gl, long, long >> 3); this.still = target(gl, 1024, 1024);
      const tile = small ? 384 : 512; this.baked = target(gl, tile * 4, tile * 2); this.sunIn = {}; this.least = gl.getExtension('EXT_blend_minmax');
      this.corners = { nut: [0, 0], bed0: [1, 0], bed1: [2, 0], bedWhite: [3, 0], boat: [0, 1], ski0: [1, 1], ski1: [2, 1], tow: [3, 1] };
      deep(gl, this.baked);
      this.spin = turnY(-.35);
      this.rays = true;
    }
    // The big shapes are made one after the other with a short break between them, so the page never freezes on a slow phone
    async build() {
      const { gl } = this;
      const all = {
        bird: () => seagull(gl), boat: () => { const b = longtail(gl); this.knot = b.knot; return b.mesh; }, ribbons: () => ribbons(gl), tow: () => speedBoat(gl), nut: () => coconut(gl), flyer: () => flyer(gl),
        ski0: () => jetSki(gl, [.78, .035, .025], [.95, .34, .02], [.02, .12, .48], [.022, .016, .014], false), ski1: () => jetSki(gl, [.98, .56, .02], [.85, .08, .26], [.02, .36, .40], [.075, .032, .014], true),
        bed0: () => sunbed(gl, [.78, .05, .03]), bed1: () => sunbed(gl, [.03, .20, .62]), bedWhite: () => sunbed(gl, [.86, .84, .78]),
        board0: () => surfboard(gl, [.02, .40, .44], [.95, .55, .05]), board1: () => surfboard(gl, [.96, .58, .04], [.80, .06, .05]),
      };
      await new Promise((ok) => setTimeout(ok)); if (gl.isContextLost()) return; Object.assign(this, windChime(gl));
      for (const name of Object.keys(all)) {
        await new Promise((ok) => setTimeout(ok)); if (gl.isContextLost()) return;
        detail = small && name !== 'nut' && name !== 'bird' ? .6 : 1; this[name] = all[name](); detail = 1;
      }
    }
    material(name, img) { if (img) { this.gl.deleteTexture(this[name]); this[name] = texture(this.gl, img); } }
    size(w, h, sw, sh) {                                                   // the whole picture, and the smaller one for sand and sea
      if (this.w === w && this.h === h && this.sw === sw) return;
      this.w = w; this.h = h; this.sw = sw;
      const lw = Math.max(32, Math.round(w / 5)), lh = Math.max(32, Math.round(h / 5));
      [this.open, this.beams, this.front, this.haze, this.soil].forEach((t) => { if (t) { this.gl.deleteTexture(t.t); this.gl.deleteFramebuffer(t.f); if (t.d) this.gl.deleteRenderbuffer(t.d); } });
      this.open = target(this.gl, lw, lh); this.beams = target(this.gl, lw, lh);
      this.front = deep(this.gl, target(this.gl, Math.max(32, sw * .6 | 0), Math.max(32, sh * .6 | 0)));
      this.haze = target(this.gl, this.front.w, this.front.h);
      this.soil = sw < w * .9 ? deep(this.gl, target(this.gl, sw, sh)) : null;
    }

    // The gallery's name and the footsteps, as white soft shapes on black: the shader presses them into the sand
    write(text, wide) {
      if (!text) return;
      const w = 1024, h = 2048, most = 5, [metres, part] = WRITTEN(wide), box = w * part;        // the name is in a square at the top, below it is room for footsteps
      const c = document.createElement('canvas'); c.width = w; c.height = h;
      const x = c.getContext('2d');
      x.fillStyle = '#000'; x.fillRect(0, 0, w, h); x.fillStyle = x.strokeStyle = '#fff'; x.textAlign = 'center'; x.textBaseline = 'alphabetic'; x.lineJoin = x.lineCap = 'round';
      const font = (s) => { x.font = '600 ' + s + 'px Kanit, "Noto Sans Thai", sans-serif'; };
      // Thai has no spaces between words, so ask the browser where words end when it can tell us
      const words = window.Intl && Intl.Segmenter ? [...new Intl.Segmenter('th', { granularity: 'word' }).segment(text)].map((s) => s.segment) : text.split(/(\s)/);
      let s = Math.round(230 * part), lines;
      for (; s > 16; s -= 4) {
        font(s); lines = [''];
        words.forEach((o) => { const l = lines[lines.length - 1]; if (l && x.measureText(l + o).width > box * .88) lines.push(o.trimStart()); else lines[lines.length - 1] = l + o; });
        if (lines.length <= most && lines.length * s * 1.32 < box * .92 && lines.every((l) => x.measureText(l).width < box * .92)) break;
      }
      lines = lines.slice(0, most);
      if ('filter' in x) x.filter = 'blur(' + 7 * part + 'px)';
      const top = (box - lines.length * s * 1.32) / 2 + s * 1.02;
      lines.forEach((l, i) => { x.fillText(l.trim(), w / 2, top + i * s * 1.32); x.lineWidth = s * .035; x.strokeText(l.trim(), w / 2, top + i * s * 1.32); });
      if ('filter' in x) x.filter = 'none';

      // The little story: two people came along the beach, stood here side by side, wrote the name, and then the wave comes
      const m = w / metres, end = top + (lines.length - 1) * s * 1.32 + s * .30 + .24 * m;       // m = dots in one metre, end = where they stand
      const dent = (px, py, rx, ry, deep) => {                              // one soft dent
        x.save(); x.translate(px, py); x.scale(rx, ry); const g = x.createRadialGradient(0, 0, 0, 0, 0, 1);
        g.addColorStop(0, `rgba(255,255,255,${deep})`); g.addColorStop(.62, `rgba(255,255,255,${deep * .92})`); g.addColorStop(1, 'rgba(255,255,255,0)');
        x.fillStyle = g; x.beginPath(); x.arc(0, 0, 1, 0, 7); x.fill(); x.restore();
      };
      const foot = (px, py, turn, side, long) => {                          // a bare foot: heel, outer edge, ball, five toes. side: -1 = left, 1 = right
        x.save(); x.translate(px, py); x.rotate(turn); x.scale(long * m, long * m);
        dent(0, .34, .150, .170, .95); dent(side * .050, .07, .150, .330, .66); dent(-side * .005, -.18, .220, .175, .90);
        [[-.125, -.400, .078, .092], [-.022, -.428, .054, .064], [.060, -.402, .049, .058], [.128, -.358, .045, .052], [.184, -.302, .040, .046]].forEach(([u, v, a, b]) => dent(side * u, v, a, b, .85));
        x.restore();
      };
      const path = (d) => w / 2 + m * (.17 * d + .10 * Math.sin(d * 1.5));
      [[-.25, .27, .60, .11], [.23, .225, .49, .085]].forEach(([beside, long, step, apart], who) => {
        [-1, 1].forEach((side) => foot(path(0) + (beside + side * (apart + .015)) * m, end + (who ? .02 : 0) * m, side * .15, side, long));
        for (let i = 0; i < 9; i++) {
          const d = .40 + who * .10 + i * step, side = (i + who) % 2 ? 1 : -1, y = end + d * m; if (y > h - .16 * m) break;
          foot(path(d) + (beside + side * apart + (fixed(i, 90 + who) - .5) * .05) * m, y, -Math.atan((path(d + .05) - path(d - .05)) / (.1 * m)) + side * .13 + (fixed(i, 92 + who) - .5) * .12, side, long);
        }
      });
      this.words = texture(this.gl, c);
    }

    // The picture of one object seen from the sun: the brighter, the closer to the sun. Painted once, then the object can look up what lies in its own shadow
    fromSun(shape, m, sun) {
      const { gl } = this, corner = this.corners[shape], thing = this[shape]; if (!corner) return;
      const light = norm([0, 4, 8].map((i) => m[i] * sun[0] + m[i + 1] * sun[1] + m[i + 2] * sun[2])), right = norm(cross(Math.abs(light[1]) < .9 ? [0, 1, 0] : [1, 0, 0], light)), up = cross(light, right), r = thing.far * 1.02;
      const look = [0, 1, 2].flatMap((i) => [right[i] / r, up[i] / r, light[i] / r, 0]).concat([right, up, light].map((v) => -dot(v, thing.middle) / r), 1);
      this.sunIn[shape] = look; const size = this.baked.h / 2;
      gl.viewport(corner[0] * size, corner[1] * size, size, size); gl.useProgram(this.p.self.p); gl.uniformMatrix4fv(this.p.self.u.m, false, look); draw(gl, thing);
    }
    // Everything a shader may ask for. Each shader takes what it knows
    use(name, s, flat) {
      const { gl } = this, { p, u } = this.p[name];
      gl.useProgram(p);
      const n = (k, v) => { if (u[k]) gl.uniform1f(u[k], v); }, v3 = (k, v) => { if (u[k]) gl.uniform3f(u[k], v[0], v[1], v[2]); }, v4 = (k, v) => { if (u[k]) gl.uniform4f(u[k], v[0], v[1], v[2], v[3]); };
      const tex = (k, slot, t) => { if (u[k]) { gl.activeTexture(gl.TEXTURE0 + slot); gl.bindTexture(gl.TEXTURE_2D, t); gl.uniform1i(u[k], slot); } };
      const m4 = (k, m) => { if (u[k]) gl.uniformMatrix4fv(u[k], false, m); };
      m4('vp', flat === 'shadow' ? s.shadowVp : s.vp); v3('eye', s.eye); v3('sun', s.sun); n('time', s.time); n('mask', flat === 'shadow' ? 2 : flat ? 1 : 0); tex('heights', 3, flat ? this.none : this.shadow.t);
      v4('shore', s.shore); v3('shadowAt', s.shadowAt);
      tex('nz', 0, this.nz); if (!flat) tex('shadows', 1, this.softB.t); n('shadowN', this.softB.w); if (!flat) { tex('isles', 5, this.isles.t); tex('still', 6, this.still.t); } if (s.stillAt) v3('stillAt', s.stillAt);
      return { u, n, v3, v4, tex, m4 };
    }
    palms(s, list, flat) {
      const { gl } = this;
      let q = this.use('frond', s, flat);
      list.forEach((t) => { q.v3('crown', t.crown); q.n('big', t.big); q.n('wild', t.wild || 1); q.n('dim', t.dim || 1); q.n('fat', flat ? (s.shadowAt[2] < 3 ? 1.15 : 1.7) : t.fat || 1); draw(gl, flat ? this.rough : this.crown); });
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
    // Real physics for the wind chime: eight small pendulums. 0 to 5 are the tubes, 6 is the knocker with the leaf, 7 is the whole chime.
    // The wind pushes the leaf, the knocker hits the tubes, the tubes swing away and bump into each other. For each we remember [angle x, angle z, speed x, speed z]
    shake(t) {
      const STEP = 1 / 120, HIGH = .23;                                    // small steps, so it moves the same on every phone. HIGH = how far below the top the knocker hangs
      if (!this.sway || t < this.swayAt - .1 || t - this.swayAt > 1) { this.sway = Array.from({ length: 8 }, () => [0, 0, 0, 0]); this.swayAt = t - 1.6; }      // (it already moves when we first see it)
      const w = this.sway, home = TUBES.map((_, i) => { const a = i / TUBES.length * Math.PI * 2 + .3; return [Math.cos(a) * RING, Math.sin(a) * RING]; });
      const hit = (A, B, from, to, close) => {                             // do these two touch? Then they push each other away
        const x = to[0] + B[0] * HIGH - from[0] - A[0] * HIGH, z = to[1] + B[1] * HIGH - from[1] - A[1] * HIGH, d = Math.hypot(x, z) || 1; if (d >= close) return;
        const nx = x / d, nz = z / d, meet = (B[2] - A[2]) * nx + (B[3] - A[3]) * nz, push = (close - d) / HIGH / 2, kick = meet < 0 ? -meet * .85 : 0;
        A[0] -= nx * push; A[1] -= nz * push; B[0] += nx * push; B[1] += nz * push; A[2] -= nx * kick; A[3] -= nz * kick; B[2] += nx * kick; B[3] += nz * kick;
      };
      for (; this.swayAt < t; this.swayAt += STEP) {
        const now = this.swayAt, gust = .55 + .45 * Math.sin(now * 1.1 + 1), wx = gust * (3.2 * Math.sin(now * 4.1) + 1.6 * Math.sin(now * 6.7 + 1)), wz = gust * (2.6 * Math.sin(now * 3.7 + 2) + 1.4 * Math.sin(now * 5.9));
        w.forEach((o, i) => {
          const back = i === 7 ? 6.5 : i === 6 ? 18 : 9.8 / (.10 + TUBES[i] * .62), catches = i === 7 ? .10 : i === 6 ? 1.15 : .22;      // shorter ones swing faster, the leaf catches most of the wind
          o[2] += (-back * o[0] - .55 * o[2] + wx * catches) * STEP; o[3] += (-back * o[1] - .55 * o[3] + wz * catches) * STEP; o[0] += o[2] * STEP; o[1] += o[3] * STEP;
        });
        for (let i = 0; i < 6; i++) { hit(w[6], w[i], [0, 0], home[i], .070); hit(w[i], w[(i + 1) % 6], home[i], home[(i + 1) % 6], .040); }
      }
      return w;
    }
    bells(s, flat) {
      if (!this.chimeLeaf) return;
      const q = this.use('thing', s, flat), t = s.time, w = this.shake(t), lean = ([x, z]) => times(turnZ(x), turnX(-z));      // hang to the side: x = right, z = towards us
      const top = chain(move(...s.chime.slice(0, 3)), lean(w[7]), turnY(.45 * Math.sin(t * .8)), size3(s.chime[3], s.chime[3], s.chime[3]));
      q.n('kind', 5.3); q.v4('tile', [0, 0, 0, 0]);
      const put = (shape, m) => { q.m4('m', m); draw(this.gl, this[shape]); };
      put('chimeTop', top);
      TUBES.forEach((_, i) => { const a = i / TUBES.length * Math.PI * 2 + .3; put('chimeTube' + i, chain(top, move(Math.cos(a) * RING, -.022, Math.sin(a) * RING), lean(w[i]), turnY(i * 1.3 + .7 * Math.sin(t * 1.4 + i)))); });
      const knock = chain(top, lean(w[6]));
      put('chimeKnock', knock);
      put('chimeLeaf', chain(knock, move(0, -.545, 0), turnZ(clamp(w[6][2] * .16, -.6, .6)), turnX(clamp(-w[6][3] * .16, -.6, .6)), turnY(.9 * Math.sin(t * 2.2) + .3 * Math.sin(t * 5.1))));
    }

    // Everything that makes the beach lively: boats, jet skis, a parasail, parasols, buoys, a coconut
    life(s, flat) {
      const { gl } = this, q = this.use('thing', s, flat), t = s.time;
      const RED = [.78, .045, .03], WHITE = [.90, .88, .84], YELLOW = [.98, .60, .03], DARK = [.025, .028, .035];
      if (flat === 'bake') { gl.enable(gl.DEPTH_TEST); gl.bindFramebuffer(gl.FRAMEBUFFER, this.baked.f); gl.viewport(0, 0, this.baked.w, this.baked.h); gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); } else q.tex('baked', 2, this.baked.t);
      const put = flat === 'bake' ? (shape, m) => this.fromSun(shape, m, s.sun) : (shape, m, kind, a, b) => {
        const corner = !flat && this.corners[shape]; if (!flat && !inside(this[shape], m, s)) return; q.v4('tile', corner ? [...corner, 1, 0] : [0, 0, 0, 0]); if (corner) q.m4('sunIn', this.sunIn[shape]);
        q.n('kind', kind); q.v3('paint', a); q.v3('paint2', b || a); q.m4('m', m); draw(gl, this[shape]); };

      // a parasol, two beds and a surfboard in the sand
      s.parasols.forEach(([x, z, a, b], i) => {
        const y = groundAt(x, z), base = chain(move(x, y, z), turnY(.5 + i * 1.3), turnZ(.13 + .012 * Math.sin(t * 1.3 + i)));
        put('stick', chain(base, move(0, 2.15, 0), size3(.022, 2.3, .022)), 5, WHITE);
        put('shade', chain(base, move(0, 1.72, 0), size3(1.12, .46, 1.12)), 6, a, b);
        [-1, 1].forEach((d) => {
          const bed = chain(move(x + d * .62, y, z + .35), turnY(-.12 * d));
put(d > 0 ? 'bed' + i : 'bedWhite', bed, 5.2, WHITE);
        });
        put('board' + i, chain(move(x - 1.75, y + .72, z - .1), turnZ(.14), turnX(-.06)), 5.2, WHITE);
      });
      if (flat === 'shadow') return;

      put('nut', chain(move(...s.nut), turnY(-.25), turnX(.42), turnZ(.10), size3(1.12, 1.12, 1.12)), 5.2, WHITE);
      // the rope of buoys around the swimming area
      for (let i = 0; i < 9; i++) { const x = -10.5 + i * 2.6; put('bead', chain(move(x, -.56 + .05 * Math.sin(t * 1.5 + i * 1.7), -23 + .35 * Math.sin(i * 2.1)), size3(.15, .15, .15)), 5, i % 2 ? WHITE : [.95, .22, .02]); }

      // the longtail boat, rocking on the waves, with ribbons at its nose for good luck
      const boat = chain(move(s.boat[0], -.52 + .05 * Math.sin(t * 1.1), s.boat[1]), turnY(s.boat[2]), turnX(.045 * Math.sin(t * .9)), turnZ(.018 * Math.sin(t * 1.1 + 1)));
put('boat', boat, 5.2, WHITE);
      put('ribbons', chain(boat, move(...this.knot), turnX(.10 * Math.sin(t * 2.1)), turnZ(-.10 + .09 * Math.sin(t * 2.7 + 1))), 5.2, WHITE);

      // two jet skis with riders
      s.jets.forEach((j, i) => {
        const bump = Math.sin(t * 6.5 + i * 2), m = chain(move(j[0], -.38 + .07 * bump, j[1]), turnY(j[2] > 0 ? 0 : Math.PI), turnZ(.13 + .05 * bump), turnX(.10 * Math.sin(t * 1.3 + i)), size3(1.12, 1.12, 1.12));
        put('ski' + i, m, 5.2, WHITE);
      });

      // a parasail far out, pulled by a small white boat
      const [px1, py1, pz1] = s.sail, sway = .10 * Math.sin(t * .7);
      const wing = chain(move(px1, py1, pz1), turnZ(sway), turnX(.35));
      put('shade', chain(wing, size3(3.6, 2.5, 3.6)), 6, RED, YELLOW);
      [-1, 1].forEach((d) => put('stick', chain(wing, move(2.6 * d, .1, 0), turnZ(-.52 * d), size3(.03, 5.0, .03)), 5, DARK));
      put('flyer', chain(wing, move(0, -4.62, 0), turnX(-.35), turnY(.5), size3(1.15, 1.15, 1.15)), 5.2, WHITE);
put('tow', chain(move(px1 + 12, -.28 + .05 * Math.sin(t * 1.4), pz1 - 4), turnZ(.09 + .02 * Math.sin(t * 1.4 + 1))), 5.2, WHITE);
    }
    // Drops fly up behind a jet ski, spread out and fall
    spray(s) {
      const { gl } = this, p = [], t = s.time;
      s.jets.forEach(([x, z, d], i) => {
        for (let k = 0; k < (small ? 44 : 70); k++) {
          const a = (t * 1.25 + fixed(k, 71 + i)) % 1, tail = k % 3, r1 = fixed(k, 73), r2 = fixed(k, 74) - .5;
          const up = tail ? 1.9 + 1.7 * r1 : 3.4 + 1.6 * r1, back = tail ? .6 + a * 3.2 : 1.5 + a * 4.6;
          const q = [x - d * (back - (tail ? .9 : 0)), -.45 + up * a - 4.3 * a * a, z + (tail ? Math.sign(r2) * (.35 + a * 1.9 * (.5 + r1)) : r2 * 1.3 * a), k + .98 * Math.pow(1 - a, 1.2) * Math.min(1, a * 9)];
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
      // --- 1. shadows, seen from the sun. Leaves move slowly, so every second picture gets new ones. A jump (new scene, fast scrolling) always does
      const old = this.shadowAt; this.odd = !this.odd;
      if (!old || this.odd || Math.hypot(s.shadowAt[0] - old[0], s.shadowAt[1] - old[1]) > .2 || Math.abs(s.shadowAt[2] - old[2]) > .05) {
      this.shadowAt = s.shadowAt;
      gl.clearColor(1, 1, 1, 1);
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.shadow.f); gl.viewport(0, 0, this.shadow.w, this.shadow.h);
      gl.clear(gl.COLOR_BUFFER_BIT);
      if (this.least) { gl.enable(gl.BLEND); gl.blendEquation(this.least.MIN_EXT); }      // where things lie over each other, the highest one counts
      this.palms(s, s.casters, 'shadow');
      if (s.near) { this.posts(s, 'shadow'); this.cloths(s, 'shadow'); }
      if (this.least) { gl.blendEquation(gl.FUNC_ADD); gl.disable(gl.BLEND); }
      const edge = Math.min(1.8, Math.max(.6, .0072 * this.softB.w / (2 * s.shadowAt[2])));      // about 1.5 cm soft, however much beach the picture covers
      [[this.softA, this.shadow, 1, 0], [this.softB, this.softA, 0, 1]].forEach(([to, from, x, y]) => {
        gl.bindFramebuffer(gl.FRAMEBUFFER, to.f); gl.viewport(0, 0, to.w, to.h); const b = this.use('soft', s, 'light'); b.tex('tex', 1, from.t); gl.uniform2f(b.u.size, x * edge / to.w, y * edge / to.h); draw(gl, this.full);
      });
      } else s.shadowAt = old;                                           // the older picture lies where it was painted

      // --- the islands and the shadows of the parasols are painted once, and again only if the screen is turned (then the sun stands somewhere else)
      const turned = w > h; if (this.isles && this.turned !== turned) {
        this.turned = turned; gl.bindFramebuffer(gl.FRAMEBUFFER, this.isles.f); gl.viewport(0, 0, this.isles.w, this.isles.h); this.use('bake', s, 'light'); draw(gl, this.full);
        gl.bindTexture(gl.TEXTURE_2D, this.isles.t); gl.generateMipmap(gl.TEXTURE_2D); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
        gl.clearColor(1, 1, 1, 1); gl.bindFramebuffer(gl.FRAMEBUFFER, this.still.f); gl.viewport(0, 0, this.still.w, this.still.h); gl.clear(gl.COLOR_BUFFER_BIT);
        this.life({ ...s, shadowVp: s.stillVp }, 'shadow'); this.life(s, 'bake'); gl.disable(gl.DEPTH_TEST);
      }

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
      const around = Math.atan(s.lens[0] * 1.35) * 2 + .5, start = Math.atan2(s.fwd[2], s.fwd[0]) - around / 2;
      const ground = (name) => {                                           // scene 1 looks straight down, so there the ground goes all the way around
        const q = this.use(name, s); gl.uniform2f(q.u.fan, s.near ? start : 0, s.near ? around / Math.PI / 2 : 1);
        if (name === 'laid') { q.tex('done', 2, this.soil.t); q.v3('dots', [1 / w, 1 / h, .6 / this.soil.h]); }
        else {
          q.tex('sandMap', 2, this.sand); q.tex('waves', 3, this.waves); q.tex('words', 4, this.words || this.none);
          q.n('hasWords', this.words && s.wordsAt ? 1 : 0); q.v4('wordsAt', s.wordsAt || [0, 0, 1, 1]); q.v4('ball', [...s.ball, BALL_R]); q.v4('nut', [...s.nut, .095]); q.v3('boat', s.boat); q.v4('jetA', s.jets[0]); q.v4('jetB', s.jets[1]);
        }
        draw(gl, s.near ? this.fan : this.land);
      };
      const heaven = (name) => {
        const q = this.use(name, s); q.v3('R', s.right); q.v3('U', s.up); q.v3('F', s.fwd); gl.uniform2f(q.u.lens, s.lens[0], s.lens[1]);
        if (name === 'skyLaid') { q.tex('done', 2, this.soil.t); q.v3('dots', [1 / w, 1 / h, 0]); }
        draw(gl, this.full);
      };
      gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL);
      if (this.soil) { gl.bindFramebuffer(gl.FRAMEBUFFER, this.soil.f); gl.viewport(0, 0, this.soil.w, this.soil.h); gl.clear(gl.DEPTH_BUFFER_BIT); ground('land'); heaven('sky'); }
      gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, w, h); gl.clear(gl.DEPTH_BUFFER_BIT);
      if (s.near) {
        const q = this.use('ball', s);
        q.m4('m', chain(move(...s.ball), this.spin, size3(BALL_R, BALL_R, BALL_R)));
        q.n('low', s.ball[1] - BALL_R); draw(gl, this.round);
        this.posts(s);
        this.life(s);
      }
      this.palms(s, s.trees);
      ground(this.soil ? 'laid' : 'land');
      heaven(this.soil ? 'skyLaid' : 'sky');
      let q;
      if (s.near) this.spray(s);
      if (s.gulls) {
        q = this.use('gull', s);
        s.gulls.forEach((g) => { q.v3('at', g.at); q.v4('fly', g.fly); gl.uniform2f(q.u.beat, ...g.beat); draw(gl, this.bird); });
      }
      if (s.near) this.cloths(s);                                        // the net last: birds, boats and sky are all behind it

      // --- 4. things close to the lens are out of focus: draw them apart, blur them, and lay them over the sharp beach
      gl.disable(gl.DEPTH_TEST);
      // Soft light and blur have no fine lines. So they are painted in a small picture, which is then laid over the sharp one
      const layer = (paint, below) => {
        gl.bindFramebuffer(gl.FRAMEBUFFER, this.haze.f); gl.viewport(0, 0, this.haze.w, this.haze.h);
        paint();
        gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, w, h);
        gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, below); this.use('over', s).tex('tex', 1, this.haze.t); draw(gl, this.full); gl.disable(gl.BLEND);
      };
      const soft = (away, paint, much = 1) => {
        gl.bindFramebuffer(gl.FRAMEBUFFER, this.front.f); gl.viewport(0, 0, this.front.w, this.front.h);
        gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
        paint();
        // how large is the disc? opening of the lens (55 mm / 1.8 = 30 mm) and how far from the sharp distance (12 m)
        const r = Math.max(.0006, much * .0305 * Math.abs(1 / Math.max(away, .5) - 1 / 12) / (4 * s.lens[1]));
        layer(() => { const b = this.use('blur', s); b.tex('tex', 1, this.front.t); gl.uniform2f(b.u.size, r * h / w, r); draw(gl, this.full); }, gl.ONE_MINUS_SRC_ALPHA);
      };
      if (s.leaves.length) soft(3.6, () => this.palms(s, s.leaves));
      if (s.veil) layer(() => { this.use('veil', s).n('wide', w / h); draw(gl, this.full); }, gl.ONE);
      if (s.showChime) soft(s.eye[2] - s.chime[2], () => { gl.enable(gl.DEPTH_TEST); this.bells(s); gl.disable(gl.DEPTH_TEST); }, .42);      // a little sharper than a real lens would show it, it is the star of this scene

      // --- 5. light on the lens
      if (rays) layer(() => {
        q = this.use('lens', s);
        q.tex('rays', 1, this.beams.t); q.tex('open', 2, this.open.t); gl.uniform2f(q.u.at, s.sunAt[0], s.sunAt[1]); q.n('wide', w / h); q.n('much', s.sunSeen); draw(gl, this.full);
      }, gl.ONE);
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

  const WRITTEN = (wide) => (wide > 1 ? [2.9, .80] : [2.0, .71]);              // the picture with the name: how many metres wide, and how much of that the name may use
  function sceneOne(t, wide) {
    const up = mix(5.4, 4.2, smooth(-.5, CUT[0] + .6, t)) * (wide > 1 ? 1.12 : 1);
    return [(wide > 1 ? -23.05 : -23.5) - t * .30, up - .5, SHORE - coast(-24.6) + .42 + (wide > 1 ? .4 : 0), -Math.PI / 2, -1.33, .015 * Math.sin(t), seen(wide)];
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
  let running = false, canvas = null, gl = null, beach = null, head = null, sound = null;
  let introTime = -1, playing = false, finish = null, ready = false;
  let last = 0, clock = 0, scale = 1, frames = 0, slowOnes = 0, stuck = 0, lag = 0, drawnAt = '', rest = 0, lazy = false;
  let good = 0, tried = false, tries = 3;                // good = how long it runs well, tried = we just gave it more work, tries = how often we may still try
  let watcher = null, bounce = null, warm = 0;
  let held = false, lead = 0, cover = null;              // held = the film waits for a tap. cover = the dark screen before it. lead = seconds the dark gets to fade before the film's clock starts

  const START = 34.0;                                    // the sea starts at a moment when a wave is about to run up

  const sharpest = () => Math.min(window.devicePixelRatio || 1, small ? 2 : 1.5);      // dots per point. More than this nobody can see, but the phone gets warm
  function measure() {
    const w = Math.max(1, Math.round(canvas.clientWidth * scale)), h = Math.max(1, Math.round(canvas.clientHeight * scale));
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    // Sand and sea need fewer dots than the rest, only the name in the sand (scene 1) wants a few more
    const soil = small ? Math.min(scale, Math.max(1, scale * (playing && introTime < CUT[0] ? .75 : .58))) : scale;
    beach.size(w, h, Math.round(canvas.clientWidth * soil), Math.round(canvas.clientHeight * soil));
  }

  // Collects where everything is in this moment
  // The wing rig, "inverse kinematics" like in Blender: we only say where the TIP of the wing is, and the elbow finds its own place.
  // Shoulder, elbow and tip are a triangle and we know the length of all three sides, so school maths gives the angles
  function wing(tipX, tipY) {
    const arm = .45, hand = .55, far = Math.min(Math.hypot(tipX, tipY), (arm + hand) * .999);
    const up = Math.atan2(tipY, tipX) + Math.acos(clamp((arm * arm + far * far - hand * hand) / (2 * arm * far), -1, 1));         // the elbow is always above the line from shoulder to tip
    return [up, Math.atan2(tipY - arm * Math.sin(up), tipX - arm * Math.cos(up))];
  }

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
    const casters = one ? [{ crown: [-27.4, 4.6, SHORE - .9], big: 1.45, wild: 1.3 }, { crown: [wide > 1 ? -19.5 : -20.4, 5.0, SHORE + .1], big: 1.5, wild: 1.3 }]
      : [left, { crown: [2.05, 4.6, -3.7], big: 1.5, wild: 1.2 }, { crown: [wide > 1 ? -1.6 : -.35, 4.4, -1.55], big: 1.35, wild: 1.2 }, { crown: [wide > 1 ? 5.6 : 3.6, 4.9, -6.6], big: 1.4, wild: 1.2 }];
    // further down the page the shade walks along with the customer, so there are always leaves moving on the sand
    if (stay > .3) casters.splice(1, 3, { crown: [mix(2.05, 1.6, stay), 4.6, z - 3.9], big: 1.5, wild: 1.2 }, { crown: [-1.9, 4.7, z - 6.4], big: 1.45, wild: 1.2 });
    // looking straight down you see only a small piece of sand, so the shadow picture covers only that piece, and every leaf gets sharp
    // (not at the end of the page: there the ground goes down into the sea, and the shadows fall further away)
    const left1 = document.documentElement.scrollHeight - innerHeight - scrollY, near1 = page ? smooth(.93, 1, stay) * smooth(innerHeight * 1.1, innerHeight * 2.2, left1) : 0;
    const at = one ? [-24.6, SHORE + 2] : stay > .3 ? [0, z - .4 - .06 * near1] : [0, mix(-1.4, -2.2, smooth(DOLLY[0], DOLLY[1], intro ? t : 9))], ex = one ? 7 : wide > 1 ? mix(7.5, 2.05, near1) : mix(5.2, 1.85, near1);
    const k = sun[0] / sun[1], l = sun[2] / sun[1];
    const fromSun = (at, ex) => [1 / ex, 0, 0, 0, -k / ex, -l / ex, 0, 0, 0, 1 / ex, 0, 0, -at[0] / ex, -at[1] / ex, 0, 1], shadowVp = fromSun(at, ex);
    const stillAt = [2.6, -7.6, 8];                      // the beach with the parasols: their shadow stands still, so it's painted only once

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
      const speed = .050 * mix(.8, 1.2, fixed(i, 61)), start = fixed(i, 62) * 1.7 + i * .13, w = wide > 1 ? 24 : 11, back = i % 3 === 1 ? -1 : 1;
      // where the bird is a little earlier or later. From that it knows where to look, and how far to lean into the turn, like a bicycle
      const here = (later) => {
        const q = (clock + later) * speed + start, u = ((q % 1.7) + 1.7) % 1.7 - .35, a = (clock + later) * .42 + i * 2.1;
        return [mix(-w, w, u) * back + 1.1 * Math.sin(a * 1.3), 7.5 + fixed(i, 64) * 7.5 + .5 * Math.sin(a * .9 + 1), -20 - fixed(i, 65) * 12 + 2.6 * Math.sin(a)];
      };
      const [p0, p1, p2] = [-.25, 0, .25].map(here), way = (a, b) => Math.atan2(a[0] - b[0], a[2] - b[2]), y1 = way(p0, p1), y2 = way(p1, p2), bend = Math.atan2(Math.sin(y2 - y1), Math.cos(y2 - y1)) * 4;
      const power = smooth(-.1, .5, Math.sin(clock * .7 + i * 2)), at1 = clock * mix(8, 10, fixed(i, 63)) + i * 2;                    // some strokes, then it glides
      return { at: [p1[0], p1[1] - .06 * Math.cos(at1) * power, p1[2]], fly: [y1, .07 + .05 * power, mix(1.0, 1.35, fixed(i, 66)), clamp(bend * .75, -.6, .6) + .05 * Math.sin(clock * .9 + i)], 
        // the path of the wing tip: stretched far out on the way down, pulled in on the way up. When it glides the tip hardly moves
        beat: wing(.972 - power * (.02 + .15 * Math.max(0, Math.cos(at1))), .035 + (.40 * Math.sin(at1) - .02) * power + .012 * Math.sin(clock * 1.7 + i)) };
    });
    // jet skis cross the bay from both sides. In the film they are timed to pass in scene 2 and in scene 3
    const lap = (v, from) => ((from + v * (clock - START)) % 76 + 76 * 3) % 76 - 38;
    const jets = [[lap(6.2, 14.4), -26, 1, 0], [-lap(6.6, 1.7), -37, -1, 0]];
    const [metres, part] = WRITTEN(wide);
    return {
      time: clock, eye, right, up, fwd, lens, vp, sun, sunAt, sunSeen, shore, trees, leaves, casters, shadowVp, shadowAt: [at[0], at[1], ex], stillAt, stillVp: fromSun(stillAt, stillAt[2]), net, ball, gulls,
      near: !one && stay < .95, showChime: two, veil: two, chime: wide > 1 ? [-.70, 1.73, 1.02, .84] : [-.435, 1.93, 1.10, 1],
      jets, nut: wide > 1 ? [1.47, groundAt(1.47, -2.6) + .085, -2.6] : [-.60, groundAt(-.60, -2.5) + .085, -2.5], boat: wide > 1 ? [-7.5, -33, -.48] : [-4.3, -33, -.48], sail: [mix(-9, 9, .5 + .5 * Math.sin(clock * .045 - 1.9)), 11.5, -62],
      parasols: [[-2.75, -10.4, [.86, .06, .04], [.92, .90, .86]], [8.4, -9.4, [.03, .22, .72], [.92, .90, .86]]],
      wordsAt: one ? [(wide > 1 ? -25.1 : -24.75) + metres * (1 - part / 2), SHORE - coast(-24.6) + (wide > 1 ? 3.0 : 1.22), metres, metres * 2] : null,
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
    if (sound) sound.level();
    if (!ready) return;                                                 // textures are still on their way
    const dt = Math.min(raw, .05);

    if (playing) {
      if (held && introTime >= 0) return;                               // everything is painted and waits behind the dark screen
      if (lead > 0 && introTime >= 0) lead = Math.max(0, lead - raw);
      else if (introTime >= 0) introTime += raw;                        // real time, so it is 7 seconds on every phone
      else if (++warm > 2) introTime = 0;                               // two hidden frames first: the graphics chip is warming up
      clock = START + Math.max(0, introTime) - lead;
      // struggling? Fewer pixels, then no rays. Far too slow even then: go straight to the photos
      lag = raw > .2 ? lag + 1 : 0;
      if (lag > 1) { scale = Math.max(.45, scale * .62); beach.rays = false; }
      else if (raw > .040 && raw <= .2 && introTime > .3) scale = Math.max(Math.min(1.2, scale), scale * .94);      // never so few that you can see them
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
        if (slowOnes > 36) {
          if (tried) tries--;                                              // that was too much for this phone
          tried = false; good = 0;
          if (scale > 1.5) scale = Math.max(1.5, scale * .85); else if (beach.rays) beach.rays = false; else if (!lazy) lazy = true; else scale = Math.max(Math.min(1.1, scale), scale * .9);
        } else if (slowOnes < 6) {                                         // often it was only busy loading photos. When it runs well again, everything comes back, step by step
          tried = false;
          if (++good > 2 && tries > 0 && (lazy || !beach.rays || scale < sharpest())) {
            if (lazy) lazy = false; else if (!beach.rays) beach.rays = true; else scale = Math.min(sharpest(), scale * 1.2);
            tried = true; good = 0;
          }
        } else good = 0;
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
  // The dark screen goes away: softly when the film starts, at once when somebody skips it
  function uncover(softly) {
    const c = cover; cover = null;
    if (!c) return;
    if (softly) { c.classList.add('gone'); setTimeout(() => c.remove(), 1500); } else c.remove();
  }
  function endIntro() {
    playing = held = false; introTime = -1;
    if (sound) sound.end();
    uncover();
    if (canvas) canvas.classList.remove('intro');
    document.body.classList.remove('th-lock');
    enter();
    if (beach && beach.words) { gl.deleteTexture(beach.words); beach.words = null; }
    scale = sharpest(); if (beach) beach.rays = true;      // a slow moment in the film must not make the page blurry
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

  let materials = null, built = null, heard = null;
  // ============================================================
  //  THE SOUND OF THE SEA
  // ============================================================
  // The film has sound: the waves and one of five wind chimes. When it ends the sound fades away.
  // The round button at the top brings the waves back, and then one chime rings quietly every 30 seconds.
  // Most browsers only allow sound after the visitor has touched the page. That's why the film begins with a dark screen: "Tap to start".
  // A browser that allows sound right away doesn't need the tap, there the film starts by itself
  const WAVES = 'beach-waves.mp3', LOOP = [.5, 40.5];    // from second .5 to 40.5 and back again: made so that you can't hear where it starts over
  // The wind chimes, and how much louder each one has to be so that all of them sound equally loud. Capital letters count in file names!
  const CHIMES = { 'chime5.wav': 1.17, 'chime7.wav': 1.05, 'Chime8.wav': 1.7, 'chime9.wav': 1.72, 'chime10.wav': .97 }, EVERY = 30;      // EVERY = seconds between two chimes
  const CREST = 37.9;                                    // the film starts here in the sound: then the big wave breaks just when the water covers the name
  const EAR = '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 9.5v5h3.2l4.8 4V5.5l-4.8 4z" fill="currentColor"/><path class="on" d="M15.5 9.2c1.5 1.6 1.5 4 0 5.600M18 6.5c3 3.200 3 7.800 0 11"/><path class="off" d="M16 9.5l5 5M21 9.5l-5 5"/></svg>';
  const SAY = { en: { sea: 'Sound of the sea', tap: 'Tap to start', click: 'Press any key or click anywhere' }, th: { sea: 'เสียงทะเล', tap: 'แตะเพื่อเริ่ม', click: 'กดปุ่มใดก็ได้ หรือคลิกตรงไหนก็ได้' } };
  const say = (what) => SAY[document.documentElement.lang === 'th' ? 'th' : 'en'][what];
  function seaSound() {
    const b = document.createElement('button'), taps = ['click', 'touchend', 'keydown'], Sound = window.AudioContext || window.webkitAudioContext;
    let on = false, film = false, woken = false, rang = false, slow = false, gone = false, busy = false;      // on = the visitor wants the waves, film = the film is running
    let files = {}, last = '', opening = '', timer = 0;
    let ctx = null, volume = null, play = null, now = 0, rest = 0, tapped = null;
    const show = () => { b.setAttribute('aria-pressed', String(on)); b.title = say('sea'); b.setAttribute('aria-label', b.title); };
    function engine() {
      if (!ctx && Sound && !gone) try { ctx = new Sound(); volume = ctx.createGain(); volume.gain.value = 0; volume.connect(ctx.destination); } catch (_) { ctx = null; }
      return ctx;
    }
    const wake = () => { if (ctx) ctx.resume().catch(() => {}); };
    function load(name) {                                                  // every sound is downloaded once, and only when it's needed
      if (files[name]) return files[name];
      const mine = ctx, all = files, f = all[name] = fetch(name).then((r) => r.arrayBuffer()).then((data) => new Promise((ok, no) => { const p = mine.decodeAudioData(data, ok, no); if (p) p.catch(no); }));      // (old iPhones only know this older way)
      f.catch(() => { delete all[name]; });
      return f;
    }
    // One of the chimes, but never the same twice in a row
    const pick = () => { const rest = Object.keys(CHIMES).filter((n) => n !== last); return last = rest[Math.floor(Math.random() * rest.length)]; };
    // One chime rings. It comes in softly and goes out softly. at = the moment in the sound engine's own time
    async function ring(name, loud, at) {
      const mine = ctx;
      try {
        const bell = await load(name);
        if (ctx !== mine || gone || !(on || film)) return;
        const from = Math.max(ctx.currentTime, at), to = from + bell.duration, top = loud * CHIMES[name], sound = ctx.createBufferSource(), fade = ctx.createGain();
        sound.buffer = bell; sound.connect(fade); fade.connect(volume);
        fade.gain.setValueAtTime(0, from); fade.gain.linearRampToValueAtTime(top, from + .3); fade.gain.setValueAtTime(top, to - 1.3); fade.gain.linearRampToValueAtTime(0, to);
        sound.start(from);
      } catch (_) {}                                                       // this chime is missing: then it's quiet this time
    }
    // Only while the waves are on. Off = no timer, nothing runs
    function chimes() {
      clearInterval(timer);
      if (on) timer = setInterval(() => { if (!document.hidden && ctx && ctx.state === 'running') ring(pick(), .45, 0); }, EVERY * 1000);
    }
    // Sound off means really off: after the fade the whole sound engine closes, so it costs no power and no memory. The button starts a new one
    function close() {
      clearTimeout(rest);
      rest = setTimeout(() => {
        if (on || film || gone || !ctx) return;
        if (busy) return close();
        ctx.close().catch(() => {}); ctx = volume = play = null; files = {}; now = 0;
      }, 5000);
    }
    async function waves() {
      if (play || busy || !ctx) return;
      busy = true;
      try {
        const sea = await load(WAVES);
        if (!gone && (on || film)) {
          const from = film ? CREST + Math.max(0, introTime) - lead : LOOP[0];
          play = ctx.createBufferSource(); play.buffer = sea; play.loop = true; [play.loopStart, play.loopEnd] = LOOP; play.connect(volume); play.start(0, from < LOOP[1] ? from : from - LOOP[1] + LOOP[0]);
        }
      } catch (_) { on = false; show(); chimes(); }                     // no sound is no problem: the photos matter
      busy = false; level();
    }
    // The chime of scene 2. It begins a moment before we see it
    function chime() {
      if (rang) return;
      rang = true; ring(opening || pick(), 1, ctx.currentTime + CUT[0] - .3 - Math.max(0, introTime) + lead);
    }
    // A tap or a key before or during the film allows the sound. The Skip button doesn't count, and neither do keys that only move around
    const first = (e) => {
      if ((e.target && e.target.id === 'btnIntroSkip') || ['Escape', 'Tab', 'Shift', 'Control', 'Alt', 'Meta'].includes(e.key)) return;
      woken = true; wake();
      if (tapped) tapped();
      if (film) { waves(); chime(); level(); }
    };
    const sleep = () => { if (ctx) (document.hidden ? ctx.suspend().catch(() => {}) : (on || film) && wake()); };
    const deaf = () => taps.forEach((t) => document.removeEventListener(t, first, true));
    // Asked for every picture: loud in the film and at the water, softer between the photos, silent while a video plays
    function level() {
      if (!volume) return;
      const left = document.documentElement.scrollHeight - innerHeight - scrollY, video = !$('lightbox').hidden && $('lightbox').querySelector('iframe');
      const want = film ? .9 : !on || video ? 0 : mix(.70, .38, Math.min(stay, smooth(innerHeight * .4, innerHeight * 1.4, left)));
      if (Math.abs(want - now) < .01) return;
      now = want; volume.gain.setTargetAtTime(want, ctx.currentTime, want ? (film ? .25 : .8) : slow ? .8 : .15);
    }
    b.type = 'button'; b.className = 'th-sound'; b.innerHTML = EAR; b.hidden = !Sound; show();
    b.addEventListener('click', () => { on = !on; slow = false; if (on && engine()) { wake(); waves(); } level(); show(); chimes(); if (!on) close(); });
    document.addEventListener('visibilitychange', sleep); $('langSwitch').addEventListener('click', show);
    return {
      button: b, level,
      // a film is coming: get the sound now, so it's there in time
      ready() { if (!engine()) return null; taps.forEach((t) => document.addEventListener(t, first, true)); load(opening = pick()).catch(() => {}); return load(WAVES).catch(() => {}); },
      // Do we need a tap? Then this gives a promise that is kept when the visitor taps
      ask: () => (!ctx || woken || ctx.state === 'running' ? null : new Promise((ok) => { tapped = ok; })),
      film() { tapped = null; film = true; if (ctx && (woken || ctx.state === 'running')) { waves(); chime(); } level(); },
      end() { tapped = null; deaf(); film = false; slow = true; level(); close(); },
      stop() { gone = true; on = false; chimes(); deaf(); clearTimeout(rest); document.removeEventListener('visibilitychange', sleep); if (ctx) ctx.close().catch(() => {}); b.remove(); },
    };
  }

  const theme = {
    // waiting = keep the page hidden, the intro is coming
    start(waiting) {
      if (!running) {
        running = true;
        document.body.classList.add('th-beach');
        // studio name and language move to the top of the page, the buttons stay in the dock at the bottom
        head = document.createElement('div'); head.className = 'th-head';
        sound = seaSound();
        head.append($('brand'), sound.button, $('langSwitch'));
        document.body.prepend(head);
        canvas = document.createElement('canvas'); canvas.className = 'th-scene'; canvas.setAttribute('aria-hidden', 'true');
        document.body.prepend(canvas);
        canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); if (running === true) giveUp(new Error('graphics lost')); });
        try {
          gl = canvas.getContext('webgl', { alpha: false, antialias: true, depth: true, powerPreference: 'high-performance' });
          if (!gl || gl.isContextLost()) throw new Error('no graphics chip');
          inputsOn = 0;
          scale = sharpest(); good = 0; tries = 3; tried = lazy = false;
          beach = new Beach(gl);
          clock = START + 9;
          const mine = beach; if (!waiting) canvas.style.visibility = 'hidden';
          built = mine.build().then(() => { if (beach !== mine) return; canvas.style.visibility = ''; if (!playing) ready = true; }).catch((e) => { if (beach === mine) giveUp(e); });
          materials = Promise.all(['sand', 'bark'].map((n) => loadPicture('beach-' + n + '.jpg').then((img) => { if (beach === mine) mine.material(n, img); })));
          last = performance.now();
          requestAnimationFrame(frame);
        } catch (e) { giveUp(e); }
      }
      const dark = !!(waiting && !calm && beach);
      playing = dark; ready = !dark && !!(beach && beach.board1);          // (board1 is the last shape: then everything is there)
      document.body.classList.toggle('th-dark', dark);
      document.body.classList.toggle('th-lock', dark);
      if (canvas) canvas.classList.toggle('intro', dark);
      if (!dark) uncover();
      else if (!cover) {
        cover = document.createElement('button'); cover.type = 'button'; cover.className = 'th-tap'; cover.tabIndex = -1; document.body.append(cover);
      }
    },

    async intro({ title, skip }) {
      if (!playing) { endIntro(); return; }
      heard = sound && sound.ready();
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
      await built;
      await Promise.race([Promise.all([materials, letters, heard]), new Promise((ok) => setTimeout(ok, 2500))]);
      if (beach && playing) { try { beach.write(title, innerWidth / innerHeight); } catch (_) {} }
      const tap = playing && sound ? sound.ask() : null;
      last = performance.now(); warm = 0; lead = .7; held = !!tap;
      ready = true;
      if (held) {
        const what = matchMedia('(hover: hover)').matches ? 'click' : 'tap', [box, shape] = WORDS[(document.documentElement.lang === 'th' ? 'th_' : 'en_') + what];
        cover.innerHTML = EAR + `<svg class="words ${what}" viewBox="${box}" aria-hidden="true"><path d="${shape}" fill="currentColor"/></svg>`; cover.setAttribute('aria-label', say(what)); cover.tabIndex = 0;
        await Promise.race([tap, done]);
      }
      held = false; if (playing) { uncover(true); if (sound) sound.film(); }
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
      if (sound) { sound.stop(); sound = null; }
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

  // The words on the dark screen, drawn with the font FC Mee Sakul Loop by Fontcraft (fontcraftstudio.com). They are shapes, not letters:
  // the font may not be passed on, so the font file itself is not on this website. Other words need new shapes
  const WORDS = {
    en_tap: ['3 -178 1386 231', 'M57 -158 6 -155V-175H152V-155L100 -158V0H57ZM195 2Q187 2 180 0Q172 -2 166 -6Q160 -11 156 -19Q152 -27 152 -39Q152 -48 156 -56Q159 -63 165 -68Q171 -73 180 -75Q188 -78 197 -78Q207 -78 214 -76Q220 -74 224 -72Q229 -69 231 -65V-69Q231 -78 230 -85Q230 -92 227 -97Q224 -102 218 -105Q212 -108 202 -108Q192 -108 184 -106Q177 -104 172 -101Q166 -98 162 -95V-110Q168 -114 176 -118Q183 -120 194 -123Q204 -125 219 -125Q246 -125 259 -110Q273 -96 273 -67V-51Q273 -39 274 -30Q274 -20 276 -14Q276 -6 278 0H240Q239 -3 238 -7Q238 -11 237 -15Q236 -19 236 -24Q234 -16 229 -11Q225 -6 217 -2Q208 2 195 2ZM212 -15Q222 -15 226 -25Q231 -36 231 -52Q229 -55 226 -58Q224 -60 221 -61Q218 -63 213 -63Q206 -63 200 -57Q194 -52 194 -40Q194 -32 196 -28Q198 -23 200 -20Q202 -18 206 -16Q209 -15 212 -15ZM385 2Q373 2 366 -1Q358 -4 353 -8Q348 -13 345 -19V50H302V-72Q302 -84 302 -93Q301 -102 300 -109Q299 -117 298 -122H336Q337 -119 338 -115Q338 -112 339 -108Q340 -104 340 -98Q342 -106 348 -112Q353 -117 362 -121Q370 -125 384 -125Q410 -125 424 -108Q438 -92 438 -61Q438 -31 424 -14Q410 2 385 2ZM370 -15Q376 -15 381 -18Q386 -22 389 -28Q392 -34 394 -43Q395 -51 395 -61Q395 -71 394 -80Q392 -88 389 -94Q386 -100 381 -104Q376 -108 370 -108Q364 -108 359 -104Q354 -100 351 -94Q348 -88 346 -80Q345 -71 345 -61Q345 -51 346 -43Q348 -34 351 -28Q354 -22 359 -18Q364 -15 370 -15ZM608 -1Q598 2 588 2Q579 2 570 0Q562 -3 555 -8Q549 -13 545 -22Q541 -30 541 -42V-99L524 -98V-118H530Q538 -118 543 -121Q548 -124 550 -132L556 -155H581V-118H607V-102L583 -101V-40Q583 -32 584 -27Q586 -22 588 -20Q590 -17 592 -16Q595 -15 598 -15Q601 -15 603 -15Q606 -16 608 -16ZM686 2Q672 2 659 -2Q647 -7 639 -15Q630 -24 625 -35Q621 -47 621 -61Q621 -76 625 -87Q630 -99 639 -107Q647 -116 659 -120Q672 -125 686 -125Q702 -125 714 -120Q726 -116 734 -107Q743 -99 748 -87Q752 -76 752 -61Q752 -47 748 -35Q743 -24 734 -15Q726 -7 714 -2Q702 2 686 2ZM686 -12Q693 -12 697 -16Q702 -20 704 -26Q707 -33 708 -42Q710 -51 710 -61Q710 -72 708 -81Q707 -90 704 -96Q702 -103 697 -106Q693 -110 686 -110Q680 -110 676 -106Q671 -103 668 -96Q666 -90 664 -81Q663 -72 663 -61Q663 -51 664 -42Q666 -33 668 -26Q671 -20 676 -16Q680 -12 686 -12ZM843 -23Q850 -20 858 -18Q865 -16 873 -14Q881 -12 889 -12Q901 -12 908 -16Q914 -20 914 -27Q914 -30 913 -33Q912 -36 908 -38Q904 -40 897 -43Q890 -46 878 -50Q871 -52 865 -56Q858 -60 854 -64Q849 -69 846 -75Q843 -81 843 -89Q843 -98 848 -105Q852 -112 859 -116Q866 -121 875 -123Q885 -125 895 -125Q907 -125 916 -123Q924 -121 930 -118Q937 -116 942 -112V-99Q936 -102 928 -105Q922 -107 914 -108Q906 -110 897 -110Q888 -110 882 -108Q877 -105 877 -98Q877 -95 878 -92Q880 -90 884 -88Q888 -86 895 -83Q902 -80 912 -77Q930 -71 939 -60Q948 -50 948 -35Q948 -24 943 -17Q939 -10 931 -5Q924 -1 914 1Q904 2 894 2Q882 2 873 0Q863 -2 856 -4Q849 -7 843 -10ZM1045 -1Q1035 2 1024 2Q1015 2 1007 0Q998 -3 992 -8Q985 -13 981 -22Q977 -30 977 -42V-99L960 -98V-118H967Q975 -118 980 -121Q984 -124 986 -132L993 -155H1017V-118H1044V-102L1020 -101V-40Q1020 -32 1021 -27Q1022 -22 1024 -20Q1026 -17 1029 -16Q1032 -15 1035 -15Q1037 -15 1040 -15Q1042 -16 1045 -16ZM1100 2Q1093 2 1085 0Q1078 -2 1072 -6Q1066 -11 1062 -19Q1058 -27 1058 -39Q1058 -48 1061 -56Q1065 -63 1071 -68Q1077 -73 1085 -75Q1094 -78 1103 -78Q1113 -78 1120 -76Q1126 -74 1130 -72Q1134 -69 1137 -65V-69Q1137 -78 1136 -85Q1136 -92 1132 -97Q1130 -102 1124 -105Q1118 -108 1108 -108Q1098 -108 1090 -106Q1082 -104 1078 -101Q1072 -98 1068 -95V-110Q1073 -114 1082 -118Q1089 -120 1100 -123Q1110 -125 1125 -125Q1151 -125 1165 -110Q1179 -96 1179 -67V-51Q1179 -39 1180 -30Q1180 -20 1181 -14Q1182 -6 1184 0H1146Q1145 -3 1144 -7Q1144 -11 1143 -15Q1142 -19 1142 -24Q1140 -16 1135 -11Q1130 -6 1122 -2Q1114 2 1100 2ZM1118 -15Q1128 -15 1132 -25Q1136 -36 1136 -52Q1135 -55 1132 -58Q1130 -60 1127 -61Q1124 -63 1119 -63Q1112 -63 1106 -57Q1100 -52 1100 -40Q1100 -32 1102 -28Q1103 -23 1106 -20Q1108 -18 1111 -16Q1114 -15 1118 -15ZM1208 -72Q1208 -84 1208 -93Q1207 -102 1206 -109Q1205 -117 1203 -122H1242Q1243 -119 1244 -115Q1244 -112 1245 -108Q1246 -104 1246 -98Q1248 -108 1254 -114Q1259 -120 1268 -123Q1277 -127 1292 -125V-92Q1282 -100 1271 -100Q1263 -100 1257 -95Q1251 -90 1251 -80V0H1208ZM1386 -1Q1376 2 1365 2Q1356 2 1348 0Q1340 -3 1333 -8Q1326 -13 1322 -22Q1318 -30 1318 -42V-99L1301 -98V-118H1308Q1316 -118 1321 -121Q1326 -124 1328 -132L1334 -155H1358V-118H1385V-102L1361 -101V-40Q1361 -32 1362 -27Q1363 -22 1365 -20Q1367 -17 1370 -16Q1373 -15 1376 -15Q1378 -15 1381 -15Q1383 -16 1386 -16Z'],
    en_click: ['12 -183 3838 244', 'M15 -175H78Q100 -175 114 -171Q129 -166 138 -159Q147 -152 151 -142Q155 -132 155 -121Q155 -110 151 -100Q147 -90 138 -83Q129 -76 114 -71Q100 -67 78 -67H58V0H15ZM72 -82Q85 -82 92 -86Q100 -90 104 -95Q109 -101 110 -108Q112 -115 112 -121Q112 -127 110 -134Q109 -141 104 -147Q100 -152 92 -156Q85 -160 72 -160H58V-82ZM170 -72Q170 -84 170 -93Q169 -102 168 -109Q167 -117 166 -122H204Q205 -119 206 -115Q206 -112 207 -108Q208 -104 208 -98Q210 -108 216 -114Q221 -120 230 -123Q239 -127 254 -125V-92Q244 -100 233 -100Q225 -100 219 -95Q213 -90 213 -80V0H170ZM330 2Q314 2 302 -2Q290 -7 282 -15Q273 -24 269 -35Q264 -47 264 -61Q264 -76 269 -87Q273 -99 282 -107Q290 -116 302 -120Q314 -125 330 -125Q338 -125 347 -123Q357 -122 366 -117Q374 -112 380 -104Q386 -96 386 -83Q386 -66 374 -55Q362 -45 336 -45Q328 -45 321 -46Q314 -47 308 -48Q311 -34 320 -24Q329 -15 346 -15Q354 -15 360 -17Q366 -19 370 -22Q376 -24 380 -28V-13Q374 -8 367 -5Q360 -2 351 0Q342 2 330 2ZM307 -64Q310 -64 314 -63Q318 -62 323 -62Q336 -62 343 -68Q350 -74 350 -86Q350 -89 349 -93Q349 -97 347 -100Q345 -103 341 -105Q338 -108 332 -108Q325 -108 320 -104Q316 -101 313 -95Q310 -89 309 -81Q307 -74 307 -64ZM402 -23Q409 -20 416 -18Q423 -16 431 -14Q439 -12 447 -12Q460 -12 466 -16Q472 -20 472 -27Q472 -30 471 -33Q470 -36 466 -38Q462 -40 455 -43Q448 -46 436 -50Q429 -52 423 -56Q417 -60 412 -64Q407 -69 404 -75Q402 -81 402 -89Q402 -98 406 -105Q410 -112 417 -116Q424 -121 434 -123Q443 -125 454 -125Q465 -125 474 -123Q483 -121 488 -118Q495 -116 500 -112V-99Q494 -102 486 -105Q480 -107 472 -108Q464 -110 455 -110Q446 -110 441 -108Q435 -105 435 -98Q435 -95 437 -92Q438 -90 442 -88Q446 -86 453 -83Q460 -80 470 -77Q488 -71 497 -60Q506 -50 506 -35Q506 -24 502 -17Q497 -10 489 -5Q482 -1 472 1Q462 2 453 2Q440 2 431 0Q421 -2 415 -4Q407 -7 402 -10ZM521 -23Q528 -20 536 -18Q542 -16 550 -14Q558 -12 566 -12Q579 -12 585 -16Q592 -20 592 -27Q592 -30 590 -33Q589 -36 585 -38Q582 -40 574 -43Q567 -46 556 -50Q548 -52 542 -56Q536 -60 531 -64Q526 -69 524 -75Q521 -81 521 -89Q521 -98 525 -105Q529 -112 536 -116Q544 -121 553 -123Q562 -125 573 -125Q584 -125 593 -123Q602 -121 608 -118Q614 -116 619 -112V-99Q613 -102 606 -105Q599 -107 591 -108Q583 -110 574 -110Q566 -110 560 -108Q554 -105 554 -98Q554 -95 556 -92Q557 -90 561 -88Q565 -86 572 -83Q579 -80 590 -77Q607 -71 616 -60Q626 -50 626 -35Q626 -24 621 -17Q616 -10 609 -5Q601 -1 591 1Q582 2 572 2Q560 2 550 0Q540 -2 534 -4Q526 -7 521 -10ZM759 2Q752 2 744 0Q736 -2 730 -6Q724 -11 720 -19Q716 -27 716 -39Q716 -48 720 -56Q724 -63 730 -68Q736 -73 744 -75Q752 -78 762 -78Q772 -78 778 -76Q785 -74 789 -72Q793 -69 796 -65V-69Q796 -78 795 -85Q794 -92 791 -97Q788 -102 782 -105Q776 -108 766 -108Q756 -108 749 -106Q741 -104 736 -101Q730 -98 726 -95V-110Q732 -114 740 -118Q748 -120 758 -123Q769 -125 784 -125Q810 -125 824 -110Q838 -96 838 -67V-51Q838 -39 838 -30Q839 -20 840 -14Q841 -6 842 0H804Q804 -3 803 -7Q802 -11 802 -15Q801 -19 800 -24Q798 -16 794 -11Q789 -6 781 -2Q773 2 759 2ZM776 -15Q786 -15 791 -25Q795 -36 795 -52Q794 -55 791 -58Q789 -60 786 -61Q782 -63 778 -63Q770 -63 765 -57Q759 -52 759 -40Q759 -32 760 -28Q762 -23 764 -20Q767 -18 770 -16Q773 -15 776 -15ZM867 -72Q867 -84 866 -93Q866 -102 864 -109Q864 -117 862 -122H900Q902 -119 902 -115Q903 -112 904 -108Q904 -104 904 -98Q907 -106 912 -112Q917 -117 926 -121Q934 -125 948 -125Q959 -125 968 -122Q977 -119 984 -112Q990 -106 994 -95Q997 -85 997 -71V0H954V-72Q954 -90 950 -99Q946 -108 935 -108Q922 -108 916 -96Q910 -86 910 -68V0H867ZM1151 -122 1080 58H1052L1084 0H1065L1018 -122H1058L1093 -25L1124 -122ZM1245 -175H1287V-58L1334 -122H1374L1325 -74L1379 0H1339L1302 -52L1287 -37V0H1245ZM1448 2Q1433 2 1421 -2Q1409 -7 1400 -15Q1392 -24 1388 -35Q1384 -47 1384 -61Q1384 -76 1388 -87Q1392 -99 1401 -107Q1409 -116 1421 -120Q1434 -125 1449 -125Q1457 -125 1466 -123Q1476 -122 1485 -117Q1493 -112 1499 -104Q1505 -96 1505 -83Q1505 -66 1493 -55Q1480 -45 1456 -45Q1447 -45 1440 -46Q1433 -47 1427 -48Q1430 -34 1439 -24Q1448 -15 1464 -15Q1472 -15 1479 -17Q1485 -19 1490 -22Q1495 -24 1499 -28V-13Q1493 -8 1486 -5Q1479 -2 1470 0Q1460 2 1448 2ZM1426 -64Q1430 -64 1434 -63Q1438 -62 1442 -62Q1455 -62 1462 -68Q1469 -74 1469 -86Q1469 -89 1468 -93Q1468 -97 1466 -100Q1464 -103 1460 -105Q1457 -108 1451 -108Q1444 -108 1440 -104Q1435 -101 1432 -95Q1429 -89 1428 -81Q1426 -74 1426 -64ZM1648 -122 1576 58H1549L1580 0H1561L1514 -122H1555L1590 -25L1620 -122ZM1800 2Q1786 2 1773 -2Q1761 -7 1753 -15Q1744 -24 1739 -35Q1735 -47 1735 -61Q1735 -76 1739 -87Q1744 -99 1753 -107Q1761 -116 1773 -120Q1786 -125 1800 -125Q1816 -125 1828 -120Q1840 -116 1848 -107Q1857 -99 1862 -87Q1866 -76 1866 -61Q1866 -47 1862 -35Q1857 -24 1848 -15Q1840 -7 1828 -2Q1816 2 1800 2ZM1800 -12Q1807 -12 1811 -16Q1816 -20 1818 -26Q1821 -33 1822 -42Q1824 -51 1824 -61Q1824 -72 1822 -81Q1821 -90 1818 -96Q1816 -103 1811 -106Q1807 -110 1800 -110Q1794 -110 1790 -106Q1785 -103 1782 -96Q1780 -90 1778 -81Q1777 -72 1777 -61Q1777 -51 1778 -42Q1780 -33 1782 -26Q1785 -20 1790 -16Q1794 -12 1800 -12ZM1890 -72Q1890 -84 1889 -93Q1888 -102 1887 -109Q1886 -117 1885 -122H1923Q1924 -119 1925 -115Q1926 -112 1926 -108Q1927 -104 1927 -98Q1930 -108 1935 -114Q1940 -120 1949 -123Q1958 -127 1973 -125V-92Q1964 -100 1952 -100Q1944 -100 1938 -95Q1932 -90 1932 -80V0H1890ZM2061 -61Q2061 -76 2066 -87Q2070 -99 2078 -107Q2086 -116 2098 -120Q2110 -125 2126 -125Q2138 -125 2147 -123Q2156 -120 2162 -118Q2169 -114 2174 -110V-95Q2170 -98 2166 -101Q2162 -104 2156 -106Q2150 -108 2142 -108Q2132 -108 2125 -104Q2118 -100 2113 -94Q2108 -88 2106 -80Q2104 -71 2104 -61Q2104 -52 2106 -43Q2108 -34 2113 -28Q2118 -22 2125 -19Q2132 -15 2142 -15Q2150 -15 2156 -17Q2162 -19 2166 -22Q2170 -24 2174 -28V-13Q2169 -8 2162 -5Q2156 -2 2147 0Q2138 2 2126 2Q2110 2 2098 -2Q2086 -7 2078 -15Q2070 -24 2066 -35Q2061 -47 2061 -61ZM2198 -175H2241V0H2198ZM2272 -158Q2272 -168 2278 -174Q2284 -180 2294 -180Q2305 -180 2311 -174Q2317 -168 2317 -158Q2317 -147 2311 -141Q2305 -135 2294 -135Q2284 -135 2278 -141Q2272 -147 2272 -158ZM2273 -122H2316V0H2273ZM2339 -61Q2339 -76 2344 -87Q2348 -99 2356 -107Q2364 -116 2376 -120Q2388 -125 2404 -125Q2416 -125 2425 -123Q2434 -120 2440 -118Q2447 -114 2452 -110V-95Q2448 -98 2444 -101Q2440 -104 2434 -106Q2428 -108 2420 -108Q2410 -108 2403 -104Q2396 -100 2391 -94Q2386 -88 2384 -80Q2382 -71 2382 -61Q2382 -52 2384 -43Q2386 -34 2391 -28Q2396 -22 2403 -19Q2410 -15 2420 -15Q2428 -15 2434 -17Q2440 -19 2444 -22Q2448 -24 2452 -28V-13Q2447 -8 2440 -5Q2434 -2 2425 0Q2416 2 2404 2Q2388 2 2376 -2Q2364 -7 2356 -15Q2348 -24 2344 -35Q2339 -47 2339 -61ZM2474 -175H2516V-58L2562 -122H2604L2554 -74L2608 0H2568L2531 -52L2516 -37V0H2474ZM2731 2Q2723 2 2716 0Q2708 -2 2702 -6Q2696 -11 2692 -19Q2688 -27 2688 -39Q2688 -48 2692 -56Q2695 -63 2701 -68Q2707 -73 2716 -75Q2724 -78 2733 -78Q2743 -78 2750 -76Q2756 -74 2760 -72Q2765 -69 2767 -65V-69Q2767 -78 2766 -85Q2766 -92 2763 -97Q2760 -102 2754 -105Q2748 -108 2738 -108Q2728 -108 2720 -106Q2713 -104 2708 -101Q2702 -98 2698 -95V-110Q2704 -114 2712 -118Q2719 -120 2730 -123Q2740 -125 2755 -125Q2782 -125 2795 -110Q2809 -96 2809 -67V-51Q2809 -39 2810 -30Q2810 -20 2812 -14Q2812 -6 2814 0H2776Q2775 -3 2774 -7Q2774 -11 2773 -15Q2772 -19 2772 -24Q2770 -16 2765 -11Q2761 -6 2753 -2Q2744 2 2731 2ZM2748 -15Q2758 -15 2762 -25Q2767 -36 2767 -52Q2765 -55 2762 -58Q2760 -60 2757 -61Q2754 -63 2749 -63Q2742 -63 2736 -57Q2730 -52 2730 -40Q2730 -32 2732 -28Q2734 -23 2736 -20Q2738 -18 2742 -16Q2745 -15 2748 -15ZM2838 -72Q2838 -84 2838 -93Q2837 -102 2836 -109Q2835 -117 2834 -122H2872Q2873 -119 2874 -115Q2874 -112 2875 -108Q2876 -104 2876 -98Q2878 -106 2884 -112Q2888 -117 2897 -121Q2906 -125 2920 -125Q2930 -125 2940 -122Q2949 -119 2955 -112Q2962 -106 2965 -95Q2968 -85 2968 -71V0H2926V-72Q2926 -90 2922 -99Q2917 -108 2906 -108Q2894 -108 2887 -96Q2881 -86 2881 -68V0H2838ZM3123 -122 3052 58H3024L3055 0H3036L2989 -122H3030L3065 -25L3095 -122ZM3135 -122H3174L3193 -35L3213 -122H3248L3270 -34L3286 -122H3314L3280 0H3244L3224 -82L3204 0H3165ZM3334 -175H3377V-107Q3380 -112 3385 -116Q3390 -120 3397 -122Q3404 -125 3414 -125Q3438 -125 3451 -112Q3464 -100 3464 -71V0H3422V-72Q3422 -90 3416 -99Q3411 -108 3401 -108Q3389 -108 3383 -97Q3377 -86 3377 -68V0H3334ZM3552 2Q3537 2 3525 -2Q3513 -7 3504 -15Q3496 -24 3492 -35Q3488 -47 3488 -61Q3488 -76 3492 -87Q3496 -99 3505 -107Q3513 -116 3525 -120Q3538 -125 3553 -125Q3561 -125 3570 -123Q3580 -122 3589 -117Q3597 -112 3603 -104Q3609 -96 3609 -83Q3609 -66 3597 -55Q3584 -45 3560 -45Q3551 -45 3544 -46Q3537 -47 3531 -48Q3534 -34 3543 -24Q3552 -15 3568 -15Q3576 -15 3583 -17Q3589 -19 3594 -22Q3599 -24 3603 -28V-13Q3597 -8 3590 -5Q3583 -2 3574 0Q3564 2 3552 2ZM3530 -64Q3534 -64 3538 -63Q3542 -62 3546 -62Q3559 -62 3566 -68Q3573 -74 3573 -86Q3573 -89 3572 -93Q3572 -97 3570 -100Q3568 -103 3564 -105Q3561 -108 3555 -108Q3548 -108 3544 -104Q3539 -101 3536 -95Q3533 -89 3532 -81Q3530 -74 3530 -64ZM3632 -72Q3632 -84 3631 -93Q3630 -102 3630 -109Q3628 -117 3627 -122H3666Q3666 -119 3667 -115Q3668 -112 3669 -108Q3669 -104 3670 -98Q3672 -108 3678 -114Q3682 -120 3692 -123Q3700 -127 3716 -125V-92Q3706 -100 3694 -100Q3686 -100 3680 -95Q3674 -90 3674 -80V0H3632ZM3791 2Q3776 2 3763 -2Q3751 -7 3743 -15Q3735 -24 3730 -35Q3726 -47 3726 -61Q3726 -76 3730 -87Q3735 -99 3743 -107Q3752 -116 3764 -120Q3776 -125 3792 -125Q3799 -125 3809 -123Q3818 -122 3827 -117Q3836 -112 3842 -104Q3848 -96 3848 -83Q3848 -66 3835 -55Q3823 -45 3798 -45Q3790 -45 3782 -46Q3775 -47 3770 -48Q3772 -34 3781 -24Q3790 -15 3807 -15Q3815 -15 3821 -17Q3828 -19 3832 -22Q3837 -24 3841 -28V-13Q3836 -8 3828 -5Q3822 -2 3812 0Q3803 2 3791 2ZM3768 -64Q3772 -64 3776 -63Q3780 -62 3784 -62Q3798 -62 3805 -68Q3812 -74 3812 -86Q3812 -89 3811 -93Q3810 -97 3808 -100Q3806 -103 3803 -105Q3799 -108 3794 -108Q3787 -108 3782 -104Q3777 -101 3774 -95Q3772 -89 3770 -81Q3769 -74 3768 -64Z'],
    th_tap: ['13 -277 1251 282', 'M51 2Q35 2 26 -5Q16 -13 16 -28V-145H57V-51Q69 -50 75 -42Q82 -34 82 -24Q82 -13 74 -5Q66 2 51 2ZM131 2Q116 2 106 -5Q96 -13 96 -28V-145H137V-51Q149 -50 156 -42Q162 -34 162 -24Q162 -13 154 -5Q146 2 131 2ZM52 -13Q58 -13 61 -16Q64 -19 64 -24Q64 -30 61 -33Q58 -36 52 -36Q47 -36 44 -33Q41 -30 41 -24Q41 -19 44 -16Q47 -13 52 -13ZM133 -13Q138 -13 142 -16Q145 -19 145 -24Q145 -30 142 -33Q138 -36 133 -36Q128 -36 124 -33Q121 -30 121 -24Q121 -19 124 -16Q128 -13 133 -13ZM250 -99Q263 -99 270 -92Q276 -85 276 -74Q276 -68 274 -62Q272 -56 268 -49Q264 -43 260 -37Q255 -31 250 -26Q238 -12 224 0H193Q188 -10 184 -22Q181 -33 179 -46Q176 -60 176 -75Q176 -93 180 -106Q184 -119 191 -128Q198 -137 208 -142Q218 -146 230 -148L252 -130L274 -148Q299 -146 312 -132Q324 -119 324 -96V0H284V-103Q284 -114 281 -120Q278 -126 272 -129L255 -105H250L232 -129Q230 -127 227 -123Q224 -120 221 -113Q219 -106 217 -97Q216 -88 216 -74Q216 -55 218 -40Q221 -26 222 -16Q225 -18 228 -22Q231 -26 235 -31Q238 -36 241 -42Q244 -48 247 -52Q236 -54 230 -60Q225 -67 225 -76Q225 -85 231 -92Q238 -99 250 -99ZM250 -86Q246 -86 243 -83Q240 -80 240 -76Q240 -71 243 -68Q246 -66 250 -66Q255 -66 258 -68Q260 -71 260 -76Q260 -80 258 -83Q255 -86 250 -86ZM377 -133Q390 -133 396 -126Q403 -120 403 -110Q403 -99 396 -93Q403 -93 409 -96Q414 -99 418 -104Q421 -110 423 -116Q424 -122 424 -129H452Q452 -127 451 -122Q450 -118 449 -112Q447 -106 443 -101Q439 -95 433 -90Q427 -85 418 -82Q408 -79 396 -79Q388 -79 380 -80Q372 -81 365 -85Q358 -88 354 -94Q350 -100 350 -109Q350 -120 357 -126Q364 -133 377 -133ZM377 -120Q373 -120 370 -117Q367 -114 367 -110Q367 -104 370 -102Q373 -99 377 -99Q382 -99 385 -102Q388 -104 388 -110Q388 -114 385 -117Q382 -120 377 -120ZM377 -58Q390 -58 396 -51Q403 -44 403 -34Q403 -24 396 -18Q403 -18 409 -21Q414 -24 418 -30Q421 -35 423 -41Q424 -48 424 -54H452Q452 -52 451 -48Q450 -43 449 -37Q447 -32 443 -26Q439 -20 433 -15Q427 -10 418 -7Q408 -4 396 -4Q388 -4 380 -5Q372 -6 365 -10Q358 -13 354 -19Q350 -25 350 -34Q350 -44 357 -51Q364 -58 377 -58ZM377 -44Q373 -44 370 -42Q367 -39 367 -34Q367 -30 370 -27Q373 -24 377 -24Q382 -24 385 -27Q388 -30 388 -34Q388 -39 385 -42Q382 -44 377 -44ZM512 2Q496 2 486 -5Q476 -13 476 -28V-145H518V-51Q530 -50 536 -42Q542 -34 542 -24Q542 -13 534 -5Q526 2 512 2ZM513 -13Q519 -13 522 -16Q525 -19 525 -24Q525 -30 522 -33Q519 -36 513 -36Q508 -36 505 -33Q502 -30 502 -24Q502 -19 505 -16Q508 -13 513 -13ZM574 -148Q590 -148 598 -140Q607 -132 607 -117V-37L636 -132H644L673 -37V-145H710V0H673L640 -89L607 0H570V-94Q557 -94 550 -102Q543 -110 543 -120Q543 -132 551 -140Q559 -148 574 -148ZM572 -132Q567 -132 564 -129Q560 -126 560 -120Q560 -115 564 -112Q567 -109 572 -109Q578 -109 581 -112Q584 -115 584 -120Q584 -126 581 -129Q578 -132 572 -132ZM630 -213Q639 -213 647 -211Q654 -208 659 -206V-217H680V-195L687 -188V-217H710V-164H580Q579 -186 592 -200Q605 -213 630 -213ZM635 -195Q625 -195 620 -192Q614 -190 611 -186Q608 -183 606 -178H677Q672 -183 666 -186Q660 -190 653 -192Q645 -195 635 -195ZM673 -274H709V-230H673ZM772 -101Q786 -101 795 -93Q803 -85 803 -74Q803 -64 796 -56Q789 -48 776 -47Q776 -39 777 -32Q778 -26 782 -21Q785 -17 790 -14Q796 -12 804 -12Q814 -12 819 -16Q825 -19 828 -26Q832 -32 833 -42Q834 -52 834 -66V-83Q834 -94 831 -102Q828 -110 823 -117Q817 -123 808 -127Q799 -130 786 -130Q776 -130 768 -128Q760 -126 754 -124Q748 -121 743 -118V-132Q749 -136 758 -140Q766 -143 777 -145Q788 -148 802 -148Q821 -148 835 -143Q849 -138 858 -130Q866 -122 871 -110Q875 -98 875 -83V-66Q875 -31 858 -14Q841 2 804 2Q770 2 754 -12Q738 -26 738 -54V-69Q738 -84 747 -92Q756 -101 772 -101ZM774 -86Q768 -86 765 -83Q762 -80 762 -74Q762 -68 765 -65Q768 -62 774 -62Q779 -62 782 -65Q785 -68 785 -74Q785 -80 782 -83Q779 -86 774 -86ZM939 2Q923 2 914 -5Q904 -13 904 -28V-145H945V-51Q957 -50 963 -42Q970 -34 970 -24Q970 -13 962 -5Q954 2 939 2ZM940 -13Q946 -13 949 -16Q952 -19 952 -24Q952 -30 949 -33Q946 -36 940 -36Q935 -36 932 -33Q929 -30 929 -24Q929 -19 932 -16Q935 -13 940 -13ZM1040 2Q1026 2 1018 -5Q1010 -13 1010 -24Q1010 -34 1016 -42Q1022 -50 1034 -51V-66Q1034 -72 1033 -76Q1032 -80 1026 -83Q1020 -85 1008 -87Q997 -88 976 -90Q974 -96 974 -103Q974 -123 987 -135Q999 -148 1023 -148Q1031 -148 1037 -146Q1044 -145 1050 -143Q1056 -141 1061 -140Q1066 -138 1073 -138Q1080 -138 1083 -141Q1086 -144 1085 -148H1094Q1096 -142 1096 -135Q1096 -129 1092 -125Q1089 -120 1083 -117Q1077 -114 1069 -114Q1063 -114 1057 -115Q1052 -116 1046 -118Q1040 -119 1033 -120Q1027 -121 1020 -121Q1007 -121 1001 -116Q995 -110 995 -104Q1017 -102 1032 -100Q1048 -98 1057 -94Q1067 -90 1071 -82Q1076 -74 1076 -60V-28Q1076 -13 1066 -5Q1056 2 1040 2ZM1039 -13Q1044 -13 1048 -16Q1051 -19 1051 -24Q1051 -30 1048 -33Q1044 -36 1039 -36Q1034 -36 1030 -33Q1027 -30 1027 -24Q1027 -19 1030 -16Q1034 -13 1039 -13ZM1032 -213Q1047 -213 1059 -209Q1071 -206 1079 -199Q1088 -192 1092 -183Q1096 -174 1096 -164H967Q968 -174 972 -183Q976 -192 985 -199Q993 -206 1005 -209Q1017 -213 1032 -213ZM1032 -195Q1020 -195 1012 -192Q1005 -190 1000 -186Q996 -183 994 -178H1070Q1068 -183 1063 -186Q1059 -190 1052 -192Q1044 -195 1032 -195ZM1060 -269H1096V-225H1060ZM1228 0Q1221 -7 1213 -13Q1206 -19 1197 -25Q1189 -31 1180 -36V-30Q1180 -24 1178 -19Q1177 -13 1173 -8Q1169 -4 1162 0Q1156 2 1146 2Q1130 2 1121 -6Q1112 -14 1112 -29Q1112 -41 1120 -50Q1126 -59 1141 -60V-94Q1128 -95 1121 -102Q1114 -110 1114 -120Q1114 -132 1122 -140Q1130 -148 1145 -148Q1160 -148 1170 -140Q1180 -132 1180 -117V-55Q1186 -52 1193 -49Q1199 -45 1204 -41Q1210 -37 1214 -33Q1219 -29 1222 -26Q1222 -31 1220 -40Q1220 -50 1220 -62V-145H1261V0ZM1143 -132Q1138 -132 1135 -129Q1132 -126 1132 -120Q1132 -115 1135 -112Q1138 -109 1143 -109Q1148 -109 1152 -112Q1155 -115 1155 -120Q1155 -126 1152 -129Q1148 -132 1143 -132ZM1143 -15Q1148 -15 1150 -18Q1152 -22 1152 -28V-43Q1149 -44 1146 -44Q1132 -44 1132 -29Q1132 -21 1135 -18Q1138 -15 1143 -15Z'],
    th_click: ['8 -232 3816 310', 'M19 -54Q19 -65 24 -72Q28 -80 35 -84Q41 -88 48 -90Q54 -92 58 -92V-93L11 -100V-104Q13 -111 18 -119Q23 -126 32 -133Q41 -139 53 -143Q66 -148 82 -148Q98 -148 111 -143Q124 -139 133 -131Q143 -124 148 -112Q153 -101 153 -87V0H112V-92Q112 -112 102 -123Q92 -133 76 -133Q68 -133 62 -131Q56 -128 52 -126Q47 -123 44 -119L72 -96V-92Q69 -90 66 -86Q64 -83 62 -78Q60 -72 60 -64V0H19ZM254 -99Q267 -99 273 -92Q280 -85 280 -74Q280 -68 278 -62Q275 -56 272 -49Q268 -43 263 -37Q259 -31 254 -26Q242 -12 228 0H197Q192 -10 188 -22Q185 -32 182 -46Q180 -59 180 -74Q180 -93 185 -107Q190 -121 200 -130Q210 -139 223 -143Q237 -148 255 -148Q271 -148 285 -143Q298 -139 308 -132Q318 -124 323 -112Q328 -101 328 -87V0H288V-91Q288 -113 279 -123Q271 -133 255 -133Q246 -133 240 -130Q234 -126 229 -119Q224 -112 222 -101Q220 -90 220 -74Q220 -55 222 -40Q225 -26 226 -16Q228 -18 232 -22Q235 -26 238 -31Q242 -36 245 -42Q248 -48 250 -52Q240 -54 234 -60Q228 -67 228 -76Q228 -85 235 -92Q242 -99 254 -99ZM254 -86Q250 -86 247 -83Q244 -80 244 -76Q244 -71 247 -68Q250 -66 254 -66Q258 -66 261 -68Q264 -71 264 -76Q264 -80 261 -83Q258 -86 254 -86ZM378 -148Q394 -148 404 -140Q413 -132 413 -117V-44Q413 -27 420 -20Q426 -12 439 -12Q453 -12 459 -20Q466 -27 466 -44V-195H507V-48Q507 -34 502 -24Q498 -15 490 -9Q481 -3 468 0Q456 2 439 2Q423 2 410 0Q398 -3 389 -9Q381 -15 376 -24Q372 -34 372 -48V-94Q360 -96 354 -103Q347 -111 347 -120Q347 -132 355 -140Q364 -148 378 -148ZM377 -132Q371 -132 368 -129Q365 -126 365 -120Q365 -115 368 -112Q371 -109 377 -109Q382 -109 385 -112Q388 -115 388 -120Q388 -126 385 -129Q382 -132 377 -132ZM472 14Q485 14 493 20Q500 27 500 40V76H468V60Q457 59 451 52Q445 46 445 37Q445 27 452 20Q459 14 472 14ZM470 27Q466 27 463 30Q461 32 461 37Q461 42 463 44Q466 47 470 47Q475 47 478 44Q480 42 480 37Q480 32 478 30Q475 27 470 27ZM408 -218H447V-164H408ZM647 0Q640 -7 632 -13Q625 -19 616 -25Q608 -31 599 -36V-30Q599 -24 598 -19Q596 -13 592 -8Q588 -4 582 0Q575 2 566 2Q549 2 540 -6Q532 -14 532 -29Q532 -41 539 -50Q546 -59 560 -60V-94Q547 -95 540 -102Q533 -110 533 -120Q533 -132 541 -140Q550 -148 564 -148Q580 -148 590 -140Q599 -132 599 -117V-55Q606 -52 612 -49Q618 -45 624 -41Q629 -37 634 -33Q638 -29 642 -26Q641 -31 640 -40Q639 -50 639 -62V-145H680V0ZM562 -132Q557 -132 554 -129Q551 -126 551 -120Q551 -115 554 -112Q557 -109 562 -109Q568 -109 571 -112Q574 -115 574 -120Q574 -126 571 -129Q568 -132 562 -132ZM562 -15Q567 -15 569 -18Q571 -22 571 -28V-43Q568 -44 565 -44Q551 -44 551 -29Q551 -21 554 -18Q557 -15 562 -15ZM763 2Q748 2 738 -5Q728 -13 728 -28V-104Q728 -119 732 -128Q736 -137 741 -144Q746 -152 750 -159Q754 -166 754 -176Q754 -184 749 -191Q744 -197 732 -197Q723 -197 717 -194Q712 -190 710 -186Q714 -188 718 -188Q728 -188 733 -182Q738 -176 738 -168Q738 -160 733 -154Q727 -148 716 -148Q710 -148 705 -151Q701 -153 698 -156Q695 -160 694 -165Q692 -170 692 -175Q692 -185 696 -193Q700 -200 707 -205Q714 -210 723 -212Q732 -215 742 -215Q751 -215 760 -212Q768 -210 774 -205Q781 -200 784 -193Q788 -186 788 -175Q788 -165 785 -158Q782 -151 779 -143Q775 -136 772 -128Q769 -119 769 -106V-51Q781 -50 788 -42Q794 -34 794 -24Q794 -13 786 -5Q778 2 763 2ZM716 -160Q720 -160 723 -162Q725 -164 725 -168Q725 -172 723 -175Q720 -177 716 -177Q708 -177 708 -168Q708 -160 716 -160ZM765 -13Q770 -13 773 -16Q776 -19 776 -24Q776 -30 773 -33Q770 -36 765 -36Q760 -36 756 -33Q753 -30 753 -24Q753 -19 756 -16Q760 -13 765 -13ZM883 -99Q896 -99 902 -92Q909 -85 909 -74Q909 -68 907 -62Q904 -56 901 -49Q897 -43 893 -37Q888 -31 883 -26Q872 -12 857 0H826Q821 -10 818 -22Q814 -32 812 -46Q809 -59 809 -74Q809 -93 814 -107Q819 -121 829 -130Q839 -139 853 -143Q866 -148 884 -148Q900 -148 914 -143Q928 -139 937 -132Q947 -124 952 -112Q957 -101 957 -87V0H917V-91Q917 -113 908 -123Q900 -133 884 -133Q876 -133 869 -130Q863 -126 858 -119Q854 -112 851 -101Q849 -90 849 -74Q849 -55 851 -40Q854 -26 856 -16Q858 -18 861 -22Q864 -26 868 -31Q871 -36 874 -42Q878 -48 880 -52Q869 -54 863 -60Q858 -67 858 -76Q858 -85 864 -92Q871 -99 883 -99ZM883 -86Q879 -86 876 -83Q873 -80 873 -76Q873 -71 876 -68Q879 -66 883 -66Q888 -66 890 -68Q893 -71 893 -76Q893 -80 890 -83Q888 -86 883 -86ZM992 -54Q992 -65 997 -72Q1001 -80 1008 -84Q1014 -88 1020 -90Q1027 -92 1031 -92V-93L984 -100V-104Q986 -111 991 -119Q996 -126 1005 -133Q1014 -139 1026 -143Q1038 -148 1055 -148Q1071 -148 1084 -143Q1097 -139 1106 -131Q1116 -124 1121 -112Q1126 -101 1126 -87V0H1084V-92Q1084 -112 1075 -123Q1065 -133 1049 -133Q1040 -133 1034 -131Q1028 -128 1024 -126Q1020 -123 1016 -119L1045 -96V-92Q1042 -90 1039 -86Q1037 -83 1035 -78Q1033 -72 1033 -64V0H992ZM1100 -196Q1110 -196 1114 -192Q1119 -186 1119 -180Q1119 -172 1114 -167Q1109 -162 1098 -162Q1095 -162 1091 -163Q1086 -164 1082 -166Q1078 -169 1074 -173Q1071 -177 1069 -182L1060 -163Q1053 -162 1046 -164Q1040 -165 1034 -169Q1028 -173 1025 -179Q1021 -186 1021 -194Q1021 -200 1023 -206Q1025 -212 1030 -216Q1034 -220 1042 -223Q1049 -226 1060 -226H1092Q1098 -226 1103 -226Q1108 -226 1111 -227Q1114 -228 1116 -228V-210Q1114 -208 1110 -208Q1108 -207 1103 -206Q1098 -206 1092 -206H1065Q1057 -206 1053 -202Q1050 -198 1050 -191Q1050 -188 1050 -186Q1051 -184 1052 -182Q1052 -181 1054 -180L1070 -196H1076Q1076 -192 1078 -189Q1080 -185 1083 -182Q1083 -188 1088 -192Q1092 -196 1100 -196ZM1100 -187Q1094 -187 1094 -180Q1094 -174 1100 -174Q1103 -174 1105 -176Q1106 -178 1106 -180Q1106 -183 1105 -185Q1103 -187 1100 -187ZM1208 2Q1193 2 1183 -5Q1174 -13 1174 -28V-134Q1174 -148 1177 -158Q1180 -168 1186 -176Q1191 -184 1199 -189Q1207 -194 1216 -199Q1207 -195 1196 -193Q1184 -191 1173 -191Q1154 -191 1138 -196V-217Q1152 -213 1164 -212Q1177 -210 1189 -210Q1200 -210 1212 -211Q1223 -212 1236 -214L1240 -210Q1234 -202 1230 -196Q1225 -189 1222 -181Q1218 -173 1216 -162Q1214 -151 1214 -135V-51Q1226 -50 1233 -42Q1240 -34 1240 -24Q1240 -13 1231 -5Q1223 2 1208 2ZM1210 -13Q1216 -13 1219 -16Q1222 -19 1222 -24Q1222 -30 1219 -33Q1216 -36 1210 -36Q1205 -36 1202 -33Q1198 -30 1198 -24Q1198 -19 1202 -16Q1205 -13 1210 -13ZM1328 -99Q1341 -99 1348 -92Q1354 -85 1354 -74Q1354 -68 1352 -62Q1350 -56 1346 -49Q1342 -43 1338 -37Q1333 -31 1328 -26Q1317 -12 1302 0H1271Q1266 -10 1263 -22Q1260 -32 1257 -46Q1254 -59 1254 -74Q1254 -93 1259 -107Q1264 -121 1274 -130Q1284 -139 1298 -143Q1312 -148 1329 -148Q1346 -148 1359 -143Q1373 -139 1382 -132Q1392 -124 1397 -112Q1402 -101 1402 -87V0H1362V-91Q1362 -113 1354 -123Q1345 -133 1329 -133Q1321 -133 1314 -130Q1308 -126 1304 -119Q1299 -112 1296 -101Q1294 -90 1294 -74Q1294 -55 1297 -40Q1299 -26 1301 -16Q1303 -18 1306 -22Q1310 -26 1313 -31Q1316 -36 1320 -42Q1323 -48 1325 -52Q1314 -54 1309 -60Q1303 -67 1303 -76Q1303 -85 1310 -92Q1316 -99 1328 -99ZM1328 -86Q1324 -86 1321 -83Q1318 -80 1318 -76Q1318 -71 1321 -68Q1324 -66 1328 -66Q1333 -66 1336 -68Q1338 -71 1338 -76Q1338 -80 1336 -83Q1333 -86 1328 -86ZM1344 -229Q1357 -229 1364 -223Q1372 -216 1372 -204Q1372 -194 1367 -187Q1362 -179 1354 -175Q1362 -175 1368 -177Q1374 -178 1378 -182Q1382 -185 1385 -189Q1388 -193 1389 -197Q1393 -207 1393 -220H1420Q1420 -203 1414 -190Q1411 -185 1406 -180Q1402 -174 1394 -170Q1387 -166 1377 -164Q1368 -161 1354 -161Q1348 -161 1343 -161Q1337 -162 1333 -162Q1327 -163 1322 -164V-174Q1328 -174 1333 -177Q1339 -179 1343 -183Q1331 -183 1324 -190Q1317 -197 1317 -206Q1317 -216 1324 -222Q1331 -229 1344 -229ZM1342 -216Q1338 -216 1335 -213Q1332 -210 1332 -206Q1332 -202 1335 -199Q1338 -196 1342 -196Q1347 -196 1349 -199Q1352 -202 1352 -206Q1352 -210 1349 -213Q1347 -216 1342 -216ZM1613 -62Q1613 -68 1612 -72L1563 -44V0H1522V-94Q1510 -96 1503 -103Q1497 -111 1497 -120Q1497 -132 1505 -140Q1513 -148 1528 -148Q1544 -148 1553 -140Q1563 -132 1563 -117V-64L1603 -88Q1600 -92 1597 -95Q1595 -98 1593 -102Q1590 -105 1589 -109Q1588 -113 1588 -118Q1588 -126 1591 -132Q1593 -137 1598 -140Q1602 -144 1609 -146Q1615 -147 1622 -147Q1628 -147 1634 -146Q1641 -144 1646 -140Q1650 -137 1653 -131Q1656 -126 1656 -118Q1656 -109 1651 -101Q1646 -94 1636 -87Q1645 -82 1649 -74Q1653 -66 1653 -56V0H1613ZM1526 -132Q1521 -132 1518 -129Q1514 -126 1514 -120Q1514 -115 1518 -112Q1521 -109 1526 -109Q1532 -109 1535 -112Q1538 -115 1538 -120Q1538 -126 1535 -129Q1532 -132 1526 -132ZM1621 -99Q1625 -102 1630 -106Q1634 -111 1634 -118Q1634 -123 1631 -127Q1628 -131 1622 -131Q1615 -131 1612 -127Q1609 -123 1609 -118Q1609 -111 1613 -106Q1616 -102 1621 -99ZM1742 2Q1728 2 1719 -5Q1711 -13 1711 -24Q1711 -34 1718 -42Q1724 -50 1736 -51V-66Q1736 -72 1735 -76Q1733 -80 1728 -83Q1722 -85 1710 -87Q1698 -88 1677 -90Q1676 -96 1676 -103Q1676 -123 1688 -135Q1701 -148 1724 -148Q1732 -148 1739 -146Q1745 -145 1751 -143Q1757 -141 1762 -140Q1768 -138 1774 -138Q1781 -138 1784 -141Q1788 -144 1786 -148H1795Q1798 -142 1798 -135Q1797 -129 1794 -125Q1790 -120 1784 -117Q1778 -114 1770 -114Q1764 -114 1759 -115Q1753 -116 1747 -118Q1741 -119 1735 -120Q1728 -121 1722 -121Q1709 -121 1702 -116Q1696 -110 1696 -104Q1718 -102 1734 -100Q1749 -98 1759 -94Q1768 -90 1773 -82Q1777 -74 1777 -60V-28Q1777 -13 1767 -5Q1758 2 1742 2ZM1740 -13Q1746 -13 1749 -16Q1752 -19 1752 -24Q1752 -30 1749 -33Q1746 -36 1740 -36Q1735 -36 1732 -33Q1728 -30 1728 -24Q1728 -19 1732 -16Q1735 -13 1740 -13ZM1718 -213Q1728 -213 1735 -211Q1742 -208 1748 -206V-217H1768V-195L1775 -188V-217H1798V-164H1669Q1668 -186 1681 -200Q1694 -213 1718 -213ZM1724 -195Q1714 -195 1708 -192Q1702 -190 1700 -186Q1696 -183 1695 -178H1766Q1761 -183 1754 -186Q1749 -190 1741 -192Q1734 -195 1724 -195ZM1851 -101Q1866 -101 1874 -93Q1882 -85 1882 -74Q1882 -64 1875 -56Q1868 -48 1855 -47Q1855 -39 1856 -32Q1858 -26 1861 -21Q1864 -17 1870 -14Q1875 -12 1884 -12Q1893 -12 1898 -16Q1904 -19 1908 -26Q1911 -32 1912 -42Q1913 -52 1913 -66V-83Q1913 -94 1910 -102Q1908 -110 1902 -117Q1896 -123 1888 -127Q1878 -130 1866 -130Q1856 -130 1848 -128Q1840 -126 1834 -124Q1827 -121 1822 -118V-132Q1828 -136 1837 -140Q1845 -143 1856 -145Q1867 -148 1882 -148Q1900 -148 1914 -143Q1928 -138 1937 -130Q1946 -122 1950 -110Q1954 -98 1954 -83V-66Q1954 -31 1937 -14Q1920 2 1884 2Q1849 2 1833 -12Q1817 -26 1817 -54V-69Q1817 -84 1826 -92Q1836 -101 1851 -101ZM1853 -86Q1848 -86 1844 -83Q1841 -80 1841 -74Q1841 -68 1844 -65Q1848 -62 1853 -62Q1858 -62 1861 -65Q1864 -68 1864 -74Q1864 -80 1861 -83Q1858 -86 1853 -86ZM1983 -89Q1983 -104 1988 -114Q1994 -126 2003 -133Q2012 -140 2026 -144Q2039 -148 2056 -148Q2072 -148 2085 -144Q2099 -140 2108 -133Q2118 -126 2123 -114Q2128 -104 2128 -89V0H2088V-94Q2088 -104 2086 -112Q2084 -119 2079 -124Q2074 -128 2068 -131Q2062 -133 2056 -133Q2048 -133 2042 -131Q2036 -128 2032 -124Q2027 -119 2024 -112Q2022 -104 2022 -94V-65Q2024 -70 2028 -75Q2031 -80 2035 -85Q2039 -89 2044 -91Q2049 -94 2056 -94Q2068 -94 2075 -87Q2081 -80 2081 -70Q2081 -61 2075 -54Q2068 -47 2056 -47Q2049 -47 2044 -49Q2038 -52 2036 -56Q2031 -51 2028 -46Q2024 -40 2022 -35V0H1983ZM2056 -60Q2060 -60 2063 -63Q2066 -66 2066 -70Q2066 -75 2063 -78Q2060 -80 2056 -80Q2051 -80 2048 -78Q2046 -75 2046 -70Q2046 -66 2048 -63Q2051 -60 2056 -60ZM2192 2Q2182 2 2175 -1Q2168 -4 2164 -10Q2160 -16 2157 -24Q2155 -32 2155 -42Q2155 -67 2168 -81Q2180 -95 2206 -95Q2216 -95 2223 -94Q2230 -92 2236 -89Q2241 -86 2245 -83Q2248 -80 2250 -76V-87Q2250 -97 2248 -105Q2246 -113 2241 -119Q2236 -124 2227 -127Q2219 -130 2206 -130Q2196 -130 2188 -128Q2180 -126 2175 -124Q2169 -121 2164 -118V-132Q2170 -136 2179 -140Q2186 -143 2197 -145Q2208 -148 2222 -148Q2241 -148 2254 -143Q2268 -139 2276 -132Q2284 -124 2288 -113Q2292 -102 2292 -87V0H2250V-36Q2250 -55 2242 -67Q2234 -78 2220 -78Q2210 -78 2204 -72Q2197 -66 2196 -52Q2209 -50 2216 -42Q2222 -34 2222 -24Q2222 -13 2214 -5Q2206 2 2192 2ZM2193 -13Q2198 -13 2202 -16Q2205 -19 2205 -24Q2205 -30 2202 -33Q2198 -36 2193 -36Q2188 -36 2184 -33Q2181 -30 2181 -24Q2181 -19 2184 -16Q2188 -13 2193 -13ZM2227 -213Q2242 -213 2254 -209Q2266 -206 2274 -199Q2283 -192 2287 -183Q2292 -174 2292 -164H2162Q2163 -174 2167 -183Q2172 -192 2180 -199Q2188 -206 2200 -209Q2212 -213 2227 -213ZM2227 -195Q2215 -195 2208 -192Q2200 -190 2196 -186Q2191 -183 2189 -178H2266Q2263 -183 2258 -186Q2254 -190 2247 -192Q2239 -195 2227 -195ZM2327 -54Q2327 -65 2331 -72Q2336 -80 2342 -84Q2348 -88 2355 -90Q2362 -92 2366 -92V-93L2318 -100V-104Q2320 -111 2325 -119Q2330 -126 2339 -133Q2348 -139 2361 -143Q2373 -148 2390 -148Q2406 -148 2418 -143Q2432 -139 2441 -131Q2450 -124 2455 -112Q2460 -101 2460 -87V0H2419V-92Q2419 -112 2409 -123Q2400 -133 2384 -133Q2375 -133 2369 -131Q2363 -128 2359 -126Q2354 -123 2351 -119L2380 -96V-92Q2376 -90 2374 -86Q2372 -83 2370 -78Q2368 -72 2368 -64V0H2327ZM2562 -99Q2574 -99 2581 -92Q2587 -85 2587 -74Q2587 -68 2585 -62Q2583 -56 2579 -49Q2576 -43 2571 -37Q2566 -31 2561 -26Q2550 -12 2535 0H2504Q2500 -10 2496 -22Q2492 -33 2490 -46Q2487 -60 2487 -75Q2487 -93 2491 -106Q2495 -119 2502 -128Q2509 -137 2519 -142Q2530 -146 2542 -148L2564 -130L2585 -148Q2610 -146 2623 -132Q2635 -119 2635 -96V0H2595V-103Q2595 -114 2592 -120Q2589 -126 2583 -129L2566 -105H2561L2544 -129Q2541 -127 2538 -123Q2535 -120 2532 -113Q2530 -106 2528 -97Q2527 -88 2527 -74Q2527 -55 2530 -40Q2532 -26 2534 -16Q2536 -18 2539 -22Q2542 -26 2546 -31Q2549 -36 2552 -42Q2556 -48 2558 -52Q2547 -54 2542 -60Q2536 -67 2536 -76Q2536 -85 2542 -92Q2549 -99 2562 -99ZM2562 -86Q2557 -86 2554 -83Q2552 -80 2552 -76Q2552 -71 2554 -68Q2557 -66 2562 -66Q2566 -66 2569 -68Q2572 -71 2572 -76Q2572 -80 2569 -83Q2566 -86 2562 -86ZM2725 2Q2711 2 2702 -5Q2694 -13 2694 -24Q2694 -34 2701 -42Q2707 -50 2719 -51V-66Q2719 -72 2718 -76Q2716 -80 2711 -83Q2705 -85 2693 -87Q2682 -88 2660 -90Q2659 -96 2659 -103Q2659 -123 2672 -135Q2684 -148 2708 -148Q2716 -148 2722 -146Q2728 -145 2734 -143Q2740 -141 2746 -140Q2751 -138 2758 -138Q2764 -138 2768 -141Q2771 -144 2770 -148H2778Q2781 -142 2781 -135Q2780 -129 2777 -125Q2774 -120 2768 -117Q2762 -114 2754 -114Q2748 -114 2742 -115Q2736 -116 2730 -118Q2724 -119 2718 -120Q2712 -121 2705 -121Q2692 -121 2686 -116Q2680 -110 2680 -104Q2702 -102 2717 -100Q2732 -98 2742 -94Q2752 -90 2756 -82Q2760 -74 2760 -60V-28Q2760 -13 2751 -5Q2741 2 2725 2ZM2724 -13Q2729 -13 2732 -16Q2736 -19 2736 -24Q2736 -30 2732 -33Q2729 -36 2724 -36Q2718 -36 2715 -33Q2712 -30 2712 -24Q2712 -19 2715 -16Q2718 -13 2724 -13ZM2883 -148Q2899 -148 2908 -140Q2918 -132 2918 -117V-50Q2918 -37 2914 -27Q2910 -17 2902 -11Q2895 -4 2885 -2Q2874 1 2863 1Q2858 1 2851 1Q2844 0 2839 0L2794 -93H2834L2864 -16Q2870 -19 2874 -26Q2877 -32 2877 -45V-94Q2865 -96 2859 -103Q2852 -111 2852 -120Q2852 -132 2860 -140Q2868 -148 2883 -148ZM2882 -132Q2876 -132 2873 -129Q2870 -126 2870 -120Q2870 -115 2873 -112Q2876 -109 2882 -109Q2887 -109 2890 -112Q2894 -115 2894 -120Q2894 -126 2890 -129Q2887 -132 2882 -132ZM3001 2Q2985 2 2976 -5Q2966 -13 2966 -28V-134Q2966 -148 2969 -158Q2972 -168 2978 -176Q2984 -184 2992 -189Q3000 -194 3009 -199Q2999 -195 2988 -193Q2977 -191 2965 -191Q2947 -191 2930 -196V-217Q2944 -213 2957 -212Q2969 -210 2982 -210Q2993 -210 3004 -211Q3015 -212 3028 -214L3033 -210Q3027 -202 3022 -196Q3018 -189 3014 -181Q3011 -173 3009 -162Q3007 -151 3007 -135V-51Q3019 -50 3026 -42Q3032 -34 3032 -24Q3032 -13 3024 -5Q3016 2 3001 2ZM3002 -13Q3008 -13 3011 -16Q3014 -19 3014 -24Q3014 -30 3011 -33Q3008 -36 3002 -36Q2997 -36 2994 -33Q2991 -30 2991 -24Q2991 -19 2994 -16Q2997 -13 3002 -13ZM3150 -62Q3150 -68 3148 -72L3099 -44V0H3058V-94Q3046 -96 3040 -103Q3033 -111 3033 -120Q3033 -132 3041 -140Q3050 -148 3064 -148Q3080 -148 3090 -140Q3099 -132 3099 -117V-64L3139 -88Q3136 -92 3134 -95Q3131 -98 3129 -102Q3127 -105 3126 -109Q3124 -113 3124 -118Q3124 -126 3127 -132Q3130 -137 3134 -140Q3139 -144 3145 -146Q3151 -147 3158 -147Q3165 -147 3171 -146Q3177 -144 3182 -140Q3187 -137 3190 -131Q3192 -126 3192 -118Q3192 -109 3187 -101Q3182 -94 3172 -87Q3181 -82 3185 -74Q3190 -66 3190 -56V0H3150ZM3063 -132Q3057 -132 3054 -129Q3051 -126 3051 -120Q3051 -115 3054 -112Q3057 -109 3063 -109Q3068 -109 3071 -112Q3074 -115 3074 -120Q3074 -126 3071 -129Q3068 -132 3063 -132ZM3157 -99Q3162 -102 3166 -106Q3170 -111 3170 -118Q3170 -123 3167 -127Q3164 -131 3158 -131Q3152 -131 3149 -127Q3146 -123 3146 -118Q3146 -111 3149 -106Q3153 -102 3157 -99ZM3334 2Q3320 2 3311 -6Q3303 -14 3303 -28Q3296 -23 3289 -18Q3282 -13 3277 -9Q3271 -4 3266 0H3233V-94Q3221 -96 3214 -103Q3208 -111 3208 -120Q3208 -132 3216 -140Q3224 -148 3239 -148Q3255 -148 3264 -140Q3274 -132 3274 -117V-62Q3274 -44 3272 -34Q3270 -25 3270 -25Q3278 -30 3284 -35Q3290 -39 3295 -42Q3300 -46 3302 -48Q3306 -51 3309 -54Q3312 -56 3314 -60Q3316 -62 3316 -66Q3317 -70 3317 -75V-145H3358V-83Q3358 -72 3355 -65Q3351 -59 3345 -54Q3355 -52 3360 -44Q3366 -36 3366 -26Q3366 -21 3364 -16Q3362 -10 3358 -6Q3354 -2 3348 0Q3342 2 3334 2ZM3238 -132Q3232 -132 3229 -129Q3226 -126 3226 -120Q3226 -115 3229 -112Q3232 -109 3238 -109Q3243 -109 3246 -112Q3249 -115 3249 -120Q3249 -126 3246 -129Q3243 -132 3238 -132ZM3334 -14Q3340 -14 3343 -17Q3346 -21 3346 -26Q3346 -32 3343 -36Q3340 -39 3334 -39Q3328 -39 3325 -36Q3322 -32 3322 -26Q3322 -21 3325 -17Q3328 -14 3334 -14ZM3394 -54Q3394 -65 3398 -72Q3403 -80 3409 -84Q3415 -88 3422 -90Q3428 -92 3432 -92V-93L3385 -100V-104Q3387 -111 3392 -119Q3397 -126 3406 -133Q3415 -139 3428 -143Q3440 -148 3456 -148Q3472 -148 3485 -143Q3498 -139 3508 -131Q3517 -124 3522 -112Q3527 -101 3527 -87V0H3486V-92Q3486 -112 3476 -123Q3466 -133 3450 -133Q3442 -133 3436 -131Q3430 -128 3426 -126Q3421 -123 3418 -119L3446 -96V-92Q3443 -90 3440 -86Q3438 -83 3437 -78Q3435 -72 3435 -64V0H3394ZM3502 -196Q3511 -196 3516 -192Q3520 -186 3520 -180Q3520 -172 3515 -167Q3510 -162 3500 -162Q3496 -162 3492 -163Q3488 -164 3484 -166Q3480 -169 3476 -173Q3472 -177 3471 -182L3462 -163Q3455 -162 3448 -164Q3441 -165 3435 -169Q3430 -173 3426 -179Q3423 -186 3423 -194Q3423 -200 3425 -206Q3427 -212 3431 -216Q3436 -220 3443 -223Q3451 -226 3462 -226H3493Q3500 -226 3505 -226Q3510 -226 3512 -227Q3516 -228 3518 -228V-210Q3516 -208 3512 -208Q3509 -207 3504 -206Q3500 -206 3493 -206H3466Q3458 -206 3455 -202Q3451 -198 3451 -191Q3451 -188 3452 -186Q3452 -184 3453 -182Q3454 -181 3455 -180L3472 -196H3477Q3478 -192 3480 -189Q3482 -185 3484 -182Q3485 -188 3489 -192Q3494 -196 3502 -196ZM3502 -187Q3495 -187 3495 -180Q3495 -174 3502 -174Q3504 -174 3506 -176Q3508 -178 3508 -180Q3508 -183 3506 -185Q3504 -187 3502 -187ZM3610 2Q3594 2 3585 -5Q3575 -13 3575 -28V-134Q3575 -148 3578 -158Q3582 -168 3587 -176Q3593 -184 3601 -189Q3609 -194 3618 -199Q3608 -195 3597 -193Q3586 -191 3574 -191Q3556 -191 3539 -196V-217Q3554 -213 3566 -212Q3578 -210 3590 -210Q3602 -210 3613 -211Q3624 -212 3638 -214L3642 -210Q3636 -202 3631 -196Q3626 -189 3623 -181Q3620 -173 3618 -162Q3616 -151 3616 -135V-51Q3628 -50 3634 -42Q3641 -34 3641 -24Q3641 -13 3633 -5Q3625 2 3610 2ZM3612 -13Q3617 -13 3620 -16Q3624 -19 3624 -24Q3624 -30 3620 -33Q3617 -36 3612 -36Q3606 -36 3603 -33Q3600 -30 3600 -24Q3600 -19 3603 -16Q3606 -13 3612 -13ZM3730 -99Q3743 -99 3749 -92Q3756 -85 3756 -74Q3756 -68 3754 -62Q3751 -56 3748 -49Q3744 -43 3739 -37Q3735 -31 3730 -26Q3718 -12 3704 0H3673Q3668 -10 3664 -22Q3661 -32 3658 -46Q3656 -59 3656 -74Q3656 -93 3661 -107Q3666 -121 3676 -130Q3686 -139 3699 -143Q3713 -148 3731 -148Q3747 -148 3761 -143Q3774 -139 3784 -132Q3794 -124 3799 -112Q3804 -101 3804 -87V0H3764V-91Q3764 -113 3755 -123Q3747 -133 3731 -133Q3722 -133 3716 -130Q3710 -126 3705 -119Q3700 -112 3698 -101Q3696 -90 3696 -74Q3696 -55 3698 -40Q3701 -26 3702 -16Q3704 -18 3708 -22Q3711 -26 3714 -31Q3718 -36 3721 -42Q3724 -48 3726 -52Q3716 -54 3710 -60Q3704 -67 3704 -76Q3704 -85 3711 -92Q3718 -99 3730 -99ZM3730 -86Q3726 -86 3723 -83Q3720 -80 3720 -76Q3720 -71 3723 -68Q3726 -66 3730 -66Q3734 -66 3737 -68Q3740 -71 3740 -76Q3740 -80 3737 -83Q3734 -86 3730 -86ZM3745 -229Q3758 -229 3766 -223Q3773 -216 3773 -204Q3773 -194 3768 -187Q3764 -179 3756 -175Q3764 -175 3769 -177Q3775 -178 3779 -182Q3784 -185 3786 -189Q3789 -193 3791 -197Q3794 -207 3794 -220H3821Q3822 -203 3815 -190Q3812 -185 3808 -180Q3803 -174 3796 -170Q3789 -166 3779 -164Q3769 -161 3756 -161Q3750 -161 3744 -161Q3739 -162 3734 -162Q3729 -163 3724 -164V-174Q3729 -174 3735 -177Q3740 -179 3744 -183Q3732 -183 3726 -190Q3719 -197 3719 -206Q3719 -216 3726 -222Q3732 -229 3745 -229ZM3744 -216Q3739 -216 3736 -213Q3734 -210 3734 -206Q3734 -202 3736 -199Q3739 -196 3744 -196Q3748 -196 3751 -199Q3754 -202 3754 -206Q3754 -210 3751 -213Q3748 -216 3744 -216Z'],
  };

  window.GalleryThemes = window.GalleryThemes || {};
  window.GalleryThemes.beach = theme;
})();
