import test from "node:test";
import assert from "node:assert/strict";
import { createElizaToBallPlayerCommand, evaluateElizaToBallCommand, LEAGUE_SOCCER_IDLE_DRIBBLE_SWITCH } from "./eliza-to-ball-command.mjs";

const base={
  tick:101,teamId:0,playerId:7,
  playerPosition:[2,3,0],
  manualDirection:[0,1,0],manualVelocity:4,
  quantizedInputDirection:[1,0,0],
  autoBias:1,
  toBallMovement:{
    bestDirection:[1,0,0],bestVelocity:7,
    bestLookAt:[12,3,0],targetTimeMs:600,timeNeededMs:500,rating:0.8
  },
  idleVelocity:0,maximumInputVelocity:8
};

test("converts to-ball output into an upstream PlayerCommand movement frame",()=>{
  const frame=createElizaToBallPlayerCommand(base);
  const command=frame.commands[0];
  assert.equal(frame.tick,101);
  assert.equal(frame.teamId,0);
  assert.equal(frame.playerId,7);
  assert.equal(command.desiredFunctionType,"movement");
  assert.equal(command.useDesiredMovement,true);
  assert.equal(command.useDesiredLookAt,true);
  assert.deepEqual(command.desiredDirection,[1,0,0]);
  assert.equal(command.desiredVelocityFloat,7);
  assert.deepEqual(command.desiredLookAt,[12,3,0]);
  assert.equal(command.strictMovement,"dynamic");
});

test("preserves upstream manual/automatic movement blending",()=>{
  const frame=createElizaToBallPlayerCommand({...base,autoBias:0.25});
  const c=frame.commands[0];
  // manual [0,4,0] * .75 + auto [7,0,0] * .25 = [1.75,3,0]
  assert.ok(Math.abs(c.desiredVelocityFloat-Math.hypot(1.75,3))<1e-5);
  assert.ok(Math.abs(c.desiredDirection[0]-(1.75/Math.hypot(1.75,3)))<1e-5);
  assert.ok(Math.abs(c.desiredDirection[1]-(3/Math.hypot(1.75,3)))<1e-5);
});

test("uses upstream auto look direction below idle-dribble switch",()=>{
  const frame=createElizaToBallPlayerCommand({
    ...base,autoBias:0,manualVelocity:1,
    toBallMovement:{...base.toBallMovement,bestLookAt:[2,13,0]}
  });
  const c=frame.commands[0];
  assert.ok(c.desiredVelocityFloat<LEAGUE_SOCCER_IDLE_DRIBBLE_SWITCH);
  assert.deepEqual(c.desiredDirection,[0,1,0]);
  assert.deepEqual(c.desiredLookAt,[2,13,0]);
});

test("clamps the command velocity to the caller's effective input limit",()=>{
  const frame=createElizaToBallPlayerCommand({...base,maximumInputVelocity:5});
  assert.equal(frame.commands[0].desiredVelocityFloat,5);
});

test("rejects invalid auto-bias, missing vectors, and invalid velocity bounds",()=>{
  assert.throws(()=>createElizaToBallPlayerCommand({...base,autoBias:1.1}),/invalid movement blend/);
  assert.throws(()=>createElizaToBallPlayerCommand({...base,playerPosition:[0,1]}),/playerPosition/);
  assert.throws(()=>createElizaToBallPlayerCommand({...base,maximumInputVelocity:-1}),/invalid movement blend/);
});


test("runs prediction snapshot through interception selection into PlayerCommand in one tick",()=>{
  const predictions=Array.from({length:300},(_,i)=>({position:[-20+i*0.01,0,0]}));
  const result=evaluateElizaToBallCommand({
    toBallInput:{
      playerPosition:[0,0,0],playerMovement:[0,0,0],
      playerDirection:[-1,0,0],desiredDirection:[-1,0,0],
      desiredVelocity:6,maxVelocity:8,currentVelocity:3,
      currentTimeNeededMs:100,previousDesiredTargetTimeMs:100,
      haste:0,predictions
    },
    commandContext:{
      tick:102,teamId:1,playerId:18,
      playerPosition:[0,0,0],manualDirection:[-1,0,0],
      manualVelocity:5,quantizedInputDirection:[-1,0,0],
      idleVelocity:0,maximumInputVelocity:8
    },
    controllerSnapshot:{
      inputDirection:[-1,0,0],autoDirection:[-1,0,0],teamSide:1,
      designatedPossessionPlayerIsSelf:true,designatedTeamPossessionPlayerIsSelf:true,
      possessionAmount:0.8,lastTouchBias:0,lastSwitchBias:0,
      timeNeededToGetToBallMs:1000,oppTeamHasPossession:false,humanControlled:false
    }
  });
  assert.equal(result.decision.eligible,true);
  assert.ok(result.toBallMovement.targetTimeMs>=80);
  assert.equal(result.commandFrame.tick,102);
  assert.equal(result.commandFrame.commands.length,1);
  assert.equal(result.commandFrame.commands[0].desiredFunctionType,"movement");
  assert.ok(Number.isFinite(result.commandFrame.commands[0].desiredVelocityFloat));
});


test("skips to-ball AI when upstream controller snapshot selects ball-control branch",()=>{
 const result=evaluateElizaToBallCommand({
  toBallInput:{
   playerPosition:[0,0,0],playerMovement:[0,0,0],
   playerDirection:[-1,0,0],desiredDirection:[-1,0,0],
   desiredVelocity:6,maxVelocity:8,currentVelocity:3,
   currentTimeNeededMs:100,previousDesiredTargetTimeMs:100,
   haste:0,precise:false,predictions:Array.from({length:300},(_,i)=>({position:[-20+i*.01,0,0]}))
  },
  commandContext:{tick:1,teamId:0,playerId:1,playerPosition:[0,0,0],
   manualDirection:[-1,0,0],manualVelocity:5,quantizedInputDirection:[-1,0,0],
   idleVelocity:0,maximumInputVelocity:8},
  controllerSnapshot:{inputDirection:[-1,0,0],autoDirection:[-1,0,0],teamSide:1,
   designatedPossessionPlayerIsSelf:true,designatedTeamPossessionPlayerIsSelf:true,
   hasBestPossession:true,possessionAmount:1,lastTouchBias:0,lastSwitchBias:0,
   timeNeededToGetToBallMs:100,oppTeamHasPossession:false,humanControlled:false}
 });
 assert.equal(result.decision.reason,"ball-control-branch");
 assert.equal(result.toBallMovement,null);
 assert.equal(result.commandFrame,null);
});
