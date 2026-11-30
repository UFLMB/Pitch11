#ifndef PITCH11_LEAGUE_SOCCER_CONTROLLER_SNAPSHOT_HPP
#define PITCH11_LEAGUE_SOCCER_CONTROLLER_SNAPSHOT_HPP

#include <algorithm>
#include <array>
#include <cstdint>
#include <vector>

#include "league-soccer-controller-snapshot.h"
#include "../../match.hpp"
#include "../../team.hpp"
#include "../../ball.hpp"
#include "../player.hpp"
#include "../../AIsupport/mentalimage.hpp"

namespace league_soccer_web_snapshot {

inline std::array<LSControllerSnapshot, LS_CONTROLLER_SNAPSHOT_MAX_PLAYERS> snapshots{};
inline uint32_t snapshot_count = 0;
inline uint32_t snapshot_tick = UINT32_MAX;

inline LSControllerVec3 copy_vector(const blunted::Vector3& value) {
  return {value.coords[0], value.coords[1], value.coords[2]};
}

inline void copy_player_image(LSControllerPlayerImage& target, const PlayerImage& source) {
  target.team_id = source.teamID;
  target.player_id = source.playerID;
  target.side = source.side;
  target.formation_role = static_cast<int32_t>(source.formationEntry.role);
  target.dynamic_formation_role = static_cast<int32_t>(source.dynamicFormationEntry.role);
  target.velocity = source.velocity;
  target.position = copy_vector(source.position);
  target.direction = copy_vector(source.directionVec);
  target.body_direction = copy_vector(source.bodyDirectionVec);
  target.movement = copy_vector(source.movement);
  target.formation_database_position = copy_vector(source.formationEntry.databasePosition);
  target.formation_position = copy_vector(source.formationEntry.position);
  target.dynamic_formation_database_position = copy_vector(source.dynamicFormationEntry.databasePosition);
  target.dynamic_formation_position = copy_vector(source.dynamicFormationEntry.position);
}

// Called from PlayerController::Process immediately after Match::GetMentalImage().
// The MentalImage has already applied the exact upstream reaction-history offset;
// GetTeamPlayerImages() and GetBallPrediction() then apply upstream stale-state clamps.
inline void capture(Match& match, Player& selected, const MentalImage& mental_image,
                    int requested_reaction_time_ms) {
  const uint32_t tick = static_cast<uint32_t>(match.GetIterations() + 1);
  if (tick != snapshot_tick) {
    snapshot_tick = tick;
    snapshot_count = 0;
    for (auto& item : snapshots) item = LSControllerSnapshot{};
  }

  const int team_id = selected.GetTeamID();
  if (team_id < 0 || team_id > 1) return;

  uint32_t slot = snapshot_count;
  for (uint32_t i = 0; i < snapshot_count; ++i) {
    if (snapshots[i].team_id == team_id && snapshots[i].player_id == selected.GetID()) {
      slot = i;
      break;
    }
  }
  if (slot >= LS_CONTROLLER_SNAPSHOT_MAX_PLAYERS) return;
  if (slot == snapshot_count) ++snapshot_count;

  LSControllerSnapshot frame{};
  frame.schema_version = LS_CONTROLLER_SNAPSHOT_SCHEMA_VERSION;
  frame.valid = 1;
  frame.generation = tick;
  frame.tick = tick;
  // Match::Process increments actualTime_ms after Team::Process; this capture
  // occurs during Team::Process and therefore describes the upcoming 10 ms tick.
  frame.actual_time_ms = static_cast<uint32_t>(match.GetActualTime_ms() + 10);
  frame.match_time_ms = static_cast<uint32_t>(match.GetMatchTime_ms());
  frame.team_id = team_id;
  frame.player_id = selected.GetID();
  frame.requested_reaction_time_ms = requested_reaction_time_ms;
  frame.effective_reaction_time_ms = mental_image.GetTimeStampNeg_ms();
  frame.mental_image_history_index = mental_image.GetTimeStampNeg_ms() / 10;
  frame.in_play = match.IsInPlay() ? 1 : 0;
  frame.in_set_piece = match.IsInSetPiece() ? 1 : 0;
  frame.paused = match.GetPause() ? 1 : 0;
  frame.best_possession_team_id = match.GetBestPossessionTeamID();
  frame.match_difficulty = match.GetMatchDifficulty();

  for (int id = 0; id < 2; ++id) {
    Team* team = match.GetTeam(id);
    frame.team_human_gamer_count[id] = static_cast<int32_t>(team->GetHumanGamerCount());
    frame.team_side[id] = team->GetSide();
    frame.team_possession_amount[id] = team->GetTeamPossessionAmount();
    frame.team_fading_possession_amount[id] = team->GetFadingTeamPossessionAmount();
  }

  Player* retainer = match.GetBallRetainer();
  if (retainer) {
    frame.ball_retainer_team_id = retainer->GetTeamID();
    frame.ball_retainer_player_id = retainer->GetID();
  } else {
    frame.ball_retainer_team_id = -1;
    frame.ball_retainer_player_id = -1;
  }

  Player* designated = match.GetDesignatedPossessionPlayer();
  if (designated) {
    frame.designated_possession_team_id = designated->GetTeamID();
    frame.designated_possession_player_id = designated->GetID();
  } else {
    frame.designated_possession_team_id = -1;
    frame.designated_possession_player_id = -1;
  }

  Player* last_touch = match.GetLastTouchPlayer();
  if (last_touch) {
    frame.last_touch_team_id = match.GetLastTouchTeamID();
    frame.last_touch_player_id = last_touch->GetID();
    frame.last_touch_was_accidental =
        last_touch->GetLastTouchType() == e_TouchType_Accidental ? 1 : 0;
  } else {
    frame.last_touch_team_id = -1;
    frame.last_touch_player_id = -1;
    frame.last_touch_was_accidental = 0;
  }

  std::vector<PlayerImage> images;
  images.reserve(LS_CONTROLLER_SNAPSHOT_MAX_PLAYERS);
  mental_image.GetTeamPlayerImages(0, -1, images);
  mental_image.GetTeamPlayerImages(1, -1, images);
  if (images.size() > LS_CONTROLLER_SNAPSHOT_MAX_PLAYERS) return;
  frame.player_count = static_cast<int32_t>(images.size());
  for (size_t i = 0; i < images.size(); ++i) {
    copy_player_image(frame.players[i], images[i]);
  }

  for (uint32_t i = 0; i < LS_CONTROLLER_SNAPSHOT_BALL_SAMPLES; ++i) {
    frame.ball_predictions[i] = copy_vector(mental_image.GetBallPrediction(i * 10));
  }

  snapshots[slot] = frame;
}

inline const LSControllerSnapshot* data() { return snapshots.data(); }
inline uint32_t count() { return snapshot_count; }
inline uint32_t size_bytes() { return static_cast<uint32_t>(sizeof(LSControllerSnapshot) * snapshot_count); }

}  // namespace league_soccer_web_snapshot

extern "C" {
inline const LSControllerSnapshot* league_soccer_get_controller_snapshots() {
  return league_soccer_web_snapshot::data();
}
inline uint32_t league_soccer_get_controller_snapshot_count() {
  return league_soccer_web_snapshot::count();
}
inline uint32_t league_soccer_get_controller_snapshot_size() {
  return league_soccer_web_snapshot::size_bytes();
}
}

#endif
