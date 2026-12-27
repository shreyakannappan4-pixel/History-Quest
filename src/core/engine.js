import { clamp } from '../utils/math.js';

/**
 * Fixed-timestep game loop runner with pause/resume and delta clamping.
 */
export class GameEngine {
  constructor(options = {}) {
    this.canvasManager = options.canvasManager ?? null;
    this.scene = options.scene ?? null;
    this.fixedStepSeconds = options.fixedStepSeconds ?? 1 / 60;
    this.maxDeltaSeconds = options.maxDeltaSeconds ?? 0.05;
    this.onStateChange = options.onStateChange ?? null;

    this.raf =
      options.requestAnimationFrame ??
      ((cb) => globalThis.requestAnimationFrame(cb));
    this.caf =
      options.cancelAnimationFrame ??
      ((id) => globalThis.cancelAnimationFrame(id));
    this.now = options.now ?? (() => globalThis.performance.now());

    this.running = false;
    this.paused = false;
    this.elapsed = 0;
    this.fps = 0;

    this._rafId = null;
    this._lastTimestamp = null;
    this._accumulator = 0;
    this._fpsFrames = 0;
    this._fpsElapsed = 0;

    this._tick = this._tick.bind(this);
  }

  setScene(scene) {
    if (this.scene && typeof this.scene.onExit === 'function') {
      this.scene.onExit();
    }
    this.scene = scene;
    if (this.scene && typeof this.scene.onEnter === 'function') {
      this.scene.onEnter(this.getState());
    }
  }

  getState() {
    return {
      running: this.running,
      paused: this.paused,
      elapsed: this.elapsed,
      fps: this.fps,
    };
  }

  _emitState() {
    if (typeof this.onStateChange === 'function') {
      this.onStateChange(this.getState());
    }
  }

  start() {
    if (this.running) return;
    this.running = true;
    this._lastTimestamp = this.now();
    this._accumulator = 0;
    this._fpsFrames = 0;
    this._fpsElapsed = 0;

    if (this.scene && typeof this.scene.onEnter === 'function') {
      this.scene.onEnter(this.getState());
    }

    this._emitState();
    this._rafId = this.raf(this._tick);
  }

  stop() {
    if (!this.running) return;
    this.running = false;
    if (this._rafId !== null) {
      this.caf(this._rafId);
      this._rafId = null;
    }
    this._emitState();
  }

  pause() {
    if (this.paused) return;
    this.paused = true;
    this._accumulator = 0;
    this._emitState();
  }

  resume() {
    if (!this.paused) return;
    this.paused = false;
    this._lastTimestamp = this.now();
    this._emitState();
  }

  togglePause() {
    if (this.paused) {
      this.resume();
    } else {
      this.pause();
    }
    return this.paused;
  }

  _tick(timestamp) {
    if (!this.running) return;

    const current = typeof timestamp === 'number' ? timestamp : this.now();
    const rawDelta =
      this._lastTimestamp === null ? 0 : (current - this._lastTimestamp) / 1000;
    this._lastTimestamp = current;

    const clampedDelta = clamp(rawDelta, 0, this.maxDeltaSeconds);

    this._fpsFrames += 1;
    this._fpsElapsed += Math.max(rawDelta, 0);
    if (this._fpsElapsed >= 0.5) {
      this.fps = Math.round(this._fpsFrames / this._fpsElapsed);
      this._fpsFrames = 0;
      this._fpsElapsed = 0;
    }

    if (!this.paused) {
      this._accumulator += clampedDelta;
      while (this._accumulator >= this.fixedStepSeconds) {
        if (this.scene && typeof this.scene.update === 'function') {
          this.scene.update(this.fixedStepSeconds, this.getState());
        }
        this.elapsed += this.fixedStepSeconds;
        this._accumulator -= this.fixedStepSeconds;
      }
    }

    if (this.canvasManager && this.scene && typeof this.scene.render === 'function') {
      const view = this.canvasManager.beginFrame();
      this.scene.render(this.canvasManager.ctx, view, this.getState());
    }

    this._rafId = this.raf(this._tick);
  }
}
