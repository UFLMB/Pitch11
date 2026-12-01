#ifndef PITCH11_LEAGUE_SOCCER_WEB_FRAME_TICK_HPP
#define PITCH11_LEAGUE_SOCCER_WEB_FRAME_TICK_HPP

#include "league-soccer-native-tick-runner.h"
#include "league-soccer-web-frame-hid.hpp"

// Match/HumanGamer integration supplies the currently selected player ID.
// This is queried every simulation tick because native player switching can
// change the controlled player during a match.
using LSGetSelectedPlayerId = int32_t (*)(void* user_data);

struct LSWebFrameTickBinding {
  LSWebFrameHIDevice* device = nullptr;
  int32_t team_id = -1;
  LSGetSelectedPlayerId get_selected_player_id = nullptr;
  void* controller_user_data = nullptr;
  LSNativeSimulationTick simulation_tick = nullptr;
  void* simulation_user_data = nullptr;
};

// Use as the callback passed to ls_native_tick_dispatch. The dispatcher
// validates/pause-gates frame first; this bridge updates IHIDevice for the
// HumanGamer's current selection, then invokes the native simulation tick.
inline int32_t ls_web_frame_tick(const LSTickContext* context, void* user_data) {
  auto* binding = static_cast<LSWebFrameTickBinding*>(user_data);
  if (!context || !binding || !binding->device || binding->team_id < 0 ||
      !binding->get_selected_player_id || !binding->simulation_tick)
    return -1;

  const int32_t selectedPlayerId =
      binding->get_selected_player_id(binding->controller_user_data);
  if (selectedPlayerId < 0) {
    if (!binding->device->SetFrame(0u, 0.0f, 0.0f))
      return -1;
  } else if (!binding->device->ApplyPlayerFrame(
                 *context, binding->team_id, selectedPlayerId)) {
    return -1;
  }
  return binding->simulation_tick(context, binding->simulation_user_data);
}

#endif
