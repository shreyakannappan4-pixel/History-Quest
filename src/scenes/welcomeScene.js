import { CONFIG } from '../config.js';
import { clamp, distance, lerp, wrap } from '../utils/math.js';

export const ERAS = Object.freeze([
  Object.freeze({
    level: 1,
    name: 'Antiquity',
    landmarks: Object.freeze([
      { name: 'Great Pyramid', x: 240, y: 240 },
      { name: 'Hanging Gardens', x: 1030, y: 230 },
      { name: 'Library of Alexandria', x: 270, y: 530 },
      { name: 'Oracle of Delphi', x: 640, y: 195 },
      { name: 'Stonehenge', x: 1015, y: 525 },
    ]),
    hazards: Object.freeze([
      { x: 455, y: 390, radius: 34, driftX: 16, driftY: 0, speed: 0.9 },
      { x: 830, y: 395, radius: 34, driftX: 0, driftY: 22, speed: 0.8 },
    ]),
  }),
  Object.freeze({
    level: 2,
    name: 'Classical',
    landmarks: Object.freeze([
      { name: 'Parthenon', x: 210, y: 220 },
      { name: 'Colosseum', x: 1070, y: 240 },
      { name: 'Petra Treasury', x: 640, y: 550 },
      { name: 'Great Wall Gate', x: 250, y: 515 },
      { name: 'Angkor Shrine', x: 1045, y: 510 },
    ]),
    hazards: Object.freeze([
      { x: 440, y: 300, radius: 38, driftX: 28, driftY: 16, speed: 1.1 },
      { x: 840, y: 310, radius: 38, driftX: -26, driftY: 22, speed: 1.0 },
      { x: 640, y: 375, radius: 32, driftX: 38, driftY: 0, speed: 1.25 },
    ]),
  }),
  Object.freeze({
    level: 3,
    name: 'Medieval',
    landmarks: Object.freeze([
      { name: 'Hagia Sophia', x: 220, y: 210 },
      { name: 'Alhambra', x: 1060, y: 215 },
      { name: 'Chartres Spire', x: 640, y: 185 },
      { name: 'Forbidden Court', x: 240, y: 540 },
      { name: 'Timbuktu Archive', x: 1040, y: 535 },
    ]),
    hazards: Object.freeze([
      { x: 425, y: 280, radius: 40, driftX: 34, driftY: 20, speed: 1.25 },
      { x: 855, y: 280, radius: 40, driftX: -34, driftY: 20, speed: 1.3 },
      { x: 640, y: 420, radius: 38, driftX: 48, driftY: 0, speed: 1.35 },
    ]),
  }),
]);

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
 * Interactive historical expedition scene wired to HudState.
 * Collecting landmarks updates score, progress, level, and contextual instructions;
 * entering storm hazards records mistakes and triggers game over at the limit.
 */
export class WelcomeScene {
  constructor(input, options = {}) {
    this.input = input;
    this.hudState = options.hudState ?? null;
    this.audio = options.audio ?? null;
    this.onGameOver = options.onGameOver ?? null;

    this.worldWidth = CONFIG.virtualWidth;
    this.worldHeight = CONFIG.virtualHeight;
    this.maxMistakes = options.maxMistakes ?? 3;

    this.player = {
      x: this.worldWidth * 0.5,
      y: this.worldHeight * 0.66,
      prevX: this.worldWidth * 0.5,
      prevY: this.worldHeight * 0.66,
      radius: 14,
      target: null,
      invulnTimer: 0,
    };

    this.eraIndex = 0;
    this.landmarks = [];
    this.hazards = [];
    this.trail = [];
    this.ripples = [];
    this.motes = createMotes(CONFIG.moteCount, this.worldWidth, this.worldHeight);
    this.compassAngle = 0;
    this.viewport = null;
    this._pausedInstructionBackup = null;
    this._phaseTime = 0;

    this._loadEra(0, false);
  }

  _loadEra(index, announce = true) {
    this.eraIndex = index;
    const era = ERAS[index];
    this.landmarks = era.landmarks.map((lm) => ({
      name: lm.name,
      x: lm.x,
      y: lm.y,
      radius: 20,
      collected: false,
      pulseOffset: (lm.x + lm.y) * 0.01,
    }));
    this.hazards = era.hazards.map((hz, i) => ({
      baseX: hz.x,
      baseY: hz.y,
      x: hz.x,
      y: hz.y,
      radius: hz.radius,
      driftX: hz.driftX,
      driftY: hz.driftY,
      speed: hz.speed,
      phase: i * 1.9,
    }));

    if (this.hudState) {
      this.hudState.setLevel(era.level, era.name);
      this.hudState.setProgress(0, this.landmarks.length);
      if (announce) {
        this.hudState.setInstruction(
          `Era ${era.level}: ${era.name} — chart all ${this.landmarks.length} landmarks`,
          'hint'
        );
      }
    }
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

  onPause() {
    if (!this.hudState) return;
    this._pausedInstructionBackup = {
      text: this.hudState.instruction,
      tone: this.hudState.instructionTone,
    };
    this.hudState.setInstruction(
      'Expedition paused · Press P or Space to resume',
      'hint'
    );
  }

  onResume() {
    if (!this.hudState || !this._pausedInstructionBackup) return;
    this.hudState.setInstruction(
      this._pausedInstructionBackup.text,
      this._pausedInstructionBackup.tone
    );
    this._pausedInstructionBackup = null;
  }

  reset() {
    const startX = this.worldWidth * 0.5;
    const startY = this.worldHeight * 0.66;
    this.player.x = startX;
    this.player.y = startY;
    this.player.prevX = startX;
    this.player.prevY = startY;
    this.player.target = null;
    this.player.invulnTimer = 0.8;
    this.trail.length = 0;
    this.ripples.length = 0;
    this._phaseTime = 0;
    this._pausedInstructionBackup = null;

    if (this.hudState) {
      const firstEra = ERAS[0];
      this.hudState.reset({
        level: firstEra.level,
        eraName: firstEra.name,
        score: 0,
        elapsedSeconds: 0,
        progressCurrent: 0,
        progressTotal: firstEra.landmarks.length,
        mistakes: 0,
        maxMistakes: this.maxMistakes,
        instruction: `Move with WASD, Arrows, or click to chart ${firstEra.name} landmarks`,
        instructionTone: 'default',
      });
    }

    this._loadEra(0, false);
  }

  setTarget(point) {
    this.player.target = {
      x: clamp(point.x, 48, this.worldWidth - 48),
      y: clamp(point.y, 48, this.worldHeight - 48),
    };
  }

  _spawnRipple(x, y, color) {
    this.ripples.push({ x, y, radius: 14, alpha: 0.9, color });
  }

  _handleLandmarkCollected(landmark) {
    landmark.collected = true;
    this._spawnRipple(landmark.x, landmark.y, 'rgba(247, 222, 157, 1)');

    const remaining = this.landmarks.filter((lm) => !lm.collected).length;
    const charted = this.landmarks.length - remaining;

    if (this.hudState) {
      this.hudState.addScore(100);
      this.hudState.setProgress(charted, this.landmarks.length);
    }

    if (remaining === 0) {
      // Era bonus!
      this.hudState?.addScore(250);
      if (this.eraIndex + 1 < ERAS.length) {
        this.audio?.playLevelUp();
        this._loadEra(this.eraIndex + 1, true);
      } else {
        this.audio?.playLevelUp();
        const snap = this.hudState?.getSnapshot();
        this.hudState?.setInstruction(
          'All historical eras charted! Expedition complete.',
          'success'
        );
        if (typeof this.onGameOver === 'function') {
          this.onGameOver({
            victory: true,
            summary: snap
              ? `Expedition Complete! Reached ${snap.eraName} (LVL ${snap.level}) · Score ${snap.score.toLocaleString()} · Time ${snap.formattedTimer} · Mistakes ${snap.mistakes}/${snap.maxMistakes}.`
              : 'Expedition complete!',
          });
        }
      }
    } else {
      this.audio?.playSuccess();
      this.hudState?.setInstruction(
        `Charted: ${landmark.name} · ${remaining} ${remaining === 1 ? 'landmark' : 'landmarks'} remaining`,
        'success'
      );
    }
  }

  _handleHazardHit(hazard) {
    this.player.invulnTimer = 1.5;
    this._spawnRipple(this.player.x, this.player.y, 'rgba(232, 108, 92, 1)');
    this.audio?.playMistake();

    if (!this.hudState) return;
    this.hudState.recordMistake(1);
    const snap = this.hudState.getSnapshot();
    const left = snap.maxMistakes - snap.mistakes;

    // Gentle push away from hazard center.
    const dx = this.player.x - hazard.x;
    const dy = this.player.y - hazard.y;
    const len = Math.hypot(dx, dy) || 1;
    this.player.x = clamp(this.player.x + (dx / len) * 28, 48, this.worldWidth - 48);
    this.player.y = clamp(this.player.y + (dy / len) * 28, 48, this.worldHeight - 48);
    this.player.target = null;

    if (left <= 0) {
      this.hudState.setInstruction(
        'Too many hazards encountered — expedition ended.',
        'warning'
      );
      if (typeof this.onGameOver === 'function') {
        this.onGameOver({
          victory: false,
          summary: `Reached ${snap.eraName} (LVL ${snap.level}) · Score ${snap.score.toLocaleString()} · Time ${snap.formattedTimer} · Progress ${snap.progressCurrent}/${snap.progressTotal} · Mistakes ${snap.mistakes}/${snap.maxMistakes}.`,
        });
      }
    } else {
      this.hudState.setInstruction(
        `Caution! Avoid storm rifts · ${left} ${left === 1 ? 'mistake' : 'mistakes'} left`,
        'warning'
      );
    }
  }

  update(dt) {
    this.player.prevX = this.player.x;
    this.player.prevY = this.player.y;
    this.compassAngle += dt * 0.08;
    this._phaseTime += dt;

    if (this.player.invulnTimer > 0) {
      this.player.invulnTimer = Math.max(0, this.player.invulnTimer - dt);
    }

    this.hudState?.tick(dt);

    for (const mote of this.motes) {
      mote.x = wrap(mote.x + mote.speedX * dt, 0, this.worldWidth);
      mote.y = wrap(mote.y + mote.speedY * dt, 0, this.worldHeight);
    }

    for (const hz of this.hazards) {
      hz.x = hz.baseX + Math.sin(this._phaseTime * hz.speed + hz.phase) * hz.driftX;
      hz.y = hz.baseY + Math.cos(this._phaseTime * hz.speed + hz.phase) * hz.driftY;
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

    // Check landmark collection.
    for (const landmark of this.landmarks) {
      if (landmark.collected) continue;
      if (
        distance(this.player.x, this.player.y, landmark.x, landmark.y) <=
        this.player.radius + landmark.radius
      ) {
        this._handleLandmarkCollected(landmark);
        break;
      }
    }

    // Check hazard collisions.
    if (this.player.invulnTimer <= 0) {
      for (const hz of this.hazards) {
        if (
          distance(this.player.x, this.player.y, hz.x, hz.y) <=
          this.player.radius + hz.radius - 6
        ) {
          this._handleHazardHit(hz);
          break;
        }
      }
    }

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

    for (let i = this.ripples.length - 1; i >= 0; i -= 1) {
      this.ripples[i].radius += dt * 110;
      this.ripples[i].alpha -= dt * 1.8;
      if (this.ripples[i].alpha <= 0) {
        this.ripples.splice(i, 1);
      }
    }
  }

  render(ctx, view, state) {
    const { palette } = CONFIG;

    const bgGradient = ctx.createRadialGradient(
      view.cssWidth * 0.5,
      view.cssHeight * 0.44,
      Math.min(view.cssWidth, view.cssHeight) * 0.08,
      view.cssWidth * 0.5,
      view.cssHeight * 0.5,
      Math.max(view.cssWidth, view.cssHeight) * 0.78
    );
    bgGradient.addColorStop(0, '#202d42');
    bgGradient.addColorStop(0.55, palette.ink);
    bgGradient.addColorStop(1, palette.inkDeep);
    ctx.fillStyle = bgGradient;
    ctx.fillRect(0, 0, view.cssWidth, view.cssHeight);

    ctx.save();
    ctx.translate(view.offsetX, view.offsetY);
    ctx.scale(view.scale, view.scale);

    this._renderGrid(ctx);
    this._renderCompass(ctx, state.elapsed);
    this._renderMotes(ctx);
    this._renderStageBorder(ctx);
    this._renderHazards(ctx, state.elapsed);
    this._renderLandmarks(ctx, state.elapsed);
    this._renderRipples(ctx);
    this._renderTrailAndPlayer(ctx, state.elapsed, state.alpha ?? 1);
    this._renderEraWatermark(ctx, state);

    ctx.restore();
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

    ctx.strokeStyle = 'rgba(217, 181, 108, 0.16)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(0, 0, 210, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(217, 181, 108, 0.1)';
    ctx.setLineDash([6, 10]);
    ctx.beginPath();
    ctx.arc(0, 0, 248, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);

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
        ? 'rgba(217, 181, 108, 0.11)'
        : 'rgba(94, 168, 167, 0.09)';
      ctx.fill();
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
    ctx.strokeStyle = 'rgba(217, 181, 108, 0.2)';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(x1, y1, x2 - x1, y2 - y1);

    ctx.strokeStyle = CONFIG.palette.gold;
    ctx.lineWidth = 2.5;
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

  _renderHazards(ctx, elapsed) {
    ctx.save();
    for (const hz of this.hazards) {
      const pulse = 0.88 + 0.12 * Math.sin(elapsed * 3.5 + hz.phase);
      const grad = ctx.createRadialGradient(hz.x, hz.y, 4, hz.x, hz.y, hz.radius * 1.25);
      grad.addColorStop(0, 'rgba(217, 90, 78, 0.42)');
      grad.addColorStop(0.6, 'rgba(150, 44, 48, 0.18)');
      grad.addColorStop(1, 'rgba(150, 44, 48, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(hz.x, hz.y, hz.radius * 1.25, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = 'rgba(240, 138, 126, 0.6)';
      ctx.lineWidth = 1.6;
      ctx.setLineDash([6, 6]);
      ctx.beginPath();
      ctx.arc(hz.x, hz.y, hz.radius * pulse, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);

      // Subtle warning X inside hazard.
      ctx.strokeStyle = 'rgba(245, 165, 152, 0.72)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(hz.x - 7, hz.y - 7);
      ctx.lineTo(hz.x + 7, hz.y + 7);
      ctx.moveTo(hz.x + 7, hz.y - 7);
      ctx.lineTo(hz.x - 7, hz.y + 7);
      ctx.stroke();
    }
    ctx.restore();
  }

  _renderLandmarks(ctx, elapsed) {
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';

    for (const lm of this.landmarks) {
      if (lm.collected) {
        ctx.fillStyle = 'rgba(94, 168, 167, 0.25)';
        ctx.strokeStyle = 'rgba(94, 168, 167, 0.6)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(lm.x, lm.y, 9, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = 'rgba(126, 224, 190, 0.62)';
        ctx.font = '600 12px system-ui, -apple-system, "Segoe UI", sans-serif';
        ctx.fillText(lm.name, lm.x, lm.y + 15);
        continue;
      }

      const pulse = 1 + 0.14 * Math.sin(elapsed * 3 + lm.pulseOffset);
      const glow = ctx.createRadialGradient(lm.x, lm.y, 4, lm.x, lm.y, 34 * pulse);
      glow.addColorStop(0, 'rgba(247, 222, 157, 0.52)');
      glow.addColorStop(1, 'rgba(223, 183, 104, 0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(lm.x, lm.y, 34 * pulse, 0, Math.PI * 2);
      ctx.fill();

      // Golden waypoint beacon ring & star.
      ctx.strokeStyle = CONFIG.palette.goldBright;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(lm.x, lm.y, 14 * pulse, 0, Math.PI * 2);
      ctx.stroke();

      ctx.fillStyle = CONFIG.palette.goldBright;
      ctx.beginPath();
      ctx.moveTo(lm.x, lm.y - 9);
      ctx.lineTo(lm.x + 3, lm.y - 3);
      ctx.lineTo(lm.x + 9, lm.y);
      ctx.lineTo(lm.x + 3, lm.y + 3);
      ctx.lineTo(lm.x, lm.y + 9);
      ctx.lineTo(lm.x - 3, lm.y + 3);
      ctx.lineTo(lm.x - 9, lm.y);
      ctx.lineTo(lm.x - 3, lm.y - 3);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = 'rgba(244, 234, 213, 0.88)';
      ctx.font = '600 13px system-ui, -apple-system, "Segoe UI", sans-serif';
      ctx.fillText(lm.name, lm.x, lm.y + 22);
    }

    ctx.restore();
  }

  _renderRipples(ctx) {
    ctx.save();
    for (const r of this.ripples) {
      ctx.globalAlpha = clamp(r.alpha, 0, 1);
      ctx.strokeStyle = r.color;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(r.x, r.y, r.radius, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  }

  _renderTrailAndPlayer(ctx, elapsed, alpha = 1) {
    ctx.save();
    const drawX = lerp(this.player.prevX, this.player.x, clamp(alpha, 0, 1));
    const drawY = lerp(this.player.prevY, this.player.y, clamp(alpha, 0, 1));

    if (this.player.target) {
      ctx.strokeStyle = 'rgba(94, 168, 167, 0.58)';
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

    const blink = this.player.invulnTimer > 0 && Math.floor(elapsed * 14) % 2 === 0;
    const haloRadius = 26 + Math.sin(elapsed * 4) * 3;
    const halo = ctx.createRadialGradient(drawX, drawY, 4, drawX, drawY, haloRadius);
    halo.addColorStop(0, blink ? 'rgba(240, 138, 126, 0.55)' : 'rgba(217, 181, 108, 0.55)');
    halo.addColorStop(1, 'rgba(217, 181, 108, 0)');
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(drawX, drawY, haloRadius, 0, Math.PI * 2);
    ctx.fill();

    ctx.translate(drawX, drawY);
    ctx.fillStyle = blink ? '#f08a7e' : CONFIG.palette.gold;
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

  _renderEraWatermark(ctx, state) {
    const era = ERAS[this.eraIndex];
    const cx = this.worldWidth * 0.5;
    const cy = this.worldHeight * 0.44;

    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    ctx.fillStyle = 'rgba(244, 234, 213, 0.14)';
    ctx.font = '700 44px Georgia, "Times New Roman", serif';
    ctx.fillText(era.name.toUpperCase(), cx, cy);

    if (state.paused || state.gameState === 'paused') {
      ctx.fillStyle = 'rgba(12, 19, 32, 0.86)';
      ctx.strokeStyle = CONFIG.palette.gold;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.roundRect(cx - 94, cy + 40, 188, 42, 21);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = CONFIG.palette.parchment;
      ctx.font = '700 15px system-ui, -apple-system, "Segoe UI", sans-serif';
      ctx.fillText('PAUSED', cx, cy + 61);
    }

    ctx.restore();
  }
}
