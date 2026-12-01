// Renderer-facing projection of the pinned upstream PlayerController snapshot ABI.
// This is a render DTO only: it does not advance physics, AI, Match::Process, or the match clock.
export const LEAGUE_SOCCER_NATIVE_RENDER_FRAME_SCHEMA_VERSION = 1;
const finite=(value,label)=>{if(typeof value!=="number"||!Number.isFinite(value))throw new TypeError(label+" must be finite");return value;};
const vector=(value,label)=>{if(!Array.isArray(value)||value.length!==3)throw new TypeError(label+" must be a three-component vector");return Object.freeze(value.map((v,i)=>finite(v,label+"["+i+"]")));};

export function createLeagueSoccerNativeRenderFrame(snapshot){
 if(!snapshot||typeof snapshot!=="object")throw new TypeError("a decoded native controller snapshot is required");
 if(!Number.isSafeInteger(snapshot.tick)||snapshot.tick<0)throw new RangeError("snapshot tick is invalid");
 if(!Number.isSafeInteger(snapshot.actualTimeMs)||snapshot.actualTimeMs<0)throw new RangeError("snapshot actualTimeMs is invalid");
 if(!Number.isSafeInteger(snapshot.matchTimeMs)||snapshot.matchTimeMs<0)throw new RangeError("snapshot matchTimeMs is invalid");
 if(snapshot.teamId!==0&&snapshot.teamId!==1)throw new RangeError("selected controller team id is invalid");
 if(!Number.isSafeInteger(snapshot.playerId)||snapshot.playerId<0)throw new RangeError("selected controller player id is invalid");
 if(!Number.isSafeInteger(snapshot.reactionTimeMs)||snapshot.reactionTimeMs<0)throw new RangeError("effective reaction time is invalid");
 if(!Array.isArray(snapshot.players)||snapshot.players.length>22)throw new RangeError("snapshot players must contain at most 22 players");
 if(!Array.isArray(snapshot.ballPredictions)||snapshot.ballPredictions.length<2)throw new RangeError("at least two upstream ball prediction samples are required");
 const seenPlayers=new Set();
 const players=snapshot.players.map((player,index)=>{
  if(!player||typeof player!=="object")throw new TypeError("player image "+index+" is invalid");
  if(player.teamId!==0&&player.teamId!==1)throw new RangeError("player image team id is invalid");
  if(!Number.isSafeInteger(player.playerId)||player.playerId<0)throw new RangeError("player image id is invalid");
  const identity=player.teamId+":"+player.playerId;
  if(seenPlayers.has(identity))throw new RangeError("snapshot contains a duplicate player identity");
  seenPlayers.add(identity);
  return Object.freeze({
   teamId:player.teamId,playerId:player.playerId,
   position:vector(player.position,"player position"),
   facingDirection:vector(player.directionVec,"player direction"),
   bodyDirection:vector(player.bodyDirectionVec,"player body direction"),
   movement:vector(player.movement,"player movement"),
   speed:finite(player.velocity,"player speed"),
   formationRole:player.formationRole,
   dynamicFormationRole:player.dynamicFormationRole
  });
 });
 if(!seenPlayers.has(snapshot.teamId+":"+snapshot.playerId))throw new RangeError("selected controller is absent from the render frame");
 const ballPosition=vector(snapshot.ballPredictions[0],"ball prediction[0]");
 const nextBallPosition=vector(snapshot.ballPredictions[1],"ball prediction[1]");
 // Upstream prediction samples are spaced at 10 ms; this is a predicted velocity,
 // not a separately captured authoritative Ball::GetVelocity() value.
 const ballVelocity=Object.freeze(ballPosition.map((value,index)=>(nextBallPosition[index]-value)/0.01));
 return Object.freeze({
  schemaVersion:LEAGUE_SOCCER_NATIVE_RENDER_FRAME_SCHEMA_VERSION,
  source:"pinned-upstream-player-controller-snapshot",
  tick:snapshot.tick,actualTimeMs:snapshot.actualTimeMs,matchTimeMs:snapshot.matchTimeMs,
  selectedController:Object.freeze({teamId:snapshot.teamId,playerId:snapshot.playerId}),
  effectiveReactionTimeMs:snapshot.reactionTimeMs,
  reactionAdjusted:true,
  players:Object.freeze(players),
  ball:Object.freeze({position:ballPosition,predictedVelocity:ballVelocity,velocitySource:"10ms-ball-prediction-delta"})
 });
}
