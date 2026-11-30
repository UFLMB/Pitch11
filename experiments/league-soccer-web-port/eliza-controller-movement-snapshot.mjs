// Copyright 2019 Google LLC & Bastiaan Konings
// Licensed under the Apache License, Version 2.0.
// Pure snapshot extraction of the to-ball branch in
// PlayerController::_MovementCommand at upstream SHA
// 087414cde936c3e26ed0b8c244d9d85425ec5657.
const f=Math.fround;
const clamp=(v,lo,hi)=>f(Math.max(lo,Math.min(hi,v)));
const pow=(v,p)=>f(Math.pow(v,p));
const dot=(a,b)=>f(f(a[0]*b[0])+f(a[1]*b[1]));
const length2=v=>f(Math.sqrt(Math.max(0,dot(v,v))));
const angle2=v=>Math.atan2(v[1],v[0]);
const signedAngle2=(a,b)=>{let d=angle2(a)-angle2(b);while(d>Math.PI)d-=2*Math.PI;while(d< -Math.PI)d+=2*Math.PI;return d;};
const normalizedClamp=(v,lo,hi)=>hi>lo?clamp((clamp(v,lo,hi)-lo)/(hi-lo),0,1):0;
const curve=(source,bias=1)=>f((f(Math.sin(f((source-0.5)*Math.PI))*0.5)+0.5)*bias+source*(1-bias));

function finite(value,name){if(!Number.isFinite(value))throw new TypeError(name+" must be finite");}
function vec2(v,name){if(!Array.isArray(v)||v.length!==3||v.some(x=>!Number.isFinite(x)))throw new TypeError(name+" must be a finite 3D vector");}

/**
 * Resolves the exact upstream to-ball magnet branch, haste and autoBias.
 * Values are a same-tick snapshot of PlayerController::_CalculateSituation,
 * PlayerController::_MovementCommand, PlayerBase and Match/Team queries.
 * It intentionally returns no fallback AI for branches owned by ball control,
 * the opposing-team defensive controller, or a ball retainer.
 */
export function evaluateElizaToBallDecisionSnapshot(s) {
  if(!s||typeof s!=="object")throw new TypeError("snapshot is required");
  const {
    inputDirection,quantizedInputDirection=inputDirection,autoDirection,teamSide,ballRetainerIsSelf=false,
    designatedPossessionPlayerIsSelf=false,designatedTeamPossessionPlayerIsSelf=false,
    forceMagnet=false,extraHaste=false,hasBestPossession=false,
    lastTouchBias=0,possessionAmount=0,oppTeamHasPossession=false,
    humanControlled=false,lastSwitchBias=0,timeNeededToGetToBallMs=0
  }=s;
  vec2(inputDirection,"inputDirection");vec2(quantizedInputDirection,"quantizedInputDirection");vec2(autoDirection,"autoDirection");
  finite(teamSide,"teamSide");finite(lastTouchBias,"lastTouchBias");
  finite(possessionAmount,"possessionAmount");finite(lastSwitchBias,"lastSwitchBias");
  finite(timeNeededToGetToBallMs,"timeNeededToGetToBallMs");
  if(![-1,1].includes(teamSide))throw new RangeError("teamSide must be -1 or 1");
  if(lastTouchBias<0||lastTouchBias>1||lastSwitchBias<0||lastSwitchBias>1||possessionAmount<0)
    throw new RangeError("invalid possession or bias snapshot");

  // Upstream's first branch overrides all magnet cases for the ball retainer.
  if(ballRetainerIsSelf)return Object.freeze({eligible:false,reason:"ball-retainer",haste:0,autoBias:0});
  const magnetBranch=forceMagnet||designatedPossessionPlayerIsSelf||
    ((lastTouchBias>0.01&&possessionAmount>0.5)&&designatedTeamPossessionPlayerIsSelf)||
    ((!oppTeamHasPossession&&possessionAmount>0.5)&&designatedTeamPossessionPlayerIsSelf)||
    (possessionAmount>0.99&&designatedTeamPossessionPlayerIsSelf)||
    (hasBestPossession&&designatedTeamPossessionPlayerIsSelf);
  if(!magnetBranch)return Object.freeze({eligible:false,reason:"non-magnet-controller-branch",haste:0,autoBias:0});
  if(hasBestPossession)return Object.freeze({eligible:false,reason:"ball-control-branch",haste:0,autoBias:1});

  const haste=(extraHaste||forceMagnet||possessionAmount<1.1)?1:0;
  let autoBias=1;
  if(!designatedPossessionPlayerIsSelf){
    const sameDirFactor=f(1-clamp(Math.abs(signedAngle2(autoDirection,quantizedInputDirection))/Math.PI,0,1));
    const adaptedSameDirFactor=f(sameDirFactor*0.5+0.5);
    autoBias=0;
    if(lastTouchBias>0.01&&timeNeededToGetToBallMs<1700){
      autoBias=f(pow(lastTouchBias,0.4)*pow(adaptedSameDirFactor,0.5));
    }
    if(!oppTeamHasPossession&&humanControlled){
      let magnetBias=Math.max(curve(adaptedSameDirFactor,0.8),pow(lastSwitchBias,0.5));
      const inputDirIsOwnHalfFactor=normalizedClamp(dot(inputDirection,[teamSide,0,0]),-1,1);
      magnetBias=f(magnetBias*(1-inputDirIsOwnHalfFactor));
      const possessionBias=pow((Math.max(possessionAmount,0.5)-0.5)*2,0.5);
      autoBias=clamp(possessionBias*magnetBias,autoBias,1);
    }
    if(forceMagnet)autoBias=1;
  }
  return Object.freeze({eligible:true,reason:"to-ball-magnet",haste,autoBias});
}
