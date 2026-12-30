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
  // A small model maker: curved nets (skin) and round sticks from A to B (limb), each with its own color [red, green, blue, how shiny].
  // Everything together becomes ONE shape: a jet ski with its rider is one order for the graphics chip instead of thirty
  const curve = (points) => {                            // a soft line through a few points: curve([[0, 1], [1, 3]])(.5) = 2
    const at = (u) => { const n = points.findIndex((p) => p[0] >= u), i = n < 0 ? points.length - 1 : Math.max(1, n), [a, b] = [points[i - 1], points[i]]; return mix(a[1], b[1], clamp((u - a[0]) / (b[0] - a[0]), 0, 1)); };
    const line = Float32Array.from({ length: 201 }, (_, i) => (at(i / 200 - .025) + 2 * at(i / 200) + at(i / 200 + .025)) / 4);      // worked out once, then only looked up
    return (u) => { const x = clamp(u, 0, 1) * 200, i = Math.min(199, Math.floor(x)); return mix(line[i], line[i + 1], x - i); };
  };
  function sculpt() {
    const out = [], less = (a, b) => a.map((v, i) => v - b[i]);
    const skin = (w, h, at, color, soft) => {                              // soft: the color may change inside a square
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
      }, (v) => { const r = v * planks, j = Math.floor(r); return r - j < .333 ? (j === 6 ? WHITE : wood(.16)) : j === 6 ? TEAL : j < 2 ? [.02, .13, .17, .6] : wood(.80 + .42 * fixed(j, 95 + d)); });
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
    skin(16, 18, roof(0), (v) => Math.abs(v - .5) > .36 && Math.abs(v - .5) < .44 ? BLUE : CLOTH); skin(8, 6, roof(.03), [.30, .245, .16, 0]);
    [-1, 1].forEach((d) => skin(26, 2, (u, v) => [mix(from, to, u), 1.60 - .035 * Math.abs(Math.sin(u * Math.PI * 3)) - v * (.13 + .05 * Math.abs(Math.sin(u * Math.PI * 13))), d * (.845 + .012 * Math.sin(u * 40) * v)], (u) => Math.floor(u * 13) % 2 ? BLUE : WHITE));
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
    skin(12, 18, (v, u) => { const s = v * 2 - 1, a = Math.min(1, Math.abs(s)); return [X(u), mix(-.45 + .95 * bow(u, 2.4), rail(u), Math.pow(a, 1.4)), Math.sign(s) * wide(u) * Math.sin(a * Math.PI / 2)]; }, (v) => { const a = Math.abs(v * 2 - 1); return a > .60 && a < .78 ? BLUE : WHITE; });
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
      if (kind<.5) c=vec3(.0022)+vec3(.012)*pow(1.-up,4.);                    // the chime: black, because it hangs in the shade and the light is behind it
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
        land: program(gl, ['a'], LAND_VS, LAND_FS), bake: program(gl, ['a'], FULL_VS, BAKE_FS), sky: program(gl, ['a'], FULL_VS, SKY_FS),
        frond: program(gl, ['a', 'b'], gl.getParameter(gl.MAX_VERTEX_TEXTURE_IMAGE_UNITS) ? FROND_VS : FROND_VS.replace('texture2D(heights,g).g', '1.'), FROND_FS), trunk: program(gl, ['a'], TRUNK_VS, TRUNK_FS),
        net: program(gl, ['a'], NET_VS, NET_FS), thing: program(gl, ['a', 'b', 'c'], THING_VS, THING_FS), ball: program(gl, ['a', 'b', 'c'], THING_VS, BALL_FS),
        gull: program(gl, ['a', 'b', 'c'], GULL_VS, GULL_FS), glow: program(gl, ['a'], FULL_VS, GLOW_FS), rays: program(gl, ['a'], FULL_VS, RAYS_FS),
        lens: program(gl, ['a'], FULL_VS, LENS_FS), veil: program(gl, ['a'], FULL_VS, VEIL_FS), spray: program(gl, ['a', 'b'], SPRAY_VS, SPRAY_FS), blur: program(gl, ['a'], FULL_VS, BLUR_FS), soft: program(gl, ['a'], FULL_VS, SOFT_FS), self: program(gl, ['a'], SELF_VS, SELF_FS),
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
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.baked.f); gl.bindRenderbuffer(gl.RENDERBUFFER, gl.createRenderbuffer()); gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT16, tile * 4, tile * 2);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, gl.getParameter(gl.RENDERBUFFER_BINDING)); gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      this.chime = Array.from({ length: 6 }, (_, i) => ({ a: i / 6 * Math.PI * 2 + .3, len: [.52, .40, .60, .46, .56, .36][i] }));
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
      for (const name of Object.keys(all)) { await new Promise((ok) => setTimeout(ok)); if (gl.isContextLost()) return; this[name] = all[name](); }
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
      const RED = [.78, .045, .03], WHITE = [.90, .88, .84], YELLOW = [.98, .60, .03], DARK = [.025, .028, .035];
      if (flat === 'bake') { gl.enable(gl.DEPTH_TEST); gl.bindFramebuffer(gl.FRAMEBUFFER, this.baked.f); gl.viewport(0, 0, this.baked.w, this.baked.h); gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); } else q.tex('baked', 2, this.baked.t);
      const put = flat === 'bake' ? (shape, m) => this.fromSun(shape, m, s.sun) : (shape, m, kind, a, b) => {
        const corner = !flat && this.corners[shape]; q.v4('tile', corner ? [...corner, 1, 0] : [0, 0, 0, 0]); if (corner) q.m4('sunIn', this.sunIn[shape]);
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
      q.n('hasWords', this.words && s.wordsAt ? 1 : 0); q.v4('wordsAt', s.wordsAt || [0, 0, 1, 1]); q.v4('ball', [...s.ball, BALL_R]); q.v4('nut', [...s.nut, .095]); q.v3('boat', s.boat); q.v4('jetA', s.jets[0]); q.v4('jetB', s.jets[1]);
      draw(gl, this.land);
      q = this.use('sky', s); q.v3('R', s.right); q.v3('U', s.up); q.v3('F', s.fwd); gl.uniform2f(q.u.lens, s.lens[0], s.lens[1]); draw(gl, this.full);
      if (s.near) this.spray(s);
      if (s.gulls) {
        q = this.use('gull', s);
        s.gulls.forEach((g) => { q.v3('at', g.at); q.v4('fly', g.fly); gl.uniform2f(q.u.beat, ...g.beat); draw(gl, this.bird); });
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
  let watcher = null, bounce = null, warm = 0;

  const START = 34.0;                                    // the sea starts at a moment when a wave is about to run up

  function measure() {
    const w = Math.max(1, Math.round(canvas.clientWidth * scale)), h = Math.max(1, Math.round(canvas.clientHeight * scale));
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    beach.size(w, h);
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
      near: !one && stay < .95, showChime: two, veil: two, chime: wide > 1 ? [-.70, 1.72, 1.02] : [-.462, 1.93, 1.10],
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

  let materials = null, built = null;
  // ============================================================
  //  THE SOUND OF THE SEA
  // ============================================================
  // Browsers only allow sound after the visitor has touched the page, so the waves fade in with the first tap.
  // The round button at the top turns them off, and the phone remembers that. The file is only downloaded when it's needed
  const WAVES = 'beach-waves.mp3', LOOP = [.5, 40.5];    // from second .5 to 40.5 and back again: made so that you can't hear where it starts over
  const EAR = '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 9.5v5h3.2l4.8 4V5.5l-4.8 4z" fill="currentColor"/><path class="on" d="M15.5 9.2c1.5 1.6 1.5 4 0 5.600M18 6.5c3 3.200 3 7.800 0 11"/><path class="off" d="M16 9.5l5 5M21 9.5l-5 5"/></svg>';
  const SAY = { en: 'Sound of the sea', th: 'เสียงทะเล' };
  function seaSound() {
    const b = document.createElement('button'), taps = ['click', 'touchend', 'keydown'];
    let on = true, ctx = null, volume = null, file = null, now = 0, gone = false;
    try { on = localStorage.getItem('beach-sound') !== 'off'; } catch (_) {}
    const show = () => { b.setAttribute('aria-pressed', String(!!(on && file && ctx && ctx.state === 'running'))); b.title = SAY[document.documentElement.lang === 'th' ? 'th' : 'en']; b.setAttribute('aria-label', b.title); };
    async function wake() {
      const Sound = window.AudioContext || window.webkitAudioContext;
      if (!on || !Sound || gone) return;
      try {
        if (!ctx) { ctx = new Sound(); volume = ctx.createGain(); volume.gain.value = 0; volume.connect(ctx.destination); ctx.onstatechange = show; }
        if (ctx.state !== 'running') await ctx.resume();
        taps.forEach((t) => document.removeEventListener(t, first, true));
        if (file) return show();
        file = 'coming';
        const data = await (await fetch(WAVES)).arrayBuffer(), sea = await new Promise((ok, no) => ctx.decodeAudioData(data, ok, no));      // (old iPhones only know this older way)
        if (gone) return;
        const play = ctx.createBufferSource(); now = 0; play.buffer = sea; play.loop = true; [play.loopStart, play.loopEnd] = LOOP; play.connect(volume); play.start(0, LOOP[0]); file = sea; show(); level();
      } catch (_) { file = null; show(); }                                 // no sound is no problem: the photos matter
    }
    const first = (e) => { if (!b.contains(e.target)) wake(); };
    const sleep = () => { if (ctx && file) (document.hidden ? ctx.suspend() : on && ctx.resume()); };
    b.type = 'button'; b.className = 'th-sound'; b.innerHTML = EAR; show();
    b.addEventListener('click', () => {
      on = b.getAttribute('aria-pressed') !== 'true';
      try { localStorage.setItem('beach-sound', on ? 'on' : 'off'); } catch (_) {}
      if (on) wake(); level(); show();
    });
    taps.forEach((t) => document.addEventListener(t, first, true)); document.addEventListener('visibilitychange', sleep); $('langSwitch').addEventListener('click', show);
    // Asked for every picture: loud at the water, softer between the photos, silent while a video plays
    function level() {
      if (!volume) return;
      const left = document.documentElement.scrollHeight - innerHeight - scrollY, video = !$('lightbox').hidden && $('lightbox').querySelector('iframe');
      const want = !on || video ? 0 : mix(.70, .38, Math.min(stay, smooth(innerHeight * .4, innerHeight * 1.4, left)));
      if (Math.abs(want - now) > .01) { now = want; volume.gain.setTargetAtTime(want, ctx.currentTime, want ? .8 : .15); }
    }
    return {
      button: b, level,
      stop() { gone = true; taps.forEach((t) => document.removeEventListener(t, first, true)); document.removeEventListener('visibilitychange', sleep); if (ctx) ctx.close(); b.remove(); },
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
          scale = Math.min(window.devicePixelRatio || 1, small ? 1.4 : 1.5);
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
      await built;
      await Promise.race([Promise.all([materials, letters]), new Promise((ok) => setTimeout(ok, 2500))]);
      if (beach && playing) { try { beach.write(title, innerWidth / innerHeight); } catch (_) {} }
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

  window.GalleryThemes = window.GalleryThemes || {};
  window.GalleryThemes.beach = theme;
})();
