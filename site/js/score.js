// A Score is a song the town can perform. Every query is a pure function of
// time, so pausing and seeking always show the right picture.

import { fingerprint, recall, save } from './shelf.js';

const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));

export async function loadScore(bytes, signal) {
  const key = await fingerprint(bytes);                   // before decoding, which empties `bytes`
  signal?.throwIfAborted();
  const [buffer, saved] = await Promise.all([new OfflineAudioContext(2, 1, 44100).decodeAudioData(bytes), recall(key)]);
  signal?.throwIfAborted();
  if (saved) return new Score(buffer, saved);
  const data = await analyse(await mixdown(buffer, signal), signal);
  save(key, data);
  return new Score(buffer, data);
}

// Half-rate mono for the analysis, in short slices so a running show never stutters.
async function mixdown(buffer, signal) {
  const chans = Array.from({ length: buffer.numberOfChannels }, (_, i) => buffer.getChannelData(i));
  const pcm = new Float32Array(buffer.length >> 1), slice = 1 << 18;
  for (let from = 0; from < pcm.length; from += slice) {
    const to = Math.min(pcm.length, from + slice);
    for (const c of chans) for (let i = from; i < to; i++) pcm[i] += (c[2 * i] + c[2 * i + 1]) / (2 * chans.length);
    await new Promise((next) => setTimeout(next));
    signal?.throwIfAborted();
  }
  return pcm;
}

const analyse = (pcm, signal) => new Promise((resolve, reject) => {
  const w = new Worker(new URL('./analysis-worker.js', import.meta.url));
  const stop = () => { w.terminate(); reject(signal.reason); };
  const done = () => { w.terminate(); signal?.removeEventListener('abort', stop); };
  signal?.addEventListener('abort', stop);
  w.onmessage = ({ data: m }) => { if (m.result) { done(); resolve(m.result); } };
  w.onerror = (e) => { done(); reject(new Error(e.message)); };
  w.postMessage(pcm, [pcm.buffer]);
});

class Score {
  constructor(buffer, data) {
    Object.assign(this, data);
    this.buffer = buffer;
    this.plan();
  }

  curve(arr, t) {
    const x = clamp(t * this.fps, 0, this.frames - 1), i = Math.floor(x);
    return arr[i] + ((arr[i + 1] ?? arr[i]) - arr[i]) * (x - i);
  }

  /** How strongly house 0-11 is sounding on floor 0-2. */
  note(house, floor, t) {
    const f = Math.round(t * this.fps);
    return f < 0 || f >= this.frames ? 0 : this.notes[f * 36 + floor * 12 + house];
  }

  /** Last beat index and how far we are towards the next one. */
  beat(t) {
    const b = this.beats;
    let lo = 0, hi = b.length;
    while (lo < hi) { const m = (lo + hi) >> 1; if (b[m] <= t) lo = m + 1; else hi = m; }
    const i = lo - 1;
    if (i < 0) return { i: -1, phase: 1, since: 9, down: false };
    const next = b[i + 1] ?? b[i] + 1;
    return { i, phase: clamp((t - b[i]) / (next - b[i])), since: t - b[i], down: i % this.bar === this.phase };
  }

  // Decide the camera cuts, the fireworks and the sleigh before the first note.
  plan() {
    const downs = this.beats.filter((_, i) => i % this.bar === this.phase);
    const E = (t) => this.curve(this.energy, t);
    const lift = (t) => E(t + 1.5) - E(t - 1.5);

    this.cuts = [0];
    while (true) {
      const last = this.cuts.at(-1);
      const options = downs.filter((t) => t > last + 7 && t < last + 14 && t < this.duration - 6);
      if (!options.length) break;
      this.cuts.push(options.reduce((a, b) => (Math.abs(lift(b)) > Math.abs(lift(a)) ? b : a)));
    }
    const near = (t) => this.cuts.reduce((a, b) => (Math.abs(b - t) < Math.abs(a - t) ? b : a));
    this.sleighAt = near(this.duration * 0.66);

    // The last loud moment is the finale.
    let finale = this.duration * 0.9;
    for (const t of downs) if (E(t) > 0.55) finale = t;
    this.finale = finale;
    const shells = [];
    const add = (t, k) => {
      const r = (n) => { const s = Math.sin((shells.length + 1) * 91.7 + n * 47.3) * 43758.5; return s - Math.floor(s); };
      shells.push({ t, x: (r(1) - 0.5) * 46, y: 16.5 + r(2) * 5.5, z: -17 - r(3) * 9, kind: Math.floor(r(6) * 3), hue: Math.floor(r(4) * 5), size: k * (0.8 + r(5) * 0.5) });
    };
    const lifts = downs.filter((t) => t > 15 && t < finale - 22 && (t > this.sleighAt + 9 || t < this.sleighAt - 2))
      .sort((a, b) => lift(b) - lift(a)).slice(0, 2);
    for (const t of lifts) if (lift(t) > 0.12) { add(t, 1); add(t, 0.8); }
    downs.filter((t) => t > finale - 18 && t < finale && E(t) > 0.4).forEach((t, i) => { if (i % 2 === 0) add(t, 0.9); });
    for (let i = 0; i < 7; i++) add(finale + i * 0.28, 1.15);
    this.shells = shells.sort((a, b) => a.t - b.t);
  }
}
