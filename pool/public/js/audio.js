/**
 * Royal Sinuca 3D — Áudio procedural realista (Web Audio API, zero arquivos externos).
 */

class PoolAudio {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.lastHitTime = 0;
    this.lastRailTime = 0;
  }

  unlock() {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) this.ctx = new AudioCtx();
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  setMuted(flag) {
    this.muted = Boolean(flag);
  }

  toggleMute() {
    this.muted = !this.muted;
    return this.muted;
  }

  _ready() {
    if (this.muted || !this.ctx || this.ctx.state !== 'running') return false;
    return true;
  }

  _createNoiseBuffer(duration = 0.08) {
    const len = Math.max(1, Math.floor(this.ctx.sampleRate * duration));
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (len * 0.25));
    }
    return buf;
  }

  playCueStrike(power01 = 0.5) {
    if (!this._ready()) return;
    const now = this.ctx.currentTime;
    const p = Math.max(0.15, Math.min(1, power01));

    // Toque de couro com giz
    const noise = this.ctx.createBufferSource();
    noise.buffer = this._createNoiseBuffer(0.055);
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(1400 + p * 1200, now);
    bp.Q.value = 1.6;
    const nGain = this.ctx.createGain();
    nGain.gain.setValueAtTime(0.28 * p, now);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.055);
    noise.connect(bp).connect(nGain).connect(this.ctx.destination);
    noise.start(now);

    // Ressonância amadeirada do taco
    const osc = this.ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(290 + p * 160, now);
    osc.frequency.exponentialRampToValueAtTime(95, now + 0.085);
    const oGain = this.ctx.createGain();
    oGain.gain.setValueAtTime(0.24 * p, now);
    oGain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
    osc.connect(oGain).connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.095);
  }

  playBallHit(speed = 1.2) {
    if (!this._ready()) return;
    const now = this.ctx.currentTime;
    if (now - this.lastHitTime < 0.018) return;
    this.lastHitTime = now;

    const s = Math.max(0.08, Math.min(1, speed / 4.2));

    // Clique fenólico nítido
    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    const baseFreq = 2400 + Math.random() * 520 + s * 600;
    osc.frequency.setValueAtTime(baseFreq, now);
    osc.frequency.exponentialRampToValueAtTime(baseFreq * 0.42, now + 0.028);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.22 * s, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.032);
    osc.connect(g).connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.036);

    // Harmônico curto
    const noise = this.ctx.createBufferSource();
    noise.buffer = this._createNoiseBuffer(0.018);
    const hp = this.ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 1800;
    const ng = this.ctx.createGain();
    ng.gain.setValueAtTime(0.14 * s, now);
    ng.gain.exponentialRampToValueAtTime(0.001, now + 0.018);
    noise.connect(hp).connect(ng).connect(this.ctx.destination);
    noise.start(now);
  }

  playRailHit(speed = 1.0) {
    if (!this._ready()) return;
    const now = this.ctx.currentTime;
    if (now - this.lastRailTime < 0.04) return;
    this.lastRailTime = now;

    const s = Math.max(0.08, Math.min(1, speed / 3.5));
    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(145 + s * 55, now);
    osc.frequency.exponentialRampToValueAtTime(52, now + 0.09);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.22 * s, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.1);
    osc.connect(g).connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.11);
  }

  playPocketDrop() {
    if (!this._ready()) return;
    const now = this.ctx.currentTime;

    // Batida oca na borda de couro
    const osc = this.ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(185, now);
    osc.frequency.exponentialRampToValueAtTime(62, now + 0.18);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.28, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.2);
    osc.connect(g).connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.22);

    // Pequeno clique atrasado (bola caindo no cesto)
    const osc2 = this.ctx.createOscillator();
    osc2.type = 'sine';
    osc2.frequency.setValueAtTime(340, now + 0.085);
    osc2.frequency.exponentialRampToValueAtTime(120, now + 0.17);
    const g2 = this.ctx.createGain();
    g2.gain.setValueAtTime(0.14, now + 0.085);
    g2.gain.exponentialRampToValueAtTime(0.001, now + 0.19);
    osc2.connect(g2).connect(this.ctx.destination);
    osc2.start(now + 0.085);
    osc2.stop(now + 0.21);
  }

  playFoul() {
    if (!this._ready()) return;
    const now = this.ctx.currentTime;
    const freqs = [220, 174.6];
    freqs.forEach((f, idx) => {
      const osc = this.ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(f, now + idx * 0.12);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.12, now + idx * 0.12);
      g.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.12 + 0.24);
      osc.connect(g).connect(this.ctx.destination);
      osc.start(now + idx * 0.12);
      osc.stop(now + idx * 0.12 + 0.26);
    });
  }

  playWin() {
    if (!this._ready()) return;
    const now = this.ctx.currentTime;
    const notes = [261.63, 329.63, 392.0, 493.88, 587.33];
    notes.forEach((f, idx) => {
      const t = now + idx * 0.08;
      const osc = this.ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f, t);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.11, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.55);
      osc.connect(g).connect(this.ctx.destination);
      osc.start(t);
      osc.stop(t + 0.58);
    });
  }
}

export const poolAudio = new PoolAudio();
