#pragma once

#include "league-soccer-mental-image-player-abi.h"

#include <cmath>
#include <cstddef>
#include <cstdint>

namespace league_soccer_mental_image {

inline bool Finite(float value) { return std::isfinite(value); }

inline bool ValidVec(const LSMentalImageVec3& value) {
  return Finite(value.x) && Finite(value.y) && Finite(value.z);
}

inline bool ValidFormation(const LSMentalImageFormationEntry& value) {
  return value.role >= 0 && value.role < static_cast<int32_t>(LS_MENTAL_IMAGE_ROLE_COUNT) &&
         ValidVec(value.database_position) && ValidVec(value.position);
}

inline bool ValidPlayer(const LSMentalImagePlayerImage& value) {
  return (value.team_id == 0 || value.team_id == 1) &&
         (value.side == -1 || value.side == 1) &&
         value.player_id >= 0 &&
         ValidVec(value.position) && ValidVec(value.direction_vec) &&
         ValidVec(value.body_direction_vec) && Finite(value.velocity) &&
         ValidVec(value.movement) && ValidFormation(value.formation_entry) &&
         ValidFormation(value.dynamic_formation_entry);
}

// Copies values captured from real upstream PlayerImage and Ball prediction
// arrays. It never dereferences Player*, creates state, or advances simulation.
// Output remains unchanged if any input is invalid.
inline bool Capture(LSMentalImageSnapshot& output, uint32_t tick,
                    uint32_t actualTimeMs,
                    const LSMentalImagePlayerImage* players, std::size_t playerCount,
                    const LSMentalImageVec3* ballPredictions,
                    std::size_t ballPredictionCount) {
  if (playerCount > LS_MENTAL_IMAGE_MAX_PLAYERS ||
      (playerCount != 0 && players == nullptr) ||
      ballPredictions == nullptr ||
      ballPredictionCount != LS_MENTAL_IMAGE_BALL_SAMPLES) {
    return false;
  }

  LSMentalImageSnapshot candidate{};
  candidate.schema_version = LS_MENTAL_IMAGE_PLAYER_SCHEMA_VERSION;
  candidate.valid = 1;
  candidate.tick = tick;
  candidate.actual_time_ms = actualTimeMs;
  candidate.player_count = static_cast<uint32_t>(playerCount);

  for (std::size_t i = 0; i < playerCount; ++i) {
    if (!ValidPlayer(players[i])) return false;
    for (std::size_t j = 0; j < i; ++j) {
      if (players[i].team_id == players[j].team_id &&
          players[i].player_id == players[j].player_id) {
        return false;
      }
    }
    candidate.players[i] = players[i];
  }

  for (std::size_t i = 0; i < ballPredictionCount; ++i) {
    if (!ValidVec(ballPredictions[i])) return false;
    candidate.ball_predictions[i] = ballPredictions[i];
  }

  output = candidate;
  return true;
}

}  // namespace league_soccer_mental_image
