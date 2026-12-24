/**
 * Royal Checkers Arena — Web Audio API Procedural Sound Synthesizer & Synthwave/Lo-Fi Loop
 * Zero external audio assets required.
 */

class SoundEngine {
  constructor() {
    this.ctx = null;
    this.muted = typeof localStorage !== 'undefined' && localStorage.getItem('rka_muted') === 'true';
    this.musicEnabled = typeof localStorage !== 'undefined' && localStorage.getItem('rka_music') === 'true';
    this.musicTimer = null;
    this.musicStep = 0;
  }

  _ensureContext() {
    if (this.muted) return null;
    if (!this.ctx && typeof window !== 'undefined') {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  setMuted(muted) {
    this.muted = Boolean(muted);
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem('rka_muted', String(this.muted));
    }
    if (this.muted) {
      this._stopMusicTimer();
    } else if (this.musicEnabled) {
      this.startMusic();
    }
    return this.muted;
  }

  toggleMute() {
    return this.setMuted(!this.muted);
  }

  toggleMusic() {
    this.musicEnabled = !this.musicEnabled;
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem('rka_music', String(this.musicEnabled));
    }
    if (this.musicEnabled && !this.muted) {
      this.startMusic();
    } else {
      this._stopMusicTimer();
    }
    return this.musicEnabled;
  }

  startMusic() {
    if (this.muted || !this.musicEnabled || this.musicTimer) return;
    const ctx = this._ensureContext();
    if (!ctx) return;

    const chords = [
      [220.0, 261.63, 329.63, 392.0, 493.88], // Am9
      [174.61, 220.0, 261.63, 329.63, 392.0], // Fmaj9
      [130.81, 196.0, 246.94, 293.66, 329.63], // Cmaj9
      [196.0, 246.94, 293.66, 329.63, 440.0], // G6
    ];

    const playStep = () => {
      if (this.muted || !this.musicEnabled) {
        this._stopMusicTimer();
        return;
      }
      const c = this._ensureContext();
      if (!c) return;

      const chordIdx = Math.floor(this.musicStep / 4) % chords.length;
      const beatInBar = this.musicStep % 4;
      const chord = chords[chordIdx];

      if (beatInBar === 0) {
        this._playMusicNote(chord[0] / 2, 'sawtooth', 1.85, 0.03, 400);
        this._playMusicNote(chord[1], 'triangle', 1.6, 0.018, 680);
        this._playMusicNote(chord[2], 'triangle', 1.6, 0.016, 680);
      }

      const arpNote = chord[(this.musicStep + chordIdx) % chord.length];
      this._playMusicNote(arpNote, 'sine', 0.42, 0.022, 1200);
      this.musicStep += 1;
    };

    playStep();
    this.musicTimer = setInterval(playStep, 520);
  }

  _stopMusicTimer() {
    if (this.musicTimer) {
      clearInterval(this.musicTimer);
      this.musicTimer = null;
    }
  }

  _playMusicNote(freq, type, duration, gain, cutoff = 800) {
    const ctx = this._ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const vol = ctx.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(cutoff, now);

    vol.gain.setValueAtTime(0.0005, now);
    vol.gain.linearRampToValueAtTime(gain, now + 0.04);
    vol.gain.exponentialRampToValueAtTime(0.0005, now + duration);

    osc.connect(filter);
    filter.connect(vol);
    vol.connect(ctx.destination);

    osc.start(now);
    osc.stop(now + duration + 0.03);
  }

  _playTone({ freq = 220, endFreq = null, type = 'sine', duration = 0.08, gain = 0.18, delay = 0, cutoff = null }) {
    const ctx = this._ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const vol = ctx.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (endFreq !== null) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + duration);
    }

    vol.gain.setValueAtTime(0.001, now);
    vol.gain.linearRampToValueAtTime(gain, now + 0.007);
    vol.gain.exponentialRampToValueAtTime(0.0008, now + duration);

    if (cutoff) {
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(cutoff, now);
      osc.connect(filter);
      filter.connect(vol);
    } else {
      osc.connect(vol);
    }

    vol.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  playMove() {
    this._playTone({ freq: 210, endFreq: 95, type: 'triangle', duration: 0.06, gain: 0.22, cutoff: 1400 });
  }

  playStep() {
    this._playTone({ freq: 340, endFreq: 210, type: 'sine', duration: 0.05, gain: 0.14 });
  }

  playCapture() {
    this._playTone({ freq: 360, endFreq: 105, type: 'sawtooth', duration: 0.085, gain: 0.16, cutoff: 1800 });
    this._playTone({ freq: 165, endFreq: 68, type: 'triangle', duration: 0.095, gain: 0.22, delay: 0.015 });
  }

  playChainCapture(count = 2) {
    const steps = Math.min(5, Math.max(2, count));
    for (let i = 0; i < steps; i++) {
      const base = 260 + i * 75;
      this._playTone({
        freq: base,
        endFreq: base * 0.55,
        type: 'triangle',
        duration: 0.075,
        gain: 0.19,
        delay: i * 0.075,
      });
    }
  }

  playKing() {
    const notes = [440, 554.37, 659.25, 880];
    notes.forEach((n, idx) => {
      this._playTone({ freq: n, type: 'sine', duration: 0.16, gain: 0.14, delay: idx * 0.055 });
    });
  }

  playHint() {
    this._playTone({ freq: 587.33, endFreq: 880, type: 'sine', duration: 0.12, gain: 0.12 });
  }

  playIllegal() {
    this._playTone({ freq: 145, endFreq: 105, type: 'square', duration: 0.09, gain: 0.08, cutoff: 600 });
  }

  playTick() {
    this._playTone({ freq: 980, endFreq: 720, type: 'sine', duration: 0.03, gain: 0.07 });
  }

  playVictory() {
    const chord = [523.25, 659.25, 783.99, 1046.5];
    chord.forEach((n, idx) => {
      this._playTone({ freq: n, type: 'triangle', duration: 0.26, gain: 0.15, delay: idx * 0.085 });
    });
  }

  playDefeat() {
    const notes = [392.0, 349.23, 311.13, 261.63];
    notes.forEach((n, idx) => {
      this._playTone({ freq: n, type: 'sawtooth', duration: 0.22, gain: 0.08, delay: idx * 0.1, cutoff: 900 });
    });
  }

  playGameOver(isWin = true) {
    if (isWin) {
      this.playVictory();
    } else {
      this.playDefeat();
    }
  }

  playForMove(move) {
    if (!move) {
      this.playMove();
      return;
    }
    const capCount = Array.isArray(move.captures) ? move.captures.length : 0;
    if (capCount > 1) {
      this.playChainCapture(capCount);
    } else if (capCount === 1) {
      this.playCapture();
    } else {
      this.playMove();
    }
    if (move.promoted) {
      setTimeout(() => this.playKing(), capCount > 1 ? 180 : 70);
    }
  }
}

export const sound = new SoundEngine();
