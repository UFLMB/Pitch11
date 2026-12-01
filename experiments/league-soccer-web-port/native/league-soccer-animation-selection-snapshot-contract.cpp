#include "league-soccer-animation-selection-snapshot.h"

#include <cassert>
#include <cmath>
#include <cstdint>
#include <cstring>
#include <limits>

static LSAnimationSelectionSnapshot valid_selected_snapshot() {
  LSAnimationSelectionSnapshot s{};
  s.schema_version = LS_ANIMATION_SELECTION_SCHEMA_VERSION;
  s.valid = 1;
  s.capture_sequence = 17;
  s.simulation_tick = 9001;
  s.team_id = 1;
  s.player_id = 9;
  s.interruption_cause = 2;
  s.outcome = LS_ANIM_SELECTION_OUTCOME_SELECTED;
  s.command_queue_count = 2;
  s.command_count = 2;
  s.selected_command_index = 1;
  s.selected_command_valid = 1;
  s.commands[0].function_type = 0;
  s.commands[0].desired_velocity = 4.0f;
  s.commands[0].flags = LS_ANIM_COMMAND_USE_DESIRED_MOVEMENT;
  s.commands[0].touch_target_player_id = LS_ANIMATION_SELECTION_PLAYER_NONE;
  s.commands[0].touch_forced_target_player_id = LS_ANIMATION_SELECTION_PLAYER_NONE;
  s.commands[1].function_type = 0;
  s.commands[1].desired_velocity = 4.0f; /* duplicate values; preserve actual queue index */
  s.commands[1].flags = LS_ANIM_COMMAND_USE_TOUCH_INFO | LS_ANIM_COMMAND_USE_TRIP_TYPE;
  s.commands[1].touch_target_player_id = 17;
  s.commands[1].touch_forced_target_player_id = LS_ANIMATION_SELECTION_PLAYER_NONE;
  s.commands[1].touch_input_direction = {0.0f, -1.0f};
  s.commands[1].touch_desired_direction = {1.0f, 0.0f};
  s.selected_command = s.commands[1];
  s.rejected_animation_id = LS_ANIMATION_SELECTION_NONE;
  s.query.filter_flags = LS_ANIM_QUERY_BY_FUNCTION_TYPE | LS_ANIM_QUERY_BY_INCOMING_VELOCITY |
                         LS_ANIM_QUERY_INCOMING_VELOCITY_STRICT;
  s.query.pickup_ball = 1;
  s.property_count = 2;
  s.properties[0].key_length = 21;
  std::memcpy(s.properties[0].key, "incoming_retain_state", 22);
  s.properties[0].value_length = 4;
  std::memcpy(s.properties[0].value, "keep", 5);
  s.properties[1].key_length = 22;
  std::memcpy(s.properties[1].key, "incoming_special_state", 23);
  s.properties[1].value_length = 5;
  std::memcpy(s.properties[1].value, "stand", 6);
  s.animation_collection_revision = 1234;
  s.candidate_count = 3;
  s.candidate_ids[0] = 4;
  s.candidate_ids[1] = 11;
  s.candidate_ids[2] = 19;
  s.selected_animation_id = 11;
  s.selected_function_type = 0;
  s.selected_start_frame = 0;
  s.selected_frame_count = 32;
  s.animation_name_length = 9;
  std::memcpy(s.animation_name, "run_cycle", 10);
  s.generated_position_sample_count = 120;
  s.generated_captured_sample_count = 3;
  s.generated_samples[0] = {0, {0.0f, 0.0f}};
  s.generated_samples[1] = {60, {0.25f, 0.5f}};
  s.generated_samples[2] = {119, {0.5f, 1.0f}};
  s.source_animation_position_sample_count = 80;
  s.source_animation_captured_sample_count = 3;
  s.source_animation_samples[0] = {0, {0.0f, 0.0f}};
  s.source_animation_samples[1] = {40, {0.2f, 0.4f}};
  s.source_animation_samples[2] = {79, {0.4f, 0.8f}};
  s.incoming_movement = {1.0f, 0.0f};
  s.outgoing_movement = {4.0f, 0.0f};
  s.rotation_smuggle_offset_radians = 0.125f;
  return s;
}

int main() {
  static_assert(sizeof(LSAnimationSelectionVec2) == 8);
  static_assert(sizeof(LSAnimationSelectionCommand) == 96);
  static_assert(sizeof(LSAnimationSelectionSample) == 12);
  static_assert(offsetof(LSAnimationSelectionSnapshot, commands) == 60);
  static_assert(offsetof(LSAnimationSelectionSnapshot, query) == 1692);

  LSAnimationSelectionSnapshot s = valid_selected_snapshot();
  assert(ls_animation_selection_snapshot_validate(&s) == 0);
  assert(s.selected_command_index == 1); /* not inferred from duplicate command values */
  assert(s.commands[1].touch_target_player_id == 17);
  assert(s.selected_command_valid == 1 && s.selected_command.touch_target_player_id == 17);
  assert(s.property_count == 2 && s.properties[0].key_length == 21);
  assert(s.candidate_ids[0] == 4 && s.candidate_ids[1] == 11 && s.candidate_ids[2] == 19);
  assert(s.generated_samples[1].sample_index == 60);
  assert(s.source_animation_samples[1].sample_index == 40);
  assert(ls_animation_selection_snapshot_validate(nullptr) == -1);

  LSAnimationSelectionSnapshot invalid = s;
  invalid.schema_version++;
  assert(ls_animation_selection_snapshot_validate(&invalid) == -1);
  invalid = s; invalid.valid = 0;
  assert(ls_animation_selection_snapshot_validate(&invalid) == -1);
  invalid = s; invalid.command_count = LS_ANIMATION_SELECTION_MAX_COMMANDS + 1;
  assert(ls_animation_selection_snapshot_validate(&invalid) == -1);
  invalid = s; invalid.candidate_count = LS_ANIMATION_SELECTION_MAX_CANDIDATES + 1;
  assert(ls_animation_selection_snapshot_validate(&invalid) == -1);
  invalid = s; invalid.generated_captured_sample_count = LS_ANIMATION_SELECTION_MAX_SAMPLES + 1;
  assert(ls_animation_selection_snapshot_validate(&invalid) == -1);
  invalid = s; invalid.command_queue_count = 1;
  assert(ls_animation_selection_snapshot_validate(&invalid) == -1);
  invalid = s; invalid.selected_command_valid = 0;
  assert(ls_animation_selection_snapshot_validate(&invalid) == -1);
  invalid = s; invalid.commands_truncated = 1;
  assert(ls_animation_selection_snapshot_validate(&invalid) == -1);
  invalid = s; invalid.command_queue_count = 20;
  invalid.command_count = LS_ANIMATION_SELECTION_MAX_COMMANDS;
  invalid.commands_truncated = 1;
  invalid.selected_command_index = 19;
  assert(ls_animation_selection_snapshot_validate(&invalid) == 0);
  invalid = s; invalid.commands[0].flags = 0x80000000u;
  assert(ls_animation_selection_snapshot_validate(&invalid) == -1);
  invalid = s; invalid.query.filter_flags = 0x80000000u;
  assert(ls_animation_selection_snapshot_validate(&invalid) == -1);
  invalid = s; invalid.property_count = LS_ANIMATION_SELECTION_MAX_PROPERTIES + 1;
  assert(ls_animation_selection_snapshot_validate(&invalid) == -1);
  invalid = s; invalid.properties[0].key[invalid.properties[0].key_length] = 'x';
  assert(ls_animation_selection_snapshot_validate(&invalid) == -1);
  invalid = s; invalid.properties[1].key[0] = 'a';
  assert(ls_animation_selection_snapshot_validate(&invalid) == -1);
  invalid = s; invalid.properties_truncated = 2;
  assert(ls_animation_selection_snapshot_validate(&invalid) == -1);
  invalid = s; invalid.commands[1].touch_input_power = std::numeric_limits<float>::quiet_NaN();
  assert(ls_animation_selection_snapshot_validate(&invalid) == -1);
  invalid = s; invalid.selected_command_index = 2;
  assert(ls_animation_selection_snapshot_validate(&invalid) == -1);
  invalid = s; invalid.candidate_ids[1] = 12;
  assert(ls_animation_selection_snapshot_validate(&invalid) == -1);
  invalid = s; invalid.source_animation_captured_sample_count = LS_ANIMATION_SELECTION_MAX_SAMPLES + 1;
  assert(ls_animation_selection_snapshot_validate(&invalid) == -1);
  invalid = s; invalid.source_animation_samples[1].sample_index = 80;
  assert(ls_animation_selection_snapshot_validate(&invalid) == -1);
  invalid = s; invalid.source_animation_samples[2].sample_index = 40;
  assert(ls_animation_selection_snapshot_validate(&invalid) == -1);
  invalid = s; invalid.source_animation_samples[0].position.x = std::numeric_limits<float>::quiet_NaN();
  assert(ls_animation_selection_snapshot_validate(&invalid) == -1);
  invalid = s; invalid.generated_samples[1].sample_index = 120;
  assert(ls_animation_selection_snapshot_validate(&invalid) == -1);
  invalid = s; invalid.generated_samples[2].sample_index = 60;
  assert(ls_animation_selection_snapshot_validate(&invalid) == -1);
  invalid = s; invalid.generated_samples[0].position.x = std::numeric_limits<float>::quiet_NaN();
  assert(ls_animation_selection_snapshot_validate(&invalid) == -1);
  invalid = s; invalid.commands[0].desired_velocity = std::numeric_limits<float>::infinity();
  assert(ls_animation_selection_snapshot_validate(&invalid) == -1);
  invalid = s; invalid.rotation_smuggle_offset_radians = std::numeric_limits<float>::quiet_NaN();
  assert(ls_animation_selection_snapshot_validate(&invalid) == -1);
  invalid = s; invalid.animation_name_length = LS_ANIMATION_SELECTION_NAME_CAPACITY;
  assert(ls_animation_selection_snapshot_validate(&invalid) == -1);
  invalid = s; invalid.animation_name[invalid.animation_name_length] = 'x';
  assert(ls_animation_selection_snapshot_validate(&invalid) == -1);
  invalid = s; invalid.selected_start_frame = invalid.selected_frame_count;
  assert(ls_animation_selection_snapshot_validate(&invalid) == -1);
  invalid = s; invalid.animation_collection_revision = 0;
  assert(ls_animation_selection_snapshot_validate(&invalid) == -1);

  /* The capture can explicitly mark candidate truncation without reordering. */
  invalid = s; invalid.candidates_truncated = 1;
  invalid.candidate_count = LS_ANIMATION_SELECTION_MAX_CANDIDATES;
  invalid.selected_animation_id = 999; /* valid selected ID may be beyond the captured prefix */
  assert(ls_animation_selection_snapshot_validate(&invalid) == 0);

  /* Failed selection has no selected command/animation sentinel. */
  LSAnimationSelectionSnapshot failed{};
  failed.schema_version = LS_ANIMATION_SELECTION_SCHEMA_VERSION;
  failed.valid = 1;
  failed.outcome = LS_ANIM_SELECTION_OUTCOME_NO_CANDIDATE;
  failed.selected_command_index = UINT32_MAX;
  failed.selected_animation_id = LS_ANIMATION_SELECTION_NONE;
  failed.rejected_animation_id = LS_ANIMATION_SELECTION_NONE;
  assert(ls_animation_selection_snapshot_validate(&failed) == 0);

  /* Requeue rejection must not pretend a candidate was selected. */
  failed.outcome = LS_ANIM_SELECTION_OUTCOME_REQUEUE_REJECTED;
  failed.rejected_animation_id = 7;
  failed.rejection_stage = LS_ANIM_REJECTION_STAGE_SAME_QUADRANT_REQUEUE;
  assert(ls_animation_selection_snapshot_validate(&failed) == 0);
  failed.selected_animation_id = 7;
  assert(ls_animation_selection_snapshot_validate(&failed) == -1);
  failed.selected_animation_id = LS_ANIMATION_SELECTION_NONE;
  failed.outcome = LS_ANIM_SELECTION_OUTCOME_PRE_QUERY_REJECTED;
  failed.rejected_animation_id = LS_ANIMATION_SELECTION_NONE;
  failed.rejection_stage = LS_ANIM_REJECTION_STAGE_REQUEUE_GUARD;
  assert(ls_animation_selection_snapshot_validate(&failed) == 0);
  failed.outcome = LS_ANIM_SELECTION_OUTCOME_SUITABILITY_REJECTED;
  failed.rejection_stage = LS_ANIM_REJECTION_STAGE_MOVEMENT_SUITABILITY;
  assert(ls_animation_selection_snapshot_validate(&failed) == 0);
  failed.outcome = LS_ANIM_SELECTION_OUTCOME_SELECTION_FAILED;
  failed.rejection_stage = LS_ANIM_REJECTION_STAGE_NEED_TOUCH;
  assert(ls_animation_selection_snapshot_validate(&failed) == 0);
  failed.rejection_stage = LS_ANIM_REJECTION_STAGE_REQUEUE_GUARD;
  assert(ls_animation_selection_snapshot_validate(&failed) == -1);

  /* Empty command list requires the explicit no-command sentinel. */
  failed.selected_animation_id = LS_ANIMATION_SELECTION_NONE;
  failed.selected_command_index = 0;
  assert(ls_animation_selection_snapshot_validate(&failed) == -1);
  failed.selected_command_index = UINT32_MAX;
  failed.rejection_stage = LS_ANIM_REJECTION_STAGE_NONE;
  assert(ls_animation_selection_snapshot_validate(&failed) == 0);

  /* Zero captured samples are valid even when the source/generated arrays are larger. */
  s.generated_captured_sample_count = 0;
  s.source_animation_captured_sample_count = 0;
  assert(ls_animation_selection_snapshot_validate(&s) == 0);

  return 0;
}
