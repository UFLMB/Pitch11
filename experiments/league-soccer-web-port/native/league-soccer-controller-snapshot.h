#ifndef PITCH11_LEAGUE_SOCCER_CONTROLLER_SNAPSHOT_H
#define PITCH11_LEAGUE_SOCCER_CONTROLLER_SNAPSHOT_H

#include <stddef.h>
#include <stdint.h>

#ifdef __cplusplus
extern "C" {
#endif

#define LS_CONTROLLER_SNAPSHOT_SCHEMA_VERSION 1u
#define LS_CONTROLLER_SNAPSHOT_MAX_PLAYERS 22u
#define LS_CONTROLLER_SNAPSHOT_BALL_SAMPLES 300u

#pragma pack(push, 1)
typedef struct LSControllerVec3 {
  float x;
  float y;
  float z;
} LSControllerVec3;

typedef struct LSControllerPlayerImage {
  int32_t team_id;
  int32_t player_id;
  int32_t side;
  int32_t formation_role;
  int32_t dynamic_formation_role;
  float velocity;
  LSControllerVec3 position;
  LSControllerVec3 direction;
  LSControllerVec3 body_direction;
  LSControllerVec3 movement;
  LSControllerVec3 formation_database_position;
  LSControllerVec3 formation_position;
  LSControllerVec3 dynamic_formation_database_position;
  LSControllerVec3 dynamic_formation_position;
} LSControllerPlayerImage;

typedef struct LSControllerMovementCommand {
  int32_t valid;
  int32_t desired_function_type;
  int32_t strict_movement;
  int32_t command_modifier;
  uint32_t flags;
  LSControllerVec3 raw_input_direction;
  LSControllerVec3 quantized_input_direction;
  LSControllerVec3 auto_direction;
  LSControllerVec3 auto_look_direction;
  LSControllerVec3 command_direction;
  LSControllerVec3 command_look_at;
  float raw_input_velocity;
  float manual_velocity;
  float auto_velocity;
  float auto_bias;
  float last_switch_bias;
  float maximum_input_velocity;
  float effective_player_max_velocity;
  float player_current_velocity;
  float possession_amount;
  int32_t player_time_needed_ms;
  int32_t opponent_time_needed_ms;
} LSControllerMovementCommand;

typedef struct LSControllerSnapshot {
  uint32_t schema_version;
  uint32_t valid;
  uint32_t generation;
  uint32_t tick;
  uint32_t actual_time_ms;
  uint32_t match_time_ms;
  int32_t team_id;
  int32_t player_id;
  int32_t requested_reaction_time_ms;
  int32_t effective_reaction_time_ms;
  int32_t mental_image_history_index;
  int32_t player_count;
  int32_t in_play;
  int32_t in_set_piece;
  int32_t paused;
  int32_t best_possession_team_id;
  int32_t ball_retainer_team_id;
  int32_t ball_retainer_player_id;
  int32_t designated_possession_team_id;
  int32_t designated_possession_player_id;
  int32_t last_touch_team_id;
  int32_t last_touch_player_id;
  int32_t last_touch_was_accidental;
  int32_t team_human_gamer_count[2];
  int32_t team_side[2];
  float match_difficulty;
  LSControllerPlayerImage players[LS_CONTROLLER_SNAPSHOT_MAX_PLAYERS];
  LSControllerVec3 ball_predictions[LS_CONTROLLER_SNAPSHOT_BALL_SAMPLES];
  float team_possession_amount[2];
  float team_fading_possession_amount[2];
  LSControllerMovementCommand movement_command;
} LSControllerSnapshot;
#pragma pack(pop)

#ifdef __cplusplus
}
static_assert(sizeof(LSControllerVec3) == 12, "Vector3 ABI must be 12 bytes");
static_assert(sizeof(LSControllerPlayerImage) == 120, "Player image ABI layout changed");
static_assert(offsetof(LSControllerSnapshot, players) == 112, "Snapshot metadata ABI layout changed");
static_assert(sizeof(LSControllerMovementCommand) == 176, "Movement command ABI layout changed");
static_assert(sizeof(LSControllerSnapshot) == 112 + 22 * 120 + 300 * 12 + 4 * sizeof(float) + 176,
              "Snapshot ABI size changed");
#endif

#endif
