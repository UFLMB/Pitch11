#ifndef PITCH11_LEAGUE_SOCCER_NATIVE_TICK_RUNNER_H
#define PITCH11_LEAGUE_SOCCER_NATIVE_TICK_RUNNER_H

#include "league-soccer-tick-context.h"

#ifdef __cplusplus
extern "C" {
#endif

typedef int32_t (*LSNativeSimulationTick)(const LSTickContext* context, void* user_data);

/* Returns -1 for invalid context/callback, 0 when paused, otherwise callback result. */
int32_t ls_native_tick_dispatch(const LSTickContext* context,
                                LSNativeSimulationTick tick,
                                void* user_data);

#ifdef __cplusplus
}
#endif

#endif
