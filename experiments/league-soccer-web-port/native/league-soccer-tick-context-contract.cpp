#include "league-soccer-tick-context.h"
#include "league-soccer-native-tick-runner.h"

#include <cmath>
#include <cstddef>
#include <limits>

extern "C" int32_t ls_tick_context_is_valid(const LSTickContext* context) {
  if (!context || context->schema_version != LS_TICK_CONTEXT_SCHEMA_VERSION ||
      context->valid != 1u || context->delta_ms != LS_TICK_CONTEXT_FIXED_DELTA_MS ||
      context->paused > 1u || context->input_count > LS_TICK_CONTEXT_MAX_INPUTS) {
    return 0;
  }

  for (uint32_t i = 0; i < context->input_count; ++i) {
    const auto& input = context->inputs[i];
    if (input.valid != 1u || input.team_id < 0 || input.player_id < 0 ||
        !std::isfinite(input.axis_x) || !std::isfinite(input.axis_y) ||
        input.axis_x < -1.0f || input.axis_x > 1.0f ||
        input.axis_y < -1.0f || input.axis_y > 1.0f) {
      return 0;
    }
    for (uint32_t j = 0; j < i; ++j) {
      if (context->inputs[j].team_id == input.team_id &&
          context->inputs[j].player_id == input.player_id) {
        return 0;
      }
    }
  }
  return 1;
}

extern "C" int32_t ls_native_tick_dispatch(const LSTickContext* context,
                                               LSNativeSimulationTick tick,
                                               void* user_data) {
  if (!ls_tick_context_is_valid(context) || !tick) return -1;
  if (context->paused) return 0;
  return tick(context, user_data);
}

struct TickProbe {
  uint32_t calls;
  uint64_t observed_tick;
  uint32_t observed_inputs;
};

static int32_t observe_tick(const LSTickContext* context, void* user_data) {
  auto* probe = static_cast<TickProbe*>(user_data);
  ++probe->calls;
  probe->observed_tick = context->tick_index;
  probe->observed_inputs = context->input_count;
  return 42;
}

int main() {
  static_assert(offsetof(LSTickContext, inputs) == 36, "input offset mismatch");
  static_assert(sizeof(LSTickContext) == 564, "context size mismatch");

  LSTickContext context{};
  context.schema_version = LS_TICK_CONTEXT_SCHEMA_VERSION;
  context.valid = 1;
  context.tick_index = 1;
  context.delta_ms = LS_TICK_CONTEXT_FIXED_DELTA_MS;
  context.simulation_time_ms = 10;
  context.input_count = 1;
  context.inputs[0] = {0, 7, 0x4u, 1u, 0.25f, -0.5f};
  if (!ls_tick_context_is_valid(&context)) return 1;

  context.delta_ms = 16;
  if (ls_tick_context_is_valid(&context)) return 2;
  context.delta_ms = LS_TICK_CONTEXT_FIXED_DELTA_MS;
  context.inputs[0].axis_x = 1.01f;
  if (ls_tick_context_is_valid(&context)) return 3;
  context.inputs[0].axis_x = 0.0f;
  context.inputs[0].axis_y = std::numeric_limits<float>::quiet_NaN();
  if (ls_tick_context_is_valid(&context)) return 4;
  context.inputs[0].axis_y = 0.0f;
  context.input_count = LS_TICK_CONTEXT_MAX_INPUTS + 1;
  if (ls_tick_context_is_valid(&context)) return 5;
  context.input_count = 2;
  context.inputs[1] = context.inputs[0];
  if (ls_tick_context_is_valid(&context)) return 6;
  context.input_count = 1;
  context.inputs[0] = {1, 2, 0u, 1u, -0.75f, 0.5f};
  TickProbe probe{};
  if (ls_native_tick_dispatch(&context, observe_tick, &probe) != 42) return 9;
  if (probe.calls != 1 || probe.observed_tick != context.tick_index ||
      probe.observed_inputs != 1) return 10;
  if (ls_native_tick_dispatch(&context, nullptr, &probe) != -1) return 11;
  context.input_count = 0;
  context.paused = 1;
  if (!ls_tick_context_is_valid(&context)) return 7;
  if (ls_native_tick_dispatch(&context, observe_tick, &probe) != 0 || probe.calls != 1) return 12;
  context.paused = 2;
  if (ls_tick_context_is_valid(&context)) return 8;
  return 0;
}
