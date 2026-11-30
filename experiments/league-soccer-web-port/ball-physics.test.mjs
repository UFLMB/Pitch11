import test from 'node:test';
import assert from 'node:assert/strict';
import { applyBallMotionForces, DEFAULT_BALL_PHYSICS_CONFIG } from './ball-physics.mjs';

const makeState = (position, momentum) => ({ position: [...position], momentum: [...momentum] });

test('airborne ball receives gravity and wind', () => {
  const state = makeState([0, 0, 1], [0, 0, 0]);
  applyBallMotionForces(state, { wind: [2, 0, 0] }, 0.1);
  assert.ok(Math.abs(state.momentum[0] - 0.2) < 1e-12);
  assert.ok(state.momentum[2] < 0);
});

test('grounded ball is clamped to radius and bounces', () => {
  const state = makeState([0, 0, 0.1], [0, 0, -2]);
  const result = applyBallMotionForces(state, {}, 0.01);
  assert.equal(state.position[2], DEFAULT_BALL_PHYSICS_CONFIG.ballRadius);
  assert.ok(state.momentum[2] > 0);
  assert.ok(result.frictionFactor > 0);
});

test('wind does not affect a ball settled on the grass', () => {
  const state = makeState([0, 0, 0.11], [0, 0, 0]);
  applyBallMotionForces(state, { wind: [8, 0, 0] }, 0.1);
  assert.equal(state.momentum[0], 0);
});

test('wet pitch preserves more horizontal speed than dry pitch', () => {
  const dry = makeState([0, 0, 0.11], [8, 0, 0]);
  const wet = makeState([0, 0, 0.11], [8, 0, 0]);
  applyBallMotionForces(dry, { wetness: 0 }, 0.1);
  applyBallMotionForces(wet, { wetness: 1 }, 0.1);
  assert.ok(wet.momentum[0] > dry.momentum[0]);
});

test('rejects invalid time step', () => {
  assert.throws(
    () => applyBallMotionForces(makeState([0, 0, 1], [0, 0, 0]), {}, -0.1),
    RangeError,
  );
});
