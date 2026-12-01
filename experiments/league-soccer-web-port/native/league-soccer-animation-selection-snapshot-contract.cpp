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
  s.command_count = 2;
  s.selected_command_index = 1;
  s.commands[0].function_type = 0;
  s.commands[0].desired_velocity = 4.0f;
  s.commands[1].function_type = 0;
  s.commands[1].desired_velocity = 4.0f; /* duplicate values; preserve actual queue index */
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
  s.original_position_sample_count = 120;
  s.captured_sample_count = 3;
  s.samples[0] = {0, {0.0f, 0.0f}};
  s.samples[1] = {60, {0.25f, 0.5f}};
  s.samples[2] = {119, {0.5f, 1.0f}};
  s.incoming_movement = {1.0f, 0.0f};
  s.outgoing_movement = {4.0f, 0.0f};
  s.rotation_smuggle_offset_radians = 0.125f;
  return s;
}

int main() {
  static_assert(sizeof(LSAnimationSelectionVec2) == 8);
  static_assert(sizeof(LSAnimationSelectionCommand) == 56);
  static_assert(sizeof(LSAnimationSelectionSample) == 16);
  static_assert(offsetof(LSAnimationSelectionSnapshot, commands) == 48);
  static_assert(offsetof(LSAnimationSelectionSnapshot, query) == 944);

  LSAnimationSelectionSnapshot s = valid_selected_snapshot();
  assert(ls_animation_selection_snapshot_validate(&s) == 0);
  assert(s.selected_command_index == 1); /* not inferred from duplicate command values */
  assert(s.candidate_ids[0] == 4 && s.candidate_ids[1] == 11 && s.candidate_ids[2] == 19);
  assert(s.samples[1].sample_index == 60);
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
  invalid = s; invalid.captured_sample_count = LS_ANIMATION_SELECTION_MAX_SAMPLES + 1;
  assert(ls_animation_selection_snapshot_validate(&invalid) == -1);
  invalid = s; invalid.selected_command_index = 2;
  assert(ls_animation_selection_snapshot_validate(&invalid) == -1);
  invalid = s; invalid.candidate_ids[1] = 12;
  assert(ls_animation_selection_snapshot_validate(&invalid) == -1);
  invalid = s; invalid.samples[1].sample_index = 120;
  assert(ls_animation_selection_snapshot_validate(&invalid) == -1);
  invalid = s; invalid.samples[2].sample_index = 60;
  assert(ls_animation_selection_snapshot_validate(&invalid) == -1);
  invalid = s; invalid.samples[0].position.x = std::numeric_limits<float>::quiet_NaN();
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
  assert(ls_animation_selection_snapshot_validate(&failed) == 0);

  /* Requeue rejection must not pretend a candidate was selected. */
  failed.outcome = LS_ANIM_SELECTION_OUTCOME_REQUEUE_REJECTED;
  assert(ls_animation_selection_snapshot_validate(&failed) == 0);
  failed.selected_animation_id = 7;
  assert(ls_animation_selection_snapshot_validate(&failed) == -1);

  /* Empty command list requires the explicit no-command sentinel. */
  failed.selected_animation_id = LS_ANIMATION_SELECTION_NONE;
  failed.selected_command_index = 0;
  assert(ls_animation_selection_snapshot_validate(&failed) == -1);
  failed.selected_command_index = UINT32_MAX;
  assert(ls_animation_selection_snapshot_validate(&failed) == 0);

  /* Zero captured samples is valid even when the source cache is larger. */
  s.captured_sample_count = 0;
  assert(ls_animation_selection_snapshot_validate(&s) == 0);

  return 0;
}
