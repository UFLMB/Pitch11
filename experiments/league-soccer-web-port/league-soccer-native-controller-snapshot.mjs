// Decoder for the packed C ABI emitted by the pinned upstream PlayerController hook.
// The native MentalImage has already applied reaction-time extrapolation and clamps.
export const LEAGUE_SOCCER_NATIVE_SNAPSHOT_SCHEMA_VERSION = 1;
export const LEAGUE_SOCCER_NATIVE_SNAPSHOT_PLAYER_LIMIT = 22;
export const LEAGUE_SOCCER_NATIVE_SNAPSHOT_BALL_SAMPLES = 300;
export const LEAGUE_SOCCER_NATIVE_SNAPSHOT_PLAYER_BYTES = 120;
export const LEAGUE_SOCCER_NATIVE_SNAPSHOT_HEADER_BYTES = 112;
export const LEAGUE_SOCCER_NATIVE_SNAPSHOT_BYTES =
  LEAGUE_SOCCER_NATIVE_SNAPSHOT_HEADER_BYTES +
  LEAGUE_SOCCER_NATIVE_SNAPSHOT_PLAYER_LIMIT * LEAGUE_SOCCER_NATIVE_SNAPSHOT_PLAYER_BYTES +
  LEAGUE_SOCCER_NATIVE_SNAPSHOT_BALL_SAMPLES * 12 + 4 * 4 + 136;

const integer=(v,n,min=0)=>{if(!Number.isSafeInteger(v)||v<min)throw new RangeError(n+" must be an integer >= "+min);return v;};
const vec=(view,offset)=>{
  const values=[view.getFloat32(offset,true),view.getFloat32(offset+4,true),view.getFloat32(offset+8,true)];
  if(!values.every(Number.isFinite))throw new RangeError("native vector contains a non-finite component");
  return Object.freeze(values);
};

function readPlayer(view,offset) {
  return Object.freeze({
    teamId:view.getInt32(offset,true),
    playerId:view.getInt32(offset+4,true),
    side:view.getInt32(offset+8,true),
    formationRole:view.getInt32(offset+12,true),
    dynamicFormationRole:view.getInt32(offset+16,true),
    velocity:view.getFloat32(offset+20,true),
    position:vec(view,offset+24),
    directionVec:vec(view,offset+36),
    bodyDirectionVec:vec(view,offset+48),
    movement:vec(view,offset+60),
    formationDatabasePosition:vec(view,offset+72),
    formationPosition:vec(view,offset+84),
    dynamicFormationDatabasePosition:vec(view,offset+96),
    dynamicFormationPosition:vec(view,offset+108)
  });
}

/**
 * Decodes one or more packed LSControllerSnapshot records from Emscripten HEAPU8.
 * Pass the byte view beginning at league_soccer_get_controller_snapshots() and
 * the count returned by league_soccer_get_controller_snapshot_count().
 */
export function decodeLeagueSoccerNativeControllerSnapshots(input) {
  if(!input||typeof input!=="object")throw new TypeError("snapshot decoder input is required");
  const {bytes,count,byteOffset=0}=input;
  if(!(bytes instanceof Uint8Array))throw new TypeError("bytes must be a Uint8Array (for example Module.HEAPU8)");
  integer(count,"count",1);
  integer(byteOffset,"byteOffset");
  if(count>LEAGUE_SOCCER_NATIVE_SNAPSHOT_PLAYER_LIMIT)throw new RangeError("snapshot count exceeds 22 controllers");
  const required=count*LEAGUE_SOCCER_NATIVE_SNAPSHOT_BYTES;
  if(byteOffset+required>bytes.byteLength)throw new RangeError("native snapshot memory range is truncated");
  const view=new DataView(bytes.buffer,bytes.byteOffset+byteOffset,required);
  const frames=[];
  const seenControllers=new Set();
  let batchTick=null;
  for(let index=0;index<count;index++){
    const base=index*LEAGUE_SOCCER_NATIVE_SNAPSHOT_BYTES;
    const u32=(offset)=>view.getUint32(base+offset,true);
    const i32=(offset)=>view.getInt32(base+offset,true);
    const f32=(offset)=>view.getFloat32(base+offset,true);
    const schemaVersion=u32(0),valid=u32(4);
    if(schemaVersion!==LEAGUE_SOCCER_NATIVE_SNAPSHOT_SCHEMA_VERSION||valid!==1)throw new RangeError("native snapshot header is invalid");
    const tick=u32(12),actualTimeMs=u32(16),matchTimeMs=u32(20);
    if(u32(8)!==tick)throw new RangeError("native snapshot generation and tick differ");
    if(batchTick===null)batchTick=tick;
    else if(tick!==batchTick)throw new RangeError("native snapshot batch mixes simulation ticks");
    const teamId=i32(24),playerId=i32(28);
    if(teamId!==0&&teamId!==1)throw new RangeError("native snapshot team id must be 0 or 1");
    integer(playerId,"playerId");
    const controllerKey=teamId+":"+playerId;
    if(seenControllers.has(controllerKey))throw new RangeError("native snapshot batch contains a duplicate controller");
    seenControllers.add(controllerKey);
    const requestedReactionTimeMs=i32(32),reactionTimeMs=i32(36),historyIndex=i32(40);
    if(requestedReactionTimeMs<0)throw new RangeError("native requested reaction time is invalid");
    const playerCount=i32(44);
    if(playerCount<0||playerCount>LEAGUE_SOCCER_NATIVE_SNAPSHOT_PLAYER_LIMIT)throw new RangeError("native player count is invalid");
    if(reactionTimeMs<0||reactionTimeMs%10!==0||historyIndex!==reactionTimeMs/10)throw new RangeError("native reaction history metadata is inconsistent");
    const players=[];
    for(let p=0;p<playerCount;p++){
      const player=readPlayer(view,base+LEAGUE_SOCCER_NATIVE_SNAPSHOT_HEADER_BYTES+p*LEAGUE_SOCCER_NATIVE_SNAPSHOT_PLAYER_BYTES);
      if((player.teamId!==0&&player.teamId!==1)||player.playerId<0||(player.side!==-1&&player.side!==1))throw new RangeError("native player image identity is invalid");
      players.push(player);
    }
    const ballOffset=base+LEAGUE_SOCCER_NATIVE_SNAPSHOT_HEADER_BYTES+
      LEAGUE_SOCCER_NATIVE_SNAPSHOT_PLAYER_LIMIT*LEAGUE_SOCCER_NATIVE_SNAPSHOT_PLAYER_BYTES;
    const ballPredictions=[];
    for(let p=0;p<LEAGUE_SOCCER_NATIVE_SNAPSHOT_BALL_SAMPLES;p++)ballPredictions.push(vec(view,ballOffset+p*12));
    const difficulty=f32(108);
    if(!Number.isFinite(difficulty)||difficulty<0||difficulty>1)throw new RangeError("native match difficulty is invalid");
    const teamSides=[i32(100),i32(104)];
    if(!teamSides.every(side=>side===-1||side===1))throw new RangeError("native team side metadata is invalid");
    const retainerTeam=i32(64),retainerPlayer=i32(68);
    const designatedTeam=i32(72),designatedPlayer=i32(76);
    const lastTouchTeam=i32(80),lastTouchPlayer=i32(84);
    const possessionOffset=base+LEAGUE_SOCCER_NATIVE_SNAPSHOT_HEADER_BYTES+
      LEAGUE_SOCCER_NATIVE_SNAPSHOT_PLAYER_LIMIT*LEAGUE_SOCCER_NATIVE_SNAPSHOT_PLAYER_BYTES+
      LEAGUE_SOCCER_NATIVE_SNAPSHOT_BALL_SAMPLES*12;
    const teamPossessionAmount=[view.getFloat32(possessionOffset,true),view.getFloat32(possessionOffset+4,true)];
    const teamFadingPossessionAmount=[view.getFloat32(possessionOffset+8,true),view.getFloat32(possessionOffset+12,true)];
    if(!teamPossessionAmount.concat(teamFadingPossessionAmount).every(Number.isFinite))throw new RangeError("native team possession values are non-finite");
    const movementOffset=possessionOffset+16;
    const movementValid=view.getInt32(movementOffset,true);
    const movementFlags=view.getUint32(movementOffset+16,true);
    const movementCommand=movementValid===1?Object.freeze({
      valid:true,
      desiredFunctionType:view.getInt32(movementOffset+4,true),
      strictMovement:view.getInt32(movementOffset+8,true),
      modifier:view.getInt32(movementOffset+12,true),
      flags:movementFlags,
      rawInputDirection:vec(view,movementOffset+20),
      quantizedInputDirection:vec(view,movementOffset+32),
      autoDirection:vec(view,movementOffset+44),
      autoLookDirection:vec(view,movementOffset+56),
      commandDirection:vec(view,movementOffset+68),
      commandLookAt:vec(view,movementOffset+80),
      rawInputVelocity:view.getFloat32(movementOffset+92,true),
      manualVelocity:view.getFloat32(movementOffset+96,true),
      autoVelocity:view.getFloat32(movementOffset+100,true),
      autoBias:view.getFloat32(movementOffset+104,true),
      lastSwitchBias:view.getFloat32(movementOffset+108,true),
      maximumInputVelocity:view.getFloat32(movementOffset+112,true),
      effectivePlayerMaxVelocity:view.getFloat32(movementOffset+116,true),
      playerCurrentVelocity:view.getFloat32(movementOffset+120,true),
      possessionAmount:view.getFloat32(movementOffset+124,true),
      playerTimeNeededMs:view.getInt32(movementOffset+128,true),
      opponentTimeNeededMs:view.getInt32(movementOffset+132,true)
    }):null;
    if(movementCommand){
      const scalars=[movementCommand.rawInputVelocity,movementCommand.manualVelocity,movementCommand.autoVelocity,
        movementCommand.autoBias,movementCommand.lastSwitchBias,movementCommand.maximumInputVelocity,
        movementCommand.effectivePlayerMaxVelocity,movementCommand.playerCurrentVelocity,movementCommand.possessionAmount];
      if(!scalars.every(Number.isFinite)||movementCommand.autoBias<0||movementCommand.autoBias>1||
         movementCommand.lastSwitchBias<0||movementCommand.lastSwitchBias>1)
        throw new RangeError("native movement command scalars are invalid");
    }
    const frame=Object.freeze({
      schemaVersion,generation:u32(8),tick,actualTimeMs,matchTimeMs,
      teamId,playerId,requestedReactionTimeMs,reactionTimeMs,
      mentalImageHistoryIndex:historyIndex,
      mentalImageSnapshotTick:tick-historyIndex,
      inPlay:i32(48)===1,inSetPiece:i32(52)===1,paused:i32(56)===1,
      bestPossessionTeamId:i32(60),
      ballRetainer:retainerPlayer<0?null:Object.freeze({teamId:retainerTeam,playerId:retainerPlayer}),
      designatedPossessionPlayer:designatedPlayer<0?null:Object.freeze({teamId:designatedTeam,playerId:designatedPlayer}),
      lastTouch:lastTouchPlayer<0?null:Object.freeze({teamId:lastTouchTeam,playerId:lastTouchPlayer,wasAccidental:i32(88)===1}),
      teamHumanGamerCount:Object.freeze([i32(92),i32(96)]),
      teamSide:Object.freeze(teamSides),
      teamPossessionAmount:Object.freeze(teamPossessionAmount),
      teamFadingPossessionAmount:Object.freeze(teamFadingPossessionAmount),
      movementCommand,
      matchDifficulty:difficulty,
      players:Object.freeze(players),
      ballPredictions:Object.freeze(ballPredictions),
      positionsAlreadyReactionAdjusted:true,
      ballPredictionsAlreadyReactionAdjusted:true
    });
    if(!players.some(p=>p.teamId===teamId&&p.playerId===playerId))throw new RangeError("selected controller player is absent from its MentalImage");
    frames.push(frame);
  }
  return Object.freeze(frames);
}
