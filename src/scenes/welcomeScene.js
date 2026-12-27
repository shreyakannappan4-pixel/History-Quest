import { CONFIG } from '../config.js';
import { clamp, distance, lerp, wrap } from '../utils/math.js';

function createMotes(count, width, height) {
  const motes = [];
  for (let i = 0; i < count; i += 1) {
    const seed = (i + 1) * 9301;
    const rx = ((seed * 49297) % 233280) / 233280;
    const ry = ((seed * 23173) % 233280) / 233280;
    const rv = ((seed * 12997) % 233280) / 233280;
    motes.push({
      x: rx * width,
      y: ry * height,
      radius: 1.2 + rv * 2.1,
      speedX: (rv - 0.5) * 14,
      speedY: -8 - rv * 12,
      alpha: 0.16 + rv * 0.28,
    });
  }
  return motes;
}

/**
 * Clean, responsive starter scene for History Quest.
 */
export class WelcomeScene {
  constructor(input) {
    this.input = input;
    this.worldWidth = CONFIG.virtualWidth;
    this.worldHeight = CONFIG.virtualHeight;

    this.player = {
      x: this.worldWidth * 0.5,
      y: this.worldHeight * 0.66,
      prevX: this.worldWidth * 0.5,
      prevY: this.worldHeight * 0.66,
      radius: 14,
      target: null,
    };

    this.trail = [];
    this.motes = createMotes(CONFIG.moteCount, this.worldWidth, this.worldHeight);
    this.compassAngle = 0;
    this.viewport = null;
  }

  onEnter() {
    this.reset();
  }

  onExit() {
    this.player.target = null;
  }

  onResize(view) {
    this.viewport = view;
  }

  reset() {
    const startX = this.worldWidth * 0.5;
    const startY = this.worldHeight * 0.66;
    this.player.x = startX;
    this.player.y = startY;
    this.player.prevX = startX;
    this.player.prevY = startY;
    this.player.target = null;
    this.trail.length = 0;
  }

  setTarget(point) {
    this.player.target = {
      x: clamp(point.x, 48, this.worldWidth - 48),
      y: clamp(point.y, 48, this.worldHeight - 48),
    };
  }

  update(dt) {
    this.player.prevX = this.player.x;
    this.player.prevY = this.player.y;
    this.compassAngle += dt * 0.08;

    for (const mote of this.motes) {
      mote.x = wrap(mote.x + mote.speedX * dt, 0, this.worldWidth);
      mote.y = wrap(mote.y + mote.speedY * dt, 0, this.worldHeight);
    }

    const move = this.input.getMovementVector();
    const hasKeyboardInput = move.x !== 0 || move.y !== 0;

    if (hasKeyboardInput) {
      this.player.target = null;
      this.player.x += move.x * CONFIG.playerSpeed * dt;
      this.player.y += move.y * CONFIG.playerSpeed * dt;
    } else if (this.player.target) {
      const dist = distance(
        this.player.x,
        this.player.y,
        this.player.target.x,
        this.player.target.y
      );
      if (dist > 3) {
        const blend = clamp(dt * 8, 0, 1);
        this.player.x = lerp(this.player.x, this.player.target.x, blend);
        this.player.y = lerp(this.player.y, this.player.target.y, blend);
      } else {
        this.player.x = this.player.target.x;
        this.player.y = this.player.target.y;
        this.player.target = null;
      }
    }

    this.player.x = clamp(this.player.x, 48, this.worldWidth - 48);
    this.player.y = clamp(this.player.y, 48, this.worldHeight - 48);

    const last = this.trail[this.trail.length - 1];
    if (!last || distance(last.x, last.y, this.player.x, this.player.y) > 4) {
      this.trail.push({ x: this.player.x, y: this.player.y, life: 1 });
      if (this.trail.length > 28) {
        this.trail.shift();
      }
    }

    for (let i = this.trail.length - 1; i >= 0; i -= 1) {
      this.trail[i].life -= dt * 1.4;
      if (this.trail[i].life <= 0) {
        this.trail.splice(i, 1);
      }
    }
  }

  render(ctx, view, state) {
    const { palette } = CONFIG;

    // 1. Full-viewport background fill (no black letterbox bars).
    const bgGradient = ctx.createRadialGradient(
      view.cssWidth * 0.5,
      view.cssHeight * 0.44,
      Math.min(view.cssWidth, view.cssHeight) * 0.08,
      view.cssWidth * 0.5,
      view.cssHeight * 0.5,
      Math.max(view.cssWidth, view.cssHeight) * 0.78
    );
    bgGradient.addColorStop(0, '#222b3d');
    bgGradient.addColorStop(0.55, palette.ink);
    bgGradient.addColorStop(1, palette.inkDeep);
    ctx.fillStyle = bgGradient;
    ctx.fillRect(0, 0, view.cssWidth, view.cssHeight);

    // 2. Enter responsive virtual-stage coordinates.
    ctx.save();
    ctx.translate(view.offsetX, view.offsetY);
    ctx.scale(view.scale, view.scale);

    this._renderGrid(ctx);
    this._renderCompass(ctx, state.elapsed);
    this._renderMotes(ctx);
    this._renderStageBorder(ctx);
    this._renderTrailAndPlayer(ctx, state.elapsed, state.alpha ?? 1);
    this._renderTitle(ctx, state);

    ctx.restore();

    // 3. Crisp corner telemetry badge in CSS pixels.
    this._renderStatusBadge(ctx, view, state);
  }

  _renderGrid(ctx) {
    const { palette } = CONFIG;
    const step = 64;

    ctx.save();
    ctx.lineWidth = 1;
    ctx.strokeStyle = palette.gridLine;
    ctx.beginPath();
    for (let x = 0; x <= this.worldWidth; x += step) {
      ctx.moveTo(x, 0);
      ctx.lineTo(x, this.worldHeight);
    }
    for (let y = 0; y <= this.worldHeight; y += step) {
      ctx.moveTo(0, y);
      ctx.lineTo(this.worldWidth, y);
    }
    ctx.stroke();

    // Center crosshair axes.
    ctx.strokeStyle = palette.gridAccent;
    ctx.beginPath();
    ctx.moveTo(this.worldWidth * 0.5, 0);
    ctx.lineTo(this.worldWidth * 0.5, this.worldHeight);
    ctx.moveTo(0, this.worldHeight * 0.5);
    ctx.lineTo(this.worldWidth, this.worldHeight * 0.5);
    ctx.stroke();
    ctx.restore();
  }

  _renderCompass(ctx, elapsed) {
    const cx = this.worldWidth * 0.5;
    const cy = this.worldHeight * 0.5;
    const pulse = 1 + Math.sin(elapsed * 1.1) * 0.015;

    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(pulse, pulse);

    // Outer rings.
    ctx.strokeStyle = 'rgba(217, 181, 108, 0.22)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(0, 0, 210, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(217, 181, 108, 0.14)';
    ctx.setLineDash([6, 10]);
    ctx.beginPath();
    ctx.arc(0, 0, 248, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);

    // Rotating 8-point compass rose.
    ctx.save();
    ctx.rotate(this.compassAngle);
    for (let i = 0; i < 8; i += 1) {
      const isMajor = i % 2 === 0;
      const length = isMajor ? 185 : 120;
      const halfWidth = isMajor ? 18 : 10;

      ctx.save();
      ctx.rotate((Math.PI / 4) * i);
      ctx.beginPath();
      ctx.moveTo(0, -length);
      ctx.lineTo(halfWidth, 0);
      ctx.lineTo(0, -halfWidth);
      ctx.closePath();
      ctx.fillStyle = isMajor
        ? 'rgba(217, 181, 108, 0.16)'
        : 'rgba(94, 168, 167, 0.12)';
      ctx.fill();

      ctx.beginPath();
      ctx.moveTo(0, -length);
      ctx.lineTo(-halfWidth, 0);
      ctx.lineTo(0, -halfWidth);
      ctx.closePath();
      ctx.strokeStyle = isMajor
        ? 'rgba(217, 181, 108, 0.28)'
        : 'rgba(217, 181, 108, 0.16)';
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.restore();
    }
    ctx.restore();

    ctx.restore();
  }

  _renderMotes(ctx) {
    ctx.save();
    for (const mote of this.motes) {
      ctx.fillStyle = `rgba(240, 230, 210, ${mote.alpha.toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(mote.x, mote.y, mote.radius, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  _renderStageBorder(ctx) {
    const pad = 24;
    const corner = 18;
    const x1 = pad;
    const y1 = pad;
    const x2 = this.worldWidth - pad;
    const y2 = this.worldHeight - pad;

    ctx.save();
    ctx.strokeStyle = 'rgba(217, 181, 108, 0.24)';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(x1, y1, x2 - x1, y2 - y1);

    // Subtle cartographic corner brackets.
    ctx.strokeStyle = CONFIG.palette.gold;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    // Top-left
    ctx.moveTo(x1, y1 + corner);
    ctx.lineTo(x1, y1);
    ctx.lineTo(x1 + corner, y1);
    // Top-right
    ctx.moveTo(x2 - corner, y1);
    ctx.lineTo(x2, y1);
    ctx.lineTo(x2, y1 + corner);
    // Bottom-right
    ctx.moveTo(x2, y2 - corner);
    ctx.lineTo(x2, y2);
    ctx.lineTo(x2 - corner, y2);
    // Bottom-left
    ctx.moveTo(x1 + corner, y2);
    ctx.lineTo(x1, y2);
    ctx.lineTo(x1, y2 - corner);
    ctx.stroke();
    ctx.restore();
  }

  _renderTrailAndPlayer(ctx, elapsed, alpha = 1) {
    ctx.save();
    const drawX = lerp(this.player.prevX, this.player.x, clamp(alpha, 0, 1));
    const drawY = lerp(this.player.prevY, this.player.y, clamp(alpha, 0, 1));

    if (this.player.target) {
      ctx.strokeStyle = 'rgba(94, 168, 167, 0.55)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(this.player.target.x, this.player.target.y, 12, 0, Math.PI * 2);
      ctx.stroke();
    }

    for (const point of this.trail) {
      ctx.fillStyle = `rgba(217, 181, 108, ${(point.life * 0.35).toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(point.x, point.y, 3 + point.life * 5, 0, Math.PI * 2);
      ctx.fill();
    }

    // Explorer beacon glow.
    const haloRadius = 26 + Math.sin(elapsed * 4) * 3;
    const halo = ctx.createRadialGradient(
      drawX,
      drawY,
      4,
      drawX,
      drawY,
      haloRadius
    );
    halo.addColorStop(0, 'rgba(217, 181, 108, 0.55)');
    halo.addColorStop(1, 'rgba(217, 181, 108, 0)');
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(drawX, drawY, haloRadius, 0, Math.PI * 2);
    ctx.fill();

    // Diamond marker.
    ctx.translate(drawX, drawY);
    ctx.fillStyle = CONFIG.palette.gold;
    ctx.strokeStyle = CONFIG.palette.parchment;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, -this.player.radius);
    ctx.lineTo(this.player.radius, 0);
    ctx.lineTo(0, this.player.radius);
    ctx.lineTo(-this.player.radius, 0);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.restore();
  }

  _renderTitle(ctx, state) {
    const cx = this.worldWidth * 0.5;
    const cy = this.worldHeight * 0.42;

    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    ctx.fillStyle = CONFIG.palette.parchment;
    ctx.font = '700 64px Georgia, "Times New Roman", serif';
    ctx.fillText(CONFIG.title, cx, cy);

    ctx.fillStyle = CONFIG.palette.gold;
    ctx.font = '500 20px system-ui, -apple-system, "Segoe UI", sans-serif';
    ctx.fillText(CONFIG.subtitle, cx, cy + 54);

    if (state.paused || state.gameState === 'paused') {
      ctx.fillStyle = 'rgba(15, 19, 27, 0.78)';
      ctx.strokeStyle = CONFIG.palette.gold;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.roundRect(cx - 88, cy + 92, 176, 40, 20);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = CONFIG.palette.parchment;
      ctx.font = '600 15px system-ui, -apple-system, "Segoe UI", sans-serif';
      ctx.fillText('PAUSED', cx, cy + 112);
    }

    ctx.restore();
  }

  _renderStatusBadge(ctx, view, state) {
    const text = `${view.cssWidth}×${view.cssHeight} · DPR ${view.dpr.toFixed(1)} · ${state.fps} FPS`;
    ctx.save();
    ctx.font = '500 12px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'top';
    ctx.fillStyle = 'rgba(240, 230, 210, 0.62)';
    ctx.fillText(text, view.cssWidth - 18, 16);
    ctx.restore();
  }
}
