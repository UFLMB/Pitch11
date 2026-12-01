const assert = require("node:assert/strict");
const createLeagueSoccerPhysics = require(process.argv[2]);

(async () => {
  const Module = await createLeagueSoccerPhysics();
  const { pathToFileURL } = require("node:url");
  const { dirname } = require("node:path");
  const { createLeagueSoccerPhysicsBridge, stepDemoBall } = await import(
    new URL("./league-soccer-physics-bridge.mjs", pathToFileURL(__filename))
  );
  const bridge = createLeagueSoccerPhysicsBridge(Module);
  try {
    const bridgedBall = { x: 0, y: 0, z: 0.11, vx: 10, vy: 0, vz: 0 };
    bridge.setConfig({ drag: 0, gravity: 0 });
    bridge.step(bridgedBall, 0.1);
    assert.ok(Math.abs(bridgedBall.vx - 9.245) < 1e-4,
      `real WASM bridge ground roll: ${bridgedBall.vx}`);
    assert.ok(Math.abs(bridgedBall.z - 0.11) < 1e-6,
      `real WASM bridge vertical coordinate: ${bridgedBall.z}`);
    // Exercise the same force + momentum-to-position step used by demo.html.
    const movingBall = { x: 0, y: 0, z: 1.25, vx: 7, vy: 0, vz: 2.4 };
    bridge.setConfig({ drag: 0, gravity: 0 });
    for (let i = 0; i < 120; i++) stepDemoBall(bridge, movingBall, 1 / 120);
    assert.ok(movingBall.x > 6.9,
      `demo ball must advance horizontally through real WASM: ${movingBall.x}`);
    assert.ok(movingBall.z > 3.5,
      `demo ball must integrate vertical momentum: ${movingBall.z}`);
    assert.ok(Object.values(movingBall).every(Number.isFinite), "demo ball state stays finite");
  } finally {
    bridge.dispose();
  }
  const defaults = Module.cwrap("league_soccer_physics_config_defaults", null, ["number"]);
  const step = Module.cwrap("league_soccer_physics_step", "number", ["number", "number", "number", "number"]);

  const statePtr = Module._malloc(6 * 4);
  const configPtr = Module._malloc(12 * 4);
  const interactionPtr = Module._malloc(2 * 4);
  assert.ok(statePtr && configPtr && interactionPtr, "WASM memory allocation");

  const write = (ptr, values) => Module.HEAPF32.set(values, ptr >>> 2);
  const read = (ptr, count) => Array.from(Module.HEAPF32.subarray(ptr >>> 2, (ptr >>> 2) + count));
  const assertArrayClose = (actual, expected, tolerance = 1e-6, label = "values") => {
    assert.equal(actual.length, expected.length, `${label}: length`);
    actual.forEach((value, index) => {
      assert.ok(
        Math.abs(value - expected[index]) <= tolerance,
        `${label}[${index}]: expected ${expected[index]}, received ${value}`
      );
    });
  };

  try {
    defaults(configPtr);
    const config = read(configPtr, 12);
    assertArrayClose(config.slice(0, 8), [0.11, 0.64, 0.05, 0.017, 0.06, 1.55, -9.81, 0.025], 1e-6, "default config");
    assertArrayClose(config.slice(8), [0, 0, 0, 0], 1e-6, "default wind and wetness");

    // Airborne gravity + drag: this must be the upstream C++ implementation,
    // called through the generated WASM module and its C ABI.
    write(statePtr, [0, 0, 1, 10, 0, 10]);
    config[3] = 0; // drag
    config[4] = 0; // friction
    config[5] = 0; // linear friction
    write(configPtr, config);
    assert.equal(step(statePtr, configPtr, 0.1, interactionPtr), 0);
    const airborne = read(statePtr, 6);
    assert.ok(Math.abs(airborne[5] - 9.019) < 1e-4, `vertical velocity: ${airborne[5]}`);
    assert.ok(Math.abs(airborne[3] - 10) < 1e-4);

    // Ground impact and bounce.
    write(statePtr, [0, 0, 0.05, 0, 0, -10]);
    config[6] = 0; // gravity
    write(configPtr, config);
    assert.equal(step(statePtr, configPtr, 0.1, interactionPtr), 0);
    const bounced = read(statePtr, 6);
    const interaction = read(interactionPtr, 2);
    assert.ok(Math.abs(bounced[2] - 0.11) < 1e-4);
    assert.ok(Math.abs(bounced[5] - 6.35) < 1e-4);
    assert.ok(Math.abs(interaction[0] - (9.5 / 12)) < 1e-4);

    const runPhysicsCase = (initialState, overrides, timeStep = 0.1) => {
      defaults(configPtr);
      const caseConfig = read(configPtr, 12);
      for (const [index, value] of Object.entries(overrides)) {
        caseConfig[Number(index)] = value;
      }
      write(statePtr, initialState);
      write(configPtr, caseConfig);
      write(interactionPtr, [0, 0]);
      assert.equal(step(statePtr, configPtr, timeStep, interactionPtr), 0);
      return { state: read(statePtr, 6), interaction: read(interactionPtr, 2) };
    };

    // Ground roll: isolate the upstream quadratic + linear turf friction.
    const groundRoll = runPhysicsCase(
      [0, 0, 0.11, 10, 0, 0],
      { 3: 0, 6: 0 },
      0.1
    );
    assert.ok(Math.abs(groundRoll.state[3] - 9.245) < 1e-4, `ground roll speed: ${groundRoll.state[3]}`);
    assert.ok(Math.abs(groundRoll.state[2] - 0.11) < 1e-6);
    assert.ok(Math.abs(groundRoll.interaction[1] - 1) < 1e-6);

    // Air drag: at altitude, the default quadratic drag reduces speed by k*v^2*dt.
    const airDrag = runPhysicsCase(
      [0, 0, 10, 10, 0, 0],
      { 6: 0, 4: 0, 5: 0 },
      0.1
    );
    assert.ok(Math.abs(airDrag.state[3] - 9.83) < 1e-4, `air drag speed: ${airDrag.state[3]}`);

    // Wind affects an airborne ball, including a stationary ball accelerated by wind.
    const wind = runPhysicsCase(
      [0, 0, 10, 0, 0, 0],
      { 3: 0, 6: 0, 8: 2, 9: -1, 10: 0 },
      0.1
    );
    assertArrayClose(wind.state.slice(3), [0.2, -0.1, 0], 1e-6, "airborne wind momentum");

    // Wet turf halves ground friction at full wetness, retaining more ball speed.
    const dryRoll = runPhysicsCase(
      [0, 0, 0.11, 10, 0, 0],
      { 3: 0, 6: 0, 11: 0 },
      0.1
    );
    const wetRoll = runPhysicsCase(
      [0, 0, 0.11, 10, 0, 0],
      { 3: 0, 6: 0, 11: 1 },
      0.1
    );
    assert.ok(Math.abs(dryRoll.state[3] - 9.245) < 1e-4);
    assert.ok(Math.abs(wetRoll.state[3] - 9.6225) < 1e-4);
    assert.ok(wetRoll.state[3] > dryRoll.state[3], "wet turf must retain more speed");

    // A stationary grounded ball must remain finite and must not gain momentum.
    const stationary = runPhysicsCase(
      [0, 0, 0.11, 0, 0, 0],
      { 3: 0, 6: 0 },
      0.1
    );
    assert.ok(stationary.state.every(Number.isFinite), "zero-speed state must stay finite");
    assertArrayClose(stationary.state.slice(3), [0, 0, 0], 1e-6, "zero-speed momentum");

    assert.equal(step(0, configPtr, 0.1, interactionPtr), -1, "reject null state pointer");
    assert.equal(step(statePtr, configPtr, -0.1, interactionPtr), -1, "reject negative timestep");
    process.stdout.write("League-Soccer WASM C ABI smoke tests: PASS\\n");
  } finally {
    Module._free(interactionPtr);
    Module._free(configPtr);
    Module._free(statePtr);
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
