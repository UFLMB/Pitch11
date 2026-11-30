import test from "node:test";
import assert from "node:assert/strict";
import { createLeagueSoccerPhysicsBridge } from "./league-soccer-physics-bridge.mjs";

function fakeModule({ status = 0 } = {}) {
  const memory = new ArrayBuffer(4096);
  const Module = {
    HEAPF32: new Float32Array(memory),
    allocations: [],
    freed: [],
    _malloc(bytes) {
      const ptr = 16 + this.allocations.reduce((sum, item) => sum + item.bytes, 0);
      this.allocations.push({ ptr, bytes });
      return ptr;
    },
    _free(ptr) { this.freed.push(ptr); },
    cwrap(name) {
      if (name === "league_soccer_physics_config_defaults") {
        return (ptr) => this.HEAPF32.set(
          [0.11, 0.64, 0.05, 0.017, 0.06, 1.55, -9.81, 0.025, 0, 0, 0, 0],
          ptr >>> 2
        );
      }
      if (name === "league_soccer_physics_step") {
        return (statePtr, configPtr, dt, interactionPtr) => {
          this.lastCall = { statePtr, configPtr, dt, interactionPtr };
          this.HEAPF32.set([0.25, 0.5], interactionPtr >>> 2);
          return status;
        };
      }
      throw new Error("Unexpected C ABI export: " + name);
    }
  };
  return Module;
}

test("bridge allocates reusable WASM buffers and reads upstream defaults", () => {
  const Module = fakeModule();
  const bridge = createLeagueSoccerPhysicsBridge(Module);
  assert.equal(Module.allocations.length, 3);
  const config = bridge.getConfig();
  const expected = {
    ballRadius: 0.11, bounce: 0.64, linearBounce: 0.05, drag: 0.017,
    friction: 0.06, linearFriction: 1.55, gravity: -9.81, grassHeight: 0.025,
    windX: 0, windY: 0, windZ: 0, wetness: 0
  };
  for (const [key, value] of Object.entries(expected)) {
    assert.ok(Math.abs(config[key] - value) <= 1e-6,
      `${key}: expected ${value}, received ${config[key]}`);
  }
  bridge.dispose();
  assert.equal(Module.freed.length, 3);
});

test("bridge marshals upstream Z-up ball state without renderer-axis conversion", () => {
  const Module = fakeModule();
  const bridge = createLeagueSoccerPhysicsBridge(Module);
  const ball = { x: 12, y: 34, z: 0.11, vx: 3, vy: 4, vz: 0 };
  const interaction = bridge.step(ball, 1 / 60);
  assert.deepEqual(Module.HEAPF32.slice(Module.lastCall.statePtr >>> 2, (Module.lastCall.statePtr >>> 2) + 6),
    new Float32Array([12, 34, 0.11, 3, 4, 0]));
  assert.deepEqual(interaction, { frictionFactor: 0.25, grassInfluenceBias: 0.5 });
  assert.equal(Module.lastCall.dt, 1 / 60);
  bridge.dispose();
});

test("bridge applies validated config overrides", () => {
  const bridge = createLeagueSoccerPhysicsBridge(fakeModule());
  const config = bridge.setConfig({ windX: 2, wetness: 1 });
  assert.equal(config.windX, 2);
  assert.equal(config.wetness, 1);
  assert.throws(() => bridge.setConfig({ unknown: 1 }), /Unknown physics config key/);
  assert.throws(() => bridge.setConfig({ gravity: Infinity }), /finite number/);
  bridge.dispose();
});

test("bridge rejects invalid states and failed C ABI steps", () => {
  const bridge = createLeagueSoccerPhysicsBridge(fakeModule({ status: -1 }));
  assert.throws(() => bridge.step(null, 0.01), /ball state object/);
  assert.throws(() => bridge.step({ x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0 }, -0.01), /cannot be negative/);
  assert.throws(() => bridge.step({ x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: NaN }, 0.01), /finite number/);
  assert.throws(() => bridge.step({ x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0 }, 0.01), /status -1/);
  bridge.dispose();
  assert.throws(() => bridge.step({ x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0 }, 0.01), /disposed/);
});
