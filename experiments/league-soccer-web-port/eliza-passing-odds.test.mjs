import test from "node:test";
import assert from "node:assert/strict";
import {
  calculatePassingOddsToPosition,
  calculatePassingOddsToPlayer
} from "./eliza-passing-odds.mjs";

const base={
  originPosition:[0,0,0],
  originMovement:[0,0,0],
  targetPosition:[20,0,0],
  passType:"shortPass",
  opponentImages:[],
  ballVelocityMultiplier:1
};

test("empty opponent field yields perfect odds for grounded passes",()=>{
  assert.equal(calculatePassingOddsToPosition(base),1);
});

test("high pass applies the upstream 0.4 baseline danger penalty",()=>{
  assert.ok(Math.abs(calculatePassingOddsToPosition({...base,passType:"highPass"})-0.6)<1e-6);
});

test("an opponent on the pass lane lowers the odds",()=>{
  const odds=calculatePassingOddsToPosition({...base,opponentImages:[{position:[10,0,0],movement:[0,0,0]}]});
  assert.ok(odds<1 && odds>=0);
});

test("opponents outside the upstream danger interval do not affect the pass",()=>{
  const odds=calculatePassingOddsToPosition({...base,opponentImages:[{position:[10,30,0],movement:[0,0,0]}]});
  assert.equal(odds,1);
});

test("high-pass lane filtering follows the upstream u windows",()=>{
  const ignored=calculatePassingOddsToPosition({...base,passType:"highPass",opponentImages:[{position:[10,0,0],movement:[0,0,0]}]});
  assert.ok(Math.abs(ignored-0.6)<1e-6);
  const dangerous=calculatePassingOddsToPosition({...base,passType:"highPass",opponentImages:[{position:[17,0,0],movement:[0,0,0]}]});
  assert.ok(dangerous<0.6);
});

test("receiver overload rejects short high passes and predicts braking position",()=>{
  const input={originPosition:[0,0,0],originMovement:[0,0,0],receiverPosition:[8,0,0],receiverMovement:[0,0,0],teamSide:1,passType:"highPass",opponentImages:[]};
  assert.equal(calculatePassingOddsToPlayer(input),0);
  assert.equal(calculatePassingOddsToPlayer({...input,passType:"shortPass"}),1);
});

test("long-pass receiver overload leads target away from the attacking side",()=>{
  const short=calculatePassingOddsToPlayer({originPosition:[0,0,0],originMovement:[0,0,0],receiverPosition:[30,0,0],receiverMovement:[0,0,0],teamSide:1,passType:"shortPass",opponentImages:[{position:[25,8,0],movement:[0,0,0]}]});
  const long=calculatePassingOddsToPlayer({originPosition:[0,0,0],originMovement:[0,0,0],receiverPosition:[30,0,0],receiverMovement:[0,0,0],teamSide:1,passType:"longPass",opponentImages:[{position:[25,8,0],movement:[0,0,0]}]});
  assert.ok(Math.abs(short-0.3)<0.002, `short-pass reference mismatch: ${short}`);\n  assert.ok(Math.abs(long-0.175)<0.002, `long-pass reference mismatch: ${long}`);
});

test("rejects malformed vectors and invalid velocity multipliers",()=>{
  assert.throws(()=>calculatePassingOddsToPosition({...base,originPosition:[0,0]}),/3D vector/);
  assert.throws(()=>calculatePassingOddsToPosition({...base,ballVelocityMultiplier:0}),/greater than zero/);
  assert.throws(()=>calculatePassingOddsToPosition({...base,passType:"invented"}),/function type/);\n  assert.throws(()=>calculatePassingOddsToPosition({...base,originPosition:[3.5e38,0,0]}),/Float32 range/);\n  assert.throws(()=>calculatePassingOddsToPlayer({originPosition:[0,0,0],originMovement:[0,0,0],receiverPosition:[20,0,0],receiverMovement:[0,0,0],teamSide:0,passType:"shortPass",opponentImages:[]}),/teamSide/);
});

test("result is always clamped to the upstream [0,1] interval",()=>{
  const odds=calculatePassingOddsToPosition({...base,passType:"highPass",opponentImages:Array.from({length:20},(_,i)=>({position:[i+1,0,0],movement:[0,0,0]}))});
  assert.ok(odds>=0 && odds<=1);
});
