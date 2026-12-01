import test from "node:test";
import assert from "node:assert/strict";
import { createMatchFrameSnapshot } from "../match-frame-contract.mjs";
import { FixedStepPhysicsDriver } from "./fixed-step-physics-driver.mjs";

const initialFrame = () => createMatchFrameSnapshot({
  tick: 10,
  matchTimeMs: 100,
  phase: "firstHalf",
  score: [0, 0],
  ball: { position: [0, 0, 0.11], velocity: [10, 0, 0] },
  players: []
});

function runAtRenderRate(frameCount, renderDeltaMs) {
  const driver = new FixedStepPhysicsDriver();
  const bridge = {
    step(ball) {
      ball.vx *= 0.99;
      return { vxAfterDrag: ball.vx };
    }
  };
  let frame = initialFrame();
  let totalSteps = 0;
  for (let i = 0; i < frameCount; i++) {
    const result = driver.advance(frame, bridge, renderDeltaMs);
    frame = result.frame;
    totalSteps += result.steps;
  }
  return { frame, totalSteps, alpha: driver.accumulatorMs / driver.stepMs };
}

test("fixed 10ms physics steps are invariant across 30/60/120Hz render cadence", () => {
  const at30 = runAtRenderRate(30, 1000 / 30);
  const at60 = runAtRenderRate(60, 1000 / 60);
  const at120 = runAtRenderRate(120, 1000 / 120);
  assert.equal(at30.totalSteps, 100);
  assert.equal(at60.totalSteps, 100);
  assert.equal(at120.totalSteps, 100);
  for (const result of [at30, at60, at120]) {
    assert.ok(Math.abs(result.frame.ball.position[0] - at60.frame.ball.position[0]) < 1e-8);
    assert.ok(Math.abs(result.frame.ball.velocity[0] - at60.frame.ball.velocity[0]) < 1e-8);
    assert.equal(result.frame.tick, 10, "physics driver does not invent a match tick");
    assert.equal(result.frame.matchTimeMs, 100, "physics driver does not advance match clock");
  }
});

test("pause freezes physics and does not accumulate paused render time", () => {
  const driver = new FixedStepPhysicsDriver();
  const frame = initialFrame();
  const bridge = { step() { throw new Error("must not step while paused"); } };
  const result = driver.advance(frame, bridge, 500, { paused: true });
  assert.equal(result.frame, frame);
  assert.equal(result.steps, 0);
  assert.equal(driver.accumulatorMs, 0);
});

test("large render stalls are clamped and reported rather than causing unbounded catch-up", () => {
  const driver = new FixedStepPhysicsDriver();
  let calls = 0;
  const result = driver.advance(initialFrame(), { step() { calls++; return null; } }, 1000);
  assert.equal(result.steps, 25);
  assert.equal(calls, 25);
  assert.equal(result.droppedTimeMs, 750);
  assert.equal(driver.accumulatorMs, 0);
});

test("rejects invalid deltas and inconsistent driver limits", () => {
  const driver = new FixedStepPhysicsDriver();
  assert.throws(() => driver.advance(initialFrame(), { step() {} }, -1), /finite and non-negative/);
  assert.throws(() => new FixedStepPhysicsDriver({ stepMs: 0 }), /finite positive/);
  assert.throws(() => new FixedStepPhysicsDriver({ maxSubsteps: 2, maxFrameDeltaMs: 250 }), /must cover/);
});
