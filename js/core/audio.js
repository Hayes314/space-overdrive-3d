// Procedural WebAudio sound design — zero asset files.
export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.volume = 0.7;
    this.muted = false;
    this.noiseBuf = null;
    this.engineNodes = null;
    this.last = {};
  }

  init() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = this.volume;
    this.master.gain.value = this.muted ? 0 : this.volume;
    const comp = this.ctx.createDynamicsCompressor();
    comp.threshold.value = -18;
    comp.knee.value = 18;
    comp.ratio.value = 6;
    this.master.connect(comp).connect(this.ctx.destination);
    this.noiseBuf = this._makeNoise(2);
    this._startEngine();
  }

  setVolume(v) {
    this.volume = v;
    if (this.master) this.master.gain.value = this.muted ? 0 : v;
  }

  setMuted(m) {
    this.muted = m;
    if (this.master) this.master.gain.value = m ? 0 : this.volume;
  }

  _makeNoise(seconds) {
    const len = Math.floor(this.ctx.sampleRate * seconds);
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    return buf;
  }

  _canPlay(name, minGap) {
    const now = this.ctx.currentTime;
    if (this.last[name] && now - this.last[name] < minGap) return false;
    this.last[name] = now;
    return true;
  }

  _tone({ type = 'sine', freq = 440, freqEnd = freq, dur = 0.1, gain = 0.1, pan = 0, delay = 0 }) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    const p = this.ctx.createStereoPanner ? this.ctx.createStereoPanner() : null;
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(g);
    if (p) {
      p.pan.value = pan;
      g.connect(p).connect(this.master);
    } else g.connect(this.master);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }

  _noise({ dur = 0.3, gain = 0.2, freq = 800, q = 1, type = 'lowpass', pan = 0, sweep = 0 }) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const f = this.ctx.createBiquadFilter();
    f.type = type;
    f.frequency.setValueAtTime(freq, t);
    if (sweep) f.frequency.exponentialRampToValueAtTime(Math.max(40, sweep), t + dur);
    f.Q.value = q;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    const p = this.ctx.createStereoPanner ? this.ctx.createStereoPanner() : null;
    src.connect(f).connect(g);
    if (p) {
      p.pan.value = pan;
      g.connect(p).connect(this.master);
    } else g.connect(this.master);
    src.start(t);
    src.stop(t + dur + 0.02);
  }

  trackPan(worldPos, camera) {
    if (!camera || !worldPos) return 0;
    const v = worldPos.clone().project(camera);
    return Math.max(-0.9, Math.min(0.9, v.x));
  }

  laser(pan = 0) {
    if (!this.ctx) return;
    this._tone({ type: 'square', freq: 1250, freqEnd: 260, dur: 0.09, gain: 0.045, pan });
    this._tone({ type: 'sawtooth', freq: 620, freqEnd: 140, dur: 0.11, gain: 0.025, pan });
  }

  enemyShot(pan = 0) {
    if (!this.ctx) return;
    this._tone({ type: 'triangle', freq: 420, freqEnd: 170, dur: 0.16, gain: 0.03, pan });
  }

  hit() {
    if (!this.ctx || !this._canPlay('hit', 0.03)) return;
    this._tone({ type: 'square', freq: 1700, freqEnd: 900, dur: 0.035, gain: 0.02 });
    this._noise({ dur: 0.06, gain: 0.03, freq: 3200, type: 'highpass' });
  }

  explode(big = false, pan = 0) {
    if (!this.ctx) return;
    const dur = big ? 0.95 : 0.34;
    this._noise({ dur, gain: big ? 0.34 : 0.14, freq: big ? 900 : 1400, sweep: 60, type: 'lowpass', pan });
    this._tone({ type: 'sine', freq: big ? 90 : 150, freqEnd: 35, dur: dur * 0.9, gain: big ? 0.3 : 0.12, pan });
    if (big) this._noise({ dur: 1.4, gain: 0.2, freq: 300, sweep: 40, type: 'lowpass', pan, delay: 0.15 });
  }

  pickup() {
    if (!this.ctx || !this._canPlay('pickup', 0.045)) return;
    this._tone({ type: 'sine', freq: 880, freqEnd: 1320, dur: 0.07, gain: 0.035 });
  }

  repair() {
    if (!this.ctx) return;
    [523, 659, 784].forEach((f, i) => this._tone({ type: 'sine', freq: f, dur: 0.18, gain: 0.05, delay: i * 0.06 }));
  }

  levelUp() {
    if (!this.ctx) return;
    [440, 554, 659, 880].forEach((f, i) =>
      this._tone({ type: 'triangle', freq: f, dur: 0.5, gain: 0.07, delay: i * 0.07 })
    );
  }

  alarm() {
    if (!this.ctx) return;
    for (let i = 0; i < 3; i++) {
      this._tone({ type: 'sawtooth', freq: 520, freqEnd: 300, dur: 0.24, gain: 0.06, delay: i * 0.32 });
      this._tone({ type: 'square', freq: 260, freqEnd: 150, dur: 0.24, gain: 0.03, delay: i * 0.32 });
    }
  }

  damage() {
    if (!this.ctx || !this._canPlay('damage', 0.12)) return;
    this._tone({ type: 'sine', freq: 160, freqEnd: 50, dur: 0.28, gain: 0.18 });
    this._noise({ dur: 0.18, gain: 0.1, freq: 500, type: 'lowpass' });
  }

  uiClick() {
    if (!this.ctx) return;
    this._tone({ type: 'square', freq: 900, freqEnd: 1100, dur: 0.03, gain: 0.02 });
  }

  _startEngine() {
    if (!this.ctx) return;
    const osc = this.ctx.createOscillator();
    const osc2 = this.ctx.createOscillator();
    const filter = this.ctx.createBiquadFilter();
    const gain = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc2.type = 'triangle';
    osc.frequency.value = 48;
    osc2.frequency.value = 72;
    filter.type = 'lowpass';
    filter.frequency.value = 260;
    filter.Q.value = 4;
    gain.gain.value = 0.0;
    osc.connect(filter);
    osc2.connect(filter);
    filter.connect(gain).connect(this.master);
    osc.start();
    osc2.start();
    this.engineNodes = { osc, osc2, filter, gain };
  }

  /** speed01: 0..1, boost: 0..1 */
  setEngine(speed01, boosting) {
    if (!this.engineNodes || !this.ctx) return;
    const t = this.ctx.currentTime;
    const n = this.engineNodes;
    n.osc.frequency.setTargetAtTime(42 + speed01 * 46 + boosting * 18, t, 0.15);
    n.osc2.frequency.setTargetAtTime(66 + speed01 * 60, t, 0.15);
    n.filter.frequency.setTargetAtTime(180 + speed01 * 520 + boosting * 300, t, 0.2);
    n.gain.gain.setTargetAtTime(0.02 + speed01 * 0.05 + boosting * 0.03, t, 0.25);
  }

  stopEngine() {
    if (!this.engineNodes) return;
    this.engineNodes.gain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.2);
  }
}
