import { clamp } from '../utils/math.js';

/**
 * Fixed-timestep Canvas rendering loop with animation lifecycle,
 * interpolation alpha, visibility handling, resize forwarding,
 * error boundary, and optional SceneManager / GameStateMachine integration.
 */
export class GameEngine {
  constructor(options = {}) {
    this.canvasManager = options.canvasManager ?? null;
    this.sceneManager = options.sceneManager ?? null;
    this.stateMachine = options.stateMachine ?? null;
    this.input = options.input ?? null;
    this.scene = options.scene ?? null;

    this.fixedStepSeconds = options.fixedStepSeconds ?? 1 / 60;
    this.maxDeltaSeconds = options.maxDeltaSeconds ?? 0.05;
    this.maxSubSteps = options.maxSubSteps ?? 5;
    this.autoPauseOnHide = options.autoPauseOnHide ?? false;

    this.onStateChange = options.onStateChange ?? null;
    this.onVisibilityChange = options.onVisibilityChange ?? null;
    this.onError = options.onError ?? null;

    this.doc = options.document ?? globalThis.document ?? null;
    this.raf =
      options.requestAnimationFrame ??
      ((cb) => globalThis.requestAnimationFrame(cb));
    this.caf =
      options.cancelAnimationFrame ??
      ((id) => globalThis.cancelAnimationFrame(id));
    this.now = options.now ?? (() => globalThis.performance.now());

    this.running = false;
    this.paused = false;
    this.hidden = this.doc?.visibilityState === 'hidden';
    this.elapsed = 0;
    this.fps = 0;
    this.frameTimeMs = 0;
    this.frameCount = 0;
    this.alpha = 0;

    this._rafId = null;
    this._lastTimestamp = null;
    this._accumulator = 0;
    this._fpsFrames = 0;
    this._fpsElapsed = 0;
    this._disposed = false;

    this._tick = this._tick.bind(this);
    this._handleVisibilityChange = this._onVisibilityChange.bind(this);

    if (this.doc?.addEventListener) {
      this.doc.addEventListener('visibilitychange', this._handleVisibilityChange);
    }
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

  handleResize(view) {
    if (this.sceneManager) {
      this.sceneManager.onResize(view);
    } else if (this.scene && typeof this.scene.onResize === 'function') {
      this.scene.onResize(view);
    }
  }

  getState() {
    return {
      running: this.running,
      paused: this.paused,
      hidden: this.hidden,
      elapsed: this.elapsed,
      fps: this.fps,
      frameTimeMs: this.frameTimeMs,
      frameCount: this.frameCount,
      fixedStep: this.fixedStepSeconds,
      alpha: this.alpha,
      gameState: this.stateMachine ? this.stateMachine.getState() : null,
    };
  }

  _emitState() {
    if (typeof this.onStateChange === 'function') {
      this.onStateChange(this.getState());
    }
  }

  _onVisibilityChange() {
    this.hidden = this.doc?.visibilityState === 'hidden';

    if (this.hidden) {
      this._accumulator = 0;
      this.input?.clear?.();
      if (this.autoPauseOnHide && !this.paused) {
        this.pause();
      }
    } else {
      // Reset timestamp so returning to the tab produces no giant delta spike.
      this._lastTimestamp = this.now();
    }

    if (typeof this.onVisibilityChange === 'function') {
      this.onVisibilityChange({ hidden: this.hidden, state: this.getState() });
    }
  }

  start() {
    if (this._disposed || this.running) return;
    this.running = true;
    this._lastTimestamp = this.now();
    this._accumulator = 0;
    this._fpsFrames = 0;
    this._fpsElapsed = 0;

    if (!this.sceneManager && this.scene && typeof this.scene.onEnter === 'function') {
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
    this.alpha = 0;

    if (this.sceneManager) {
      this.sceneManager.onPause();
    } else if (this.scene && typeof this.scene.onPause === 'function') {
      this.scene.onPause();
    }
    this._emitState();
  }

  resume() {
    if (!this.paused) return;
    this.paused = false;
    this._lastTimestamp = this.now();

    if (this.sceneManager) {
      this.sceneManager.onResume();
    } else if (this.scene && typeof this.scene.onResume === 'function') {
      this.scene.onResume();
    }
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

  /**
   * Executes one simulation update & render pass deterministically (useful for tests).
   */
  step(deltaSeconds = this.fixedStepSeconds) {
    const clampedDelta = clamp(deltaSeconds, 0, this.maxDeltaSeconds);
    this._advanceSimulation(clampedDelta);
    this._renderFrame();
    this.frameCount += 1;
  }

  _advanceSimulation(clampedDelta) {
    this.stateMachine?.update(clampedDelta);

    if (this.paused || this.hidden) {
      this.alpha = 0;
      return;
    }

    this._accumulator += clampedDelta;
    let steps = 0;

    while (this._accumulator >= this.fixedStepSeconds && steps < this.maxSubSteps) {
      const stateSnapshot = this.getState();
      if (this.sceneManager) {
        this.sceneManager.update(this.fixedStepSeconds, stateSnapshot);
      } else if (this.scene && typeof this.scene.update === 'function') {
        this.scene.update(this.fixedStepSeconds, stateSnapshot);
      }

      this.input?.flushEdges?.();
      this.elapsed += this.fixedStepSeconds;
      this._accumulator -= this.fixedStepSeconds;
      steps += 1;
    }

    // Discard excess backlog if maxSubSteps was hit to avoid spiral of death.
    if (steps === this.maxSubSteps && this._accumulator >= this.fixedStepSeconds) {
      this._accumulator = this._accumulator % this.fixedStepSeconds;
    }

    this.alpha = clamp(this._accumulator / this.fixedStepSeconds, 0, 1);
  }

  _renderFrame() {
    if (!this.canvasManager) return;
    const view = this.canvasManager.beginFrame();
    const stateSnapshot = this.getState();

    if (this.sceneManager) {
      this.sceneManager.render(this.canvasManager.ctx, view, stateSnapshot);
    } else if (this.scene && typeof this.scene.render === 'function') {
      this.scene.render(this.canvasManager.ctx, view, stateSnapshot);
    }
  }

  _tick(timestamp) {
    if (!this.running) return;

    try {
      const current = typeof timestamp === 'number' ? timestamp : this.now();
      const rawDeltaMs = this._lastTimestamp === null ? 0 : Math.max(0, current - this._lastTimestamp);
      const rawDelta = rawDeltaMs / 1000;
      this._lastTimestamp = current;
      this.frameTimeMs = rawDeltaMs;

      const clampedDelta = clamp(rawDelta, 0, this.maxDeltaSeconds);

      this._fpsFrames += 1;
      this._fpsElapsed += rawDelta;
      if (this._fpsElapsed >= 0.5) {
        this.fps = Math.round(this._fpsFrames / this._fpsElapsed);
        this._fpsFrames = 0;
        this._fpsElapsed = 0;
      }

      this._advanceSimulation(clampedDelta);
      if (!this.hidden) {
        this._renderFrame();
      }
      this.frameCount += 1;

      this._rafId = this.raf(this._tick);
    } catch (error) {
      this.stop();
      if (typeof this.onError === 'function') {
        this.onError(error);
      } else {
        throw error;
      }
    }
  }

  destroy() {
    if (this._disposed) return;
    this._disposed = true;
    this.stop();
    if (this.doc?.removeEventListener) {
      this.doc.removeEventListener('visibilitychange', this._handleVisibilityChange);
    }
    this.onStateChange = null;
    this.onVisibilityChange = null;
    this.onError = null;
  }
}
