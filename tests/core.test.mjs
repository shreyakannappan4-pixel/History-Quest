import test from 'node:test';
import assert from 'node:assert/strict';

import { clamp, lerp, distance, wrap, createSeededRandom } from '../src/utils/math.js';
import { AudioManager } from '../src/core/audio.js';
import { computeViewportLayout, screenPointToWorld } from '../src/core/canvas.js';
import { GameEngine } from '../src/core/engine.js';
import { TitleScene } from '../src/scenes/titleScene.js';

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

test('computeViewportLayout scales responsively and caps DPR', () => {
  const desktop = computeViewportLayout(1280, 720, 1280, 720, 3, 2);
  assert.equal(desktop.dpr, 2);
  assert.equal(desktop.pixelWidth, 2560);
  assert.equal(desktop.pixelHeight, 1440);
  assert.equal(desktop.scale, 1);
  assert.equal(desktop.offsetX, 0);
  assert.equal(desktop.offsetY, 0);

  const mobile = computeViewportLayout(400, 800, 1280, 720, 2, 2);
  assert.equal(mobile.scale, 400 / 1280);
  assert.equal(mobile.offsetX, 0);
  assert.ok(mobile.offsetY > 0);

  const centerWorld = screenPointToWorld(mobile.cssWidth * 0.5, mobile.cssHeight * 0.5, mobile);
  assert.ok(Math.abs(centerWorld.x - 640) < 1e-6);
  assert.ok(Math.abs(centerWorld.y - 360) < 1e-6);

  const tiny = computeViewportLayout(0, 0, 1280, 720, 0, 2);
  assert.equal(tiny.cssWidth, 1);
  assert.equal(tiny.cssHeight, 1);
  assert.equal(tiny.dpr, 1);
});

test('GameEngine runs fixed timesteps, clamps huge deltas, and pauses cleanly', () => {
  let nowMs = 0;
  let nextFrame = null;
  let frameId = 0;

  let updateCalls = 0;
  let renderCalls = 0;

  const scene = {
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
    beginFrame() {
      return { cssWidth: 1280, cssHeight: 720, dpr: 1, scale: 1, offsetX: 0, offsetY: 0 };
    },
  };

  const engine = new GameEngine({
    canvasManager,
    scene,
    fixedStepSeconds: 1 / 60,
    maxDeltaSeconds: 0.05,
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

  engine.start();
  assert.equal(engine.running, true);
  assert.ok(nextFrame);

  nowMs = 5000;
  nextFrame(nowMs);
  assert.equal(updateCalls, 3);
  assert.equal(renderCalls, 1);

  engine.pause();
  assert.equal(engine.paused, true);
  nowMs = 5100;
  nextFrame(nowMs);
  assert.equal(updateCalls, 3);
  assert.equal(renderCalls, 2);

  engine.resume();
  assert.equal(engine.paused, false);
  nowMs = 5100 + 1000 / 60;
  nextFrame(nowMs);
  assert.ok(updateCalls >= 4);

  engine.stop();
  assert.equal(engine.running, false);
  assert.equal(nextFrame, null);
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
  assert.ok(startedOscs >= 6); // 3 ambient oscillators + 3 chord oscillators

  assert.equal(audio.toggleMute(), true);
  assert.equal(mockStorage.getItem('history-quest.sound-muted'), 'true');

  // Restoring a second manager reads persisted mute state.
  const audioRestored = new AudioManager({
    storage: mockStorage,
    AudioContextCtor: MockAudioContext,
  });
  assert.equal(audioRestored.isMuted(), true);

  // AudioContext unavailable fallback does not throw.
  const fallback = new AudioManager({ storage: null, AudioContextCtor: null });
  assert.equal(fallback.isSupported(), false);
  assert.equal(fallback.unlock(), false);
  fallback.playClick();

  audio.dispose();
  assert.equal(closedContexts, 1);
});

test('TitleScene animates, responds to parallax & reduced motion, and renders across viewports', () => {
  const input = { pointer: { active: true, x: 1000, y: 120 } };
  const scene = new TitleScene(input, { reducedMotion: false });
  const initialCloudX = scene.clouds[0].x;

  scene.update(0.5);
  assert.notEqual(scene.clouds[0].x, initialCloudX);
  assert.ok(scene.parallaxX > 0);
  assert.ok(scene.parallaxY < 0);

  const reduced = new TitleScene(null, { reducedMotion: true });
  reduced.update(1.0);
  assert.ok(Math.abs(reduced.time - 0.18) < 1e-9);

  for (const [w, h] of [
    [1280, 720],
    [390, 844],
  ]) {
    const { ctx, calls } = createMockCanvasContext();
    const view = computeViewportLayout(w, h, 1280, 720, 2, 2);
    scene.render(ctx, view);
    assert.ok(calls.length > 100);
    assert.ok(calls.some(([name]) => name === 'ellipse'));
    assert.ok(calls.some(([name]) => name === 'bezierCurveTo'));
    assert.ok(calls.some(([name]) => name === 'strokeRect'));
  }
});
