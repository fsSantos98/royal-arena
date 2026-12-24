/**
 * Royal Ludo Arena — Efeitos sonoros sintetizados via Web Audio API (zero assets externos).
 */

const STORAGE_KEY = 'ludo_sound_muted_v1';
const MUSIC_KEY = 'ludo_music_enabled_v1';

class SoundEngine {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.musicEnabled = false;
    this.musicTimer = null;
    this.chordIndex = 0;
    this.musicGain = null;
    try {
      this.muted = localStorage.getItem(STORAGE_KEY) === '1';
      this.musicEnabled = localStorage.getItem(MUSIC_KEY) === '1';
    } catch {
      this.muted = false;
      this.musicEnabled = false;
    }
  }

  ensureContext() {
    if (this.muted) return null;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  toggleMute() {
    this.muted = !this.muted;
    try {
      localStorage.setItem(STORAGE_KEY, this.muted ? '1' : '0');
    } catch {
      // Ignore storage failure
    }
    if (this.muted) {
      this.stopMusicLoop();
    } else if (this.musicEnabled) {
      this.startMusicLoop();
    }
    return this.muted;
  }

  toggleMusic() {
    this.musicEnabled = !this.musicEnabled;
    try {
      localStorage.setItem(MUSIC_KEY, this.musicEnabled ? '1' : '0');
    } catch {
      // Ignore storage failure
    }
    if (this.musicEnabled && !this.muted) {
      this.startMusicLoop();
    } else {
      this.stopMusicLoop();
    }
    return this.musicEnabled;
  }

  startMusicLoop() {
    if (this.musicTimer || this.muted || !this.musicEnabled) return;
    const ctx = this.ensureContext();
    if (!ctx) return;

    if (!this.musicGain) {
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 680;
      filter.Q.value = 0.7;

      const gain = ctx.createGain();
      gain.gain.value = 0.055;
      filter.connect(gain);
      gain.connect(ctx.destination);
      this.musicFilter = filter;
      this.musicGain = gain;
    }

    // Warm jazzy Lo-Fi chord progression: Fmaj7 -> Em7 -> Dm7 -> Cmaj7
    const chords = [
      [174.61, 220.0, 261.63, 329.63],
      [164.81, 196.0, 246.94, 293.66],
      [146.83, 174.61, 220.0, 261.63],
      [130.81, 164.81, 196.0, 246.94],
    ];
    const melodies = [523.25, 493.88, 440.0, 392.0, 440.0, 523.25, 587.33, 493.88];

    const playBar = () => {
      if (this.muted || !this.musicEnabled || !this.ctx || !this.musicFilter) return;
      const now = this.ctx.currentTime;
      const chord = chords[this.chordIndex % chords.length];
      chord.forEach((freq, idx) => {
        const osc = this.ctx.createOscillator();
        const env = this.ctx.createGain();
        osc.type = idx === 0 ? 'sine' : 'triangle';
        osc.frequency.setValueAtTime(freq, now + idx * 0.03);
        env.gain.setValueAtTime(0.0001, now);
        env.gain.linearRampToValueAtTime(idx === 0 ? 0.55 : 0.28, now + 0.14);
        env.gain.exponentialRampToValueAtTime(0.0001, now + 2.75);
        osc.connect(env);
        env.connect(this.musicFilter);
        osc.start(now + idx * 0.03);
        osc.stop(now + 2.85);
      });

      // Soft Rhodes sparkle note
      const note = melodies[(this.chordIndex * 2) % melodies.length];
      const mOsc = this.ctx.createOscillator();
      const mEnv = this.ctx.createGain();
      mOsc.type = 'sine';
      mOsc.frequency.setValueAtTime(note, now + 1.15);
      mEnv.gain.setValueAtTime(0.0001, now + 1.15);
      mEnv.gain.linearRampToValueAtTime(0.22, now + 1.2);
      mEnv.gain.exponentialRampToValueAtTime(0.0001, now + 2.35);
      mOsc.connect(mEnv);
      mEnv.connect(this.musicFilter);
      mOsc.start(now + 1.15);
      mOsc.stop(now + 2.45);

      this.chordIndex += 1;
    };

    playBar();
    this.musicTimer = setInterval(playBar, 2800);
  }

  stopMusicLoop() {
    if (this.musicTimer) {
      clearInterval(this.musicTimer);
      this.musicTimer = null;
    }
  }

  playTone(freq, duration = 0.08, type = 'sine', volume = 0.09, delay = 0, endFreq = null) {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (endFreq !== null) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), now + duration);
    }
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(volume, now + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  playDiceRoll() {
    for (let i = 0; i < 6; i++) {
      this.playTone(220 + Math.random() * 190, 0.045, 'triangle', 0.06, i * 0.045, 130);
    }
  }

  playDiceLand(value) {
    if (value === 6) {
      this.playTone(523.25, 0.12, 'triangle', 0.1, 0);
      this.playTone(659.25, 0.14, 'triangle', 0.1, 0.07);
      this.playTone(783.99, 0.18, 'sine', 0.11, 0.14);
    } else {
      this.playTone(280 + value * 28, 0.07, 'sine', 0.06, 0, 180);
    }
  }

  playHop(stepIdx = 0) {
    const pitch = 320 + Math.min(stepIdx, 8) * 32;
    this.playTone(pitch, 0.055, 'sine', 0.085, 0, pitch * 1.18);
  }

  playCapture() {
    this.playTone(240, 0.11, 'sawtooth', 0.09, 0, 95);
    this.playTone(170, 0.18, 'triangle', 0.12, 0.06, 65);
    this.playTone(520, 0.1, 'sine', 0.07, 0.1, 760);
  }

  playSafe() {
    this.playTone(587.33, 0.12, 'sine', 0.07, 0);
    this.playTone(880, 0.18, 'sine', 0.06, 0.06);
  }

  playPowerUp(type = '') {
    if (type === 'BOOST_2') {
      this.playPowerBoost();
    } else if (type === 'SHIELD') {
      this.playPowerShield();
    } else if (type === 'EXTRA_ROLL') {
      this.playPowerExtraRoll();
    } else {
      [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
        this.playTone(f, 0.14, 'triangle', 0.085, i * 0.055);
      });
    }
  }

  playPowerBoost() {
    // Rising turbo whoosh
    this.playTone(300, 0.22, 'sawtooth', 0.055, 0, 960);
    this.playTone(523.25, 0.14, 'triangle', 0.09, 0.05, 1046.5);
    this.playTone(1318.5, 0.18, 'sine', 0.07, 0.14);
  }

  playPowerShield() {
    // Crystalline protective chime
    this.playTone(440, 0.22, 'sine', 0.085, 0);
    this.playTone(659.25, 0.26, 'sine', 0.075, 0.06);
    this.playTone(880, 0.34, 'triangle', 0.06, 0.11);
  }

  playPowerExtraRoll() {
    // Bouncy upbeat double-ding
    this.playTone(587.33, 0.1, 'triangle', 0.09, 0);
    this.playTone(783.99, 0.12, 'triangle', 0.095, 0.07);
    this.playTone(1046.5, 0.14, 'sine', 0.09, 0.14);
    this.playTone(1174.66, 0.22, 'sine', 0.085, 0.2);
  }

  playFinish() {
    [523.25, 659.25, 783.99, 1046.5, 1318.5].forEach((f, i) => {
      this.playTone(f, 0.18, 'triangle', 0.09, i * 0.07);
    });
  }

  playWin() {
    const melody = [523.25, 659.25, 783.99, 659.25, 1046.5];
    const times = [0, 0.11, 0.22, 0.34, 0.48];
    melody.forEach((f, i) => {
      this.playTone(f, i === 4 ? 0.55 : 0.16, 'triangle', 0.11, times[i]);
    });
  }

  playSkip() {
    this.playTone(260, 0.12, 'sine', 0.06, 0, 175);
  }
}

export const sound = new SoundEngine();
