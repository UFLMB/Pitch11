import test from "node:test";
import assert from "node:assert/strict";
import {
  LS_INPUT_BUTTON,
  LS_INPUT_BUTTON_MASK,
  LS_TICK_CONTEXT_BYTES,
  LS_TICK_CONTEXT_HEADER_BYTES,
  LS_TICK_PLAYER_INPUT_BYTES,
  writeLeagueSoccerTickContext
} from "./league-soccer-tick-context-bridge.mjs";

function fakeModule(byteLength = 4096) {
  const memory = new ArrayBuffer(byteLength);
  return {
    HEAPU8: new Uint8Array(memory),
    _malloc: () => 256
  };
}

test("writes schema v1 packed native tick context and player controls", () => {
  const Module = fakeModule();
  const ptr = 128;
  const written = writeLeagueSoccerTickContext(Module, ptr, {
    tickIndex: 123,
    simulationTimeMs: 1230,
    deltaMs: 10,
    paused: false,
    inputs: [
      { teamId: 0, playerId: 7, buttons: 0x14, axisX: 0.25, axisY: -0.5 },
      { teamId: 1, playerId: 19, buttons: LS_INPUT_BUTTON_MASK, axisX: -1, axisY: 1 }
    ]
  });
  assert.equal(written, LS_TICK_CONTEXT_BYTES);
  const view = new DataView(Module.HEAPU8.buffer, ptr, LS_TICK_CONTEXT_BYTES);
  assert.equal(view.getUint32(0, true), 1);
  assert.equal(view.getUint32(4, true), 1);
  assert.equal(view.getBigUint64(8, true), 123n);
  assert.equal(view.getUint32(16, true), 10);
  assert.equal(view.getBigUint64(20, true), 1230n);
  assert.equal(view.getUint32(28, true), 0);
  assert.equal(view.getUint32(32, true), 2);
  const first = LS_TICK_CONTEXT_HEADER_BYTES;
  assert.equal(view.getInt32(first, true), 0);
  assert.equal(view.getInt32(first + 4, true), 7);
  assert.equal(view.getUint32(first + 8, true), 0x14);
  assert.equal(view.getUint32(first + 12, true), 1);
  assert.equal(view.getFloat32(first + 16, true), 0.25);
  assert.equal(view.getFloat32(first + 20, true), -0.5);
  const second = first + LS_TICK_PLAYER_INPUT_BYTES;
  assert.equal(view.getInt32(second, true), 1);
  assert.equal(view.getInt32(second + 4, true), 19);
  assert.equal(view.getUint32(second + 8, true), LS_INPUT_BUTTON_MASK);
  assert.equal(view.getFloat32(second + 16, true), -1);
  assert.equal(view.getFloat32(second + 20, true), 1);
});

test("derives simulation time from tick and writes pause state", () => {
  const Module = fakeModule();
  writeLeagueSoccerTickContext(Module, 64, { tickIndex: 900, deltaMs: 10, paused: true });
  const view = new DataView(Module.HEAPU8.buffer, 64, LS_TICK_CONTEXT_BYTES);
  assert.equal(view.getBigUint64(20, true), 9000n);
  assert.equal(view.getUint32(28, true), 1);
  assert.equal(view.getUint32(32, true), 0);
});

test("rejects malformed frames before writing", () => {
  const Module = fakeModule();
  const ptr = 100;
  const cases = [
    [{ tickIndex: -1, deltaMs: 10 }, RangeError],
    [{ tickIndex: 1, deltaMs: 16 }, RangeError],
    [{ tickIndex: 1, deltaMs: 10, inputs: Array(23).fill({ teamId: 0, playerId: 1 }) }, RangeError],
    [{ tickIndex: 1, deltaMs: 10, inputs: [{ teamId: 0, playerId: 1, axisX: 1.01 }] }, RangeError],
    [{ tickIndex: 1, deltaMs: 10, inputs: [{ teamId: 0, playerId: 1 }, { teamId: 0, playerId: 1 }] }, RangeError],
    [{ tickIndex: 1, deltaMs: 10, inputs: [{ teamId: 0, playerId: 1, buttons: -1 }] }, RangeError],
    [{ tickIndex: 1, deltaMs: 10, inputs: [{ teamId: 0, playerId: 1, buttons: 1 << 18 }] }, RangeError]
  ];
  for (const [frame, error] of cases) {
    Module.HEAPU8.fill(0xaa, ptr, ptr + LS_TICK_CONTEXT_BYTES);
    assert.throws(() => writeLeagueSoccerTickContext(Module, ptr, frame), error);
    assert.equal(Module.HEAPU8[ptr], 0xaa);
  }
});

test("rejects invalid pointer or insufficient WASM memory", () => {
  const Module = fakeModule(1024);
  assert.throws(() => writeLeagueSoccerTickContext(Module, 0, { tickIndex: 0, deltaMs: 10 }), RangeError);
  assert.throws(() => writeLeagueSoccerTickContext(Module, 900, { tickIndex: 0, deltaMs: 10 }), RangeError);
});


test("button bits follow upstream HID enum order", () => {
  assert.equal(LS_INPUT_BUTTON.UP, 1 << 0);
  assert.equal(LS_INPUT_BUTTON.SHORT_PASS, 1 << 6);
  assert.equal(LS_INPUT_BUTTON.SHOT, 1 << 7);
  assert.equal(LS_INPUT_BUTTON.SPRINT, 1 << 14);
  assert.equal(LS_INPUT_BUTTON.START, 1 << 17);
  assert.equal(LS_INPUT_BUTTON_MASK, 0x3ffff);
});
