// Surfaces, painted by arithmetic: each returns tiling colour, normal and roughness maps.
import * as THREE from 'three';

const hash = (x, y, s) => { let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(s, 1274126177); h = Math.imul(h ^ (h >>> 13), 1103515245); return ((h ^ (h >>> 16)) >>> 0) / 4294967295; };
/** Value noise that repeats every (px, py) cells. */
export function noise(x, y, px, py, s = 0) {
  const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi;
  const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy), m = (a, n) => ((a % n) + n) % n;
  const a = hash(m(xi, px), m(yi, py), s), b = hash(m(xi + 1, px), m(yi, py), s), c = hash(m(xi, px), m(yi + 1, py), s), d = hash(m(xi + 1, px), m(yi + 1, py), s);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
export function fbm(u, v, px, py, oct = 5, s = 0) {
  let sum = 0, amp = 0.5;
  for (let i = 0; i < oct; i++) { sum += amp * noise(u * px, v * py, px, py, s + i); px *= 2; py *= 2; amp *= 0.5; }
  return sum;
}
export const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

function surface(n, bump, fn) {
  const H = new Float32Array(n * n), col = new Uint8Array(n * n * 4), nor = new Uint8Array(n * n * 4), rgh = new Uint8Array(n * n * 4);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const i = y * n + x, [h, shade, rough, tint = [1, 1, 1]] = fn(x / n, y / n);
    H[i] = h;
    for (let k = 0; k < 3; k++) col[i * 4 + k] = Math.max(0, Math.min(255, 255 * shade * tint[k]));
    col[i * 4 + 3] = rgh[i * 4 + 3] = 255;
    rgh[i * 4] = rgh[i * 4 + 1] = rgh[i * 4 + 2] = 255 * rough;
  }
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const i = y * n + x, dx = (H[y * n + (x + 1) % n] - H[y * n + (x + n - 1) % n]) * bump, dy = (H[((y + 1) % n) * n + x] - H[((y + n - 1) % n) * n + x]) * bump;
    const l = 1 / Math.sqrt(dx * dx + dy * dy + 1);
    nor.set([127.5 - dx * l * 127.5, 127.5 - dy * l * 127.5, 127.5 + l * 127.5, 255], i * 4);
  }
  const make = (data, srgb) => {
    const t = new THREE.DataTexture(data, n, n);
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter;
    t.generateMipmaps = true; t.anisotropy = 8; if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true; return t;
  };
  return { map: make(col, true), normalMap: make(nor), roughnessMap: make(rgh) };
}

// Painted boards. Along the grain is v; `lap` tilts each board like weatherboarding.
const boards = (lap) => (a, b) => {
  const [across, along] = lap ? [b, a] : [a, b];
  const n = 10, k = Math.floor(across * n), f = across * n - k, id = hash(k, 7, 3);
  const grain = fbm(across + id, along, 80, 3, 3, 11), wear = fbm(across, along, 5, 4, 5, 31);
  const gap = Math.min(smooth(0, 0.07, f), smooth(0, 0.05, 1 - f));
  const bare = smooth(0.57, 0.68, wear + (grain - 0.45) * 0.35);              // paint worn back to grey wood
  const joint = smooth(0, 0.0035, Math.abs(((along + id) % 1) - 0.5));
  const h = (lap ? (1 - f) * 1.1 : 0.5) * 0.9 + gap * 0.8 + grain * 0.16 - bare * 0.1 - (1 - joint) * 0.4;
  const shade = (0.80 + id * 0.15 + (grain - 0.45) * 0.22 + (wear - 0.5) * 0.2) * (0.3 + 0.7 * gap) * (0.55 + 0.45 * joint) * (1 - bare * 0.2);
  return [h, shade, 0.62 + bare * 0.3 + grain * 0.1];
};
export const makeSurfaces = () => ({
  board: surface(512, 2.2, boards(false)),
  clap: surface(512, 2.2, boards(true)),
  trim: surface(256, 1.2, (u, v) => { const g = fbm(u, v, 4, 40, 3, 5), w = fbm(u, v, 5, 5, 4, 9); return [g * 0.5, 0.84 + g * 0.12 - smooth(0.55, 0.75, w) * 0.2, 0.6 + w * 0.2]; }),
  wood: surface(512, 2.5, (u, v) => {
    const g = fbm(u, v, 48, 3, 4, 41), k = Math.floor(u * 5), f = u * 5 - k, gap = Math.min(smooth(0, 0.05, f), smooth(0, 0.05, 1 - f));
    return [g * 0.8 + gap * 0.6, (0.42 + g * 0.75 + hash(k, 2, 5) * 0.15) * (0.3 + 0.7 * gap), 0.75 + g * 0.2];
  }),
  stone: surface(512, 5, (u, v) => {
    const row = Math.floor(v * 5), x = u * 3 + (row % 2) * 0.5, col = Math.floor(x), fx = x - col, fy = v * 5 - row, id = hash(((col % 3) + 3) % 3, row, 8);
    const wob = (fbm(u, v, 9, 9, 3, 2) - 0.45) * 0.09, e = Math.min(smooth(0.015, 0.07, fx + wob), smooth(0.015, 0.07, 1 - fx + wob), smooth(0.03, 0.12, fy + wob), smooth(0.03, 0.12, 1 - fy + wob));
    const g = fbm(u, v, 16, 16, 5, 6);
    return [e * 0.5 + g * 0.5, (0.32 + id * 0.25 + g * 0.42) * (0.35 + 0.65 * e), 0.85, [1, 0.98, 0.95]];
  }),
  brick: surface(256, 3, (u, v) => {
    const row = Math.floor(v * 10), x = u * 4 + (row % 2) * 0.5, col = Math.floor(x), fx = x - col, fy = v * 10 - row, id = hash(((col % 4) + 4) % 4, row, 4);
    const e = Math.min(smooth(0.02, 0.06, fx), smooth(0.02, 0.06, 1 - fx), smooth(0.05, 0.15, fy), smooth(0.05, 0.15, 1 - fy)), g = fbm(u, v, 24, 24, 3, 3);
    return [e * 0.5 + g * 0.3, 0.45 + g * 0.35 + id * 0.25, 0.9, e > 0.5 ? [0.78, 0.4, 0.31] : [0.72, 0.68, 0.62]];
  }),
  snow: surface(512, 3.2, (u, v) => { const a = fbm(u, v, 4, 4, 6, 71), g = fbm(u, v, 90, 90, 2, 13); return [a * 1.5 + g * 0.16, 0.9 + a * 0.12, 0.72 + g * 0.2, [0.95, 0.975, 1]]; }),
  bark: surface(256, 3, (u, v) => { const g = fbm(u, v, 14, 4, 5, 17); return [g, 0.25 + g * 0.6, 0.95, [1, 0.82, 0.68]]; }),
});

/** A flat spray of fir, stem at the bottom edge, needles in two rows on every twig. */
export function firSpray() {
  const n = 512, c = document.createElement('canvas'); c.width = c.height = n;
  const g = c.getContext('2d'); let s = 5; const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
  g.fillStyle = 'rgb(20,38,26)'; g.fillRect(0, 0, n, n);
  g.globalCompositeOperation = 'destination-out'; g.fillRect(0, 0, n, n); g.globalCompositeOperation = 'source-over';
  g.lineCap = 'round';
  const twig = (x, y, a, len, depth) => {
    const S = 5.2, steps = Math.ceil(len / S);
    let px = x, py = y;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps; a += (r() - 0.5) * 0.03;
      const nx = px + Math.cos(a) * S, ny = py + Math.sin(a) * S;
      g.strokeStyle = '#3a2a1c'; g.lineWidth = Math.max(1, (depth ? 2.4 : 5) * (1 - t)); g.beginPath(); g.moveTo(px, py); g.lineTo(nx, ny); g.stroke();
      const nl = (depth === 2 ? 11 : 14) * (1 - t * 0.35);
      for (const side of [-1, 1]) for (let k = 0; k < 2; k++) {
        const na = a + side * (0.75 + r() * 0.5), l = nl * (0.75 + r() * 0.5), b = r();
        g.strokeStyle = `rgb(${22 + b * 42},${50 + b * 56},${34 + b * 26})`; g.lineWidth = 1.7;
        g.beginPath(); g.moveTo(px, py); g.lineTo(px + Math.cos(na) * l, py + Math.sin(na) * l); g.stroke();
      }
      if (depth < 2 && i % (depth ? 7 : 8) === 2 && t < 0.93) for (const side of [-1, 1]) {
        const L = depth ? 38 * (1 - t) + 12 : 215 * Math.pow(1 - t, 0.75) * (0.8 + r() * 0.3) + 16;
        twig(px, py, a + side * (0.78 + r() * 0.16), L, depth + 1);
      }
      px = nx; py = ny;
    }
  };
  twig(n / 2, n - 2, -Math.PI / 2, 480, 0);
  // Coverage thins as mipmaps shrink; bleed colour outward so edges stay green, not black.
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; t.premultiplyAlpha = false; return t;
}
