const PREVENT_DEFAULT_KEYS = new Set([
  'ArrowUp',
  'ArrowDown',
  'ArrowLeft',
  'ArrowRight',
  'Space',
]);

export const DEFAULT_BINDINGS = Object.freeze({
  moveUp: Object.freeze(['KeyW', 'ArrowUp']),
  moveDown: Object.freeze(['KeyS', 'ArrowDown']),
  moveLeft: Object.freeze(['KeyA', 'ArrowLeft']),
  moveRight: Object.freeze(['KeyD', 'ArrowRight']),
  pause: Object.freeze(['KeyP', 'Space']),
  confirm: Object.freeze(['Enter']),
  cancel: Object.freeze(['Escape']),
  mute: Object.freeze(['KeyM']),
  restart: Object.freeze(['KeyR']),
});

/**
 * Tracks keyboard, semantic actions, edge-triggered presses, and multi-touch-safe
 * pointer state with clean focus/visibility reset and disposal.
 */
export class InputManager {
  constructor(target, options = {}) {
    this.target = target;
    this.win = options.window ?? globalThis;
    this.doc = options.document ?? globalThis.document ?? null;
    this.mapPointer = options.mapPointer ?? ((x, y) => ({ x, y }));
    this.bindings = options.bindings ?? DEFAULT_BINDINGS;
    this.onActionKey = options.onActionKey ?? null;
    this.onPointerAction = options.onPointerAction ?? null;

    this.enabled = options.enabled ?? true;
    this.keysDown = new Set();
    this.keysPressed = new Set();
    this.keysReleased = new Set();

    this._activePointerId = null;
    this.pointer = {
      active: false,
      down: false,
      justPressed: false,
      justReleased: false,
      x: 0,
      y: 0,
      dx: 0,
      dy: 0,
      pointerType: 'mouse',
    };

    this.handleKeyDown = this._onKeyDown.bind(this);
    this.handleKeyUp = this._onKeyUp.bind(this);
    this.handleBlur = this.clear.bind(this);
    this.handleVisibilityChange = this._onVisibilityChange.bind(this);
    this.handlePointerDown = this._onPointerDown.bind(this);
    this.handlePointerMove = this._onPointerMove.bind(this);
    this.handlePointerUp = this._onPointerUp.bind(this);

    this.win.addEventListener?.('keydown', this.handleKeyDown);
    this.win.addEventListener?.('keyup', this.handleKeyUp);
    this.win.addEventListener?.('blur', this.handleBlur);
    this.doc?.addEventListener?.('visibilitychange', this.handleVisibilityChange);
    this.target.addEventListener('pointerdown', this.handlePointerDown);
    this.win.addEventListener?.('pointermove', this.handlePointerMove);
    this.win.addEventListener?.('pointerup', this.handlePointerUp);
    this.win.addEventListener?.('pointercancel', this.handlePointerUp);
  }

  setEnabled(enabled) {
    this.enabled = Boolean(enabled);
    if (!this.enabled) {
      this.keysDown.clear();
      this.keysPressed.clear();
      this.keysReleased.clear();
      this.pointer.down = false;
      this.pointer.justPressed = false;
      this.pointer.justReleased = false;
      this._activePointerId = null;
    }
  }

  setMapPointer(mapper) {
    if (typeof mapper === 'function') {
      this.mapPointer = mapper;
    }
  }

  clear() {
    this.keysDown.clear();
    this.keysPressed.clear();
    this.keysReleased.clear();
    this.pointer.down = false;
    this.pointer.justPressed = false;
    this.pointer.justReleased = false;
    this.pointer.dx = 0;
    this.pointer.dy = 0;
    this._activePointerId = null;
  }

  /**
   * Clears one-shot edge triggers after a simulation tick completes.
   */
  flushEdges() {
    this.keysPressed.clear();
    this.keysReleased.clear();
    this.pointer.justPressed = false;
    this.pointer.justReleased = false;
    this.pointer.dx = 0;
    this.pointer.dy = 0;
  }

  _onVisibilityChange() {
    if (this.doc?.visibilityState === 'hidden') {
      this.clear();
    }
  }

  _onKeyDown(event) {
    const tagName = this.doc?.activeElement?.tagName;
    if (PREVENT_DEFAULT_KEYS.has(event.code) && tagName !== 'BUTTON' && tagName !== 'INPUT') {
      event.preventDefault?.();
    }

    const wasDown = this.keysDown.has(event.code);
    if (this.enabled) {
      this.keysDown.add(event.code);
      if (!wasDown) {
        this.keysPressed.add(event.code);
      }
    }

    if (!wasDown && typeof this.onActionKey === 'function') {
      this.onActionKey(event.code, event);
    }
  }

  _onKeyUp(event) {
    if (this.keysDown.delete(event.code)) {
      this.keysReleased.add(event.code);
    }
  }

  _updatePointer(event) {
    const point = this.mapPointer(event.clientX, event.clientY);
    if (this.pointer.active) {
      this.pointer.dx += point.x - this.pointer.x;
      this.pointer.dy += point.y - this.pointer.y;
    }
    this.pointer.active = true;
    this.pointer.x = point.x;
    this.pointer.y = point.y;
    this.pointer.pointerType = event.pointerType || 'mouse';
    return point;
  }

  _onPointerDown(event) {
    const pointerId = event.pointerId ?? 0;
    if (this._activePointerId !== null && this._activePointerId !== pointerId) {
      return;
    }
    this._activePointerId = pointerId;

    if (typeof this.target.focus === 'function') {
      this.target.focus({ preventScroll: true });
    }

    const point = this._updatePointer(event);
    if (!this.enabled) return;

    this.pointer.down = true;
    this.pointer.justPressed = true;
    if (typeof this.onPointerAction === 'function') {
      this.onPointerAction(point, { phase: 'down', pointerType: this.pointer.pointerType });
    }
  }

  _onPointerMove(event) {
    const pointerId = event.pointerId ?? 0;
    const isTracked = this._activePointerId === null || this._activePointerId === pointerId;
    if (!isTracked) return;

    const point = this._updatePointer(event);
    if (this.enabled && this.pointer.down && typeof this.onPointerAction === 'function') {
      this.onPointerAction(point, { phase: 'move', pointerType: this.pointer.pointerType });
    }
  }

  _onPointerUp(event) {
    const pointerId = event.pointerId ?? 0;
    if (this._activePointerId !== null && this._activePointerId !== pointerId) {
      return;
    }
    this._activePointerId = null;
    if (this.pointer.down) {
      this.pointer.down = false;
      this.pointer.justReleased = true;
    }
  }

  isKeyDown(code) {
    return this.enabled && this.keysDown.has(code);
  }

  wasKeyPressed(code) {
    return this.enabled && this.keysPressed.has(code);
  }

  wasKeyReleased(code) {
    return this.enabled && this.keysReleased.has(code);
  }

  isActionDown(action) {
    const codes = this.bindings[action];
    if (!codes || !this.enabled) return false;
    return codes.some((code) => this.keysDown.has(code));
  }

  wasActionPressed(action) {
    const codes = this.bindings[action];
    if (!codes || !this.enabled) return false;
    return codes.some((code) => this.keysPressed.has(code));
  }

  /**
   * Returns a normalized 2D movement vector from configured movement bindings.
   */
  getMovementVector() {
    if (!this.enabled) {
      return { x: 0, y: 0 };
    }

    let x = 0;
    let y = 0;
    if (this.isActionDown('moveLeft')) x -= 1;
    if (this.isActionDown('moveRight')) x += 1;
    if (this.isActionDown('moveUp')) y -= 1;
    if (this.isActionDown('moveDown')) y += 1;

    const length = Math.hypot(x, y);
    if (length > 0) {
      x /= length;
      y /= length;
    }

    return { x, y };
  }

  dispose() {
    this.win.removeEventListener?.('keydown', this.handleKeyDown);
    this.win.removeEventListener?.('keyup', this.handleKeyUp);
    this.win.removeEventListener?.('blur', this.handleBlur);
    this.doc?.removeEventListener?.('visibilitychange', this.handleVisibilityChange);
    this.target.removeEventListener('pointerdown', this.handlePointerDown);
    this.win.removeEventListener?.('pointermove', this.handlePointerMove);
    this.win.removeEventListener?.('pointerup', this.handlePointerUp);
    this.win.removeEventListener?.('pointercancel', this.handlePointerUp);
    this.clear();
  }
}
