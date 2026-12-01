#ifndef PITCH11_LEAGUE_SOCCER_ANIMATION_SELECTION_SNAPSHOT_H
#define PITCH11_LEAGUE_SOCCER_ANIMATION_SELECTION_SNAPSHOT_H

#include <math.h>
#include <stddef.h>
#include <stdint.h>

#ifdef __cplusplus
extern "C" {
#endif

#define LS_ANIMATION_SELECTION_SCHEMA_VERSION 6u
#define LS_ANIMATION_SELECTION_MAX_COMMANDS 16u
#define LS_ANIMATION_SELECTION_MAX_CANDIDATES 128u
#define LS_ANIMATION_SELECTION_MAX_SAMPLES 8u
#define LS_ANIMATION_SELECTION_MAX_PROPERTIES 16u
#define LS_ANIMATION_SELECTION_PROPERTY_CAPACITY 64u
#define LS_ANIMATION_SELECTION_NAME_CAPACITY 64u
#define LS_ANIMATION_SELECTION_NONE (-1)
#define LS_ANIMATION_SELECTION_PLAYER_NONE (-1)

/* PlayerCommand presence/behavior bits. */
#define LS_ANIM_COMMAND_USE_DESIRED_MOVEMENT (1u << 0)
#define LS_ANIM_COMMAND_USE_DESIRED_LOOK_AT (1u << 1)
#define LS_ANIM_COMMAND_USE_TOUCH_INFO (1u << 2)
#define LS_ANIM_COMMAND_ONLY_DEFLECT_PICKUP (1u << 3)
#define LS_ANIM_COMMAND_USE_TRIP_TYPE (1u << 4)
#define LS_ANIM_COMMAND_USE_TRIP_DIRECTION (1u << 5)
#define LS_ANIM_COMMAND_USE_SPECIAL_VAR1 (1u << 6)
#define LS_ANIM_COMMAND_USE_SPECIAL_VAR2 (1u << 7)
#define LS_ANIM_COMMAND_KNOWN_FLAGS ((1u << 8) - 1u)

/* CrudeSelectionQuery enable/behavior bits, matching the pinned upstream fields. */
#define LS_ANIM_QUERY_BY_FUNCTION_TYPE (1u << 0)
#define LS_ANIM_QUERY_BY_FOOT (1u << 1)
#define LS_ANIM_QUERY_HEED_FORCED_FOOT (1u << 2)
#define LS_ANIM_QUERY_BY_SIDE (1u << 3)
#define LS_ANIM_QUERY_ALLOW_LAST_DITCH (1u << 4)
#define LS_ANIM_QUERY_BY_INCOMING_VELOCITY (1u << 5)
#define LS_ANIM_QUERY_INCOMING_VELOCITY_STRICT (1u << 6)
#define LS_ANIM_QUERY_NO_DRIBBLE_TO_IDLE (1u << 7)
#define LS_ANIM_QUERY_NO_DRIBBLE_TO_SPRINT (1u << 8)
#define LS_ANIM_QUERY_INCOMING_VELOCITY_LINEAR (1u << 9)
#define LS_ANIM_QUERY_BY_OUTGOING_VELOCITY (1u << 10)
#define LS_ANIM_QUERY_BY_PICKUP_BALL (1u << 11)
#define LS_ANIM_QUERY_BY_INCOMING_BODY_DIRECTION (1u << 12)
#define LS_ANIM_QUERY_INCOMING_BODY_STRICT (1u << 13)
#define LS_ANIM_QUERY_INCOMING_BODY_LINEAR (1u << 14)
#define LS_ANIM_QUERY_BY_INCOMING_BALL_DIRECTION (1u << 15)
#define LS_ANIM_QUERY_BY_OUTGOING_BALL_DIRECTION (1u << 16)
#define LS_ANIM_QUERY_BY_TRIP_TYPE (1u << 17)
#define LS_ANIM_QUERY_KNOWN_FLAGS ((1u << 18) - 1u)

enum LSAnimationSelectionOutcome {
  LS_ANIM_SELECTION_OUTCOME_NONE = 0,
  LS_ANIM_SELECTION_OUTCOME_SELECTED = 1,
  LS_ANIM_SELECTION_OUTCOME_MOVEMENT_IDLE_FALLBACK = 2,
  LS_ANIM_SELECTION_OUTCOME_REQUEUE_REJECTED = 3,
  LS_ANIM_SELECTION_OUTCOME_NO_CANDIDATE = 4,
  LS_ANIM_SELECTION_OUTCOME_SELECTION_FAILED = 5,
  LS_ANIM_SELECTION_OUTCOME_PRE_QUERY_REJECTED = 6,
  LS_ANIM_SELECTION_OUTCOME_SUITABILITY_REJECTED = 7
};

enum LSAnimationSelectionRejectionStage {
  LS_ANIM_REJECTION_STAGE_NONE = 0,
  LS_ANIM_REJECTION_STAGE_BALL_DISTANCE = 1,
  LS_ANIM_REJECTION_STAGE_BALL_MOVING_AWAY = 2,
  LS_ANIM_REJECTION_STAGE_BALL_PREDICTION_DIVERGENCE = 3,
  LS_ANIM_REJECTION_STAGE_REQUEUE_GUARD = 4,
  LS_ANIM_REJECTION_STAGE_MOVEMENT_SUITABILITY = 5,
  LS_ANIM_REJECTION_STAGE_NEED_TOUCH = 6,
  LS_ANIM_REJECTION_STAGE_SAME_QUADRANT_REQUEUE = 7,
  LS_ANIM_REJECTION_STAGE_UNCLASSIFIED = 255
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

  /* TouchInfo values; pointer targets are represented only by stable IDs. */
  LSAnimationSelectionVec2 touch_input_direction;
  float touch_input_power;
  float touch_auto_direction_bias;
  float touch_auto_power_bias;
  LSAnimationSelectionVec2 touch_desired_direction;
  float touch_desired_power;
  int32_t touch_target_player_id;
  int32_t touch_forced_target_player_id;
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
  int32_t pickup_ball;
  LSAnimationSelectionVec2 look_at_relative;
  LSAnimationSelectionVec2 incoming_body_direction;
  LSAnimationSelectionVec2 incoming_ball_direction;
  LSAnimationSelectionVec2 outgoing_ball_direction;
} LSAnimationSelectionQuery;

typedef struct LSAnimationSelectionSample {
  uint32_t sample_index;
  LSAnimationSelectionVec2 position;
} LSAnimationSelectionSample;

typedef struct LSAnimationSelectionProperty {
  uint32_t key_length;
  char key[LS_ANIMATION_SELECTION_PROPERTY_CAPACITY];
  uint32_t value_length;
  char value[LS_ANIMATION_SELECTION_PROPERTY_CAPACITY];
} LSAnimationSelectionProperty;

typedef struct LSAnimationSelectionSnapshot {
  uint32_t schema_version;
  uint32_t valid;
  uint64_t capture_sequence;
  uint64_t simulation_tick;
  int32_t team_id;
  int32_t player_id;
  int32_t interruption_cause;
  uint32_t outcome;

  uint32_t command_queue_count;
  uint32_t command_count;
  uint32_t commands_truncated;
  uint32_t selected_command_index;
  uint32_t selected_command_valid;
  LSAnimationSelectionCommand commands[LS_ANIMATION_SELECTION_MAX_COMMANDS];
  LSAnimationSelectionCommand selected_command;

  LSAnimationSelectionQuery query;
  uint32_t property_count;
  uint32_t properties_truncated;
  LSAnimationSelectionProperty properties[LS_ANIMATION_SELECTION_MAX_PROPERTIES];

  uint32_t candidate_count;
  uint32_t candidates_truncated;
  uint64_t animation_collection_revision;
  int32_t candidate_ids[LS_ANIMATION_SELECTION_MAX_CANDIDATES];

  int32_t selected_animation_id;
  int32_t rejected_animation_id;
  uint32_t rejection_stage;
  int32_t selected_function_type;
  uint32_t selected_start_frame;
  uint32_t selected_frame_count;
  uint32_t animation_name_length;
  uint32_t animation_name_truncated;
  char animation_name[LS_ANIMATION_SELECTION_NAME_CAPACITY];

  uint32_t generated_position_sample_count;
  uint32_t generated_captured_sample_count;
  LSAnimationSelectionSample generated_samples[LS_ANIMATION_SELECTION_MAX_SAMPLES];
  uint32_t source_animation_position_sample_count;
  uint32_t source_animation_captured_sample_count;
  LSAnimationSelectionSample source_animation_samples[LS_ANIMATION_SELECTION_MAX_SAMPLES];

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
static_assert(sizeof(LSAnimationSelectionCommand) == 96, "Animation command ABI changed");
static_assert(sizeof(LSAnimationSelectionQuery) == 68, "Animation query ABI changed");
static_assert(sizeof(LSAnimationSelectionSample) == 12, "Animation sample ABI changed");
static_assert(sizeof(LSAnimationSelectionProperty) == 136, "Animation property ABI changed");
static_assert(offsetof(LSAnimationSelectionSnapshot, commands) == 60,
              "Animation snapshot command offset changed");
static_assert(offsetof(LSAnimationSelectionSnapshot, query) ==
                  60 + sizeof(LSAnimationSelectionCommand) * (LS_ANIMATION_SELECTION_MAX_COMMANDS + 1u),
              "Animation snapshot query offset changed");
#endif

/* Returns zero only for a structurally valid record. Does not mutate the record. */
static inline int32_t ls_animation_selection_snapshot_validate(
    const LSAnimationSelectionSnapshot* s) {
  if (!s || s->schema_version != LS_ANIMATION_SELECTION_SCHEMA_VERSION ||
      s->valid != 1u || s->outcome < LS_ANIM_SELECTION_OUTCOME_SELECTED ||
      s->outcome > LS_ANIM_SELECTION_OUTCOME_SUITABILITY_REJECTED)
    return -1;

  if (s->command_count > LS_ANIMATION_SELECTION_MAX_COMMANDS ||
      s->candidate_count > LS_ANIMATION_SELECTION_MAX_CANDIDATES ||
      s->generated_captured_sample_count > LS_ANIMATION_SELECTION_MAX_SAMPLES ||
      s->source_animation_captured_sample_count > LS_ANIMATION_SELECTION_MAX_SAMPLES ||
      s->property_count > LS_ANIMATION_SELECTION_MAX_PROPERTIES ||
      s->command_count > s->command_queue_count || s->commands_truncated > 1u ||
      s->commands_truncated != (s->command_queue_count > s->command_count ? 1u : 0u) ||
      s->selected_command_valid > 1u ||
      s->properties_truncated > 1u || s->candidates_truncated > 1u ||
      s->animation_name_truncated > 1u ||
      (s->query.filter_flags & ~LS_ANIM_QUERY_KNOWN_FLAGS) != 0u)
    return -1;

  if (s->command_queue_count == 0u) {
    if (s->selected_command_index != UINT32_MAX || s->selected_command_valid != 0u) return -1;
  } else if (s->selected_command_index != UINT32_MAX) {
    if (s->selected_command_index >= s->command_queue_count || s->selected_command_valid != 1u ||
        (s->selected_command_index >= s->command_count && !s->commands_truncated))
      return -1;
  } else if (s->selected_command_valid != 0u) {
    return -1;
  }

  if (s->animation_name_length >= LS_ANIMATION_SELECTION_NAME_CAPACITY ||
      s->animation_name[s->animation_name_length] != '\0' ||
      s->generated_captured_sample_count > s->generated_position_sample_count ||
      s->source_animation_captured_sample_count > s->source_animation_position_sample_count ||
      (s->query.pickup_ball != 0 && s->query.pickup_ball != 1))
    return -1;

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
    if ((c->flags & ~LS_ANIM_COMMAND_KNOWN_FLAGS) != 0u ||
        !isfinite(c->desired_direction.x) || !isfinite(c->desired_direction.y) ||
        !isfinite(c->desired_velocity) || !isfinite(c->desired_look_at.x) ||
        !isfinite(c->desired_look_at.y) || !isfinite(c->desired_trip_direction.x) ||
        !isfinite(c->desired_trip_direction.y) ||
        !isfinite(c->touch_input_direction.x) || !isfinite(c->touch_input_direction.y) ||
        !isfinite(c->touch_input_power) || !isfinite(c->touch_auto_direction_bias) ||
        !isfinite(c->touch_auto_power_bias) || !isfinite(c->touch_desired_direction.x) ||
        !isfinite(c->touch_desired_direction.y) || !isfinite(c->touch_desired_power))
      return -1;
  }

  if (s->selected_command_valid == 1u) {
    const LSAnimationSelectionCommand* c = &s->selected_command;
    if ((c->flags & ~LS_ANIM_COMMAND_KNOWN_FLAGS) != 0u ||
        !isfinite(c->desired_direction.x) || !isfinite(c->desired_direction.y) ||
        !isfinite(c->desired_velocity) || !isfinite(c->desired_look_at.x) ||
        !isfinite(c->desired_look_at.y) || !isfinite(c->desired_trip_direction.x) ||
        !isfinite(c->desired_trip_direction.y) ||
        !isfinite(c->touch_input_direction.x) || !isfinite(c->touch_input_direction.y) ||
        !isfinite(c->touch_input_power) || !isfinite(c->touch_auto_direction_bias) ||
        !isfinite(c->touch_auto_power_bias) || !isfinite(c->touch_desired_direction.x) ||
        !isfinite(c->touch_desired_direction.y) || !isfinite(c->touch_desired_power))
      return -1;
  }

  for (uint32_t i = 0; i < s->property_count; ++i) {
    const LSAnimationSelectionProperty* p = &s->properties[i];
    if (p->key_length >= LS_ANIMATION_SELECTION_PROPERTY_CAPACITY ||
        p->value_length >= LS_ANIMATION_SELECTION_PROPERTY_CAPACITY ||
        p->key[p->key_length] != '\0' || p->value[p->value_length] != '\0')
      return -1;
    if (i > 0) {
      const LSAnimationSelectionProperty* previous = &s->properties[i - 1];
      uint32_t common = p->key_length < previous->key_length ? p->key_length : previous->key_length;
      int order = 0;
      for (uint32_t j = 0; j < common && order == 0; ++j)
        order = (unsigned char)previous->key[j] - (unsigned char)p->key[j];
      if (order > 0 || (order == 0 && previous->key_length >= p->key_length)) return -1;
    }
  }

  for (uint32_t i = 0; i < s->generated_captured_sample_count; ++i) {
    const LSAnimationSelectionSample* sample = &s->generated_samples[i];
    if (sample->sample_index >= s->generated_position_sample_count ||
        !isfinite(sample->position.x) || !isfinite(sample->position.y))
      return -1;
    if (i > 0 && sample->sample_index <= s->generated_samples[i - 1].sample_index) return -1;
  }
  for (uint32_t i = 0; i < s->source_animation_captured_sample_count; ++i) {
    const LSAnimationSelectionSample* sample = &s->source_animation_samples[i];
    if (sample->sample_index >= s->source_animation_position_sample_count ||
        !isfinite(sample->position.x) || !isfinite(sample->position.y))
      return -1;
    if (i > 0 && sample->sample_index <= s->source_animation_samples[i - 1].sample_index)
      return -1;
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

  if (s->outcome == LS_ANIM_SELECTION_OUTCOME_REQUEUE_REJECTED) {
    if (s->rejected_animation_id < 0 ||
        s->rejection_stage != LS_ANIM_REJECTION_STAGE_SAME_QUADRANT_REQUEUE)
      return -1;
  } else if (s->outcome == LS_ANIM_SELECTION_OUTCOME_PRE_QUERY_REJECTED) {
    if (s->rejection_stage == LS_ANIM_REJECTION_STAGE_NONE ||
        s->rejection_stage == LS_ANIM_REJECTION_STAGE_SAME_QUADRANT_REQUEUE)
      return -1;
  } else if (s->outcome == LS_ANIM_SELECTION_OUTCOME_SUITABILITY_REJECTED) {
    if (s->rejection_stage != LS_ANIM_REJECTION_STAGE_MOVEMENT_SUITABILITY)
      return -1;
  } else if (s->outcome == LS_ANIM_SELECTION_OUTCOME_SELECTION_FAILED) {
    if (s->rejected_animation_id != LS_ANIMATION_SELECTION_NONE ||
        (s->rejection_stage != LS_ANIM_REJECTION_STAGE_NONE &&
         s->rejection_stage != LS_ANIM_REJECTION_STAGE_NEED_TOUCH))
      return -1;
  } else if (s->rejected_animation_id != LS_ANIMATION_SELECTION_NONE ||
             s->rejection_stage != LS_ANIM_REJECTION_STAGE_NONE) {
    return -1;
  }
  return 0;
}

#endif
