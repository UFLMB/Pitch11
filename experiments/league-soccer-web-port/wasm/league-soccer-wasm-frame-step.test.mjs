import test from "node:test";
import assert from "node:assert/strict";
import { createMatchFrameSnapshot } from "../match-frame-contract.mjs";
import { stepMatchFrameBall } from "./league-soccer-wasm-frame-step.mjs";

const makeFrame = () => createMatchFrameSnapshot({
  tick: 44,
  matchTimeMs: 440,
  phase: "firstHalf",
  score: [1, 0],
  ball: { position: [2, -3, 0.11], velocity: [5, 1, 0] },
  players: [{
    teamId: 0, playerId: 9, active: true,
    position: [4, -3, 0], velocity: [1, 0, 0], heading: 0.3
  }]
});

test("steps upstream ball physics inside a new immutable match frame", () => {
  const frame = makeFrame();
  let received;
  const bridge = {
    step(ball, dt) {
      received = { ...ball, dt };
      ball.vx = 4;
      ball.vz = 2;
      return { frictionFactor: 0.9, grassInfluenceBias: 0.2 };
    }
  };

  const result = stepMatchFrameBall(frame, bridge, 0.25);
  assert.deepEqual(received, { x: 2, y: -3, z: 0.11, vx: 5, vy: 1, vz: 0, dt: 0.25 });
  assert.deepEqual(result.frame.ball.position, [3, -2.75, 0.61]);
  assert.deepEqual(result.frame.ball.velocity, [4, 1, 2]);
  assert.deepEqual(result.interaction, { frictionFactor: 0.9, grassInfluenceBias: 0.2 });
  assert.equal(result.frame.tick, 44, "physics substep does not fabricate a match tick");
  assert.equal(result.frame.matchTimeMs, 440, "physics substep does not advance match clock");
  assert.equal(result.frame.phase, "firstHalf");
  assert.deepEqual(result.frame.score, [1, 0]);
  assert.deepEqual(result.frame.players, frame.players, "player state is preserved without simulation");
  assert.deepEqual(frame.ball.position, [2, -3, 0.11], "input frame remains unchanged");
  assert.notEqual(result.frame, frame);
  assert.equal(Object.isFrozen(result), true);
  assert.equal(Object.isFrozen(result.frame), true);
});

test("zero-duration physics substep is accepted", () => {
  const result = stepMatchFrameBall(makeFrame(), { step() { return null; } }, 0);
  assert.deepEqual(result.frame.ball.position, [2, -3, 0.11]);
  assert.deepEqual(result.frame.ball.velocity, [5, 1, 0]);
});

test("rejects unsupported schema, invalid delta time, and missing bridge", () => {
  const frame = makeFrame();
  assert.throws(() => stepMatchFrameBall({ ...frame, schemaVersion: 2 }, { step() {} }, 0.1), /Unsupported match frame schema/);
  assert.throws(() => stepMatchFrameBall(frame, { step() {} }, -0.01), /finite non-negative/);
  assert.throws(() => stepMatchFrameBall(frame, { step() {} }, NaN), /finite non-negative/);
  assert.throws(() => stepMatchFrameBall(frame, null, 0.1), /physics bridge is required/);
});

test("rejects malformed frame data before calling the physics bridge", () => {
  const frame = makeFrame();
  const malformed = { ...frame, ball: { position: [0, Infinity, 0], velocity: [0, 0, 0] } };
  let called = false;
  assert.throws(() => stepMatchFrameBall(malformed, { step() { called = true; } }, 0.1), /finite number/);
  assert.equal(called, false, "invalid frame must not reach WASM");
});
