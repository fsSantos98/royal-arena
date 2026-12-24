/**
 * Procedural Web Audio API synthesizer for poker sound effects.
 * Zero external audio files required.
 */
class SoundEngine {
  constructor() {
    this.ctx = null;
    this.muted = localStorage.getItem('royal_gto_muted') === 'true';
    this.musicEnabled = false;
    this._musicTimer = null;
    this._musicStep = 0;
  }

  _ensureContext() {
    if (this.muted) return null;
    if (typeof window === 'undefined') return null;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return null;

    if (!this.ctx) {
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  isMuted() {
    return this.muted;
  }

  setMuted(muted) {
    this.muted = Boolean(muted);
    localStorage.setItem('royal_gto_muted', String(this.muted));
    if (this.muted) {
      this._stopMusicLoop();
    } else if (this.musicEnabled) {
      this._startMusicLoop();
    }
  }

  toggleMute() {
    this.setMuted(!this.muted);
    return this.muted;
  }

  /**
   * Short filtered white-noise burst simulating a card sliding on felt.
   */
  playDeal() {
    const ctx = this._ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const duration = 0.055;
    const bufferSize = Math.floor(ctx.sampleRate * duration);
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = (Math.random() * 2 - 1) * (1 - i / bufferSize);
    }

    const noise = ctx.createBufferSource();
    noise.buffer = buffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(2100, now);
    filter.Q.setValueAtTime(1.4, now);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.18, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

    noise.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    noise.start(now);
  }

  /**
   * Crisp ascending burst for 3D card flip.
   */
  playFlip() {
    const ctx = this._ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = 'triangle';
    osc.frequency.setValueAtTime(320, now);
    osc.frequency.exponentialRampToValueAtTime(760, now + 0.07);

    gain.gain.setValueAtTime(0.1, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.08);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.085);
  }

  /**
   * 2-3 high-frequency metallic/ceramic clinks for poker chips.
   */
  playChips() {
    const ctx = this._ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const freqs = [2450, 3120, 3680];
    freqs.forEach((freq, idx) => {
      const start = now + idx * 0.032;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();

      osc.type = idx % 2 === 0 ? 'sine' : 'triangle';
      osc.frequency.setValueAtTime(freq, start);

      gain.gain.setValueAtTime(0.09, start);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.065);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.07);
    });
  }

  /**
   * Double low tap simulating a knock on the poker table (Check).
   */
  playCheck() {
    const ctx = this._ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    [0, 0.095].forEach((offset) => {
      const start = now + offset;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();

      osc.type = 'sine';
      osc.frequency.setValueAtTime(165, start);
      osc.frequency.exponentialRampToValueAtTime(75, start + 0.06);

      gain.gain.setValueAtTime(0.22, start);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.065);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.07);
    });
  }

  /**
   * Soft downward swoosh for Fold.
   */
  playFold() {
    const ctx = this._ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(310, now);
    osc.frequency.exponentialRampToValueAtTime(110, now + 0.12);

    gain.gain.setValueAtTime(0.09, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.13);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.14);
  }

  /**
   * Sub-bass impact + chip clinks for All-In.
   */
  playAllIn() {
    const ctx = this._ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(95, now);
    osc.frequency.exponentialRampToValueAtTime(38, now + 0.25);

    gain.gain.setValueAtTime(0.28, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.28);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.29);

    this.playChips();
  }

  /**
   * Pleasant arpeggiated major-7th chord (C5 - E5 - G5 - B5) for Win / Showdown.
   */
  playWin() {
    const ctx = this._ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const notes = [523.25, 659.25, 783.99, 987.77];
    notes.forEach((freq, idx) => {
      const start = now + idx * 0.08;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();

      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, start);

      gain.gain.setValueAtTime(0.001, start);
      gain.gain.linearRampToValueAtTime(0.12, start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.42);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.45);
    });
  }

  /**
   * Subtle soft ping to notify human turn.
   */
  playTurn() {
    const ctx = this._ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(880, now);

    gain.gain.setValueAtTime(0.05, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.15);
  }

  isMusicEnabled() {
    return this.musicEnabled;
  }

  toggleMusic() {
    this.musicEnabled = !this.musicEnabled;
    if (this.musicEnabled && !this.muted) {
      this._startMusicLoop();
    } else {
      this._stopMusicLoop();
    }
    return this.musicEnabled;
  }

  _startMusicLoop() {
    if (this._musicTimer) return;
    const ctx = this._ensureContext();
    if (!ctx) return;

    // Chill Synthwave / Lo-Fi chord & bass progression: Am7 -> Fmaj7 -> Cmaj7 -> G6
    const chords = [
      { bass: 110.0, notes: [220.0, 261.63, 329.63, 392.0] },
      { bass: 87.31, notes: [174.61, 220.0, 261.63, 329.63] },
      { bass: 130.81, notes: [261.63, 329.63, 392.0, 493.88] },
      { bass: 98.0, notes: [196.0, 246.94, 293.66, 329.63] }
    ];

    const tick = () => {
      if (!this.musicEnabled || this.muted) return;
      const c = this._ensureContext();
      if (!c) return;

      const step = this._musicStep % 16;
      const bar = Math.floor(step / 4);
      const beat = step % 4;
      const chord = chords[bar];
      const now = c.currentTime;

      // Warm filtered synthwave bass on every beat
      const bassOsc = c.createOscillator();
      const bassFilter = c.createBiquadFilter();
      const bassGain = c.createGain();
      bassOsc.type = 'sawtooth';
      bassOsc.frequency.setValueAtTime(beat === 2 ? chord.bass * 1.5 : chord.bass, now);
      bassFilter.type = 'lowpass';
      bassFilter.frequency.setValueAtTime(280, now);
      bassGain.gain.setValueAtTime(0.035, now);
      bassGain.gain.exponentialRampToValueAtTime(0.001, now + 0.36);
      bassOsc.connect(bassFilter);
      bassFilter.connect(bassGain);
      bassGain.connect(c.destination);
      bassOsc.start(now);
      bassOsc.stop(now + 0.38);

      // Soft lo-fi pad chord on beat 0
      if (beat === 0) {
        chord.notes.forEach((freq) => {
          const padOsc = c.createOscillator();
          const padGain = c.createGain();
          padOsc.type = 'triangle';
          padOsc.frequency.setValueAtTime(freq, now);
          padGain.gain.setValueAtTime(0.001, now);
          padGain.gain.linearRampToValueAtTime(0.016, now + 0.18);
          padGain.gain.exponentialRampToValueAtTime(0.001, now + 1.45);
          padOsc.connect(padGain);
          padGain.connect(c.destination);
          padOsc.start(now);
          padOsc.stop(now + 1.5);
        });
      }

      // Subtle arpeggio shimmer on off-beats
      if (beat === 1 || beat === 3) {
        const arpOsc = c.createOscillator();
        const arpGain = c.createGain();
        arpOsc.type = 'sine';
        const arpNote = chord.notes[(step + beat) % chord.notes.length] * 2;
        arpOsc.frequency.setValueAtTime(arpNote, now);
        arpGain.gain.setValueAtTime(0.012, now);
        arpGain.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
        arpOsc.connect(arpGain);
        arpGain.connect(c.destination);
        arpOsc.start(now);
        arpOsc.stop(now + 0.3);
      }

      this._musicStep += 1;
    };

    tick();
    this._musicTimer = setInterval(tick, 380);
  }

  _stopMusicLoop() {
    if (this._musicTimer) {
      clearInterval(this._musicTimer);
      this._musicTimer = null;
    }
  }
}

export const sound = new SoundEngine();
