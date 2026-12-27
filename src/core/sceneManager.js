import { clamp } from '../utils/math.js';

function easeInOutCubic(t) {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

/**
 * Manages registered scenes, lifecycle hooks, resize forwarding,
 * and animated canvas transitions ('fade', 'iris', 'parchment').
 */
export class SceneManager {
  constructor(options = {}) {
    this.scenes = new Map();
    this.currentName = null;
    this.currentScene = null;
    this.transition = null;
    this.onTransitionStart = options.onTransitionStart ?? null;
    this.onTransitionMidpoint = options.onTransitionMidpoint ?? null;
    this.onTransitionComplete = options.onTransitionComplete ?? null;
    this._lastView = null;
  }

  register(name, scene) {
    if (!name || typeof name !== 'string') {
      throw new TypeError('Scene name must be a non-empty string.');
    }
    if (!scene || typeof scene !== 'object') {
      throw new TypeError(`Scene "${name}" must be an object.`);
    }
    this.scenes.set(name, scene);
    return this;
  }

  has(name) {
    return this.scenes.has(name);
  }

  getActiveName() {
    return this.currentName;
  }

  getActiveScene() {
    return this.currentScene;
  }

  isTransitioning() {
    return this.transition !== null;
  }

  _activate(name, context = null, data = null) {
    const nextScene = this.scenes.get(name);
    if (!nextScene) {
      throw new RangeError(`Scene "${name}" is not registered.`);
    }

    const prevName = this.currentName;
    const prevScene = this.currentScene;

    if (prevScene && typeof prevScene.onExit === 'function') {
      prevScene.onExit({ nextScene: name, state: context, data });
    }

    this.currentName = name;
    this.currentScene = nextScene;

    if (this._lastView && typeof nextScene.onResize === 'function') {
      nextScene.onResize(this._lastView);
    }

    if (typeof nextScene.onEnter === 'function') {
      nextScene.onEnter({ previousScene: prevName, state: context, data });
    }
  }

  /**
   * Switches to a scene immediately or using an animated canvas transition.
   */
  transitionTo(name, options = {}) {
    if (!this.scenes.has(name)) {
      throw new RangeError(`Scene "${name}" is not registered.`);
    }

    const duration = Math.max(0, options.duration ?? 0.55);
    const type = options.type ?? 'fade';
    const data = options.data ?? null;
    const context = options.context ?? null;

    if (duration === 0 || !this.currentScene) {
      this.transition = null;
      this._activate(name, context, data);
      if (typeof this.onTransitionComplete === 'function') {
        this.onTransitionComplete({ to: name, data });
      }
      return;
    }

    // If a transition is already running, ignore duplicate targeting of the same scene.
    if (this.transition && this.transition.targetName === name) {
      return;
    }

    this.transition = {
      type,
      targetName: name,
      duration,
      elapsed: 0,
      swapped: false,
      data,
      context,
      color: options.color ?? '#0b111d',
      accentColor: options.accentColor ?? '#dfb768',
    };

    if (typeof this.onTransitionStart === 'function') {
      this.onTransitionStart({ from: this.currentName, to: name, type, duration, data });
    }
  }

  onResize(view) {
    this._lastView = view;
    if (this.currentScene && typeof this.currentScene.onResize === 'function') {
      this.currentScene.onResize(view);
    }
  }

  onPause() {
    if (this.currentScene && typeof this.currentScene.onPause === 'function') {
      this.currentScene.onPause();
    }
  }

  onResume() {
    if (this.currentScene && typeof this.currentScene.onResume === 'function') {
      this.currentScene.onResume();
    }
  }

  update(dt, state) {
    if (this.transition) {
      const tr = this.transition;
      tr.elapsed += dt;
      const progress = clamp(tr.elapsed / tr.duration, 0, 1);

      if (!tr.swapped && progress >= 0.5) {
        tr.swapped = true;
        const from = this.currentName;
        this._activate(tr.targetName, state ?? tr.context, tr.data);
        if (typeof this.onTransitionMidpoint === 'function') {
          this.onTransitionMidpoint({ from, to: tr.targetName, data: tr.data });
        }
      }

      if (progress >= 1) {
        const completed = tr;
        this.transition = null;
        if (typeof this.onTransitionComplete === 'function') {
          this.onTransitionComplete({ to: completed.targetName, data: completed.data });
        }
      }
    }

    if (this.currentScene && typeof this.currentScene.update === 'function') {
      this.currentScene.update(dt, state);
    }
  }

  render(ctx, view, state) {
    if (this.currentScene && typeof this.currentScene.render === 'function') {
      this.currentScene.render(ctx, view, state);
    }

    if (this.transition) {
      this._renderTransitionOverlay(ctx, view, this.transition);
    }
  }

  _renderTransitionOverlay(ctx, view, tr) {
    const progress = clamp(tr.elapsed / tr.duration, 0, 1);
    // Cover peaks at 1.0 exactly at the midpoint (0.5).
    const linearCover = progress < 0.5 ? progress * 2 : (1 - progress) * 2;
    const cover = easeInOutCubic(linearCover);
    const w = view.cssWidth;
    const h = view.cssHeight;

    ctx.save();
    if (tr.type === 'iris') {
      const cx = w * 0.5;
      const cy = h * 0.5;
      const maxRadius = Math.hypot(cx, cy) + 24;
      const openRadius = Math.max(0, maxRadius * (1 - cover));

      // Fill outer vignette using even-odd clipping path so it works with zero offscreen canvas.
      ctx.fillStyle = tr.color;
      ctx.beginPath();
      ctx.rect(0, 0, w, h);
      if (openRadius > 0.5) {
        ctx.arc(cx, cy, openRadius, 0, Math.PI * 2, true);
      }
      ctx.fill('evenodd');

      if (openRadius > 6 && openRadius < maxRadius - 4) {
        ctx.strokeStyle = tr.accentColor;
        ctx.globalAlpha = 0.72 * (1 - Math.abs(cover - 0.5) * 0.6);
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(cx, cy, openRadius, 0, Math.PI * 2);
        ctx.stroke();
      }
    } else if (tr.type === 'parchment') {
      const grad = ctx.createRadialGradient(
        w * 0.5,
        h * 0.5,
        Math.min(w, h) * 0.05,
        w * 0.5,
        h * 0.5,
        Math.max(w, h) * 0.8
      );
      grad.addColorStop(0, '#3a2b1c');
      grad.addColorStop(1, tr.color);
      ctx.globalAlpha = cover;
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);
    } else {
      ctx.globalAlpha = cover;
      ctx.fillStyle = tr.color;
      ctx.fillRect(0, 0, w, h);
    }
    ctx.restore();
  }

  dispose() {
    if (this.currentScene && typeof this.currentScene.onExit === 'function') {
      this.currentScene.onExit({ nextScene: null, state: null, data: { dispose: true } });
    }
    this.scenes.clear();
    this.currentName = null;
    this.currentScene = null;
    this.transition = null;
  }
}
