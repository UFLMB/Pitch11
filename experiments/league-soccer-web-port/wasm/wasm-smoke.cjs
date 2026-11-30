const assert = require("node:assert/strict");
const createLeagueSoccerPhysics = require(process.argv[2]);

(async () => {
  const Module = await createLeagueSoccerPhysics();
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
