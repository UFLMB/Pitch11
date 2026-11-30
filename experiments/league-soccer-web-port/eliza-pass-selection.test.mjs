import test from "node:test";
import assert from "node:assert/strict";
import { getElizaPassSelection } from "./eliza-pass-selection.mjs";

const base = {
  carrierId: "carrier",
  roleMindset: 0.5,
  possessionDurationMs: 1000,
  oneTouchDifficulty: 0,
  self: { forwardSpaceRating: 0.2, spaceRating: 0.25, forwardRating: 0.2 },
  teammates: []
};
const mate = (id, situation, passingOdds = { short: 0.9, long: 0.6, high: 0.2 }) =>
  ({ id, situation, passingOdds });

test("selects a progressive teammate with the best qualifying pass type", () => {
  const result = getElizaPassSelection({ ...base, teammates: [
    mate("advanced", { forwardSpaceRating: 0.9, spaceRating: 0.8, forwardRating: 0.8 },
      { short: 0.55, long: 0.82, high: 0.4 })
  ] });
  assert.equal(result.selected, true);
  assert.equal(result.candidate.playerId, "advanced");
  assert.equal(result.candidate.passType, "long");
});

test("rejects candidates without tactical progress or support value", () => {
  const result = getElizaPassSelection({ ...base, self: {
    forwardSpaceRating: 0.8, spaceRating: 0.8, forwardRating: 0.8
  }, teammates: [mate("back", { forwardSpaceRating: 0.1, spaceRating: 0.2, forwardRating: 0.1 })] });
  assert.equal(result.selected, false);
  assert.equal(result.candidate, null);
});

test("allows a safe support pass when possession retention is needed", () => {
  const result = getElizaPassSelection({ ...base, self: {
    forwardSpaceRating: 0.4, spaceRating: 0.2, forwardRating: 0.4
  }, teammates: [mate("support", { forwardSpaceRating: 0.35, spaceRating: 0.7, forwardRating: 0.4 })] });
  assert.equal(result.selected, true);
  assert.equal(result.candidate.playerId, "support");
  assert.ok(result.candidate.supportRating > 0);
});

test("applies goalkeeper tactical penalty and does not select the carrier", () => {
  const result = getElizaPassSelection({ ...base, teammates: [
    mate("carrier", { forwardSpaceRating: 1, spaceRating: 1, forwardRating: 1 }),
    { ...mate("keeper", { forwardSpaceRating: 0.9, spaceRating: 0.9, forwardRating: 0.9 }), goalkeeper: true }
  ] });
  assert.equal(result.candidate?.playerId, "keeper");
  assert.ok(result.candidate.tacticalRating < 0.9);
});

test("rejects invalid snapshots and out-of-range passing odds", () => {
  assert.throws(() => getElizaPassSelection({ ...base, roleMindset: 2 }), RangeError);
  assert.throws(() => getElizaPassSelection({ ...base, teammates: [mate("x",
    { forwardSpaceRating: 1, spaceRating: 1, forwardRating: 1 }, { short: 2, long: 0, high: 0 })] }), RangeError);
});
