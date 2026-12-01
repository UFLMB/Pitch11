import test from "node:test";
import assert from "node:assert/strict";
import {createLeagueSoccerThreeSceneBinding} from "./league-soccer-native-three-scene-binding.mjs";

function object(){
 const position={x:0,y:0,z:0,set(x,y,z){this.x=x;this.y=y;this.z=z;}};
 return {position};
}
function frame(overrides={}){
 return {
  schemaVersion:1,source:"pinned-upstream-player-controller-snapshot",tick:12,
  selectedController:{teamId:0,playerId:4},
  players:[
   {teamId:0,playerId:4,position:[1,2,3]},
   {teamId:1,playerId:8,position:[-4,5,6]}
  ],
  ball:{position:[7,8,0.11]},
  ...overrides
 };
}
test("maps upstream Z-up positions into Three.js Y-up player and ball objects",()=>{
 const home=object(),away=object(),ball=object();
 const binding=createLeagueSoccerThreeSceneBinding({playerObjects:new Map([["0:4",home],["1:8",away]]),ballObject:ball});
 const result=binding.apply(frame());
 assert.deepEqual([home.position.x,home.position.y,home.position.z],[1,3,-2]);
 assert.deepEqual([away.position.x,away.position.y,away.position.z],[-4,6,-5]);
 assert.deepEqual([ball.position.x,ball.position.y,ball.position.z],[7,0.11,-8]);
 assert.equal(result.updatedPlayers,2);
 assert.equal(result.unboundPlayers,0);
 assert.equal(result.tick,12);
 assert.equal(binding.getLastAppliedTick(),12);
});
test("keeps the selected controller view explicit and reports unbound scene objects",()=>{
 const home=object(),ball=object();
 const binding=createLeagueSoccerThreeSceneBinding({playerObjects:new Map([["0:4",home]]),ballObject:ball});
 const result=binding.apply(frame());
 assert.equal(result.selectedController,"0:4");
 assert.equal(result.updatedPlayers,1);
 assert.equal(result.unboundPlayers,1);
 assert.equal(result.coordinateTransform,"league-z-up-to-three-y-up");
});
test("rejects stale frames and invalid snapshots without partially changing the scene",()=>{
 const home=object(),ball=object();
 const binding=createLeagueSoccerThreeSceneBinding({playerObjects:new Map([["0:4",home]]),ballObject:ball});
 binding.apply(frame());
 const previous=[home.position.x,home.position.y,home.position.z,ball.position.x,ball.position.y,ball.position.z];
 assert.throws(()=>binding.apply(frame({tick:11})),/stale/);
 const malformed=frame({tick:13,players:[
  {teamId:0,playerId:4,position:[99,99,99]},
  {teamId:1,playerId:8,position:[0,NaN,0]}
 ]});
 assert.throws(()=>binding.apply(malformed),/finite/);
 assert.deepEqual([home.position.x,home.position.y,home.position.z,ball.position.x,ball.position.y,ball.position.z],previous);
});
test("rejects duplicate identities and invalid Three.js bindings",()=>{
 assert.throws(()=>createLeagueSoccerThreeSceneBinding({playerObjects:[],ballObject:object()}),/Map/);
 assert.throws(()=>createLeagueSoccerThreeSceneBinding({playerObjects:new Map(),ballObject:{position:{}}}),/position.set/);
 const binding=createLeagueSoccerThreeSceneBinding({playerObjects:new Map(),ballObject:object()});
 assert.throws(()=>binding.apply(frame({players:[
  {teamId:0,playerId:4,position:[0,0,0]},
  {teamId:0,playerId:4,position:[1,0,0]}
 ]})),/duplicate/);
});
