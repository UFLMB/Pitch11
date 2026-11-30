import test from "node:test";
import assert from "node:assert/strict";
import { evaluateElizaShotDecision } from "./eliza-shot-decision.mjs";

const base = {
  pitchHalfLength: 52.5, teamSide: 1,
  playerPosition: [-43, 0, 0], playerMovement: [0, 0, 0],
  playerDirection: [-1, 0, 0], playerVelocity: 0, sprintVelocity: 8,
  technicalShot: 0.5, shotOdds: [0.2, 0.9, 0.3],
  randomGate: 0.5, randomAim: 0.5, randomPower: 0.5, rawInputVelocity: 6
};

test("does not evaluate a shot outside the upstream ideal shot zone", () => {
  const result = evaluateElizaShotDecision({ ...base, playerPosition: [0, 0, 0] });
  assert.equal(result.shoot, false);
  assert.equal(result.reason, "outside-ideal-shot-area");
});

test("selects center when it has the best odds and builds a shot command snapshot", () => {
  const result = evaluateElizaShotDecision(base);
  assert.equal(result.shoot, true);
  assert.equal(result.targetY, 0);
  assert.equal(result.desiredVelocity, 6);
  assert.ok(result.desiredPower >= 0.7 * (0.6 + result.goalDist * 0.4));
  assert.ok(result.desiredPower <= 1.0 * (0.6 + result.goalDist * 0.4));
  assert.ok(Math.abs(Math.hypot(...result.desiredDirection) - 1) < 1e-12);
});

test("left/right target selection follows strict upstream greater-than comparisons", () => {
  assert.equal(evaluateElizaShotDecision({ ...base, shotOdds: [0.95, 0.4, 0.3] }).targetY, -3.5);
  assert.equal(evaluateElizaShotDecision({ ...base, shotOdds: [0.4, 0.3, 0.95] }).targetY, 3.5);
  assert.equal(evaluateElizaShotDecision({ ...base, shotOdds: [0.9, 0.9, 0.2] }).targetY, 0);
});

test("shot threshold uses square-root odds plus the bounded random draw", () => {
  const low = evaluateElizaShotDecision({ ...base, shotOdds: [0.1, 0.25, 0.1], randomGate: 0 });
  assert.equal(low.shoot, false);
  const high = evaluateElizaShotDecision({ ...base, shotOdds: [0.1, 0.36, 0.1], randomGate: 1 });
  assert.equal(high.shoot, true);
});

test("rejects invalid random inputs and geometry", () => {
  assert.throws(() => evaluateElizaShotDecision({ ...base, randomGate: 1.1 }), RangeError);
  assert.throws(() => evaluateElizaShotDecision({ ...base, sprintVelocity: 0 }), RangeError);
});
