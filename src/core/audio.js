import { CONFIG } from '../config.js';

function readStoredMute(storage, key) {
  try {
    return storage?.getItem(key) === 'true';
  } catch {
    return false;
  }
}

function writeStoredMute(storage, key, muted) {
  try {
    storage?.setItem(key, String(muted));
  } catch {
    // Ignore storage quota or privacy-mode errors.
  }
}

/**
 * Lightweight procedural Web Audio engine for UI feedback and gentle ambience.
 * Gracefully degrades when AudioContext is unavailable.
 */
export class AudioManager {
  constructor(options = {}) {
    this.storage =
      options.storage !== undefined ? options.storage : globalThis.localStorage ?? null;
    this.storageKey = options.storageKey ?? CONFIG.audioStorageKey;
    this.AudioContextCtor =
      options.AudioContextCtor ??
      globalThis.AudioContext ??
      globalThis.webkitAudioContext ??
      null;

    this.muted = readStoredMute(this.storage, this.storageKey);
    this.onChange = options.onChange ?? null;

    this._ctx = null;
    this._masterGain = null;
    this._ambientGain = null;
    this._ambientStarted = false;
    this._ambientNodes = [];
  }

  isMuted() {
    return this.muted;
  }

  isSupported() {
    return typeof this.AudioContextCtor === 'function';
  }

  unlock() {
    if (!this.isSupported()) return false;

    if (!this._ctx) {
      try {
        this._ctx = new this.AudioContextCtor();
        this._masterGain = this._ctx.createGain();
        this._masterGain.gain.value = this.muted ? 0 : 0.65;
        this._masterGain.connect(this._ctx.destination);
      } catch {
        this._ctx = null;
        return false;
      }
    }

    if (this._ctx.state === 'suspended' && typeof this._ctx.resume === 'function') {
      Promise.resolve(this._ctx.resume()).catch(() => {});
    }

    this._startAmbientIfNeeded();
    this._syncGain();
    return true;
  }

  setMuted(muted) {
    this.muted = Boolean(muted);
    writeStoredMute(this.storage, this.storageKey, this.muted);

    if (!this.muted) {
      this.unlock();
    } else {
      this._syncGain();
    }

    if (typeof this.onChange === 'function') {
      this.onChange(this.muted);
    }
    return this.muted;
  }

  toggleMute() {
    return this.setMuted(!this.muted);
  }

  _syncGain() {
    if (!this._ctx || !this._masterGain) return;
    const now = this._ctx.currentTime;
    const target = this.muted ? 0 : 0.65;
    if (typeof this._masterGain.gain.setTargetAtTime === 'function') {
      this._masterGain.gain.setTargetAtTime(target, now, 0.06);
    } else {
      this._masterGain.gain.value = target;
    }
  }

  _startAmbientIfNeeded() {
    if (this._ambientStarted || !this._ctx || !this._masterGain) return;
    this._ambientStarted = true;

    try {
      const ambientGain = this._ctx.createGain();
      ambientGain.gain.value = 0.0;
      ambientGain.connect(this._masterGain);
      this._ambientGain = ambientGain;

      // Soft historical open-fifth drone (D3 & A3) filtered warmly.
      const filter = this._ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 340;
      filter.Q.value = 0.8;
      filter.connect(ambientGain);

      const freqs = [146.83, 220.0];
      for (const freq of freqs) {
        const osc = this._ctx.createOscillator();
        const oscGain = this._ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.value = freq;
        oscGain.gain.value = 0.06;
        osc.connect(oscGain);
        oscGain.connect(filter);
        osc.start();
        this._ambientNodes.push(osc);
      }

      // Gentle breathing LFO modulating drone warmth.
      const lfo = this._ctx.createOscillator();
      const lfoGain = this._ctx.createGain();
      lfo.type = 'sine';
      lfo.frequency.value = 0.11;
      lfoGain.gain.value = 60;
      lfo.connect(lfoGain);
      lfoGain.connect(filter.frequency);
      lfo.start();
      this._ambientNodes.push(lfo);

      const now = this._ctx.currentTime;
      if (typeof ambientGain.gain.setTargetAtTime === 'function') {
        ambientGain.gain.setTargetAtTime(0.45, now, 1.2);
      } else {
        ambientGain.gain.value = 0.45;
      }
    } catch {
      this._ambientStarted = false;
    }
  }

  _playTone(freq, duration, options = {}) {
    if (this.muted || !this.unlock() || !this._ctx || !this._masterGain) return;

    const now = this._ctx.currentTime + (options.delay ?? 0);
    const osc = this._ctx.createOscillator();
    const gain = this._ctx.createGain();
    const type = options.type ?? 'sine';
    const peak = options.volume ?? 0.12;

    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (options.endFreq) {
      osc.frequency.exponentialRampToValueAtTime(options.endFreq, now + duration);
    }

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(peak, now + 0.014);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    osc.connect(gain);
    gain.connect(this._masterGain);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  playHover() {
    this._playTone(587.33, 0.075, { type: 'sine', volume: 0.045, endFreq: 659.25 });
  }

  playClick() {
    this._playTone(440, 0.12, { type: 'triangle', volume: 0.09, endFreq: 523.25 });
  }

  playStart() {
    this._playTone(293.66, 0.55, { type: 'triangle', volume: 0.12, delay: 0 });
    this._playTone(440.0, 0.62, { type: 'triangle', volume: 0.11, delay: 0.08 });
    this._playTone(587.33, 0.78, { type: 'sine', volume: 0.11, delay: 0.16 });
  }

  playSuccess() {
    this._playTone(523.25, 0.18, { type: 'triangle', volume: 0.1, delay: 0 });
    this._playTone(659.25, 0.28, { type: 'sine', volume: 0.1, delay: 0.07 });
  }

  playLevelUp() {
    this._playTone(392.0, 0.24, { type: 'triangle', volume: 0.1, delay: 0 });
    this._playTone(523.25, 0.26, { type: 'triangle', volume: 0.1, delay: 0.08 });
    this._playTone(659.25, 0.34, { type: 'sine', volume: 0.11, delay: 0.16 });
    this._playTone(783.99, 0.48, { type: 'sine', volume: 0.11, delay: 0.25 });
  }

  playMistake() {
    this._playTone(196.0, 0.24, { type: 'sawtooth', volume: 0.06, endFreq: 130.81 });
  }

  dispose() {
    for (const node of this._ambientNodes) {
      try {
        node.stop();
      } catch {
        // Ignore already-stopped oscillators.
      }
    }
    this._ambientNodes = [];
    this._ambientStarted = false;

    if (this._ctx && typeof this._ctx.close === 'function') {
      Promise.resolve(this._ctx.close()).catch(() => {});
    }
    this._ctx = null;
    this._masterGain = null;
    this._ambientGain = null;
  }
}
