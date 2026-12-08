// Pocket Pitch — sounds, generated with WebAudio (no audio files to ship).
// Every sound is a few oscillators; the game works muted too.

export class Sfx {
  constructor() {
    this.ctx = null;
    this.muted = false;
  }

  // Create the context on first use (browsers require a user gesture first).
  ensure() {
    if (!this.ctx) {
      try {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (AC) this.ctx = new AC();
      } catch {
        this.ctx = null;
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') void this.ctx.resume();
    return this.ctx;
  }

  tone(freq, dur, type = 'sine', gain = 0.12, when = 0, slideTo = null) {
    if (this.muted) return;
    const ctx = this.ensure();
    if (!ctx) return;
    const t0 = ctx.currentTime + when;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (slideTo !== null) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
    g.gain.setValueAtTime(gain, t0);
    g.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
    osc.connect(g);
    g.connect(ctx.destination);
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
  }

  // A kicked ball: a low thump.
  kick(power = 0.5) {
    this.tone(150 + power * 60, 0.09, 'sine', 0.2, 0, 60);
  }

  // A pass: a short soft tick.
  pass() {
    this.tone(420, 0.06, 'triangle', 0.1);
  }

  // The referee's whistle: two blasts.
  whistle(long = false) {
    this.tone(2350, long ? 0.5 : 0.16, 'square', 0.05);
    this.tone(2350, long ? 0.5 : 0.16, 'square', 0.05, long ? 0.6 : 0.22);
    if (long) this.tone(2350, 0.7, 'square', 0.05, 1.2);
  }

  // A goal: a rising cheer arpeggio over crowd noise (filtered noise burst).
  goal() {
    const notes = [523, 659, 784, 1047];
    notes.forEach((f, i) => this.tone(f, 0.22, 'triangle', 0.12, i * 0.09));
    if (this.muted) return;
    const ctx = this.ensure();
    if (!ctx) return;
    // Crowd swell: white noise through a bandpass, swelling then fading.
    const len = ctx.sampleRate * 1.4;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 900;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.16, ctx.currentTime + 0.25);
    g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 1.4);
    src.connect(filter);
    filter.connect(g);
    g.connect(ctx.destination);
    src.start();
  }

  click() {
    this.tone(660, 0.05, 'triangle', 0.08);
  }
}
