/**
 * JavaScript -> native packed LSTickContext ABI writer.
 * Layout matches native/league-soccer-tick-context.h (schema v1, little-endian).
 */
export const LS_TICK_CONTEXT_SCHEMA_VERSION = 1;
export const LS_TICK_CONTEXT_FIXED_DELTA_MS = 10;
export const LS_TICK_CONTEXT_MAX_INPUTS = 22;

/** Button bit positions mirror upstream e_ButtonFunction in src/hid/ihidevice.hpp. */
export const LS_INPUT_BUTTON = Object.freeze({
  UP: 1 << 0, RIGHT: 1 << 1, DOWN: 1 << 2, LEFT: 1 << 3,
  LONG_PASS: 1 << 4, HIGH_PASS: 1 << 5, SHORT_PASS: 1 << 6, SHOT: 1 << 7,
  KEEPER_RUSH: 1 << 8, SLIDING: 1 << 9, PRESSURE: 1 << 10, TEAM_PRESSURE: 1 << 11,
  SWITCH: 1 << 12, SPECIAL: 1 << 13, SPRINT: 1 << 14, DRIBBLE: 1 << 15,
  SELECT: 1 << 16, START: 1 << 17
});
export const LS_INPUT_BUTTON_MASK = (1 << 18) - 1;
export const LS_TICK_CONTEXT_HEADER_BYTES = 36;
export const LS_TICK_PLAYER_INPUT_BYTES = 24;
export const LS_TICK_CONTEXT_BYTES =
  LS_TICK_CONTEXT_HEADER_BYTES +
  LS_TICK_CONTEXT_MAX_INPUTS * LS_TICK_PLAYER_INPUT_BYTES;

const U32_MAX = 0xffffffff;
const U64_MAX = 0xffffffffffffffffn;

function integer(value, label, min = 0, max = Number.MAX_SAFE_INTEGER) {
  if (!Number.isSafeInteger(value) || value < min || value > max) {
    throw new RangeError(label + " must be a safe integer in [" + min + ", " + max + "]");
  }
  return value;
}

function finiteAxis(value, label) {
  if (typeof value !== "number" || !Number.isFinite(value) || value < -1 || value > 1) {
    throw new RangeError(label + " must be finite and in [-1, 1]");
  }
  return value;
}

function normalizeContext(context) {
  if (!context || typeof context !== "object") throw new TypeError("tick context is required");
  const tickIndex = integer(context.tickIndex, "tickIndex");
  const simulationTimeMs = integer(
    context.simulationTimeMs ?? tickIndex * LS_TICK_CONTEXT_FIXED_DELTA_MS,
    "simulationTimeMs"
  );
  if (BigInt(tickIndex) > U64_MAX || BigInt(simulationTimeMs) > U64_MAX) {
    throw new RangeError("tick index or simulation time exceeds uint64");
  }
  if (context.deltaMs !== LS_TICK_CONTEXT_FIXED_DELTA_MS) {
    throw new RangeError("deltaMs must be exactly 10 for the upstream fixed tick");
  }
  const paused = context.paused === true;
  if (context.paused !== undefined && typeof context.paused !== "boolean") {
    throw new TypeError("paused must be boolean");
  }
  const inputs = context.inputs ?? [];
  if (!Array.isArray(inputs)) throw new TypeError("inputs must be an array");
  if (inputs.length > LS_TICK_CONTEXT_MAX_INPUTS) {
    throw new RangeError("inputs cannot exceed 22 players");
  }
  const seen = new Set();
  const normalizedInputs = inputs.map((input, index) => {
    if (!input || typeof input !== "object") throw new TypeError("inputs[" + index + "] is required");
    const teamId = integer(input.teamId, "inputs[" + index + "].teamId", 0, 0x7fffffff);
    const playerId = integer(input.playerId, "inputs[" + index + "].playerId", 0, 0x7fffffff);
    const buttons = integer(input.buttons ?? 0, "inputs[" + index + "].buttons", 0, LS_INPUT_BUTTON_MASK);
    const key = teamId + ":" + playerId;
    if (seen.has(key)) throw new RangeError("duplicate player input " + key);
    seen.add(key);
    return {
      teamId, playerId, buttons,
      axisX: finiteAxis(input.axisX ?? 0, "inputs[" + index + "].axisX"),
      axisY: finiteAxis(input.axisY ?? 0, "inputs[" + index + "].axisY")
    };
  });
  return { tickIndex, simulationTimeMs, paused, inputs: normalizedInputs };
}

/**
 * Writes one validated frame into caller-owned WASM memory.
 * Pass the allocated pointer returned by Module._malloc(LS_TICK_CONTEXT_BYTES).
 * The HEAPU8 view is refreshed each call because Emscripten memory may grow.
 */
export function writeLeagueSoccerTickContext(Module, pointer, context) {
  if (!Module || typeof Module._malloc !== "function" ||
      !(Module.HEAPU8 instanceof Uint8Array)) {
    throw new TypeError("an initialized Emscripten module with HEAPU8 is required");
  }
  integer(pointer, "pointer", 1, 0x7fffffff);
  const frame = normalizeContext(context);
  const heap = Module.HEAPU8;
  if (pointer + LS_TICK_CONTEXT_BYTES > heap.byteLength) {
    throw new RangeError("tick context buffer is outside current WASM memory");
  }
  const view = new DataView(heap.buffer, heap.byteOffset + pointer, LS_TICK_CONTEXT_BYTES);
  view.setUint32(0, LS_TICK_CONTEXT_SCHEMA_VERSION, true);
  view.setUint32(4, 1, true);
  view.setBigUint64(8, BigInt(frame.tickIndex), true);
  view.setUint32(16, LS_TICK_CONTEXT_FIXED_DELTA_MS, true);
  view.setBigUint64(20, BigInt(frame.simulationTimeMs), true);
  view.setUint32(28, frame.paused ? 1 : 0, true);
  view.setUint32(32, frame.inputs.length, true);
  for (let i = 0; i < frame.inputs.length; i++) {
    const input = frame.inputs[i];
    const offset = LS_TICK_CONTEXT_HEADER_BYTES + i * LS_TICK_PLAYER_INPUT_BYTES;
    view.setInt32(offset, input.teamId, true);
    view.setInt32(offset + 4, input.playerId, true);
    view.setUint32(offset + 8, input.buttons, true);
    view.setUint32(offset + 12, 1, true);
    view.setFloat32(offset + 16, input.axisX, true);
    view.setFloat32(offset + 20, input.axisY, true);
  }
  return LS_TICK_CONTEXT_BYTES;
}
