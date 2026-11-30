// Copyright 2019 Google LLC & Bastiaan Konings\n// Licensed under the Apache License, Version 2.0.\n// Exact browser-side port of ElizaController::_GetPassingOdds() from
// awest813/League-Soccer @ 087414cde936c3e26ed0b8c244d9d85425ec5657
// Source files: src/onthepitch/player/controller/elizacontroller.cpp
// and src/base/geometry/line.cpp. Apache-2.0 upstream attribution retained.
// This is a pure tactical query: it does not select a pass or mutate match state.

const f = Math.fround;
const PASS_TYPES = Object.freeze(["shortPass", "longPass", "highPass", "shot", "movement", "ballControl", "trap", "header", "deflect", "catch", "interfere", "trip", "sliding", "special", "none"]);

function number(value, label) {
  if (typeof value !== "number" || !Number.isFinite(value)) throw new TypeError(`${label} must be finite`);
  const rounded=f(value);\n  if (!Number.isFinite(rounded)) throw new RangeError(`${label} exceeds Float32 range`);\n  return rounded;
}
function vec(value, label) {
  if (!Array.isArray(value) || value.length !== 3) throw new TypeError(`${label} must be a 3D vector`);
  return value.map((v, i) => number(v, `${label}[${i}]`));
}
function add(a,b) { return [f(a[0]+b[0]),f(a[1]+b[1]),f(a[2]+b[2])]; }
function sub(a,b) { return [f(a[0]-b[0]),f(a[1]-b[1]),f(a[2]-b[2])]; }
function scale(a,s) { return [f(a[0]*s),f(a[1]*s),f(a[2]*s)]; }
function length(a) {
  const x=f(a[0]*a[0]), y=f(a[1]*a[1]), z=f(a[2]*a[2]);
  return f(Math.sqrt(f(f(x+y)+z)));
}
function clamp(v,min,max) { return v<min?min:v>max?max:v; }

// Mirrors blunted::Line::GetDistanceToPoint, including its XY projection parameter.
function lineDistanceToPoint(start,end,point) {
  const delta=sub(end,start);
  const lineDistance=length(delta);
  let u=0;
  if (start[0]!==end[0] || start[1]!==end[1] || start[2]!==end[2]) {
    if (lineDistance>=0.000001) {
      const px=f(point[0]-start[0]), py=f(point[1]-start[1]);
      const numerator=f(f(px*delta[0])+f(py*delta[1]));
      const denominator=f(lineDistance*lineDistance);
      u=f(numerator/denominator);
    }
  }
  const intersection=[
    f(start[0]+f(u*delta[0])),
    f(start[1]+f(u*delta[1])),
    0
  ];
  return { distance:length(sub(intersection,point)), u };
}

function validatePassType(passType) {
  if (!PASS_TYPES.includes(passType)) throw new RangeError("passType is not a League-Soccer function type");
}

/** Port of ElizaController::_GetPassingOdds(target, passType, opponentImages, multiplier). */
export function calculatePassingOddsToPosition(input) {
  if (!input || typeof input !== "object") throw new TypeError("input is required");
  validatePassType(input.passType);
  const originPosition=vec(input.originPosition,"originPosition");
  const originMovement=vec(input.originMovement,"originMovement");
  const target=vec(input.targetPosition,"targetPosition");
  const multiplier=number(input.ballVelocityMultiplier ?? 1,"ballVelocityMultiplier");
  if (multiplier<=0) throw new RangeError("ballVelocityMultiplier must be greater than zero");
  if (!Array.isArray(input.opponentImages)) throw new TypeError("opponentImages must be an array");

  const origin=add(originPosition,scale(originMovement,f(0.12)));
  let danger=0;
  for (let i=0;i<input.opponentImages.length;i++) {
    const opponent=input.opponentImages[i];
    if (!opponent || typeof opponent!=="object") throw new TypeError(`opponentImages[${i}] must be an object`);
    const position=vec(opponent.position,`opponentImages[${i}].position`);
    const movement=vec(opponent.movement,`opponentImages[${i}].movement`);
    const opponentPosition=add(position,scale(movement,f(0.2)));
    const {distance:opponentDistance,u}=lineDistanceToPoint(origin,target,opponentPosition);

    if (u>=0 && u<=1.2) {
      if ((input.passType==="highPass" && (u<0.2 || u>0.65)) || input.passType!=="highPass") {
        const clampedU=f(clamp(u,0,1));
        const intersection=add(scale(origin,f(1-clampedU)),scale(target,clampedU));
        const opponentToIntersectionSeconds=f(f(opponentDistance+1)/f(8.0));
        const originToBallPosition=sub(intersection,origin);
        const penaltyTime=input.passType==="highPass" && u>0.5 ? f(2.5) : f(0);
        let ballToIntersectionSeconds=f(f(0.7)+f(f(length(originToBallPosition)*u)*f(0.03))+penaltyTime);
        ballToIntersectionSeconds=f(ballToIntersectionSeconds/f(multiplier));
        const contribution=clamp(f(f(ballToIntersectionSeconds-opponentToIntersectionSeconds)+f(0.5)),0,1);
        danger=f(danger+f(contribution));
      }
    }
  }
  if (input.passType==="highPass") danger=f(danger+f(0.4));
  danger=f(clamp(danger,0,1));
  return f(1-danger);
}

/** Port of the Player* overload: predicts the receiver's braking position and long-pass lead. */
export function calculatePassingOddsToPlayer(input) {
  if (!input || typeof input !== "object") throw new TypeError("input is required");
  validatePassType(input.passType);
  const origin=vec(input.originPosition,"originPosition");
  const receiverPosition=vec(input.receiverPosition,"receiverPosition");
  const receiverMovement=vec(input.receiverMovement,"receiverMovement");
  const side=number(input.teamSide,"teamSide");\n  if (side!==-1 && side!==1) throw new RangeError("teamSide must be -1 or 1");
  const initialDistance=length(sub(receiverPosition,origin));
  if (input.passType==="highPass" && initialDistance<10) return 0;
  const estimatedTime=f(f(0.7)+f(initialDistance*f(0.03)));
  const brakingTime=f(clamp(estimatedTime,0,0.5));
  let target=add(receiverPosition,scale(receiverMovement,brakingTime));
  if (input.passType==="longPass") {
    const lead=f(f(side*initialDistance)*f(0.2));
    target=add(target,[f(-lead),0,0]);
  }
  return calculatePassingOddsToPosition({
    originPosition:origin,
    originMovement:input.originMovement,
    targetPosition:target,
    passType:input.passType,
    opponentImages:input.opponentImages,
    ballVelocityMultiplier:input.ballVelocityMultiplier ?? 1
  });
}
