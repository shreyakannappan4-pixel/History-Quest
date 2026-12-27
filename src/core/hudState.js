import { clamp } from '../utils/math.js';

/**
 * Formats seconds into a clean MM:SS string (or H:MM:SS when >= 1 hour).
 */
export function formatTimer(totalSeconds) {
  const safe = Math.max(0, Math.floor(Number.isFinite(totalSeconds) ? totalSeconds : 0));
  const hours = Math.floor(safe / 3600);
  const minutes = Math.floor((safe % 3600) / 60);
  const seconds = safe % 60;
  const pad = (n) => String(n).padStart(2, '0');

  if (hours > 0) {
    return `${hours}:${pad(minutes)}:${pad(seconds)}`;
  }
  return `${pad(minutes)}:${pad(seconds)}`;
}

/**
 * Reactive, dirty-checked state container powering the game HUD.
 * Emits updates only when a displayed value changes so 60fps loops stay light.
 */
export class HudState {
  constructor(options = {}) {
    this._listeners = new Set();
    this._lastEmitKey = '';
    this.reset(options);
  }

  reset(options = {}) {
    this.level = Math.max(1, Math.floor(options.level ?? 1));
    this.eraName = options.eraName ?? 'Antiquity';
    this.score = Math.max(0, Math.floor(options.score ?? 0));
    this.lastScoreDelta = 0;
    this.elapsedSeconds = Math.max(0, options.elapsedSeconds ?? 0);
    this.timeLimitSeconds = options.timeLimitSeconds ?? null;
    this.progressCurrent = Math.max(0, options.progressCurrent ?? 0);
    this.progressTotal = Math.max(1, options.progressTotal ?? 5);
    this.mistakes = Math.max(0, Math.floor(options.mistakes ?? 0));
    this.maxMistakes = Math.max(1, Math.floor(options.maxMistakes ?? 3));
    this.instruction =
      options.instruction ?? 'Move to the golden waypoints to chart each landmark';
    this.instructionTone = options.instructionTone ?? 'default';

    this._lastEmitKey = '';
    this._emitIfChanged(true);
  }

  getProgressRatio() {
    return clamp(this.progressCurrent / Math.max(1, this.progressTotal), 0, 1);
  }

  getProgressPercent() {
    return Math.round(this.getProgressRatio() * 100);
  }

  getDisplaySeconds() {
    if (typeof this.timeLimitSeconds === 'number' && this.timeLimitSeconds > 0) {
      return Math.max(0, this.timeLimitSeconds - this.elapsedSeconds);
    }
    return this.elapsedSeconds;
  }

  isTimeWarning() {
    return (
      typeof this.timeLimitSeconds === 'number' &&
      this.timeLimitSeconds > 0 &&
      this.getDisplaySeconds() <= 15
    );
  }

  isMistakeWarning() {
    return this.mistakes >= Math.max(1, this.maxMistakes - 1);
  }

  setLevel(level, eraName = this.eraName) {
    this.level = Math.max(1, Math.floor(level));
    this.eraName = eraName;
    this._emitIfChanged();
  }

  setScore(score) {
    const next = Math.max(0, Math.floor(score));
    this.lastScoreDelta = next - this.score;
    this.score = next;
    this._emitIfChanged();
  }

  addScore(delta) {
    const safeDelta = Math.floor(Number.isFinite(delta) ? delta : 0);
    if (safeDelta === 0) return;
    this.lastScoreDelta = safeDelta;
    this.score = Math.max(0, this.score + safeDelta);
    this._emitIfChanged(true);
  }

  setProgress(current, total = this.progressTotal) {
    this.progressTotal = Math.max(1, Math.floor(total));
    this.progressCurrent = clamp(Math.floor(current), 0, this.progressTotal);
    this._emitIfChanged();
  }

  incrementProgress(amount = 1) {
    this.setProgress(this.progressCurrent + amount, this.progressTotal);
  }

  setMistakes(count, max = this.maxMistakes) {
    this.maxMistakes = Math.max(1, Math.floor(max));
    this.mistakes = clamp(Math.floor(count), 0, this.maxMistakes);
    this._emitIfChanged();
  }

  recordMistake(amount = 1) {
    const before = this.mistakes;
    this.setMistakes(this.mistakes + amount, this.maxMistakes);
    return this.mistakes > before;
  }

  setInstruction(text, tone = 'default') {
    this.instruction = String(text ?? '');
    this.instructionTone = tone;
    this._emitIfChanged();
  }

  tick(dt) {
    if (!Number.isFinite(dt) || dt <= 0) return;
    this.elapsedSeconds += dt;
    this._emitIfChanged();
  }

  getSnapshot() {
    const displaySeconds = this.getDisplaySeconds();
    return {
      level: this.level,
      eraName: this.eraName,
      score: this.score,
      lastScoreDelta: this.lastScoreDelta,
      elapsedSeconds: this.elapsedSeconds,
      displaySeconds,
      formattedTimer: formatTimer(displaySeconds),
      timeWarning: this.isTimeWarning(),
      progressCurrent: this.progressCurrent,
      progressTotal: this.progressTotal,
      progressPercent: this.getProgressPercent(),
      mistakes: this.mistakes,
      maxMistakes: this.maxMistakes,
      mistakeWarning: this.isMistakeWarning(),
      instruction: this.instruction,
      instructionTone: this.instructionTone,
    };
  }

  _buildKey(snap) {
    return [
      snap.level,
      snap.eraName,
      snap.score,
      snap.formattedTimer,
      snap.timeWarning ? 1 : 0,
      snap.progressCurrent,
      snap.progressTotal,
      snap.mistakes,
      snap.maxMistakes,
      snap.instruction,
      snap.instructionTone,
    ].join('|');
  }

  _emitIfChanged(force = false) {
    const snap = this.getSnapshot();
    const key = this._buildKey(snap);
    if (!force && key === this._lastEmitKey) return;
    this._lastEmitKey = key;

    for (const listener of this._listeners) {
      listener(snap);
    }
  }

  onChange(listener) {
    if (typeof listener !== 'function') {
      throw new TypeError('HudState listener must be a function.');
    }
    this._listeners.add(listener);
    listener(this.getSnapshot());
    return () => this._listeners.delete(listener);
  }

  dispose() {
    this._listeners.clear();
  }
}
