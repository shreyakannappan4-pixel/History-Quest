import { clamp } from '../utils/math.js';

/**
 * Computes responsive high-DPI canvas dimensions and a letterboxed virtual-stage transform.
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
  const dpr = clamp(Number.isFinite(devicePixelRatio) ? devicePixelRatio : 1, 1, Math.max(1, maxDpr));

  const scale = Math.min(cssWidth / safeVirtualW, cssHeight / safeVirtualH);
  const stageWidth = safeVirtualW * scale;
  const stageHeight = safeVirtualH * scale;
  const offsetX = (cssWidth - stageWidth) * 0.5;
  const offsetY = (cssHeight - stageHeight) * 0.5;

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
 * Manages a responsive, DPR-aware HTML5 2D canvas and coordinate mapping.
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

    if (typeof ResizeObserver !== 'undefined' && this.canvas.parentElement) {
      this.resizeObserver = new ResizeObserver(this.handleResize);
      this.resizeObserver.observe(this.canvas.parentElement);
    }
    window.addEventListener('resize', this.handleResize);
    window.addEventListener('orientationchange', this.handleResize);

    this.resize();
  }

  resize() {
    const parent = this.canvas.parentElement;
    const width = parent ? parent.clientWidth : window.innerWidth;
    const height = parent ? parent.clientHeight : window.innerHeight;

    this.layout = computeViewportLayout(
      width,
      height,
      this.virtualWidth,
      this.virtualHeight,
      window.devicePixelRatio || 1,
      this.maxDpr
    );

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

  dispose() {
    if (this.resizeObserver) {
      this.resizeObserver.disconnect();
      this.resizeObserver = null;
    }
    window.removeEventListener('resize', this.handleResize);
    window.removeEventListener('orientationchange', this.handleResize);
  }
}
