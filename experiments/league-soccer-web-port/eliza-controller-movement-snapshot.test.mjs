import test from "node:test";
import assert from "node:assert/strict";
import { evaluateElizaToBallDecisionSnapshot } from "./eliza-controller-movement-snapshot.mjs";

const base={
 inputDirection:[1,0,0],autoDirection:[1,0,0],teamSide:1,
 designatedPossessionPlayerIsSelf:true,designatedTeamPossessionPlayerIsSelf:true,
 possessionAmount:0.8,lastTouchBias:0,lastSwitchBias:0,
 timeNeededToGetToBallMs:900,oppTeamHasPossession:false,humanControlled:false
};

test("designated possession player receives full to-ball magnet and upstream haste",()=>{
 const r=evaluateElizaToBallDecisionSnapshot(base);
 assert.equal(r.eligible,true);assert.equal(r.autoBias,1);assert.equal(r.haste,1);
});
test("non-designated human player uses upstream touch and switch/possession bias",()=>{
 const r=evaluateElizaToBallDecisionSnapshot({
  ...base,designatedPossessionPlayerIsSelf:false,designatedTeamPossessionPlayerIsSelf:true,
  lastTouchBias:0.5,timeNeededToGetToBallMs:800,humanControlled:true,
  possessionAmount:0.75,lastSwitchBias:0.36,inputDirection:[1,0,0],autoDirection:[0.8,0.6,0]
 });
 assert.equal(r.eligible,true);assert.ok(r.autoBias>0&&r.autoBias<=1);
});
test("force magnet overrides the partial auto bias and enables haste",()=>{
 const r=evaluateElizaToBallDecisionSnapshot({
  ...base,designatedPossessionPlayerIsSelf:false,forceMagnet:true,
  designatedTeamPossessionPlayerIsSelf:false,possessionAmount:1.2
 });
 assert.equal(r.eligible,true);assert.equal(r.autoBias,1);assert.equal(r.haste,1);
});
test("ball retainer, ball-control and non-magnet branches do not run to-ball AI",()=>{
 assert.equal(evaluateElizaToBallDecisionSnapshot({...base,ballRetainerIsSelf:true}).reason,"ball-retainer");
 assert.equal(evaluateElizaToBallDecisionSnapshot({...base,hasBestPossession:true}).reason,"ball-control-branch");
 assert.equal(evaluateElizaToBallDecisionSnapshot({
  ...base,designatedPossessionPlayerIsSelf:false,designatedTeamPossessionPlayerIsSelf:false
 }).reason,"non-magnet-controller-branch");
});
test("AI haste is disabled above upstream possession threshold unless forced",()=>{
 const r=evaluateElizaToBallDecisionSnapshot({...base,possessionAmount:1.2});
 assert.equal(r.haste,0);
});
test("rejects malformed or out-of-range controller snapshots",()=>{
 assert.throws(()=>evaluateElizaToBallDecisionSnapshot({...base,teamSide:0}),/teamSide/);
 assert.throws(()=>evaluateElizaToBallDecisionSnapshot({...base,lastTouchBias:1.1}),/invalid possession/);
 assert.throws(()=>evaluateElizaToBallDecisionSnapshot({...base,inputDirection:[1,0]}),/inputDirection/);
});


test("same-direction bias uses the shortest wrapped angle across the ±pi boundary",()=>{
 const r=evaluateElizaToBallDecisionSnapshot({
  ...base,designatedPossessionPlayerIsSelf:false,designatedTeamPossessionPlayerIsSelf:true,
  lastTouchBias:0.5,timeNeededToGetToBallMs:1000,oppTeamHasPossession:true,
  inputDirection:[-1,-0.001,0],autoDirection:[-1,0.001,0]
 });
 assert.ok(r.autoBias>0.6);
});


test("same-direction comparison uses quantized manual direction while own-half bias uses raw input",()=>{
 const r=evaluateElizaToBallDecisionSnapshot({
  ...base,designatedPossessionPlayerIsSelf:false,designatedTeamPossessionPlayerIsSelf:true,
  lastTouchBias:0.5,timeNeededToGetToBallMs:1000,oppTeamHasPossession:true,
  inputDirection:[0.1,0.995,0],quantizedInputDirection:[1,0,0],
  autoDirection:[1,0,0]
 });
 assert.ok(r.autoBias>0.7);
});
