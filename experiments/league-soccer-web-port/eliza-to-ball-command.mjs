// Copyright 2019 Google LLC & Bastiaan Konings
// Licensed under the Apache License, Version 2.0.
// Connects the extracted upstream AI_GetToBallMovement result to the
// pointer-free PlayerCommand DTO, following PlayerController::_MovementCommand
// at pinned upstream SHA 087414cde936c3e26ed0b8c244d9d85425ec5657.
import { createPlayerCommandFrame } from "./player-command-contract.mjs";
import { evaluateLeagueSoccerToBallMovement } from "./eliza-to-ball-movement.mjs";
import { evaluateElizaToBallDecisionSnapshot } from "./eliza-controller-movement-snapshot.mjs";

const f = Math.fround;
const clamp = (v, lo, hi) => f(Math.max(lo, Math.min(hi, v)));
const add = (a,b) => a.map((v,i)=>f(v+b[i]));
const sub = (a,b) => a.map((v,i)=>f(v-b[i]));
const mul = (a,s) => a.map(v=>f(v*s));
const length = v => f(Math.sqrt(Math.max(0, f(f(v[0]*v[0])+f(v[1]*v[1])+f(v[2]*v[2])))));
const normalize = (v,fallback=[0,0,0]) => {
  const magnitude=length(v);
  return magnitude>1e-7 ? mul(v,f(1/magnitude)) : fallback.slice();
};
const vector = (v,name) => {
  if(!Array.isArray(v)||v.length!==3||v.some(x=>!Number.isFinite(x))) {
    throw new TypeError(name+" must be a finite 3D vector");
  }
};

export const LEAGUE_SOCCER_IDLE_DRIBBLE_SWITCH = 1.8;

/**
 * Applies the upstream PlayerController movement blend to an extracted
 * AI_GetToBallMovement result and emits a real PlayerCommand-shaped DTO frame.
 * Caller owns upstream eligibility/haste/autoBias decisions and must not call
 * this for set pieces, dead-ball phases, possession actions, or goalkeeper
 * deflection paths that bypass _MovementCommand.
 */
export function createElizaToBallPlayerCommand(input) {
  if(!input||typeof input!=="object") throw new TypeError("input is required");
  const {
    tick,teamId,playerId,playerPosition,manualDirection,manualVelocity,
    quantizedInputDirection,autoBias,toBallMovement,idleVelocity,
    maximumInputVelocity,strictMovement="dynamic"
  }=input;
  for(const [v,n] of [[playerPosition,"playerPosition"],[manualDirection,"manualDirection"],
    [quantizedInputDirection,"quantizedInputDirection"]]) vector(v,n);
  if(!toBallMovement||typeof toBallMovement!=="object") throw new TypeError("toBallMovement is required");
  vector(toBallMovement.bestDirection,"toBallMovement.bestDirection");
  vector(toBallMovement.bestLookAt,"toBallMovement.bestLookAt");
  for(const [v,n] of [[manualVelocity,"manualVelocity"],[autoBias,"autoBias"],
    [idleVelocity,"idleVelocity"],[maximumInputVelocity,"maximumInputVelocity"],
    [toBallMovement.bestVelocity,"toBallMovement.bestVelocity"]]) {
    if(!Number.isFinite(v)) throw new TypeError(n+" must be finite");
  }
  if(autoBias<0||autoBias>1||manualVelocity<0||idleVelocity<0||
     maximumInputVelocity<idleVelocity||toBallMovement.bestVelocity<0) {
    throw new RangeError("invalid movement blend or velocity bounds");
  }

  // PlayerController::_MovementCommand:
  // autoLookDirection = (autoLookAt - playerPosition).GetNormalized(0)
  const autoLookDirection=normalize(sub(toBallMovement.bestLookAt,playerPosition));
  const autoMovement=mul(toBallMovement.bestDirection,toBallMovement.bestVelocity);
  const manualMovement=mul(manualDirection,manualVelocity);
  const resultingMovement=add(mul(manualMovement,f(1-autoBias)),mul(autoMovement,autoBias));
  const desiredVelocityFloat=clamp(length(resultingMovement),idleVelocity,maximumInputVelocity);
  let desiredDirection=normalize(resultingMovement,quantizedInputDirection);
  if(desiredVelocityFloat<LEAGUE_SOCCER_IDLE_DRIBBLE_SWITCH) {
    desiredDirection=autoLookDirection;
  }
  const desiredLookAt=add(playerPosition,mul(autoLookDirection,10));

  return createPlayerCommandFrame({
    tick,teamId,playerId,
    commands:[{
      desiredFunctionType:"movement",
      useDesiredMovement:true,
      desiredDirection,
      strictMovement,
      desiredVelocityFloat,
      useDesiredLookAt:true,
      desiredLookAt,
      useTouchInfo:false,
      touchInfo:null,
      onlyDeflectAnimsThatPickupBall:false,
      useTripType:false,
      tripType:1,
      useDesiredTripDirection:false,
      desiredTripDirection:[0,0,0],
      useSpecialVar1:false,
      specialVar1:0,
      useSpecialVar2:false,
      specialVar2:0,
      modifier:0
    }]
  });
}


/**
 * End-to-end deterministic bridge for one controller movement tick:
 * prediction/player snapshot -> upstream-derived interception choice ->
 * upstream PlayerController movement blend -> PlayerCommand DTO frame.
 */
export function evaluateElizaToBallCommand(input) {
  if(!input||typeof input!=="object") throw new TypeError("input is required");
  const {toBallInput,commandContext,controllerSnapshot}=input;
  if(!controllerSnapshot||typeof controllerSnapshot!=="object")
    throw new TypeError("controllerSnapshot is required");
  // Upstream decides branch eligibility and haste before calculating the
  // intercept vector; autoBias is finalized afterwards using that vector.
  const branch=evaluateElizaToBallDecisionSnapshot({
    ...controllerSnapshot,
    autoDirection:controllerSnapshot.autoDirection||toBallInput.desiredDirection
  });
  if(!branch.eligible) return Object.freeze({decision:branch,toBallMovement:null,commandFrame:null});
  const toBallMovement=evaluateLeagueSoccerToBallMovement({...toBallInput,haste:branch.haste});
  const decision=evaluateElizaToBallDecisionSnapshot({
    ...controllerSnapshot,
    autoDirection:toBallMovement.bestDirection
  });
  const commandFrame=createElizaToBallPlayerCommand({
    ...commandContext,
    autoBias:decision.autoBias,
    toBallMovement
  });
  return Object.freeze({decision,toBallMovement,commandFrame});
}
