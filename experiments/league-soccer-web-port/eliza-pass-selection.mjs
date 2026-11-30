// Copyright 2019 Google LLC & Bastiaan Konings
// Licensed under the Apache License, Version 2.0.
// Derived from pinned League-Soccer src/onthepitch/player/controller/elizacontroller.cpp
// (GetOnTheBallCommands) and src/onthepitch/aitactics.hpp.
// Pure DTO boundary: no Match/Team/Player pointers, command emission, or random source.

const f = Math.fround;
const clamp01 = value => Math.max(0, Math.min(1, f(value)));
const finite = (value, name) => {
  if (!Number.isFinite(value)) throw new TypeError(name + " must be finite");
};
const rating = (situation, name) => {
  if (!situation || typeof situation !== "object") throw new TypeError(name + " is required");
  for (const key of ["forwardSpaceRating", "spaceRating", "forwardRating"]) {
    finite(situation[key], name + "." + key);
  }
  return situation;
};

export function getElizaPassSelection(input) {
  if (!input || typeof input !== "object") throw new TypeError("input is required");
  const mindset = input.roleMindset;
  finite(mindset, "roleMindset");
  if (mindset < 0 || mindset > 1) throw new RangeError("roleMindset must be in [0,1]");
  finite(input.possessionDurationMs, "possessionDurationMs");
  if (input.possessionDurationMs < 0) throw new RangeError("possessionDurationMs must be >= 0");
  finite(input.oneTouchDifficulty, "oneTouchDifficulty");

  const self = rating(input.self, "self");
  if (!Array.isArray(input.teammates)) throw new TypeError("teammates must be an array");
  const longPossession = f(Math.pow(clamp01(input.possessionDurationMs / 5000), 2));
  const forwardSpaceWeight = f(0.4);
  const spaceWeight = f(0.3);
  const forwardWeight = f(2.0 + mindset * 5.0);
  const totalWeight1 = f(forwardSpaceWeight + spaceWeight + forwardWeight);
  const tactical = situation => f(f(f(situation.forwardSpaceRating * forwardSpaceWeight) +
    f(situation.spaceRating * spaceWeight)) + f(situation.forwardRating * forwardWeight)) / totalWeight1;
  const selfRating = tactical(self);
  const improvementThreshold = f(0.06 * (1 - mindset));
  const tacticalDiffWeight = f(1 + Math.pow(mindset, 2) * 10);
  const passWeight = f(1);
  const passMinimum = f(0.2 * (1 - mindset) - longPossession * 0.1);
  const totalWeight2 = f(tacticalDiffWeight + passWeight);
  const passThreshold = f(0.12 - longPossession * 0.06);
  let best = null;
  let bestTotalRating = 0;

  for (const mate of input.teammates) {
    if (!mate || typeof mate.id !== "string" || !mate.id) throw new TypeError("each teammate needs a string id");
    if (mate.id === input.carrierId) continue;
    const mateSit = rating(mate.situation, "teammate.situation");
    const mateTactical = f(tactical(mateSit) * (mate.goalkeeper ? 0.7 : 1));
    const progressive = mateTactical > selfRating + improvementThreshold;
    const retentionNeed = Math.max(1 - clamp01(self.spaceRating), longPossession);
    const support = retentionNeed >= 0.55 &&
      clamp01(mateSit.spaceRating) >= clamp01(self.spaceRating) + 0.12 &&
      mateTactical >= selfRating - 0.15;
    if (!progressive && !support) continue;

    const tacticalDiff = Math.max(f(mateTactical - selfRating), 0);
    const spaceGain = clamp01((mateSit.spaceRating - self.spaceRating) / 0.4);
    const supportBonus = support ? f(spaceGain * retentionNeed * 0.35) : 0;
    const odds = mate.passingOdds;
    if (!odds || typeof odds !== "object") throw new TypeError("passingOdds required for considered teammate");
    for (const key of ["short", "long", "high"]) {
      finite(odds[key], "passingOdds." + key);
      if (odds[key] < 0 || odds[key] > 1) throw new RangeError("passing odds must be in [0,1]");
    }
    let passType = "short";
    if (odds.long > odds.short && odds.long >= odds.high) passType = "long";
    else if (odds.high > odds.short && odds.high > odds.long) passType = "high";
    const passRating = f(odds[passType]);
    const total = f(f(f(tacticalDiff * tacticalDiffWeight) + f(passRating * passWeight) +
      supportBonus - input.oneTouchDifficulty) / totalWeight2);
    if (total > bestTotalRating && total > passThreshold && passRating > passMinimum) {
      bestTotalRating = total;
      best = { playerId: mate.id, passType, tacticalRating: mateTactical,
        tacticalDiffRating: tacticalDiff, passRating, supportRating: supportBonus,
        totalRating: total };
    }
  }

  return Object.freeze({
    selected: best !== null,
    candidate: best ? Object.freeze(best) : null,
    passThreshold,
    passMinimum,
    selfTacticalRating: selfRating,
    longPossessionFactor: longPossession
  });
}
