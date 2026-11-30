import test from "node:test";
import assert from "node:assert/strict";
import {
  createMatchFrameSnapshot,
  MATCH_FRAME_SCHEMA_VERSION
} from "./match-frame-contract.mjs";

const validFrame = () => ({
  tick: 120,
  matchTimeMs: 1200,
  phase: "firstHalf",
  score: [1, 0],
  ball: { position: [10, 4, 0.11], velocity: [8, 0, 0] },
  players: [
    {
      teamId: 0, playerId: 7, active: true,
      position: [8, 4, 0], velocity: [2, 0, 0], heading: 0.25
    },
    {
      teamId: 1, playerId: 4, active: false,
      position: [-8, -4, 0], velocity: [0, 0, 0], heading: -0.5
    }
  ]
});

test("creates a versioned immutable snapshot in upstream Z-up coordinates", () => {
  const snapshot = createMatchFrameSnapshot(validFrame());
  assert.equal(snapshot.schemaVersion, MATCH_FRAME_SCHEMA_VERSION);
  assert.deepEqual(snapshot.ball.position, [10, 4, 0.11]);
  assert.deepEqual(snapshot.players[0].velocity, [2, 0, 0]);
  assert.equal(Object.isFrozen(snapshot), true);
  assert.equal(Object.isFrozen(snapshot.players[0]), true);
  assert.equal(Object.isFrozen(snapshot.ball.position), true);
  assert.equal(Object.isFrozen(snapshot.players[0].velocity), true);
});

test("copies caller-owned arrays so later mutations cannot alter the snapshot", () => {
  const source = validFrame();
  const snapshot = createMatchFrameSnapshot(source);
  source.ball.position[0] = 999;
  source.players[0].position[0] = 999;
  assert.equal(snapshot.ball.position[0], 10);
  assert.equal(snapshot.players[0].position[0], 8);
});

test("accepts an empty player list for incremental core bring-up", () => {
  const frame = validFrame();
  frame.players = [];
  assert.deepEqual(createMatchFrameSnapshot(frame).players, []);
});

test("rejects unknown phases, invalid clocks, and malformed scores", () => {
  assert.throws(() => createMatchFrameSnapshot({ ...validFrame(), phase: "kickoff" }), /Unknown match phase/);
  assert.throws(() => createMatchFrameSnapshot({ ...validFrame(), tick: -1 }), /tick must be a non-negative/);
  assert.throws(() => createMatchFrameSnapshot({ ...validFrame(), score: [0] }), /exactly two/);
});

test("rejects malformed or non-finite world vectors", () => {
  const badBall = validFrame();
  badBall.ball.position = [0, NaN, 0];
  assert.throws(() => createMatchFrameSnapshot(badBall), /finite number/);
  const badPlayer = validFrame();
  badPlayer.players[0].velocity = [0, 1];
  assert.throws(() => createMatchFrameSnapshot(badPlayer), /three-number array/);
});

test("rejects duplicate player identities and invalid team IDs", () => {
  const duplicate = validFrame();
  duplicate.players[1].teamId = 0;
  duplicate.players[1].playerId = 7;
  assert.throws(() => createMatchFrameSnapshot(duplicate), /duplicate player identity/);
  const invalidTeam = validFrame();
  invalidTeam.players[0].teamId = 2;
  assert.throws(() => createMatchFrameSnapshot(invalidTeam), /teamId must be 0 or 1/);
});

test("rejects more than 22 players and invalid headings", () => {
  const tooMany = validFrame();
  tooMany.players = Array.from({ length: 23 }, (_, playerId) => ({
    teamId: playerId % 2, playerId, active: true,
    position: [0, 0, 0], velocity: [0, 0, 0], heading: 0
  }));
  assert.throws(() => createMatchFrameSnapshot(tooMany), /at most 22/);
  const badHeading = validFrame();
  badHeading.players[0].heading = Infinity;
  assert.throws(() => createMatchFrameSnapshot(badHeading), /heading must be a finite number/);
});
