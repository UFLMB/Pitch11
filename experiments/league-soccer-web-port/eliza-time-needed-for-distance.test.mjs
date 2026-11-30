import test from "node:test";
import assert from "node:assert/strict";
import { evaluateLeagueSoccerTimeNeededForDistance, LEAGUE_SOCCER_IDLE_DRIBBLE_SWITCH } from "./eliza-time-needed-for-distance.mjs";

const config = {
  playerPosition: [0, 0, 0],
  playerMovement: [0, 0, 0],
  maxVelocity: 8,
  precise: true,
};

test("uses the upstream fast path beyond the precision radius", () => {
  const result = evaluateLeagueSoccerTimeNeededForDistance({
    ...config, targetPosition: [60, 0, 0]
  });
  assert.equal(result.usedOptimizedPath, false);
  assert.ok(result.usualMs > 0);
  assert.equal(result.optimisticMs, (result.usualMs - 200) >>> 0);
});

test("simulates the native 10 ms acceleration window for nearby targets", () => {
  const result = evaluateLeagueSoccerTimeNeededForDistance({
    ...config, targetPosition: [4, 0, 0]
  });
  assert.equal(result.usedOptimizedPath, true);
  assert.ok(result.usualMs > 0);
  assert.ok(result.optimisticMs > 0);
  assert.ok(result.optimisticMs <= result.usualMs);
});

test("respects the upstream max-time cutoff and fallback", () => {
  const result = evaluateLeagueSoccerTimeNeededForDistance({
    ...config, targetPosition: [12, 0, 0], maxTimeMs: 20
  });
  assert.equal(result.usedOptimizedPath, true);
  assert.ok(result.usualMs >= 240);
});

test("uses the exact pinned upstream idle-dribble threshold", () => {
  assert.equal(LEAGUE_SOCCER_IDLE_DRIBBLE_SWITCH, 1.8);
  const result = evaluateLeagueSoccerTimeNeededForDistance({
    ...config, targetPosition: [2, 0, 0]
  });
  assert.ok(result.usualMs > 0);
});
