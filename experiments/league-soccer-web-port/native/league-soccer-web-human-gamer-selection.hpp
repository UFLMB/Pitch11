#ifndef PITCH11_LEAGUE_SOCCER_WEB_HUMAN_GAMER_SELECTION_HPP
#define PITCH11_LEAGUE_SOCCER_WEB_HUMAN_GAMER_SELECTION_HPP

#include <cstdint>

#include "onthepitch/humangamer.hpp"

// Pass a HumanGamer* as LSWebFrameTickBinding::controller_user_data and this
// callback as get_selected_player_id. HumanGamer owns the native selection,
// including automatic switching and locked-player behavior.
inline int32_t ls_web_selected_player_id(void* user_data) {
  auto* gamer = static_cast<HumanGamer*>(user_data);
  return gamer ? static_cast<int32_t>(gamer->GetSelectedPlayerID()) : -1;
}

#endif
