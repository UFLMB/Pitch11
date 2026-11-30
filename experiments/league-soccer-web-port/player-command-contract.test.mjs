import test from "node:test";
import assert from "node:assert/strict";
import {
  createPlayerCommandFrame,
  PLAYER_COMMAND_SCHEMA_VERSION
} from "./player-command-contract.mjs";

const command = (overrides = {}) => ({
  desiredFunctionType: "movement",
  useDesiredMovement: true,
  desiredDirection: [1, 0, 0],
  strictMovement: "dynamic",
  desiredVelocityFloat: 4.5,
  useDesiredLookAt: false,
  desiredLookAt: [0, 0, 0],
  useTouchInfo: false,
  touchInfo: null,
  onlyDeflectAnimsThatPickupBall: false,
  useTripType: false,
  tripType: 1,
  useDesiredTripDirection: false,
  desiredTripDirection: [0, 0, 0],
  useSpecialVar1: false,
  specialVar1: 0,
  useSpecialVar2: false,
  specialVar2: 0,
  modifier: 0,
  ...overrides
});

const frame = (overrides = {}) => ({
  tick: 40, teamId: 0, playerId: 9, commands: [command()], ...overrides
});

test("creates a versioned immutable pointer-free player command frame", () => {
  const snapshot = createPlayerCommandFrame(frame());
  assert.equal(snapshot.schemaVersion, PLAYER_COMMAND_SCHEMA_VERSION);
  assert.deepEqual(snapshot.commands[0].desiredDirection, [1, 0, 0]);
  assert.equal(Object.isFrozen(snapshot), true);
  assert.equal(Object.isFrozen(snapshot.commands), true);
  assert.equal(Object.isFrozen(snapshot.commands[0].desiredDirection), true);
});

test("copies caller-owned command vectors", () => {
  const source = frame();
  const snapshot = createPlayerCommandFrame(source);
  source.commands[0].desiredDirection[0] = 999;
  assert.equal(snapshot.commands[0].desiredDirection[0], 1);
});

test("supports an empty command queue during incremental bring-up", () => {
  assert.deepEqual(createPlayerCommandFrame(frame({ commands: [] })).commands, []);
});

test("preserves upstream command function and strict-movement enum names", () => {
  for (const desiredFunctionType of ["none", "movement", "ballControl", "trap", "shortPass", "longPass", "highPass", "header", "shot", "deflect", "catch", "interfere", "trip", "sliding", "special"]) {
    assert.equal(createPlayerCommandFrame(frame({ commands: [command({ desiredFunctionType })] })).commands[0].desiredFunctionType, desiredFunctionType);
  }
  assert.throws(() => createPlayerCommandFrame(frame({ commands: [command({ desiredFunctionType: "runFast" })] })), /unknown/);
  assert.throws(() => createPlayerCommandFrame(frame({ commands: [command({ strictMovement: "sometimes" })] })), /strictMovement is unknown/);
});

test("validates optional touch metadata and converts player pointers to IDs", () => {
  const touchInfo = {
    inputDirection: [0, 1, 0], inputPower: 0.7,
    autoDirectionBias: 0.4, autoPowerBias: 0.3,
    desiredDirection: [0, 1, 0], desiredPower: 8,
    targetPlayerId: 12, forcedTargetPlayerId: null
  };
  const result = createPlayerCommandFrame(frame({
    commands: [command({ useTouchInfo: true, touchInfo })]
  }));
  assert.equal(result.commands[0].touchInfo.targetPlayerId, 12);
  assert.equal(result.commands[0].touchInfo.forcedTargetPlayerId, null);
  assert.equal(Object.isFrozen(result.commands[0].touchInfo), true);
  assert.throws(() => createPlayerCommandFrame(frame({
    commands: [command({ useTouchInfo: true, touchInfo: { ...touchInfo, targetPlayerId: -1 } })]
  })), /targetPlayerId/);
});

test("rejects malformed vectors and non-finite numeric command fields", () => {
  assert.throws(() => createPlayerCommandFrame(frame({
    commands: [command({ desiredDirection: [0, 1] })]
  })), /three-number array/);
  assert.throws(() => createPlayerCommandFrame(frame({
    commands: [command({ desiredVelocityFloat: Infinity })]
  })), /finite number/);
});

test("rejects invalid player identity, tick, and oversized command queues", () => {
  assert.throws(() => createPlayerCommandFrame(frame({ teamId: 2 })), /teamId/);
  assert.throws(() => createPlayerCommandFrame(frame({ playerId: -1 })), /playerId/);
  assert.throws(() => createPlayerCommandFrame(frame({ tick: -1 })), /tick/);
  assert.throws(() => createPlayerCommandFrame(frame({ commands: Array.from({ length: 65 }, () => command()) })), /at most 64/);
});

test("rejects modifier bits outside the upstream modifier mask", () => {
  assert.throws(() => createPlayerCommandFrame(frame({
    commands: [command({ modifier: 32 })]
  })), /modifier/);
});
