// Copyright 2019 Google LLC & Bastiaan Konings
// Licensed under the Apache License, Version 2.0.
// Deterministic extraction of AI_GetBestDribbleMovement from the pinned
// League-Soccer src/onthepitch/AIsupport/AIfunctions.cpp.
// Opponent snapshots are explicit inputs; no Match/Player/MentalImage pointers.

const f = Math.fround;
const finite = (value, name) => {
  if (!Number.isFinite(value)) throw new TypeError(name + " must be finite");
};
const clamp = (v, min, max) => f(Math.max(min, Math.min(max, v)));
const normalizedClamp = (v, min, max) => {
  if (!(max > min)) throw new RangeError("max must be greater than min");
  return f((clamp(v, min, max) - min) / (max - min));
};
const add = (a, b) => a.map((v, i) => f(v + b[i]));
const sub = (a, b) => a.map((v, i) => f(v - b[i]));
const scale = (a, s) => a.map(v => f(v * s));
const length = v => f(Math.sqrt(f(v.reduce((sum, x) => f(sum + f(x * x)), 0))));
const normalize = (v, fallback = [0, 0, 0]) => {
  const n = length(v);
  return n > 0 ? scale(v, f(1 / n)) : fallback.slice();
};
const signSide = value => value < 0 ? -1 : 1;

export function rangeLeagueSoccerVelocity(velocity) {
  finite(velocity, "velocity");
  if (velocity >= 6.2) return 8;
  if (velocity >= 4.4) return 5;
  if (velocity >= 1.8) return 3.5;
  return 0;
}

function validateVector(value, name) {
  if (!Array.isArray(value) || value.length !== 3) {
    throw new TypeError(name + " must be a three-component vector");
  }
  value.forEach((v, i) => finite(v, name + "[" + i + "]"));
}

function forceFieldMovement(spots, currentPosition) {
  let cumulative = [0, 0, 0];
  let cumulativeForce = 0;
  for (const spot of spots) {
    const delta = sub(spot.origin, currentPosition);
    const distance = length(delta);
    let intensity = spot.constant ? 1 : clamp(1 - distance / spot.scale, 0, 1);
    if (!spot.constant && spot.exp !== 1) intensity = f(Math.pow(intensity, spot.exp));
    if (intensity <= 0) continue;

    let relative = normalize(delta);
    if (spot.repel) {
      relative = scale(relative, -1);
    } else if (distance < 1) {
      relative = scale(relative, distance);
    }
    const force = f(spot.power * intensity);
    cumulative = add(cumulative, scale(relative, force));
    cumulativeForce = f(cumulativeForce + force);
  }
  if (cumulativeForce === 0) return [0, 0, 0];
  return scale(cumulative, f(8 / cumulativeForce));
}

export function evaluateLeagueSoccerDribbleMovement(input) {
  if (!input || typeof input !== "object") throw new TypeError("input is required");
  const {
    playerPosition, playerMovement, playerDirection, teamSide, roleMindset,
    dribbleOffensiveness = 0.5, dribbleCentermagnet = 0.5, opponents = []
  } = input;
  validateVector(playerPosition, "playerPosition");
  validateVector(playerMovement, "playerMovement");
  validateVector(playerDirection, "playerDirection");
  for (const [value, name] of [[teamSide, "teamSide"], [roleMindset, "roleMindset"],
    [dribbleOffensiveness, "dribbleOffensiveness"], [dribbleCentermagnet, "dribbleCentermagnet"]]) {
    finite(value, name);
  }
  if (![-1, 1].includes(teamSide)) throw new RangeError("teamSide must be -1 or 1");
  if (roleMindset < 0 || roleMindset > 1) throw new RangeError("roleMindset must be in [0,1]");
  if (!Array.isArray(opponents)) throw new TypeError("opponents must be an array");

  // AI_GetClosestPlayers: active opponents sorted by current distance; preserve input order on ties.
  const nearest = opponents.map((opponent, index) => {
    if (!opponent || typeof opponent !== "object") throw new TypeError("opponent entries must be objects");
    validateVector(opponent.position, "opponents[" + index + "].position");
    validateVector(opponent.movement, "opponents[" + index + "].movement");
    return { ...opponent, index, distance: length(sub(opponent.position, playerPosition)) };
  }).filter(opponent => opponent.active !== false)
    .sort((a, b) => a.distance - b.distance || a.index - b.index)
    .slice(0, 5);

  const offenseFactor = f(0.55 + clamp(dribbleOffensiveness, 0, 1) * 0.28 +
    clamp(roleMindset, 0, 1) * 0.12);
  const futureSeconds = 0.25;
  const nearBackline = normalizedClamp(Math.abs(playerPosition[0]) / 55, 0, 1);
  let centerModifierInverse = f(1 - f(Math.pow(nearBackline, 2)));
  centerModifierInverse = f(centerModifierInverse * 0.5);
  const opponentGoalPosition = [
    f(-teamSide * 55),
    f(playerPosition[1] * f(1 - dribbleCentermagnet) * centerModifierInverse),
    0
  ];

  const forceSpots = [];
  for (const opponent of nearest) {
    forceSpots.push({
      origin: add(opponent.position, scale(opponent.movement, futureSeconds)),
      repel: true, constant: false, power: 2, scale: 10, exp: 1
    });
  }

  // Sideline and backline repulsion, exactly as upstream.
  forceSpots.push({
    origin: [playerPosition[0], f(41 * signSide(playerPosition[1])), 0],
    repel: true, constant: false, power: 4, scale: 20, exp: 0.7
  });
  forceSpots.push({
    origin: [f(60 * signSide(playerPosition[0])), playerPosition[1], 0],
    repel: true, constant: false, power: 4, scale: 20, exp: 0.7
  });
  forceSpots.push({
    origin: opponentGoalPosition, repel: false, constant: true,
    power: offenseFactor, scale: 1, exp: 1
  });

  const predictedPlayerPosition = add(playerPosition, scale(playerMovement, futureSeconds));
  const forceMovement = forceFieldMovement(forceSpots, predictedPlayerPosition);
  const desiredDirection = normalize(forceMovement, normalize(playerDirection));
  const desiredVelocity = rangeLeagueSoccerVelocity(
    clamp(length(forceMovement) * 2.6, 0, 8)
  );

  return Object.freeze({
    desiredDirection: Object.freeze(desiredDirection),
    desiredVelocity,
    forceMovement: Object.freeze(forceMovement),
    consideredOpponentIds: Object.freeze(nearest.map((opponent, index) =>
      opponent.id === undefined ? index : opponent.id)),
    opponentCount: nearest.length,
    offenseFactor
  });
}
