/* Layer2D cloth (WebGL2): garments built from drawn panels, sewn to each other and draped over the body.
 *
 * pack.garments = { "haori": {
 *   "cell": 40,                                   mesh cell, canvas px
 *   "fine": 6,                                    how many drawn pieces a cell's side is cut into
 *   "hz": 480, "passes": 1,                       steps a second, and rounds of constraints a step
 *   "gravity": 12000, "drag": 2, "follow": 5,     px/s2; air drag 1/s; how strongly it drifts back to where the body carries it, rad/s
 *   "stray": [60, 0.35],                          how far it may get from there: px, and a share of how far it lies from what holds it. A third number is
 *                                                 the most it may be. On an arm this is how far cloth may slide up along it (it sags as it likes): a sleeve
 *                                                 gathers evenly up to its cuff, and the cuff slides whole
 *   "rise": 30,                                   and how far a panel on the torso may ride up over it
 *   "panels": { "sleeveR": {
 *     "layers": ["J04R", "J05R"],                 the layers cut from this piece of cloth (one mesh: a sleeve split at the elbow stays whole)
 *     "arm": "R",                                 worn on this arm: its folds rest on the arm and hang from it. Left out: worn on the torso
 *     "on": "hips",                               a skirt: carried by the hips, not the torso
 *     "stiff": 140,                               how firmly it keeps its drawn shape, rad/s: 60 silk, 150 cotton, 500 a stiffened collar
 *     "shear": 1.2,                               how far a cell's diagonal may lengthen: cloth slants more easily than it stretches
 *     "press": 0.3,                               how short its threads may get, a share of how they are drawn: a soft sleeve that slides down an arm
 *                                                 bunches up this far and no further
 *     "hangs": [x, y],                            only hangs from this point (a tassel), whatever the arm it hangs on does
 *     "rights": 20,                               and how quickly it comes back upright, rad/s, past what its weight does (a piece that must not swing far)
 *     "bare": true } },                           worn on an arm, but its folds don't rest on it (a cuff's lining, sewn to the sleeve)
 *   "hold": [{ "panel", "line": [[x, y], ...], "r": [in, out] }],            carried by the body: wholly within in px of the line, free past out
 *   "firm": [{ "panel", "line", "r": [in, out], "stiff" }],                  stiffer near a line (a lapel, a trimmed hem)
 *   "loose": [{ "panel", "line", "r", "by": 1.8 }],                          spare cloth near a line (under an arm): its threads may lengthen this much
 *   "sew":  [{ "a": panel, "b": panel, "line": [[x, y], ...], "every": 30 }], two panels sewn together along a line on the rest picture
 *   "openings": [{ "panel", "line": [[x, y], ...], "to": [[x, y], ...], "hides": [panels] }],   what the garment leaves open: along the line it goes with
 *                                                 that panel (a lapel's edge), "to" closes it over the body. The panels it hides are never seen in it: a sleeve's inner end
 *   "arms": { "R": ["B03R", "B04R"], "L": [...], "pad": 6, "from": 0.35, "rub": 8 } } }   the skin the sleeves rest on, how far off it they stay, from
 *                                                 how far down the upper arm, and how much a sleeve rubs as it slides along the arm, 1/s
 *
 * Every panel is a grid over its paint. The drawing is each garment's rest shape at every turn of the body, so at rest nothing
 * moves and the picture is the drawing, pixel for pixel. A cloth that has turned from the way it was drawn feels its weight across
 * itself (along itself the drawing already carries it), its threads do not stretch, its cells give a little, seams keep panels
 * together, and a sleeve's two folds stay on their own sides of the arm. A fixed pose is settled from where the body carries the
 * cloth, so it comes out the same every time. Layers are drawn in the pack's own order with the pack's own masks. */
(function (root) {
  "use strict";
  const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
  const sm = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  const inv2 = (A) => { const d = A[0] * A[3] - A[1] * A[2]; return [A[3] / d, -A[1] / d, -A[2] / d, A[0] / d]; };

  // each drawn point lies on a curve (Catmull-Rom) through the sixteen nodes about it, so an edge bends smoothly and not cell by
  // cell; uTurns adds what the drawing itself does at this turn between the nodes
  const VS = `#version 300 es
  precision highp float; precision highp sampler2DArray;
  layout(location = 0) in vec4 aCell; layout(location = 1) in vec2 aUv; layout(location = 2) in vec3 aTurn;
  uniform highp sampler2D uNodes; uniform sampler2DArray uTurns; uniform vec3 uKey; uniform vec4 uView; uniform vec3 uMove; uniform vec2 uAbout; out vec2 vUv, vAt; out float vRim;
  vec4 curve(float u) { return vec4(u * (-0.5 + u * (1.0 - 0.5 * u)), 1.0 + u * u * (-2.5 + 1.5 * u), u * (0.5 + u * (2.0 - 1.5 * u)), u * u * (-0.5 + 0.5 * u)); }
  void main() {
    int first = int(aCell.x), row = int(abs(aCell.y)); vec4 lx = vec4(0.0, 1.0 - aCell.z, aCell.z, 0.0), ly = vec4(0.0, 1.0 - aCell.w, aCell.w, 0.0), wx = aCell.y > 0.0 ? curve(aCell.z) : lx, wy = aCell.y > 0.0 ? curve(aCell.w) : ly;
    vec2 q = vec2(0.0), t = vec2(0.0);
    for (int j = 0; j < 4; j++) for (int i = 0; i < 4; i++) { int k = first + j * row + i; vec4 n = texelFetch(uNodes, ivec2(k & 255, k >> 8), 0); q += wx[i] * wy[j] * n.xy; t += lx[i] * ly[j] * n.zw; }
    if (uKey.z >= 0.0) { vec2 o = mix(texture(uTurns, vec3(aTurn.xy, uKey.x)).xy, texture(uTurns, vec3(aTurn.xy, uKey.y)).xy, uKey.z); t /= max(length(t), 1e-3); q += vec2(t.x * o.x - t.y * o.y, t.y * o.x + t.x * o.y); }
    vUv = aUv; vAt = q; vRim = aTurn.z; vec2 d = q - uAbout; float c = cos(uMove.z), s = sin(uMove.z);
    vec2 p = uAbout + vec2(c * d.x + s * d.y, -s * d.x + c * d.y) + uMove.xy, n = (p - uView.xy) / (uView.zw - uView.xy);
    gl_Position = vec4(n.x * 2.0 - 1.0, 1.0 - n.y * 2.0, 0.0, 1.0);
  }`;
  const FS = `#version 300 es
  precision highp float; in vec2 vUv, vAt; in float vRim; out vec4 oCol;
  uniform sampler2D uTex, uClip, uBehindA, uBehindB; uniform float uOp, uClipMix, uBehind, uSize; uniform int uClipOn, uAlphaOnly, uOpenN; uniform vec2 uOpen[48];
  float outside(vec2 p) {                                // how far outside the opening, canvas px
    float d = 1e18, s = 1.0;
    for (int i = 0, j = uOpenN - 1; i < uOpenN; j = i, i++) {
      vec2 a = uOpen[i], e = uOpen[j] - a, w = p - a, b = w - e * clamp(dot(w, e) / max(dot(e, e), 1e-6), 0.0, 1.0); d = min(d, dot(b, b));
      bvec3 c = bvec3(p.y >= a.y, p.y < uOpen[j].y, e.x * w.y > e.y * w.x); if (all(c) || all(not(c))) s = -s;
    }
    return s * sqrt(d);
  }
  void main() {
    vec4 c = texture(uTex, vUv); float squeeze = determinant(mat2(dFdx(vUv), dFdy(vUv))) * uSize / determinant(mat2(dFdx(vAt), dFdy(vAt)));      // (cloth to a px, as many times as drawn; less than none: turned over)
    if (vUv.x < 0.0 || vUv.y < 0.0 || vUv.x > 1.0 || vUv.y > 1.0) discard;
    ivec2 q = ivec2(gl_FragCoord.xy); c *= uOp * (1.0 - smoothstep(0.5, 0.9, vRim) * (squeeze < 0.0 ? 1.0 : smoothstep(5.0, 9.0, squeeze)));      // (its outline where the cloth is crushed or turned over: slivers, no line)
    if (uClipOn == 1) c *= mix(1.0, texelFetch(uClip, q, 0).a, uClipMix);
    else if (uClipOn == 2) c *= mix(1.0, 1.0 - texelFetch(uClip, q, 0).a, uClipMix);
    if (uOpenN > 0) { float d = outside(vAt); c *= clamp(d / max(fwidth(d), 1e-3) + 0.5, 0.0, 1.0); }
    if (uBehind > 0.0) c *= 1.0 - uBehind * max(texelFetch(uBehindA, q, 0).a, texelFetch(uBehindB, q, 0).a);
    oCol = uAlphaOnly == 1 ? vec4(c.a) : c;
  }`;

  // a layer's keyform k: the texture point (px from its middle) drawn at canvas x, y, and back
  function warp(D, gx, gy) {
    const n = Math.round(Math.sqrt(D.length / 2)), fx = clamp((gx + 1) / 2 * (n - 1), 0, n - 1), fy = clamp((gy + 1) / 2 * (n - 1), 0, n - 1);
    const i = Math.min(n - 2, Math.floor(fx)), j = Math.min(n - 2, Math.floor(fy)), u = fx - i, v = fy - j, a = 2 * (j * n + i), b = a + 2 * n;
    return [(D[a] * (1 - u) + D[a + 2] * u) * (1 - v) + (D[b] * (1 - u) + D[b + 2] * u) * v,
      (D[a + 1] * (1 - u) + D[a + 3] * u) * (1 - v) + (D[b + 1] * (1 - u) + D[b + 3] * u) * v];
  }
  function toTexture(k, L, x, y) {
    const Ai = inv2(k.A), dx = x - k.t[0], dy = y - k.t[1]; let gx = 2 * (Ai[0] * dx + Ai[1] * dy) / L.w, gy = 2 * (Ai[2] * dx + Ai[3] * dy) / L.h;
    if (k.D) { const d = warp(k.D, gx, gy); gx += d[0]; gy += d[1]; }
    return [gx, gy];
  }
  function toCanvas(k, L, u, v) {
    let gx = u, gy = v;
    const flat = k.D && (k.flat ??= k.D.every((x, i) => i % 2 === 0 || Math.abs(x) < 1e-7));
    if (flat) {                                            // (a warp only sideways: along this row a line of straight pieces, taken back piece by piece)
      const n = Math.round(Math.sqrt(k.D.length / 2)), fy = clamp((v + 1) / 2 * (n - 1), 0, n - 1), j = Math.min(n - 2, Math.floor(fy)), t = fy - j, at = (i) => -1 + 2 * i / (n - 1) + k.D[2 * (j * n + i)] * (1 - t) + k.D[2 * ((j + 1) * n + i)] * t;
      let a = at(0), i = 0; if (u <= a) gx = u - a - 1; else { for (; i < n - 1; i++) { const b = at(i + 1); if (u <= b) { gx = -1 + 2 * (i + (b > a ? (u - a) / (b - a) : 0)) / (n - 1); break; } a = b; } if (i === n - 1) gx = 1 + u - a; }
    } else if (k.D) {                                      // (Newton's steps, from the best of a few starts: where the turn squeezes the drawing, stepping back by the warp ran away)
      const off = (x, y) => { const d = warp(k.D, x, y); return [x + d[0] - u, y + d[1] - v]; }; let best = 1e9;
      for (let j = -1.3; j < 1.31; j += .1) { const e = off(j, v), f = Math.hypot(e[0], e[1]); if (f < best) { best = f; gx = j; } }
      for (let i = 0; i < 40 && best > 1e-7; i++) {
        const e = off(gx, gy), h = 1e-5, a = off(gx + h, gy), b = off(gx, gy + h), j0 = (a[0] - e[0]) / h, j1 = (b[0] - e[0]) / h, j2 = (a[1] - e[1]) / h, j3 = (b[1] - e[1]) / h, det = j0 * j3 - j1 * j2; if (Math.abs(det) < 1e-9) break;
        const dx = (j3 * e[0] - j1 * e[1]) / det, dy = (-j2 * e[0] + j0 * e[1]) / det; let t = 1, f = 1e9;
        for (; t > 1e-3; t /= 2) { const q = off(gx - t * dx, gy - t * dy); f = Math.hypot(q[0], q[1]); if (f < best) break; } if (f >= best) break; gx -= t * dx; gy -= t * dy; best = f; }
    }
    const x = gx * L.w / 2, y = gy * L.h / 2; return [k.A[0] * x + k.A[1] * y + k.t[0], k.A[2] * x + k.A[3] * y + k.t[1]];
  }
  function toLine(line, x, y) {                          // how far a point lies from a line of points
    let best = 1e9;
    for (let i = 0; i < line.length; i++) {
      const a = line[i], b = line[i + 1] || a, ux = b[0] - a[0], uy = b[1] - a[1], l = ux * ux + uy * uy;
      const t = l ? clamp(((x - a[0]) * ux + (y - a[1]) * uy) / l, 0, 1) : 0; best = Math.min(best, Math.hypot(x - a[0] - t * ux, y - a[1] - t * uy));
    }
    return best;
  }

  function create(gl, P, host) {
    const M = () => P.motion, { rotP, images } = host, ids = P.layers.map((L) => L.id), mid = Math.floor(P.samples.length / 2), SN = P.samples.length;
    const key = (k, id) => P.samples[k].layers[ids.indexOf(id)], layer = (id) => P.layers[ids.indexOf(id)];

    function paint(list, sc) {                           // the layers' paint as drawn at rest, sc canvas px to one
      let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
      for (const id of list) { const L = layer(id), k = key(mid, id);
        for (const [u, v] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { const x = k.t[0] + (k.A[0] * u * L.w + k.A[1] * v * L.h) / 2, y = k.t[1] + (k.A[2] * u * L.w + k.A[3] * v * L.h) / 2;
          x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); } }
      const w = Math.ceil((x1 - x0) / sc) + 1, h = Math.ceil((y1 - y0) / sc) + 1, cx = new OffscreenCanvas(w, h).getContext("2d", { willReadFrequently: true });
      for (const id of list) { const L = layer(id), k = key(mid, id), A = k.A;
        cx.setTransform(A[0] / sc, A[2] / sc, A[1] / sc, A[3] / sc, (k.t[0] - (A[0] * L.w + A[1] * L.h) / 2 - x0) / sc, (k.t[1] - (A[2] * L.w + A[3] * L.h) / 2 - y0) / sc);
        cx.drawImage(images[id], 0, 0, L.w, L.h); }
      const d = cx.getImageData(0, 0, w, h).data, a = new Uint8Array(w * h); for (let i = 0; i < a.length; i++) a[i] = d[4 * i + 3];
      return { a, w, h, x0, y0, x1, y1, sc, at: (x, y) => { const i = Math.floor((x - x0) / sc), j = Math.floor((y - y0) / sc); return i < 0 || j < 0 || i >= w || j >= h ? 0 : a[j * w + i]; } };
    }

    function build(name, cfg) {
      const cell = cfg.cell || 40, rest = [], cells = [], edges = [], slack = [], press = [], stiff = [], pull = [], owner = [], G = { name, cfg, panels: {}, layers: {} };
      for (const [pid, pc] of Object.entries(cfg.panels)) {
        const im = paint(pc.layers, 4), nx = Math.ceil((im.x1 - im.x0) / cell) + 2, ny = Math.ceil((im.y1 - im.y0) / cell) + 2;
        const gx = (im.x0 + im.x1 - nx * cell) / 2, gy = (im.y0 + im.y1 - ny * cell) / 2, on = new Uint8Array(nx * ny);
        for (let j = 0; j < im.h; j++) for (let i = 0; i < im.w; i++) if (im.a[j * im.w + i] > 4) {      // (a cell on wherever there is paint, 6 px about it)
          const x = im.x0 + i * 4, y = im.y0 + j * 4;
          for (const [dx, dy] of [[-6, -6], [10, -6], [-6, 10], [10, 10]]) on[clamp(Math.floor((y + dy - gy) / cell), 0, ny - 1) * nx + clamp(Math.floor((x + dx - gx) / cell), 0, nx - 1)] = 1;
        }
        const rim = (x, y) => { let n = 0; for (const [a, b] of [[0, 0], [20, 0], [-20, 0], [0, 20], [0, -20], [14, 14], [-14, 14], [14, -14], [-14, -14]]) if (im.at(x + a, y + b) > 127) n++; return 1 - n / 9; };      // (how near its outline a point lies: 0 well inside, 1 outside)
        const base = rest.length / 2, id = new Int32Array((nx + 1) * (ny + 1)).fill(-1), cellAt = new Int32Array(nx * ny).fill(-1), ps = pc.stiff ?? cfg.stiff ?? 150;
        const isOn = (i, j) => i >= 0 && j >= 0 && i < nx && j < ny && on[j * nx + i];
        for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) if (isOn(i - 1, j - 1) || isOn(i, j - 1) || isOn(i - 1, j) || isOn(i, j)) { id[j * (nx + 1) + i] = rest.length / 2; rest.push(gx + i * cell, gy + j * cell); }
        const shear = pc.shear ?? cfg.shear ?? 1.2, seen = new Set(), edge = (a, b, k = 1) => { const s = a < b ? a * 1e6 + b : b * 1e6 + a; if (!seen.has(s)) { seen.add(s); edges.push(a, b); let by = 1; for (const q of cfg.loose || []) if (q.panel === pid) by = Math.max(by, 1 + (q.by - 1) * (1 - sm(q.r[0], q.r[1], toLine(q.line, (rest[2 * a] + rest[2 * b]) / 2, (rest[2 * a + 1] + rest[2 * b + 1]) / 2)))); slack.push(k * by); press.push(pc.press ?? cfg.press ?? 0); } };
        for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) if (isOn(i, j)) {
          const a = id[j * (nx + 1) + i], b = id[j * (nx + 1) + i + 1], c = id[(j + 1) * (nx + 1) + i], d = id[(j + 1) * (nx + 1) + i + 1];
          cellAt[j * nx + i] = cells.length / 4; cells.push(a, b, c, d); edge(a, c); edge(b, d); edge(a, b); edge(c, d); edge(a, d, shear); edge(b, c, shear);
          const x = gx + (i + .5) * cell, y = gy + (j + .5) * cell; let s = ps;
          for (const q of cfg.firm || []) if (q.panel === pid) s = Math.max(s, ps * Math.pow(q.stiff / ps, 1 - sm(q.r[0], q.r[1], toLine(q.line, x, y))));
          stiff.push(s);
        }
        const loose = pc.hangs ? 0 : 1; while (pull.length < rest.length / 2) pull.push(loose);
        // a point of the cloth: the cell it lies in (or the nearest on, let out of it) and its share of the corners
        const pin = (x, y) => { let best = -1, bd = 1e9;
          const ci = Math.floor((x - gx) / cell), cj = Math.floor((y - gy) / cell);
          for (let j = Math.max(0, cj - 3); j <= Math.min(ny - 1, cj + 3); j++) for (let i = Math.max(0, ci - 3); i <= Math.min(nx - 1, ci + 3); i++) if (isOn(i, j)) {
            const d = Math.hypot(x - gx - (i + .5) * cell, y - gy - (j + .5) * cell); if (d < bd) { bd = d; best = j * nx + i; } }
          if (best < 0) return null;
          const u = (x - gx) / cell - best % nx, v = (y - gy) / cell - Math.floor(best / nx); return { c: cellAt[best], w: [(1 - u) * (1 - v), u * (1 - v), (1 - u) * v, u * v] }; };
        while (owner.length < cells.length / 4) owner.push(pid);
        G.panels[pid] = { id: pid, cfg: pc, base, n: rest.length / 2 - base, pin, im, ...lattice(id, nx, ny, isOn, base, gx, gy, cell, pc.fine ?? cfg.fine ?? 6, rim) };
      }
      const N = rest.length / 2; Object.assign(G, { N, cell, cells: Int32Array.from(cells), edges: Int32Array.from(edges), slack: Float64Array.from(slack), press: Float64Array.from(press), stiff: Float64Array.from(stiff), pull: Float64Array.from(pull) });
      // the drawing at every turn: each node goes with the layer it lies deepest in, eased from one to the next where they lap
      G.restAt = P.samples.map(() => new Float32Array(2 * N));
      for (const p of Object.values(G.panels)) {
        const Ls = p.cfg.layers.map((id) => ({ id, L: layer(id), w: new Float32Array(p.n), at: P.samples.map(() => new Float32Array(2 * p.n)) }));
        for (let n = 0; n < p.n; n++) {
          const x = rest[2 * (p.base + n)], y = rest[2 * (p.base + n) + 1]; let best = null, bd = -1e9, sum = 0;
          for (const q of Ls) {
            const [u, v] = toTexture(key(mid, q.id), q.L, x, y);
            const deep = Math.min((1 - Math.abs(u)) * q.L.w / 2, (1 - Math.abs(v)) * q.L.h / 2); if (deep > bd) { bd = deep; best = q; }
            q.w[n] = clamp(deep / 60, 0, 1); sum += q.w[n];
            for (let k = 0; k < SN; k++) { const c = toCanvas(key(k, q.id), q.L, u, v); q.at[k][2 * n] = c[0]; q.at[k][2 * n + 1] = c[1]; }
          }
          if (!sum) { best.w[n] = 1; sum = 1; }
          for (const q of Ls) if (q.w[n]) for (let k = 0; k < SN; k++) for (let a = 0; a < 2; a++) G.restAt[k][2 * (p.base + n) + a] += q.at[k][2 * n + a] * q.w[n] / sum;
        }
        const W = p.where, m = W.length / 2, F = new Float32Array(2 * m), base = P.samples.map((_, k) => { curve(p, G.restAt[k], p.base, F); return Float32Array.from(F); });
        for (const q of Ls) {                              // (what the curve through the nodes leaves out of each layer's own turn, point by point: the turned drawing exactly, and a lining lies deeper)
          const uv = new Float32Array(p.at.length), off = P.samples.map(() => new Float32Array(2 * m)); let far = 0;
          for (let n = 0; n < uv.length; n += 2) { const [u, v] = toTexture(key(mid, q.id), q.L, p.at[n], p.at[n + 1]); uv[n] = (u + 1) / 2; uv[n + 1] = (v + 1) / 2; }
          for (let n = 0; n < m; n++) { const [u, v] = toTexture(key(mid, q.id), q.L, W[2 * n], W[2 * n + 1]);
            for (let k = 0; k < SN; k++) { const c = toCanvas(key(k, q.id), q.L, u, v), x = off[k][2 * n] = c[0] - base[k][2 * n], y = off[k][2 * n + 1] = c[1] - base[k][2 * n + 1]; if (Math.abs(u) < 1.02 && Math.abs(v) < 1.02) far = Math.max(far, Math.abs(x), Math.abs(y)); } }
          G.layers[q.id] = { id: q.id, L: q.L, p, uv, off: far > .1 ? off : null };
        }
      }
      // what the body holds, and the seams
      G.hold = new Float64Array(N);
      for (const q of cfg.hold || []) { const p = G.panels[q.panel]; if (p) for (let n = p.base; n < p.base + p.n; n++) G.hold[n] = Math.max(G.hold[n], (q.by ?? 1) * (1 - sm(q.r[0], q.r[1], toLine(q.line, rest[2 * n], rest[2 * n + 1])))); }
      G.hz = cfg.hz ?? 480; G.holdK = Float64Array.from(G.hold, (h) => (h > .999 ? 1 : 1 - Math.pow(1 - Math.pow(h, 7), 960 / G.hz / (cfg.passes ?? 1)))); G.grip = Int32Array.from([...G.holdK.keys()].filter((n) => G.holdK[n] > 1e-6)); G.free = Float64Array.from(G.hold, (h) => (h > .999 ? 0 : 1));
      const sew = [];
      for (const q of cfg.sew || []) {
        const A = G.panels[q.a], B = G.panels[q.b]; if (!A || !B) continue;
        for (let i = 0; i < q.line.length; i++) { const a = q.line[i], b = q.line[i + 1], n = b ? Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / (q.every || 30))) : 1;
          for (let j = 0; j < n; j++) { const x = a[0] + (b ? (b[0] - a[0]) * j / n : 0), y = a[1] + (b ? (b[1] - a[1]) * j / n : 0), u = A.pin(x, y), v = B.pin(x, y); if (u && v) sew.push({ u, v, k: q.k ?? 1 }); } }
      }
      G.open = (cfg.openings || []).filter((q) => G.panels[q.panel]).map((q) => { const line = []; for (let i = 0; i < q.line.length; i++) { const a = q.line[i], b = q.line[i + 1] || a, n = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / 28)); for (let j = 0; j < n; j++) line.push([a[0] + (b[0] - a[0]) * j / n, a[1] + (b[1] - a[1]) * j / n]); }
        const pins = line.slice(0, 48 - q.to.length).map(([x, y]) => G.panels[q.panel].pin(x, y)); return { ...q, pins, at: new Float32Array(2 * (pins.length + q.to.length)) }; });
      for (const q of G.open) for (const id of q.hides) if (G.panels[id]) G.panels[id].open = q;
      G.owner = owner.map((q) => G.panels[q]); G.hung = Object.values(G.panels).filter((p) => p.cfg.hangs && p.cfg.rights); G.SW = Float64Array.from(sew.flatMap((q) => [...q.u.w, ...q.v.w, q.k])); G.SC = Int32Array.from(sew.flatMap((q) => [4 * q.u.c, 4 * q.v.c])); G.sew = sew; G.arms = arms(cfg, G); const stray = cfg.stray || [60, .35]; G.far = new Float64Array(N); G.rise = new Float64Array(N); G.limb = new Int8Array(N).fill(-1); G.along = new Float64Array(8);      // (the further from what holds it, the more)
      for (const p of Object.values(G.panels)) { const at = []; for (let n = p.base; n < p.base + p.n; n++) if (G.hold[n] > (p.cfg.arm ? .6 : .9)) at.push([rest[2 * n], rest[2 * n + 1]]);
        const seams = (cfg.sew || []).filter((q) => (q.a === p.id || q.b === p.id) && !(p.cfg.arm && G.panels[q.a]?.cfg.arm === G.panels[q.b]?.cfg.arm)); for (const q of seams) at.push(...q.line);      // (what is only sewn to a sleeve holds none of it)
        for (let n = p.base; n < p.base + p.n; n++) { const x = rest[2 * n], y = rest[2 * n + 1]; let d = at.length ? 1e9 : 0, e = 1e9; for (const a of at) d = Math.min(d, Math.hypot(a[0] - x, a[1] - y)); for (const q of seams) e = Math.min(e, toLine(q.line, x, y));
          const [u, v, w = 1e9] = p.cfg.stray || stray; G.far[n] = Math.min(u + v * d, w) + (p.cfg.arm ? 2000 * (1 - sm(40, 260, e)) : 0); G.rise[n] = p.cfg.arm ? 1e9 : cfg.rise ?? 1e9;
          if (p.cfg.arm && !p.cfg.hangs) { const B = bonesAtRest(p.cfg.arm); G.limb[n] = (p.cfg.arm === "L" ? 2 : 0) + ((x - B[1][0]) * (B[2][0] - B[1][0]) + (y - B[1][1]) * (B[2][1] - B[1][1]) > 0 ? 1 : 0); } } }   // (a sleeve by its seam goes where the other cloth does)
      Object.assign(G, { X: new Float64Array(2 * N), V: new Float64Array(2 * N), O: new Float64Array(2 * N), Q: new Float64Array(2 * N), S: new Float64Array(2 * N), S1: new Float64Array(2 * N), T: new Float64Array(2 * N),
        rc: new Float64Array(N).fill(1), rs: new Float64Array(N), qc: new Float64Array(2 * cells.length), len: new Float64Array(edges.length / 2), low: new Float64Array(edges.length / 2), turn: null, live: false });
      buffers(G); return G;
    }

    // the mesh a panel is drawn with: each cell cut m x m. Past the paint, where the curve has no node, one is put on the line on from
    // the last two (a ghost). start, who, how: the same curve worked out here, each cell cut 3 x 3, to see what it leaves out of the drawing
    function lattice(id, nx, ny, isOn, base, gx, gy, cell, m, rim) {
      const at = (i, j) => (i < 0 || j < 0 || i > nx || j > ny ? -1 : id[j * (nx + 1) + i]), row = nx + 3, slot = (i, j) => (j + 1) * row + i + 1, known = new Map();
      const node = (i, j) => { const k = slot(i, j); if (known.has(k)) return known.get(k); const n = at(i, j), got = []; let out = n >= 0 ? [[n - base, 1]] : null;
        if (!out) { for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1]]) { const p = at(i + a, j + b), q = at(i + 2 * a, j + 2 * b); if (p >= 0 && q >= 0 && (got.length < 4 || a * b === 0)) got.push([p, q]); }
          if (got.length) out = got.flatMap(([p, q]) => [[p - base, 2 / got.length], [q - base, -1 / got.length]]); }
        known.set(k, out); return out; };
      const w4 = (u) => [u * (-.5 + u * (1 - .5 * u)), 1 + u * u * (-2.5 + 1.5 * u), u * (.5 + u * (2 - 1.5 * u)), u * u * (-.5 + .5 * u)], l4 = (u) => [0, 1 - u, u, 0];
      const cut = (m, each) => { const seen = new Map(), tri = [];
        const point = (i, j, a, b) => { const k = (j * m + b) * 65536 + i * m + a; if (!seen.has(k)) { const u = a / m, v = b / m, X = w4(u), Y = w4(v); let whole = true; for (let q = 0; q < 4; q++) for (let p = 0; p < 4; p++) if (Math.abs(X[p] * Y[q]) > 1e-7 && !node(i + p - 1, j + q - 1)) whole = false;
          each(i, j, u, v, whole); seen.set(k, seen.size); } return seen.get(k); };
        for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) if (isOn(i, j)) for (let b = 0; b < m; b++) for (let a = 0; a < m; a++) { const p = point(i, j, a, b), q = point(i, j, a + 1, b), r = point(i, j, a, b + 1), s = point(i, j, a + 1, b + 1); tri.push(p, q, s, p, s, r); }
        return tri; };
      const start = [0], who = [], how = [], where = [], spot = [], cells = [], spots = [], pos = [], W = 3 * nx + 1, H = 3 * ny + 1;
      cut(3, (i, j, u, v, whole) => { const X = whole ? w4(u) : l4(u), Y = whole ? w4(v) : l4(v), sum = new Map(); for (let q = 0; q < 4; q++) for (let p = 0; p < 4; p++) { const w = X[p] * Y[q]; if (Math.abs(w) > 1e-7) for (const [n, x] of node(i + p - 1, j + q - 1)) sum.set(n, (sum.get(n) || 0) + w * x); }
        for (const [n, w] of sum) if (Math.abs(w) > 1e-5) { who.push(n); how.push(w); } start.push(who.length); where.push(gx + (i + u) * cell, gy + (j + v) * cell); spot.push(Math.round((j + v) * 3) * W + Math.round((i + u) * 3)); });
      const tri = cut(m, (i, j, u, v, whole) => { cells.push(slot(i - 1, j - 1), whole ? row : -row, u, v); spots.push(((i + u) * 3 + .5) / W, ((j + v) * 3 + .5) / H, rim(gx + (i + u) * cell, gy + (j + v) * cell)); pos.push(gx + (i + u) * cell, gy + (j + v) * cell); });
      const real = [], ghost = []; for (const [k, e] of known) if (e) (e.length === 1 ? real : ghost).push([k, e]);
      return { start: Uint32Array.from(start), who: Uint16Array.from(who), how: Float32Array.from(how), where, spot, W, H, size: row * (ny + 3), cells, spots, at: pos, tri: Uint16Array.from(tri), real: Int32Array.from(real.flatMap(([k, e]) => [k, e[0][0]])),
        ghosts: Int32Array.from(ghost.flatMap(([k, e]) => [k, e.length])), of: Int32Array.from(ghost.flatMap(([, e]) => e.map((q) => q[0]))), share: Float32Array.from(ghost.flatMap(([, e]) => e.map((q) => q[1]))) };
    }
    function curve(p, X, base, F) {                        // F: the points of a panel's curve through nodes X
      const { start, who, how } = p; for (let v = 0, e = 0; v < start.length - 1; v++) { let x = 0, y = 0; for (const z = start[v + 1]; e < z; e++) { const n = 2 * (base + who[e]), w = how[e]; x += w * X[n]; y += w * X[n + 1]; } F[2 * v] = x; F[2 * v + 1] = y; }
    }

    // the arms under the sleeves: how thick the skin is along each, on either side, and the sleeve's folds that rest on it
    function arms(cfg, G) {
      const out = {}, AR = cfg.arms || {};
      for (const s of ["R", "L"]) {
        const ps = Object.values(G.panels).filter((p) => p.cfg.arm === s); if (!ps.length) continue;
        const B = bonesAtRest(s), sg = s === "R" ? 1 : -1, im = AR[s] ? paint(AR[s], 4) : null, thick = [];
        for (let e = 0; e < 2; e++) { const a = B[e], b = B[e + 1], l = Math.hypot(b[0] - a[0], b[1] - a[1]), ux = (b[0] - a[0]) / l, uy = (b[1] - a[1]) / l, row = [];
          for (let i = 0; i <= 12; i++) { const c = [a[0] + ux * l * i / 12, a[1] + uy * l * i / 12], r = [0, 0];
            if (im) [1, -1].forEach((o, q) => { while (r[q] < 160 && im.at(c[0] - o * sg * uy * r[q], c[1] + o * sg * ux * r[q]) > 127) r[q] += 2; });
            row.push(r); }
          thick.push(row); }
        const fold = [];
        for (const p of ps) if (!p.cfg.hangs && !p.cfg.bare) { const m = p.im, edge = [];
          for (let j = 1; j < m.h - 1; j++) for (let i = 1; i < m.w - 1; i++) if (m.a[j * m.w + i] > 127 && (m.a[j * m.w + i - 1] <= 127 || m.a[j * m.w + i + 1] <= 127 || m.a[(j - 1) * m.w + i] <= 127 || m.a[(j + 1) * m.w + i] <= 127)) edge.push([m.x0 + (i + .5) * 4, m.y0 + (j + .5) * 4]);
          const got = []; for (const q of edge) if (!got.some((g) => Math.hypot(g[0] - q[0], g[1] - q[1]) < 26)) got.push(q);
          for (const q of got) { const u = p.pin(q[0], q[1]); if (u) fold.push({ ...u, side: 0, room: 0, own: p.cfg.arm }); } }
        out[s] = { s, sg, thick, fold, pad: AR.pad ?? 6, from: AR.from ?? 0, rub: AR.rub ?? 0, on: ps.filter((p) => !p.cfg.hangs), bone: new Float64Array(6), bone1: new Float64Array(6), b: new Float64Array(6), o: new Float64Array(6) };
      }
      return out;
    }
    function bonesAtRest(s) { const a = "arm" + s; return [host.ballOf(s), M().elbow[a], M().hand[a]]; }

    // ---- where her body carries the cloth, as drawn at this turn --------------------------------------------------------
    function girdle(s, f) {
      const arm = "arm" + s, sg = s === "L" ? 1 : -1, th = (f.raise || 0) + (f["raise" + s] || 0), GL = M().shoulderLift, J0 = host.ballOf(s), E = M().elbow[arm];
      const all = GL ? host.collarTurn(s, th) : 0, C = GL ? GL.root[arm] : J0, J = rotP(J0, C, all), l = Math.hypot(E[0] - J0[0], E[1] - J0[1]);
      return { s, sg, th, all, C, J0, J, E, GL, ax: rotP([(E[0] - J0[0]) / l, (E[1] - J0[1]) / l], [0, 0], all), k: 1 / (J0[0] - C[0] || 1), swing: (f[arm] || 0) + sg * (f.lift || 0), e: sg * (f["elbow" + s] || 0) };
    }
    function bend(p, g, cloth) {                           // (motion.shoulderLift's bend, the way the shader takes it off)
      if (!g.th) return p;
      const GL = g.GL; if (!GL) return cloth ? p : rotP(p, g.J0, g.sg * g.th);
      const E = cloth ? GL.cloth : GL.arm, v = sm(GL.along[0], GL.along[1], (p[0] - g.C[0]) * g.k);
      const lift = cloth ? v * (1 - sm(E.rows[0], E.rows[1], p[1])) : Math.max(v, sm(0, 260, p[1] - g.J0[1])), q = rotP(p, g.C, g.all * lift);
      const dx = q[0] - g.J[0], dy = q[1] - g.J[1]; let a = Math.atan2(g.ax[0] * dy - g.ax[1] * dx, g.ax[0] * dx + g.ax[1] * dy) * (g.s === "R" ? 1 : -1); if (a < -1.95) a += 2 * Math.PI;
      const t = clamp(a < 0 ? (-a - E.in[0]) / (E.in[1] - E.in[0]) : (a - E.out[0]) / (E.out[1] - E.out[0]), 0, 1), u = t * t * (3 - 2 * t);
      const w = (1 - (a < 0 ? u : .5 * (t + u))) * (E.reach ? 1 - sm(E.reach[0], E.reach[1], Math.hypot(dx, dy)) : 1);
      return rotP(q, g.J, (g.sg * Math.min(g.th, E.max ?? 9) - g.all) * w);
    }
    function onArm(p, g, f) {
      if (g.e) { const c = host.elbowPivot(g.J0, g.E, g.e), l = Math.hypot(g.E[0] - g.J0[0], g.E[1] - g.J0[1]), along = ((p[0] - g.E[0]) * (g.E[0] - g.J0[0]) + (p[1] - g.E[1]) * (g.E[1] - g.J0[1])) / l; p = rotP(p, c, g.e * sm(-110, 110, along)); }
      p = bend(p, g, false); return host.torsoFwd(g.swing ? rotP(p, M().shoulder["arm" + g.s], g.swing) : p, f);
    }
    function openings(G, f) {                              // where the garment's openings are now
      for (const q of G.open) { let i = 0;
        for (const u of q.pins) { let x = 0, y = 0; for (let j = 0; j < 4; j++) { const n = 2 * G.cells[4 * u.c + j]; x += u.w[j] * G.X[n]; y += u.w[j] * G.X[n + 1]; } q.at[i++] = x; q.at[i++] = y; }
        for (const p of q.to) { const c = host.torsoFwd(p, f); q.at[i++] = c[0]; q.at[i++] = c[1]; } }
    }
    function carry(G, f) {
      const k = clamp((f.a + 1) / 2 * (SN - 1), 0, SN - 1 - 1e-6), i = Math.floor(k), u = k - i, a = G.restAt[i], b = G.restAt[Math.min(SN - 1, i + 1)], Q = G.Q;
      const g = { R: girdle("R", f), L: girdle("L", f) }; G.key = [i, u];
      if (G.turn !== f.a) {
        G.turn = f.a; for (let n = 0; n < Q.length; n++) Q[n] = a[n] + (b[n] - a[n]) * u;
        const C = G.cells, qc = G.qc, E = G.edges;
        for (let c = 0; c < C.length; c += 4) { let mx = 0, my = 0; for (let j = 0; j < 4; j++) { mx += Q[2 * C[c + j]] / 4; my += Q[2 * C[c + j] + 1] / 4; } for (let j = 0; j < 4; j++) { qc[2 * (c + j)] = Q[2 * C[c + j]] - mx; qc[2 * (c + j) + 1] = Q[2 * C[c + j] + 1] - my; } }
        for (let e = 0; e < G.len.length; e++) { const l = Math.hypot(Q[2 * E[2 * e]] - Q[2 * E[2 * e + 1]], Q[2 * E[2 * e] + 1] - Q[2 * E[2 * e + 1] + 1]); G.len[e] = G.slack[e] * l; G.low[e] = G.press[e] * l; }
        for (const A of Object.values(G.arms)) { const B = bonesAtRest(A.s).flat(); for (const q of A.fold) { let x = 0, y = 0; for (let j = 0; j < 4; j++) { const n = C[4 * q.c + j]; x += q.w[j] * Q[2 * n]; y += q.w[j] * Q[2 * n + 1]; } const d = nearest(B, A.sg, x, y); q.side = Math.sign(d.sd); q.room = Math.abs(d.sd); } }
      }
      const S = G.S;
      for (const p of Object.values(G.panels)) if (p.cfg.hangs) {          // ("hangs": [x, y]: from this point, whatever it is sewn to does)
        const h = p.cfg.hangs, w = p.root ||= p.pin(h[0], h[1]); let x = 0, y = 0; for (let j = 0; j < 4; j++) { const n = G.cells[4 * w.c + j]; x += w.w[j] * Q[2 * n]; y += w.w[j] * Q[2 * n + 1]; }
        w.x = x; w.y = y; const at = p.cfg.arm ? onArm([x, y], g[p.cfg.arm], f) : p.cfg.on === "hips" ? host.hipsFwd([x, y], f) : host.torsoFwd(bend(bend([x, y], g.R, true), g.L, true), f); for (let n = p.base; n < p.base + p.n; n++) { S[2 * n] = Q[2 * n] + at[0] - x; S[2 * n + 1] = Q[2 * n + 1] + at[1] - y; }
      } else for (let n = p.base; n < p.base + p.n; n++) {
        let q = [Q[2 * n], Q[2 * n + 1]];
        if (p.cfg.arm) q = onArm(q, g[p.cfg.arm], f); else if (p.cfg.on === "hips") q = host.hipsFwd(q, f); else { q = bend(bend(q, g.R, true), g.L, true); q = host.torsoFwd(q, f); }
        S[2 * n] = q[0]; S[2 * n + 1] = q[1];
      }
      for (const A of Object.values(G.arms)) { const q = g[A.s], B = bonesAtRest(A.s), half = { ...q, e: 0 };
        const E = q.e ? rotP(B[1], host.elbowPivot(q.J0, q.E, q.e), q.e / 2) : B[1], H = q.e ? rotP(B[2], host.elbowPivot(q.J0, q.E, q.e), q.e) : B[2];
        A.bone.set([...onArm(B[0], half, f), ...onArm(E, half, f), ...onArm(H, half, f)]); }
    }

    // ---- the cloth ------------------------------------------------------------------------------------------------------
    const near = { sd: 0, e: 0, t: 0, cx: 0, cy: 0, nx: 0, ny: 0, past: false };
    function nearest(B, sg, x, y) {                        // the nearest place along an arm, and how far to its outer side (+) the point lies
      let best = 1e18;
      for (let e = 0; e < 2; e++) {
        const ax = B[2 * e], ay = B[2 * e + 1], ux = B[2 * e + 2] - ax, uy = B[2 * e + 3] - ay, l2 = ux * ux + uy * uy; let t = ((x - ax) * ux + (y - ay) * uy) / l2;
        const past = e === 0 && t < 0; t = clamp(t, 0, e ? 1.3 : 1); const cx = ax + t * ux, cy = ay + t * uy, d = (x - cx) ** 2 + (y - cy) ** 2;
        if (d < best) { best = d; const l = Math.sqrt(l2); near.e = e; near.t = t; near.cx = cx; near.cy = cy; near.nx = -sg * uy / l; near.ny = sg * ux / l; near.past = past; }
      }
      if (near.e ? near.t === 0 : near.t === 1) {          // (round the elbow's tip: outward is between the two bones' own, or past a right angle it told the wrong side)
        const ax = B[2] - B[0], ay = B[3] - B[1], bx = B[4] - B[2], by = B[5] - B[3], a = Math.hypot(ax, ay), b = Math.hypot(bx, by), x1 = -sg * (ay / a + by / b), y1 = sg * (ax / a + bx / b), l = Math.hypot(x1, y1) || 1; near.nx = x1 / l; near.ny = y1 / l; }
      near.sd = Math.sqrt(best) * (near.nx * (x - near.cx) + near.ny * (y - near.cy) < 0 ? -1 : 1); return near;
    }
    function step(G, dt, T, arm, keep, wind) {
      const { X, V, O, Q, N, pull, SW, SC, far, rise, limb, along, cells: C, edges: E, len, low, qc, stiff, hold, holdK, free, rc, rs, cfg } = G, g = (cfg.gravity ?? 12000) * dt, fw = (dt * (cfg.follow ?? 5)) ** 2, kf = fw / (1 + fw), nC = C.length / 4, nE = len.length, iters = cfg.passes ?? 1, firm = 2 / iters, grip = G.grip;
      for (const A of arm) {                               // a sleeve sliding along its arm rubs on it
        const b = A.b, o = A.o, k = 1 - Math.exp(-A.rub * dt); let x0 = b[2] - b[0], y0 = b[3] - b[1], x1 = b[4] - b[2], y1 = b[5] - b[3], l = Math.hypot(x0, y0); x0 /= l; y0 /= l; l = Math.hypot(x1, y1); x1 /= l; y1 /= l; along.set([x0, y0, x1, y1], A.s === "L" ? 4 : 0);
        const v0 = ((b[0] - o[0]) * x0 + (b[1] - o[1]) * y0) / dt, v1 = ((b[2] - o[2]) * x1 + (b[3] - o[3]) * y1) / dt; o.set(b);
        for (const p of A.on) for (let i = 2 * p.base, z = i + 2 * p.n; i < z; i += 2) { const w = clamp(((X[i] - b[2]) * x1 + (X[i + 1] - b[3]) * y1) / 120 + .5, 0, 1), a = (1 - w) * k * (V[i] * x0 + V[i + 1] * y0 - v0), c = w * k * (V[i] * x1 + V[i + 1] * y1 - v1); V[i] -= a * x0 + c * x1; V[i + 1] -= a * y0 + c * y1; }
      }
      for (let n = 0; n < N; n++) { const i = 2 * n, co = Math.max(0, rc[n]), fr = free[n], up = pull[n] * Math.min(1, Math.max(0, (T[i + 1] - X[i + 1]) / 60));
        V[i] = (V[i] + g * co * rs[n] * (1 - up) + wind) * keep; V[i + 1] = (V[i + 1] + g * ((1 - co * rc[n]) * (1 - up) + up)) * keep;
        O[i] = X[i]; O[i + 1] = X[i + 1]; X[i] += fr * V[i] * dt; X[i + 1] += fr * V[i + 1] * dt; X[i] += (T[i] - X[i]) * kf * pull[n]; X[i + 1] += (T[i + 1] - X[i + 1]) * kf * pull[n]; }
      for (const p of G.hung) { const w = p.root, r = 1 - Math.exp(-((dt * p.cfg.rights) ** 2)); if (!w) continue; let x = -w.x, y = -w.y; for (let j = 0; j < 4; j++) { const n = 2 * C[4 * w.c + j]; x += w.w[j] * X[n]; y += w.w[j] * X[n + 1]; }
        for (let i = 2 * p.base, z = i + 2 * p.n; i < z; i++) X[i] += (Q[i] + (i & 1 ? y : x) - X[i]) * r; }      // (upright under the point it hangs from)
      for (let it = 0; it < iters; it++) {
        for (let q = 0; q < nE; q++) {                     // its threads: no longer than drawn, and pressed together only so far
          const e = it & 1 ? nE - 1 - q : q, na = E[2 * e], nb = E[2 * e + 1], a = 2 * na, b = 2 * nb, dx = X[b] - X[a], dy = X[b + 1] - X[a + 1], l = Math.sqrt(dx * dx + dy * dy); if (l <= len[e] && l >= low[e]) continue;
          const wa = free[na], wb = free[nb], ws = wa + wb; if (!ws) continue; const c = (l - (l > len[e] ? len[e] : low[e])) / Math.max(l, 1e-6) / ws; X[a] += wa * c * dx; X[a + 1] += wa * c * dy; X[b] -= wb * c * dx; X[b + 1] -= wb * c * dy;
        }
        const last = it === iters - 1; if (last) { rc.fill(0); rs.fill(0); }
        for (let q = 0; q < nC; q++) {                     // its cells: each drawn toward its own drawing, turned as it lies
          const c = 4 * q, a = 2 * C[c], b = 2 * C[c + 1], d = 2 * C[c + 2], e = 2 * C[c + 3], r = 2 * c, mx = (X[a] + X[b] + X[d] + X[e]) / 4, my = (X[a + 1] + X[b + 1] + X[d + 1] + X[e + 1]) / 4;
          let A = 0, B = 0, i = r;
          A += qc[i] * (X[a] - mx) + qc[i + 1] * (X[a + 1] - my); B += qc[i] * (X[a + 1] - my) - qc[i + 1] * (X[a] - mx); i += 2;
          A += qc[i] * (X[b] - mx) + qc[i + 1] * (X[b + 1] - my); B += qc[i] * (X[b + 1] - my) - qc[i + 1] * (X[b] - mx); i += 2;
          A += qc[i] * (X[d] - mx) + qc[i + 1] * (X[d + 1] - my); B += qc[i] * (X[d + 1] - my) - qc[i + 1] * (X[d] - mx); i += 2;
          A += qc[i] * (X[e] - mx) + qc[i + 1] * (X[e + 1] - my); B += qc[i] * (X[e + 1] - my) - qc[i + 1] * (X[e] - mx);
          const l = Math.sqrt(A * A + B * B) || 1, co = A / l, si = B / l, w = firm * (dt * stiff[q]) ** 2, k = w / (1 + w); i = r;
          X[a] += k * (mx + co * qc[i] - si * qc[i + 1] - X[a]); X[a + 1] += k * (my + si * qc[i] + co * qc[i + 1] - X[a + 1]); i += 2;
          X[b] += k * (mx + co * qc[i] - si * qc[i + 1] - X[b]); X[b + 1] += k * (my + si * qc[i] + co * qc[i + 1] - X[b + 1]); i += 2;
          X[d] += k * (mx + co * qc[i] - si * qc[i + 1] - X[d]); X[d + 1] += k * (my + si * qc[i] + co * qc[i + 1] - X[d + 1]); i += 2;
          X[e] += k * (mx + co * qc[i] - si * qc[i + 1] - X[e]); X[e + 1] += k * (my + si * qc[i] + co * qc[i + 1] - X[e + 1]);
          if (last) for (let j = 0; j < 4; j++) { rc[C[c + j]] += co; rs[C[c + j]] += si; }
        }
        for (let q = 0; q < SW.length; q += 9) {           // its seams
          const a = SC[q / 9 * 2], b = SC[q / 9 * 2 + 1]; let dx = 0, dy = 0, w = 0;
          for (let j = 0; j < 4; j++) { const m = C[a + j], n = C[b + j], u = SW[q + j], v = SW[q + 4 + j]; dx += v * X[2 * n] - u * X[2 * m]; dy += v * X[2 * n + 1] - u * X[2 * m + 1]; w += free[m] * u * u + free[n] * v * v; }
          if (!w) continue; const k = SW[q + 8] / w; dx *= k; dy *= k;
          for (let j = 0; j < 4; j++) { const m = C[a + j], n = C[b + j], u = free[m] * SW[q + j], v = free[n] * SW[q + 4 + j]; X[2 * m] += u * dx; X[2 * m + 1] += u * dy; X[2 * n] -= v * dx; X[2 * n + 1] -= v * dy; }
        }
        for (let n = 0; n < N; n++) if (pull[n]) { const i = 2 * n, dx = X[i] - T[i], dy = X[i + 1] - T[i + 1], m = far[n], q = 2 * limb[n]; if (q >= 0) { const a = -(dx * along[q] + dy * along[q + 1]) - m; if (a > 0) { X[i] += a * along[q]; X[i + 1] += a * along[q + 1]; } continue; } const d = Math.sqrt(dx * dx + dy * dy); if (d > m) { X[i] = T[i] + dx * m / d; X[i + 1] = T[i + 1] + dy * m / d; } if (X[i + 1] < T[i + 1] - rise[n]) X[i + 1] = T[i + 1] - rise[n]; }      // (as far as it may stray, then clear of the skin)
        for (const A of arm) for (const q of A.fold) {     // a sleeve's folds: each on its own side of the arm, clear of the skin
          let x = 0, y = 0; for (let j = 0; j < 4; j++) { const n = 2 * C[4 * q.c + j]; x += q.w[j] * X[n]; y += q.w[j] * X[n + 1]; }
          const d = nearest(A.b, A.sg, x, y); if (d.past || !d.e && d.t < A.from) continue;
          const row = A.thick[d.e], t = Math.min(1, d.t) * 12, i = Math.min(11, Math.floor(t)), o = q.side > 0 ? 0 : 1, need = Math.min(q.room, row[i][o] + (row[i + 1][o] - row[i][o]) * (t - i) + A.pad) * (d.e ? 1 : sm(A.from, A.from + .2, d.t)), v = q.side * d.sd;
          if (v >= need) continue;
          let nx, ny, by; if (v > 1) { nx = (x - d.cx) / v; ny = (y - d.cy) / v; by = need - v; } else { nx = q.side * d.nx; ny = q.side * d.ny; by = need - v; }
          let w = 0; for (let j = 0; j < 4; j++) w += free[C[4 * q.c + j]] * q.w[j] ** 2; if (!w) continue; by /= w;
          for (let j = 0; j < 4; j++) { const n = C[4 * q.c + j]; X[2 * n] += free[n] * q.w[j] * by * nx; X[2 * n + 1] += free[n] * q.w[j] * by * ny; }
        }
        for (let q = 0; q < grip.length; q++) { const n = grip[q], i = 2 * n; X[i] += (T[i] - X[i]) * holdK[n]; X[i + 1] += (T[i + 1] - X[i + 1]) * holdK[n]; }
      }
      for (let n = 0; n < N; n++) { const l = Math.hypot(rc[n], rs[n]) || 1; rc[n] /= l; rs[n] /= l; V[2 * n] = (X[2 * n] - O[2 * n]) / dt; V[2 * n + 1] = (X[2 * n + 1] - O[2 * n + 1]) / dt; }
    }
    function upright(G) {                                  // a tassel under the point of the other cloth it is sewn to, hanging straight
      for (const s of G.sew) for (const [u, o] of [[s.u, s.v], [s.v, s.u]]) { const p = G.owner[u.c]; if (!p.cfg.hangs || false) continue; const C = G.cells, r = p.root; let x = 0, y = 0, qx = 0, qy = 0;
        for (let j = 0; j < 4; j++) { const n = C[4 * o.c + j], m = C[4 * u.c + j]; x += o.w[j] * G.X[2 * n]; y += o.w[j] * G.X[2 * n + 1]; qx += u.w[j] * G.Q[2 * m]; qy += u.w[j] * G.Q[2 * m + 1]; }
        if (r && Math.abs(qx - r.x) + Math.abs(qy - r.y) > 30) continue; for (let n = p.base; n < p.base + p.n; n++) { G.X[2 * n] = G.Q[2 * n] + x - qx; G.X[2 * n + 1] = G.Q[2 * n + 1] + y - qy; G.V[2 * n] = G.V[2 * n + 1] = 0; } }
    }
    function pose(f, now, fixed) {                         // this frame's cloth: settled for a fixed pose, else moved on to now
      for (const G of all) {
        const A = Object.values(G.arms);
        if (fixed || !G.live || now < G.t || now - G.t > .5) {      // (or it was away: paused, or put to another time)
                                       // (her arms brought to the pose from hanging, so the cloth folds the way it would)
          const arms = ["raise", "raiseR", "raiseL", "elbowR", "elbowL"], big = Math.max(0, ...arms.map((k) => Math.abs(f[k] || 0))), parts = Math.ceil(big / .12), part = (u) => { const o = { ...f }; for (const k of arms) if (f[k]) o[k] = f[k] * u; return o; };
          carry(G, part(0)); G.X.set(G.S); G.V.fill(0); G.rc.fill(1); G.rs.fill(0); for (const q of A) { q.b.set(q.bone); q.o.set(q.bone); }
          for (let w = 1; w <= parts; w++) { G.S1.set(G.S); for (const q of A) q.bone1.set(q.bone); carry(G, part(w / parts));
            for (let i = 1; i <= 24; i++) { const u = i / 24; for (let k = 0; k < G.S.length; k++) G.T[k] = G.S1[k] + (G.S[k] - G.S1[k]) * u; for (const q of A) for (let k = 0; k < 6; k++) q.b[k] = q.bone1[k] + (q.bone[k] - q.bone1[k]) * u; step(G, 1 / G.hz, G.T, A, .96, 0); } }
          if (parts) for (let i = 0; i < 420; i++) { if (i === 120) upright(G); step(G, 1 / G.hz, G.S, A, i < 120 ? .96 : i < 340 ? .985 : .93, 0); }
          G.V.fill(0); G.live = !fixed;
        } else {
          carry(G, f);
          const n = clamp(Math.round((now - G.t) * G.hz), 1, 40), dt = 1 / G.hz;
          for (const p of Object.values(G.panels)) { const a = 2 * p.base, z = a + 2 * p.n; let jump = 0; for (let i = a; i < z; i += 8) jump = Math.max(jump, Math.abs(G.S[i] - G.S1[i]) + Math.abs(G.S[i + 1] - G.S1[i + 1]));
            if (jump > 60 * n) { for (let i = a; i < z; i++) { G.X[i] = G.S1[i] = G.S[i]; G.V[i] = 0; } const q = G.arms[p.cfg.arm]; if (q) { q.bone1.set(q.bone); q.o.set(q.bone); } } }      // (put elsewhere at once, not moved there: as drawn, and from there it settles)
          for (let s = 1; s <= n; s++) { const u = s / n; for (let i = 0; i < G.S.length; i++) G.T[i] = G.S1[i] + (G.S[i] - G.S1[i]) * u;
            for (const q of A) for (let i = 0; i < 6; i++) q.b[i] = q.bone1[i] + (q.bone[i] - q.bone1[i]) * u;
            const t = now - (n - s) * dt; step(G, dt, G.T, A, Math.exp(-(G.cfg.drag ?? 2) * dt), (G.cfg.wind ?? 0) * dt * (Math.sin(t * 1.3) + .5 * Math.sin(t * 2.9 + 1))); }
        }
        openings(G, f); G.t = now; G.S1.set(G.S); for (const q of A) q.bone1.set(q.bone); G.fresh = true;
      }
    }

    // ---- drawing --------------------------------------------------------------------------------------------------------
    const prog = gl.createProgram();
    for (const [t, src] of [[gl.VERTEX_SHADER, VS], [gl.FRAGMENT_SHADER, FS]]) { const s = gl.createShader(t); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); gl.attachShader(prog, s); }
    gl.linkProgram(prog); if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
    const U = Object.fromEntries(["uView", "uMove", "uAbout", "uTex", "uClip", "uBehindA", "uBehindB", "uOp", "uSize", "uClipMix", "uBehind", "uClipOn", "uAlphaOnly", "uOpenN", "uOpen", "uNodes", "uTurns", "uKey"].map((n) => [n, gl.getUniformLocation(prog, n)]));
    function buffers(G) {
      const still = (at, n, data) => { gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, Float32Array.from(data), gl.STATIC_DRAW); gl.enableVertexAttribArray(at); gl.vertexAttribPointer(at, n, gl.FLOAT, false, 0, 0); };
      const texture = (unit, target, filter) => { const t = gl.createTexture(); gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(target, t); for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(target, k, filter); for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(target, k, gl.CLAMP_TO_EDGE); return t; };
      let size = 0; for (const p of Object.values(G.panels)) { p.slot = size; size += p.size; }
      const rows = Math.ceil(size / 256); G.nodes = new Float32Array(1024 * rows); G.nodeTex = texture(4, gl.TEXTURE_2D, gl.NEAREST); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, 256, rows, 0, gl.RGBA, gl.FLOAT, null);
      for (const q of Object.values(G.layers)) { const p = q.p;
        q.vao = gl.createVertexArray(); gl.bindVertexArray(q.vao); still(0, 4, p.cells.map((x, i) => (i % 4 ? x : x + p.slot))); still(1, 2, q.uv); still(2, 3, p.spots);
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, p.tri, gl.STATIC_DRAW); gl.bindVertexArray(null);
        if (q.off) { const T = new Float32Array(2 * p.W * p.H * SN); q.off.forEach((o, k) => { for (let n = 0; n < p.spot.length; n++) { const a = 2 * (k * p.W * p.H + p.spot[n]); T[a] = o[2 * n]; T[a + 1] = o[2 * n + 1]; } });
          q.turns = texture(5, gl.TEXTURE_2D_ARRAY, gl.LINEAR); gl.texImage3D(gl.TEXTURE_2D_ARRAY, 0, gl.RG16F, p.W, p.H, SN, 0, gl.RG, gl.FLOAT, T); }
      }
    }
    function upload(G) {                                   // the nodes as they are now, and the ghosts past them
      const { nodes: D, X, rc, rs } = G;
      for (const p of Object.values(G.panels)) { const { real, ghosts, of, share, slot, base } = p;
        for (let i = 0; i < real.length; i += 2) { const a = 4 * (slot + real[i]), n = base + real[i + 1]; D[a] = X[2 * n]; D[a + 1] = X[2 * n + 1]; D[a + 2] = rc[n]; D[a + 3] = rs[n]; }
        for (let i = 0, e = 0; i < ghosts.length; i += 2) { let x = 0, y = 0; for (const z = e + ghosts[i + 1]; e < z; e++) { const n = 2 * (base + of[e]); x += share[e] * X[n]; y += share[e] * X[n + 1]; } const a = 4 * (slot + ghosts[i]); D[a] = x; D[a + 1] = y; } }
      gl.activeTexture(gl.TEXTURE4); gl.bindTexture(gl.TEXTURE_2D, G.nodeTex); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 256, D.length / 1024, gl.RGBA, gl.FLOAT, D); G.fresh = false;
    }
    const all = [], of = {};
    for (const [name, cfg] of Object.entries(P.garments || {})) { const G = build(name, cfg); all.push(G); for (const q of Object.values(G.layers)) of[q.id] = [G, q]; }
    // o: { tex, view, op, move, alphaOnly, clip: [tex, mode, mix] | null, behind: [texA, texB, strength] | null }
    function draw(id, o) {
      const [G, q] = of[id]; if (G.fresh) upload(G);
      gl.useProgram(prog); gl.bindVertexArray(q.vao); gl.uniform4f(U.uView, ...o.view); gl.uniform3f(U.uMove, ...(o.move ? [o.move[0], o.move[1], (o.move[2] || 0) * Math.PI / 180] : [0, 0, 0])); gl.uniform2f(U.uAbout, ...key(mid, id).t);
      gl.uniform1f(U.uOp, o.op); gl.uniform1f(U.uSize, q.L.w * q.L.h); gl.uniform1i(U.uAlphaOnly, o.alphaOnly ? 1 : 0); gl.uniform1i(U.uClipOn, o.clip ? o.clip[1] : 0); gl.uniform1f(U.uClipMix, o.clip ? o.clip[2] : 0); gl.uniform1f(U.uBehind, o.behind ? o.behind[2] : 0);
      const hole = q.p.open; gl.uniform1i(U.uOpenN, hole ? hole.at.length / 2 : 0); if (hole) gl.uniform2fv(U.uOpen, hole.at);
      const bind = (unit, u, t) => { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t); gl.uniform1i(u, unit); };
      gl.uniform1i(U.uClip, 2); gl.uniform1i(U.uBehindA, 6); gl.uniform1i(U.uBehindB, 7);
      const [i, u] = G.key; bind(4, U.uNodes, G.nodeTex); gl.uniform1i(U.uTurns, 5); gl.uniform3f(U.uKey, i, Math.min(SN - 1, i + 1), q.turns ? u : -1); if (q.turns) { gl.activeTexture(gl.TEXTURE5); gl.bindTexture(gl.TEXTURE_2D_ARRAY, q.turns); }
      if (o.clip) bind(2, U.uClip, o.clip[0]); if (o.behind) { bind(6, U.uBehindA, o.behind[0]); bind(7, U.uBehindB, o.behind[1]); } bind(0, U.uTex, o.tex);
      gl.drawElements(gl.TRIANGLES, q.p.tri.length, gl.UNSIGNED_SHORT, 0); return true;
    }
    function destroy() {                                   // its pictures, meshes and program given back to the card
      for (const G of all) { gl.deleteTexture(G.nodeTex);
        for (const q of Object.values(G.layers)) { if (q.turns) gl.deleteTexture(q.turns);
          gl.bindVertexArray(q.vao); const own = [0, 1, 2].map((i) => gl.getVertexAttrib(i, gl.VERTEX_ATTRIB_ARRAY_BUFFER_BINDING)); own.push(gl.getParameter(gl.ELEMENT_ARRAY_BUFFER_BINDING));
          gl.bindVertexArray(null); gl.deleteVertexArray(q.vao); for (const b of own) gl.deleteBuffer(b); } }
      for (const s of gl.getAttachedShaders(prog) || []) gl.deleteShader(s); gl.deleteProgram(prog);
    }
    return { has: (id) => id in of, pose, draw, all, reset: () => { for (const G of all) G.live = false; }, destroy };
  }
  // the layers whose pictures create() needs (options.images {id: image})
  function paintIds(P) { return new Set(Object.values(P.garments || {}).flatMap((g) => [...Object.values(g.panels).flatMap((p) => p.layers), ...["R", "L"].flatMap((s) => g.arms?.[s] || [])])); }
  root.Layer2DCloth = { create, paintIds };
})(typeof window !== "undefined" ? window : globalThis);
