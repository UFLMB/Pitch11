const assert = require("node:assert/strict");
const createModule = require(process.argv[2]);

(async () => {
  const Module = await createModule();
  const create = Module.cwrap("league_soccer_match_clock_create", "number", []);
  const destroy = Module.cwrap("league_soccer_match_clock_destroy", null, ["number"]);
  const setRules = Module.cwrap("league_soccer_match_clock_set_rules", null, ["number", "number", "number"]);
  const phase = Module.cwrap("league_soccer_match_clock_phase", "number", ["number"]);
  const period = Module.cwrap("league_soccer_match_clock_period_ms", "number", ["number"]);
  const total = Module.cwrap("league_soccer_match_clock_total_ms", "number", ["number"]);
  const goal = Module.cwrap("league_soccer_match_clock_goal", "number", ["number", "number"]);
  const penaltyGoal = Module.cwrap("league_soccer_match_clock_penalty_goal", "number", ["number", "number"]);
  const goals = Module.cwrap("league_soccer_match_clock_goals", "number", ["number", "number"]);
  const penaltyGoals = Module.cwrap("league_soccer_match_clock_penalty_goals", "number", ["number", "number"]);
  const stoppage = Module.cwrap("league_soccer_match_clock_set_stoppage", null, ["number", "number"]);
  const start = Module.cwrap("league_soccer_match_clock_start", null, ["number"]);
  const second = Module.cwrap("league_soccer_match_clock_start_second_half", null, ["number"]);
  const extra = Module.cwrap("league_soccer_match_clock_start_extra_time", null, ["number"]);
  const secondExtra = Module.cwrap("league_soccer_match_clock_start_second_extra_time", null, ["number"]);
  const concludePens = Module.cwrap("league_soccer_match_clock_conclude_penalties", null, ["number"]);
  const tick = Module.cwrap("league_soccer_match_clock_tick", "number", ["number", "number"]);
  const added = Module.cwrap("league_soccer_match_clock_stoppage_minutes", "number", ["number", "number", "number"]);

  const h = create();
  assert.ok(h);
  try {
    assert.equal(phase(h), 0); // pre-match
    assert.equal(tick(h, 10000), 0);
    assert.equal(period(h), 0);
    setRules(h, 1, 1);
    start(h);
    assert.equal(phase(h), 1); // first half
    assert.equal(goal(h, 0), 0);
    assert.equal(goals(h, 0), 1);
    stoppage(h, 120000);
    assert.equal(tick(h, 2700000), 0);
    assert.equal(period(h), 2700000);
    assert.equal(tick(h, 120000), 0);
    assert.equal(phase(h), 2); // half-time
    second(h);
    assert.equal(goal(h, 1), 0);
    assert.equal(tick(h, 2700000), 0);
    assert.equal(phase(h), 4); // full-time, tied
    extra(h);
    assert.equal(phase(h), 5); // first extra time
    assert.equal(tick(h, 900000), 0);
    assert.equal(phase(h), 6); // extra-time break
    secondExtra(h);
    assert.equal(tick(h, 900000), 0);
    assert.equal(phase(h), 8); // penalties
    assert.equal(penaltyGoal(h, 0), 0);
    concludePens(h);
    assert.equal(phase(h), 9); // final
    assert.equal(penaltyGoals(h, 0), 1);
    assert.equal(total(h), 7320000); // includes the 2-minute first-half allowance
    assert.equal(added(0, 0, 45), 1);
    assert.equal(added(50, 50, 90), 5);
    assert.equal(added(50, 50, 105), 2);
    console.log("UPSTREAM_MATCH_CLOCK_WASM_SMOKE_PASS");
  } finally { destroy(h); }
})().catch(error => { console.error(error); process.exitCode = 1; });
