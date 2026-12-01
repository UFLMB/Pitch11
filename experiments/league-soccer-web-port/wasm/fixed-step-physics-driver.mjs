import { stepMatchFrameBall } from "./league-soccer-wasm-frame-step.mjs";

const DEFAULT_STEP_MS = 10;
const DEFAULT_MAX_FRAME_DELTA_MS = 250;
const DEFAULT_MAX_SUBSTEPS = 25;

function finitePositive(value, label) {
  if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) {
    throw new RangeError(`${label} must be a finite positive number`);
  }
  return value;
}

/**
 * Deterministic fixed-step driver for the upstream WASM ball-physics substep.
 * It intentionally does not advance Match::Process, player AI, score, or clock.
 * Use a separate authoritative upstream match tick/frame producer for those.
 */
export class FixedStepPhysicsDriver {
  constructor(options = {}) {
    this.stepMs = finitePositive(options.stepMs ?? DEFAULT_STEP_MS, "stepMs");
    this.maxFrameDeltaMs = finitePositive(options.maxFrameDeltaMs ?? DEFAULT_MAX_FRAME_DELTA_MS, "maxFrameDeltaMs");
    this.maxSubsteps = options.maxSubsteps ?? DEFAULT_MAX_SUBSTEPS;
    if (!Number.isInteger(this.maxSubsteps) || this.maxSubsteps < 1) {
      throw new RangeError("maxSubsteps must be a positive integer");
    }
    if (this.maxSubsteps * this.stepMs < this.maxFrameDeltaMs) {
      throw new RangeError("maxSubsteps * stepMs must cover maxFrameDeltaMs");
    }
    this.accumulatorMs = 0;
  }

  reset() { this.accumulatorMs = 0; }

  advance(frame, bridge, renderDeltaMs, options = {}) {
    if (typeof renderDeltaMs !== "number" || !Number.isFinite(renderDeltaMs) || renderDeltaMs < 0) {
      throw new RangeError("renderDeltaMs must be finite and non-negative");
    }
    if (options.paused === true) {
      return Object.freeze({ frame, steps: 0, alpha: this.accumulatorMs / this.stepMs, droppedTimeMs: 0 });
    }

    const acceptedDeltaMs = Math.min(renderDeltaMs, this.maxFrameDeltaMs);
    const droppedTimeMs = renderDeltaMs - acceptedDeltaMs;
    this.accumulatorMs += acceptedDeltaMs;
    let nextFrame = frame;
    let steps = 0;
    while (this.accumulatorMs + 1e-9 >= this.stepMs && steps < this.maxSubsteps) {
      const result = stepMatchFrameBall(nextFrame, bridge, this.stepMs / 1000);
      nextFrame = result.frame;
      this.accumulatorMs -= this.stepMs;
      if (this.accumulatorMs < 0 && this.accumulatorMs > -1e-9) this.accumulatorMs = 0;
      steps++;
    }
    return Object.freeze({
      frame: nextFrame,
      steps,
      alpha: Math.min(1, this.accumulatorMs / this.stepMs),
      droppedTimeMs
    });
  }
}
