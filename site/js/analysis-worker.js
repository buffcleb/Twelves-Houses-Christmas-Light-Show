// Listens to a whole song ahead of time and writes down what the town needs:
// which notes sound when, the beat grid, and loudness / bass / treble curves.
// Runs in the browser, so any audio file works without a build step.

const SR = 22050, N = 4096, HOP = 441, FPS = SR / HOP; // 50 frames a second
const LOW = 48, PITCHES = 48;                          // C3 to B6

const mag2 = (x, y) => Math.sqrt(x * x + y * y);         // Math.hypot is many times slower
function makeFFT(n) {
  const bits = Math.log2(n), rev = new Uint32Array(n);
  for (let i = 0; i < n; i++) { let r = 0; for (let b = 0; b < bits; b++) r |= ((i >> b) & 1) << (bits - 1 - b); rev[i] = r; }
  const cos = new Float32Array(n / 2), sin = new Float32Array(n / 2);
  for (let i = 0; i < n / 2; i++) { cos[i] = Math.cos(2 * Math.PI * i / n); sin[i] = -Math.sin(2 * Math.PI * i / n); }
  return (re, im) => {
    for (let i = 0; i < n; i++) {
      const j = rev[i];
      if (j > i) { let a = re[i]; re[i] = re[j]; re[j] = a; a = im[i]; im[i] = im[j]; im[j] = a; }
    }
    for (let size = 2; size <= n; size <<= 1) {
      const half = size >> 1, step = n / size;
      for (let s = 0; s < n; s += size) for (let k = 0, w = 0; k < half; k++, w += step) {
        const a = s + k, b = a + half;
        const xr = re[b] * cos[w] - im[b] * sin[w], xi = re[b] * sin[w] + im[b] * cos[w];
        re[b] = re[a] - xr; im[b] = im[a] - xi; re[a] += xr; im[a] += xi;
      }
    }
  };
}

const quantile = (arr, q) => { const s = Float32Array.from(arr).sort(); return s[Math.min(s.length - 1, Math.floor(s.length * q))] || 0; };
function smooth(x, radius) {
  const out = new Float32Array(x.length); let sum = 0, n = 0;
  for (let i = -radius; i < x.length; i++) {
    if (i + radius < x.length) { sum += x[i + radius]; n++; }
    if (i - radius - 1 >= 0) { sum -= x[i - radius - 1]; n--; }
    if (i >= 0) out[i] = Math.max(0, sum / n);
  }
  return out;
}
function normalise(x, q = 0.97) { const m = quantile(x, q) || 1; return x.map((v) => Math.min(1, v / m)); }

// How sharply the sound is changing. Attacks need a much shorter window than
// pitches do: 46 ms here against 186 ms for the notes.
function attacks(pcm, frames) {
  const n = 1024, fft = makeFFT(n), re = new Float32Array(n), im = new Float32Array(n), bands = [];
  for (let f = 40; f < 9500; f *= 1.19) bands.push([Math.max(1, Math.floor(f * n / SR)), Math.max(2, Math.ceil(f * 1.19 * n / SR))]);
  const out = new Float32Array(frames), past = [0, 1, 2].map(() => new Float32Array(bands.length));
  for (let f = 0; f < frames; f++) {
    for (let i = 0; i < n; i++) { re[i] = (pcm[f * HOP - n / 2 + i] || 0) * (0.5 - 0.5 * Math.cos(2 * Math.PI * i / n)); im[i] = 0; }
    fft(re, im);
    const cur = past[f % 3], old = past[(f + 1) % 3];  // two frames back
    let sum = 0;
    bands.forEach(([a, b], i) => {
      let s = 0; for (let k = a; k < b; k++) s += mag2(re[k], im[k]);
      const v = Math.log1p(s / (b - a) * 8);
      sum += Math.max(0, v - old[i]); cur[i] = v;
    });
    out[f] = f > 1 ? sum : 0;
  }
  return out;
}

function analyse(pcm) {
  const frames = Math.ceil(pcm.length / HOP);
  const fft = makeFFT(N), win = new Float32Array(N);
  for (let i = 0; i < N; i++) win[i] = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / N);
  const re = new Float32Array(N), im = new Float32Array(N), bins = N / 2, hz = SR / N;

  const pitchBins = [];
  for (let p = 0; p < PITCHES; p++) {
    const list = [], centre = LOW + p;
    for (let b = 1; b < bins; b++) {
      const d = Math.abs(69 + 12 * Math.log2(b * hz / 440) - centre);
      if (d < 0.75) list.push(b, 1 - d / 0.75);
    }
    pitchBins.push(list);
  }

  const raw = new Float32Array(frames * PITCHES);
  const loud = new Float32Array(frames), bass = new Float32Array(frames), air = new Float32Array(frames);
  const mags = [new Float32Array(bins), new Float32Array(bins)];

  for (let f = 0; f < frames; f += 2) {
    for (let i = 0; i < N; i++) {                      // two real frames per complex FFT
      const a = f * HOP - N / 2 + i, b = a + HOP;
      re[i] = (pcm[a] || 0) * win[i]; im[i] = (pcm[b] || 0) * win[i];
    }
    fft(re, im);
    for (let k = 1; k < bins; k++) {
      const m = N - k;
      mags[0][k] = mag2(re[k] + re[m], im[k] - im[m]) / 2;
      mags[1][k] = mag2(im[k] + im[m], re[m] - re[k]) / 2;
    }
    for (let h = 0; h < 2 && f + h < frames; h++) {
      const mag = mags[h], at = f + h;
      let e = 0, lo = 0, hi = 0;
      for (let k = 1; k < bins; k++) { const p = mag[k] * mag[k]; e += p; if (k * hz < 150) lo += p; if (k * hz > 5000) hi += p; }
      loud[at] = Math.sqrt(e); bass[at] = Math.sqrt(lo); air[at] = Math.sqrt(hi);
      for (let p = 0; p < PITCHES; p++) {
        const l = pitchBins[p]; let s = 0;
        for (let j = 0; j < l.length; j += 2) s = Math.max(s, mag[l[j]] * l[j + 1]);
        raw[at * PITCHES + p] = s;
      }
    }
    if (f % 1000 === 0) postMessage({ progress: f / frames });
  }

  // Notes: strip overtones, keep local peaks, level against the recent maximum.
  const clean = new Float32Array(frames * PITCHES), top = new Float32Array(frames);
  for (let f = 0; f < frames; f++) {
    const o = f * PITCHES;
    for (let p = 0; p < PITCHES; p++) {
      let v = raw[o + p];
      if (v < (raw[o + p - 1] * (p > 0) || 0) || v < (p < PITCHES - 1 ? raw[o + p + 1] : 0)) continue;
      if (p >= 12) v -= 0.45 * raw[o + p - 12];
      if (p >= 19) v -= 0.35 * raw[o + p - 19];
      if (p >= 24) v -= 0.25 * raw[o + p - 24];
      if (v > 0) { clean[o + p] = v; top[f] = Math.max(top[f], v); }
    }
  }
  const floor = quantile(top, 0.9) * 0.08, level = Float32Array.from(top), fall = Math.exp(-1 / (FPS * 1.4));
  for (let f = 1; f < frames; f++) level[f] = Math.max(level[f], level[f - 1] * fall);
  for (let f = frames - 2; f >= 0; f--) level[f] = Math.max(level[f], level[f + 1] * fall);
  const notes = new Float32Array(frames * 36), ring = Math.exp(-1 / (FPS * 0.24));
  for (let f = 0; f < frames; f++) for (let p = 0; p < PITCHES; p++) {
    const slot = p < 36 ? p : p - 12;                  // the top octave shares the attic floor
    const v = Math.max(0, clean[f * PITCHES + p] / Math.max(level[f], floor) - 0.12) / 0.88;
    const i = f * 36 + slot;
    notes[i] = Math.max(notes[i], Math.pow(v, 0.7));
  }
  for (let f = 1; f < frames; f++) for (let s = 0; s < 36; s++) {
    const i = f * 36 + s; notes[i] = Math.max(notes[i], notes[i - 36] * ring);
  }

  // Beat grid: tempo from autocorrelation, then dynamic programming.
  const flux = attacks(pcm, frames), mean = smooth(flux, 25), on = flux.map((v, i) => Math.max(0, v - mean[i]));
  const sd = Math.sqrt(on.reduce((a, v) => a + v * v, 0) / frames) || 1;
  for (let i = 0; i < frames; i++) on[i] /= sd;
  const pull = (lag) => {
    let s = 0; for (let i = lag; i < frames; i++) s += on[i] * on[i - lag];
    return s * Math.exp(-0.5 * Math.pow(Math.log2(lag / 26) / 0.6, 2));
  };
  const pulls = Array.from({ length: 53 }, (_, lag) => (lag < 14 ? 0 : pull(lag)));
  let period = 15;
  for (let lag = 15; lag <= 51; lag++) if (pulls[lag] > pulls[period]) period = lag;
  const [l, c, r] = [pulls[period - 1], pulls[period], pulls[period + 1]];
  if (l + r < 2 * c) period += 0.5 * (l - r) / (l - 2 * c + r);   // between-frame tempo
  const score = Float32Array.from(on), from = new Int32Array(frames).fill(-1);
  for (let i = 0; i < frames; i++) {
    let b = -Infinity, bj = -1;
    for (let j = Math.round(i - 2 * period); j <= i - period / 2; j++) {
      if (j < 0) continue;
      const v = score[j] - 100 * Math.pow(Math.log((i - j) / period), 2);
      if (v > b) { b = v; bj = j; }
    }
    if (bj >= 0) { score[i] += b; from[i] = bj; }
  }
  let end = frames - 1;
  for (let i = Math.max(0, Math.round(frames - 2 * period)); i < frames; i++) if (score[i] > score[end]) end = i;
  const beats = []; for (let i = end; i >= 0; i = from[i]) beats.push(i / FPS);
  beats.reverse();

  // Bars: threes or fours, whichever has the clearer accent.
  let bar = 4, phase = 0, contrast = 0;
  const nBass = normalise(bass);
  for (const m of [3, 4]) for (let ph = 0; ph < m; ph++) {
    let a = 0, an = 0, b = 0, bn = 0;
    beats.forEach((t, i) => {
      const f = Math.min(frames - 1, Math.round(t * FPS)), v = on[f] + 2 * nBass[f];
      if (i % m === ph) { a += v; an++; } else { b += v; bn++; }
    });
    const c = (a / an) / (b / bn || 1);
    if (c > contrast) { contrast = c; bar = m; phase = ph; }
  }

  return {
    fps: FPS, frames, duration: pcm.length / SR, notes, beats, bar, phase,
    energy: normalise(smooth(loud, 20)), bass: normalise(smooth(bass, 2)), air: normalise(smooth(air, 1)),
  };
}

onmessage = (e) => {
  const r = analyse(e.data);
  postMessage({ result: r }, [r.notes.buffer, r.energy.buffer, r.bass.buffer, r.air.buffer]);
};
