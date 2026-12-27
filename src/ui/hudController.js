/**
 * Synchronizes a HudState instance with the DOM HUD elements,
 * applying accessible progress semantics and subtle feedback animations.
 */
export class HudController {
  constructor(options = {}) {
    this.doc = options.document ?? globalThis.document;
    this.hudState = options.hudState ?? null;

    this.levelValue = this.doc.getElementById('hud-level');
    this.eraValue = this.doc.getElementById('hud-era');
    this.scoreCard = this.doc.getElementById('hud-score-card');
    this.scoreValue = this.doc.getElementById('hud-score');
    this.scoreDelta = this.doc.getElementById('hud-score-delta');
    this.timerCard = this.doc.getElementById('hud-timer-card');
    this.timerValue = this.doc.getElementById('hud-timer');
    this.progressTrack = this.doc.getElementById('hud-progress-track');
    this.progressFill = this.doc.getElementById('hud-progress-fill');
    this.progressText = this.doc.getElementById('hud-progress-text');
    this.mistakesCard = this.doc.getElementById('hud-mistakes-card');
    this.mistakesValue = this.doc.getElementById('hud-mistakes');
    this.mistakesPips = this.doc.getElementById('hud-mistake-pips');
    this.instructionBar = this.doc.getElementById('hud-instruction');
    this.instructionText = this.doc.getElementById('hud-instruction-text');

    this._lastScore = null;
    this._lastMistakes = null;
    this._deltaTimer = null;
    this._popTimer = null;
    this._shakeTimer = null;
    this._unsubscribe = null;

    if (this.hudState) {
      this._unsubscribe = this.hudState.onChange((snapshot) => this.render(snapshot));
    }
  }

  _pulseElement(el, className, timerKey, durationMs = 360) {
    if (!el?.classList) return;
    if (this[timerKey] !== null) {
      clearTimeout(this[timerKey]);
    }
    el.classList.remove(className);
    // Force a style flush only if supported by a real DOM.
    if (typeof el.offsetWidth === 'number') {
      void el.offsetWidth;
    }
    el.classList.add(className);
    this[timerKey] = setTimeout(() => {
      this[timerKey] = null;
      el.classList.remove(className);
    }, durationMs);
  }

  _renderMistakePips(mistakes, maxMistakes) {
    if (!this.mistakesPips) return;
    if (this.mistakesPips.children?.length !== maxMistakes) {
      this.mistakesPips.innerHTML = '';
      for (let i = 0; i < maxMistakes; i += 1) {
        const pip = this.doc.createElement('span');
        pip.className = 'mistake-pip';
        pip.setAttribute('aria-hidden', 'true');
        this.mistakesPips.appendChild(pip);
      }
    }
    const items = this.mistakesPips.children ?? [];
    for (let i = 0; i < items.length; i += 1) {
      const pip = items[i];
      if (!pip?.classList) continue;
      if (i < mistakes) {
        pip.classList.add('is-used');
      } else {
        pip.classList.remove('is-used');
      }
    }
  }

  render(snapshot) {
    if (this.levelValue) {
      this.levelValue.textContent = `LVL ${snapshot.level}`;
    }
    if (this.eraValue) {
      this.eraValue.textContent = snapshot.eraName;
    }

    if (this.scoreValue) {
      this.scoreValue.textContent = snapshot.score.toLocaleString();
    }
    if (
      this._lastScore !== null &&
      snapshot.score > this._lastScore &&
      snapshot.lastScoreDelta > 0
    ) {
      this._pulseElement(this.scoreCard, 'is-pop', '_popTimer', 360);
      if (this.scoreDelta) {
        this.scoreDelta.textContent = `+${snapshot.lastScoreDelta}`;
        this._pulseElement(this.scoreDelta, 'is-visible', '_deltaTimer', 850);
      }
    }
    this._lastScore = snapshot.score;

    if (this.timerValue) {
      this.timerValue.textContent = snapshot.formattedTimer;
    }
    if (this.timerCard?.classList) {
      if (snapshot.timeWarning) {
        this.timerCard.classList.add('is-warning');
      } else {
        this.timerCard.classList.remove('is-warning');
      }
    }

    if (this.progressFill?.style) {
      this.progressFill.style.width = `${snapshot.progressPercent}%`;
    }
    if (this.progressTrack) {
      this.progressTrack.setAttribute('aria-valuemin', '0');
      this.progressTrack.setAttribute('aria-valuemax', String(snapshot.progressTotal));
      this.progressTrack.setAttribute('aria-valuenow', String(snapshot.progressCurrent));
      this.progressTrack.setAttribute(
        'aria-valuetext',
        `${snapshot.progressCurrent} of ${snapshot.progressTotal} (${snapshot.progressPercent}%)`
      );
    }
    if (this.progressText) {
      this.progressText.textContent = `${snapshot.progressCurrent} / ${snapshot.progressTotal}`;
    }

    if (this.mistakesValue) {
      this.mistakesValue.textContent = `${snapshot.mistakes}/${snapshot.maxMistakes}`;
    }
    this._renderMistakePips(snapshot.mistakes, snapshot.maxMistakes);
    if (this.mistakesCard?.classList) {
      if (snapshot.mistakeWarning) {
        this.mistakesCard.classList.add('is-warning');
      } else {
        this.mistakesCard.classList.remove('is-warning');
      }
    }
    if (this._lastMistakes !== null && snapshot.mistakes > this._lastMistakes) {
      this._pulseElement(this.mistakesCard, 'is-shake', '_shakeTimer', 420);
    }
    this._lastMistakes = snapshot.mistakes;

    if (this.instructionText) {
      this.instructionText.textContent = snapshot.instruction;
    }
    if (this.instructionBar) {
      this.instructionBar.dataset.tone = snapshot.instructionTone;
    }
  }

  dispose() {
    if (this._unsubscribe) {
      this._unsubscribe();
      this._unsubscribe = null;
    }
    for (const timerKey of ['_deltaTimer', '_popTimer', '_shakeTimer']) {
      if (this[timerKey] !== null) {
        clearTimeout(this[timerKey]);
        this[timerKey] = null;
      }
    }
  }
}
