#ifndef PITCH11_LEAGUE_SOCCER_ANIMATION_SELECTION_SNAPSHOT_H
#define PITCH11_LEAGUE_SOCCER_ANIMATION_SELECTION_SNAPSHOT_H

#include <math.h>
#include <stddef.h>
#include <stdint.h>

#ifdef __cplusplus
extern "C" {
#endif

#define LS_ANIMATION_SELECTION_SCHEMA_VERSION 1u
#define LS_ANIMATION_SELECTION_MAX_COMMANDS 16u
#define LS_ANIMATION_SELECTION_MAX_CANDIDATES 128u
#define LS_ANIMATION_SELECTION_MAX_SAMPLES 8u
#define LS_ANIMATION_SELECTION_NAME_CAPACITY 64u
#define LS_ANIMATION_SELECTION_NONE (-1)

enum LSAnimationSelectionOutcome {
  LS_ANIM_SELECTION_OUTCOME_NONE = 0,
  LS_ANIM_SELECTION_OUTCOME_SELECTED = 1,
  LS_ANIM_SELECTION_OUTCOME_MOVEMENT_IDLE_FALLBACK = 2,
  LS_ANIM_SELECTION_OUTCOME_REQUEUE_REJECTED = 3,
  LS_ANIM_SELECTION_OUTCOME_NO_CANDIDATE = 4,
  LS_ANIM_SELECTION_OUTCOME_SELECTION_FAILED = 5
};

#pragma pack(push, 1)
typedef struct LSAnimationSelectionVec2 {
  float x;
  float y;
} LSAnimationSelectionVec2;

typedef struct LSAnimationSelectionCommand {
  int32_t function_type;
  uint32_t flags;
  int32_t strict_movement;
  int32_t modifier;
  LSAnimationSelectionVec2 desired_direction;
  float desired_velocity;
  LSAnimationSelectionVec2 desired_look_at;
  int32_t trip_type;
  LSAnimationSelectionVec2 desired_trip_direction;
  int32_t special_var1;
  int32_t special_var2;
} LSAnimationSelectionCommand;

typedef struct LSAnimationSelectionQuery {
  uint32_t filter_flags;
  int32_t function_type;
  int32_t foot;
  int32_t strong_foot;
  int32_t side;
  int32_t incoming_velocity;
  int32_t outgoing_velocity;
  int32_t trip_type;
  LSAnimationSelectionVec2 look_at_relative;
  LSAnimationSelectionVec2 incoming_body_direction;
  LSAnimationSelectionVec2 incoming_ball_direction;
  LSAnimationSelectionVec2 outgoing_ball_direction;
} LSAnimationSelectionQuery;

typedef struct LSAnimationSelectionSample {
  uint32_t sample_index;
  LSAnimationSelectionVec2 position;
} LSAnimationSelectionSample;

typedef struct LSAnimationSelectionSnapshot {
  uint32_t schema_version;
  uint32_t valid;
  uint64_t capture_sequence;
  uint64_t simulation_tick;
  int32_t team_id;
  int32_t player_id;
  int32_t interruption_cause;
  uint32_t outcome;

  uint32_t command_count;
  uint32_t selected_command_index;
  LSAnimationSelectionCommand commands[LS_ANIMATION_SELECTION_MAX_COMMANDS];

  LSAnimationSelectionQuery query;
  uint32_t candidate_count;
  uint32_t candidates_truncated;
  uint64_t animation_collection_revision;
  int32_t candidate_ids[LS_ANIMATION_SELECTION_MAX_CANDIDATES];

  int32_t selected_animation_id;
  int32_t selected_function_type;
  uint32_t selected_start_frame;
  uint32_t selected_frame_count;
  uint32_t animation_name_length;
  char animation_name[LS_ANIMATION_SELECTION_NAME_CAPACITY];

  uint32_t original_position_sample_count;
  uint32_t captured_sample_count;
  LSAnimationSelectionSample samples[LS_ANIMATION_SELECTION_MAX_SAMPLES];

  LSAnimationSelectionVec2 incoming_movement;
  LSAnimationSelectionVec2 outgoing_movement;
  float rotation_smuggle_offset_radians;
} LSAnimationSelectionSnapshot;
#pragma pack(pop)

#ifdef __cplusplus
}
#endif

#ifdef __cplusplus
static_assert(sizeof(LSAnimationSelectionVec2) == 8, "Animation snapshot Vec2 ABI changed");
static_assert(sizeof(LSAnimationSelectionCommand) == 56, "Animation command ABI changed");
static_assert(sizeof(LSAnimationSelectionSample) == 16, "Animation sample ABI changed");
static_assert(offsetof(LSAnimationSelectionSnapshot, commands) == 48,
              "Animation snapshot command offset changed");
static_assert(offsetof(LSAnimationSelectionSnapshot, query) ==
                  48 + sizeof(LSAnimationSelectionCommand) * LS_ANIMATION_SELECTION_MAX_COMMANDS,
              "Animation snapshot query offset changed");
#endif

/* Returns zero only for a structurally valid record. Does not mutate the record. */
static inline int32_t ls_animation_selection_snapshot_validate(
    const LSAnimationSelectionSnapshot* s) {
  if (!s || s->schema_version != LS_ANIMATION_SELECTION_SCHEMA_VERSION ||
      s->valid != 1u || s->outcome < LS_ANIM_SELECTION_OUTCOME_SELECTED ||
      s->outcome > LS_ANIM_SELECTION_OUTCOME_SELECTION_FAILED)
    return -1;
  if (s->command_count > LS_ANIMATION_SELECTION_MAX_COMMANDS ||
      s->candidate_count > LS_ANIMATION_SELECTION_MAX_CANDIDATES ||
      s->captured_sample_count > LS_ANIMATION_SELECTION_MAX_SAMPLES ||
      s->candidates_truncated > 1u)
    return -1;
  if (s->command_count == 0u) {
    if (s->selected_command_index != UINT32_MAX) return -1;
  } else if (s->selected_command_index != UINT32_MAX &&
             s->selected_command_index >= s->command_count) {
    return -1;
  }
  if (s->animation_name_length >= LS_ANIMATION_SELECTION_NAME_CAPACITY) return -1;
  if (s->animation_name[s->animation_name_length] != '\0') return -1;
  if (s->captured_sample_count > s->original_position_sample_count) return -1;
  if (!isfinite(s->incoming_movement.x) || !isfinite(s->incoming_movement.y) ||
      !isfinite(s->outgoing_movement.x) || !isfinite(s->outgoing_movement.y) ||
      !isfinite(s->rotation_smuggle_offset_radians) ||
      !isfinite(s->query.look_at_relative.x) || !isfinite(s->query.look_at_relative.y) ||
      !isfinite(s->query.incoming_body_direction.x) ||
      !isfinite(s->query.incoming_body_direction.y) ||
      !isfinite(s->query.incoming_ball_direction.x) ||
      !isfinite(s->query.incoming_ball_direction.y) ||
      !isfinite(s->query.outgoing_ball_direction.x) ||
      !isfinite(s->query.outgoing_ball_direction.y))
    return -1;

  for (uint32_t i = 0; i < s->command_count; ++i) {
    const LSAnimationSelectionCommand* c = &s->commands[i];
    if (!isfinite(c->desired_direction.x) || !isfinite(c->desired_direction.y) ||
        !isfinite(c->desired_velocity) || !isfinite(c->desired_look_at.x) ||
        !isfinite(c->desired_look_at.y) || !isfinite(c->desired_trip_direction.x) ||
        !isfinite(c->desired_trip_direction.y))
      return -1;
  }
  for (uint32_t i = 0; i < s->captured_sample_count; ++i) {
    const LSAnimationSelectionSample* sample = &s->samples[i];
    if (sample->sample_index >= s->original_position_sample_count ||
        !isfinite(sample->position.x) || !isfinite(sample->position.y))
      return -1;
    if (i > 0 && sample->sample_index <= s->samples[i - 1].sample_index) return -1;
  }

  if (s->outcome == LS_ANIM_SELECTION_OUTCOME_SELECTED ||
      s->outcome == LS_ANIM_SELECTION_OUTCOME_MOVEMENT_IDLE_FALLBACK) {
    if (s->selected_animation_id < 0 || s->selected_command_index == UINT32_MAX ||
        s->selected_frame_count == 0u ||
        s->selected_start_frame >= s->selected_frame_count ||
        s->animation_collection_revision == 0u)
      return -1;
    uint32_t found = 0u;
    for (uint32_t i = 0; i < s->candidate_count; ++i)
      if (s->candidate_ids[i] == s->selected_animation_id) found = 1u;
    if (!found && s->candidate_count != 0u && !s->candidates_truncated) return -1;
  } else if (s->selected_animation_id != LS_ANIMATION_SELECTION_NONE) {
    return -1;
  }
  return 0;
}

#endif
