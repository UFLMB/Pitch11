import test from "node:test";
import assert from "node:assert/strict";
import {
  createLeagueSoccerMatchClockBridge,
  LEAGUE_MATCH_PHASES
} from "./matchclock-browser-bridge.mjs";

function fakeModule() {
  let destroyed = false;
  const state = {
    phase: 0, period: 0, total: 0, stoppage: 0,
    goals: [0, 0], pens: [0, 0], extra: false, penalties: false
  };
  const methods = {
    league_soccer_match_clock_create: () => 1,
    league_soccer_match_clock_destroy: () => { destroyed = true; },
    league_soccer_match_clock_set_rules: (_h, extra, pens) => {
      state.extra = !!extra; state.penalties = !!pens;
    },
    league_soccer_match_clock_phase: () => state.phase,
    league_soccer_match_clock_period_ms: () => state.period,
    league_soccer_match_clock_total_ms: () => state.total + state.period,
    league_soccer_match_clock_goal: (_h, team) => {
      if (team < 0 || team > 1) return -1;
      if ([1, 3, 5, 7].includes(state.phase)) state.goals[team]++;
      return 0;
    },
    league_soccer_match_clock_penalty_goal: (_h, team) => {
      if (state.phase === 8) state.pens[team]++;
      return 0;
    },
    league_soccer_match_clock_goals: (_h, team) => state.goals[team],
    league_soccer_match_clock_penalty_goals: (_h, team) => state.pens[team],
    league_soccer_match_clock_set_stoppage: (_h, ms) => { state.stoppage = ms; },
    league_soccer_match_clock_start: () => { if (state.phase === 0) state.phase = 1; },
    league_soccer_match_clock_start_second_half: () => { if (state.phase === 2) { state.total += state.period; state.period = 0; state.stoppage = 0; state.phase = 3; } },
    league_soccer_match_clock_start_extra_time: () => { if (state.phase === 4 && state.extra && state.goals[0] === state.goals[1]) { state.total += state.period; state.period = 0; state.phase = 5; } },
    league_soccer_match_clock_start_second_extra_time: () => { if (state.phase === 6) { state.total += state.period; state.period = 0; state.phase = 7; } },
    league_soccer_match_clock_start_penalties: () => { if (state.phase === 4 && state.penalties && !state.extra && state.goals[0] === state.goals[1]) state.phase = 8; },
    league_soccer_match_clock_conclude_penalties: () => { if (state.phase === 8 && state.pens[0] !== state.pens[1]) state.phase = 9; },
    league_soccer_match_clock_tick: (_h, ms) => {
      if (![1, 3, 5, 7].includes(state.phase)) return 0;
      const duration = state.phase >= 5 ? 900000 : 2700000;
      state.period = Math.min(duration + state.stoppage, state.period + ms);
      if (state.period < duration + state.stoppage) return 0;
      if (state.phase === 1) { state.phase = 2; state.stoppage = 0; }
      else if (state.phase === 3) { state.phase = 4; state.stoppage = 0; return state.goals[0] !== state.goals[1] || (!state.extra && !state.penalties) ? 1 : 0; }
      else if (state.phase === 5) { state.phase = 6; state.stoppage = 0; }
      else if (state.phase === 7) { state.phase = state.penalties && state.goals[0] === state.goals[1] ? 8 : 9; state.stoppage = 0; return state.phase === 9 ? 1 : 0; }
      return 0;
    },
    league_soccer_match_clock_stoppage_minutes: (_g, goals, cards, end) => Math.min(end > 90 ? 2 : 5, 1 + goals + Math.floor((cards + 1) / 2) + (end === 90 ? 1 : 0))
  };
  return {
    state,
    get destroyed() { return destroyed; },
    module: { cwrap(name) { assert.ok(methods[name], `missing native export ${name}`); return methods[name]; } }
  };
}

test("maps the native MatchClock phase and score snapshot", () => {
  const fake = fakeModule();
  const clock = createLeagueSoccerMatchClockBridge(fake.module);
  assert.equal(clock.getSnapshot().phase, "preMatch");
  clock.start();
  clock.addGoal(0);
  assert.deepEqual(clock.getSnapshot().score, [1, 0]);
  assert.equal(clock.getSnapshot().phase, "firstHalf");
  clock.dispose();
  assert.equal(fake.destroyed, true);
});

test("drives the upstream period lifecycle through the browser adapter", () => {
  const fake = fakeModule();
  const clock = createLeagueSoccerMatchClockBridge(fake.module);
  clock.setRules({ allowExtraTime: true, allowPenalties: true });
  clock.start();
  clock.setStoppageTime(100);
  assert.equal(clock.tick(2700000).snapshot.phase, "firstHalf");
  assert.equal(clock.tick(100).snapshot.phase, "halfTime");
  clock.startSecondHalf();
  assert.equal(clock.tick(2700000).snapshot.phase, "fullTime");
  clock.startExtraTime();
  assert.equal(clock.getSnapshot().phase, "firstExtraTime");
  assert.equal(clock.tick(900000).snapshot.phase, "extraTimeBreak");
  clock.startSecondExtraTime();
  assert.equal(clock.tick(900000).snapshot.phase, "penalties");
  clock.addPenaltyGoal(0);
  assert.equal(clock.concludePenalties().phase, "final");
  assert.equal(clock.getSnapshot().totalElapsedMs, 7200100);
  clock.dispose();
});

test("exposes explicit penalty start and stoppage-time helper", () => {
  const fake = fakeModule();
  const clock = createLeagueSoccerMatchClockBridge(fake.module);
  clock.setRules({ allowPenalties: true });
  clock.start();
  clock.tick(2700000);
  clock.startSecondHalf();
  clock.tick(2700000);
  assert.equal(clock.startPenalties().phase, "penalties");
  assert.equal(clock.getStoppageMinutes(0, 0, 90), 2);
  clock.dispose();
});

test("validates inputs and rejects use after disposal", () => {
  const fake = fakeModule();
  const clock = createLeagueSoccerMatchClockBridge(fake.module);
  assert.throws(() => clock.addGoal(2), RangeError);
  assert.throws(() => clock.tick(-1), RangeError);
  assert.throws(() => clock.setStoppageTime(1.5), RangeError);
  assert.throws(() => clock.setRules({ allowExtraTime: 1 }), TypeError);
  clock.dispose();
  assert.throws(() => clock.getSnapshot(), /disposed/);
  assert.throws(() => clock.startPenalties(), /disposed/);
});

test("rejects a module without the Emscripten cwrap API", () => {
  assert.throws(() => createLeagueSoccerMatchClockBridge({}), /WASM module/);
  assert.equal(LEAGUE_MATCH_PHASES.length, 10);
});
