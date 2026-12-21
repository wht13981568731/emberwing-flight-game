// Procedural sound with WebAudio: a piston-engine drone that follows throttle and speed,
// wind rush, ring chimes pitched by centre accuracy, pickup arpeggio, balloon thump, stall
// horn, landing touchdown and crash. No audio files; everything is synthesised. Sound starts
// on the first user gesture (browser policy) and M mutes it.

export class GameAudio {
  constructor() {
    this.ctx = null; this.muted = false;
    this.engine = null; this.wind = null;
  }

  ensure() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = this.ctx = new AC();
    this.master = ctx.createGain(); this.master.gain.value = 0.55;
    this.master.connect(ctx.destination);
    // Engine: two detuned saws through a lowpass, gain follows throttle.
    const engGain = ctx.createGain(); engGain.gain.value = 0;
    const engFilter = ctx.createBiquadFilter();
    engFilter.type = 'lowpass'; engFilter.frequency.value = 420;
    const o1 = ctx.createOscillator(); o1.type = 'sawtooth'; o1.frequency.value = 62;
    const o2 = ctx.createOscillator(); o2.type = 'square'; o2.frequency.value = 31;
    o1.connect(engFilter); o2.connect(engFilter);
    engFilter.connect(engGain); engGain.connect(this.master);
    o1.start(); o2.start();
    this.engine = { o1, o2, gain: engGain, filter: engFilter };
    // Wind: filtered noise, gain follows airspeed.
    const len = ctx.sampleRate * 2;
    const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    const noise = ctx.createBufferSource(); noise.buffer = buffer; noise.loop = true;
    const windFilter = ctx.createBiquadFilter();
    windFilter.type = 'bandpass'; windFilter.frequency.value = 700; windFilter.Q.value = 0.6;
    const windGain = ctx.createGain(); windGain.gain.value = 0;
    noise.connect(windFilter); windFilter.connect(windGain); windGain.connect(this.master);
    noise.start();
    this.wind = { gain: windGain, filter: windFilter };
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this.master) this.master.gain.value = this.muted ? 0 : 0.55;
    return this.muted;
  }

  /** Per-frame engine and wind update from flight state. */
  update(s, flying) {
    if (!this.ctx || !this.engine) return;
    const t = this.ctx.currentTime;
    const rpm = flying ? 0.35 + s.throttle * 0.65 + (s.boost ? 0.18 : 0) : 0;
    this.engine.o1.frequency.setTargetAtTime(48 + rpm * 74, t, 0.08);
    this.engine.o2.frequency.setTargetAtTime(24 + rpm * 37, t, 0.08);
    this.engine.filter.frequency.setTargetAtTime(300 + rpm * 620, t, 0.1);
    this.engine.gain.gain.setTargetAtTime(flying && s.fuel > 0 ? 0.05 + rpm * 0.075 : 0, t, 0.12);
    this.wind.gain.gain.setTargetAtTime(flying ? clamp01((s.speed - 26) / 90) * 0.14 : 0, t, 0.15);
    this.wind.filter.frequency.setTargetAtTime(500 + s.speed * 9, t, 0.15);
  }

  tone(freq, dur, type = 'sine', gain = 0.16, slideTo = null, delay = 0) {
    if (!this.ctx) return;
    const ctx = this.ctx, t = ctx.currentTime + delay;
    const osc = ctx.createOscillator(), g = ctx.createGain();
    osc.type = type; osc.frequency.setValueAtTime(freq, t);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(g); g.connect(this.master);
    osc.start(t); osc.stop(t + dur + 0.02);
  }

  ring(centre) {
    const base = 660 + centre * 440;
    this.tone(base, 0.34, 'sine', 0.2);
    this.tone(base * 1.5, 0.42, 'sine', 0.14, null, 0.07);
    if (centre > 0.72) this.tone(base * 2, 0.55, 'triangle', 0.16, null, 0.14);
  }
  pickup() { [523, 659, 784, 1047].forEach((f, i) => this.tone(f, 0.22, 'triangle', 0.15, null, i * 0.06)); }
  hit() { this.tone(120, 0.3, 'sawtooth', 0.22, 55); this.tone(70, 0.4, 'sine', 0.26, 40); }
  stall() { this.tone(880, 0.16, 'square', 0.07); this.tone(880, 0.16, 'square', 0.07, null, 0.2); }
  fuelOut() { this.tone(392, 0.5, 'triangle', 0.16, 196); }
  landed(grade) {
    this.tone(90, 0.25, 'sine', 0.24, 55);
    const notes = grade === 'S' ? [523, 659, 784, 1047, 1319] : [523, 659, 784];
    notes.forEach((f, i) => this.tone(f, 0.4, 'triangle', 0.16, null, 0.18 + i * 0.11));
  }
  crash() {
    this.tone(64, 0.9, 'sawtooth', 0.3, 30);
    this.tone(48, 1.1, 'sine', 0.34, 26);
  }
}

function clamp01(v) { return Math.max(0, Math.min(1, v)); }
