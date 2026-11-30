import test from "node:test";
import assert from "node:assert/strict";
import {
  evaluateLeagueSoccerDribbleMovement,
  rangeLeagueSoccerVelocity
} from "./eliza-dribble-movement.mjs";

const base = {
  playerPosition: [0, 0, 0],
  playerMovement: [0, 0, 0],
  playerDirection: [-1, 0, 0],
  teamSide: 1,
  roleMindset: 0.5,
  dribbleOffensiveness: 0.5,
  dribbleCentermagnet: 0.5,
  opponents: []
};

test("moves toward the opponent goal when the force field is unobstructed", () => {
  const result = evaluateLeagueSoccerDribbleMovement(base);
  assert.ok(result.desiredDirection[0] < -0.99);
  assert.equal(result.desiredVelocity, 8);
  assert.equal(result.opponentCount, 0);
});

test("predicts the five nearest active opponents and ignores inactive players", () => {
  const opponents = Array.from({ length: 7 }, (_, i) => ({
    id: "p" + i, active: i !== 0,
    position: [i + 1, 0, 0], movement: [0, 0, 0]
  }));
  const result = evaluateLeagueSoccerDribbleMovement({ ...base, opponents });
  assert.equal(result.opponentCount, 5);
  assert.deepEqual(result.consideredOpponentIds, ["p1", "p2", "p3", "p4", "p5"]);
});

test("opponent repulsion changes the desired path deterministically", () => {
  const result = evaluateLeagueSoccerDribbleMovement({
    ...base,
    playerPosition: [-10, 0, 0],
    opponents: [{ id: "defender", position: [-5, 0, 0], movement: [0, 0, 0] }]
  });
  assert.ok(result.desiredDirection[1] === 0);
  assert.ok(result.desiredDirection[0] < 0);
  assert.ok(Number.isFinite(result.desiredVelocity));
});

test("keeps the upstream sideline force and field dimensions", () => {
  const center = evaluateLeagueSoccerDribbleMovement({ ...base, playerPosition: [0, 34, 0] });
  assert.ok(center.desiredDirection[1] < 0);
});

test("velocity quantisation matches pinned upstream thresholds", () => {
  assert.equal(rangeLeagueSoccerVelocity(1.799), 0);
  assert.equal(rangeLeagueSoccerVelocity(1.8), 3.5);
  assert.equal(rangeLeagueSoccerVelocity(4.399), 3.5);
  assert.equal(rangeLeagueSoccerVelocity(4.4), 5);
  assert.equal(rangeLeagueSoccerVelocity(6.199), 5);
  assert.equal(rangeLeagueSoccerVelocity(6.2), 8);
});

test("rejects malformed player vectors and invalid team side", () => {
  assert.throws(() => evaluateLeagueSoccerDribbleMovement({ ...base, playerPosition: [0, 0] }), TypeError);
  assert.throws(() => evaluateLeagueSoccerDribbleMovement({ ...base, teamSide: 0 }), RangeError);
});
