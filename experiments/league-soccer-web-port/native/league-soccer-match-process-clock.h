// Exact, scene-independent extraction of the clock portion of pinned
// League-Soccer Match::Process() (match.cpp, SHA 087414cde936c3e26ed0b8c244d9d85425ec5657).
// Keep the 10 ms cadence and double accumulator semantics identical to upstream.
#ifndef PITCH11_LEAGUE_SOCCER_MATCH_PROCESS_CLOCK_H
#define PITCH11_LEAGUE_SOCCER_MATCH_PROCESS_CLOCK_H

#include <cstdint>
#include "onthepitch/matchduration.hpp"

struct LSMatchProcessClockState {
  double match_time_exact_ms = 0.0;
  unsigned long match_time_ms = 0;
  unsigned long actual_time_ms = 0;
};

struct LSMatchProcessClockResult {
  bool tick_applied = false;
  bool match_clock_advanced = false;
};

inline LSMatchProcessClockResult LSAdvanceMatchProcessClock10ms(
    LSMatchProcessClockState& state, bool paused, bool in_play, bool in_set_piece,
    float match_duration_minutes, float match_time_scale) {
  if (paused) return {false, false};

  bool matchClockAdvanced = false;
  if (in_play && !in_set_piece) {
    state.match_time_exact_ms += MatchDurationGameTimeFromRealMilliseconds(
        10.0, match_duration_minutes, match_time_scale);
    // Preserve Match::Process's exact double-to-unsigned-long conversion.
    state.match_time_ms = static_cast<unsigned long>(state.match_time_exact_ms);
    matchClockAdvanced = true;
  }
  state.actual_time_ms += 10;
  return {true, matchClockAdvanced};
}

#endif
