import { CONFIG } from './config.js';
import { AudioManager } from './core/audio.js';
import { CanvasManager } from './core/canvas.js';
import { GameEngine } from './core/engine.js';
import { HudState } from './core/hudState.js';
import { InputManager } from './core/input.js';
import { SceneManager } from './core/sceneManager.js';
import { GAME_STATES, GameStateMachine } from './core/stateMachine.js';
import { TitleScene } from './scenes/titleScene.js';
import { WelcomeScene } from './scenes/welcomeScene.js';
import { HudController } from './ui/hudController.js';
import { MenuController } from './ui/menuController.js';

function bootstrap() {
  const canvas = document.getElementById('game-canvas');
  if (!canvas) {
    throw new Error('Could not find #game-canvas in the document.');
  }

  const stateMachine = new GameStateMachine(GAME_STATES.LOADING);
  const hudState = new HudState();
  const hudController = new HudController({ document, hudState });
  const audio = new AudioManager();

  let engine = null;
  let menu = null;

  const motionQuery =
    typeof window.matchMedia === 'function'
      ? window.matchMedia('(prefers-reduced-motion: reduce)')
      : null;

  const canvasManager = new CanvasManager(canvas, {
    virtualWidth: CONFIG.virtualWidth,
    virtualHeight: CONFIG.virtualHeight,
    maxDpr: CONFIG.maxDpr,
    onResize: (layout) => {
      engine?.handleResize(layout);
    },
  });

  const input = new InputManager(canvas, {
    mapPointer: (clientX, clientY) => canvasManager.screenToWorld(clientX, clientY),
    onActionKey: (code) => {
      if (!engine || sceneManager.isTransitioning()) return;

      if (code === 'Space' || code === 'KeyP') {
        if (stateMachine.is(GAME_STATES.PLAYING)) {
          stateMachine.transition(GAME_STATES.PAUSED);
        } else if (stateMachine.is(GAME_STATES.PAUSED)) {
          stateMachine.transition(GAME_STATES.PLAYING);
        }
      } else if (code === 'KeyR' && stateMachine.is(GAME_STATES.PLAYING)) {
        playScene.reset();
      }
    },
    onPointerAction: (worldPoint) => {
      if (stateMachine.is(GAME_STATES.PLAYING) && !sceneManager.isTransitioning()) {
        playScene.setTarget(worldPoint);
      }
    },
  });

  const titleScene = new TitleScene(input, {
    reducedMotion: Boolean(motionQuery?.matches),
  });
  const playScene = new WelcomeScene(input, {
    hudState,
    audio,
    maxMistakes: 3,
    onGameOver: (payload) => {
      if (stateMachine.canTransition(GAME_STATES.GAMEOVER)) {
        stateMachine.transition(GAME_STATES.GAMEOVER, payload);
      }
    },
  });

  const sceneManager = new SceneManager({
    onTransitionStart: () => {
      menu?.setTransitioning(true);
      input.setEnabled(false);
    },
    onTransitionMidpoint: ({ to, data }) => {
      if (to === 'play') {
        if (stateMachine.canTransition(GAME_STATES.PLAYING)) {
          stateMachine.transition(GAME_STATES.PLAYING, data);
        } else {
          menu?.syncGameState(GAME_STATES.PLAYING, data);
        }
      } else if (to === 'title') {
        if (stateMachine.canTransition(GAME_STATES.TITLE)) {
          stateMachine.transition(GAME_STATES.TITLE, data);
        } else {
          menu?.syncGameState(GAME_STATES.TITLE, data);
        }
      }
    },
    onTransitionComplete: ({ to }) => {
      menu?.setTransitioning(false);
      input.setEnabled(to === 'play' || to === 'title');
      if (to === 'play') {
        canvas.focus({ preventScroll: true });
      }
    },
  });

  sceneManager.register('title', titleScene).register('play', playScene);

  stateMachine.onChange(({ to, data }) => {
    menu?.syncGameState(to, data);

    if (to === GAME_STATES.PAUSED) {
      engine?.pause();
      input.clear();
    } else if (to === GAME_STATES.PLAYING) {
      engine?.resume();
      input.setEnabled(!sceneManager.isTransitioning());
    } else if (to === GAME_STATES.TITLE) {
      engine?.resume();
      input.setEnabled(!sceneManager.isTransitioning());
    } else if (to === GAME_STATES.GAMEOVER) {
      engine?.pause();
      input.setEnabled(false);
    }
  });

  const handleMotionChange = (event) => {
    titleScene.setReducedMotion(event.matches);
  };
  motionQuery?.addEventListener?.('change', handleMotionChange);

  engine = new GameEngine({
    canvasManager,
    sceneManager,
    stateMachine,
    input,
    fixedStepSeconds: CONFIG.fixedStepSeconds,
    maxDeltaSeconds: CONFIG.maxDeltaSeconds,
    maxSubSteps: 5,
    autoPauseOnHide: false,
    onError: (error) => {
      console.error('History Quest render loop error:', error);
    },
  });

  menu = new MenuController({
    document,
    audio,
    onStartGame: () => {
      if (sceneManager.isTransitioning()) return;
      engine.resume();
      sceneManager.transitionTo('play', {
        type: 'iris',
        duration: motionQuery?.matches ? 0.1 : 0.65,
      });
    },
    onRetryGame: () => {
      if (sceneManager.isTransitioning()) return;
      playScene.reset();
      stateMachine.transition(GAME_STATES.PLAYING);
      canvas.focus({ preventScroll: true });
    },
    onReturnToMenu: () => {
      if (sceneManager.isTransitioning()) return;
      engine.resume();
      sceneManager.transitionTo('title', {
        type: 'parchment',
        duration: motionQuery?.matches ? 0.1 : 0.55,
      });
    },
    onTogglePause: () => {
      if (stateMachine.is(GAME_STATES.PLAYING)) {
        stateMachine.transition(GAME_STATES.PAUSED);
      } else if (stateMachine.is(GAME_STATES.PAUSED)) {
        stateMachine.transition(GAME_STATES.PLAYING);
        canvas.focus({ preventScroll: true });
      }
    },
  });

  sceneManager.transitionTo('title', { duration: 0 });
  sceneManager.onResize(canvasManager.getLayout());
  stateMachine.transition(GAME_STATES.TITLE);

  const cleanup = () => {
    motionQuery?.removeEventListener?.('change', handleMotionChange);
    engine.destroy();
    sceneManager.dispose();
    stateMachine.dispose();
    hudController.dispose();
    hudState.dispose();
    menu.dispose();
    input.dispose();
    canvasManager.dispose();
    audio.dispose();
  };

  window.addEventListener('pagehide', cleanup, { once: true });

  engine.start();
}

bootstrap();
