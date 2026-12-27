/**
 * Manages the title screen overlay, Instructions modal, Game Over summary modal,
 * persistent sound toggle UI, and synchronization with the GameStateMachine.
 */
export class MenuController {
  constructor(options = {}) {
    this.doc = options.document ?? globalThis.document;
    this.win = options.window ?? globalThis;
    this.audio = options.audio ?? null;
    this.onStartGame = options.onStartGame ?? (() => {});
    this.onReturnToMenu = options.onReturnToMenu ?? (() => {});
    this.onTogglePause = options.onTogglePause ?? (() => {});
    this.onRetryGame = options.onRetryGame ?? (() => this.onStartGame());

    this.body = this.doc.body;
    this.titleOverlay = this.doc.getElementById('title-overlay');
    this.gameHud = this.doc.getElementById('game-hud');
    this.playButton = this.doc.getElementById('play-button');
    this.instructionsButton = this.doc.getElementById('instructions-button');
    this.instructionsModal = this.doc.getElementById('instructions-modal');
    this.instructionsClose = this.doc.getElementById('instructions-close');
    this.instructionsDone = this.doc.getElementById('instructions-done');
    this.gameOverModal = this.doc.getElementById('gameover-modal');
    this.gameOverSummary = this.doc.getElementById('gameover-summary');
    this.gameOverMenu = this.doc.getElementById('gameover-menu');
    this.gameOverRetry = this.doc.getElementById('gameover-retry');
    this.soundToggle = this.doc.getElementById('sound-toggle');
    this.soundLabel = this.soundToggle?.querySelector('.sound-label') ?? null;
    this.menuButton = this.doc.getElementById('menu-button');
    this.pauseButton = this.doc.getElementById('pause-toggle');

    this.screen = 'title';
    this.instructionsOpen = false;
    this._transitioning = false;

    this._onPlay = this._handlePlay.bind(this);
    this._onOpenInstructions = () => this.openInstructions();
    this._onCloseInstructions = () => this.closeInstructions();
    this._onModalBackdropClick = (event) => {
      if (event.target === this.instructionsModal) {
        this.closeInstructions();
      }
    };
    this._onSoundToggle = () => this.toggleSound();
    this._onMenuClick = () => this.requestMenu();
    this._onPauseClick = () => {
      this.audio?.playClick();
      this.onTogglePause();
    };
    this._onRetryClick = () => {
      this.audio?.unlock();
      this.audio?.playStart();
      this.onRetryGame();
    };
    this._onHover = () => {
      this.audio?.playHover();
    };
    this._onKeyDown = this._handleKeyDown.bind(this);

    this._bindEvents();
    this.syncSoundUI(this.audio ? this.audio.isMuted() : false);
    this.syncGameState('title');
  }

  _bindEvents() {
    this.playButton?.addEventListener('click', this._onPlay);
    this.instructionsButton?.addEventListener('click', this._onOpenInstructions);
    this.instructionsClose?.addEventListener('click', this._onCloseInstructions);
    this.instructionsDone?.addEventListener('click', this._onCloseInstructions);
    this.instructionsModal?.addEventListener('click', this._onModalBackdropClick);
    this.soundToggle?.addEventListener('click', this._onSoundToggle);
    this.menuButton?.addEventListener('click', this._onMenuClick);
    this.pauseButton?.addEventListener('click', this._onPauseClick);
    this.gameOverMenu?.addEventListener('click', this._onMenuClick);
    this.gameOverRetry?.addEventListener('click', this._onRetryClick);

    const hoverButtons = [
      this.playButton,
      this.instructionsButton,
      this.instructionsDone,
      this.soundToggle,
      this.menuButton,
      this.pauseButton,
      this.gameOverMenu,
      this.gameOverRetry,
    ];
    for (const button of hoverButtons) {
      button?.addEventListener('pointerenter', this._onHover);
    }

    this.win.addEventListener?.('keydown', this._onKeyDown);
  }

  setTransitioning(transitioning) {
    this._transitioning = Boolean(transitioning);
    if (this._transitioning) {
      this.titleOverlay?.classList.add('is-leaving');
    } else {
      this.titleOverlay?.classList.remove('is-leaving');
    }
  }

  syncGameState(state, data = null) {
    this.screen = state;
    if (this.body) {
      this.body.dataset.screen = state;
    }

    if (state === 'title' || state === 'loading') {
      this.titleOverlay?.removeAttribute('hidden');
      this.titleOverlay?.classList.remove('is-leaving');
      this.gameHud?.setAttribute('hidden', '');
      this.gameOverModal?.setAttribute('hidden', '');
      this.syncPauseUI(false);
    } else if (state === 'playing' || state === 'paused') {
      this.closeInstructions(false);
      this.titleOverlay?.setAttribute('hidden', '');
      this.titleOverlay?.classList.remove('is-leaving');
      this.gameOverModal?.setAttribute('hidden', '');
      this.gameHud?.removeAttribute('hidden');
      this.syncPauseUI(state === 'paused');
    } else if (state === 'gameover') {
      this.closeInstructions(false);
      this.titleOverlay?.setAttribute('hidden', '');
      this.gameHud?.setAttribute('hidden', '');
      if (this.gameOverSummary && data?.summary) {
        this.gameOverSummary.textContent = data.summary;
      }
      this.gameOverModal?.removeAttribute('hidden');
      this.gameOverRetry?.focus({ preventScroll: true });
    }
  }

  _handlePlay() {
    if (this.screen !== 'title' || this._transitioning) return;
    this.audio?.unlock();
    this.audio?.playStart();
    this.closeInstructions(false);
    this.onStartGame();
  }

  requestMenu() {
    if (this._transitioning) return;
    this.audio?.playClick();
    this.onReturnToMenu();
  }

  showTitle() {
    this.syncGameState('title');
    this.playButton?.focus({ preventScroll: true });
  }

  openInstructions() {
    if (this.instructionsOpen || this._transitioning) return;
    this.audio?.unlock();
    this.audio?.playClick();
    this.instructionsOpen = true;
    this.instructionsModal?.removeAttribute('hidden');
    this.instructionsClose?.focus({ preventScroll: true });
  }

  closeInstructions(restoreFocus = true) {
    if (!this.instructionsOpen) return;
    this.audio?.playClick();
    this.instructionsOpen = false;
    this.instructionsModal?.setAttribute('hidden', '');
    if (restoreFocus) {
      this.instructionsButton?.focus({ preventScroll: true });
    }
  }

  toggleSound() {
    if (!this.audio) return;
    const muted = this.audio.toggleMute();
    this.syncSoundUI(muted);
    if (!muted) {
      this.audio.playClick();
    }
  }

  syncSoundUI(muted) {
    if (!this.soundToggle) return;
    this.soundToggle.setAttribute('aria-pressed', String(muted));
    this.soundToggle.setAttribute(
      'aria-label',
      muted ? 'Turn sound on' : 'Turn sound off'
    );
    if (this.soundLabel) {
      this.soundLabel.textContent = muted ? 'Sound Off' : 'Sound On';
    }
  }

  syncPauseUI(paused) {
    if (!this.pauseButton) return;
    this.pauseButton.textContent = paused ? 'Resume' : 'Pause';
    this.pauseButton.setAttribute('aria-pressed', String(paused));
  }

  _handleKeyDown(event) {
    if (event.code === 'KeyM') {
      event.preventDefault();
      this.toggleSound();
      return;
    }

    if (event.code === 'Escape' && this.instructionsOpen) {
      event.preventDefault();
      this.closeInstructions();
      return;
    }

    if (
      this.screen === 'title' &&
      !this.instructionsOpen &&
      !this._transitioning &&
      event.code === 'Enter' &&
      this.doc.activeElement?.tagName !== 'BUTTON'
    ) {
      event.preventDefault();
      this._handlePlay();
    }
  }

  dispose() {
    this.playButton?.removeEventListener('click', this._onPlay);
    this.instructionsButton?.removeEventListener('click', this._onOpenInstructions);
    this.instructionsClose?.removeEventListener('click', this._onCloseInstructions);
    this.instructionsDone?.removeEventListener('click', this._onCloseInstructions);
    this.instructionsModal?.removeEventListener('click', this._onModalBackdropClick);
    this.soundToggle?.removeEventListener('click', this._onSoundToggle);
    this.menuButton?.removeEventListener('click', this._onMenuClick);
    this.pauseButton?.removeEventListener('click', this._onPauseClick);
    this.gameOverMenu?.removeEventListener('click', this._onMenuClick);
    this.gameOverRetry?.removeEventListener('click', this._onRetryClick);

    const hoverButtons = [
      this.playButton,
      this.instructionsButton,
      this.instructionsDone,
      this.soundToggle,
      this.menuButton,
      this.pauseButton,
      this.gameOverMenu,
      this.gameOverRetry,
    ];
    for (const button of hoverButtons) {
      button?.removeEventListener('pointerenter', this._onHover);
    }

    this.win.removeEventListener?.('keydown', this._onKeyDown);
  }
}
