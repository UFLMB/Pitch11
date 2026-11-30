// Copyright 2019 Google LLC & Bastiaan Konings
// Licensed under the Apache License, Version 2.0.
// Match::Process / PlayerController::Process capture contract for upstream
// SHA 087414cde936c3e26ed0b8c244d9d85425ec5657.
import { createLeagueSoccerMentalImageSnapshot } from "./league-soccer-mental-image-snapshot.mjs";

const integer=(v,n,min=0)=>{if(!Number.isSafeInteger(v)||v<min)throw new RangeError(n+" must be an integer >= "+min);return v;};
const finite=(v,n)=>{if(typeof v!=="number"||!Number.isFinite(v))throw new TypeError(n+" must be finite");return v;};
const bool=(v,n)=>{if(typeof v!=="boolean")throw new TypeError(n+" must be boolean");return v;};

/**
 * Mirrors IController::GetReactionTime_ms and PlayerController overrides.
 * The returned effective delay is clamped by Match::GetMentalImage() to the
 * number of retained 10 ms images (maximum 29 * 10 ms).
 */
export function resolveLeagueSoccerControllerReactionTime(input) {
  if(!input||typeof input!=="object")throw new TypeError("reaction input is required");
  const physicalReaction=finite(input.physicalReaction,"physicalReaction");
  const difficulty=finite(input.matchDifficulty,"matchDifficulty");
  if(physicalReaction<0||physicalReaction>1)throw new RangeError("physicalReaction must be in [0,1]");
  if(difficulty<0||difficulty>1)throw new RangeError("matchDifficulty must be in [0,1]");
  const baseReactionMs=Math.floor((80-physicalReaction*40)+0.5);
  const isLastToucher=input.lastTouchIsSelf===true&&input.lastTouchWasAccidental===false;
  const difficultyAdjustmentMs=input.humanGamerCount===0?Math.trunc((1-difficulty)*100):0;
  const requestedReactionMs=isLastToucher?0:baseReactionMs+difficultyAdjustmentMs;
  const historyCount=integer(input.mentalImageHistoryCount,"mentalImageHistoryCount",1);
  if(historyCount>30)throw new RangeError("mentalImageHistoryCount cannot exceed Match::Process 30-image history");
  const historyIndex=Math.min(Math.floor(requestedReactionMs/10+0.5),historyCount-1);
  return Object.freeze({
    baseReactionMs,
    difficultyAdjustmentMs,
    requestedReactionMs,
    effectiveHistoryIndex:historyIndex,
    effectiveReactionMs:historyIndex*10
  });
}

/**
 * Captures a headless match-core frame at the exact upstream lifecycle seam:
 * Ball::Process() has completed, MentalImage::TakeSnapshot() has run, and
 * Team::Process() has not started yet. This is a DTO adapter, not a native
 * Match binding; caller must source every field from the same C++ tick.
 */
export function createLeagueSoccerHeadlessMatchFrame(input) {
  if(!input||typeof input!=="object")throw new TypeError("match frame input is required");
  if(input.captureStage!=="after-ball-before-teams") {
    throw new RangeError("captureStage must be after-ball-before-teams");
  }
  const tick=integer(input.tick,"tick");
  const actualTimeMs=integer(input.actualTimeMs,"actualTimeMs");
  const paused=bool(input.paused,"paused");
  if(paused)throw new RangeError("paused Match::Process does not produce a new MentalImage");
  const inPlay=bool(input.inPlay,"inPlay");
  const inSetPiece=bool(input.inSetPiece,"inSetPiece");
  if(!Array.isArray(input.teams)||input.teams.length!==2)throw new RangeError("exactly two teams are required");
  const teams=input.teams.map((team,index)=>{
    if(!team||typeof team!=="object")throw new TypeError("teams["+index+"] is required");
    const id=integer(team.teamId,"team.teamId");
    if(id!==index)throw new RangeError("teams must be ordered by teamId 0,1");
    return Object.freeze({
      teamId:id,
      side:team.side===-1?-1:team.side===1?1:(()=>{throw new RangeError("team.side must be -1 or 1");})(),
      humanGamerCount:integer(team.humanGamerCount,"team.humanGamerCount"),
      designatedTeamPossessionPlayerId:team.designatedTeamPossessionPlayerId===null?null:integer(team.designatedTeamPossessionPlayerId,"designatedTeamPossessionPlayerId")
    });
  });
  const bestPossessionTeamId=input.bestPossessionTeamId;
  if(bestPossessionTeamId!==-1&&bestPossessionTeamId!==0&&bestPossessionTeamId!==1)throw new RangeError("bestPossessionTeamId must be -1, 0, or 1");
  const frame=Object.freeze({
    schemaVersion:1,tick,actualTimeMs,captureStage:input.captureStage,
    paused,inPlay,inSetPiece,
    matchDifficulty:finite(input.matchDifficulty,"matchDifficulty"),
    teams:Object.freeze(teams),
    ballRetainerPlayerId:input.ballRetainerPlayerId===null?null:integer(input.ballRetainerPlayerId,"ballRetainerPlayerId"),
    designatedPossessionPlayerId:input.designatedPossessionPlayerId===null?null:integer(input.designatedPossessionPlayerId,"designatedPossessionPlayerId"),
    bestPossessionTeamId,
    lastTouchPlayerId:input.lastTouchPlayerId===null?null:integer(input.lastTouchPlayerId,"lastTouchPlayerId"),
    lastTouchTeamId:input.lastTouchTeamId===null?null:integer(input.lastTouchTeamId,"lastTouchTeamId"),
    lastTouchWasAccidental:bool(input.lastTouchWasAccidental,"lastTouchWasAccidental"),
    mentalImage:input.mentalImage,
    livePlayers:input.livePlayers,
    liveBallPredictions:input.liveBallPredictions
  });
  return frame;
}

/** Resolve one controller's effective mental image from a captured frame. */
export function createLeagueSoccerControllerFrame(input) {
  if(!input||typeof input!=="object")throw new TypeError("controller frame input is required");
  const frame=input.matchFrame;
  if(!frame||frame.schemaVersion!==1||frame.captureStage!=="after-ball-before-teams") {
    throw new TypeError("a valid captured match frame is required");
  }
  const teamId=integer(input.teamId,"teamId");
  if(teamId>1)throw new RangeError("teamId must be 0 or 1");
  const playerId=integer(input.playerId,"playerId");
  const team=frame.teams[teamId];
  const reaction=resolveLeagueSoccerControllerReactionTime({
    physicalReaction:input.physicalReaction,
    matchDifficulty:frame.matchDifficulty,
    humanGamerCount:team.humanGamerCount,
    lastTouchIsSelf:frame.lastTouchPlayerId===playerId&&frame.lastTouchTeamId===teamId,
    lastTouchWasAccidental:frame.lastTouchWasAccidental,
    mentalImageHistoryCount:integer(input.mentalImageHistoryCount,"mentalImageHistoryCount",1)
  });
  const mentalImage=createLeagueSoccerMentalImageSnapshot({
    tick:frame.tick,
    actualTimeMs:frame.actualTimeMs,
    reactionTimeMs:reaction.effectiveReactionMs,
    mentalImage:{
      ...frame.mentalImage,
      snapshotTick:frame.tick-reaction.effectiveHistoryIndex
    },
    livePlayers:frame.livePlayers,
    liveBallPredictions:frame.liveBallPredictions,
    selectedPlayer:{teamId,playerId}
  });
  return Object.freeze({
    schemaVersion:1,
    tick:frame.tick,
    actualTimeMs:frame.actualTimeMs,
    teamId,playerId,
    inPlay:frame.inPlay,
    inSetPiece:frame.inSetPiece,
    ballRetainerPlayerId:frame.ballRetainerPlayerId,
    designatedPossessionPlayerId:frame.designatedPossessionPlayerId,
    bestPossessionTeamId:frame.bestPossessionTeamId,
    lastTouchTeamId:frame.lastTouchTeamId,
    reaction,
    mentalImage
  });
}
