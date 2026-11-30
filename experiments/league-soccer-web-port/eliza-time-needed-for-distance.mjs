// Copyright 2019 Google LLC & Bastiaan Konings
// Licensed under the Apache License, Version 2.0.
// Deterministic DTO extraction of AI_GetTimeNeededForDistance_ms from the
// pinned League-Soccer src/onthepitch/AIsupport/AIfunctions.cpp.
// idleDribbleSwitch is an explicit input because it is a native game constant;
// callers must provide the value from the pinned runtime configuration.

const f = Math.fround;
const clamp = (v, lo, hi) => f(Math.max(lo, Math.min(hi, v)));
const add = (a, b) => a.map((v, i) => f(v + b[i]));
const sub = (a, b) => a.map((v, i) => f(v - b[i]));
const mul = (a, scalar) => a.map(v => f(v * scalar));
const dot = (a, b) => f(f(a[0] * b[0]) + f(a[1] * b[1]) + f(a[2] * b[2]));
const length = v => f(Math.sqrt(Math.max(0, dot(v, v))));
const normalize = (v, fallback = [0, 0, 0]) => {
  const magnitude = length(v);
  return magnitude > 1e-7 ? mul(v, f(1 / magnitude)) : fallback.slice();
};
const roundPositive = value => Math.floor(value + 0.5);
const uint32 = value => value >>> 0;

function vector(value, name) {
  if (!Array.isArray(value) || value.length !== 3 || value.some(x => !Number.isFinite(x))) {
    throw new TypeError(name + " must be a finite 3D vector");
  }
}

export function evaluateLeagueSoccerTimeNeededForDistance(input) {
  if (!input || typeof input !== "object") throw new TypeError("input is required");
  const {
    playerPosition, playerMovement, targetPosition, maxVelocity,
    precise = false, maxTimeMs = -1, idleDribbleSwitch
  } = input;
  vector(playerPosition, "playerPosition");
  vector(playerMovement, "playerMovement");
  vector(targetPosition, "targetPosition");
  if (!Number.isFinite(maxVelocity) || maxVelocity <= 0) throw new RangeError("maxVelocity must be positive");
  if (!Number.isFinite(idleDribbleSwitch) || idleDribbleSwitch < 0) {
    throw new TypeError("idleDribbleSwitch must be supplied from the pinned native configuration");
  }
  if (!Number.isInteger(maxTimeMs) || maxTimeMs < -1) throw new RangeError("maxTimeMs must be -1 or a non-negative integer");

  const optimizeDist = precise ? 48 : 16;
  const initialDist = length(sub(playerPosition, targetPosition));
  const predictedPlayerPosition = add(playerPosition, mul(playerMovement, 0.2));
  const defaultOptimizedTimeMs = uint32(roundPositive(
    f(f(length(sub(targetPosition, predictedPlayerPosition)) / f(maxVelocity * 0.75)) * 1000)
  ));

  if (initialDist > optimizeDist) {
    return Object.freeze({
      usualMs: defaultOptimizedTimeMs,
      optimisticMs: uint32(defaultOptimizedTimeMs - 200),
      usedOptimizedPath: false
    });
  }

  let currentPosition = playerPosition.map(f);
  let currentMovement = playerMovement.map(f);
  const frontFootOffset = f(0.1);
  if (length(currentMovement) > idleDribbleSwitch) {
    currentPosition = add(currentPosition, mul(normalize(currentMovement), frontFootOffset));
    currentPosition = add(currentPosition, mul(currentMovement, 0.01));
  } else {
    currentPosition = add(currentPosition, mul(normalize(sub(targetPosition, playerPosition)), frontFootOffset));
  }

  let currentTimeMs = 0;
  const timeStepMs = 10;
  const changeTimeMs = 700;
  let radiusUsual = f(0.28);
  let radiusOptimistic = f(0.9);
  let resultingRadiusUsual = radiusUsual;
  let foundOptimisticTime = false;
  const adaptedMaxVelocity = f(maxVelocity * 0.94);
  let usualMs = 0;
  let optimisticMs = 0;

  while (true) {
    const bias = clamp(f(currentTimeMs / changeTimeMs), 0, 1);
    if (bias >= 1) {
      const remainingUsual = clamp(f(length(sub(targetPosition, currentPosition)) - radiusUsual), 0, 100000);
      usualMs = uint32(f(currentTimeMs + f(f(remainingUsual / adaptedMaxVelocity) * 1000)));
      resultingRadiusUsual = f(radiusUsual + remainingUsual);
      if (!foundOptimisticTime) {
        const remainingOptimistic = clamp(f(length(sub(targetPosition, currentPosition)) - radiusOptimistic), 0, 100000);
        optimisticMs = uint32(f(currentTimeMs + f(f(remainingOptimistic / adaptedMaxVelocity) * 1000)));
      }
      break;
    }

    currentMovement = [
      f(playerMovement[0] * f(1 - bias)),
      f(playerMovement[1] * f(1 - bias)),
      currentMovement[2]
    ];
    currentPosition = [
      f(currentPosition[0] + f(currentMovement[0] * f(timeStepMs * 0.001))),
      f(currentPosition[1] + f(currentMovement[1] * f(timeStepMs * 0.001))),
      currentPosition[2]
    ];

    const radiusIncrease = f(f(f(adaptedMaxVelocity * bias) * timeStepMs) * 0.001);
    radiusUsual = f(radiusUsual + radiusIncrease);
    radiusOptimistic = f(radiusOptimistic + radiusIncrease);

    const targetDistance = length(sub(targetPosition, currentPosition));
    const maxTimeExceeded = maxTimeMs !== -1 && currentTimeMs > maxTimeMs;
    if ((targetDistance < radiusOptimistic || maxTimeExceeded) && !foundOptimisticTime) {
      optimisticMs = currentTimeMs;
      foundOptimisticTime = true;
    }
    if (targetDistance < radiusUsual || maxTimeExceeded) {
      resultingRadiusUsual = radiusUsual;
      usualMs = currentTimeMs;
      break;
    }
    currentTimeMs += timeStepMs;
  }

  if (maxTimeMs !== -1 && currentTimeMs > maxTimeMs) {
    usualMs = Math.max(defaultOptimizedTimeMs, (currentTimeMs + 100) * 2);
    if (!foundOptimisticTime) optimisticMs = usualMs;
    return Object.freeze({ usualMs, optimisticMs, usedOptimizedPath: true });
  }

  if (usualMs === 0) {
    usualMs = roundPositive(clamp(
      f(length(sub(targetPosition, playerPosition)) / resultingRadiusUsual), 0, 1
    ) * 10);
    optimisticMs = usualMs;
  }

  return Object.freeze({ usualMs, optimisticMs, usedOptimizedPath: true });
}
