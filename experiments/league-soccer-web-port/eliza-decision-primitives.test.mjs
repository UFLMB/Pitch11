import test from "node:test";
import assert from "node:assert/strict";
import { getElizaOneTouchDifficulty, shouldElizaUsePanicPass } from "./eliza-decision-primitives.mjs";

test("one-touch difficulty follows upstream movement mismatch and technique reduction", () => {
  assert.equal(getElizaOneTouchDifficulty([10, 0, 0], [0, 0, 0], 0), 1);
  assert.equal(getElizaOneTouchDifficulty([10, 0, 0], [0, 0, 0], 1), 0.19999999999999996);
  assert.equal(getElizaOneTouchDifficulty([3, 4, 0], [0, 0, 0], 0.5), 0.3);
});

test("one-touch difficulty validates technical stat range", () => {
  assert.throws(() => getElizaOneTouchDifficulty([1, 0, 0], [0, 0, 0], 1.1), RangeError);
});

test("panic decision is disabled at or above the upstream mindset threshold", () => {
  const result = shouldElizaUsePanicPass({
    roleMindset: 0.25, distanceToOpponentGoal: 2, possessionAmount: 0,
    bestPassRating: null, goalkeeper: false
  });
  assert.equal(result.panic, false);
});

test("outfield panic depends on pass quality, goal proximity and possession amount", () => {
  const panic = shouldElizaUsePanicPass({
    roleMindset: 0, distanceToOpponentGoal: 2, possessionAmount: 1,
    bestPassRating: null, goalkeeper: false
  });
  assert.equal(panic.panic, true);
  assert.ok(Math.abs(panic.possessionLimit - 1.7) < 1e-12);
  const retain = shouldElizaUsePanicPass({
    roleMindset: 0, distanceToOpponentGoal: 16, possessionAmount: 1.1,
    bestPassRating: 0.9, goalkeeper: false
  });
  assert.equal(retain.panic, false);
});

test("goalkeeper panic uses its separate three-second possession limit", () => {
  assert.equal(shouldElizaUsePanicPass({
    roleMindset: 0.1, distanceToOpponentGoal: 8, possessionAmount: 2.9,
    bestPassRating: 1, goalkeeper: true
  }).panic, true);
  assert.equal(shouldElizaUsePanicPass({
    roleMindset: 0.1, distanceToOpponentGoal: 8, possessionAmount: 3,
    bestPassRating: 0, goalkeeper: true
  }).panic, false);
});

test("rejects malformed panic snapshots", () => {
  assert.throws(() => shouldElizaUsePanicPass({
    roleMindset: 1.1, distanceToOpponentGoal: 5, possessionAmount: 1,
    bestPassRating: null, goalkeeper: false
  }), RangeError);
});
