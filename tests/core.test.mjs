import test from 'node:test';
import assert from 'node:assert/strict';

import { clamp, lerp, distance, wrap, createSeededRandom } from '../src/utils/math.js';
import { AudioManager } from '../src/core/audio.js';
import {
  CanvasManager,
  computeViewportLayout,
  screenPointToWorld,
  worldPointToScreen,
} from '../src/core/canvas.js';
import { GameEngine } from '../src/core/engine.js';
import { InputManager } from '../src/core/input.js';
import { SceneManager } from '../src/core/sceneManager.js';
import { GAME_STATES, GameStateMachine } from '../src/core/stateMachine.js';
import { TitleScene } from '../src/scenes/titleScene.js';
import { WelcomeScene } from '../src/scenes/welcomeScene.js';
import { HudState, formatTimer } from '../src/core/hudState.js';
import { HudController } from '../src/ui/hudController.js';

function createMockCanvasContext() {
  const calls = [];
  const gradient = { addColorStop: () => {} };
  const ctx = new Proxy(
    {},
    {
      get(_, prop) {
        if (prop === 'createLinearGradient' || prop === 'createRadialGradient') {
          return () => gradient;
        }
        if (typeof prop === 'string') {
          return (...args) => calls.push([prop, args]);
        }
        return undefined;
      },
      set() {
        return true;
      },
    }
  );
  return { ctx, calls };
}

function createEventTarget() {
  const listeners = new Map();
  return {
    addEventListener(type, fn) {
      if (!listeners.has(type)) listeners.set(type, new Set());
      listeners.get(type).add(fn);
    },
    removeEventListener(type, fn) {
      listeners.get(type)?.delete(fn);
    },
    emit(type, event = {}) {
      for (const fn of listeners.get(type) ?? []) {
        fn(event);
      }
    },
    listenerCount(type) {
      return listeners.get(type)?.size ?? 0;
    },
  };
}

test('math utilities handle standard and edge cases', () => {
  assert.equal(clamp(5, 0, 10), 5);
  assert.equal(clamp(-3, 0, 10), 0);
  assert.equal(clamp(15, 0, 10), 10);
  assert.throws(() => clamp(1, 5, 2), RangeError);

  assert.equal(lerp(10, 20, 0), 10);
  assert.equal(lerp(10, 20, 0.5), 15);
  assert.equal(lerp(10, 20, 1), 20);

  assert.equal(distance(0, 0, 3, 4), 5);

  assert.equal(wrap(10, 0, 10), 0);
  assert.equal(wrap(-1, 0, 10), 9);
  assert.equal(wrap(12.5, 0, 10), 2.5);
  assert.throws(() => wrap(1, 5, 5), RangeError);

  const randA = createSeededRandom(42);
  const randB = createSeededRandom(42);
  const seqA = [randA(), randA(), randA()];
  const seqB = [randB(), randB(), randB()];
  assert.deepEqual(seqA, seqB);
  for (const val of seqA) {
    assert.ok(val >= 0 && val < 1);
  }
});

test('computeViewportLayout scales responsively, computes visibleBounds, and round-trips coordinates', () => {
  const desktop = computeViewportLayout(1280, 720, 1280, 720, 3, 2);
  assert.equal(desktop.dpr, 2);
  assert.equal(desktop.pixelWidth, 2560);
  assert.equal(desktop.pixelHeight, 1440);
  assert.equal(desktop.scale, 1);
  assert.deepEqual(desktop.visibleBounds, {
    left: 0,
    top: 0,
    right: 1280,
    bottom: 720,
    width: 1280,
    height: 720,
  });

  const mobile = computeViewportLayout(400, 800, 1280, 720, 2, 2);
  assert.equal(mobile.scale, 400 / 1280);
  assert.ok(mobile.offsetY > 0);
  assert.ok(mobile.visibleBounds.top < 0);
  assert.ok(mobile.visibleBounds.bottom > 720);

  const screenPt = worldPointToScreen(640, 360, mobile);
  const backToWorld = screenPointToWorld(screenPt.x, screenPt.y, mobile);
  assert.ok(Math.abs(backToWorld.x - 640) < 1e-6);
  assert.ok(Math.abs(backToWorld.y - 360) < 1e-6);

  const tiny = computeViewportLayout(0, 0, 1280, 720, 0, 2);
  assert.equal(tiny.cssWidth, 1);
  assert.equal(tiny.cssHeight, 1);
  assert.equal(tiny.dpr, 1);
});

test('CanvasManager deduplicates resizes and reacts to dynamic DPR changes', () => {
  const { ctx } = createMockCanvasContext();
  const win = createEventTarget();
  let dprQuery = null;
  win.innerWidth = 1000;
  win.innerHeight = 600;
  win.devicePixelRatio = 1;
  win.matchMedia = () => {
    dprQuery = createEventTarget();
    return dprQuery;
  };

  const canvas = {
    width: 0,
    height: 0,
    parentElement: { clientWidth: 1000, clientHeight: 600 },
    getContext: () => ctx,
    getBoundingClientRect: () => ({ left: 0, top: 0 }),
  };

  let resizeCount = 0;
  const manager = new CanvasManager(canvas, {
    window: win,
    virtualWidth: 1280,
    virtualHeight: 720,
    maxDpr: 2,
    onResize: () => {
      resizeCount += 1;
    },
  });

  assert.equal(resizeCount, 1);
  assert.equal(canvas.width, 1000);
  assert.equal(canvas.height, 600);

  // Redundant resize with same dimensions and DPR should not trigger onResize.
  manager.resize();
  assert.equal(resizeCount, 1);

  // Moving to a 2x Retina display triggers resize & updates pixel buffer.
  win.devicePixelRatio = 2;
  dprQuery.emit('change');
  assert.equal(resizeCount, 2);
  assert.equal(canvas.width, 2000);
  assert.equal(canvas.height, 1200);

  manager.dispose();
  assert.equal(win.listenerCount('resize'), 0);
  assert.equal(win.listenerCount('orientationchange'), 0);
});

test('GameStateMachine enforces valid transitions and tracks time in state', () => {
  const fsm = new GameStateMachine(GAME_STATES.LOADING);
  const log = [];
  const unsubscribe = fsm.onChange((ev) => log.push(`${ev.from}->${ev.to}`));

  // Invalid transition from loading directly to playing.
  assert.equal(fsm.canTransition(GAME_STATES.PLAYING), false);
  assert.equal(fsm.transition(GAME_STATES.PLAYING), false);

  assert.equal(fsm.transition(GAME_STATES.TITLE), true);
  fsm.update(1.5);
  assert.equal(fsm.timeInState, 1.5);

  assert.equal(fsm.transition(GAME_STATES.PLAYING), true);
  assert.equal(fsm.previous, GAME_STATES.TITLE);
  assert.equal(fsm.timeInState, 0);

  assert.equal(fsm.transition(GAME_STATES.PAUSED), true);
  assert.equal(fsm.transition(GAME_STATES.PLAYING), true);
  assert.equal(fsm.transition(GAME_STATES.GAMEOVER, { summary: 'Done' }), true);
  assert.equal(fsm.transition(GAME_STATES.PLAYING), true);
  assert.equal(fsm.transition(GAME_STATES.TITLE), true);

  assert.deepEqual(log, [
    'loading->title',
    'title->playing',
    'playing->paused',
    'paused->playing',
    'playing->gameover',
    'gameover->playing',
    'playing->title',
  ]);

  unsubscribe();
  fsm.reset(GAME_STATES.LOADING);
  assert.equal(log.length, 7);
  fsm.dispose();
});

test('SceneManager runs lifecycle hooks, forwards resize/pause, and animates transitions', () => {
  const events = [];
  const makeScene = (name) => ({
    onEnter: () => events.push(`${name}:enter`),
    onExit: () => events.push(`${name}:exit`),
    onResize: (v) => events.push(`${name}:resize:${v.cssWidth}`),
    onPause: () => events.push(`${name}:pause`),
    onResume: () => events.push(`${name}:resume`),
    update: () => {},
    render: () => events.push(`${name}:render`),
  });

  const sm = new SceneManager({
    onTransitionStart: ({ to }) => events.push(`tr:start:${to}`),
    onTransitionMidpoint: ({ to }) => events.push(`tr:mid:${to}`),
    onTransitionComplete: ({ to }) => events.push(`tr:done:${to}`),
  });

  sm.register('title', makeScene('title')).register('play', makeScene('play'));
  sm.transitionTo('title', { duration: 0 });
  assert.equal(sm.getActiveName(), 'title');

  const view = computeViewportLayout(800, 600, 1280, 720, 1, 2);
  sm.onResize(view);
  sm.onPause();
  sm.onResume();

  // Animated iris transition swaps exactly at midpoint (0.2s of 0.4s).
  sm.transitionTo('play', { type: 'iris', duration: 0.4 });
  assert.equal(sm.isTransitioning(), true);
  sm.update(0.1, {});
  assert.equal(sm.getActiveName(), 'title');

  const { ctx, calls } = createMockCanvasContext();
  sm.render(ctx, view, {});
  assert.ok(calls.some(([name, args]) => name === 'fill' && args[0] === 'evenodd'));

  sm.update(0.15, {}); // crosses 0.2s midpoint
  assert.equal(sm.getActiveName(), 'play');
  assert.equal(sm.isTransitioning(), true);

  sm.update(0.2, {}); // finishes transition
  assert.equal(sm.isTransitioning(), false);

  // Parchment transition back renders radial gradient.
  sm.transitionTo('title', { type: 'parchment', duration: 0.4 });
  sm.update(0.1, {});
  const pMock = createMockCanvasContext();
  sm.render(pMock.ctx, view, {});
  assert.ok(pMock.calls.some(([name]) => name === 'fillRect'));

  assert.ok(events.includes('title:exit'));
  assert.ok(events.includes('play:resize:800'));
  assert.ok(events.includes('play:enter'));
  assert.ok(events.includes('tr:mid:play'));
  assert.ok(events.includes('tr:done:play'));
  assert.ok(events.includes('title:pause'));
  assert.ok(events.includes('title:resume'));

  sm.dispose();
});

test('InputManager tracks edge triggers, actions, multi-touch safety, and clears on blur/hide', () => {
  const win = createEventTarget();
  const doc = createEventTarget();
  doc.visibilityState = 'visible';
  doc.activeElement = null;
  const target = createEventTarget();
  target.focus = () => {};

  const input = new InputManager(target, {
    window: win,
    document: doc,
    mapPointer: (x, y) => ({ x, y }),
  });

  win.emit('keydown', { code: 'KeyD', preventDefault: () => {} });
  assert.equal(input.isKeyDown('KeyD'), true);
  assert.equal(input.wasKeyPressed('KeyD'), true);
  assert.equal(input.isActionDown('moveRight'), true);
  assert.deepEqual(input.getMovementVector(), { x: 1, y: 0 });

  input.flushEdges();
  assert.equal(input.wasKeyPressed('KeyD'), false);
  assert.equal(input.isKeyDown('KeyD'), true);

  // Diagonal movement is normalized.
  win.emit('keydown', { code: 'KeyW', preventDefault: () => {} });
  const diag = input.getMovementVector();
  assert.ok(Math.abs(Math.hypot(diag.x, diag.y) - 1) < 1e-6);

  // Visibility hidden clears stuck keys.
  doc.visibilityState = 'hidden';
  doc.emit('visibilitychange');
  assert.equal(input.isKeyDown('KeyD'), false);
  doc.visibilityState = 'visible';

  // Multi-touch isolation: pointer 2 cannot steal or cancel pointer 1.
  target.emit('pointerdown', { pointerId: 1, clientX: 10, clientY: 20, pointerType: 'touch' });
  target.emit('pointerdown', { pointerId: 2, clientX: 99, clientY: 99, pointerType: 'touch' });
  assert.equal(input.pointer.down, true);
  assert.equal(input.pointer.x, 10);
  win.emit('pointerup', { pointerId: 2 });
  assert.equal(input.pointer.down, true);
  win.emit('pointermove', { pointerId: 1, clientX: 25, clientY: 35, pointerType: 'touch' });
  assert.equal(input.pointer.dx, 15);
  assert.equal(input.pointer.dy, 15);
  win.emit('pointerup', { pointerId: 1 });
  assert.equal(input.pointer.down, false);
  assert.equal(input.pointer.justReleased, true);

  // Disabling clears state and suppresses queries.
  win.emit('keydown', { code: 'KeyA', preventDefault: () => {} });
  input.setEnabled(false);
  assert.equal(input.isKeyDown('KeyA'), false);

  input.dispose();
  assert.equal(win.listenerCount('keydown'), 0);
  assert.equal(doc.listenerCount('visibilitychange'), 0);
});

test('GameEngine handles fixed steps, alpha, maxSubSteps, visibility, errors, and destroy', () => {
  let nowMs = 0;
  let nextFrame = null;
  let frameId = 0;
  let updateCalls = 0;
  let renderCalls = 0;
  let flushed = 0;
  let resizedTo = null;
  const doc = createEventTarget();
  doc.visibilityState = 'visible';

  const scene = {
    onResize: (v) => {
      resizedTo = v.cssWidth;
    },
    update(dt) {
      updateCalls += 1;
      assert.ok(Math.abs(dt - 1 / 60) < 1e-9);
    },
    render() {
      renderCalls += 1;
    },
  };

  const canvasManager = {
    ctx: {},
    beginFrame: () => ({ cssWidth: 1280, cssHeight: 720, dpr: 1, scale: 1, offsetX: 0, offsetY: 0 }),
  };

  const engine = new GameEngine({
    canvasManager,
    scene,
    input: { flushEdges: () => { flushed += 1; }, clear: () => {} },
    document: doc,
    fixedStepSeconds: 1 / 60,
    maxDeltaSeconds: 0.05,
    maxSubSteps: 2,
    autoPauseOnHide: false,
    now: () => nowMs,
    requestAnimationFrame: (cb) => {
      nextFrame = cb;
      frameId += 1;
      return frameId;
    },
    cancelAnimationFrame: () => {
      nextFrame = null;
    },
  });

  engine.handleResize({ cssWidth: 640 });
  assert.equal(resizedTo, 640);

  engine.start();
  assert.equal(engine.running, true);

  // Huge 5s delta clamped to 0.05s (3 steps) and capped by maxSubSteps=2.
  nowMs = 5000;
  nextFrame(nowMs);
  assert.equal(updateCalls, 2);
  assert.equal(flushed, 2);
  assert.equal(renderCalls, 1);

  // Half-step produces interpolation alpha ~= 0.5.
  engine.step(1 / 120);
  assert.ok(engine.alpha > 0.45 && engine.alpha < 0.55);

  // Hidden tab skips simulation and rendering.
  doc.visibilityState = 'hidden';
  doc.emit('visibilitychange');
  const updatesBeforeHide = updateCalls;
  const rendersBeforeHide = renderCalls;
  nowMs = 5050;
  nextFrame(nowMs);
  assert.equal(updateCalls, updatesBeforeHide);
  assert.equal(renderCalls, rendersBeforeHide);
  doc.visibilityState = 'visible';
  doc.emit('visibilitychange');

  // Pause prevents updates while still rendering.
  engine.pause();
  nowMs = 5100;
  nextFrame(nowMs);
  assert.equal(updateCalls, updatesBeforeHide);
  assert.equal(renderCalls, rendersBeforeHide + 1);

  engine.destroy();
  assert.equal(engine.running, false);
  assert.equal(doc.listenerCount('visibilitychange'), 0);

  // Error boundary stops loop cleanly instead of spinning forever.
  let capturedError = null;
  let errNextFrame = null;
  const brokenEngine = new GameEngine({
    canvasManager,
    scene: { update: () => { throw new Error('boom'); }, render: () => {} },
    now: () => 0,
    requestAnimationFrame: (cb) => {
      errNextFrame = cb;
      return 1;
    },
    cancelAnimationFrame: () => {
      errNextFrame = null;
    },
    onError: (err) => {
      capturedError = err;
    },
  });
  brokenEngine.start();
  errNextFrame(20);
  assert.equal(capturedError?.message, 'boom');
  assert.equal(brokenEngine.running, false);
});

test('AudioManager persists mute state and safely drives Web Audio nodes', () => {
  const store = new Map();
  const mockStorage = {
    getItem: (key) => (store.has(key) ? store.get(key) : null),
    setItem: (key, value) => store.set(key, value),
  };

  let createdContexts = 0;
  let closedContexts = 0;
  let startedOscs = 0;

  class MockAudioContext {
    constructor() {
      createdContexts += 1;
      this.currentTime = 0;
      this.state = 'running';
      this.destination = {};
    }
    createGain() {
      return {
        gain: {
          value: 0,
          setValueAtTime: () => {},
          linearRampToValueAtTime: () => {},
          exponentialRampToValueAtTime: () => {},
          setTargetAtTime: (val) => {
            this.value = val;
          },
        },
        connect: () => {},
      };
    }
    createBiquadFilter() {
      return {
        type: '',
        frequency: { value: 0 },
        Q: { value: 0 },
        connect: () => {},
      };
    }
    createOscillator() {
      return {
        type: '',
        frequency: {
          value: 0,
          setValueAtTime: () => {},
          exponentialRampToValueAtTime: () => {},
        },
        connect: () => {},
        start: () => {
          startedOscs += 1;
        },
        stop: () => {},
      };
    }
    resume() {
      this.state = 'running';
      return Promise.resolve();
    }
    close() {
      closedContexts += 1;
      return Promise.resolve();
    }
  }

  const audio = new AudioManager({
    storage: mockStorage,
    AudioContextCtor: MockAudioContext,
  });

  assert.equal(audio.isMuted(), false);
  audio.playStart();
  assert.equal(createdContexts, 1);
  assert.ok(startedOscs >= 6);

  assert.equal(audio.toggleMute(), true);
  assert.equal(mockStorage.getItem('history-quest.sound-muted'), 'true');

  const audioRestored = new AudioManager({
    storage: mockStorage,
    AudioContextCtor: MockAudioContext,
  });
  assert.equal(audioRestored.isMuted(), true);

  const fallback = new AudioManager({ storage: null, AudioContextCtor: null });
  assert.equal(fallback.isSupported(), false);
  assert.equal(fallback.unlock(), false);
  fallback.playClick();

  audio.dispose();
  assert.equal(closedContexts, 1);
});

test('TitleScene and WelcomeScene implement lifecycle hooks and render smoothly across viewports', () => {
  const titleInput = { pointer: { active: true, x: 1000, y: 120 } };
  const titleScene = new TitleScene(titleInput, { reducedMotion: false });
  titleScene.onEnter();
  const initialCloudX = titleScene.clouds[0].x;
  titleScene.update(0.5);
  assert.notEqual(titleScene.clouds[0].x, initialCloudX);
  assert.ok(titleScene.parallaxX > 0);

  for (const [w, h] of [
    [1280, 720],
    [390, 844],
  ]) {
    const { ctx, calls } = createMockCanvasContext();
    const view = computeViewportLayout(w, h, 1280, 720, 2, 2);
    titleScene.onResize(view);
    titleScene.render(ctx, view);
    assert.ok(calls.length > 100);
  }
  titleScene.onExit();

  const playInput = { getMovementVector: () => ({ x: 1, y: 0 }) };
  const playScene = new WelcomeScene(playInput);
  playScene.onEnter();
  const startX = playScene.player.x;
  playScene.update(1 / 60);
  assert.ok(playScene.player.x > startX);
  assert.equal(playScene.player.prevX, startX);

  const { ctx, calls } = createMockCanvasContext();
  const view = computeViewportLayout(1280, 720, 1280, 720, 2, 2);
  playScene.onResize(view);
  playScene.render(ctx, view, { elapsed: 1, fps: 60, alpha: 0.5, paused: false, gameState: 'playing' });
  assert.ok(calls.some(([name, args]) => name === 'fillText' && args[0] === 'ANTIQUITY'));

  playScene.reset();
  assert.equal(playScene.player.x, 640);
  playScene.onExit();
});

test('HudState formats timers, dirty-checks emissions, and tracks all metrics accurately', () => {
  assert.equal(formatTimer(0), '00:00');
  assert.equal(formatTimer(59.9), '00:59');
  assert.equal(formatTimer(65), '01:05');
  assert.equal(formatTimer(3661), '1:01:01');
  assert.equal(formatTimer(-5), '00:00');

  const hud = new HudState({ level: 1, eraName: 'Antiquity', progressTotal: 5, maxMistakes: 3 });
  let emitCount = 0;
  hud.onChange(() => {
    emitCount += 1;
  });
  assert.equal(emitCount, 1);

  // Fractional ticks inside same displayed second should not spam listeners.
  hud.tick(0.2);
  hud.tick(0.2);
  assert.equal(emitCount, 1);
  hud.tick(0.7); // crosses 1.0s
  assert.equal(emitCount, 2);
  assert.equal(hud.getSnapshot().formattedTimer, '00:01');

  hud.addScore(100);
  assert.equal(hud.getSnapshot().score, 100);
  assert.equal(hud.getSnapshot().lastScoreDelta, 100);

  hud.incrementProgress(2);
  assert.equal(hud.getSnapshot().progressCurrent, 2);
  assert.equal(hud.getSnapshot().progressPercent, 40);

  hud.setProgress(99, 5);
  assert.equal(hud.getSnapshot().progressCurrent, 5);
  assert.equal(hud.getSnapshot().progressPercent, 100);

  assert.equal(hud.recordMistake(), true);
  assert.equal(hud.getSnapshot().mistakes, 1);
  assert.equal(hud.getSnapshot().mistakeWarning, false);
  hud.recordMistake();
  assert.equal(hud.getSnapshot().mistakeWarning, true);
  hud.recordMistake();
  assert.equal(hud.recordMistake(), false); // clamped at max

  hud.setInstruction('Caution!', 'warning');
  assert.equal(hud.getSnapshot().instruction, 'Caution!');
  assert.equal(hud.getSnapshot().instructionTone, 'warning');

  // Countdown warning test.
  hud.reset({ timeLimitSeconds: 20 });
  hud.tick(6);
  assert.equal(hud.getSnapshot().timeWarning, true);
  assert.equal(hud.getSnapshot().formattedTimer, '00:14');

  hud.dispose();
});

test('HudController updates DOM, ARIA attributes, mistake pips, and feedback classes', () => {
  function makeMockEl(tag = 'div') {
    const attrs = new Map();
    const classes = new Set();
    const el = {
      tagName: tag.toUpperCase(),
      className: '',
      textContent: '',
      dataset: {},
      style: {},
      children: [],
      offsetWidth: 100,
      classList: {
        add: (c) => classes.add(c),
        remove: (c) => classes.delete(c),
        contains: (c) => classes.has(c),
      },
      setAttribute: (k, v) => attrs.set(k, String(v)),
      getAttribute: (k) => attrs.get(k),
      appendChild: (child) => el.children.push(child),
    };
    Object.defineProperty(el, 'innerHTML', {
      get: () => '',
      set: () => {
        el.children = [];
      },
    });
    return el;
  }

  const els = {
    'hud-level': makeMockEl('span'),
    'hud-era': makeMockEl('span'),
    'hud-score-card': makeMockEl('div'),
    'hud-score': makeMockEl('span'),
    'hud-score-delta': makeMockEl('span'),
    'hud-timer-card': makeMockEl('div'),
    'hud-timer': makeMockEl('span'),
    'hud-progress-track': makeMockEl('div'),
    'hud-progress-fill': makeMockEl('div'),
    'hud-progress-text': makeMockEl('span'),
    'hud-mistakes-card': makeMockEl('div'),
    'hud-mistakes': makeMockEl('span'),
    'hud-mistake-pips': makeMockEl('div'),
    'hud-instruction': makeMockEl('div'),
    'hud-instruction-text': makeMockEl('span'),
  };

  const doc = {
    getElementById: (id) => els[id] ?? null,
    createElement: (tag) => makeMockEl(tag),
  };

  const hudState = new HudState({ level: 1, eraName: 'Antiquity', progressTotal: 5, maxMistakes: 3 });
  const controller = new HudController({ document: doc, hudState });

  assert.equal(els['hud-level'].textContent, 'LVL 1');
  assert.equal(els['hud-era'].textContent, 'Antiquity');
  assert.equal(els['hud-timer'].textContent, '00:00');
  assert.equal(els['hud-mistake-pips'].children.length, 3);
  assert.equal(els['hud-progress-track'].getAttribute('aria-valuenow'), '0');

  hudState.addScore(100);
  assert.equal(els['hud-score'].textContent, '100');
  assert.equal(els['hud-score-delta'].textContent, '+100');
  assert.equal(els['hud-score-card'].classList.contains('is-pop'), true);

  hudState.setProgress(3, 5);
  assert.equal(els['hud-progress-fill'].style.width, '60%');
  assert.equal(els['hud-progress-text'].textContent, '3 / 5');
  assert.equal(els['hud-progress-track'].getAttribute('aria-valuenow'), '3');

  hudState.recordMistake(2);
  assert.equal(els['hud-mistakes'].textContent, '2/3');
  assert.equal(els['hud-mistake-pips'].children[0].classList.contains('is-used'), true);
  assert.equal(els['hud-mistake-pips'].children[1].classList.contains('is-used'), true);
  assert.equal(els['hud-mistake-pips'].children[2].classList.contains('is-used'), false);
  assert.equal(els['hud-mistakes-card'].classList.contains('is-warning'), true);
  assert.equal(els['hud-mistakes-card'].classList.contains('is-shake'), true);

  hudState.setInstruction('Charted: Parthenon', 'success');
  assert.equal(els['hud-instruction-text'].textContent, 'Charted: Parthenon');
  assert.equal(els['hud-instruction'].dataset.tone, 'success');

  controller.dispose();
  hudState.dispose();
});

test('WelcomeScene dynamically updates HUD for landmarks, level-up, pause, mistakes, and game over', () => {
  const hudState = new HudState();
  let gameOverPayload = null;
  const input = { getMovementVector: () => ({ x: 0, y: 0 }) };
  const scene = new WelcomeScene(input, {
    hudState,
    maxMistakes: 3,
    onGameOver: (payload) => {
      gameOverPayload = payload;
    },
  });

  scene.onEnter();
  assert.equal(hudState.getSnapshot().level, 1);
  assert.equal(hudState.getSnapshot().progressTotal, 5);

  // Move player onto all 5 Antiquity landmarks -> advances to Level 2 (Classical) + bonus.
  for (let i = 0; i < 5; i += 1) {
    const lm = scene.landmarks[i];
    scene.player.x = lm.x;
    scene.player.y = lm.y;
    scene.update(1 / 60);
  }
  assert.equal(hudState.getSnapshot().level, 2);
  assert.equal(hudState.getSnapshot().eraName, 'Classical');
  assert.equal(hudState.getSnapshot().score, 750); // 5*100 + 250 bonus
  assert.equal(hudState.getSnapshot().progressCurrent, 0);

  // Pause and resume preserve contextual instruction.
  const beforePause = hudState.getSnapshot().instruction;
  scene.onPause();
  assert.match(hudState.getSnapshot().instruction, /paused/i);
  scene.onResume();
  assert.equal(hudState.getSnapshot().instruction, beforePause);

  // 3 hazard hits record mistakes and trigger game over.
  for (let hit = 0; hit < 3; hit += 1) {
    scene.player.invulnTimer = 0;
    scene.player.x = scene.hazards[0].x;
    scene.player.y = scene.hazards[0].y;
    scene.update(1 / 60);
  }
  assert.equal(hudState.getSnapshot().mistakes, 3);
  assert.ok(gameOverPayload);
  assert.equal(gameOverPayload.victory, false);
  assert.match(gameOverPayload.summary, /Classical/);

  hudState.dispose();
});
