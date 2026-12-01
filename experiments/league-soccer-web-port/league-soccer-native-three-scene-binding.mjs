// Applies one selected upstream controller MentalImage to existing Three.js objects.
// League-Soccer is Z-up; Three.js scenes are conventionally Y-up. This adapter
// performs the single boundary conversion (x, y, z) -> (x, z, -y).
// It does not create gameplay entities, interpolate frames, or advance simulation.
export const LEAGUE_SOCCER_THREE_SCENE_BINDING_SCHEMA_VERSION = 1;

function requireObject3D(value,label){
 if(!value||typeof value!=="object"||!value.position||typeof value.position.set!=="function"){
  throw new TypeError(label+" must be a Three.js Object3D with position.set()");
 }
 return value;
}
function requireVector(value,label){
 if(!Array.isArray(value)||value.length!==3||!value.every(Number.isFinite)){
  throw new TypeError(label+" must be a finite three-component vector");
 }
 return value;
}
function toThreePosition([x,y,z]){return [x,z,-y];}

export function createLeagueSoccerThreeSceneBinding({playerObjects,ballObject}={}){
 if(!(playerObjects instanceof Map))throw new TypeError("playerObjects must be a Map keyed by teamId:playerId");
 requireObject3D(ballObject,"ballObject");
 for(const [key,object] of playerObjects){
  if(typeof key!=="string"||!/^\\d+:\\d+$/.test(key))throw new TypeError("player object keys must use teamId:playerId");
  requireObject3D(object,"player object "+key);
 }
 let lastTick=-1;
 let lastController=null;
 return Object.freeze({
  apply(frame){
   if(!frame||frame.schemaVersion!==1||frame.source!=="pinned-upstream-player-controller-snapshot"){
    throw new TypeError("a version 1 upstream native render frame is required");
   }
   if(!Number.isSafeInteger(frame.tick)||frame.tick<0)throw new RangeError("render frame tick is invalid");
   if(frame.tick<lastTick)throw new RangeError("stale render frame cannot replace a newer tick");
   if(!frame.selectedController||(frame.selectedController.teamId!==0&&frame.selectedController.teamId!==1)||
      !Number.isSafeInteger(frame.selectedController.playerId)||frame.selectedController.playerId<0){
    throw new TypeError("render frame selected controller identity is invalid");
   }
   if(!Array.isArray(frame.players)||!frame.ball)throw new TypeError("render frame player and ball data are required");
   const seen=new Set();
   const staged=[];
   for(const player of frame.players){
    if(!player||(player.teamId!==0&&player.teamId!==1)||!Number.isSafeInteger(player.playerId)||player.playerId<0){
     throw new TypeError("render frame contains an invalid player identity");
    }
    const key=player.teamId+":"+player.playerId;
    if(seen.has(key))throw new RangeError("render frame contains a duplicate player");
    seen.add(key);
    staged.push({key,position:toThreePosition(requireVector(player.position,"player position"))});
   }
   const ballPosition=toThreePosition(requireVector(frame.ball.position,"ball position"));
   let updatedPlayers=0,unboundPlayers=0;
   for(const item of staged){
    const object=playerObjects.get(item.key);
    if(!object){unboundPlayers++;continue;}
    object.position.set(...item.position);
    updatedPlayers++;
   }
   ballObject.position.set(...ballPosition);
   lastTick=frame.tick;
   lastController=frame.selectedController.teamId+":"+frame.selectedController.playerId;
   return Object.freeze({
    tick:lastTick,selectedController:lastController,
    updatedPlayers,unboundPlayers,ballUpdated:true,
    coordinateTransform:"league-z-up-to-three-y-up"
   });
  },
  getLastAppliedTick(){return lastTick;},
  getLastController(){return lastController;}
 });
}
