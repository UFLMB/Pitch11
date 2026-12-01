#ifndef PITCH11_LEAGUE_SOCCER_WEB_HUMAN_GAMER_SELECTION_HPP
#define PITCH11_LEAGUE_SOCCER_WEB_HUMAN_GAMER_SELECTION_HPP

#include <cstdint>

#include "onthepitch/humangamer.hpp"
#include "league-soccer-web-frame-tick.hpp"

// Pass a HumanGamer* as LSWebFrameTickBinding::controller_user_data and this
// callback as get_selected_player_id. HumanGamer owns the native selection,
// including automatic switching and locked-player behavior.
inline int32_t ls_web_selected_player_id(void* user_data) {
  auto* gamer = static_cast<HumanGamer*>(user_data);
  return gamer ? static_cast<int32_t>(gamer->GetSelectedPlayerID()) : -1;
}

// Complete the input-routing binding once the Match has assigned the web
// device to a HumanGamer. The caller retains the gamer and device owners.
inline bool ls_web_bind_human_gamer(LSWebFrameTickBinding* binding,
                                    LSWebFrameHIDevice* device,
                                    int32_t team_id,
                                    HumanGamer* gamer,
                                    LSNativeSimulationTick simulation_tick,
                                    void* simulation_user_data) {
  if (!binding || !device || team_id < 0 || !gamer || !simulation_tick)
    return false;
  binding->device = device;
  binding->team_id = team_id;
  binding->get_selected_player_id = ls_web_selected_player_id;
  binding->controller_user_data = gamer;
  binding->simulation_tick = simulation_tick;
  binding->simulation_user_data = simulation_user_data;
  return true;
}

#endif
