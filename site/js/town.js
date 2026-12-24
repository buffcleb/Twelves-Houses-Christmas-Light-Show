// The harbour, built like the real thing: timber fronts on stone footings, deep
// window reveals, drifted snow, a granite quay, firs made of needles.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { makeBulbs } from './bulbs.js';
import { makeMaterials, windowMaterial, LAMPS } from './materials.js';
import { noise, smooth as step } from './textures.js';
import { buildPeople } from './people.js';

export const NOTE_NAMES = ['C', 'C♯', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B'];
const SHARP = [0, 1, 0, 1, 0, 0, 1, 0, 1, 0, 1, 0];
const PAINT = [0x7c2a22, 0x4d5c61, 0xb58a45, 0x54302a, 0xc9c3b4, 0x4b6350, 0x39495a, 0x8d3527, 0x7a6244, 0xbd9a58, 0x5b4a47, 0x8a9a9b];
const TALL = [7.6, 8.8, 8.0, 9.2, 7.4, 8.3, 9.4, 7.9, 8.9, 7.5, 9.1, 8.1];
export const WATER = -1.3;
export const TREE = { x: 0, z: 1.2, height: 12.6, radius: 3.7 };

let seed = 7;
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647, between = (a, b) => a + (b - a) * rnd();
const curveZ = (x) => 0.0065 * x * x;
const v = (x, y, z) => new THREE.Vector3(x, y, z), M = () => new THREE.Matrix4(), at = (x, y, z) => M().makeTranslation(x, y, z);
const N = (x, y, s = 0) => noise(x, y, 4096, 4096, s);
const WHITE = new THREE.Color(1, 1, 1);

// Collects parts per material, then bakes one mesh for each.
class Yard {
  constructor(mats) { this.mats = mats; this.sets = {}; this.base = M(); this.house = null; }
  add(key, geo, color = WHITE, m = null, tile = 1.6, keepUv = false) {
    const g = geo.index ? geo.toNonIndexed() : geo.clone();
    if (m) g.applyMatrix4(m);
    const p = g.attributes.position, nr = g.attributes.normal, n = p.count, c = new THREE.Color(color), col = new Float32Array(n * 3), uv = new Float32Array(n * 2);
    for (let i = 0; i < n; i++) {
      col.set([c.r, c.g, c.b], i * 3);
      const ax = Math.abs(nr.getX(i)), ay = Math.abs(nr.getY(i)), az = Math.abs(nr.getZ(i));
      uv.set((az >= ax && az >= ay ? [p.getX(i), p.getY(i)] : ax >= ay ? [p.getZ(i), p.getY(i)] : [p.getX(i), p.getZ(i)]).map((q) => q / tile), i * 2);
    }
    const old = keepUv ? g.attributes.uv : null;
    for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k);
    g.setAttribute('uv', old ?? new THREE.BufferAttribute(uv, 2)); g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    if (key === 'board' || key === 'clap') {
      g.setAttribute('lp', new THREE.BufferAttribute(new Float32Array(p.array), 3));
      const hp = new Float32Array(n * 3); for (let i = 0; i < n; i++) hp.set(this.house, i * 3); g.setAttribute('hp', new THREE.BufferAttribute(hp, 3));
    }
    g.applyMatrix4(this.base); (this.sets[key] ??= []).push(g);
  }
  box(key, w, h, d, x, y, z, color, rz = 0, tile) { this.add(key, new THREE.BoxGeometry(w, h, d), color, M().makeRotationZ(rz).setPosition(x, y, z), tile); }
  tube(key, pts, r, color, sides = 6, seg = 12) { this.add(key, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), seg, r, sides), color, null, 0.8); }
  build(scene) {
    for (const [k, list] of Object.entries(this.sets)) {
      const mesh = new THREE.Mesh(mergeGeometries(list), this.mats[k]);
      mesh.castShadow = !['ice', 'glow', 'ground'].includes(k); mesh.receiveShadow = k !== 'glow'; scene.add(mesh);
    }
  }
}

/** Settled snow: a soft-edged, lumpy slab, w × d, up to t thick, lying on y = 0. */
function drift(w, d, t, nx = 14, nz = 8, s = rnd() * 99, rough = 1) {
  const pos = [], idx = [], ring = 0.42 * t;
  for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) {
    const a = i / nx * 2 - 1, b = j / nz * 2 - 1, u = Math.sign(a) * (1 - Math.pow(1 - Math.abs(a), 1.7)), k = Math.sign(b) * (1 - Math.pow(1 - Math.abs(b), 1.7));
    const e = Math.min((1 - Math.abs(u)) * w / 2, (1 - Math.abs(k)) * d / 2), f = Math.sqrt(Math.max(0, 1 - Math.pow(1 - Math.min(1, e / (t * 0.9)), 2)));
    const x = u * w / 2, z = k * d / 2, lump = (N(x * 1.6 + s, z * 1.6 + 50) - 0.5) * 0.5 + (N(x * 5 + s, z * 5) - 0.5) * 0.18;
    const wob = e < 0.001 ? (N(x * 3 + s, z * 3 + 9) - 0.5) * ring * 1.6 * rough : 0;
    pos.push(x + (Math.abs(a) === 1 ? Math.sign(a) * wob : 0), t * f * (1 + lump * rough) - (e < 0.001 ? 0.03 : 0), z + (Math.abs(b) === 1 ? Math.sign(b) * wob : 0));
  }
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { const a = j * (nx + 1) + i, b = a + nx + 1; idx.push(a, b, a + 1, b, b + 1, a + 1); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); return g;
}

/** A low, wind-smoothed heap. */
function mound(w, d, t, s = rnd() * 99) {
  const pos = [], idx = [], R = 9, A = 36;
  for (let j = 0; j <= R; j++) for (let i = 0; i <= A; i++) { const r = j / R, a = i / A * Math.PI * 2, x = Math.cos(a) * r * w / 2, z = Math.sin(a) * r * d / 2, k = 1 + (N(Math.cos(a) * 1.5 + s, Math.sin(a) * 1.5 + s) - 0.5) * 0.35; pos.push(x * k, t * Math.pow(Math.cos(r * Math.PI / 2), 1.6) * (0.8 + 0.4 * N(x * 1.3 + s, z * 1.3 + 40)) - 0.02 * r, z * k); }
  for (let j = 0; j < R; j++) for (let i = 0; i < A; i++) { const a = j * (A + 1) + i, b = a + A + 1; idx.push(a, a + 1, b, b, a + 1, b + 1); }
  const m = new THREE.BufferGeometry(); m.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); m.setIndex(idx); m.computeVertexNormals(); return m;
}

/** One drooping bough: needles both sides of a spine, folded like a tent. Root at 0, pointing +z. */
function bough(seg = 4, droop = 0.34, fold = 0.2) {
  const pos = [], nor = [], uv = [], idx = [];
  for (let j = 0; j <= seg; j++) for (let i = 0; i < 3; i++) {
    const t = j / seg, a = i - 1;
    pos.push(a * 0.42, -droop * t * t + 0.1 * t - Math.abs(a) * fold * (0.4 + 0.6 * Math.sin(t * 3)), t * 1.0);
    const n = v(a * 0.45, 0.8, 0.5).normalize(); nor.push(n.x, n.y, n.z); uv.push(i / 2 * 0.86 + 0.07, 0.01 + t * 0.98);
  }
  for (let j = 0; j < seg; j++) for (let i = 0; i < 2; i++) { const a = j * 3 + i, b = a + 3; idx.push(a, b, a + 1, b, b + 1, a + 1); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); return g;
}
/** Bough placements for a fir of height 1; calls put(y, angle, length, pitch). */
function firPlan(whorls, first, put) {
  for (let w = 0; w < whorls; w++) {
    const y = 0.07 + 0.91 * Math.pow(w / whorls, 0.92), n = Math.max(4, Math.round(first * (1 - y * 0.72))), off = w * 2.4;
    for (let i = 0; i < n; i++) put(y + (rnd() - 0.5) * 0.02, off + i / n * Math.PI * 2 + (rnd() - 0.5) * 0.4, (Math.pow(1 - y, 0.88) * 0.93 + 0.05) * between(0.82, 1.1), -0.12 + y * 0.75 + (rnd() - 0.5) * 0.16);
  }
}

// ---- land ----
export function landHeight(x, z) {
  const back = -z - 13; if (back < 0) return -0.4;
  const valley = 0.26 + 0.74 * Math.max(step(-8, 44, x), step(-36, -92, x));
  let r = 0, a = 1, fx = x * 0.024 + 9, fz = z * 0.024 + 40, w = 1;                      // ridged fractal: sharp crests, smooth bowls
  for (let i = 0; i < 6; i++) { const n = 1 - Math.abs(N(fx, fz, 60 + i) * 2 - 1), q = n * n * w; r += q * a; w = Math.min(1, q * 1.7); a *= 0.5; [fx, fz] = [fx * 1.7 - fz * 1.1 + 7, fx * 1.1 + fz * 1.7 + 3]; }
  return step(0, 95, back) * valley * (9 + r * 41) + step(2, 30, back) * (N(x * 0.13, z * 0.13, 3) * 4 + N(x * 0.45, z * 0.45, 4) * 1.1);
}

export function buildTown(scene) {
  const mats = makeMaterials(), yard = new Yard(mats);
  const houses = [], windows = [], gableBulbs = [], hitboxes = [], chimneys = [];
  const widths = SHARP.map((s) => (s ? 2.75 : 3.55)), placed = [];
  let x = -4.7; for (let i = 5; i >= 0; i--) { placed[i] = x - widths[i] / 2; x -= widths[i] + 0.16; }
  x = 4.7; for (let i = 6; i < 12; i++) { placed[i] = x + widths[i] / 2; x += widths[i] + 0.16; }

  for (let i = 0; i < 12; i++) {
    const w = widths[i], h = TALL[i], rise = w * (0.62 + (i * 5 % 7) * 0.035), depth = 7.5, cx = placed[i], hw = w / 2;
    const m = M().makeRotationY(-Math.atan(0.013 * cx)); m.setPosition(cx, 0, curveZ(cx) - 2.6 - (SHARP[i] ? 0.35 : 0));
    yard.base = m; yard.house = [hw, h, rise];
    const skin = [1, 3, 4, 7, 10].includes(i) ? 'clap' : 'board', paint = new THREE.Color(PAINT[i]);
    const trim = i === 4 ? 0x59676a : i % 5 === 1 ? 0xbdb6a4 : 0xd8d2c3, dark = paint.clone().multiplyScalar(0.55);

    // openings first, so the wall can be cut for them
    const cols = SHARP[i] ? 2 : 3, gap = (w - 0.5) / cols, holes = [], P2 = (a, b) => new THREE.Vector2(a, b);
    const attic = { x: 0, y: h + rise * 0.3, w: 0.46, h: 0.66, floor: -1 }; holes.push(attic);
    let door = 0;
    for (let f = 0; f < 3; f++) for (let c = 0; c < cols; c++) {
      const wx = (c - (cols - 1) / 2) * gap, y = 1.8 + f * (h - 2.9) / 2;
      if (f === 0 && c === (SHARP[i] ? i % 2 : 1)) { door = wx; holes.push({ x: wx, y: 1.32, w: 0.92, h: 2.24, door: true }); } else holes.push({ x: wx, y, w: 0.72, h: 1.34, floor: f });
    }
    const outline = new THREE.Shape([P2(-hw, 0.1), P2(hw, 0.1), P2(hw, h), P2(0, h + rise), P2(-hw, h)]);
    for (const o of holes) outline.holes.push(new THREE.Path([P2(o.x - o.w / 2, o.y - o.h / 2), P2(o.x - o.w / 2, o.y + o.h / 2), P2(o.x + o.w / 2, o.y + o.h / 2), P2(o.x + o.w / 2, o.y - o.h / 2)]));
    yard.add(skin, new THREE.ExtrudeGeometry(outline, { depth: 0.26, bevelEnabled: false }), paint, at(0, 0, -0.26), 1.9);
    const solid = new THREE.Shape([P2(-hw, 0.1), P2(hw, 0.1), P2(hw, h), P2(0, h + rise), P2(-hw, h)]);
    yard.add(skin, new THREE.ExtrudeGeometry(solid, { depth: depth - 0.4, bevelEnabled: false }), paint, at(0, 0, -depth), 1.9);
    yard.box('stone', w + 0.08, 0.5, depth, 0, 0.12, -depth / 2 + 0.05, 0xb4b0aa);

    for (const o of holes) {
      const F = 0.075, L = o.x - o.w / 2, R = o.x + o.w / 2, B = o.y - o.h / 2, T = o.y + o.h / 2;
      // casing on the wall face, with a projecting head and sill
      for (const s of [-1, 1]) yard.box('trim', 0.11, o.h + 0.08, 0.06, o.x + s * (o.w / 2 + 0.05), o.y, 0.03, trim);
      yard.box('trim', o.w + 0.34, 0.13, 0.09, o.x, T + 0.075, 0.045, trim); yard.box('trim', o.w + 0.42, 0.045, 0.17, o.x, T + 0.16, 0.08, trim);
      if (rnd() > 0.25) yard.add('snow', drift(o.w + 0.42, 0.18, 0.07, 10, 4), WHITE, at(o.x, T + 0.18, 0.08));
      if (o.door) {
        yard.box('wood', 0.8, 1.72, 0.07, o.x, B + 0.86, -0.17, [0x5a7a68, 0xa04438, 0x5c7286, 0x8a6a44][i % 4], 0, 1.1);
        for (const [px, py, pw, ph] of [[-0.19, 0.42, 0.27, 0.5], [0.19, 0.42, 0.27, 0.5], [-0.19, 1.2, 0.27, 0.78], [0.19, 1.2, 0.27, 0.78]]) yard.box('wood', pw, ph, 0.025, o.x + px, B + py, -0.125, [0x4a6858, 0x8a382e, 0x4c6074, 0x765a38][i % 4], 0, 1.1);
        yard.box('trim', o.w, 0.08, 0.12, o.x, B + 1.77, -0.15, trim);
        windows.push({ house: i, floor: 0, dims: [o.w - 0.06, 0.4], m: m.clone().multiply(M().makeScale(o.w - 0.06, 0.4, 1).setPosition(o.x, B + 2.0, -0.17)) });
        yard.add('iron', new THREE.SphereGeometry(0.03, 8, 6), 0xb08a4a, at(o.x + 0.31, B + 0.86, -0.1));
        // wreath of real sprays
        const wy = B + 1.3;
        for (let k = 0; k < 26; k++) { const a = k / 26 * Math.PI * 2; yard.add('fir', bough(1, 0.1, 0.1), WHITE, M().makeRotationZ(a + 1.0 + rnd() * 0.5).multiply(M().makeRotationX(-Math.PI / 2 + 0.35)).scale(v(0.26, 0.26, 0.26)).setPosition(o.x + Math.cos(a) * 0.17, wy + Math.sin(a) * 0.17, -0.085), 1, true); }
        for (let k = 0; k < 9; k++) { const a = k * 2.4; yard.add('iron', new THREE.SphereGeometry(0.021, 7, 5), 0xb01c14, at(o.x + Math.cos(a) * 0.18, wy + Math.sin(a) * 0.18, -0.02)); }
        for (const s of [-1, 1]) { yard.add('trim', new THREE.SphereGeometry(0.06, 8, 6), 0x9a1a14, M().makeScale(1.2, 0.7, 0.5).setPosition(o.x + s * 0.06, wy - 0.18, -0.02)); yard.box('trim', 0.035, 0.18, 0.012, o.x + s * 0.035, wy - 0.28, -0.025, 0x9a1a14, s * 0.2); }
        // steps, lantern
        yard.box('stone', 1.5, 0.2, 0.9, o.x, 0.12, 0.4, 0xb9b5ae); yard.box('stone', 1.9, 0.12, 1.35, o.x, 0.02, 0.6, 0xaaa69f);
        yard.add('snow', drift(0.42, 0.75, 0.13), WHITE, at(o.x - 0.55, 0.2, 0.42)); yard.add('snow', drift(0.36, 0.7, 0.1), WHITE, at(o.x + 0.58, 0.2, 0.42));
        const lx = o.x + 0.66, ly = B + 1.72;
        yard.tube('iron', [v(lx, ly - 0.05, 0), v(lx, ly + 0.13, 0.1), v(lx, ly + 0.12, 0.2)], 0.012, 0x16181a);
        yard.add('glow', new THREE.CylinderGeometry(0.045, 0.035, 0.12, 6), WHITE, at(lx, ly - 0.02, 0.2)); yard.add('iron', new THREE.ConeGeometry(0.085, 0.07, 6), 0x16181a, at(lx, ly + 0.08, 0.2));
        for (let k = 0; k < 6; k++) { const a = k * Math.PI / 3; yard.box('iron', 0.008, 0.15, 0.008, lx + Math.cos(a) * 0.055, ly - 0.02, 0.2 + Math.sin(a) * 0.055, 0x16181a); }
        continue;
      }
      // sash frame and glazing bars, set back in the reveal
      for (const s of [-1, 1]) { yard.box('trim', F, o.h, 0.08, o.x + s * (o.w - F) / 2, o.y, -0.13, trim); yard.box('trim', o.w, F, 0.08, o.x, o.y + s * (o.h - F) / 2, -0.13, trim); }
      yard.box('trim', 0.036, o.h, 0.05, o.x, o.y, -0.135, trim);
      for (const b of o.floor < 0 ? [0] : [0.22, -0.2]) yard.box('trim', o.w, 0.03, 0.05, o.x, o.y + b * o.h, -0.135, trim);
      yard.box('trim', o.w + 0.36, 0.07, 0.24, o.x, B - 0.035, 0.05, trim);
      yard.add('snow', drift(o.w + 0.34, 0.25, between(0.07, 0.15), 12, 5), WHITE, at(o.x, B, 0.035));
      for (let k = 0; k < 7; k++) if (rnd() > 0.45) { const l = between(0.05, 0.24); yard.add('ice', new THREE.ConeGeometry(0.013, l, 5), WHITE, M().makeRotationX(Math.PI).setPosition(L - 0.1 + rnd() * (o.w + 0.2), B - 0.07 - l / 2, 0.16)); }
      windows.push({ house: i, floor: o.floor, dims: [o.w, o.h], m: m.clone().multiply(M().makeScale(o.w, o.h, 1).setPosition(o.x, o.y, -0.165)) });
    }
    // corner boards, floor bands, downpipe
    for (const s of [-1, 1]) yard.box('trim', 0.15, h - 0.35, 0.05, s * (hw - 0.075), h / 2 + 0.17, 0.025, trim);
    if (i % 3 !== 1) yard.box('trim', w, 0.15, 0.06, 0, (1.8 + (h - 2.9) / 2) - 1.13, 0.03, trim);
    yard.box('trim', w, 0.13, 0.06, 0, h - 0.25, 0.03, trim);
    const px = (i % 2 ? -1 : 1) * (hw - 0.02); yard.tube('iron', [v(px, h - 0.1, 0.1), v(px, h - 0.5, 0.09), v(px, 0.7, 0.09), v(px, 0.4, 0.2)], 0.04, 0x4b5052, 8, 20);

    // roof: slate, bargeboards, a thick quilt of snow sagging over the edges
    const slope = Math.atan2(rise, hw), run = Math.hypot(rise, hw) + 0.34;
    for (const s of [-1, 1]) {
      const R = M().makeRotationZ(-s * slope), mid = v(s * (hw / 2 + 0.11), h + rise / 2 - 0.13, 0), up = v(s * Math.sin(slope), Math.cos(slope), 0);
      const lay = (off, z) => R.clone().setPosition(mid.clone().addScaledVector(up, off).setZ(z));
      yard.add('stone', new THREE.BoxGeometry(run, 0.1, depth + 0.42), 0x3b3f45, lay(0.09, -depth / 2 + 0.16));
      yard.add('trim', new THREE.BoxGeometry(run, 0.24, 0.05), dark, lay(-0.03, 0.4)); yard.add('trim', new THREE.BoxGeometry(run, 0.06, 0.1), trim, lay(0.1, 0.42));
      yard.add('snow', drift(run + 0.12, depth + 0.6, 0.34, 18, 26), WHITE, lay(0.12, -depth / 2 + 0.17), 2.4);
      for (let k = 0; k < 11; k++) if (rnd() > 0.35) { const t = rnd() - 0.5, l = between(0.06, 0.3), q = v(t * run, -0.15, 0.4).applyMatrix4(R).add(mid); yard.add('ice', new THREE.ConeGeometry(0.017, l, 5), WHITE, M().makeRotationX(Math.PI).setPosition(q.x, q.y - l / 2, 0.41)); }
    }
    yard.add('snow', drift(0.62, depth + 0.6, 0.24, 8, 22), WHITE, at(0, h + rise + 0.14, -depth / 2 + 0.17), 2.4);
    const chx = (rnd() > 0.5 ? 1 : -1) * w * 0.24, cy = h + rise * 0.85;
    yard.box('brick', 0.6, 2, 0.6, chx, cy, -2.9, WHITE, 0, 0.9); yard.box('brick', 0.72, 0.14, 0.72, chx, cy + 1.0, -2.9, WHITE, 0, 0.9);
    yard.add('snow', drift(0.72, 0.72, 0.16, 8, 8), WHITE, at(chx, cy + 1.07, -2.9)); chimneys.push(v(chx, cy + 1.15, -2.9).applyMatrix4(m));

    const n = Math.round(run / 0.33), wire = [];
    for (let k = -n; k <= n; k++) {
      const s = Math.abs(k) / n, lp = v(Math.sign(k) * s * (hw + 0.22), h + rise - 0.2 - s * (rise + 0.26) - 0.03 * Math.abs(Math.sin(k * 1.57)), 0.49);
      wire.push(lp.clone().add(v(0, 0.035, 0))); gableBulbs.push({ p: lp.clone().applyMatrix4(m), size: 0.062, house: i, s });
    }
    yard.tube('iron', wire, 0.008, 0x10140f, 4, wire.length * 2);
    const hit = new THREE.Mesh(new THREE.BoxGeometry(w, h + rise, depth), new THREE.MeshBasicMaterial());
    hit.applyMatrix4(at(0, (h + rise) / 2, -depth / 2).premultiply(m)); hit.updateMatrixWorld(); hit.userData = { house: i, h }; hitboxes.push(hit);
    houses.push({ x: cx, front: v(0, h * 0.45, 2.6).applyMatrix4(m) });
    // snow banked against the wall
    for (let k = 0; k < 3; k++) { const bx = between(-hw, hw); if (Math.abs(bx - door) > 1.05) yard.add('snow', mound(between(1.4, 2.4), 1.5, between(0.25, 0.5)), WHITE, at(bx, 0, 0.12)); }
  }

  // ---- quay ----
  yard.base = M();
  const edge = (q) => curveZ(q) + 3.9 + 2.5 * step(9, 4, Math.abs(q));
  const line = [new THREE.Vector2(-60, 16)]; for (let q = -60; q <= 60; q += 1.25) line.push(new THREE.Vector2(q, -Math.min(edge(q), 16))); line.push(new THREE.Vector2(60, 16));
  const flat = M().makeRotationX(-Math.PI / 2), slab = new THREE.Shape(line);
  yard.add('ground', new THREE.ShapeGeometry(slab), WHITE, flat.clone(), 3.2);
  yard.add('stone', new THREE.ExtrudeGeometry(slab, { depth: 2.6, bevelEnabled: false }), 0x8d8a86, flat.clone().setPosition(0, -2.62, 0), 2.1);
  for (let q = -38; q < 38; q += 1.25) {
    const a = v(q, 0, edge(q)), b = v(q + 1.25, 0, edge(q + 1.25)), c = a.clone().lerp(b, 0.5), l = a.distanceTo(b), ry = -Math.atan2(b.z - a.z, b.x - a.x);
    yard.add('stone', new THREE.BoxGeometry(l - 0.02, 0.2, 0.55), 0xb0aca6, M().makeRotationY(ry).setPosition(c.x, -0.05, c.z - 0.2), 1.7);
    yard.add('snow', drift(l + 0.16, between(0.5, 0.75), between(0.1, 0.2), 8, 6), WHITE, M().makeRotationY(ry).setPosition(c.x, 0.03, c.z - 0.18));
  }
  for (let q = -34; q <= 34; q += 3.4) {
    yard.add('wood', new THREE.CylinderGeometry(0.15, 0.17, 3.0, 10), 0x8d7a66, at(q, -1.25, edge(q) + 0.16), 1.1);
    yard.add('snow', drift(0.36, 0.36, 0.13, 7, 7), WHITE, at(q, 0.24, edge(q) + 0.16));
    const bx = q + 1.7, bz = edge(bx) - 0.65; if (Math.abs(q) % 6.8 < 1) continue;                       // iron mooring bollards
    yard.add('iron', new THREE.LatheGeometry([[0.17, 0], [0.13, 0.08], [0.11, 0.3], [0.19, 0.38], [0.19, 0.45], [0.02, 0.5]].map((p) => new THREE.Vector2(...p)), 14), 0x202325, at(bx, 0.03, bz));
    yard.add('snow', drift(0.34, 0.34, 0.1, 7, 7), WHITE, at(bx, 0.5, bz));
  }
  // things left on the quay
  const barrel = new THREE.LatheGeometry([[0, 0], [0.24, 0], [0.31, 0.24], [0.33, 0.45], [0.31, 0.66], [0.24, 0.9], [0, 0.9]].map((p) => new THREE.Vector2(...p)), 16);
  for (const [bx, k] of [[-9.6, 0], [-10.3, 1], [17.2, 2], [17.9, 3], [17.4, 4], [-21, 5]]) {
    const bz = curveZ(bx) - 1.75 + (k % 2) * 0.35; yard.add('wood', barrel, 0xa8835c, at(bx, 0, bz), 0.9);
    for (const y of [0.2, 0.68]) yard.add('iron', new THREE.TorusGeometry(0.315, 0.014, 5, 20), 0x35383a, M().makeRotationX(Math.PI / 2).setPosition(bx, y, bz)); yard.add('snow', drift(0.6, 0.6, 0.17, 9, 9), WHITE, at(bx, 0.9, bz));
  }
  for (const [bx, ry, s] of [[8.7, 0.3, 0.8], [9.5, -0.2, 0.62], [-15.8, 0.5, 0.75], [20.6, 0.2, 0.8]]) {
    const cm = M().makeRotationY(ry).setPosition(bx, 0, curveZ(bx) - 1.6); yard.base = cm;
    for (let k = 0; k < 4; k++) yard.box('wood', s * 1.1, s * 0.2, s * 0.86, 0, s * (0.12 + k * 0.225), 0, 0xb59a78, 0, 1.3);
    for (const sx of [-1, 1]) yard.box('wood', 0.07, s * 0.92, 0.05, sx * s * 0.48, s * 0.46, s * 0.45, 0x9a8060, 0, 1); yard.add('snow', drift(s * 1.12, s * 0.9, 0.15), WHITE, at(0, s * 0.91, 0));
  }
  yard.base = M();

  // ---- street lanterns and the wire between them ----
  const posts = [], festoon = [];
  for (let k = -8; k <= 8; k++) { const px = k * 3.6; posts.push(v(px, 3.95, edge(px) - 0.95)); }
  posts.forEach((p, k) => {
    yard.add('iron', new THREE.LatheGeometry([[0.16, 0], [0.16, 0.12], [0.09, 0.2], [0.075, 0.75], [0.1, 0.8], [0.05, 0.88], [0.038, 3.6], [0.06, 3.65], [0.03, 3.72], [0.03, 3.98], [0, 4.02]].map((q) => new THREE.Vector2(...q)), 12), 0x17191b, at(p.x, 0, p.z));
    yard.add('snow', mound(0.85, 0.85, 0.2), WHITE, at(p.x, 0, p.z));
    if (k % 2) return;
    const s = p.x < 0 ? 1 : -1, lx = p.x + s * 0.42; LAMPS.value[k / 2].set(lx, 3.17, p.z);
    yard.tube('iron', [v(p.x, 3.3, p.z), v(p.x + s * 0.2, 3.52, p.z), v(lx, 3.46, p.z), v(lx, 3.38, p.z)], 0.018, 0x17191b, 6, 14);
    yard.add('glow', new THREE.CylinderGeometry(0.095, 0.07, 0.24, 8), WHITE, at(lx, 3.17, p.z)); yard.add('iron', new THREE.ConeGeometry(0.17, 0.13, 8), 0x17191b, at(lx, 3.36, p.z)); yard.add('snow', drift(0.24, 0.24, 0.07, 6, 6), WHITE, at(lx, 3.38, p.z));
    for (let j = 0; j < 8; j++) { const a = j * Math.PI / 4; yard.box('iron', 0.012, 0.28, 0.012, lx + Math.cos(a) * 0.105, 3.17, p.z + Math.sin(a) * 0.105, 0x17191b); } yard.add('iron', new THREE.CylinderGeometry(0.08, 0.05, 0.05, 8), 0x17191b, at(lx, 3.02, p.z));
  });
  for (let k = 0; k < posts.length - 1; k++) {
    const wire = []; for (let j = 0; j <= 12; j++) { const s = j / 12, p = posts[k].clone().lerp(posts[k + 1], s); p.y -= 4 * 0.6 * s * (1 - s); wire.push(p.clone()); if (j < 12) { p.y -= 0.05; festoon.push({ p, size: 0.06, s: k + s }); } }
    yard.tube('iron', wire, 0.009, 0x0d0f10, 4, 14);
  }

  // ---- the tree ----
  const T = TREE, TH = T.height, up = v(0, 1, 0), q = new THREE.Quaternion(), e = new THREE.Euler(0, 0, 0, 'YXZ'), m4 = M(), placedB = [];
  const base = 0.55, reach = (y) => T.radius * Math.pow(1 - y, 0.88);
  firPlan(42, 27, (y, a, l, pitch) => { const L = (l * T.radius + 0.18) * (rnd() < 0.2 ? 1.12 : 1); placedB.push([v(T.x, base + y * (TH - base), T.z), a, L, pitch]); if (L > 1.1) { const o = L * 0.42; placedB.push([v(T.x + Math.sin(a + 0.3) * o, base + y * (TH - base) - 0.05, T.z + Math.cos(a + 0.3) * o), a + 0.35, L * 0.62, pitch - 0.1], [v(T.x + Math.sin(a - 0.3) * o, base + y * (TH - base) - 0.1, T.z + Math.cos(a - 0.3) * o), a - 0.4, L * 0.6, pitch - 0.05]); } });
  const big = new THREE.InstancedMesh(bough(5), mats.fir, placedB.length), tint = new THREE.Color();
  placedB.forEach(([p, a, L, pitch], i) => { big.setMatrixAt(i, m4.compose(p, q.setFromEuler(e.set(-pitch, a, 0)), v(Math.max(0.5, L * 0.6), L * 0.8, L))); tint.setHSL(0.36 + rnd() * 0.05, 0.12, between(0.62, 0.95)); big.setColorAt(i, tint); });
  big.castShadow = big.receiveShadow = true; big.frustumCulled = false; scene.add(big);
  yard.add('bark', new THREE.CylinderGeometry(0.05, 0.3, TH - 0.2, 10), WHITE, at(T.x, TH / 2, T.z)); yard.add('snow', mound(8.4, 8, 0.42), WHITE, at(T.x, 0, T.z));
  yard.add('fir', new THREE.ConeGeometry(T.radius * 0.5, TH * 0.86, 12, 1, true), new THREE.Color(0.05, 0.08, 0.06), at(T.x, TH * 0.48, T.z), 0.35);

  const treeBulbs = [];
  for (let i = 0; i < 900; i++) {
    const y = 1 - Math.sqrt(1 - (i + 0.5) / 900 * 0.985), a = i * 2.39996 + 0.7, r = reach(y) * between(0.7, 0.94) + 0.08;
    treeBulbs.push({ p: v(T.x + Math.sin(a) * r, base + y * (TH - base) + 0.1 - r * 0.05, T.z + Math.cos(a) * r), size: 0.072, y, r: rnd() });
  }
  // glass baubles
  for (let i = 0; i < 90; i++) { const y = 0.03 + Math.pow(i / 90, 1.3) * 0.86, a = i * 2.39996, r = reach(y) * 0.9; yard.add('iron', new THREE.SphereGeometry(between(0.07, 0.11), 14, 10), [0x9c1512, 0xb98a35, 0x9c1512, 0xb9bec4][i % 4], at(T.x + Math.sin(a) * r, base + y * (TH - base) - 0.14 - r * 0.1, T.z + Math.cos(a) * r)); }
  const pts = Array.from({ length: 10 }, (_, k) => { const a = Math.PI / 2 + k * Math.PI / 5, r = k % 2 ? 0.2 : 0.56; return new THREE.Vector2(Math.cos(a) * r, Math.sin(a) * r); });
  const star = new THREE.Mesh(new THREE.ExtrudeGeometry(new THREE.Shape(pts), { depth: 0.02, bevelEnabled: true, bevelSize: 0.03, bevelThickness: 0.1, bevelSegments: 1 }), new THREE.MeshBasicMaterial({ color: 0xffffff })); star.position.set(T.x, TH + 0.42, T.z); scene.add(star);

  yard.build(scene);

  // ---- windows ----
  const wg = new THREE.PlaneGeometry(1, 1), lit = new THREE.InstancedBufferAttribute(new Float32Array(windows.length), 1).setUsage(THREE.DynamicDrawUsage);
  wg.setAttribute('lit', lit); wg.setAttribute('seed', new THREE.InstancedBufferAttribute(Float32Array.from(windows, rnd), 1)); wg.setAttribute('dims', new THREE.InstancedBufferAttribute(Float32Array.from(windows.flatMap((w) => w.dims)), 2));
  const panes = new THREE.InstancedMesh(wg, windowMaterial(), windows.length); windows.forEach((w, i) => panes.setMatrixAt(i, w.m)); panes.frustumCulled = false; scene.add(panes);

  // ---- mountains and forest ----
  const land = new THREE.PlaneGeometry(460, 170, 380, 170).rotateX(-Math.PI / 2).translate(0, 0, -96), lp = land.attributes.position;
  for (let i = 0; i < lp.count; i++) lp.setY(i, landHeight(lp.getX(i), lp.getZ(i))); land.computeVertexNormals(); scene.add(new THREE.Mesh(land, mats.land));
  const variants = [0, 1, 2].map(() => {
    const parts = []; firPlan(13, 8, (y, a, l, pitch) => { const L = l * 0.2 + 0.012; parts.push(bough(2, 0.42, 0.24).applyMatrix4(m4.compose(v(0, y, 0), q.setFromEuler(e.set(-pitch + 0.1, a, 0)), v(L * 0.95, L, L)).clone())); }); return mergeGeometries(parts);
  });
  const spots = [[], [], []];
  for (let i = 0; i < 900; i++) {
    const px = between(-95, 95), pz = -16 - Math.pow(rnd(), 1.3) * 62, y = landHeight(px, pz); if (N(px * 0.07, pz * 0.07, 8) < 0.36 || y > 30 || Math.abs(landHeight(px + 1, pz) - y) > 1.5) continue; spots[i % 3].push([px, y, pz, between(4, 8.5) * (rnd() < 0.2 ? 0.6 : 1)]);
  }
  variants.forEach((g, k) => { const f = new THREE.InstancedMesh(g, mats.pine, spots[k].length); spots[k].forEach(([a, b, c, s], i) => { f.setMatrixAt(i, m4.compose(v(a, b - 0.5, c), q.setFromEuler(e.set(0, rnd() * 6.3, 0)), v(s * between(0.85, 1.15), s, s))); tint.setHSL(0.4, 0.15, between(0.4, 0.7)); f.setColorAt(i, tint); }); f.frustumCulled = false; scene.add(f); });
  const hill = [];
  for (let i = 0; i < 150; i++) { const c = Math.floor(rnd() * 14), px = -58 + c * 9 + between(-4, 4), pz = -20 - rnd() * 26; hill.push({ p: v(px, landHeight(px, pz) + between(1.2, 2.8), pz), size: between(0.05, 0.085), r: rnd() }); }

  // ---- people ----
  const crowd = [];
  const free = (a, b, d = 0.55) => Math.hypot(a - T.x, b - T.z) > 3.9 && !crowd.some((o) => Math.hypot(o.x - a, o.z - b) < d);
  for (let g = 0; g < 200 && crowd.length < 40; g++) {
    const near = g < 90, a = near ? between(-7.5, 7.5) : between(-23, 23), z = edge(a) - between(1.2, near ? 2.6 : 3.2); if (!free(a, z, 1.05)) continue;
    const toTree = Math.atan2(T.x - a, T.z - z), n = 1 + Math.floor(rnd() * 3);
    for (let k = 0; k < n; k++) {                                                     // small groups, side by side or talking
      const ang = toTree + Math.PI / 2, off = (k - (n - 1) / 2) * 0.62, pxx = a + Math.sin(ang) * off, pzz = z + Math.cos(ang) * off; if (!free(pxx, pzz, 0.5) || pzz > edge(pxx) - 0.75) continue;
      crowd.push({ x: pxx, z: pzz, face: rnd() < 0.3 ? between(-0.7, 0.7) : n > 1 && rnd() < 0.4 ? ang + (off > 0 ? Math.PI : 0) + between(-0.5, 0.5) : toTree + between(-0.45, 0.45), child: k === 1 && rnd() < 0.55 });
    }
  }
  const people = buildPeople(crowd, mats.wool); scene.add(people.group);

  // contact shade: soft dark pools where things meet the snow
  const pools = [...crowd.map((c) => [c.x, c.z, 0.62]), ...posts.map((p) => [p.x, p.z, 0.7]), [T.x, T.z, 5.4]];
  const shade = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2,
    vertexShader: 'varying vec2 u; void main(){ u=uv*2.-1.; gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.); }',
    fragmentShader: 'varying vec2 u; void main(){ float d=1.-length(u); if(d<0.) discard; gl_FragColor=vec4(.004,.007,.013,.72*d*d*(3.-2.*d)); }' }), pools.length);
  pools.forEach(([a, b, d], i) => shade.setMatrixAt(i, M().makeScale(d * 1.7, 1, d * 1.7).setPosition(a, 0.03, b))); shade.frustumCulled = false; shade.renderOrder = 0.5; scene.add(shade);

  const boats = [[-13.5, 13.2, 0.5, 1.15, 0xcfc8b8], [15, 11.8, -0.62, 0.95, 0x7a2a22]].map(([bx, bz, ry, s, paint], n) => {
    const boat = buildBoat(mats, paint); boat.g.position.set(bx, WATER, bz); boat.g.rotation.y = ry; boat.g.scale.setScalar(s); scene.add(boat.g); return { ...boat, n };
  });
  const gable = makeBulbs(gableBulbs), string = makeBulbs(festoon), tree = makeBulbs(treeBulbs), slope = makeBulbs(hill);
  for (const b of [gable, string, tree, slope]) scene.add(b.points);
  return { houses, windows, lit, hitboxes, star, people, boats, gable, festoon: string, tree, hill: slope, chimneys };
}

// A double-ended wooden sailing boat: planked hull, furled sail, rigging.
function buildBoat(mats, paint) {
  const y = new Yard(mats), U = 36, V = 14, pos = [], uv = [], idx = [];
  const half = (u) => 1.02 * Math.pow(Math.max(0, 1 - Math.pow(Math.abs(u), 2.5)), 0.72) + 0.012, sheer = (u) => 0.72 + 0.72 * Math.pow(Math.abs(u), 2.3);
  for (let i = 0; i <= U; i++) for (let j = 0; j <= V; j++) { const u = i / U * 2 - 1, a = (j / V - 0.5) * Math.PI, lap = (j % 2) * 0.012; pos.push(u * (3.25 + 0.25 * (1 - Math.cos(a))), -0.5 + (sheer(u) + 0.5) * (1 - Math.pow(Math.cos(a), 0.85)), Math.sin(a) * (half(u) + lap)); uv.push(j / V * 2.8, u * 2); }
  for (let i = 0; i < U; i++) for (let j = 0; j < V; j++) { const a = i * (V + 1) + j, b = a + V + 1; idx.push(a, b, a + 1, b, b + 1, a + 1); }
  const shell = (scale, order) => { const h = new THREE.BufferGeometry(); h.setAttribute('position', new THREE.Float32BufferAttribute(pos.map((q, i) => (i % 3 === 2 ? q * scale : q)), 3)); h.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); h.setIndex(order); h.computeVertexNormals(); return h; };
  y.add('wood', shell(1, idx), new THREE.Color(paint).multiplyScalar(1.5), null, 1, true);              // outside planking
  y.add('wood', shell(0.95, [...idx].reverse()), 0x8d7657, null, 1, true);                              // and inside
  for (const s of [-1, 1]) y.tube('wood', Array.from({ length: 15 }, (_, i) => { const u = i / 7 - 1; return v(u * 3.5, sheer(u) + 0.01, s * half(u)); }), 0.045, 0xa07c55, 7, 40);
  const deck = new THREE.Shape(Array.from({ length: 40 }, (_, i) => { const u = i < 20 ? i / 9.5 - 1 : 1 - (i - 20) / 9.5; return new THREE.Vector2(u * 3.2, (i < 20 ? 1 : -1) * half(u) * 0.95); })); y.add('wood', new THREE.ShapeGeometry(deck), 0xa58c6c, M().makeRotationX(-Math.PI / 2).setPosition(0, 0.5, 0), 1.1);
  for (const [dx, w] of [[2, 1.5], [-2.3, 1.1], [0.9, 1]]) y.add('snow', drift(w, 0.95, 0.13), WHITE, at(dx, 0.5, 0));
  y.box('trim', 1.6, 0.66, 1.08, -0.95, 0.84, 0, 0xd2cbbb); y.box('wood', 1.78, 0.07, 1.26, -0.95, 1.19, 0, 0x7d5f42); y.add('snow', drift(1.8, 1.28, 0.18), WHITE, at(-0.95, 1.22, 0));
  for (const s of [-1, 1]) for (const wx of [-1.35, -0.55]) { y.add('iron', new THREE.TorusGeometry(0.13, 0.025, 7, 20), 0xa07c3c, at(wx, 0.9, s * 0.545)); y.add('glow', new THREE.CircleGeometry(0.115, 20), WHITE, M().makeRotationY(s < 0 ? Math.PI : 0).setPosition(wx, 0.9, s * 0.547)); }
  y.add('wood', new THREE.CylinderGeometry(0.04, 0.085, 6.8, 10), 0xb08d62, at(0.5, 3.85, 0), 0.9); y.add('wood', new THREE.CylinderGeometry(0.045, 0.045, 3.1, 8), 0xb08d62, M().makeRotationZ(Math.PI / 2).setPosition(-1, 1.85, 0), 0.9);
  y.tube('trim', Array.from({ length: 12 }, (_, i) => v(0.35 - i * 0.25, 2.0 + (i % 2) * 0.025, (i % 3 - 1) * 0.012)), 0.12, 0xb3a68e, 9, 44); y.add('snow', drift(2.7, 0.24, 0.09), WHITE, at(-1, 2.1, 0));
  const bow = v(3.2, 1.35, 0), top = v(0.5, 7.2, 0), stern = v(-3.1, 1.28, 0), rope = (a, b) => y.tube('iron', [a, a.clone().lerp(b, 0.5), b], 0.009, 0x2a2622, 4, 3);
  rope(bow, top); rope(stern, top); for (const s of [-1, 1]) for (const dx of [0.15, 0.6]) rope(v(dx, 0.78, s * 0.98), top.clone().setY(6.2));
  const lights = []; for (const a of [bow, stern]) for (let k = 0; k <= 17; k++) lights.push({ p: a.clone().lerp(top, k / 17).add(v(0, -0.05, 0)), size: 0.06, s: k / 17 });
  const g = new THREE.Group(), bulbs = makeBulbs(lights); y.build(g); g.traverse((o) => { o.castShadow = false; }); g.add(bulbs.points); return { g, bulbs };
}
