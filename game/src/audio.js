// Glacier Rescue — all sound is synthesised with WebAudio: a puttering
// piston engine, slipstream wind, ring chimes, pod thumps and warnings.
// No audio files, no network. Starts on the first key press (browser rule).

export class RescueAudio {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.engineOsc = null;
    this.engineGain = null;
    this.windGain = null;
    this.windFilter = null;
  }

  ensure() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = this.ctx = new AC();
    this.master = ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.8;
    this.master.connect(ctx.destination);

    // Engine: two detuned saws through a lowpass, pitch follows throttle.
    this.engineGain = ctx.createGain(); this.engineGain.gain.value = 0;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 420;
    this.engineOsc = [];
    for (const detune of [0, 7, -5]) {
      const o = ctx.createOscillator();
      o.type = detune === 0 ? 'sawtooth' : 'square';
      o.frequency.value = 62; o.detune.value = detune * 6;
      o.connect(lp); o.start(); this.engineOsc.push(o);
    }
    lp.connect(this.engineGain); this.engineGain.connect(this.master);

    // Wind: looped noise through a bandpass that opens with airspeed.
    const len = ctx.sampleRate * 2;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) { // pinkish noise
      const white = Math.random() * 2 - 1;
      last = last * 0.94 + white * 0.06;
      data[i] = last * 3.2;
    }
    const src = ctx.createBufferSource(); src.buffer = buf; src.loop = true;
    this.windFilter = ctx.createBiquadFilter();
    this.windFilter.type = 'bandpass'; this.windFilter.frequency.value = 600; this.windFilter.Q.value = 0.6;
    this.windGain = ctx.createGain(); this.windGain.gain.value = 0;
    src.connect(this.windFilter); this.windFilter.connect(this.windGain);
    this.windGain.connect(this.master);
    src.start();
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this.master) this.master.gain.value = this.muted ? 0 : 0.8;
    return this.muted;
  }

  // Called every frame with the flight state; smooths toward its targets.
  update(f, flying) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const rpm = flying ? 48 + f.throttle * 74 + (f.boost ? 16 : 0) : 0;
    for (const o of this.engineOsc) o.frequency.setTargetAtTime(rpm, t, 0.08);
    this.engineGain.gain.setTargetAtTime(flying ? 0.05 + f.throttle * 0.075 : 0, t, 0.12);
    this.windGain.gain.setTargetAtTime(flying ? Math.min(0.16, f.speed / 620) : 0, t, 0.15);
    this.windFilter.frequency.setTargetAtTime(380 + f.speed * 9, t, 0.2);
  }

  blip(freq, dur = 0.16, type = 'sine', gain = 0.16, when = 0, slideTo = null) {
    if (!this.ctx) return;
    const ctx = this.ctx, t0 = ctx.currentTime + when;
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, t0);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
    g.gain.setValueAtTime(0, t0);
    g.gain.linearRampToValueAtTime(gain, t0 + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g); g.connect(this.master);
    o.start(t0); o.stop(t0 + dur + 0.05);
  }

  ring(centred) {
    this.blip(880, 0.22, 'sine', 0.18);
    this.blip(1318, 0.3, 'sine', 0.14, 0.07);
    if (centred) this.blip(1760, 0.42, 'triangle', 0.16, 0.14);
  }
  missed() { this.blip(330, 0.28, 'triangle', 0.1, 0, 220); }
  podDrop() { this.blip(520, 0.5, 'sine', 0.07, 0, 180); }
  podHit() { this.blip(196, 0.2, 'sine', 0.22); this.blip(784, 0.34, 'triangle', 0.15, 0.09); this.blip(1046, 0.4, 'triangle', 0.13, 0.18); }
  stall() { this.blip(1174, 0.12, 'square', 0.045); }
  scrape() { this.blip(140, 0.35, 'sawtooth', 0.14, 0, 70); }
  crash() {
    this.blip(90, 0.8, 'sawtooth', 0.26, 0, 38);
    this.blip(55, 1.1, 'sine', 0.3, 0.02, 30);
  }
  landed(grade) {
    const notes = grade === 'S' || grade === 'A' ? [523, 659, 784, 1046] : [440, 554, 659];
    notes.forEach((n, i) => this.blip(n, 0.4, 'triangle', 0.15, i * 0.11));
  }
  click() { this.blip(660, 0.07, 'triangle', 0.08); }
}
