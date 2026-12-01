/**
 * Browser adapter for the pinned League-Soccer MatchClock WebAssembly C ABI.
 * The native MatchClock owns period transitions, stoppage time, score and
 * match completion. This module only validates inputs and exposes snapshots.
 */
export const LEAGUE_MATCH_PHASES = Object.freeze([
  "preMatch", "firstHalf", "halfTime", "secondHalf", "fullTime",
  "firstExtraTime", "extraTimeBreak", "secondExtraTime", "penalties", "final"
]);

const PHASE_NAMES = LEAGUE_MATCH_PHASES;
const UINT32_MAX = 0xffffffff;

function integerInRange(value, label, max = UINT32_MAX) {
  if (!Number.isInteger(value) || value < 0 || value > max) {
    throw new RangeError(`${label} must be an integer between 0 and ${max}`);
  }
  return value;
}

function teamIndex(value) {
  if (value !== 0 && value !== 1) throw new RangeError("team must be 0 or 1");
  return value;
}

export function createLeagueSoccerMatchClockBridge(Module) {
  if (!Module || typeof Module.cwrap !== "function") {
    throw new TypeError("An initialized League-Soccer MatchClock WASM module is required");
  }

  const call = (name, result, args) => Module.cwrap(name, result, args);
  const api = {
    create: call("league_soccer_match_clock_create", "number", []),
    destroy: call("league_soccer_match_clock_destroy", null, ["number"]),
    setRules: call("league_soccer_match_clock_set_rules", null, ["number", "number", "number"]),
    phase: call("league_soccer_match_clock_phase", "number", ["number"]),
    period: call("league_soccer_match_clock_period_ms", "number", ["number"]),
    total: call("league_soccer_match_clock_total_ms", "number", ["number"]),
    goal: call("league_soccer_match_clock_goal", "number", ["number", "number"]),
    penaltyGoal: call("league_soccer_match_clock_penalty_goal", "number", ["number", "number"]),
    goals: call("league_soccer_match_clock_goals", "number", ["number", "number"]),
    penaltyGoals: call("league_soccer_match_clock_penalty_goals", "number", ["number", "number"]),
    stoppage: call("league_soccer_match_clock_set_stoppage", null, ["number", "number"]),
    start: call("league_soccer_match_clock_start", null, ["number"]),
    second: call("league_soccer_match_clock_start_second_half", null, ["number"]),
    extra: call("league_soccer_match_clock_start_extra_time", null, ["number"]),
    secondExtra: call("league_soccer_match_clock_start_second_extra_time", null, ["number"]),
    penalties: call("league_soccer_match_clock_start_penalties", null, ["number"]),
    concludePenalties: call("league_soccer_match_clock_conclude_penalties", null, ["number"]),
    tick: call("league_soccer_match_clock_tick", "number", ["number", "number"]),
    stoppageMinutes: call("league_soccer_match_clock_stoppage_minutes", "number", ["number", "number", "number"])
  };

  const handle = api.create();
  if (!handle) throw new Error("Unable to create the upstream League-Soccer MatchClock");
  let disposed = false;

  function liveHandle() {
    if (disposed) throw new Error("League-Soccer MatchClock bridge has been disposed");
    return handle;
  }

  function snapshot() {
    const h = liveHandle();
    const phaseId = api.phase(h);
    if (!Number.isInteger(phaseId) || phaseId < 0 || phaseId >= PHASE_NAMES.length) {
      throw new Error(`Upstream MatchClock returned unknown phase id: ${phaseId}`);
    }
    return Object.freeze({
      phase: PHASE_NAMES[phaseId],
      phaseId,
      periodElapsedMs: api.period(h),
      totalElapsedMs: api.total(h),
      score: Object.freeze([api.goals(h, 0), api.goals(h, 1)]),
      penaltyScore: Object.freeze([api.penaltyGoals(h, 0), api.penaltyGoals(h, 1)])
    });
  }

  return Object.freeze({
    setRules({ allowExtraTime = false, allowPenalties = false } = {}) {
      if (typeof allowExtraTime !== "boolean" || typeof allowPenalties !== "boolean") {
        throw new TypeError("Match rules must be boolean values");
      }
      api.setRules(liveHandle(), Number(allowExtraTime), Number(allowPenalties));
      return snapshot();
    },
    start() { api.start(liveHandle()); return snapshot(); },
    startSecondHalf() { api.second(liveHandle()); return snapshot(); },
    startExtraTime() { api.extra(liveHandle()); return snapshot(); },
    startSecondExtraTime() { api.secondExtra(liveHandle()); return snapshot(); },
    startPenalties() { api.penalties(liveHandle()); return snapshot(); },
    concludePenalties() { api.concludePenalties(liveHandle()); return snapshot(); },
    setStoppageTime(milliseconds) {
      api.stoppage(liveHandle(), integerInRange(milliseconds, "stoppage time"));
      return snapshot();
    },
    addGoal(team) {
      const result = api.goal(liveHandle(), teamIndex(team));
      if (result !== 0) throw new Error(`Upstream MatchClock rejected goal: ${result}`);
      return snapshot();
    },
    addPenaltyGoal(team) {
      const result = api.penaltyGoal(liveHandle(), teamIndex(team));
      if (result !== 0) throw new Error(`Upstream MatchClock rejected penalty goal: ${result}`);
      return snapshot();
    },
    tick(deltaMs) {
      const result = api.tick(liveHandle(), integerInRange(deltaMs, "deltaMs"));
      if (result !== 0 && result !== 1) throw new Error(`Upstream MatchClock tick failed: ${result}`);
      return Object.freeze({ ended: result === 1, snapshot: snapshot() });
    },
    getSnapshot: snapshot,
    getStoppageMinutes(goals, cards, periodEndMinute) {
      return api.stoppageMinutes(
        integerInRange(goals, "goals"),
        integerInRange(cards, "cards"),
        integerInRange(periodEndMinute, "periodEndMinute")
      );
    },
    dispose() {
      if (disposed) return;
      api.destroy(handle);
      disposed = true;
    }
  });
}
