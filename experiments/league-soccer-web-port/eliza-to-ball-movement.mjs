// Copyright 2019 Google LLC & Bastiaan Konings
// Licensed under the Apache License, Version 2.0.
// Deterministic extraction of AI_GetToBallMovement from the pinned
// League-Soccer src/onthepitch/AIsupport/AIfunctions.cpp.
// Per-sample travel time is computed with the extracted upstream estimator,
// using the same player snapshot and max-time cutoff as native Player::GetTimeNeededToGetToBall.
import { evaluateLeagueSoccerTimeNeededForDistance } from "./eliza-time-needed-for-distance.mjs";

const f = Math.fround;
const PI = f(Math.PI);
const clamp = (v, lo, hi) => f(Math.max(lo, Math.min(hi, v)));
const normClamp = (v, lo, hi) => hi > lo ? f((clamp(v, lo, hi) - lo) / (hi - lo)) : 0;
const add = (a,b) => a.map((v,i)=>f(v+b[i]));
const sub = (a,b) => a.map((v,i)=>f(v-b[i]));
const mul = (a,s) => a.map(v=>f(v*s));
const dot = (a,b) => f(f(a[0]*b[0])+f(a[1]*b[1])+f(a[2]*b[2]));
const length = v => f(Math.sqrt(Math.max(0,dot(v,v))));
const normalize = (v,fallback=[0,0,0]) => {
  const n=length(v);
  return n>1e-7 ? mul(v,f(1/n)) : fallback.slice();
};
const rotate2 = (v,a) => {
  const c=f(Math.cos(a)), s=f(Math.sin(a));
  return [f(f(v[0]*c)-f(v[1]*s)),f(f(v[1]*c)+f(v[0]*s)),v[2]];
};
const angle2 = v => {
  let a=Math.atan2(v[1],v[0]);
  if(a<0) a+=2*Math.PI;
  return f(a);
};
const signedAngle = (v,test) => {
  let a=-Math.atan2(f(v[0]*test[1]-v[1]*test[0]),f(v[0]*test[0]+v[1]*test[1]));
  while(a < -Math.PI) a+=2*Math.PI;
  while(a > Math.PI) a-=2*Math.PI;
  return f(a);
};
const clampDirection = (v,v1,v2) => {
  const a=signedAngle(v2,v1);
  const direction=a>=0?1:-1;
  const a1=signedAngle(v,v1), a2=signedAngle(v,v2);
  if((a1>=0?1:-1)!==direction || (a2>=0?1:-1)===direction) {
    return Math.abs(a1)<Math.abs(a2)?v1.slice():v2.slice();
  }
  return v.slice();
};
const at = (predictions,ms) => predictions[Math.max(0,Math.min(predictions.length-1,Math.round(ms/10)))];

function validateVector(v,name) {
  if(!Array.isArray(v)||v.length!==3||v.some(x=>!Number.isFinite(x))) throw new TypeError(name+" must be a finite 3D vector");
}

export function evaluateLeagueSoccerToBallMovement(input) {
  if(!input||typeof input!=="object") throw new TypeError("input is required");
  const {
    playerPosition, playerMovement, playerDirection, desiredDirection,
    desiredVelocity, maxVelocity, currentVelocity, currentTimeNeededMs,
    previousDesiredTargetTimeMs, haste=0, precise=false, predictions
  }=input;
  for(const [v,n] of [[playerPosition,"playerPosition"],[playerMovement,"playerMovement"],
    [playerDirection,"playerDirection"],[desiredDirection,"desiredDirection"]]) validateVector(v,n);
  for(const [v,n] of [[desiredVelocity,"desiredVelocity"],[maxVelocity,"maxVelocity"],
    [currentVelocity,"currentVelocity"],[currentTimeNeededMs,"currentTimeNeededMs"],
    [previousDesiredTargetTimeMs,"previousDesiredTargetTimeMs"],[haste,"haste"]]) {
    if(!Number.isFinite(v)) throw new TypeError(n+" must be finite");
  }
  if(!(maxVelocity>0)||currentTimeNeededMs<0||previousDesiredTargetTimeMs<0||haste<0) throw new RangeError("invalid movement timing or velocity");
  if(!Array.isArray(predictions)||predictions.length<300) throw new TypeError("predictions must contain 300 samples at 10 ms intervals");
  predictions.forEach((p,i)=>{
    validateVector(p.position,"predictions["+i+"].position");
    if(p.position[2] < -1000) throw new RangeError("invalid prediction height");
  });

  const predictionSizeMs=3000, halfW=55, halfH=36, sprint=8, idle=0, touchOffset=80, velocityMultiplier=2.6;
  let movementWeight=1, timeWeight=0, perpendicularWeight=0.1, previousTargetWeight=0;
  let adaptedDesiredDirection=desiredDirection.slice();

  const ball0=at(predictions,0).position, ball1000=at(predictions,1000).position;
  const lineA=[ball0[0],ball0[1],0], lineB=[ball1000[0],ball1000[1],0];
  const line=sub(lineB,lineA), lineLenSq=dot(line,line);
  const lineU=lineLenSq>0?f(dot(sub(playerPosition,lineA),line)/lineLenSq):0;
  const shortestTarget=add(lineA,mul(line,lineU));

  const ballSpaceDirection=normalize(sub(lineA,lineB),adaptedDesiredDirection);
  const toBallSpaceAngle=angle2(ballSpaceDirection);
  let desiredBallSpace=rotate2(adaptedDesiredDirection,-toBallSpaceAngle);
  const directions=16;
  let quantizedAngle=f(Math.round(f(angle2(desiredBallSpace)/(2*PI))*directions)/directions*2*PI);
  const bias=1;
  desiredBallSpace=normalize(add(mul(desiredBallSpace,1-bias),mul(rotate2([1,0,0],quantizedAngle),bias)),desiredBallSpace);
  adaptedDesiredDirection=rotate2(desiredBallSpace,toBallSpaceAngle);
  const desiredMovement=mul(adaptedDesiredDirection,desiredVelocity);

  if(haste>0) {
    movementWeight=0; timeWeight=1; perpendicularWeight=0;
  }

  let startTime=Math.max(40,Math.min(predictionSizeMs-10,Math.trunc(currentTimeNeededMs)));
  const startBall=at(predictions,startTime).position;
  if(Math.abs(startBall[0])>halfW-0.2||Math.abs(startBall[1])>halfH-0.2) startTime=80;

  const ballAtPlayerTime=at(predictions,currentTimeNeededMs).position;
  const ballAtPlayerTimePlus=at(predictions,currentTimeNeededMs+10).position;
  const ballMovementRough=mul(sub(ballAtPlayerTimePlus,ballAtPlayerTime),100);
  const ballDirectionRough=normalize(ballMovementRough,adaptedDesiredDirection);

  let timeStep=1, best={rating:-10000,timeMs:-10,timeNeededMs:-10};
  for(let timeMs=startTime;timeMs<predictionSizeMs;timeMs+=10*timeStep) {
    let forced=false;
    const sample=at(predictions,timeMs);
    let target=sample.position.slice();
    if(Math.abs(target[0])>halfW-0.2||Math.abs(target[1])>halfH-0.2) forced=true;
    if(!forced&&target[2]>=1) continue;
    target=[target[0],target[1],0];
    const timeNeededMs=evaluateLeagueSoccerTimeNeededForDistance({
      playerPosition, playerMovement, targetPosition:target, maxVelocity,
      precise, maxTimeMs:timeMs
    }).usualMs;
    timeStep=Math.min(Math.max(Math.round((timeNeededMs-timeMs)*0.05)-5,1),10);

    if(timeNeededMs<=timeMs) {
      const targetDirection=normalize(sub(target,playerPosition));
      const dotBall=dot(targetDirection,ballDirectionRough);
      const justInTime=clamp(currentTimeNeededMs/timeMs,0,1);
      if(justInTime<0.35) forced=true;
      if(dotBall>0) forced=true;

      const targetDistance=length(sub(target,playerPosition));
      const targetVelocity=clamp(targetDistance*velocityMultiplier,idle,sprint);
      const targetMovement=mul(normalize(sub(target,playerPosition)),targetVelocity);
      const movementRating=1-normClamp(length(sub(desiredMovement,targetMovement)),0,sprint);
      const targetDir=normalize(targetMovement,adaptedDesiredDirection);
      const directionRating=1-normClamp(Math.abs(signedAngle(adaptedDesiredDirection,targetDir)),0,0.5*PI);
      const combinedMovementRating=f(movementRating*0.4+directionRating*0.6);
      const timeRating=1-normClamp(timeMs,0,5000);
      const perpendicularRating=1-normClamp(length(sub(shortestTarget,target)),0,2*sprint);
      let previousRating=0;
      if(previousDesiredTargetTimeMs>=currentTimeNeededMs) {
        previousRating=1-Math.abs(previousDesiredTargetTimeMs-currentTimeNeededMs)/500;
      }
      const rating=f(combinedMovementRating*movementWeight+timeRating*timeWeight+
        perpendicularRating*perpendicularWeight+previousRating*previousTargetWeight);
      if(rating>best.rating||(forced&&best.timeMs===-10)) best={rating,timeMs,timeNeededMs};
    }
    if(forced) {
      if(best.timeMs===-10) best={rating:best.rating,timeMs,timeNeededMs:timeMs};
      break;
    }
  }
  if(best.timeMs===-10) best={rating:best.rating,timeMs:predictionSizeMs-10,timeNeededMs:predictionSizeMs-10};

  const target=at(predictions,best.timeMs).position;
  const target2D=[target[0],target[1],0];
  const distance=length(sub(target2D,playerPosition));
  const bestDirection=normalize(sub(target2D,playerPosition),playerDirection);
  const bestVelocityTimeBased=clamp((best.timeNeededMs/best.timeMs)*maxVelocity,idle,sprint);
  let bestVelocity=bestVelocityTimeBased;
  if(best.timeMs>250) bestVelocity=f(bestVelocity*0.97+currentVelocity*0.03);

  const lookAtBall=normalize(sub([at(predictions,20).position[0],at(predictions,20).position[1],0],playerPosition),adaptedDesiredDirection);
  let lookAtDesiredDir;
  if(best.timeMs<100) lookAtDesiredDir=adaptedDesiredDirection;
  else if(bestVelocity>=1.8) lookAtDesiredDir=clampDirection(adaptedDesiredDirection,lookAtBall,bestDirection);
  else lookAtDesiredDir=adaptedDesiredDirection;
  const lookAngle=clamp(signedAngle(lookAtDesiredDir,lookAtBall),-0.25*PI,0.25*PI);
  const bestLookAt=add(playerPosition,mul(rotate2(lookAtBall,lookAngle),10));

  return Object.freeze({
    targetTimeMs:best.timeMs,
    timeNeededMs:best.timeNeededMs,
    bestDirection:Object.freeze(bestDirection),
    bestVelocity,
    bestLookAt:Object.freeze(bestLookAt),
    adaptedDesiredDirection:Object.freeze(adaptedDesiredDirection),
    rating:best.rating
  });
}
