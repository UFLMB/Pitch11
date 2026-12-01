#include "league-soccer-match-process-clock.h"

#include <cmath>
#include <limits>

static int check(bool condition, int code) { return condition ? 0 : code; }

int main() {
  LSMatchProcessClockState state{};

  // Paused Match::Process skips the entire !pause block.
  auto result = LSAdvanceMatchProcessClock10ms(state, true, true, false, 25.0f, 1.0f);
  if (!check(!result.tick_applied && !result.match_clock_advanced &&
             state.actual_time_ms == 0 && state.match_time_ms == 0 &&
             state.match_time_exact_ms == 0.0, 1)) return 1;

  // Actual time advances on every unpaused tick, even before kickoff.
  result = LSAdvanceMatchProcessClock10ms(state, false, false, false, 25.0f, 1.0f);
  if (!check(result.tick_applied && !result.match_clock_advanced &&
             state.actual_time_ms == 10 && state.match_time_ms == 0, 2)) return 2;

  // Set pieces stop game time, but not actual time.
  result = LSAdvanceMatchProcessClock10ms(state, false, true, true, 25.0f, 1.0f);
  if (!check(result.tick_applied && !result.match_clock_advanced &&
             state.actual_time_ms == 20 && state.match_time_ms == 0, 3)) return 3;

  // In-play, non-set-piece ticks use upstream's exact duration helper and
  // retain fractional milliseconds in a double accumulator.
  const float durations[] = {5.0f, 25.0f, 35.0f, 55.0f, 90.0f};
  const float scales[] = {1.0f, 1.25f, 2.0f};
  for (float minutes : durations) {
    for (float scale : scales) {
      LSMatchProcessClockState actual{};
      double referenceExact = 0.0;
      unsigned long referenceMatch = 0;
      unsigned long referenceActual = 0;
      for (int tick = 0; tick < 10000; ++tick) {
        const bool paused = (tick % 97) == 0;
        const bool inPlay = (tick % 5) != 0;
        const bool setPiece = (tick % 11) == 0;
        auto step = LSAdvanceMatchProcessClock10ms(
            actual, paused, inPlay, setPiece, minutes, scale);
        if (!paused) {
          if (inPlay && !setPiece) {
            referenceExact += MatchDurationGameTimeFromRealMilliseconds(10.0, minutes, scale);
            referenceMatch = static_cast<unsigned long>(referenceExact);
          }
          referenceActual += 10;
        }
        if (actual.match_time_exact_ms != referenceExact ||
            actual.match_time_ms != referenceMatch ||
            actual.actual_time_ms != referenceActual) return 4;
        if (step.tick_applied != !paused ||
            step.match_clock_advanced != (!paused && inPlay && !setPiece)) return 5;
      }
    }
  }

  // The upstream helper clamps duration and scale at its own boundaries.
  LSMatchProcessClockState clamped{};
  LSAdvanceMatchProcessClock10ms(clamped, false, true, false, -100.0f, 0.0f);
  const double expected = MatchDurationGameTimeFromRealMilliseconds(10.0, -100.0f, 0.0f);
  if (clamped.match_time_exact_ms != expected ||
      clamped.match_time_ms != static_cast<unsigned long>(expected)) return 6;

  return 0;
}
