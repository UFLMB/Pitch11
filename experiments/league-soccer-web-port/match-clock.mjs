// Port of League-Soccer / GameplayFootball src/onthepitch/matchclock.hpp
// Copyright 2019 Google LLC & Bastiaan Konings; Apache-2.0.
// See ../../LICENSES/Apache-2.0.txt. Period durations are configurable for
// short test matches; defaults match the upstream 45' + 15' rules.

export const MATCH_PHASE = Object.freeze({
  PRE_MATCH: "preMatch",
  FIRST_HALF: "firstHalf",
  HALF_TIME: "halfTime",
  SECOND_HALF: "secondHalf",
  FULL_TIME: "fullTime",
  FIRST_EXTRA_TIME: "firstExtraTime",
  EXTRA_TIME_BREAK: "extraTimeBreak",
  SECOND_EXTRA_TIME: "secondExtraTime",
  PENALTIES: "penalties",
  FINAL: "final",
});

export const HALF_DURATION_MS = 45 * 60 * 1000;
export const EXTRA_TIME_PERIOD_DURATION_MS = 15 * 60 * 1000;

export function matchMinuteText(matchTimeMs, periodEndMinute) {
  const minute = Math.floor(matchTimeMs / 60000) + 1;
  return minute > periodEndMinute
    ? `${periodEndMinute}+${minute - periodEndMinute}'`
    : `${minute}'`;
}

export function stoppageMinutes(goals, cards, periodEndMinute) {
  const extraTime = periodEndMinute > 90;
  const minutes = 1 + goals + Math.floor((cards + 1) / 2) + (periodEndMinute === 90 ? 1 : 0);
  return Math.max(1, Math.min(minutes, extraTime ? 2 : 5));
}

const livePhases = new Set([
  MATCH_PHASE.FIRST_HALF,
  MATCH_PHASE.SECOND_HALF,
  MATCH_PHASE.FIRST_EXTRA_TIME,
  MATCH_PHASE.SECOND_EXTRA_TIME,
]);
const safeAdd = (a, b) => Math.min(Number.MAX_SAFE_INTEGER, a + b);

export class MatchClock {
  constructor(options = {}) {
    this.phase = MATCH_PHASE.PRE_MATCH;
    this.halfTimeMs = 0;
    this.stoppageTimeMs = 0;
    this.goals = [0, 0];
    this.penaltyGoals = [0, 0];
    this.allowExtraTime = !!options.allowExtraTime;
    this.allowPenalties = !!options.allowPenalties;
    this.halfDurationMs = options.halfDurationMs ?? HALF_DURATION_MS;
    this.extraTimePeriodDurationMs = options.extraTimePeriodDurationMs ?? EXTRA_TIME_PERIOD_DURATION_MS;
    if (!Number.isFinite(this.halfDurationMs) || this.halfDurationMs <= 0 ||
        !Number.isFinite(this.extraTimePeriodDurationMs) || this.extraTimePeriodDurationMs <= 0) {
      throw new RangeError("Period durations must be finite positive milliseconds");
    }
    this.completedTimeMs = 0;
  }

  startMatch() {
    if (this.phase === MATCH_PHASE.PRE_MATCH) this.beginPeriod(MATCH_PHASE.FIRST_HALF);
  }

  startSecondHalf() {
    if (this.phase === MATCH_PHASE.HALF_TIME) this.beginPeriod(MATCH_PHASE.SECOND_HALF);
  }

  startExtraTime() {
    if (this.phase === MATCH_PHASE.FULL_TIME && this.allowExtraTime && this.isTied()) {
      this.beginPeriod(MATCH_PHASE.FIRST_EXTRA_TIME);
    }
  }

  startSecondExtraTime() {
    if (this.phase === MATCH_PHASE.EXTRA_TIME_BREAK) this.beginPeriod(MATCH_PHASE.SECOND_EXTRA_TIME);
  }

  startPenalties() {
    if (this.phase === MATCH_PHASE.FULL_TIME && this.allowPenalties &&
        !this.allowExtraTime && this.isTied()) {
      this.phase = MATCH_PHASE.PENALTIES;
    }
  }

  addGoal(teamId) {
    if (livePhases.has(this.phase) && (teamId === 0 || teamId === 1)) this.goals[teamId]++;
  }

  addPenaltyGoal(teamId) {
    if (this.phase === MATCH_PHASE.PENALTIES && (teamId === 0 || teamId === 1)) {
      this.penaltyGoals[teamId]++;
    }
  }

  concludePenalties() {
    if (this.phase === MATCH_PHASE.PENALTIES && !this.isPenaltyTied()) this.phase = MATCH_PHASE.FINAL;
  }

  isTied() { return this.goals[0] === this.goals[1]; }
  isPenaltyTied() { return this.penaltyGoals[0] === this.penaltyGoals[1]; }

  setStoppageTime(stoppageMs) {
    if (!Number.isFinite(stoppageMs) || stoppageMs < 0) {
      throw new RangeError("Stoppage time must be non-negative milliseconds");
    }
    this.stoppageTimeMs = stoppageMs;
  }

  tick(deltaMs) {
    if (!livePhases.has(this.phase)) return false;
    if (!Number.isFinite(deltaMs) || deltaMs < 0) {
      throw new RangeError("deltaMs must be finite and non-negative");
    }
    const periodDuration = this.phase === MATCH_PHASE.FIRST_EXTRA_TIME ||
      this.phase === MATCH_PHASE.SECOND_EXTRA_TIME
      ? this.extraTimePeriodDurationMs
      : this.halfDurationMs;
    const targetDuration = safeAdd(periodDuration, this.stoppageTimeMs);
    if (this.halfTimeMs < targetDuration) {
      this.halfTimeMs += Math.min(deltaMs, targetDuration - this.halfTimeMs);
    }

    if (this.halfTimeMs >= targetDuration) {
      if (this.phase === MATCH_PHASE.FIRST_HALF) {
        this.phase = MATCH_PHASE.HALF_TIME;
        this.stoppageTimeMs = 0;
      } else if (this.phase === MATCH_PHASE.SECOND_HALF) {
        this.phase = MATCH_PHASE.FULL_TIME;
        this.stoppageTimeMs = 0;
        return !this.isTied() || (!this.allowExtraTime && !this.allowPenalties);
      } else if (this.phase === MATCH_PHASE.FIRST_EXTRA_TIME) {
        this.phase = MATCH_PHASE.EXTRA_TIME_BREAK;
        this.stoppageTimeMs = 0;
      } else if (this.phase === MATCH_PHASE.SECOND_EXTRA_TIME) {
        this.phase = this.allowPenalties && this.isTied() ? MATCH_PHASE.PENALTIES : MATCH_PHASE.FINAL;
        this.stoppageTimeMs = 0;
        return this.phase === MATCH_PHASE.FINAL;
      }
    }
    return false;
  }

  totalElapsedMs() { return safeAdd(this.completedTimeMs, this.halfTimeMs); }

  beginPeriod(nextPhase) {
    this.completedTimeMs = this.totalElapsedMs();
    this.halfTimeMs = 0;
    this.stoppageTimeMs = 0;
    this.phase = nextPhase;
  }
}
