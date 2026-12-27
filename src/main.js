import { CONFIG } from './config.js';
import { AudioManager } from './core/audio.js';
import { CanvasManager } from './core/canvas.js';
import { GameEngine } from './core/engine.js';
import { InputManager } from './core/input.js';
import { TitleScene } from './scenes/titleScene.js';
import { WelcomeScene } from './scenes/welcomeScene.js';
import { MenuController } from './ui/menuController.js';

function bootstrap() {
  const canvas = document.getElementById('game-canvas');
  if (!canvas) {
    throw new Error('Could not find #game-canvas in the document.');
  }

  const canvasManager = new CanvasManager(canvas, {
    virtualWidth: CONFIG.virtualWidth,
    virtualHeight: CONFIG.virtualHeight,
    maxDpr: CONFIG.maxDpr,
  });

  const audio = new AudioManager();

  let mode = 'title';
  let engine = null;
  let menu = null;

  const motionQuery =
    typeof window.matchMedia === 'function'
      ? window.matchMedia('(prefers-reduced-motion: reduce)')
      : null;

  const input = new InputManager(canvas, {
    mapPointer: (clientX, clientY) => canvasManager.screenToWorld(clientX, clientY),
    onActionKey: (code) => {
      if (mode === 'playing' && (code === 'Space' || code === 'KeyP') && engine) {
        engine.togglePause();
      }
    },
    onPointerAction: (worldPoint) => {
      if (mode === 'playing' && engine && !engine.paused) {
        playScene.setTarget(worldPoint);
      }
    },
  });

  const titleScene = new TitleScene(input, {
    reducedMotion: Boolean(motionQuery?.matches),
  });
  const playScene = new WelcomeScene(input);

  const handleMotionChange = (event) => {
    titleScene.setReducedMotion(event.matches);
  };
  motionQuery?.addEventListener?.('change', handleMotionChange);

  engine = new GameEngine({
    canvasManager,
    scene: titleScene,
    fixedStepSeconds: CONFIG.fixedStepSeconds,
    maxDeltaSeconds: CONFIG.maxDeltaSeconds,
    onStateChange: (state) => {
      menu?.syncPauseUI(state.paused);
    },
  });

  menu = new MenuController({
    document,
    audio,
    onStartGame: () => {
      mode = 'playing';
      engine.resume();
      engine.setScene(playScene);
      canvas.focus({ preventScroll: true });
    },
    onReturnToMenu: () => {
      mode = 'title';
      engine.resume();
      engine.setScene(titleScene);
    },
    onTogglePause: () => {
      if (mode === 'playing') {
        engine.togglePause();
        canvas.focus({ preventScroll: true });
      }
    },
  });

  const cleanup = () => {
    motionQuery?.removeEventListener?.('change', handleMotionChange);
    engine.stop();
    menu.dispose();
    input.dispose();
    canvasManager.dispose();
    audio.dispose();
  };

  window.addEventListener('pagehide', cleanup, { once: true });

  engine.start();
}

bootstrap();
