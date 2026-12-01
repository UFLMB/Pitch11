import test from "node:test";
import assert from "node:assert/strict";
import {createLeagueSoccerNativeRenderFrame} from "./league-soccer-native-render-frame.mjs";

function snapshot(){
 return {
  tick:9,actualTimeMs:90,matchTimeMs:80,teamId:0,playerId:3,reactionTimeMs:40,
  players:[{teamId:0,playerId:3,position:[1,2,0],directionVec:[1,0,0],bodyDirectionVec:[0,1,0],movement:[0.5,0,0],velocity:4,formationRole:2,dynamicFormationRole:3}],
  ballPredictions:[[0,0,0.11],[0.1,0,0.11]]
 };
}
test("projects native player and ball prediction state without inventing match data",()=>{
 const frame=createLeagueSoccerNativeRenderFrame(snapshot());
 assert.equal(frame.tick,9);
 assert.equal(frame.reactionAdjusted,true);
 assert.deepEqual(frame.players[0].position,[1,2,0]);
 assert.deepEqual(frame.players[0].facingDirection,[1,0,0]);
 assert.deepEqual(frame.players[0].movement,[0.5,0,0]);
 assert.equal(frame.players[0].speed,4);
 assert.deepEqual(frame.ball.position,[0,0,0.11]);
 assert.ok(Math.abs(frame.ball.predictedVelocity[0]-10)<1e-9);
 assert.equal(frame.ball.velocitySource,"10ms-ball-prediction-delta");
 assert.equal("score" in frame,false);
 assert.equal("phase" in frame,false);
});
test("rejects incomplete or malformed upstream render snapshots",()=>{
 assert.throws(()=>createLeagueSoccerNativeRenderFrame(null),/snapshot/);
 assert.throws(()=>createLeagueSoccerNativeRenderFrame({...snapshot(),ballPredictions:[[0,0,0]]}),/two upstream/);
 assert.throws(()=>createLeagueSoccerNativeRenderFrame({...snapshot(),players:[{...snapshot().players[0],position:[0,NaN,0]}]}),/finite/);
});

test("preserves selected-controller identity and effective reaction timing",()=>{
 const frame=createLeagueSoccerNativeRenderFrame(snapshot());
 assert.deepEqual(frame.selectedController,{teamId:0,playerId:3});
 assert.equal(frame.effectiveReactionTimeMs,40);
 assert.equal(frame.matchTimeMs,80);
});
test("rejects duplicate players, missing selected controller, and invalid match time",()=>{
 const base=snapshot();
 assert.throws(()=>createLeagueSoccerNativeRenderFrame({...base,players:[...base.players,{...base.players[0]}]}),/duplicate player/);
 assert.throws(()=>createLeagueSoccerNativeRenderFrame({...base,players:[]}),/selected controller is absent/);
 assert.throws(()=>createLeagueSoccerNativeRenderFrame({...base,matchTimeMs:-1}),/matchTimeMs/);
});
