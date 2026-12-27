import { CONFIG } from './config.js';
import { CanvasManager } from './core/canvas.js';
import { GameEngine } from './core/engine.js';
import { InputManager } from './core/input.js';
import { WelcomeScene } from './scenes/welcomeScene.js';

function bootstrap() {
  const canvas = document.getElementById('game-canvas');
  const pauseButton = document.getElementById('pause-toggle');

  if (!canvas) {
    throw new Error('Could not find #game-canvas in the document.');
  }

  const canvasManager = new CanvasManager(canvas, {
    virtualWidth: CONFIG.virtualWidth,
    virtualHeight: CONFIG.virtualHeight,
    maxDpr: CONFIG.maxDpr,
  });

  let scene = null;
  let engine = null;

  const syncPauseButton = (paused) => {
    if (!pauseButton) return;
    pauseButton.textContent = paused ? 'Resume' : 'Pause';
    pauseButton.setAttribute('aria-pressed', String(paused));
  };

  const input = new InputManager(canvas, {
    mapPointer: (clientX, clientY) => canvasManager.screenToWorld(clientX, clientY),
    onActionKey: (code) => {
      if ((code === 'Space' || code === 'KeyP') && engine) {
        engine.togglePause();
      }
    },
    onPointerAction: (worldPoint) => {
      if (scene && engine && !engine.paused) {
        scene.setTarget(worldPoint);
      }
    },
  });

  scene = new WelcomeScene(input);

  engine = new GameEngine({
    canvasManager,
    scene,
    fixedStepSeconds: CONFIG.fixedStepSeconds,
    maxDeltaSeconds: CONFIG.maxDeltaSeconds,
    onStateChange: (state) => {
      syncPauseButton(state.paused);
    },
  });

  if (pauseButton) {
    pauseButton.addEventListener('click', () => {
      engine.togglePause();
      canvas.focus({ preventScroll: true });
    });
  }

  const cleanup = () => {
    engine.stop();
    input.dispose();
    canvasManager.dispose();
  };

  window.addEventListener('pagehide', cleanup, { once: true });

  engine.start();
}

bootstrap();
