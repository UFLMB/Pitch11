#ifndef PITCH11_LEAGUE_SOCCER_TICK_CONTEXT_H
#define PITCH11_LEAGUE_SOCCER_TICK_CONTEXT_H

#include <stddef.h>
#include <stdint.h>

#ifdef __cplusplus
extern "C" {
#endif

#define LS_TICK_CONTEXT_SCHEMA_VERSION 1u
#define LS_TICK_CONTEXT_FIXED_DELTA_MS 10u
#define LS_TICK_CONTEXT_MAX_INPUTS 22u

#pragma pack(push, 1)
typedef struct LSTickPlayerInput {
  int32_t team_id;
  int32_t player_id;
  uint32_t buttons;
  uint32_t valid;
  float axis_x;
  float axis_y;
} LSTickPlayerInput;

typedef struct LSTickContext {
  uint32_t schema_version;
  uint32_t valid;
  uint64_t tick_index;
  uint32_t delta_ms;
  uint64_t simulation_time_ms;
  uint32_t paused;
  uint32_t input_count;
  LSTickPlayerInput inputs[LS_TICK_CONTEXT_MAX_INPUTS];
} LSTickContext;
#pragma pack(pop)

/* Validation is provided by league-soccer-tick-context-contract.cpp. */
int32_t ls_tick_context_is_valid(const LSTickContext* context);

#ifdef __cplusplus
}
static_assert(sizeof(LSTickPlayerInput) == 28, "Player input ABI layout changed");
static_assert(offsetof(LSTickContext, inputs) == 36, "Tick context metadata ABI changed");
static_assert(sizeof(LSTickContext) == 36 + 22 * 28, "Tick context ABI size changed");
#endif

#endif
