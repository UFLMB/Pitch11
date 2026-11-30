// Copyright 2019 Google LLC & Bastiaan Konings
// Licensed under the Apache License, Version 2.0.
// Pointer-free extraction boundary for MentalImage::TakeSnapshot(),
// GetPlayerImage(), and GetBallPrediction() at upstream SHA
// 087414cde936c3e26ed0b8c244d9d85425ec5657.
//
// This module consumes a single 10 ms Match::Process snapshot. It does not
// advance the match or invent player/ball state.

export const LEAGUE_SOCCER_MENTAL_IMAGE_SCHEMA_VERSION = 1;
export const LEAGUE_SOCCER_MENTAL_IMAGE_HISTORY_MS = 290;
export const LEAGUE_SOCCER_MENTAL_IMAGE_SAMPLE_MS = 10;
export const LEAGUE_SOCCER_MENTAL_IMAGE_SAMPLE_COUNT = 300;
export const LEAGUE_SOCCER_MENTAL_IMAGE_MAX_DEVIATION_M = 2.5;
export const LEAGUE_SOCCER_WALK_VELOCITY = 5.0;

const f = Math.fround;
const finite = (v, name) => {
  if (typeof v !== "number" || !Number.isFinite(v)) throw new TypeError(name + " must be finite");
  return v;
};
const integer = (v, name, min = 0) => {
  if (!Number.isSafeInteger(v) || v < min) throw new RangeError(name + " must be an integer >= " + min);
  return v;
};
const vector = (v, name) => {
  if (!Array.isArray(v) || v.length !== 3) throw new TypeError(name + " must be a 3D vector");
  return Object.freeze(v.map((n, i) => f(finite(n, name + "[" + i + "]"))));
};
const distance = (a, b) => {
  const x = f(a[0] - b[0]), y = f(a[1] - b[1]), z = f(a[2] - b[2]);
  return f(Math.sqrt(f(f(x * x) + f(y * y) + f(z * z))));
};

// Mirrors Vector3::EnforceMaximumDeviation(reference, maxDistance).
function enforceMaximumDeviation(predicted, reference, maxDistance) {
  const delta = predicted.map((v, i) => f(v - reference[i]));
  const length = distance(predicted, reference);
  if (length <= maxDistance || length <= 1e-7) return Object.freeze(predicted.slice());
  const scale = f(maxDistance / length);
  return Object.freeze(reference.map((v, i) => f(v + f(delta[i] * scale))));
}

function normalizeFormationEntry(entry, label) {
  if (!entry || typeof entry !== "object") throw new TypeError(label + " is required");
  const role = integer(entry.role, label + ".role");
  if (role > 9) throw new RangeError(label + ".role must be a League-Soccer e_PlayerRole value (0..9)");
  return Object.freeze({
    role,
    databasePosition: vector(entry.databasePosition, label + ".databasePosition"),
    position: vector(entry.position, label + ".position")
  });
}

function normalizePlayerImage(image, index) {
  if (!image || typeof image !== "object") throw new TypeError("mentalImage.players[" + index + "] must be an object");
  if (image.teamId !== 0 && image.teamId !== 1) throw new RangeError("player teamId must be 0 or 1");
  const playerId = integer(image.playerId, "player.playerId");
  if (image.side !== -1 && image.side !== 1) throw new RangeError("player side must be -1 or 1");
  return Object.freeze({
    teamId: image.teamId,
    playerId,
    side: image.side,
    position: vector(image.position, "player.position"),
    directionVec: vector(image.directionVec, "player.directionVec"),
    bodyDirectionVec: vector(image.bodyDirectionVec, "player.bodyDirectionVec"),
    velocity: finite(image.velocity, "player.velocity"),
    movement: vector(image.movement, "player.movement"),
    formationEntry: normalizeFormationEntry(image.formationEntry, "player.formationEntry"),
    dynamicFormationEntry: normalizeFormationEntry(image.dynamicFormationEntry, "player.dynamicFormationEntry")
  });
}

function normalizePredictions(values, label) {
  if (!Array.isArray(values) || values.length !== LEAGUE_SOCCER_MENTAL_IMAGE_SAMPLE_COUNT) {
    throw new RangeError(label + " must contain exactly 300 samples at 10 ms intervals");
  }
  return values.map((value, i) => vector(value, label + "[" + i + "]"));
}

/**
 * Reconstructs the pointer-free AI mental image for one match update.
 *
 * mentalImage.players are copied by MentalImage::TakeSnapshot().
 * livePlayers are the current PlayerBase/Humanoid values used by
 * MentalImage::GetPlayerImage() to limit stale position/movement deviation.
 * mentalImage.ballPredictions are the copied Ball prediction array.
 * liveBallPredictions are Ball::Predict(t) values used by GetBallPrediction()
 * to limit stale ball prediction deviation.
 */
export function createLeagueSoccerMentalImageSnapshot(input) {
  if (!input || typeof input !== "object") throw new TypeError("input is required");
  const {
    tick, actualTimeMs, reactionTimeMs, mentalImage, livePlayers,
    liveBallPredictions, selectedPlayer
  } = input;
  integer(tick, "tick");
  integer(actualTimeMs, "actualTimeMs");
  integer(reactionTimeMs, "reactionTimeMs");
  if (reactionTimeMs % 10 !== 0) throw new RangeError("reactionTimeMs must use 10 ms ticks");
  if (reactionTimeMs > LEAGUE_SOCCER_MENTAL_IMAGE_HISTORY_MS) {
    throw new RangeError("reactionTimeMs exceeds the 290 ms MentalImage history window");
  }
  if (!mentalImage || typeof mentalImage !== "object") throw new TypeError("mentalImage is required");
  integer(mentalImage.snapshotTick, "mentalImage.snapshotTick");
  if (mentalImage.snapshotTick > tick) throw new RangeError("mentalImage snapshot cannot be from a future tick");
  if (tick - mentalImage.snapshotTick !== reactionTimeMs / LEAGUE_SOCCER_MENTAL_IMAGE_SAMPLE_MS) {
    throw new RangeError("mentalImage snapshot age must match reactionTimeMs in 10 ms ticks");
  }
  if (!Array.isArray(mentalImage.players) || mentalImage.players.length > 22) {
    throw new RangeError("mentalImage.players must contain at most 22 active players");
  }
  if (!Array.isArray(livePlayers) || livePlayers.length !== mentalImage.players.length) {
    throw new RangeError("livePlayers must match the MentalImage player set");
  }
  const mentalById = new Map();
  for (let i = 0; i < mentalImage.players.length; i++) {
    const p = normalizePlayerImage(mentalImage.players[i], i);
    const key = p.teamId + ":" + p.playerId;
    if (mentalById.has(key)) throw new RangeError("duplicate MentalImage player " + key);
    mentalById.set(key, p);
  }
  const liveById = new Map();
  for (let i = 0; i < livePlayers.length; i++) {
    const p = livePlayers[i];
    if (!p || (p.teamId !== 0 && p.teamId !== 1)) throw new TypeError("livePlayers[" + i + "] identity is invalid");
    const key = p.teamId + ":" + integer(p.playerId, "livePlayer.playerId");
    if (liveById.has(key)) throw new RangeError("duplicate live player " + key);
    liveById.set(key, {
      position: vector(p.position, "livePlayer.position"),
      movement: vector(p.movement, "livePlayer.movement")
    });
  }
  if (liveById.size !== mentalById.size || [...mentalById.keys()].some(k => !liveById.has(k))) {
    throw new RangeError("livePlayers identities must exactly match MentalImage players");
  }

  const players = [];
  for (const [key, mental] of mentalById) {
    const live = liveById.get(key);
    const extrapolated = Object.freeze(mental.position.map((v, i) =>
      f(v + f(mental.movement[i] * f(reactionTimeMs * 0.001)))));
    const position = enforceMaximumDeviation(extrapolated, live.position, 2.5);
    const movement = enforceMaximumDeviation(mental.movement, live.movement, LEAGUE_SOCCER_WALK_VELOCITY);
    players.push(Object.freeze({
      teamId: mental.teamId, playerId: mental.playerId, side: mental.side,
      position, directionVec: mental.directionVec, bodyDirectionVec: mental.bodyDirectionVec,
      velocity: mental.velocity, movement,
      formationEntry: mental.formationEntry,
      dynamicFormationEntry: mental.dynamicFormationEntry
    }));
  }

  const staleBall = normalizePredictions(mentalImage.ballPredictions, "mentalImage.ballPredictions");
  const currentBall = normalizePredictions(liveBallPredictions, "liveBallPredictions");
  const offset = Math.round(reactionTimeMs / 10);
  const ballPredictions = currentBall.map((real, i) => {
    const stale = staleBall[Math.min(staleBall.length - 1, i + offset)];
    return enforceMaximumDeviation(stale, real, LEAGUE_SOCCER_MENTAL_IMAGE_MAX_DEVIATION_M);
  });

  if (!selectedPlayer || (selectedPlayer.teamId !== 0 && selectedPlayer.teamId !== 1)) {
    throw new TypeError("selectedPlayer identity is required");
  }
  const selectedKey = selectedPlayer.teamId + ":" + integer(selectedPlayer.playerId, "selectedPlayer.playerId");
  const selected = players.find(p => p.teamId + ":" + p.playerId === selectedKey);
  if (!selected) throw new RangeError("selectedPlayer is not present in the active MentalImage");

  return Object.freeze({
    schemaVersion: LEAGUE_SOCCER_MENTAL_IMAGE_SCHEMA_VERSION,
    tick, actualTimeMs, reactionTimeMs,
    mentalImageSnapshotTick: mentalImage.snapshotTick,
    players: Object.freeze(players),
    ballPredictions: Object.freeze(ballPredictions),
    selectedPlayer: selected
  });
}
