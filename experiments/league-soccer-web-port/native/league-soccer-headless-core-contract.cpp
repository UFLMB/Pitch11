#include "league-soccer-headless-core.h"
#include "league-soccer-native-tick-runner.h"

#include <cmath>
#include <cstring>

extern "C" int32_t ls_tick_context_is_valid(const LSTickContext* c) {
  if (!c || c->schema_version != LS_TICK_CONTEXT_SCHEMA_VERSION || c->valid != 1u ||
      c->delta_ms != LS_TICK_CONTEXT_FIXED_DELTA_MS || c->paused > 1u ||
      c->input_count > LS_TICK_CONTEXT_MAX_INPUTS) return 0;
  for (uint32_t i = 0; i < c->input_count; ++i) {
    const auto& in = c->inputs[i];
    if (in.valid != 1u || in.team_id < 0 || in.player_id < 0 ||
        !std::isfinite(in.axis_x) || !std::isfinite(in.axis_y) ||
        in.axis_x < -1.0f || in.axis_x > 1.0f ||
        in.axis_y < -1.0f || in.axis_y > 1.0f) return 0;
    for (uint32_t j = 0; j < i; ++j) {
      if (c->inputs[j].team_id == in.team_id &&
          c->inputs[j].player_id == in.player_id) return 0;
    }
  }
  return 1;
}

extern "C" int32_t ls_native_tick_dispatch(const LSTickContext* context,
                                                   LSNativeSimulationTick tick,
                                                   void* user_data) {
  if (!tick || !ls_tick_context_is_valid(context)) return -1;
  if (context->paused) return 0;
  return tick(context, user_data);
}

extern "C" int32_t ls_headless_core_tick(const LSTickContext* context,
                                           LSHeadlessCoreState* state) {
  if (!state || !ls_tick_context_is_valid(context) || context->paused) return -1;
  if (context->tick_index != state->completed_ticks + 1 ||
      context->simulation_time_ms != context->tick_index * context->delta_ms) return -2;

  for (uint32_t i = 0; i < state->player_count; ++i) {
    state->players[i].velocity_x_mps = 0.0f;
    state->players[i].velocity_y_mps = 0.0f;
  }

  for (uint32_t i = 0; i < context->input_count; ++i) {
    const auto& input = context->inputs[i];
    uint32_t index = 0;
    for (; index < state->player_count; ++index) {
      if (state->players[index].team_id == input.team_id &&
          state->players[index].player_id == input.player_id) break;
    }
    if (index == state->player_count) {
      if (state->player_count >= LS_HEADLESS_CORE_MAX_PLAYERS) return -3;
      auto& player = state->players[state->player_count++];
      player = {};
      player.team_id = input.team_id;
      player.player_id = input.player_id;
    }

    auto& player = state->players[index];
    player.velocity_x_mps = input.axis_x * LS_HEADLESS_CORE_INPUT_SPEED_MPS;
    player.velocity_y_mps = input.axis_y * LS_HEADLESS_CORE_INPUT_SPEED_MPS;
    const float dt = static_cast<float>(context->delta_ms) * 0.001f;
    player.x_m += player.velocity_x_mps * dt;
    player.y_m += player.velocity_y_mps * dt;
  }

  state->completed_ticks = context->tick_index;
  state->simulation_time_ms = context->simulation_time_ms;
  return 0;
}

static int32_t tick_core_callback(const LSTickContext* context, void* user_data) {
  return ls_headless_core_tick(context, static_cast<LSHeadlessCoreState*>(user_data));
}

static LSTickContext make_context(uint64_t tick, uint32_t input_count = 1) {
  LSTickContext c{};
  c.schema_version = LS_TICK_CONTEXT_SCHEMA_VERSION;
  c.valid = 1;
  c.tick_index = tick;
  c.delta_ms = LS_TICK_CONTEXT_FIXED_DELTA_MS;
  c.simulation_time_ms = tick * c.delta_ms;
  c.input_count = input_count;
  if (input_count) c.inputs[0] = {0, 9, 0u, 1u, 1.0f, -0.5f};
  return c;
}

int main() {
  LSHeadlessCoreState state{};
  auto first = make_context(1);
  if (ls_native_tick_dispatch(&first, tick_core_callback, &state) != 0) return 1;
  if (state.completed_ticks != 1 || state.simulation_time_ms != 10 ||
      state.player_count != 1) return 2;
  const auto& p = state.players[0];
  if (p.team_id != 0 || p.player_id != 9 ||
      std::fabs(p.velocity_x_mps - 5.0f) > 1e-6f ||
      std::fabs(p.velocity_y_mps + 2.5f) > 1e-6f ||
      std::fabs(p.x_m - 0.05f) > 1e-6f ||
      std::fabs(p.y_m + 0.025f) > 1e-6f) return 3;

  auto second = make_context(2);
  if (ls_native_tick_dispatch(&second, tick_core_callback, &state) != 0) return 4;
  if (state.completed_ticks != 2 || state.player_count != 1 ||
      std::fabs(state.players[0].x_m - 0.10f) > 1e-6f) return 5;

  auto paused = make_context(3);
  paused.paused = 1;
  const LSHeadlessCoreState before = state;
  if (ls_native_tick_dispatch(&paused, tick_core_callback, &state) != 0) return 6;
  if (std::memcmp(&before, &state, sizeof(state)) != 0) return 7;

  auto skipped = make_context(4);
  if (ls_headless_core_tick(&skipped, &state) != -2) return 8;
  auto bad_time = make_context(3);
  bad_time.simulation_time_ms = 31;
  if (ls_headless_core_tick(&bad_time, &state) != -2) return 9;

  auto no_input = make_context(3, 0);
  if (ls_native_tick_dispatch(&no_input, tick_core_callback, &state) != 0) return 10;
  if (state.completed_ticks != 3 || state.players[0].velocity_x_mps != 0.0f ||
      state.players[0].velocity_y_mps != 0.0f) return 11;
  return 0;
}
