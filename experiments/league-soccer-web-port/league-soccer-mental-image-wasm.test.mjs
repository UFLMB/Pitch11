import test from "node:test";
import assert from "node:assert/strict";
import {
  decodeLeagueSoccerMentalImageWasmSnapshot,
  readLeagueSoccerMentalImageFromWasm,
  LEAGUE_SOCCER_MENTAL_IMAGE_WASM_BYTES,
  LEAGUE_SOCCER_MENTAL_IMAGE_WASM_HEADER_BYTES,
  LEAGUE_SOCCER_MENTAL_IMAGE_WASM_PLAYER_BYTES
} from "./league-soccer-mental-image-wasm.mjs";

function fixture() {
  const bytes = new Uint8Array(LEAGUE_SOCCER_MENTAL_IMAGE_WASM_BYTES + 16);
  const view = new DataView(bytes.buffer);
  view.setUint32(0, 1, true);
  view.setUint32(4, 1, true);
  view.setUint32(8, 42, true);
  view.setUint32(12, 420, true);
  view.setUint32(16, 2, true);
  const player = (base, teamId, playerId, side) => {
    view.setInt32(base, teamId, true);
    view.setInt32(base + 4, side, true);
    view.setInt32(base + 8, playerId, true);
    for (let offset = 12; offset < 64; offset += 4) view.setFloat32(base + offset, offset / 10, true);
    view.setInt32(base + 64, 1, true);
    for (let offset = 68; offset < 92; offset += 4) view.setFloat32(base + offset, offset / 10, true);
    view.setInt32(base + 92, 2, true);
    for (let offset = 96; offset < 120; offset += 4) view.setFloat32(base + offset, offset / 10, true);
  };
  const p0 = LEAGUE_SOCCER_MENTAL_IMAGE_WASM_HEADER_BYTES;
  player(p0, 0, 3, -1);
  player(p0 + LEAGUE_SOCCER_MENTAL_IMAGE_WASM_PLAYER_BYTES, 1, 8, 1);
  const ball = LEAGUE_SOCCER_MENTAL_IMAGE_WASM_HEADER_BYTES + 22 * LEAGUE_SOCCER_MENTAL_IMAGE_WASM_PLAYER_BYTES;
  for (let i = 0; i < 300 * 3; i++) view.setFloat32(ball + i * 4, i / 100, true);
  return bytes;
}

test("decodes the exact pointer-free upstream ABI layout", () => {
  const bytes = fixture();
  const result = decodeLeagueSoccerMentalImageWasmSnapshot({ bytes });
  assert.equal(result.schemaVersion, 1);
  assert.equal(result.tick, 42);
  assert.equal(result.actualTimeMs, 420);
  assert.deepEqual(result.players.map(p => [p.teamId, p.playerId, p.side]), [[0, 3, -1], [1, 8, 1]]);
  assert.equal(result.players[0].formationEntry.role, 1);
  assert.equal(result.players[0].dynamicFormationEntry.role, 2);
  assert.equal(result.players[0].position.length, 3);
  assert.equal(result.ballPredictions.length, 300);
  assert.ok(result.ballPredictions[299].every((v, i) => Math.abs(v - [8.97, 8.98, 8.99][i]) < 1e-5));
  assert.ok(Object.isFrozen(result));
  assert.ok(Object.isFrozen(result.players[0].formationEntry.position));
});

test("reads from an Emscripten module heap at an explicit pointer", () => {
  const bytes = fixture();
  const result = readLeagueSoccerMentalImageFromWasm({ HEAPU8: bytes }, 16);
  assert.equal(result.tick, 0);
});

test("rejects invalid headers, truncated memory, duplicate identities and invalid values", () => {
  const invalidHeader = fixture();
  new DataView(invalidHeader.buffer).setUint32(4, 0, true);
  assert.throws(() => decodeLeagueSoccerMentalImageWasmSnapshot({ bytes: invalidHeader }), /not marked valid/);

  const truncated = fixture().subarray(0, LEAGUE_SOCCER_MENTAL_IMAGE_WASM_BYTES - 1);
  assert.throws(() => decodeLeagueSoccerMentalImageWasmSnapshot({ bytes: truncated }), /truncated/);

  const duplicate = fixture();
  const view = new DataView(duplicate.buffer);
  const second = LEAGUE_SOCCER_MENTAL_IMAGE_WASM_HEADER_BYTES + LEAGUE_SOCCER_MENTAL_IMAGE_WASM_PLAYER_BYTES;
  view.setInt32(second, 0, true);
  view.setInt32(second + 8, 3, true);
  assert.throws(() => decodeLeagueSoccerMentalImageWasmSnapshot({ bytes: duplicate }), /duplicate/);

  const nonFinite = fixture();
  view.setFloat32(LEAGUE_SOCCER_MENTAL_IMAGE_WASM_HEADER_BYTES + 12, NaN, true);
  assert.throws(() => decodeLeagueSoccerMentalImageWasmSnapshot({ bytes: nonFinite }), /finite/);
});

test("rejects wrong memory views and invalid pointers", () => {
  assert.throws(() => decodeLeagueSoccerMentalImageWasmSnapshot({ bytes: new ArrayBuffer(32) }), /Uint8Array/);
  assert.throws(() => readLeagueSoccerMentalImageFromWasm({ HEAPU8: fixture() }, -1), /non-negative/);
});
