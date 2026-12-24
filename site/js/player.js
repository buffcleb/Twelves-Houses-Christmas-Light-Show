// Playback with pause and seek, plus the bell you ring by clicking a house.
export class Player {
  constructor() { this.offset = 0; this.playing = false; this.muted = false; this.onended = () => {}; }

  wake() {
    if (!this.ctx) {
      this.ctx = new AudioContext();
      this.out = this.ctx.createGain();
      this.out.connect(this.ctx.destination);
    }
    this.ctx.resume();
    return this.ctx;
  }

  load(buffer) { this.halt(); this.buffer = buffer; this.offset = 0; }

  play(from = this.offset) {
    const ctx = this.wake();
    this.halt();
    const src = ctx.createBufferSource();
    src.buffer = this.buffer;
    src.connect(this.out);
    this.began = ctx.currentTime + 0.03;
    this.offset = Math.max(0, Math.min(from, this.buffer.duration - 0.05));
    src.start(this.began, this.offset);
    src.onended = () => { this.halt(); this.offset = 0; this.onended(); };
    this.src = src;
    this.playing = true;
  }

  halt() {
    if (this.src) { this.src.onended = null; this.src.stop(); this.src.disconnect(); this.src = null; }
    this.playing = false;
  }

  pause() { const t = this.time; this.halt(); this.offset = t; }
  seek(t) { if (this.playing) this.play(t); else this.offset = t; }

  /** What the listener is hearing now, allowing for output latency. */
  get time() {
    if (!this.playing) return this.offset;
    const heard = this.ctx.currentTime - (this.ctx.outputLatency || this.ctx.baseLatency || 0);
    return this.offset + Math.max(0, heard - this.began);
  }

  mute(on) { this.muted = on; if (this.ctx) this.out.gain.setTargetAtTime(on ? 0 : 1, this.ctx.currentTime, 0.02); }

  bell(midi) {
    const ctx = this.wake(), t = ctx.currentTime, f = 440 * 2 ** ((midi - 69) / 12);
    if (this.muted) this.out.gain.value = 0;
    for (const [ratio, amp, dur] of [[0.5, 0.25, 2.6], [1, 1, 2.2], [2, 0.5, 1.4], [2.99, 0.28, 0.9], [4.2, 0.16, 0.5]]) {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.frequency.value = f * ratio;
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(amp * 0.16, t + 0.004);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(g).connect(this.out);
      o.start(t); o.stop(t + dur);
    }
  }
}
