import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { evaluateLeagueSoccerTimeNeededForDistance } from "./eliza-time-needed-for-distance.mjs";

const binary = process.env.LEAGUE_SOCCER_TIME_REFERENCE;
const cases = [
  { playerPosition:[0,0,0], playerMovement:[0,0,0], targetPosition:[4,0,0], maxVelocity:8, precise:true, maxTimeMs:-1 },
  { playerPosition:[0,0,0], playerMovement:[2.2,0.4,0], targetPosition:[8,3,0], maxVelocity:7.4, precise:true, maxTimeMs:-1 },
  { playerPosition:[3.25,-2.5,0], playerMovement:[-1.1,2.4,0], targetPosition:[12.75,4.2,0], maxVelocity:8.6, precise:true, maxTimeMs:450 },
  { playerPosition:[0,0,0], playerMovement:[0.5,0,0], targetPosition:[60,0,0], maxVelocity:8, precise:true, maxTimeMs:-1 },
  { playerPosition:[-10,8,0], playerMovement:[-3.1,0.7,0], targetPosition:[5,-4,0], maxVelocity:6.25, precise:false, maxTimeMs:120 },
  { playerPosition:[1e-7,-2e-7,0], playerMovement:[1.8,0,0], targetPosition:[0.0000005,0,0], maxVelocity:8, precise:true, maxTimeMs:-1 },
];

test("JS estimator matches pinned native C++ reference fixtures", { skip: !binary }, () => {
  for (const input of cases) {
    const args = [
      ...input.playerPosition, ...input.playerMovement, ...input.targetPosition,
      input.maxVelocity, input.precise ? 1 : 0, input.maxTimeMs
    ].map(String);
    const native = spawnSync(binary, args, { encoding:"utf8" });
    assert.equal(native.status, 0, native.stderr || "native reference failed");
    const [usual, optimistic] = native.stdout.trim().split(/\s+/).map(Number);
    const js = evaluateLeagueSoccerTimeNeededForDistance(input);
    assert.equal(js.usualMs, usual, JSON.stringify(input)+" usual_ms mismatch");
    assert.equal(js.optimisticMs, optimistic, JSON.stringify(input)+" optimistic_ms mismatch");
  }
});
