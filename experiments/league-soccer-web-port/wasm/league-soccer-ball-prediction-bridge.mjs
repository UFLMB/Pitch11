/**
 * Browser adapter for the extracted League-Soccer Ball::CalculatePrediction
 * WASM kernel. The source algorithm is checked against pinned native upstream
 * output in CI; this adapter only marshals state and prediction snapshots.
 */
export const LEAGUE_BALL_PREDICTION_SAMPLE_MS = 10;
export const LEAGUE_BALL_PREDICTION_MAX_HORIZON_MS = 3000;

const PHYSICS_KEYS = Object.freeze([
  "ballRadius", "bounce", "linearBounce", "drag", "friction",
  "linearFriction", "gravity", "grassHeight",
  "windX", "windY", "windZ", "wetness"
]);
const DEFAULT_PHYSICS = Object.freeze({
  ballRadius: 0.11, bounce: 0.62, linearBounce: 0.06, drag: 0.015,
  friction: 0.04, linearFriction: 1.38, gravity: -9.81,
  grassHeight: 0.025, windX: 0, windY: 0, windZ: 0, wetness: 0
});
const IDENTITY_QUATERNION = Object.freeze([0, 0, 0, 1]);

function vector(value, length, label, fallback) {
  const source = value ?? fallback;
  if (!Array.isArray(source) || source.length !== length) {
    throw new TypeError(label + " must contain exactly " + length + " numbers");
  }
  return source.map((part, index) => {
    if (typeof part !== "number" || !Number.isFinite(part)) {
      throw new TypeError(label + "[" + index + "] must be finite");
    }
    return part;
  });
}

function physicsConfig(overrides = {}) {
  if (!overrides || typeof overrides !== "object" || Array.isArray(overrides)) {
    throw new TypeError("physics must be an object");
  }
  const next = { ...DEFAULT_PHYSICS };
  for (const [key, value] of Object.entries(overrides)) {
    if (!PHYSICS_KEYS.includes(key)) throw new RangeError("Unknown physics field: " + key);
    if (typeof value !== "number" || !Number.isFinite(value)) {
      throw new TypeError("physics." + key + " must be finite");
    }
    next[key] = value;
  }
  return PHYSICS_KEYS.map(key => next[key]);
}

export function createLeagueSoccerBallPredictionBridge(Module) {
  if (!Module || typeof Module.cwrap !== "function" ||
      typeof Module._malloc !== "function" || typeof Module._free !== "function") {
    throw new TypeError("An initialized Emscripten ball-prediction module is required");
  }
  const run = Module.cwrap("league_soccer_ball_prediction_run", "number",
    ["number","number","number","number","number","number","number",
     "number","number","number","number","number","number","number"]);

  const allocations = [];
  const allocate = bytes => {
    const pointer = Module._malloc(bytes);
    if (!pointer) throw new Error("Unable to allocate ball-prediction WASM memory");
    allocations.push(pointer);
    return pointer;
  };
  let disposed = false;
  try {
    const positionPtr = allocate(3 * 4);
    const momentumPtr = allocate(3 * 4);
    const rotationPtr = allocate(4 * 4);
    const orientationPtr = allocate(4 * 4);
    const physicsPtr = allocate(12 * 4);
    const positionsPtr = allocate((LEAGUE_BALL_PREDICTION_MAX_HORIZON_MS / 10) * 3 * 4);
    const firstMomentumPtr = allocate(3 * 4);
    const firstRotationPtr = allocate(4 * 4);
    const firstOrientationPtr = allocate(4 * 4);
    const sampleCountPtr = allocate(4);
    const eventsPtr = allocate(2 * 4);

    const live = () => {
      if (disposed) throw new Error("Ball-prediction bridge has been disposed");
      if (!(Module.HEAPF32 instanceof Float32Array) ||
          !(Module.HEAPU32 instanceof Uint32Array)) {
        throw new TypeError("WASM module must expose HEAPF32 and HEAPU32");
      }
    };
    const write = (pointer, values) => {
      live();
      Module.HEAPF32.set(values, pointer >>> 2);
    };
    const readFloats = (pointer, count) => {
      live();
      return Array.from(Module.HEAPF32.subarray(pointer >>> 2, (pointer >>> 2) + count));
    };
    const readUint = pointer => {
      live();
      return Module.HEAPU32[pointer >>> 2];
    };

    return Object.freeze({
      predict(input, options = {}) {
        live();
        if (!input || typeof input !== "object") throw new TypeError("ball state is required");
        const position = vector(input.position, 3, "position");
        const momentum = vector(input.momentum, 3, "momentum");
        const rotation = vector(input.rotation, 4, "rotation", IDENTITY_QUATERNION);
        const orientation = vector(input.orientation, 4, "orientation", IDENTITY_QUATERNION);
        const physics = physicsConfig(input.physics);
        const horizon = options.predictionHorizonMs ?? LEAGUE_BALL_PREDICTION_MAX_HORIZON_MS;
        if (!Number.isInteger(horizon) || horizon < 20 ||
            horizon > LEAGUE_BALL_PREDICTION_MAX_HORIZON_MS || horizon % 10 !== 0) {
          throw new RangeError("predictionHorizonMs must be a 10 ms multiple in [20, 3000]");
        }
        const ballIsInGoal = options.ballIsInGoal ?? false;
        if (typeof ballIsInGoal !== "boolean") throw new TypeError("ballIsInGoal must be boolean");

        write(positionPtr, position);
        write(momentumPtr, momentum);
        write(rotationPtr, rotation);
        write(orientationPtr, orientation);
        write(physicsPtr, physics);
        const status = run(positionPtr, momentumPtr, rotationPtr, orientationPtr,
          physicsPtr, Number(ballIsInGoal), horizon, positionsPtr, horizon / 10,
          firstMomentumPtr, firstRotationPtr, firstOrientationPtr,
          sampleCountPtr, eventsPtr);
        if (status !== 0) throw new Error("Upstream ball prediction failed: " + status);

        const sampleCount = readUint(sampleCountPtr);
        if (sampleCount !== horizon / 10) throw new Error("Unexpected upstream prediction sample count");
        const positions = readFloats(positionsPtr, sampleCount * 3);
        const events = Array.from(Module.HEAPU32.subarray(eventsPtr >>> 2, (eventsPtr >>> 2) + 2));
        return Object.freeze({
          positions: Object.freeze(Array.from({ length: sampleCount }, (_, index) =>
            Object.freeze(positions.slice(index * 3, index * 3 + 3)))),
          firstSampleMomentum: Object.freeze(readFloats(firstMomentumPtr, 3)),
          firstSampleRotation: Object.freeze(readFloats(firstRotationPtr, 4)),
          firstSampleOrientation: Object.freeze(readFloats(firstOrientationPtr, 4)),
          events: Object.freeze({ woodwork: events[0] === 1, net: events[1] === 1 })
        });
      },
      dispose() {
        if (disposed) return;
        disposed = true;
        for (let index = allocations.length - 1; index >= 0; index--) Module._free(allocations[index]);
      }
    });
  } catch (error) {
    for (let index = allocations.length - 1; index >= 0; index--) Module._free(allocations[index]);
    throw error;
  }
}
