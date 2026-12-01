#include "onthepitch/matchclock.hpp"

int main() {
  // A pre-match clock must not advance before the first kickoff.
  MatchClock regular;
  if (regular.tick(10000)) return 1;
  if (regular.halfTime_ms != 0 || regular.phase != e_MatchPhaseSimple_PreMatch) return 2;

  regular.startMatch();
  if (regular.phase != e_MatchPhaseSimple_1stHalf) return 3;
  regular.addGoal(0);
  regular.setStoppageTime(120000);
  if (regular.tick(kHalfDuration_ms)) return 4;
  if (regular.phase != e_MatchPhaseSimple_1stHalf ||
      regular.halfTime_ms != kHalfDuration_ms) return 5;
  if (regular.tick(120000)) return 6;
  if (regular.phase != e_MatchPhaseSimple_HalfTime ||
      regular.stoppageTime_ms != 0) return 7;

  regular.startSecondHalf();
  regular.addGoal(1);
  if (!regular.tick(kHalfDuration_ms)) return 8;
  if (regular.phase != e_MatchPhaseSimple_FullTime || !regular.isTied()) return 9;

  // A tied match with extra time enabled must not conclude at 90 minutes.
  MatchClock extra;
  extra.allowExtraTime = true;
  extra.allowPenalties = true;
  extra.startMatch();
  if (extra.tick(kHalfDuration_ms)) return 10;
  extra.startSecondHalf();
  if (extra.tick(kHalfDuration_ms)) return 11;
  if (extra.phase != e_MatchPhaseSimple_FullTime) return 12;
  extra.startExtraTime();
  if (extra.phase != e_MatchPhaseSimple_1stExtraTime) return 13;
  if (extra.tick(kExtraTimeHalfDuration_ms)) return 14;
  if (extra.phase != e_MatchPhaseSimple_ExtraTimeBreak) return 15;
  extra.startSecondExtraTime();
  if (extra.tick(kExtraTimeHalfDuration_ms)) return 16;
  if (extra.phase != e_MatchPhaseSimple_Penalties) return 17;

  extra.addPenaltyGoal(0);
  extra.concludePenalties();
  if (extra.phase != e_MatchPhaseSimple_Final) return 18;
  if (extra.totalElapsed_ms() !=
      2 * kHalfDuration_ms + 2 * kExtraTimeHalfDuration_ms) return 19;

  // Stoppage-time helpers are bounded by the period type.
  if (StoppageMinutes(0, 0, 45) != 1) return 20;
  if (StoppageMinutes(20, 20, 90) != 5) return 21;
  if (StoppageMinutes(20, 20, 105) != 2) return 22;
  if (MatchMinuteText(46UL * 60000UL, 45) != "45+2'") return 23;

  return 0;
}
