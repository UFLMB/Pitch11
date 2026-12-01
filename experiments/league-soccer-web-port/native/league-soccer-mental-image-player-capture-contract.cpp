#include "league-soccer-mental-image-player-capture.hpp"

#include <cassert>
#include <cmath>
#include <cstdint>
#include <limits>

static LSMentalImagePlayerImage MakePlayer(int team, int id) {
  LSMentalImagePlayerImage p{};
  p.team_id = team;
  p.side = team == 0 ? -1 : 1;
  p.player_id = id;
  p.position = {static_cast<float>(id), 1.0f, 2.0f};
  p.direction_vec = {0.0f, 1.0f, 0.0f};
  p.body_direction_vec = {0.0f, 1.0f, 0.0f};
  p.velocity = 4.25f;
  p.movement = {0.0f, 4.25f, 0.0f};
  p.formation_entry = {team == 0 ? 1 : 2, {1.0f, 2.0f, 3.0f}, {4.0f, 5.0f, 6.0f}};
  p.dynamic_formation_entry = {team == 0 ? 1 : 2, {7.0f, 8.0f, 9.0f}, {10.0f, 11.0f, 12.0f}};
  return p;
}

int main() {
  using league_soccer_mental_image::Capture;

  LSMentalImagePlayerImage players[LS_MENTAL_IMAGE_MAX_PLAYERS]{};
  for (int i = 0; i < 22; ++i) players[i] = MakePlayer(i / 11, i % 11);

  LSMentalImageVec3 predictions[LS_MENTAL_IMAGE_BALL_SAMPLES]{};
  for (std::size_t i = 0; i < LS_MENTAL_IMAGE_BALL_SAMPLES; ++i) {
    predictions[i] = {static_cast<float>(i), -static_cast<float>(i), 0.25f};
  }

  LSMentalImageSnapshot snapshot{};
  assert(Capture(snapshot, 123, 1230, players, 22, predictions, 300));
  assert(snapshot.valid == 1);
  assert(snapshot.schema_version == LS_MENTAL_IMAGE_PLAYER_SCHEMA_VERSION);
  assert(snapshot.tick == 123 && snapshot.actual_time_ms == 1230);
  assert(snapshot.player_count == 22);
  assert(snapshot.players[0].team_id == 0 && snapshot.players[0].player_id == 0);
  assert(snapshot.players[10].formation_entry.role == 1);
  assert(snapshot.players[11].team_id == 1 && snapshot.players[11].side == 1);
  assert(snapshot.players[21].player_id == 10);
  assert(snapshot.players[21].dynamic_formation_entry.position.z == 12.0f);
  assert(snapshot.ball_predictions[299].x == 299.0f);
  assert(snapshot.ball_predictions[299].y == -299.0f);

  // The capture boundary must reject duplicate stable identities atomically.
  const LSMentalImageSnapshot beforeDuplicate = snapshot;
  players[1].team_id = players[0].team_id;
  players[1].player_id = players[0].player_id;
  assert(!Capture(snapshot, 124, 1240, players, 22, predictions, 300));
  assert(snapshot.tick == beforeDuplicate.tick);
  assert(snapshot.players[1].player_id == beforeDuplicate.players[1].player_id);
  players[1] = MakePlayer(0, 1);

  // Invalid side, role, NaN vectors and malformed ball arrays are rejected.
  players[0].side = 0;
  assert(!Capture(snapshot, 125, 1250, players, 22, predictions, 300));
  players[0] = MakePlayer(0, 0);
  players[0].formation_entry.role = 10;
  assert(!Capture(snapshot, 125, 1250, players, 22, predictions, 300));
  players[0] = MakePlayer(0, 0);
  players[0].position.x = std::numeric_limits<float>::quiet_NaN();
  assert(!Capture(snapshot, 125, 1250, players, 22, predictions, 300));
  players[0] = MakePlayer(0, 0);
  assert(!Capture(snapshot, 125, 1250, players, 22, predictions, 299));

  // Empty active-player set is representable; ball prediction array is still required.
  assert(Capture(snapshot, 126, 1260, nullptr, 0, predictions, 300));
  assert(snapshot.player_count == 0 && snapshot.valid == 1);

  return 0;
}
