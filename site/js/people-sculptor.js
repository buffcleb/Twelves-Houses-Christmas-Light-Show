// People, sculpted as smooth blends of simple solids, then skinned into a mesh
// (naive surface nets). Coats, scarves, hats and mittens are part of the sculpt.
// Runs as a worker: post a CAST index, get the finished figure back.
const linear = (hex) => [16, 8, 0].map((s) => { const c = ((hex >> s) & 255) / 255; return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); });
const len = (a, b, c = 0) => Math.sqrt(a * a + b * b + c * c), sm = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25; };
const capsule = (p, a, b, ra, rb = ra) => {
  const bx = b[0] - a[0], by = b[1] - a[1], bz = b[2] - a[2], px = p[0] - a[0], py = p[1] - a[1], pz = p[2] - a[2];
  const h = Math.max(0, Math.min(1, (px * bx + py * by + pz * bz) / (bx * bx + by * by + bz * bz)));
  return len(px - bx * h, py - by * h, pz - bz * h) - ra - (rb - ra) * h;
};
const egg = (p, c, r) => { const x = (p[0] - c[0]) / r[0], y = (p[1] - c[1]) / r[1], z = (p[2] - c[2]) / r[2], k = len(x, y, z); return (k - 1) * Math.min(r[0], r[1], r[2]) * (k > 1 ? 1 : 1); };

// Children have short lower faces: squash everything under the eyes.
const lower = (y, child) => (child && y < 0.0085 ? 0.0085 + (y - 0.0085) * 1.24 : y);
const cut = (a, b, k) => -sm(-a, b, k);                     // a with b carved out, edges softened

/** A head in head-sized units: x is mirrored, y is 0 between the eyes' height and nose, z points forward. */
function headShape(o, H, hy) {
  const f = { jaw: 1, nose: 1, brow: 1, cheek: 1, lip: 1, age: 0, ...o.face };
  return (p) => {
    const x = Math.abs(p[0]) / H, y = lower((p[1] - hy) / H, o.child), z = p[2] / H, q = [x, y, z], far = len(x, y, z);
    if (far > 0.22) return (far - 0.14) * H;
    let d = egg(q, [0, 0.03, -0.012], [0.075, 0.087, 0.096]);                                           // cranium
    d = sm(d, egg(q, [0, -0.018, 0.026], [0.06, 0.085, 0.057]), 0.03);                                  // face
    d = sm(d, capsule(q, [0.05 * f.jaw, -0.052, 0.0], [0.014, -0.088, 0.056], 0.016, 0.017), 0.03);     // jaw
    d = sm(d, egg(q, [0, -0.094, 0.066], [0.018 * f.jaw, 0.013, 0.015]), 0.016);                        // chin
    d = sm(d, egg(q, [0.042, -0.02, 0.054], [0.021, 0.015, 0.02 * f.cheek]), 0.022);                    // cheekbone
    if (o.child) d = sm(d, egg(q, [0.034, -0.045, 0.054], [0.026, 0.026, 0.022]), 0.02);                  // round cheeks
    d = sm(d, egg(q, [0, -0.056, 0.067], [0.029, 0.023, 0.022]), 0.018);                                // muzzle
    d = sm(d, capsule(q, [0.01, 0.027, 0.0795], [0.046, 0.028, 0.06], 0.0085 * f.brow, 0.007), 0.016);  // brow
    d = cut(d, egg(q, [0.032, 0.0085, 0.089], [0.0185, 0.0115, 0.0135]), 0.013);                        // socket
    const ball = len(x - 0.032, y - 0.0085, z - 0.066);
    const slit = len((x - 0.032) / 0.0142, (y - 0.0085 - (x - 0.032) * 0.08) / (y > 0.0085 ? 0.0056 : 0.0047)) - 1;
    d = sm(d, cut(ball - 0.0146, Math.max(slit * 0.0045, 0.066 - z), 0.0015), 0.005);                   // lids
    d = Math.min(d, ball - 0.0126);                                                                     // eyeball
    d = sm(d, capsule(q, [0, 0.02, 0.08], [0, -0.02, 0.0985 * (0.94 + 0.06 * f.nose)], 0.0062, 0.0078 * f.nose), 0.013);
    d = sm(d, egg(q, [0, -0.0265, 0.0985], [0.0098 * f.nose, 0.0088, 0.0105]), 0.007);                  // nose tip
    d = sm(d, egg(q, [0.0112 * f.nose, -0.0295, 0.0885], [0.0068, 0.0066, 0.0095]), 0.006);             // wing
    d = cut(d, egg(q, [0.006 * f.nose, -0.0365, 0.0945], [0.0034, 0.0032, 0.0052]), 0.003);             // nostril
    d = cut(d, capsule(q, [0.0, -0.041, 0.0965], [0.0, -0.047, 0.0955], 0.0022), 0.005);                // philtrum
    const u = y - 6.5 * x * x;                                                                          // the corners of the mouth lift
    const bow = 0.0016 * Math.exp(-Math.pow((x - 0.006) / 0.005, 2)) - 0.09 * x * x / 0.024;
    d = sm(d, egg([x, u - bow, z + x * x * 22], [0, -0.0535, 0.0868], [0.0235, 0.0046 * f.lip, 0.0062]), 0.004);
    d = sm(d, egg([x, u, z + x * x * 22], [0, -0.0632, 0.0852], [0.0195, 0.0058 * f.lip, 0.0068]), 0.004);
    d = cut(d, capsule([x, u, z + x * x * 22], [0, -0.0583, 0.0945], [0.0235, -0.0588, 0.0935], 0.0013, 0.0009), 0.0025);
    d = cut(d, egg(q, [0, -0.0755, 0.095], [0.016, 0.0045, 0.0075]), 0.01);                             // under the lip
    if (f.age) {
      d += f.age * 0.0016 * Math.exp(-Math.pow((x - 0.02 - (-0.03 - y) * 0.42) / 0.0028, 2)) * (y < -0.026 && y > -0.066 && z > 0.05 ? 1 : 0);
      d += f.age * 0.0008 * Math.exp(-Math.pow(Math.sin((y - 0.04) * 300), 2) * 5) * (y > 0.04 && y < 0.07 && z > 0.03 ? 1 : 0);
    }
    const ear = cut(egg([x - (0.02 - z) * 0.18, y, z], [0.079, -0.004, -0.008], [0.0068, 0.03, 0.0175]), egg(q, [0.089, 0.001, -0.004], [0.0065, 0.017, 0.0095]), 0.005);
    return sm(d, ear, 0.006) * H;
  };
}

/** o: coat, trousers, hat, scarf, skin, hair colours; long, hat style, arm poses, build. */
function figure(o) {
  const S = [], add = (k, blend, f) => S.push([linear(k), blend, f]);
  const st = o.step ?? 0.03, hem = o.long ? 0.42 : 0.74, b = o.build ?? 1;
  for (const s of [-1, 1]) {
    const z = s * st;
    add(o.trousers, 0.03, (p) => sm(capsule(p, [s * 0.085, 0.86, 0], [s * 0.095, 0.48, z + 0.015], 0.082 * b, 0.064), capsule(p, [s * 0.095, 0.48, z + 0.015], [s * 0.1, 0.13, z - 0.01], 0.064, 0.055), 0.04));
    add(0x1c1613, 0.015, (p) => sm(capsule(p, [s * 0.1, 0.27, z - 0.012], [s * 0.1, 0.07, z - 0.015], 0.064, 0.058), capsule(p, [s * 0.1, 0.045, z - 0.03], [s * 0.115, 0.04, z + 0.13], 0.047, 0.042), 0.04));
  }
  // coat: flares to the hem, gathers at the waist, folds where cloth hangs
  add(o.coat, 0.05, (p) => {
    const t = Math.max(0, Math.min(1, (p[1] - hem) / (1.36 - hem))), a = Math.atan2(p[0], p[2]);
    const waist = 0.022 * Math.exp(-Math.pow((p[1] - 1.02) / 0.13, 2));
    const fold = Math.sin(a * 7 + p[1] * 3 + (o.seed ?? 0)) * 0.0085 * (1 - t) + Math.sin(p[1] * 31 + a * 3) * 0.0015;
    const rx = (0.2 + (1 - t) * (o.long ? 0.055 : 0.02) - waist) * b + fold, rz = rx * 0.72;
    const k = len(p[0] / rx, p[2] / rz), side = (k - 1) * rz;
    return Math.max(side, hem - p[1], p[1] - 1.37 + (p[0] * p[0]) * 1.6) * 0.8;
  });
  add(o.coat, 0.09, (p) => capsule(p, [-0.15 * b, 1.36, -0.01], [0.15 * b, 1.36, -0.01], 0.075));
  add(o.coat, 0.03, (p) => egg(p, [0, 1.425, -0.015], [0.105, 0.075, 0.095]));
  const arms = o.arms ?? [[[0.27, 1.12, -0.02], [0.27, 0.87, 0.06]], [[-0.27, 1.12, -0.02], [-0.27, 0.87, 0.06]]];
  for (const [elbow, hand] of arms) {
    const sh = [Math.sign(elbow[0]) * 0.19 * b, 1.35, -0.01], e = [elbow[0] * b, elbow[1], elbow[2]];
    add(o.coat, 0.05, (p) => sm(capsule(p, sh, e, 0.07, 0.06), capsule(p, e, hand, 0.06, 0.05), 0.03) + Math.sin(p[1] * 41 + p[0] * 20) * 0.0016);
    const d = [hand[0] - e[0], hand[1] - e[1], hand[2] - e[2]], l = len(...d), f = (k) => hand.map((v, i) => v + d[i] / l * k);
    add(o.scarf, 0.012, (p) => sm(capsule(p, f(0.005), f(0.075), 0.041, 0.037), capsule(p, f(0.02), [f(0.06)[0] - Math.sign(e[0]) * 0.035, f(0.06)[1], f(0.06)[2] + 0.02], 0.017), 0.02));
  }
  if (o.cup) add(0xe6ddcc, 0.004, (p) => Math.max(len(p[0], p[2] - 0.27) - 0.036, Math.abs(p[1] - 1.17) - 0.055));
  // head
  const H = o.head ?? 1, hy = 1.6;
  add(o.skin, 0.02, (p) => capsule(p, [0, 1.42, -0.015], [0, 1.53, -0.008], 0.052));
  add(o.skin, 0.012, headShape(o, H, hy));
  if (o.beard) add(o.hair, 0.008, (p) => {
    const x = Math.abs(p[0]) / H, y = (p[1] - hy) / H, z = p[2] / H, q = [x, y, z], strand = Math.sin(x * 420 + y * 60) * 0.0009;
    const full = cut(egg(q, [0, -0.072, 0.026], [0.063, 0.062, 0.069]), egg(q, [0, -0.0575, 0.1], [0.024, 0.0095, 0.045]), 0.006);
    return Math.min(Math.max(full, y + 0.03 - x * 0.55), capsule(q, [0.003, -0.043, 0.0935], [0.027, -0.058, 0.081], 0.0062, 0.004)) * H + strand;
  });
  add(o.hair, 0.015, (p) => Math.max(egg(p, [0, hy + 0.018, -0.014], [0.09 * H, 0.112 * H, 0.106 * H]), p[2] * 0.75 - 0.035 - (p[1] - hy) * 0.45, o.cap ? p[1] - hy - (o.cap === 'hood' ? -0.05 : o.cap === 'flat' ? 0.07 : 0.035) : -9) + Math.sin(p[0] * 190) * 0.0012);
  if (o.locks) add(o.hair, 0.03, (p) => egg(p, [0, hy - 0.11, -0.065], [0.088, 0.15, 0.048]) + Math.sin(p[0] * 120) * 0.0025);
  if (o.cap === 'beanie') {
    const rib = (p) => Math.sin(Math.atan2(p[0], p[2]) * 26) * 0.0022;
    add(o.hat, 0.006, (p) => Math.max(egg(p, [0, hy + 0.045, -0.01], [0.097 * H, 0.105 * H, 0.108 * H]), hy + 0.045 - p[1]) + rib(p));
    add(o.hat, 0.006, (p) => len(len(p[0] / 0.92, p[2] + 0.01) - 0.1 * H, (p[1] - hy - 0.056) * 0.6) - 0.0145 + rib(p));
    if (o.pom) add(o.scarf, 0.004, (p) => egg(p, [0, hy + 0.17, -0.01], [0.04, 0.04, 0.04]) + Math.sin(p[0] * 160) * Math.sin(p[1] * 170) * Math.sin(p[2] * 150) * 0.005);
  } else if (o.cap === 'hood') {
    add(o.coat, 0.03, (p) => Math.max(egg(p, [0, hy + 0.01, -0.025], [0.118, 0.142, 0.13]), -egg(p, [0, hy - 0.005, 0.085], [0.078, 0.112, 0.12])));
    add(0xa08b70, 0.01, (p) => len(len(p[0] / 0.078, (p[1] - hy + 0.003) / 0.115) * 0.09 - 0.09, p[2] - 0.05) - 0.021 + Math.sin(p[0] * 150 + p[1] * 130) * 0.004);
  } else if (o.cap === 'flat') {
    add(o.hat, 0.012, (p) => egg(p, [0, hy + 0.083, 0.002], [0.105, 0.042, 0.122]));
    add(o.hat, 0.012, (p) => egg(p, [0, hy + 0.062, 0.09], [0.07, 0.011, 0.055]));
  }
  if (o.cap !== 'hood') {
    add(o.scarf, 0.012, (p) => len(len(p[0], (p[2] - 0.004) * 1.08) - 0.079, (p[1] - 1.452 - p[2] * 0.12) * 0.72) - 0.036 + Math.sin(Math.atan2(p[0], p[2]) * 9 + p[1] * 70) * 0.004);
    const back = o.tail === 'back' ? -1 : 1;
    add(o.scarf, 0.02, (p) => Math.max(capsule([p[0], p[1], p[2]], [0.05, 1.45, back * 0.1], [0.075, 1.13, back * 0.172], 0.045, 0.05), Math.abs(p[2] - back * (0.1 + (1.45 - p[1]) * 0.225)) - 0.016));
  }
  if (o.pack) add(o.pack, 0.02, (p) => { const box = (w, h, d, y, z, r) => { const q = [Math.abs(p[0]) - w, Math.abs(p[1] - y) - h, Math.abs(p[2] - z) - d]; return len(...q.map((v) => Math.max(v, 0))) + Math.min(Math.max(...q), 0) - r; }; return Math.min(sm(box(0.075, 0.12, 0.02, 1.17, -0.19, 0.075), box(0.065, 0.045, 0.01, 1.09, -0.27, 0.035), 0.02), ...[-1, 1].map((s) => len(p[0] - s * 0.115, len(p[1] - 1.24, p[2] + 0.02) - 0.165) - 0.02)); });
  const dist = (p) => { let d = 9; for (const s of S) d = sm(d, s[2](p), s[1]); return d; };
  const color = (p) => { let d = 9, c = S[0][0]; for (const s of S) { const e = s[2](p); if (e < d) { d = e; c = s[0]; } } return c; };
  return { dist, color, skin: linear(o.skin), hair: linear(o.hair), eyes: o.eyes ?? 0, stubble: o.stubble ?? 0, child: o.child, H, hy };
}

// Coarse body, finer head, and a very fine patch for the face, which replaces the head beneath it.
const skin = (f) => {
  const { H, hy } = f, lo = [-0.0862 * H, hy - 0.122 * H, 0.012 * H], size = [0.1724 * H, 0.182 * H, 0.108 * H];
  const head = [[-0.17, 1.44, -0.2], [0.34, 0.4, 0.4]];
  return [surfaceNet(f, 0.023, [-0.62, -0.03, -0.4], [1.24, 1.98, 0.92], head), surfaceNet(f, 0.0105, ...head, [lo, size]), surfaceNet(f, 0.0031 * H, lo, size)];
};
function surfaceNet({ dist, color, skin: flesh, H, hy, hair, eyes, stubble, child }, cell, lo, size, hole) {
  const covered = (v) => hole && [0, 1, 2].every((k) => pos[v * 3 + k] > hole[0][k] + 0.007 && pos[v * 3 + k] < hole[0][k] + hole[1][k] - 0.007);
  const [nx, ny, nz] = size.map((v) => Math.ceil(v / cell)), face = [];
  const D = new Float32Array(nx * ny * nz), id = (x, y, z) => x + nx * (y + ny * z), at = (x, y, z) => [lo[0] + x * cell, lo[1] + y * cell, lo[2] + z * cell], B = 5;
  for (let z = 0; z < nz; z += B) for (let y = 0; y < ny; y += B) for (let x = 0; x < nx; x += B) {       // skip empty blocks
    const m = dist(at(x + B / 2, y + B / 2, z + B / 2)), far = Math.abs(m) > cell * B * 1.35;
    for (let c = z; c < Math.min(nz, z + B); c++) for (let b = y; b < Math.min(ny, y + B); b++) for (let a = x; a < Math.min(nx, x + B); a++) D[id(a, b, c)] = far ? m : dist(at(a, b, c));
  }
  const V = new Int32Array(nx * ny * nz).fill(-1), pos = [], nor = [], col = [], idx = [], c = [0, 1, nx, nx + 1, nx * ny, nx * ny + 1, nx * ny + nx, nx * ny + nx + 1];
  const edges = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];
  for (let z = 0; z < nz - 1; z++) for (let y = 0; y < ny - 1; y++) for (let x = 0; x < nx - 1; x++) {
    const i = id(x, y, z); let mask = 0;
    for (let k = 0; k < 8; k++) if (D[i + c[k]] < 0) mask |= 1 << k;
    if (!mask || mask === 255) continue;
    const s = [0, 0, 0]; let n = 0;
    for (const [a, b] of edges) {
      const da = D[i + c[a]], db = D[i + c[b]]; if ((da < 0) === (db < 0)) continue;
      const t = da / (da - db); for (let q = 0; q < 3; q++) s[q] += ((a >> q) & 1) * (1 - t) + ((b >> q) & 1) * t; n++;
    }
    const p = at(x + s[0] / n, y + s[1] / n, z + s[2] / n), e = 0.005;
    const g = [dist([p[0] + e, p[1], p[2]]) - dist([p[0] - e, p[1], p[2]]), dist([p[0], p[1] + e, p[2]]) - dist([p[0], p[1] - e, p[2]]), dist([p[0], p[1], p[2] + e]) - dist([p[0], p[1], p[2] - e])], l = len(...g) || 1;
    V[i] = pos.length / 3; pos.push(...p); nor.push(g[0] / l, g[1] / l, g[2] / l); const k = color(p); col.push(...k); face.push(...(k.every((c, i) => c === flesh[i]) && p[1] > hy - 0.12 ? [p[0] / H, lower((p[1] - hy) / H, child)] : k === hair || k.every((c, i) => c === hair[i]) ? [5, 0] : [9, 9]), eyes, stubble);
  }
  for (let z = 1; z < nz - 1; z++) for (let y = 1; y < ny - 1; y++) for (let x = 1; x < nx - 1; x++) {
    const i = id(x, y, z), inside = D[i] < 0;
    for (const [d, u, v] of [[1, nx, nx * ny], [nx, nx * ny, 1], [nx * ny, 1, nx]]) {
      if (inside === D[i + d] < 0) continue;
      const q = [V[i], V[i - u], V[i - u - v], V[i - v]]; if (q.includes(-1) || q.every(covered)) continue;
      inside ? idx.push(q[0], q[1], q[2], q[0], q[2], q[3]) : idx.push(q[0], q[2], q[1], q[0], q[3], q[2]);
    }
  }
  return { pos, nor, col, face, idx };
}

const L = (x, y, z) => [[0.25, 1.1, -0.03], [x, y, z]], R = (x, y, z) => [[-0.25, 1.1, -0.03], [x, y, z]];
const low = [[0.265, 1.12, -0.03], [0.255, 0.87, 0.05]], lowR = [[-0.265, 1.12, -0.03], [-0.255, 0.87, 0.05]];
const pocket = [[0.29, 1.12, -0.07], [0.19, 0.95, 0.09]], pocketR = [[-0.29, 1.12, -0.07], [-0.19, 0.95, 0.09]];
const PALE = 0xc68f74, TAN = 0x9a6245, DEEP = 0x5a3424;
export const CAST = [
  { coat: 0x1d2836, trousers: 0x14171c, hat: 0x6a1f1f, scarf: 0x7d2a24, skin: PALE, hair: 0x2c1c12, cap: 'beanie', arms: [pocket, pocketR], stubble: 0.8, eyes: 0.6, face: { jaw: 1.08, brow: 1.15 } },
  { coat: 0x7a5a38, trousers: 0x1b1d24, hat: 0xb9ab93, scarf: 0xb9ab93, skin: PALE, hair: 0x7a4b24, cap: 'beanie', pom: true, long: true, locks: true, arms: [low, R(-0.04, 1.14, 0.24)], cup: true, build: 0.92, eyes: 0.9, face: { jaw: 0.86, brow: 0.7, nose: 0.88, lip: 1.2 } },
  { coat: 0x2b3128, trousers: 0x23262b, hat: 0x33312e, scarf: 0x56604f, skin: TAN, hair: 0x17110d, cap: 'flat', long: true, beard: true, arms: [low, pocketR], build: 1.08, face: { jaw: 1.1, brow: 1.2, nose: 1.12 } },
  { coat: 0x5d1c20, trousers: 0x15161b, hat: 0x222630, scarf: 0x2a3140, skin: DEEP, hair: 0x120c0a, locks: true, long: true, arms: [low, lowR], build: 0.92, tail: 'back', face: { jaw: 0.9, brow: 0.7, nose: 1.05, lip: 1.4 } },
  { coat: 0x23292e, trousers: 0x272c38, hat: 0x111111, scarf: 0x161a1e, skin: PALE, hair: 0x4a3522, cap: 'hood', arms: [[[0.24, 1.2, 0.08], [0.07, 1.42, 0.27]], [[-0.24, 1.2, 0.08], [-0.05, 1.41, 0.28]]], eyes: 0.6, face: { jaw: 0.88, brow: 0.75, nose: 0.9, lip: 1.15 } },
  { coat: 0x35463f, trousers: 0x1a1c22, hat: 0xa7762f, scarf: 0xa7762f, skin: TAN, hair: 0x20140e, cap: 'beanie', arms: [[[0.33, 1.33, 0.12], [0.36, 1.52, 0.35]], pocketR], pack: 0x3b2f2a, stubble: 0.5, eyes: 0.3, face: { jaw: 1.02, nose: 1.08 } },
  { coat: 0x5b6066, trousers: 0x202632, hat: 0x3a4450, scarf: 0x8a8f92, skin: PALE, hair: 0x9a9a98, long: true, arms: [pocket, low.map(([x, y, z]) => [-x, y, z])], beard: true, build: 1.05, eyes: 1, face: { jaw: 1.05, brow: 1.15, nose: 1.15, lip: 0.85, age: 1 } },
  { coat: 0x9a2d22, trousers: 0x1c2433, hat: 0xd6cfc0, scarf: 0xd6cfc0, skin: PALE, hair: 0xb08142, cap: 'beanie', pom: true, head: 1.2, step: 0.05, arms: [[[0.29, 1.3, 0.1], [0.27, 1.55, 0.25]], [[-0.29, 1.3, 0.1], [-0.27, 1.55, 0.25]]], build: 1.02, child: true, eyes: 0.9, face: { jaw: 0.84, brow: 0.45, nose: 0.72, cheek: 1.1, lip: 1.1 } },
  { coat: 0x2f5470, trousers: 0x20242c, hat: 0x2f5470, scarf: 0xb8892f, skin: TAN, hair: 0x1b120d, cap: 'hood', head: 1.12, arms: [low, lowR], build: 1.02, child: true, face: { jaw: 0.86, brow: 0.45, nose: 0.74, cheek: 1.1, lip: 1.1 } },
];

if (typeof WorkerGlobalScope !== 'undefined') self.onmessage = ({ data: i }) => {
  const out = { pos: [], nor: [], col: [], face: [], idx: [] }; let base = 0;
  for (const p of skin(figure({ ...CAST[i], seed: i }))) {
    for (const k of ['pos', 'nor', 'col', 'face']) for (const v of p[k]) out[k].push(v);
    for (const v of p.idx) out.idx.push(v + base); base += p.pos.length / 3;
  }
  const done = { i }; for (const k of ['pos', 'nor', 'col', 'face']) done[k] = new Float32Array(out[k]); done.idx = new Uint32Array(out.idx);
  self.postMessage(done, ['pos', 'nor', 'col', 'face', 'idx'].map((k) => done[k].buffer));
};
