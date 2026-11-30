import test from 'node:test';
import assert from 'node:assert/strict';
import { MatchClock, MATCH_PHASE, matchMinuteText, stoppageMinutes } from './match-clock.mjs';

test('formats regular and stoppage-time minutes', () => {
  assert.equal(matchMinuteText(22 * 60000, 45), "23'");
  assert.equal(matchMinuteText(46 * 60000, 45), "45+2'");
});

test('calculates and clamps announced stoppage time', () => {
  assert.equal(stoppageMinutes(0, 0, 45), 1);
  assert.equal(stoppageMinutes(2, 3, 90), 5);
  assert.equal(stoppageMinutes(5, 8, 105), 2);
});

test('first half transitions to half-time and retains elapsed time', () => {
  const clock = new MatchClock({ halfDurationMs: 1000 });
  clock.startMatch();
  assert.equal(clock.tick(1000), false);
  assert.equal(clock.phase, MATCH_PHASE.HALF_TIME);
  assert.equal(clock.totalElapsedMs(), 1000);
  clock.startSecondHalf();
  assert.equal(clock.phase, MATCH_PHASE.SECOND_HALF);
  assert.equal(clock.totalElapsedMs(), 1000);
});

test('stoppage time extends the period target', () => {
  const clock = new MatchClock({ halfDurationMs: 1000 });
  clock.startMatch();
  clock.setStoppageTime(200);
  assert.equal(clock.tick(1000), false);
  assert.equal(clock.phase, MATCH_PHASE.FIRST_HALF);
  assert.equal(clock.tick(200), false);
  assert.equal(clock.phase, MATCH_PHASE.HALF_TIME);
  assert.equal(clock.totalElapsedMs(), 1200);
});

test('full-time ends a decided match and extra time can be started for a tie', () => {
  const clock = new MatchClock({ halfDurationMs: 100, extraTimePeriodDurationMs: 50, allowExtraTime: true });
  clock.startMatch();
  clock.addGoal(0);
  clock.tick(100);
  clock.startSecondHalf();
  assert.equal(clock.tick(100), true);
  assert.equal(clock.phase, MATCH_PHASE.FULL_TIME);

  const tied = new MatchClock({ halfDurationMs: 100, extraTimePeriodDurationMs: 50, allowExtraTime: true, allowPenalties: true });
  tied.startMatch(); tied.tick(100); tied.startSecondHalf();
  assert.equal(tied.tick(100), false);
  tied.startExtraTime();
  assert.equal(tied.phase, MATCH_PHASE.FIRST_EXTRA_TIME);
});

test('extra-time periods transition to break then penalties when tied', () => {
  const clock = new MatchClock({ halfDurationMs: 10, extraTimePeriodDurationMs: 5, allowExtraTime: true, allowPenalties: true });
  clock.startMatch(); clock.tick(10); clock.startSecondHalf(); clock.tick(10); clock.startExtraTime();
  clock.tick(5);
  assert.equal(clock.phase, MATCH_PHASE.EXTRA_TIME_BREAK);
  clock.startSecondExtraTime();
  assert.equal(clock.tick(5), false);
  assert.equal(clock.phase, MATCH_PHASE.PENALTIES);
});

test('penalties cannot conclude while tied, then conclude after a difference', () => {
  const clock = new MatchClock({ halfDurationMs: 10, allowPenalties: true });
  clock.startMatch(); clock.tick(10); clock.startSecondHalf(); clock.tick(10);
  clock.startPenalties();
  clock.addPenaltyGoal(0); clock.addPenaltyGoal(1); clock.concludePenalties();
  assert.equal(clock.phase, MATCH_PHASE.PENALTIES);
  clock.addPenaltyGoal(0); clock.concludePenalties();
  assert.equal(clock.phase, MATCH_PHASE.FINAL);
});

test('goals only count in live periods and invalid deltas are rejected', () => {
  const clock = new MatchClock({ halfDurationMs: 10 });
  clock.addGoal(0); assert.deepEqual(clock.goals, [0, 0]);
  clock.startMatch(); clock.addGoal(1); assert.deepEqual(clock.goals, [0, 1]);
  assert.throws(() => clock.tick(-1), RangeError);
});
