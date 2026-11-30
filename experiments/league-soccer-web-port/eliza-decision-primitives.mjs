// Copyright 2019 Google LLC & Bastiaan Konings
// Licensed under the Apache License, Version 2.0.
// Derived from pinned League-Soccer
// src/onthepitch/player/controller/elizacontroller.cpp (GetOnTheBallCommands).
// Pure deterministic primitives; no game object pointers or random source.

const finite = (value, name) => {
  if (!Number.isFinite(value)) throw new TypeError(name + " must be finite");
};

const clamp01 = value => Math.max(0, Math.min(1, value));

export function getElizaOneTouchDifficulty(ballMovement, playerMovement, technicalShortPass) {
  if (!Array.isArray(ballMovement) || ballMovement.length !== 3 ||
      !Array.isArray(playerMovement) || playerMovement.length !== 3) {
    throw new TypeError("ballMovement and playerMovement must be three-component vectors");
  }
  for (let i = 0; i < 3; i++) {
    finite(ballMovement[i], "ballMovement[" + i + "]");
    finite(playerMovement[i], "playerMovement[" + i + "]");
  }
  finite(technicalShortPass, "technicalShortPass");
  if (technicalShortPass < 0 || technicalShortPass > 1) {
    throw new RangeError("technicalShortPass must be in [0,1]");
  }
  const dx = ballMovement[0] - playerMovement[0];
  const dy = ballMovement[1] - playerMovement[1];
  const dz = ballMovement[2] - playerMovement[2];
  const movementDifference = clamp01(Math.hypot(dx, dy, dz) / 10);
  return movementDifference - technicalShortPass * movementDifference * 0.8;
}

export function shouldElizaUsePanicPass(input) {
  if (!input || typeof input !== "object") throw new TypeError("input is required");
  const { roleMindset, distanceToOpponentGoal, possessionAmount, bestPassRating, goalkeeper } = input;
  finite(roleMindset, "roleMindset");
  finite(distanceToOpponentGoal, "distanceToOpponentGoal");
  finite(possessionAmount, "possessionAmount");
  if (bestPassRating !== null) finite(bestPassRating, "bestPassRating");
  if (typeof goalkeeper !== "boolean") throw new TypeError("goalkeeper must be boolean");
  if (roleMindset < 0 || roleMindset > 1) throw new RangeError("roleMindset must be in [0,1]");
  if (possessionAmount < 0) throw new RangeError("possessionAmount must be >= 0");

  if (roleMindset >= 0.25) return Object.freeze({ panic: false, reason: "mindset-threshold" });
  if (goalkeeper) {
    return Object.freeze({
      panic: possessionAmount < 3.0,
      reason: possessionAmount < 3.0 ? "goalkeeper-possession-limit" : "goalkeeper-hold"
    });
  }

  const panicProneness = 1 - roleMindset * 2;
  const normalizedDistance = clamp01((distanceToOpponentGoal - 2) / (16 - 2));
  const goalCloseness = 1 - normalizedDistance;
  const passIsInsufficient = bestPassRating === null ||
    bestPassRating < panicProneness * goalCloseness;
  const possessionLimit = 0.9 + panicProneness * goalCloseness * 0.8;
  const panic = passIsInsufficient && possessionAmount < possessionLimit;
  return Object.freeze({
    panic,
    reason: panic ? "low-rated-pass-under-pressure" : "retain-possession",
    panicProneness,
    goalCloseness,
    possessionLimit
  });
}
