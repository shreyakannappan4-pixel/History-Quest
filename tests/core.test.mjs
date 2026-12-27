import test from 'node:test';
import assert from 'node:assert/strict';

import { clamp, lerp, distance, wrap } from '../src/utils/math.js';
import { computeViewportLayout, screenPointToWorld } from '../src/core/canvas.js';
import { GameEngine } from '../src/core/engine.js';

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
});

test('computeViewportLayout scales responsively and caps DPR', () => {
  // Exact 16:9 fit with DPR capped at 2.
  const desktop = computeViewportLayout(1280, 720, 1280, 720, 3, 2);
  assert.equal(desktop.dpr, 2);
  assert.equal(desktop.pixelWidth, 2560);
  assert.equal(desktop.pixelHeight, 1440);
  assert.equal(desktop.scale, 1);
  assert.equal(desktop.offsetX, 0);
  assert.equal(desktop.offsetY, 0);

  // Portrait viewport letterboxes vertically.
  const mobile = computeViewportLayout(400, 800, 1280, 720, 2, 2);
  assert.equal(mobile.scale, 400 / 1280);
  assert.equal(mobile.offsetX, 0);
  assert.ok(mobile.offsetY > 0);

  // Round-trip coordinate conversion.
  const centerWorld = screenPointToWorld(mobile.cssWidth * 0.5, mobile.cssHeight * 0.5, mobile);
  assert.ok(Math.abs(centerWorld.x - 640) < 1e-6);
  assert.ok(Math.abs(centerWorld.y - 360) < 1e-6);

  // Zero-size guard.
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

  // Simulate a huge 5-second jump: clamped to 0.05s => 3 fixed updates of 1/60s.
  nowMs = 5000;
  nextFrame(nowMs);
  assert.equal(updateCalls, 3);
  assert.equal(renderCalls, 1);

  // Pause prevents update steps while still rendering.
  engine.pause();
  assert.equal(engine.paused, true);
  nowMs = 5100;
  nextFrame(nowMs);
  assert.equal(updateCalls, 3);
  assert.equal(renderCalls, 2);

  // Resume continues updating.
  engine.resume();
  assert.equal(engine.paused, false);
  nowMs = 5100 + 1000 / 60;
  nextFrame(nowMs);
  assert.ok(updateCalls >= 4);

  engine.stop();
  assert.equal(engine.running, false);
  assert.equal(nextFrame, null);
});
