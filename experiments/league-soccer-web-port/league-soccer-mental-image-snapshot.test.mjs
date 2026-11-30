import test from "node:test";
import assert from "node:assert/strict";
import {
  createLeagueSoccerMentalImageSnapshot,
  LEAGUE_SOCCER_MENTAL_IMAGE_SAMPLE_COUNT,
  LEAGUE_SOCCER_MENTAL_IMAGE_MAX_DEVIATION_M,
  LEAGUE_SOCCER_WALK_VELOCITY
} from "./league-soccer-mental-image-snapshot.mjs";

const formation = (role, position) => ({role,databasePosition:position,position});
const samples = (x) => Array.from({length:LEAGUE_SOCCER_MENTAL_IMAGE_SAMPLE_COUNT},(_,i)=>[x+i*0.01,0,0]);
const base = () => ({
  tick:10, actualTimeMs:100, reactionTimeMs:20,
  mentalImage:{
    snapshotTick:8,
    players:[{
      teamId:0,playerId:3,side:-1,
      position:[0,0,0],directionVec:[1,0,0],bodyDirectionVec:[1,0,0],
      velocity:4,movement:[10,0,0],
      formationEntry:formation(1,[0.2,0.3,0]),dynamicFormationEntry:formation(2,[0.4,0.5,0])
    }],
    ballPredictions:samples(0)
  },
  livePlayers:[{teamId:0,playerId:3,position:[10,0,0],movement:[0,0,0]}],
  liveBallPredictions:samples(10),
  selectedPlayer:{teamId:0,playerId:3}
});

test("reconstructs one same-tick pointer-free mental image with the reaction-time offset",()=>{
  const result=createLeagueSoccerMentalImageSnapshot(base());
  assert.equal(result.schemaVersion,1);
  assert.equal(result.tick,10);
  assert.equal(result.mentalImageSnapshotTick,8);
  assert.equal(result.reactionTimeMs,20);
  assert.equal(result.players.length,1);
  assert.equal(result.ballPredictions.length,300);
  assert.equal(result.selectedPlayer.playerId,3);
  assert.equal(result.selectedPlayer.formationEntry.role,1);
  assert.equal(result.selectedPlayer.dynamicFormationEntry.role,2);
  assert.ok(Math.abs(result.players[0].position[0]-7.5)<1e-4);
  assert.ok(Math.abs(result.players[0].movement[0]-LEAGUE_SOCCER_WALK_VELOCITY)<1e-4);
  assert.ok(Math.abs(result.ballPredictions[0][0]-7.505)<1e-4);
});

test("clamps mental ball predictions to live Ball::Predict values by 2.5 metres",()=>{
  const input=base();
  input.mentalImage.ballPredictions=samples(0);
  input.liveBallPredictions=samples(20);
  const result=createLeagueSoccerMentalImageSnapshot(input);
  assert.ok(Math.abs(result.ballPredictions[0][0]-17.505)<1e-4);
  assert.equal(LEAGUE_SOCCER_MENTAL_IMAGE_MAX_DEVIATION_M,2.5);
});

test("preserves all active players and stable team/player identities",()=>{
  const input=base();
  input.mentalImage.players.push({
    teamId:1,playerId:8,side:1,position:[2,3,0],directionVec:[0,1,0],
    bodyDirectionVec:[0,1,0],velocity:2,movement:[0,2,0],
    formationEntry:formation(4,[0,0.2,0]),dynamicFormationEntry:formation(5,[0,0.3,0])
  });
  input.livePlayers.push({teamId:1,playerId:8,position:[2,3,0],movement:[0,2,0]});
  const result=createLeagueSoccerMentalImageSnapshot(input);
  assert.deepEqual(result.players.map(p=>[p.teamId,p.playerId]),[[0,3],[1,8]]);
});

test("rejects mixed-tick, duplicate, incomplete, or over-age snapshots",()=>{
  assert.throws(()=>createLeagueSoccerMentalImageSnapshot({...base(),mentalImage:{...base().mentalImage,snapshotTick:7}}),/snapshot age/);
  const duplicate=base();duplicate.mentalImage.players.push({...duplicate.mentalImage.players[0]});
  duplicate.livePlayers.push({...duplicate.livePlayers[0]});
  assert.throws(()=>createLeagueSoccerMentalImageSnapshot(duplicate),/duplicate MentalImage player/);
  assert.throws(()=>createLeagueSoccerMentalImageSnapshot({...base(),reactionTimeMs:300}),/history window/);
  assert.throws(()=>createLeagueSoccerMentalImageSnapshot({...base(),reactionTimeMs:25}),/10 ms ticks/);
  assert.throws(()=>createLeagueSoccerMentalImageSnapshot({...base(),liveBallPredictions:[]}),/exactly 300 samples/);
});

test("returns deeply immutable arrays and records",()=>{
  const result=createLeagueSoccerMentalImageSnapshot(base());
  assert.ok(Object.isFrozen(result));
  assert.ok(Object.isFrozen(result.players));
  assert.ok(Object.isFrozen(result.players[0]));
  assert.ok(Object.isFrozen(result.players[0].position));
  assert.ok(Object.isFrozen(result.players[0].movement));
  assert.ok(Object.isFrozen(result.players[0].formationEntry));
  assert.ok(Object.isFrozen(result.players[0].formationEntry.position));
  assert.ok(Object.isFrozen(result.ballPredictions));
  assert.ok(Object.isFrozen(result.ballPredictions[0]));
});
