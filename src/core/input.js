const PREVENT_DEFAULT_KEYS = new Set([
  'ArrowUp',
  'ArrowDown',
  'ArrowLeft',
  'ArrowRight',
  'Space',
]);

/**
 * Tracks keyboard and pointer state for gameplay scenes.
 */
export class InputManager {
  constructor(target, options = {}) {
    this.target = target;
    this.mapPointer = options.mapPointer ?? ((x, y) => ({ x, y }));
    this.onActionKey = options.onActionKey ?? null;
    this.onPointerAction = options.onPointerAction ?? null;

    this.keysDown = new Set();
    this.pointer = {
      active: false,
      down: false,
      x: 0,
      y: 0,
    };

    this.handleKeyDown = this._onKeyDown.bind(this);
    this.handleKeyUp = this._onKeyUp.bind(this);
    this.handleBlur = this._onBlur.bind(this);
    this.handlePointerDown = this._onPointerDown.bind(this);
    this.handlePointerMove = this._onPointerMove.bind(this);
    this.handlePointerUp = this._onPointerUp.bind(this);

    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('blur', this.handleBlur);
    this.target.addEventListener('pointerdown', this.handlePointerDown);
    this.target.addEventListener('pointermove', this.handlePointerMove);
    window.addEventListener('pointerup', this.handlePointerUp);
    window.addEventListener('pointercancel', this.handlePointerUp);
  }

  _onKeyDown(event) {
    if (PREVENT_DEFAULT_KEYS.has(event.code) && document.activeElement?.tagName !== 'BUTTON') {
      event.preventDefault();
    }

    const wasDown = this.keysDown.has(event.code);
    this.keysDown.add(event.code);

    if (!wasDown && typeof this.onActionKey === 'function') {
      this.onActionKey(event.code, event);
    }
  }

  _onKeyUp(event) {
    this.keysDown.delete(event.code);
  }

  _onBlur() {
    this.keysDown.clear();
    this.pointer.down = false;
  }

  _updatePointer(event) {
    const point = this.mapPointer(event.clientX, event.clientY);
    this.pointer.active = true;
    this.pointer.x = point.x;
    this.pointer.y = point.y;
    return point;
  }

  _onPointerDown(event) {
    if (typeof this.target.focus === 'function') {
      this.target.focus({ preventScroll: true });
    }
    this.pointer.down = true;
    const point = this._updatePointer(event);
    if (typeof this.onPointerAction === 'function') {
      this.onPointerAction(point);
    }
  }

  _onPointerMove(event) {
    const point = this._updatePointer(event);
    if (this.pointer.down && typeof this.onPointerAction === 'function') {
      this.onPointerAction(point);
    }
  }

  _onPointerUp() {
    this.pointer.down = false;
  }

  isKeyDown(code) {
    return this.keysDown.has(code);
  }

  /**
   * Returns a normalized 2D movement vector from WASD and Arrow keys.
   */
  getMovementVector() {
    let x = 0;
    let y = 0;

    if (this.isKeyDown('KeyA') || this.isKeyDown('ArrowLeft')) x -= 1;
    if (this.isKeyDown('KeyD') || this.isKeyDown('ArrowRight')) x += 1;
    if (this.isKeyDown('KeyW') || this.isKeyDown('ArrowUp')) y -= 1;
    if (this.isKeyDown('KeyS') || this.isKeyDown('ArrowDown')) y += 1;

    const length = Math.hypot(x, y);
    if (length > 0) {
      x /= length;
      y /= length;
    }

    return { x, y };
  }

  dispose() {
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('blur', this.handleBlur);
    this.target.removeEventListener('pointerdown', this.handlePointerDown);
    this.target.removeEventListener('pointermove', this.handlePointerMove);
    window.removeEventListener('pointerup', this.handlePointerUp);
    window.removeEventListener('pointercancel', this.handlePointerUp);
  }
}
