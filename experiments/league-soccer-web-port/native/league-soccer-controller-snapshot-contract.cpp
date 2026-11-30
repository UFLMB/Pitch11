#include <cassert>
#include <cstddef>
#include <cstdint>
#include <iostream>
#include "league-soccer-controller-snapshot.h"

int main() {
  static_assert(sizeof(LSControllerVec3) == 12);
  static_assert(sizeof(LSControllerPlayerImage) == 120);
  static_assert(offsetof(LSControllerSnapshot, players) == 112);
  static_assert(sizeof(LSControllerSnapshot) == 112 + 22 * 120 + 300 * 12 + 4 * sizeof(float) + 136);

  LSControllerSnapshot frame{};
  frame.schema_version = LS_CONTROLLER_SNAPSHOT_SCHEMA_VERSION;
  frame.valid = 1;
  frame.generation = 42;
  frame.tick = 42;
  frame.team_id = 1;
  frame.player_id = 8;
  frame.requested_reaction_time_ms = 80;
  frame.effective_reaction_time_ms = 70;
  frame.mental_image_history_index = 7;
  frame.player_count = 22;
  frame.players[21].team_id = 1;
  frame.players[21].player_id = 10;
  frame.ball_predictions[299] = {12.5f, -3.0f, 0.25f};
  frame.team_possession_amount[0] = 1.25f;
  frame.team_fading_possession_amount[1] = 0.75f;
  frame.movement_command.valid = 1;
  frame.movement_command.auto_bias = 0.65f;
  frame.movement_command.command_direction = {0.0f, 1.0f, 0.0f};

  assert(frame.valid == 1);
  assert(frame.players[21].player_id == 10);
  assert(frame.ball_predictions[299].x == 12.5f);
  assert(frame.ball_predictions[299].y == -3.0f);
  assert(frame.team_possession_amount[0] == 1.25f);
  assert(frame.team_fading_possession_amount[1] == 0.75f);
  assert(frame.movement_command.valid == 1);
  assert(frame.movement_command.auto_bias == 0.65f);
  assert(frame.movement_command.command_direction.y == 1.0f);
  std::cout << "native controller snapshot ABI PASS: " << sizeof(frame) << " bytes\n";
  return 0;
}
