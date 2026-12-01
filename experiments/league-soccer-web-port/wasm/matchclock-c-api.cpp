// C ABI for the pinned upstream MatchClock. No browser-owned clock logic.
#include <cstdint>
#include "onthepitch/matchclock.hpp"

extern "C" {
void* league_soccer_match_clock_create() { return new MatchClock(); }
void league_soccer_match_clock_destroy(void* handle) { delete static_cast<MatchClock*>(handle); }
void league_soccer_match_clock_set_rules(void* handle, int extra, int penalties) {
  if (!handle) return;
  auto* c = static_cast<MatchClock*>(handle);
  c->allowExtraTime = extra != 0;
  c->allowPenalties = penalties != 0;
}
int league_soccer_match_clock_phase(void* h) {
  return h ? static_cast<int>(static_cast<MatchClock*>(h)->phase) : -1;
}
uint32_t league_soccer_match_clock_period_ms(void* h) {
  return h ? static_cast<uint32_t>(static_cast<MatchClock*>(h)->halfTime_ms) : 0;
}
uint32_t league_soccer_match_clock_total_ms(void* h) {
  return h ? static_cast<uint32_t>(static_cast<MatchClock*>(h)->totalElapsed_ms()) : 0;
}
int league_soccer_match_clock_goal(void* h, int team) {
  if (!h || team < 0 || team > 1) return -1;
  static_cast<MatchClock*>(h)->addGoal(team);
  return 0;
}
int league_soccer_match_clock_penalty_goal(void* h, int team) {
  if (!h || team < 0 || team > 1) return -1;
  static_cast<MatchClock*>(h)->addPenaltyGoal(team);
  return 0;
}
int league_soccer_match_clock_goals(void* h, int team) {
  if (!h || team < 0 || team > 1) return -1;
  return static_cast<MatchClock*>(h)->goals[team];
}
int league_soccer_match_clock_penalty_goals(void* h, int team) {
  if (!h || team < 0 || team > 1) return -1;
  return static_cast<MatchClock*>(h)->penaltyGoals[team];
}
void league_soccer_match_clock_set_stoppage(void* h, uint32_t ms) {
  if (h) static_cast<MatchClock*>(h)->setStoppageTime(ms);
}
void league_soccer_match_clock_start(void* h) { if (h) static_cast<MatchClock*>(h)->startMatch(); }
void league_soccer_match_clock_start_second_half(void* h) {
  if (h) static_cast<MatchClock*>(h)->startSecondHalf();
}
void league_soccer_match_clock_start_extra_time(void* h) {
  if (h) static_cast<MatchClock*>(h)->startExtraTime();
}
void league_soccer_match_clock_start_second_extra_time(void* h) {
  if (h) static_cast<MatchClock*>(h)->startSecondExtraTime();
}
void league_soccer_match_clock_start_penalties(void* h) {
  if (h) static_cast<MatchClock*>(h)->startPenalties();
}
void league_soccer_match_clock_start_penalties(void* h) {
  if (h) static_cast<MatchClock*>(h)->startPenalties();
}
void league_soccer_match_clock_conclude_penalties(void* h) {
  if (h) static_cast<MatchClock*>(h)->concludePenalties();
}
int league_soccer_match_clock_tick(void* h, uint32_t delta_ms) {
  return h && static_cast<MatchClock*>(h)->tick(delta_ms) ? 1 : 0;
}
int league_soccer_match_clock_stoppage_minutes(int goals, int cards, int period_end) {
  return StoppageMinutes(goals, cards, period_end);
}
}
