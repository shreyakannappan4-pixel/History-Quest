import { clamp } from '../utils/math.js';

/**
 * Computes responsive high-DPI canvas dimensions, a letterboxed virtual-stage transform,
 * and the visible world-space bounds covering the full viewport.
 */
export function computeViewportLayout(
  containerWidth,
  containerHeight,
  virtualWidth,
  virtualHeight,
  devicePixelRatio = 1,
  maxDpr = 2
) {
  const cssWidth = Math.max(1, Math.round(containerWidth || 0));
  const cssHeight = Math.max(1, Math.round(containerHeight || 0));
  const safeVirtualW = Math.max(1, virtualWidth);
  const safeVirtualH = Math.max(1, virtualHeight);
  const dpr = clamp(
    Number.isFinite(devicePixelRatio) ? devicePixelRatio : 1,
    1,
    Math.max(1, maxDpr)
  );

  const scale = Math.min(cssWidth / safeVirtualW, cssHeight / safeVirtualH);
  const stageWidth = safeVirtualW * scale;
  const stageHeight = safeVirtualH * scale;
  const offsetX = (cssWidth - stageWidth) * 0.5;
  const offsetY = (cssHeight - stageHeight) * 0.5;

  const visibleLeft = offsetX === 0 ? 0 : -offsetX / scale;
  const visibleTop = offsetY === 0 ? 0 : -offsetY / scale;
  const visibleWidth = cssWidth / scale;
  const visibleHeight = cssHeight / scale;

  return {
    cssWidth,
    cssHeight,
    pixelWidth: Math.round(cssWidth * dpr),
    pixelHeight: Math.round(cssHeight * dpr),
    dpr,
    virtualWidth: safeVirtualW,
    virtualHeight: safeVirtualH,
    scale,
    offsetX,
    offsetY,
    visibleBounds: {
      left: visibleLeft,
      top: visibleTop,
      right: visibleLeft + visibleWidth,
      bottom: visibleTop + visibleHeight,
      width: visibleWidth,
      height: visibleHeight,
    },
  };
}

/**
 * Converts a CSS-space point inside the canvas to virtual stage coordinates.
 */
export function screenPointToWorld(x, y, layout) {
  return {
    x: (x - layout.offsetX) / layout.scale,
    y: (y - layout.offsetY) / layout.scale,
  };
}

/**
 * Converts a virtual stage coordinate back to CSS-space pixels inside the canvas.
 */
export function worldPointToScreen(x, y, layout) {
  return {
    x: x * layout.scale + layout.offsetX,
    y: y * layout.scale + layout.offsetY,
  };
}

/**
 * Manages a responsive, DPR-aware HTML5 2D canvas, dynamic DPR changes
 * (e.g., dragging between displays), and coordinate mapping.
 */
export class CanvasManager {
  constructor(canvas, options = {}) {
    if (!canvas) {
      throw new Error('CanvasManager requires a valid <canvas> element.');
    }

    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    if (!this.ctx) {
      throw new Error('Unable to acquire a 2D rendering context.');
    }

    this.win = options.window ?? globalThis;
    this.virtualWidth = options.virtualWidth ?? 1280;
    this.virtualHeight = options.virtualHeight ?? 720;
    this.maxDpr = options.maxDpr ?? 2;
    this.onResize = options.onResize ?? null;

    this.layout = computeViewportLayout(
      this.virtualWidth,
      this.virtualHeight,
      this.virtualWidth,
      this.virtualHeight,
      1,
      this.maxDpr
    );

    this.handleResize = this.resize.bind(this);
    this.resizeObserver = null;
    this._dprQuery = null;
    this._lastDpr = null;
    this._lastCssW = null;
    this._lastCssH = null;

    if (typeof ResizeObserver !== 'undefined' && this.canvas.parentElement) {
      this.resizeObserver = new ResizeObserver(this.handleResize);
      this.resizeObserver.observe(this.canvas.parentElement);
    }
    this.win.addEventListener?.('resize', this.handleResize);
    this.win.addEventListener?.('orientationchange', this.handleResize);

    this.resize(true);
  }

  _watchDprChange() {
    if (typeof this.win.matchMedia !== 'function') return;

    const currentDpr = this.win.devicePixelRatio || 1;
    if (this._dprQuery && this._lastWatchedDpr === currentDpr) {
      return;
    }

    if (this._dprQuery) {
      this._dprQuery.removeEventListener?.('change', this.handleResize);
      this._dprQuery = null;
    }

    this._lastWatchedDpr = currentDpr;
    const query = this.win.matchMedia(`(resolution: ${currentDpr}dppx)`);
    query?.addEventListener?.('change', this.handleResize);
    this._dprQuery = query ?? null;
  }

  resize(force = false) {
    const parent = this.canvas.parentElement;
    const width = parent ? parent.clientWidth : this.win.innerWidth;
    const height = parent ? parent.clientHeight : this.win.innerHeight;
    const rawDpr = this.win.devicePixelRatio || 1;

    this._watchDprChange();

    const nextLayout = computeViewportLayout(
      width,
      height,
      this.virtualWidth,
      this.virtualHeight,
      rawDpr,
      this.maxDpr
    );

    const changed =
      force === true ||
      this._lastCssW !== nextLayout.cssWidth ||
      this._lastCssH !== nextLayout.cssHeight ||
      this._lastDpr !== nextLayout.dpr;

    if (!changed) {
      return this.layout;
    }

    this.layout = nextLayout;
    this._lastCssW = nextLayout.cssWidth;
    this._lastCssH = nextLayout.cssHeight;
    this._lastDpr = nextLayout.dpr;

    if (this.canvas.width !== this.layout.pixelWidth) {
      this.canvas.width = this.layout.pixelWidth;
    }
    if (this.canvas.height !== this.layout.pixelHeight) {
      this.canvas.height = this.layout.pixelHeight;
    }

    this.ctx.setTransform(this.layout.dpr, 0, 0, this.layout.dpr, 0, 0);

    if (typeof this.onResize === 'function') {
      this.onResize(this.layout);
    }

    return this.layout;
  }

  getLayout() {
    return this.layout;
  }

  beginFrame() {
    this.ctx.setTransform(this.layout.dpr, 0, 0, this.layout.dpr, 0, 0);
    return this.layout;
  }

  screenToWorld(clientX, clientY) {
    const rect = this.canvas.getBoundingClientRect();
    const localX = clientX - rect.left;
    const localY = clientY - rect.top;
    return screenPointToWorld(localX, localY, this.layout);
  }

  worldToScreen(worldX, worldY) {
    return worldPointToScreen(worldX, worldY, this.layout);
  }

  dispose() {
    if (this.resizeObserver) {
      this.resizeObserver.disconnect();
      this.resizeObserver = null;
    }
    if (this._dprQuery) {
      this._dprQuery.removeEventListener?.('change', this.handleResize);
      this._dprQuery = null;
    }
    this.win.removeEventListener?.('resize', this.handleResize);
    this.win.removeEventListener?.('orientationchange', this.handleResize);
  }
}
