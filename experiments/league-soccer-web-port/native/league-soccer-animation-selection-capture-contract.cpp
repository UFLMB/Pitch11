#include "league-soccer-animation-selection-snapshot.hpp"

#include <array>
#include <cassert>
#include <cstdint>
#include <string>
#include <vector>

namespace {

using namespace league_soccer_animation_snapshot;

CaptureContext make_context(uint64_t tick) {
  CaptureContext context{};
  context.snapshot.schema_version = LS_ANIMATION_SELECTION_SCHEMA_VERSION;
  context.snapshot.valid = 1u;
  context.snapshot.simulation_tick = tick;
  context.snapshot.team_id = 1;
  context.snapshot.player_id = 9;
  context.snapshot.selected_animation_id = LS_ANIMATION_SELECTION_NONE;
  context.snapshot.rejected_animation_id = LS_ANIMATION_SELECTION_NONE;
  context.snapshot.command_queue_count = 1u;
  context.snapshot.command_count = 1u;
  context.snapshot.selected_command_index = 0u;
  context.snapshot.selected_command_valid = 1u;
  return context;
}

LSAnimationSelectionSnapshot read_only_record() {
  std::array<LSAnimationSelectionSnapshot, 1> records{};
  assert(league_soccer_copy_animation_selection_snapshots(records.data(), 1u) == 1u);
  return records[0];
}

CrudeSelectionQuery make_query() {
  CrudeSelectionQuery query;
  query.functionType = static_cast<e_FunctionType>(0);
  query.incomingVelocity = static_cast<e_Velocity>(0);
  query.outgoingVelocity = static_cast<e_Velocity>(0);
  query.tripType = 0;
  query.lookAtVecRel = blunted::Vector3(0.0f, 0.0f, 0.0f);
  query.incomingBodyDirection = blunted::Vector3(0.0f, 0.0f, 0.0f);
  query.incomingBallDirection = blunted::Vector3(0.0f, 0.0f, 0.0f);
  query.outgoingBallDirection = blunted::Vector3(0.0f, 0.0f, 0.0f);
  return query;
}

struct FakeCollection {
  uint64_t GetRevision() const { return 73u; }
};

struct FakeAnimation {
  int GetFrameCount() const { return 8; }
  const std::string& GetNameRef() const { return name; }
  std::string name = "fixture-run-forward";
};

void test_pre_query_rejections() {
  const std::array<uint32_t, 14> stages = {
      LS_ANIM_REJECTION_STAGE_BALL_DISTANCE,
      LS_ANIM_REJECTION_STAGE_BALL_MOVING_AWAY,
      LS_ANIM_REJECTION_STAGE_BALL_PREDICTION_DIVERGENCE,
      LS_ANIM_REJECTION_STAGE_REQUEUE_GUARD,
      LS_ANIM_REJECTION_STAGE_REQUEUE_GUARD,
      LS_ANIM_REJECTION_STAGE_REQUEUE_GUARD,
      LS_ANIM_REJECTION_STAGE_REQUEUE_GUARD,
      LS_ANIM_REJECTION_STAGE_REQUEUE_GUARD,
      LS_ANIM_REJECTION_STAGE_REQUEUE_GUARD,
      LS_ANIM_REJECTION_STAGE_REQUEUE_GUARD,
      LS_ANIM_REJECTION_STAGE_REQUEUE_GUARD,
      LS_ANIM_REJECTION_STAGE_REQUEUE_GUARD,
      LS_ANIM_REJECTION_STAGE_REQUEUE_GUARD,
      LS_ANIM_REJECTION_STAGE_REQUEUE_GUARD,
  };

  uint64_t tick = 100u;
  for (uint32_t stage : stages) {
    CaptureContext context = make_context(tick++);
    capture_pre_query_rejection(&context, stage);
    assert(context.published);
    const auto record = read_only_record();
    assert(record.outcome == LS_ANIM_SELECTION_OUTCOME_PRE_QUERY_REJECTED);
    assert(record.rejection_stage == stage);
    assert(ls_animation_selection_snapshot_validate(&record) == 0);
  }
}

void test_post_query_rejections() {
  CrudeSelectionQuery query = make_query();
  DataSet candidates;
  candidates.push_back(12);
  candidates.push_back(18);

  {
    CaptureContext context = make_context(200u);
    capture_no_candidate(&context, query);
    const auto record = read_only_record();
    assert(record.outcome == LS_ANIM_SELECTION_OUTCOME_NO_CANDIDATE);
    assert(record.candidate_count == 0u);
    assert(ls_animation_selection_snapshot_validate(&record) == 0);
  }
  {
    CaptureContext context = make_context(201u);
    capture_suitability_rejection(&context, query, candidates);
    const auto record = read_only_record();
    assert(record.outcome == LS_ANIM_SELECTION_OUTCOME_SUITABILITY_REJECTED);
    assert(record.rejection_stage == LS_ANIM_REJECTION_STAGE_MOVEMENT_SUITABILITY);
    assert(record.candidate_count == 2u);
    assert(record.candidate_ids[0] == 12 && record.candidate_ids[1] == 18);
    assert(ls_animation_selection_snapshot_validate(&record) == 0);
  }
  {
    CaptureContext context = make_context(202u);
    capture_need_touch_rejection(&context, query, candidates);
    const auto record = read_only_record();
    assert(record.outcome == LS_ANIM_SELECTION_OUTCOME_SELECTION_FAILED);
    assert(record.rejection_stage == LS_ANIM_REJECTION_STAGE_NEED_TOUCH);
    assert(record.candidate_count == 2u);
    assert(ls_animation_selection_snapshot_validate(&record) == 0);
  }
  {
    CaptureContext context = make_context(203u);
    capture_selection_failed(&context, query, candidates);
    const auto record = read_only_record();
    assert(record.outcome == LS_ANIM_SELECTION_OUTCOME_SELECTION_FAILED);
    assert(record.rejection_stage == LS_ANIM_REJECTION_STAGE_NONE);
    assert(ls_animation_selection_snapshot_validate(&record) == 0);
  }
  {
    CaptureContext context = make_context(204u);
    capture_requeue_rejected(&context, query, candidates, 18);
    const auto record = read_only_record();
    assert(record.outcome == LS_ANIM_SELECTION_OUTCOME_REQUEUE_REJECTED);
    assert(record.rejected_animation_id == 18);
    assert(record.rejection_stage == LS_ANIM_REJECTION_STAGE_SAME_QUADRANT_REQUEUE);
    assert(ls_animation_selection_snapshot_validate(&record) == 0);
  }
}

void test_selected_animation_capture() {
  CrudeSelectionQuery query = make_query();
  DataSet candidates;
  candidates.push_back(4);

  FakeCollection collection;
  FakeAnimation animation;
  std::vector<blunted::Vector3> generated = {
      blunted::Vector3(0.0f, 0.0f, 0.0f),
      blunted::Vector3(0.1f, 0.0f, 0.0f),
      blunted::Vector3(0.2f, 0.1f, 0.0f),
  };
  std::vector<blunted::Vector3> source = {
      blunted::Vector3(0.0f, 0.0f, 0.0f),
      blunted::Vector3(0.08f, 0.0f, 0.0f),
      blunted::Vector3(0.16f, 0.05f, 0.0f),
  };

  CaptureContext context = make_context(300u);
  capture_selected(&context, query, candidates, collection, animation, 4, 2, 1u,
                   generated, source, blunted::Vector3(1.0f, 0.0f, 0.0f),
                   blunted::Vector3(2.0f, 0.0f, 0.0f), 0.125f);

  assert(context.published);
  const auto record = read_only_record();
  assert(record.outcome == LS_ANIM_SELECTION_OUTCOME_SELECTED);
  assert(record.selected_animation_id == 4);
  assert(record.selected_function_type == 2);
  assert(record.selected_start_frame == 1u);
  assert(record.selected_frame_count == 8u);
  assert(record.animation_collection_revision == 73u);
  assert(std::string(record.animation_name) == animation.name);
  assert(record.generated_position_sample_count == 3u);
  assert(record.source_animation_position_sample_count == 3u);
  assert(record.generated_captured_sample_count == 3u);
  assert(record.source_animation_captured_sample_count == 3u);
  assert(record.generated_samples[2].sample_index == 2u);
  assert(record.source_animation_samples[2].sample_index == 2u);
  assert(record.incoming_movement.x == 1.0f);
  assert(record.outgoing_movement.x == 2.0f);
  assert(record.rotation_smuggle_offset_radians == 0.125f);
  assert(ls_animation_selection_snapshot_validate(&record) == 0);
}

}  // namespace

int main() {
  test_pre_query_rejections();
  test_post_query_rejections();
  test_selected_animation_capture();

  const RuntimeTotals totals = get_runtime_totals();
  assert(totals.total_decisions == 20u);
  assert(totals.total_published == 20u);
  assert(totals.total_selected == 1u);
  assert(totals.total_dropped == 0u);
  assert(totals.outcomes[LS_ANIM_SELECTION_OUTCOME_PRE_QUERY_REJECTED] == 14u);
  assert(totals.outcomes[LS_ANIM_SELECTION_OUTCOME_NO_CANDIDATE] == 1u);
  assert(totals.outcomes[LS_ANIM_SELECTION_OUTCOME_SUITABILITY_REJECTED] == 1u);
  assert(totals.outcomes[LS_ANIM_SELECTION_OUTCOME_SELECTION_FAILED] == 2u);
  assert(totals.outcomes[LS_ANIM_SELECTION_OUTCOME_REQUEUE_REJECTED] == 1u);
  assert(totals.outcomes[LS_ANIM_SELECTION_OUTCOME_SELECTED] == 1u);

  // Overflow is counted cumulatively and remains visible after the per-tick
  // record buffer rolls over to a later simulation tick.
  for (uint32_t i = 0; i < kMaxRecordsPerTick + 1u; ++i) {
    CaptureContext overflow = make_context(400u);
    capture_pre_query_rejection(&overflow, LS_ANIM_REJECTION_STAGE_REQUEUE_GUARD);
  }
  CaptureContext next_tick = make_context(401u);
  capture_pre_query_rejection(&next_tick, LS_ANIM_REJECTION_STAGE_BALL_DISTANCE);
  const RuntimeTotals after_overflow = get_runtime_totals();
  assert(after_overflow.total_dropped == 1u);
  assert(after_overflow.total_selected == 1u);
  assert(after_overflow.total_published == 278u);
  return 0;
}
