#ifndef PITCH11_LEAGUE_SOCCER_WEB_FRAME_TICK_HPP
#define PITCH11_LEAGUE_SOCCER_WEB_FRAME_TICK_HPP

#include "league-soccer-native-tick-runner.h"
#include "league-soccer-web-frame-hid.hpp"

struct LSWebFrameTickBinding {
  LSWebFrameHIDevice* device = nullptr;
  int32_t team_id = -1;
  int32_t player_id = -1;
  LSNativeSimulationTick simulation_tick = nullptr;
  void* simulation_user_data = nullptr;
};

// Use as the callback passed to ls_native_tick_dispatch. The dispatcher
// validates/pause-gates the frame first; this bridge updates IHIDevice and
// then calls the native simulation's actual tick callback.
inline int32_t ls_web_frame_tick(const LSTickContext* context, void* user_data) {
  auto* binding = static_cast<LSWebFrameTickBinding*>(user_data);
  if (!context || !binding || !binding->device || !binding->simulation_tick)
    return -1;
  if (!binding->device->ApplyPlayerFrame(*context, binding->team_id, binding->player_id))
    return -1;
  return binding->simulation_tick(context, binding->simulation_user_data);
}

#endif
