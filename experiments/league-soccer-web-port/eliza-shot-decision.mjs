// Copyright 2019 Google LLC & Bastiaan Konings
// Licensed under the Apache License, Version 2.0.
// Deterministic extraction of the shot decision in the pinned
// League-Soccer ElizaController::GetOnTheBallCommands().
// Random draws are explicit inputs so tests can reproduce upstream behavior.

const finite = (value, name) => {
  if (!Number.isFinite(value)) throw new TypeError(name + " must be finite");
};
const clamp = (v, min, max) => Math.max(min, Math.min(max, v));
const normalizedClamp = (v, min, max) => {
  if (!(max > min)) throw new RangeError("max must be greater than min");
  return (clamp(v, min, max) - min) / (max - min);
};
const length3 = v => Math.hypot(v[0], v[1], v[2]);
const normalize3 = (v, fallback) => {
  const n = length3(v);
  return n > 0 ? v.map(x => x / n) : fallback.slice();
};
const add3 = (a, b) => a.map((v, i) => v + b[i]);
const sub3 = (a, b) => a.map((v, i) => v - b[i]);
const scale3 = (a, s) => a.map(v => v * s);
const curve = source => Math.sin((source - 0.5) * Math.PI) * 0.5 + 0.5;

function vector3(value, name) {
  if (!Array.isArray(value) || value.length !== 3) {
    throw new TypeError(name + " must be a three-component vector");
  }
  value.forEach((v, i) => finite(v, name + "[" + i + "]"));
}

export function evaluateElizaShotDecision(input) {
  if (!input || typeof input !== "object") throw new TypeError("input is required");
  const {
    pitchHalfLength, teamSide, playerPosition, playerMovement, playerDirection,
    playerVelocity, sprintVelocity, technicalShot, shotOdds, randomGate,
    randomAim, randomPower, rawInputVelocity
  } = input;
  for (const [v, n] of [[pitchHalfLength,"pitchHalfLength"],[playerVelocity,"playerVelocity"],
    [sprintVelocity,"sprintVelocity"],[technicalShot,"technicalShot"],
    [randomGate,"randomGate"],[randomAim,"randomAim"],[randomPower,"randomPower"],
    [rawInputVelocity,"rawInputVelocity"]]) finite(v,n);
  vector3(playerPosition,"playerPosition");
  vector3(playerMovement,"playerMovement");
  vector3(playerDirection,"playerDirection");
  if (!(pitchHalfLength > 7) || ![-1,1].includes(teamSide)) throw new RangeError("invalid pitch geometry");
  if (!(sprintVelocity > 0)) throw new RangeError("sprintVelocity must be positive");
  if (technicalShot < 0 || technicalShot > 1) throw new RangeError("technicalShot must be in [0,1]");
  for (const [v,n] of [[randomGate,"randomGate"],[randomAim,"randomAim"],[randomPower,"randomPower"]]) {
    if (v < 0 || v > 1) throw new RangeError(n + " must be in [0,1]");
  }
  if (!Array.isArray(shotOdds) || shotOdds.length !== 3) throw new TypeError("shotOdds must be [left, center, right]");
  shotOdds.forEach((v,i) => {
    finite(v,"shotOdds["+i+"]");
    if (v < 0 || v > 1) throw new RangeError("shot odds must be in [0,1]");
  });

  const goalDist = normalizedClamp(
    length3(sub3([pitchHalfLength * -teamSide, 0, 0], playerPosition)), 0, 32);
  const idealTarget = [(pitchHalfLength - 7) * -teamSide, 0, 0];
  const idealShotPositionFactor = curve(1 - normalizedClamp(length3(sub3(idealTarget, playerPosition)), 0, 16));
  if (idealShotPositionFactor <= 0.1) {
    return Object.freeze({ shoot: false, reason: "outside-ideal-shot-area", goalDist, idealShotPositionFactor });
  }

  // Upstream checks center first, then left, then right; ties retain the earlier target.
  let odds = shotOdds[1];
  let targetY = 0;
  if (shotOdds[0] > odds) { odds = shotOdds[0]; targetY = -3.5; }
  if (shotOdds[2] > odds) { odds = shotOdds[2]; targetY = 3.5; }
  const adjustedOdds = Math.sqrt(odds);
  const shoot = adjustedOdds + randomGate * 0.28 > 0.55;
  if (!shoot) {
    return Object.freeze({ shoot: false, reason: "shot-odds-below-threshold", goalDist,
      idealShotPositionFactor, selectedOdds: odds, adjustedOdds, targetY });
  }

  const goalPoint = [(pitchHalfLength + 1) * -teamSide,
    targetY + randomAim * (2 * (1 - technicalShot)) - (1 - technicalShot), 0];
  const predictedPlayerPosition = add3(playerPosition, scale3(playerMovement, 0.2));
  let desiredDirection = normalize3(sub3(goalPoint, predictedPlayerPosition), [-teamSide, 0, 0]);
  desiredDirection = normalize3(add3(scale3(desiredDirection, 0.7),
    scale3(playerDirection, -(playerVelocity / sprintVelocity) * 0.3)), [ -teamSide, 0, 0 ]);
  const powerFactor = 0.6 + goalDist * 0.4;
  const desiredPower = (0.7 + randomPower * 0.3) * powerFactor;

  return Object.freeze({ shoot: true, reason: "shot-selected", goalDist,
    idealShotPositionFactor, selectedOdds: odds, adjustedOdds, targetY,
    desiredDirection, desiredPower, desiredVelocity: rawInputVelocity });
}
