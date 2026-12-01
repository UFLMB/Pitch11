import {
  createMatchFrameSnapshot,
  MATCH_FRAME_SCHEMA_VERSION
} from "../match-frame-contract.mjs";

function finiteNonNegative(value, label) {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0) {
    throw new RangeError(`${label} must be a finite non-negative number`);
  }
  return value;
}

/**
 * Advances only the upstream WASM ball physics inside a versioned match frame.
 * This is a physics substep, not a complete Match::Process() tick: tick,
 * matchTimeMs, phase, score, and player state are intentionally unchanged.
 * Coordinates are League-Soccer X/Y ground plane and Z vertical, in metres.
 * The input frame is never mutated; the returned frame is validated/frozen.
 */
export function stepMatchFrameBall(frame, bridge, deltaSeconds) {
  finiteNonNegative(deltaSeconds, "deltaSeconds");
  if (!frame || typeof frame !== "object") throw new TypeError("A match frame is required");
  if (frame.schemaVersion !== MATCH_FRAME_SCHEMA_VERSION) {
    throw new RangeError(`Unsupported match frame schema version: ${frame.schemaVersion}`);
  }
  if (!bridge || typeof bridge.step !== "function") {
    throw new TypeError("An initialized League-Soccer physics bridge is required");
  }

  const validated = createMatchFrameSnapshot(frame);
  const ball = {
    x: validated.ball.position[0],
    y: validated.ball.position[1],
    z: validated.ball.position[2],
    vx: validated.ball.velocity[0],
    vy: validated.ball.velocity[1],
    vz: validated.ball.velocity[2]
  };

  // ApplyBallMotionForces updates momentum; Ball::Process integrates position.
  const interaction = bridge.step(ball, deltaSeconds);
  ball.x += ball.vx * deltaSeconds;
  ball.y += ball.vy * deltaSeconds;
  ball.z += ball.vz * deltaSeconds;

  const nextFrame = createMatchFrameSnapshot({
    ...validated,
    ball: {
      position: [ball.x, ball.y, ball.z],
      velocity: [ball.vx, ball.vy, ball.vz]
    }
  });
  return Object.freeze({ frame: nextFrame, interaction });
}
