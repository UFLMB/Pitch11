// Browser-side decoder for the pointer-free upstream MentalImage C ABI.
// Input is a byte range in Emscripten linear memory; this does not create data
// or imply that the upstream gameplay runtime is already linked into WASM.

export const LEAGUE_SOCCER_MENTAL_IMAGE_WASM_SCHEMA_VERSION = 1;
export const LEAGUE_SOCCER_MENTAL_IMAGE_WASM_HEADER_BYTES = 20;
export const LEAGUE_SOCCER_MENTAL_IMAGE_WASM_PLAYER_BYTES = 120;
export const LEAGUE_SOCCER_MENTAL_IMAGE_WASM_PLAYER_LIMIT = 22;
export const LEAGUE_SOCCER_MENTAL_IMAGE_WASM_BALL_SAMPLES = 300;
export const LEAGUE_SOCCER_MENTAL_IMAGE_WASM_BYTES =
  LEAGUE_SOCCER_MENTAL_IMAGE_WASM_HEADER_BYTES +
  LEAGUE_SOCCER_MENTAL_IMAGE_WASM_PLAYER_BYTES * LEAGUE_SOCCER_MENTAL_IMAGE_WASM_PLAYER_LIMIT +
  12 * LEAGUE_SOCCER_MENTAL_IMAGE_WASM_BALL_SAMPLES;

const integer = (value, label) => {
  if (!Number.isSafeInteger(value) || value < 0) throw new RangeError(label + " must be a non-negative integer");
  return value;
};
const finite = (value, label) => {
  if (!Number.isFinite(value)) throw new RangeError(label + " must be finite");
  return value;
};
const readVec3 = (view, offset, label) => Object.freeze([
  finite(view.getFloat32(offset, true), label + ".x"),
  finite(view.getFloat32(offset + 4, true), label + ".y"),
  finite(view.getFloat32(offset + 8, true), label + ".z")
]);
const readFormation = (view, offset, label) => {
  const role = view.getInt32(offset, true);
  if (role < 0 || role >= 10) throw new RangeError(label + ".role is outside the upstream role range");
  return Object.freeze({
    role,
    databasePosition: readVec3(view, offset + 4, label + ".databasePosition"),
    position: readVec3(view, offset + 16, label + ".position")
  });
};
const readPlayer = (view, offset, index) => {
  const teamId = view.getInt32(offset, true);
  const side = view.getInt32(offset + 4, true);
  const playerId = view.getInt32(offset + 8, true);
  if (teamId !== 0 && teamId !== 1) throw new RangeError("player[" + index + "].teamId must be 0 or 1");
  if (side !== -1 && side !== 1) throw new RangeError("player[" + index + "].side must be -1 or 1");
  if (playerId < 0) throw new RangeError("player[" + index + "].playerId must be non-negative");
  return Object.freeze({
    teamId, side, playerId,
    position: readVec3(view, offset + 12, "player.position"),
    directionVec: readVec3(view, offset + 24, "player.directionVec"),
    bodyDirectionVec: readVec3(view, offset + 36, "player.bodyDirectionVec"),
    velocity: finite(view.getFloat32(offset + 48, true), "player.velocity"),
    movement: readVec3(view, offset + 52, "player.movement"),
    formationEntry: readFormation(view, offset + 64, "player.formationEntry"),
    dynamicFormationEntry: readFormation(view, offset + 92, "player.dynamicFormationEntry")
  });
};

/** Decode one LSMentalImageSnapshot at byteOffset in a WASM HEAPU8 view. */
export function decodeLeagueSoccerMentalImageWasmSnapshot(input) {
  if (!input || typeof input !== "object") throw new TypeError("decoder input is required");
  const { bytes, byteOffset = 0 } = input;
  if (!(bytes instanceof Uint8Array)) throw new TypeError("bytes must be a Uint8Array such as Module.HEAPU8");
  integer(byteOffset, "byteOffset");
  if (byteOffset + LEAGUE_SOCCER_MENTAL_IMAGE_WASM_BYTES > bytes.byteLength) {
    throw new RangeError("MentalImage snapshot memory range is truncated");
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset + byteOffset, LEAGUE_SOCCER_MENTAL_IMAGE_WASM_BYTES);
  const schemaVersion = view.getUint32(0, true);
  const valid = view.getUint32(4, true);
  const tick = view.getUint32(8, true);
  const actualTimeMs = view.getUint32(12, true);
  const playerCount = view.getUint32(16, true);
  if (schemaVersion !== LEAGUE_SOCCER_MENTAL_IMAGE_WASM_SCHEMA_VERSION) {
    throw new RangeError("unsupported MentalImage snapshot schema version");
  }
  if (valid !== 1) throw new RangeError("MentalImage snapshot is not marked valid");
  if (playerCount > LEAGUE_SOCCER_MENTAL_IMAGE_WASM_PLAYER_LIMIT) {
    throw new RangeError("MentalImage player count exceeds 22");
  }

  const players = [];
  const identities = new Set();
  for (let i = 0; i < playerCount; i++) {
    const player = readPlayer(view, LEAGUE_SOCCER_MENTAL_IMAGE_WASM_HEADER_BYTES + i * LEAGUE_SOCCER_MENTAL_IMAGE_WASM_PLAYER_BYTES, i);
    const key = player.teamId + ":" + player.playerId;
    if (identities.has(key)) throw new RangeError("duplicate MentalImage player " + key);
    identities.add(key);
    players.push(player);
  }

  const ballOffset = LEAGUE_SOCCER_MENTAL_IMAGE_WASM_HEADER_BYTES +
    LEAGUE_SOCCER_MENTAL_IMAGE_WASM_PLAYER_BYTES * LEAGUE_SOCCER_MENTAL_IMAGE_WASM_PLAYER_LIMIT;
  const ballPredictions = [];
  for (let i = 0; i < LEAGUE_SOCCER_MENTAL_IMAGE_WASM_BALL_SAMPLES; i++) {
    ballPredictions.push(readVec3(view, ballOffset + i * 12, "ballPredictions[" + i + "]"));
  }

  return Object.freeze({
    schemaVersion, valid: true, tick, actualTimeMs,
    players: Object.freeze(players),
    ballPredictions: Object.freeze(ballPredictions)
  });
}

/** Convenience wrapper for a live Emscripten module and exported data pointer. */
export function readLeagueSoccerMentalImageFromWasm(module, pointer) {
  if (!module || !(module.HEAPU8 instanceof Uint8Array)) {
    throw new TypeError("an initialized Emscripten module with HEAPU8 is required");
  }
  integer(pointer, "pointer");
  return decodeLeagueSoccerMentalImageWasmSnapshot({ bytes: module.HEAPU8, byteOffset: pointer });
}
