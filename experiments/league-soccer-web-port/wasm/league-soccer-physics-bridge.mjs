/**
 * Browser-side adapter for the pinned League-Soccer WASM ball-physics C ABI.
 *
 * Coordinates and units at this boundary match upstream: metres, X/Y ground
 * plane, Z vertical. Three.js Y-up conversion belongs in the renderer adapter,
 * not here. This module is deliberately not imported by the live Pitch11 game.
 */
export const LEAGUE_PHYSICS_CONFIG_FLOATS = 12;
export const LEAGUE_PHYSICS_STATE_FLOATS = 6;
export const LEAGUE_PHYSICS_INTERACTION_FLOATS = 2;

const CONFIG_KEYS = Object.freeze([
  "ballRadius", "bounce", "linearBounce", "drag", "friction",
  "linearFriction", "gravity", "grassHeight",
  "windX", "windY", "windZ", "wetness"
]);

function requireFinite(value, label) {
  if (!Number.isFinite(value)) throw new TypeError(`${label} must be a finite number`);
  return value;
}

/**
 * Creates a reusable bridge around an already initialized Emscripten module.
 * The caller owns module loading; this factory owns only its WASM allocations.
 */
export function createLeagueSoccerPhysicsBridge(Module) {
  if (!Module || typeof Module.cwrap !== "function" ||
      typeof Module._malloc !== "function" || typeof Module._free !== "function") {
    throw new TypeError("An initialized Emscripten physics module is required.");
  }

  const setDefaults = Module.cwrap("league_soccer_physics_config_defaults", null, ["number"]);
  const stepPhysics = Module.cwrap("league_soccer_physics_step", "number", ["number", "number", "number", "number"]);
  const statePtr = Module._malloc(LEAGUE_PHYSICS_STATE_FLOATS * 4);
  const configPtr = Module._malloc(LEAGUE_PHYSICS_CONFIG_FLOATS * 4);
  const interactionPtr = Module._malloc(LEAGUE_PHYSICS_INTERACTION_FLOATS * 4);
  if (!statePtr || !configPtr || !interactionPtr) {
    if (interactionPtr) Module._free(interactionPtr);
    if (configPtr) Module._free(configPtr);
    if (statePtr) Module._free(statePtr);
    throw new Error("Unable to allocate League-Soccer physics WASM memory.");
  }

  let disposed = false;
  const heap = () => {
    if (disposed) throw new Error("League-Soccer physics bridge has been disposed.");
    if (!(Module.HEAPF32 instanceof Float32Array)) {
      throw new TypeError("WASM module does not expose HEAPF32.");
    }
    return Module.HEAPF32;
  };
  const write = (ptr, values) => heap().set(values, ptr >>> 2);
  const read = (ptr, count) => Array.from(heap().subarray(ptr >>> 2, (ptr >>> 2) + count));

  setDefaults(configPtr);
  const config = read(configPtr, LEAGUE_PHYSICS_CONFIG_FLOATS);
  const configView = Object.fromEntries(CONFIG_KEYS.map((key, index) => [key, config[index]]));

  function setConfig(overrides = {}) {
    if (!overrides || typeof overrides !== "object") {
      throw new TypeError("Physics config overrides must be an object.");
    }
    const next = { ...configView };
    for (const [key, value] of Object.entries(overrides)) {
      if (!CONFIG_KEYS.includes(key)) throw new RangeError(`Unknown physics config key: ${key}`);
      next[key] = requireFinite(value, `config.${key}`);
    }
    const values = CONFIG_KEYS.map(key => next[key]);
    write(configPtr, values);
    for (const key of CONFIG_KEYS) configView[key] = next[key];
    return { ...configView };
  }

  function step(ball, deltaSeconds) {
    if (!ball || typeof ball !== "object") throw new TypeError("A mutable ball state object is required.");
    requireFinite(deltaSeconds, "deltaSeconds");
    if (deltaSeconds < 0) throw new RangeError("deltaSeconds cannot be negative.");
    const state = [ball.x, ball.y, ball.z, ball.vx, ball.vy, ball.vz];
    state.forEach((value, index) => requireFinite(value, `ball state[${index}]`));
    write(statePtr, state);
    write(interactionPtr, [0, 0]);
    const status = stepPhysics(statePtr, configPtr, deltaSeconds, interactionPtr);
    if (status !== 0) throw new Error(`League-Soccer physics step failed with status ${status}.`);
    const updated = read(statePtr, LEAGUE_PHYSICS_STATE_FLOATS);
    [ball.x, ball.y, ball.z, ball.vx, ball.vy, ball.vz] = updated;
    const [frictionFactor, grassInfluenceBias] = read(interactionPtr, LEAGUE_PHYSICS_INTERACTION_FLOATS);
    return { frictionFactor, grassInfluenceBias };
  }

  return {
    getConfig: () => ({ ...configView }),
    setConfig,
    step,
    dispose() {
      if (disposed) return;
      disposed = true;
      Module._free(interactionPtr);
      Module._free(configPtr);
      Module._free(statePtr);
    }
  };
}


/**
 * Demo-only fixed-step wrapper: upstream ApplyBallMotionForces updates momentum,
 * while Ball::Process integrates the resulting momentum into position.
 * This keeps that integration explicit and separate from the force API.
 */
export function stepDemoBall(bridge, ball, deltaSeconds) {
  bridge.step(ball, deltaSeconds);
  ball.x += ball.vx * deltaSeconds;
  ball.y += ball.vy * deltaSeconds;
  ball.z += ball.vz * deltaSeconds;
  return ball;
}
