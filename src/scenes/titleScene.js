import { createSeededRandom, lerp, wrap } from '../utils/math.js';

function createStars(count) {
  const rand = createSeededRandom(1492);
  const stars = [];
  for (let i = 0; i < count; i += 1) {
    stars.push({
      x: rand(),
      y: rand() * 0.62,
      radius: 0.6 + rand() * 1.4,
      alpha: 0.25 + rand() * 0.65,
      twinkleSpeed: 0.9 + rand() * 2.2,
      phase: rand() * Math.PI * 2,
      warm: rand() > 0.72,
    });
  }
  return stars;
}

function createClouds(count) {
  const rand = createSeededRandom(753);
  const clouds = [];
  for (let i = 0; i < count; i += 1) {
    clouds.push({
      x: rand(),
      y: 0.16 + rand() * 0.36,
      width: 0.18 + rand() * 0.22,
      height: 0.022 + rand() * 0.026,
      speed: 0.004 + rand() * 0.006,
      alpha: 0.12 + rand() * 0.14,
    });
  }
  return clouds;
}

function createEmbers(count) {
  const rand = createSeededRandom(2026);
  const embers = [];
  for (let i = 0; i < count; i += 1) {
    embers.push({
      x: rand(),
      y: rand(),
      radius: 0.9 + rand() * 2.1,
      speedX: (rand() - 0.5) * 0.014,
      speedY: -0.018 - rand() * 0.028,
      alpha: 0.2 + rand() * 0.45,
      phase: rand() * Math.PI * 2,
    });
  }
  return embers;
}

/**
 * Animated historical expedition title screen backdrop.
 * Features a twilight-amber sky, twinkling stars, rotating celestial astrolabe,
 * drifting clouds, parallax ancient monument silhouettes, lanterns, and rising embers.
 */
export class TitleScene {
  constructor(input = null, options = {}) {
    this.input = input;
    this.reducedMotion = Boolean(options.reducedMotion);
    this.motionScale = this.reducedMotion ? 0.18 : 1;

    this.time = 0;
    this.parallaxX = 0;
    this.parallaxY = 0;
    this.shootingStar = { active: false, timer: 4.5, x: 0.2, y: 0.16, vx: 0.28, vy: 0.11, life: 0 };

    this.stars = createStars(92);
    this.clouds = createClouds(8);
    this.embers = createEmbers(42);
  }

  setReducedMotion(reduced) {
    this.reducedMotion = Boolean(reduced);
    this.motionScale = this.reducedMotion ? 0.18 : 1;
  }

  onEnter() {
    this.parallaxX = 0;
    this.parallaxY = 0;
  }

  onExit() {
    this.shootingStar.active = false;
  }

  onResize(view) {
    this.viewport = view;
  }

  update(dt) {
    const scaledDt = dt * this.motionScale;
    this.time += scaledDt;

    // Gentle pointer parallax centered around the viewport.
    let targetX = 0;
    let targetY = 0;
    if (this.input && this.input.pointer && this.input.pointer.active) {
      targetX = Math.max(-1, Math.min(1, (this.input.pointer.x - 640) / 640));
      targetY = Math.max(-1, Math.min(1, (this.input.pointer.y - 360) / 360));
    }
    this.parallaxX = lerp(this.parallaxX, targetX, Math.min(1, dt * 3));
    this.parallaxY = lerp(this.parallaxY, targetY, Math.min(1, dt * 3));

    for (const cloud of this.clouds) {
      cloud.x = wrap(cloud.x + cloud.speed * scaledDt, -0.35, 1.35);
    }

    for (const ember of this.embers) {
      ember.x = wrap(
        ember.x + (ember.speedX + Math.sin(this.time * 0.9 + ember.phase) * 0.004) * scaledDt,
        -0.02,
        1.02
      );
      ember.y = wrap(ember.y + ember.speedY * scaledDt, -0.04, 1.04);
    }

    if (!this.reducedMotion) {
      this.shootingStar.timer -= dt;
      if (!this.shootingStar.active && this.shootingStar.timer <= 0) {
        this.shootingStar.active = true;
        this.shootingStar.x = 0.08 + (Math.sin(this.time * 3.1) * 0.5 + 0.5) * 0.5;
        this.shootingStar.y = 0.08 + (Math.cos(this.time * 2.3) * 0.5 + 0.5) * 0.18;
        this.shootingStar.life = 1.0;
        this.shootingStar.timer = 7.5 + (Math.sin(this.time) * 0.5 + 0.5) * 5;
      } else if (this.shootingStar.active) {
        this.shootingStar.x += this.shootingStar.vx * dt;
        this.shootingStar.y += this.shootingStar.vy * dt;
        this.shootingStar.life -= dt * 1.15;
        if (this.shootingStar.life <= 0) {
          this.shootingStar.active = false;
        }
      }
    }
  }

  render(ctx, view) {
    const w = view.cssWidth;
    const h = view.cssHeight;
    const horizonY = h * 0.69;

    this._renderSky(ctx, w, h, horizonY);
    this._renderStars(ctx, w, h);
    this._renderAstrolabe(ctx, w, h);
    this._renderClouds(ctx, w, h);
    this._renderFarMountains(ctx, w, h, horizonY);
    this._renderMonumentSkyline(ctx, w, h, horizonY);
    this._renderHorizonMist(ctx, w, h, horizonY);
    this._renderForegroundRidge(ctx, w, h, horizonY);
    this._renderEmbers(ctx, w, h);
    this._renderVignetteAndFrame(ctx, w, h);
  }

  _renderSky(ctx, w, h, horizonY) {
    const sky = ctx.createLinearGradient(0, 0, 0, h);
    sky.addColorStop(0, '#090f1b');
    sky.addColorStop(0.28, '#101d32');
    sky.addColorStop(0.52, '#22314a');
    sky.addColorStop(0.68, '#5f4236');
    sky.addColorStop(0.79, '#a56738');
    sky.addColorStop(0.92, '#3a2929');
    sky.addColorStop(1, '#12151e');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, w, h);

    // Warm sun / dawn glow anchored behind the central monuments.
    const sunX = w * 0.5 - this.parallaxX * 14;
    const sunY = horizonY - h * 0.03 - this.parallaxY * 8;
    const sunRadius = Math.max(w, h) * 0.34;
    const glow = ctx.createRadialGradient(sunX, sunY, 8, sunX, sunY, sunRadius);
    glow.addColorStop(0, 'rgba(255, 224, 152, 0.52)');
    glow.addColorStop(0.22, 'rgba(229, 155, 78, 0.30)');
    glow.addColorStop(0.55, 'rgba(143, 81, 46, 0.12)');
    glow.addColorStop(1, 'rgba(15, 21, 34, 0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, w, h);

    // Crisp distant solar disc.
    const discRadius = Math.min(w, h) * 0.11;
    const discGrad = ctx.createRadialGradient(sunX, sunY, 2, sunX, sunY, discRadius);
    discGrad.addColorStop(0, 'rgba(255, 240, 194, 0.72)');
    discGrad.addColorStop(0.75, 'rgba(241, 188, 108, 0.34)');
    discGrad.addColorStop(1, 'rgba(241, 188, 108, 0)');
    ctx.fillStyle = discGrad;
    ctx.beginPath();
    ctx.arc(sunX, sunY, discRadius, 0, Math.PI * 2);
    ctx.fill();
  }

  _renderStars(ctx, w, h) {
    ctx.save();
    const ox = -this.parallaxX * 8;
    const oy = -this.parallaxY * 5;

    for (const star of this.stars) {
      const twinkle = 0.58 + 0.42 * Math.sin(this.time * star.twinkleSpeed + star.phase);
      const alpha = star.alpha * twinkle;
      ctx.fillStyle = star.warm
        ? `rgba(255, 228, 178, ${alpha.toFixed(3)})`
        : `rgba(218, 232, 255, ${alpha.toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(star.x * w + ox, star.y * h + oy, star.radius, 0, Math.PI * 2);
      ctx.fill();
    }

    if (this.shootingStar.active) {
      const sx = this.shootingStar.x * w;
      const sy = this.shootingStar.y * h;
      const tx = sx - 110;
      const ty = sy - 42;
      const streak = ctx.createLinearGradient(sx, sy, tx, ty);
      streak.addColorStop(0, `rgba(255, 238, 196, ${(this.shootingStar.life * 0.85).toFixed(3)})`);
      streak.addColorStop(1, 'rgba(255, 238, 196, 0)');
      ctx.strokeStyle = streak;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo(tx, ty);
      ctx.stroke();
    }
    ctx.restore();
  }

  _renderAstrolabe(ctx, w, h) {
    const cx = w * 0.5 - this.parallaxX * 18;
    const cy = h * 0.42 - this.parallaxY * 12;
    const baseRadius = Math.min(w, h) * 0.34;

    ctx.save();
    ctx.translate(cx, cy);

    // Outer celestial meridian arc.
    ctx.strokeStyle = 'rgba(223, 183, 104, 0.16)';
    ctx.lineWidth = 1.25;
    ctx.beginPath();
    ctx.arc(0, 0, baseRadius * 1.18, 0, Math.PI * 2);
    ctx.stroke();

    // Degree tick ring (slow clockwise rotation).
    ctx.save();
    ctx.rotate(this.time * 0.035);
    ctx.strokeStyle = 'rgba(223, 183, 104, 0.22)';
    ctx.beginPath();
    ctx.arc(0, 0, baseRadius, 0, Math.PI * 2);
    ctx.stroke();

    for (let i = 0; i < 48; i += 1) {
      const angle = (Math.PI * 2 * i) / 48;
      const isMajor = i % 6 === 0;
      const inner = isMajor ? baseRadius - 12 : baseRadius - 6;
      ctx.lineWidth = isMajor ? 1.5 : 0.9;
      ctx.beginPath();
      ctx.moveTo(Math.cos(angle) * inner, Math.sin(angle) * inner);
      ctx.lineTo(Math.cos(angle) * baseRadius, Math.sin(angle) * baseRadius);
      ctx.stroke();
    }
    ctx.restore();

    // Inner counter-rotating astrolabe rete rings.
    ctx.save();
    ctx.rotate(-this.time * 0.05);
    ctx.strokeStyle = 'rgba(94, 168, 167, 0.18)';
    ctx.lineWidth = 1.1;
    ctx.setLineDash([8, 12]);
    ctx.beginPath();
    ctx.arc(0, 0, baseRadius * 0.82, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);

    // Offset ecliptic ring.
    ctx.strokeStyle = 'rgba(223, 183, 104, 0.15)';
    ctx.beginPath();
    ctx.arc(baseRadius * 0.12, -baseRadius * 0.08, baseRadius * 0.56, 0, Math.PI * 2);
    ctx.stroke();

    // Cardinal pointer needles.
    ctx.strokeStyle = 'rgba(245, 215, 142, 0.16)';
    for (let i = 0; i < 4; i += 1) {
      const a = (Math.PI * 0.5) * i;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * baseRadius * 0.65, Math.sin(a) * baseRadius * 0.65);
      ctx.lineTo(Math.cos(a) * baseRadius * 1.04, Math.sin(a) * baseRadius * 1.04);
      ctx.stroke();
    }
    ctx.restore();

    ctx.restore();
  }

  _renderClouds(ctx, w, h) {
    ctx.save();
    const ox = -this.parallaxX * 22;

    for (const cloud of this.clouds) {
      const cx = cloud.x * w + ox;
      const cy = cloud.y * h;
      const rw = cloud.width * w;
      const rh = cloud.height * h;

      const grad = ctx.createRadialGradient(cx, cy + rh * 0.4, rh * 0.2, cx, cy, rw * 0.6);
      grad.addColorStop(0, `rgba(242, 183, 120, ${cloud.alpha.toFixed(3)})`);
      grad.addColorStop(0.5, `rgba(88, 72, 92, ${(cloud.alpha * 0.55).toFixed(3)})`);
      grad.addColorStop(1, 'rgba(30, 38, 56, 0)');

      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.ellipse(cx, cy, rw * 0.55, rh, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  _renderFarMountains(ctx, w, h, horizonY) {
    ctx.save();
    const shift = -this.parallaxX * 14;
    ctx.fillStyle = '#2b2c3d';
    ctx.beginPath();
    ctx.moveTo(-40, h);

    const peaks = [
      [0.0, 0.08],
      [0.11, 0.16],
      [0.2, 0.09],
      [0.31, 0.18],
      [0.42, 0.07],
      [0.54, 0.12],
      [0.64, 0.05],
      [0.75, 0.17],
      [0.86, 0.1],
      [0.95, 0.15],
      [1.06, 0.08],
    ];
    for (const [px, py] of peaks) {
      ctx.lineTo(px * w + shift, horizonY - py * h * 0.65);
    }
    ctx.lineTo(w + 40, h);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  _renderMonumentSkyline(ctx, w, h, horizonY) {
    const unit = Math.min(w, h) * 0.01;
    const shift = -this.parallaxX * 26;
    const baseY = horizonY + 12;

    ctx.save();
    ctx.fillStyle = '#182132';

    // Ground shelf.
    ctx.beginPath();
    ctx.moveTo(-40, h);
    ctx.lineTo(-40, baseY - 2 * unit);
    ctx.quadraticCurveTo(w * 0.25 + shift, baseY - 6 * unit, w * 0.5 + shift, baseY - 3 * unit);
    ctx.quadraticCurveTo(w * 0.78 + shift, baseY - 6.5 * unit, w + 40, baseY - 2 * unit);
    ctx.lineTo(w + 40, h);
    ctx.closePath();
    ctx.fill();

    // 1. Stepped pyramid (left horizon).
    const pyrX = w * 0.16 + shift;
    const pyrY = baseY - 3 * unit;
    for (let tier = 0; tier < 4; tier += 1) {
      const tw = (26 - tier * 5.2) * unit;
      const th = 4.2 * unit;
      ctx.fillRect(pyrX - tw * 0.5, pyrY - (tier + 1) * th, tw, th + 1);
    }

    // 2. Roman-style arched viaduct leading inward.
    const aqStart = w * 0.25 + shift;
    const aqWidth = Math.max(85, w * 0.14);
    const aqTop = baseY - 12 * unit;
    ctx.fillRect(aqStart, aqTop, aqWidth, 2.2 * unit);
    const arches = 5;
    const span = aqWidth / arches;
    for (let i = 0; i <= arches; i += 1) {
      ctx.fillRect(aqStart + i * span - unit * 0.7, aqTop + 2 * unit, unit * 1.4, 11 * unit);
    }

    // 3. Classical colonnade temple silhouette (right-of-center).
    const tempX = w * 0.72 + shift;
    const tempY = baseY - 4 * unit;
    const tempW = 19 * unit;
    ctx.beginPath();
    ctx.moveTo(tempX - tempW * 0.55, tempY - 10 * unit);
    ctx.lineTo(tempX, tempY - 16 * unit);
    ctx.lineTo(tempX + tempW * 0.55, tempY - 10 * unit);
    ctx.closePath();
    ctx.fill();
    ctx.fillRect(tempX - tempW * 0.5, tempY - 10 * unit, tempW, 1.5 * unit);
    for (let i = 0; i < 6; i += 1) {
      const colX = tempX - tempW * 0.44 + i * ((tempW * 0.88) / 5);
      ctx.fillRect(colX - unit * 0.65, tempY - 9 * unit, unit * 1.3, 9.5 * unit);
    }

    // 4. Grand observatory dome & twin spires (center-right distance).
    const domeX = w * 0.86 + shift;
    const domeY = baseY - 3 * unit;
    ctx.beginPath();
    ctx.arc(domeX, domeY - 8 * unit, 6.5 * unit, Math.PI, 0);
    ctx.lineTo(domeX + 6.5 * unit, domeY + 2 * unit);
    ctx.lineTo(domeX - 6.5 * unit, domeY + 2 * unit);
    ctx.closePath();
    ctx.fill();
    ctx.fillRect(domeX - 0.35 * unit, domeY - 18 * unit, 0.7 * unit, 4.5 * unit);
    ctx.fillRect(domeX - 10 * unit, domeY - 17 * unit, 1.6 * unit, 18 * unit);
    ctx.beginPath();
    ctx.moveTo(domeX - 10.2 * unit, domeY - 17 * unit);
    ctx.lineTo(domeX - 9.2 * unit, domeY - 21 * unit);
    ctx.lineTo(domeX - 8.2 * unit, domeY - 17 * unit);
    ctx.closePath();
    ctx.fill();

    ctx.restore();
  }

  _renderHorizonMist(ctx, w, h, horizonY) {
    const mist = ctx.createLinearGradient(0, horizonY - h * 0.1, 0, horizonY + h * 0.12);
    mist.addColorStop(0, 'rgba(219, 152, 92, 0)');
    mist.addColorStop(0.5, 'rgba(219, 152, 92, 0.17)');
    mist.addColorStop(1, 'rgba(15, 19, 29, 0)');
    ctx.fillStyle = mist;
    ctx.fillRect(0, horizonY - h * 0.1, w, h * 0.22);
  }

  _renderForegroundRidge(ctx, w, h, horizonY) {
    const shift = -this.parallaxX * 42;
    ctx.save();

    ctx.fillStyle = '#0c111b';
    ctx.beginPath();
    ctx.moveTo(-60, h + 10);
    ctx.lineTo(-60, horizonY + h * 0.08);
    ctx.bezierCurveTo(
      w * 0.2 + shift,
      horizonY + h * 0.01,
      w * 0.34 + shift,
      horizonY + h * 0.13,
      w * 0.52 + shift,
      horizonY + h * 0.12
    );
    ctx.bezierCurveTo(
      w * 0.72 + shift,
      horizonY + h * 0.11,
      w * 0.84 + shift,
      horizonY + h * 0.02,
      w + 60,
      horizonY + h * 0.09
    );
    ctx.lineTo(w + 60, h + 10);
    ctx.closePath();
    ctx.fill();

    // Soft gold rim-light on the foreground ridge crest.
    ctx.strokeStyle = 'rgba(223, 183, 104, 0.20)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(-60, horizonY + h * 0.08);
    ctx.bezierCurveTo(
      w * 0.2 + shift,
      horizonY + h * 0.01,
      w * 0.34 + shift,
      horizonY + h * 0.13,
      w * 0.52 + shift,
      horizonY + h * 0.12
    );
    ctx.bezierCurveTo(
      w * 0.72 + shift,
      horizonY + h * 0.11,
      w * 0.84 + shift,
      horizonY + h * 0.02,
      w + 60,
      horizonY + h * 0.09
    );
    ctx.stroke();

    // Subtle cypress tree silhouettes framing left and right edges.
    const drawCypress = (x, baseY, height) => {
      ctx.fillStyle = '#090d16';
      ctx.beginPath();
      ctx.moveTo(x, baseY - height);
      ctx.quadraticCurveTo(x + height * 0.19, baseY - height * 0.35, x + height * 0.06, baseY);
      ctx.lineTo(x - height * 0.06, baseY);
      ctx.quadraticCurveTo(x - height * 0.19, baseY - height * 0.35, x, baseY - height);
      ctx.closePath();
      ctx.fill();
    };

    const unit = Math.min(w, h) * 0.01;
    drawCypress(w * 0.07 + shift, horizonY + h * 0.085, 13 * unit);
    drawCypress(w * 0.1 + shift, horizonY + h * 0.085, 9 * unit);
    drawCypress(w * 0.91 + shift, horizonY + h * 0.085, 12 * unit);
    drawCypress(w * 0.945 + shift, horizonY + h * 0.09, 15 * unit);

    // Flickering expedition lantern beacons along the ridge.
    const lanterns = [
      { x: 0.24, y: 0.072, phase: 0.4 },
      { x: 0.77, y: 0.076, phase: 2.1 },
    ];
    for (const lantern of lanterns) {
      const lx = w * lantern.x + shift;
      const ly = horizonY + h * lantern.y;
      const flicker = 0.72 + 0.28 * Math.sin(this.time * 5.2 + lantern.phase);
      const r = 16 * flicker;
      const lg = ctx.createRadialGradient(lx, ly, 1, lx, ly, r);
      lg.addColorStop(0, `rgba(255, 226, 152, ${(0.9 * flicker).toFixed(3)})`);
      lg.addColorStop(0.35, `rgba(232, 154, 68, ${(0.4 * flicker).toFixed(3)})`);
      lg.addColorStop(1, 'rgba(232, 154, 68, 0)');
      ctx.fillStyle = lg;
      ctx.beginPath();
      ctx.arc(lx, ly, r, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  }

  _renderEmbers(ctx, w, h) {
    ctx.save();
    for (const ember of this.embers) {
      const flicker = 0.55 + 0.45 * Math.sin(this.time * 2.8 + ember.phase);
      const ex = ember.x * w;
      const ey = ember.y * h;
      const alpha = ember.alpha * flicker;

      ctx.fillStyle = `rgba(248, 212, 134, ${alpha.toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(ex, ey, ember.radius, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  _renderVignetteAndFrame(ctx, w, h) {
    // Soft edge vignette keeps the central title lockup high-contrast.
    const vig = ctx.createRadialGradient(
      w * 0.5,
      h * 0.45,
      Math.min(w, h) * 0.22,
      w * 0.5,
      h * 0.5,
      Math.max(w, h) * 0.78
    );
    vig.addColorStop(0, 'rgba(9, 13, 22, 0)');
    vig.addColorStop(1, 'rgba(5, 8, 15, 0.58)');
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, w, h);

    // Subtle expedition folio inner frame with corner ornaments.
    const pad = Math.max(14, Math.min(24, Math.min(w, h) * 0.03));
    const corner = 18;
    const x1 = pad;
    const y1 = pad;
    const x2 = w - pad;
    const y2 = h - pad;

    ctx.save();
    ctx.strokeStyle = 'rgba(223, 183, 104, 0.18)';
    ctx.lineWidth = 1;
    ctx.strokeRect(x1, y1, x2 - x1, y2 - y1);

    ctx.strokeStyle = 'rgba(223, 183, 104, 0.62)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(x1, y1 + corner);
    ctx.lineTo(x1, y1);
    ctx.lineTo(x1 + corner, y1);

    ctx.moveTo(x2 - corner, y1);
    ctx.lineTo(x2, y1);
    ctx.lineTo(x2, y1 + corner);

    ctx.moveTo(x2, y2 - corner);
    ctx.lineTo(x2, y2);
    ctx.lineTo(x2 - corner, y2);

    ctx.moveTo(x1 + corner, y2);
    ctx.lineTo(x1, y2);
    ctx.lineTo(x1, y2 - corner);
    ctx.stroke();
    ctx.restore();
  }
}
