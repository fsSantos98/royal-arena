/**
 * Royal Chess Arena — Web Audio API Sound Synthesizer
 * Zero external audio dependencies. Generates crisp, low-latency game audio.
 */

class SoundEngine {
  constructor() {
    this.ctx = null;
    this.muted = localStorage.getItem('rca_muted') === 'true';
    this.musicEnabled = localStorage.getItem('rca_music') === 'true';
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
      localStorage.setItem('rca_muted', String(this.muted));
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
      localStorage.setItem('rca_music', String(this.musicEnabled));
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

      // Soft Synthwave/Lo-Fi pad on beat 0
      if (beatInBar === 0) {
        this._playMusicNote(chord[0] / 2, 'sawtooth', 1.85, 0.032, 420);
        this._playMusicNote(chord[1], 'triangle', 1.6, 0.02, 700);
        this._playMusicNote(chord[2], 'triangle', 1.6, 0.018, 700);
      }

      // Gentle arpeggio pluck
      const arpNote = chord[(this.musicStep + chordIdx) % chord.length];
      this._playMusicNote(arpNote, 'sine', 0.42, 0.024, 1200);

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

  _playTone({ freq = 220, endFreq = null, type = 'sine', duration = 0.08, gain = 0.18, delay = 0 }) {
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
    vol.gain.linearRampToValueAtTime(gain, now + 0.008);
    vol.gain.exponentialRampToValueAtTime(0.0008, now + duration);

    osc.connect(vol);
    vol.connect(ctx.destination);

    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  playMove() {
    this._playTone({ freq: 185, endFreq: 95, type: 'triangle', duration: 0.065, gain: 0.22 });
  }

  playCapture() {
    this._playTone({ freq: 340, endFreq: 110, type: 'sawtooth', duration: 0.08, gain: 0.16 });
    this._playTone({ freq: 150, endFreq: 65, type: 'triangle', duration: 0.09, gain: 0.22, delay: 0.01 });
  }

  playCastle() {
    this._playTone({ freq: 190, endFreq: 100, type: 'triangle', duration: 0.06, gain: 0.2, delay: 0 });
    this._playTone({ freq: 230, endFreq: 120, type: 'triangle', duration: 0.065, gain: 0.2, delay: 0.085 });
  }

  playCheck() {
    this._playTone({ freq: 620, endFreq: 880, type: 'sine', duration: 0.14, gain: 0.16 });
    this._playTone({ freq: 930, endFreq: 620, type: 'triangle', duration: 0.18, gain: 0.12, delay: 0.05 });
  }

  playPromote() {
    const notes = [440, 554.37, 659.25, 880];
    notes.forEach((n, idx) => {
      this._playTone({ freq: n, type: 'sine', duration: 0.13, gain: 0.14, delay: idx * 0.055 });
    });
  }

  playIllegal() {
    this._playTone({ freq: 140, endFreq: 110, type: 'square', duration: 0.09, gain: 0.08 });
  }

  playTick() {
    this._playTone({ freq: 980, endFreq: 720, type: 'sine', duration: 0.03, gain: 0.07 });
  }

  playVictory() {
    const chord = [523.25, 659.25, 783.99, 1046.5];
    chord.forEach((n, idx) => {
      this._playTone({ freq: n, type: 'triangle', duration: 0.26, gain: 0.15, delay: idx * 0.09 });
    });
  }

  playDefeat() {
    const notes = [392.0, 349.23, 311.13, 261.63];
    notes.forEach((n, idx) => {
      this._playTone({ freq: n, type: 'sawtooth', duration: 0.22, gain: 0.08, delay: idx * 0.11 });
    });
  }

  playGameOver(isWin = true) {
    if (isWin) {
      this.playVictory();
    } else {
      this.playDefeat();
    }
  }

  playForMove(lastMove, inCheck = false) {
    if (inCheck) {
      this.playCheck();
      return;
    }
    if (!lastMove) {
      this.playMove();
      return;
    }
    const flags = String(lastMove.flags || '');
    if (lastMove.promotion || flags.includes('promotion')) {
      this.playPromote();
    } else if (flags.includes('castle')) {
      this.playCastle();
    } else if (lastMove.captured || flags.includes('capture') || flags.includes('en_passant')) {
      this.playCapture();
    } else {
      this.playMove();
    }
  }
}

export const sound = new SoundEngine();
