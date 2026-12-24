/**
 * Royal Ludo Arena — Efeitos sonoros sintetizados via Web Audio API (zero assets externos).
 */

const STORAGE_KEY = 'ludo_sound_muted_v1';

class SoundEngine {
  constructor() {
    this.ctx = null;
    this.muted = false;
    try {
      this.muted = localStorage.getItem(STORAGE_KEY) === '1';
    } catch {
      this.muted = false;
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
    return this.muted;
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

  playPowerUp() {
    [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
      this.playTone(f, 0.14, 'triangle', 0.085, i * 0.055);
    });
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
