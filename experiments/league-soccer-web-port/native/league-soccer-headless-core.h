#ifndef PITCH11_LEAGUE_SOCCER_HEADLESS_CORE_H
#define PITCH11_LEAGUE_SOCCER_HEADLESS_CORE_H

#include "league-soccer-tick-context.h"

#include <cmath>
#include <cstdint>

#define LS_HEADLESS_CORE_MAX_PLAYERS LS_TICK_CONTEXT_MAX_INPUTS
#define LS_HEADLESS_CORE_INPUT_SPEED_MPS 5.0f

#ifdef __cplusplus
extern "C" {
#endif

typedef struct LSHeadlessPlayerState {
  int32_t team_id;
  int32_t player_id;
  float x_m;
  float y_m;
  float velocity_x_mps;
  float velocity_y_mps;
} LSHeadlessPlayerState;

typedef struct LSHeadlessCoreState {
  uint64_t completed_ticks;
  uint64_t simulation_time_ms;
  uint32_t player_count;
  LSHeadlessPlayerState players[LS_HEADLESS_CORE_MAX_PLAYERS];
} LSHeadlessCoreState;

/* Advances only this owned, scene-independent state. Returns 0 on success. */
int32_t ls_headless_core_tick(const LSTickContext* context,
                              LSHeadlessCoreState* state);

#ifdef __cplusplus
}
#endif

#endif
