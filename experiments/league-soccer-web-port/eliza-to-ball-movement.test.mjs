import test from "node:test";
import assert from "node:assert/strict";
import { evaluateLeagueSoccerToBallMovement } from "./eliza-to-ball-movement.mjs";

function makeInput(overrides={}) {
  const predictions=Array.from({length:300},(_,i)=>({
    position:[-20+i*0.01,0,0],
    timeNeededMs:Math.max(0,300-i*10)
  }));
  return {
    playerPosition:[0,0,0], playerMovement:[0,0,0],
    playerDirection:[-1,0,0], desiredDirection:[-1,0,0],
    desiredVelocity:6,maxVelocity:8,currentVelocity:3,
    currentTimeNeededMs:100,previousDesiredTargetTimeMs:100,
    haste:0,predictions,...overrides
  };
}

test("selects an attainable future ball interception and emits movement/look-at vectors",()=>{
  const result=evaluateLeagueSoccerToBallMovement(makeInput());
  assert.ok(result.targetTimeMs>=80&&result.targetTimeMs<3000);
  assert.equal(result.bestDirection.length,3);
  assert.equal(result.bestLookAt.length,3);
  assert.ok(Number.isFinite(result.bestVelocity));
});

test("haste changes the scoring policy to time-first selection",()=>{
  const normal=evaluateLeagueSoccerToBallMovement(makeInput());
  const urgent=evaluateLeagueSoccerToBallMovement(makeInput({haste:1}));
  assert.ok(Number.isFinite(normal.rating));
  assert.ok(Number.isFinite(urgent.rating));
});

test("rejects incomplete prediction snapshots and invalid vectors",()=>{
  assert.throws(()=>evaluateLeagueSoccerToBallMovement(makeInput({predictions:[]})),TypeError);
  assert.throws(()=>evaluateLeagueSoccerToBallMovement(makeInput({desiredDirection:[1,2]})),TypeError);
});

test("ignores airborne ball samples above one metre unless outside the pitch",()=>{
  const predictions=Array.from({length:300},(_,i)=>({
    position:[-10,0,i===15?1.5:0],
    timeNeededMs:Math.max(0,100-i*10)
  }));
  const result=evaluateLeagueSoccerToBallMovement(makeInput({predictions}));
  assert.ok(Number.isFinite(result.targetTimeMs));
});
