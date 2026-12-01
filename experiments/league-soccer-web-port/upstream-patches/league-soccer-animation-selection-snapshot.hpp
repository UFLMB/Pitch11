#ifndef PITCH11_LEAGUE_SOCCER_ANIMATION_SELECTION_SNAPSHOT_HPP
#define PITCH11_LEAGUE_SOCCER_ANIMATION_SELECTION_SNAPSHOT_HPP

#include <algorithm>
#include <array>
#include <cstdint>
#include <cstdio>
#include <cstring>
#include <limits>
#include <mutex>
#include <string>

#include "league-soccer-animation-selection-snapshot.h"
#include "../player.hpp"

namespace league_soccer_animation_snapshot {

constexpr uint32_t kMaxRecordsPerTick = 256;

struct CaptureContext {
  LSAnimationSelectionSnapshot snapshot{};
  bool published = false;
  bool movement_idle_fallback = false;
};

struct RuntimeTotals {
  uint64_t total_decisions = 0;
  uint64_t total_published = 0;
  uint64_t total_selected = 0;
  uint64_t total_dropped = 0;
  std::array<uint64_t, 8> outcomes{};
};

inline std::array<LSAnimationSelectionSnapshot, kMaxRecordsPerTick> records{};
inline std::mutex records_mutex;
inline uint32_t record_count = 0;
inline uint32_t dropped_record_count = 0;
inline uint64_t current_tick = UINT64_MAX;
inline uint64_t next_capture_sequence = 1;
inline RuntimeTotals cumulative_runtime_totals{};
inline thread_local CaptureContext* active_context = nullptr;

inline LSAnimationSelectionVec2 copy_vec2(const blunted::Vector3& value) {
  return {value.coords[0], value.coords[1]};
}

inline void copy_bounded_string(char* destination, uint32_t capacity, uint32_t& length,
                                uint32_t& truncated, const std::string& source) {
  if (capacity == 0u) return;
  const size_t copied = std::min(source.size(), static_cast<size_t>(capacity - 1u));
  if (copied > 0u) std::memcpy(destination, source.data(), copied);
  destination[copied] = '\0';
  length = static_cast<uint32_t>(copied);
  truncated = source.size() > copied ? 1u : 0u;
}

inline LSAnimationSelectionCommand copy_command(const PlayerCommand& source) {
  LSAnimationSelectionCommand target{};
  target.function_type = static_cast<int32_t>(source.desiredFunctionType);
  target.flags =
      (source.useDesiredMovement ? LS_ANIM_COMMAND_USE_DESIRED_MOVEMENT : 0u) |
      (source.useDesiredLookAt ? LS_ANIM_COMMAND_USE_DESIRED_LOOK_AT : 0u) |
      (source.useTouchInfo ? LS_ANIM_COMMAND_USE_TOUCH_INFO : 0u) |
      (source.onlyDeflectAnimsThatPickupBall ? LS_ANIM_COMMAND_ONLY_DEFLECT_PICKUP : 0u) |
      (source.useTripType ? LS_ANIM_COMMAND_USE_TRIP_TYPE : 0u) |
      (source.useDesiredTripDirection ? LS_ANIM_COMMAND_USE_TRIP_DIRECTION : 0u) |
      (source.useSpecialVar1 ? LS_ANIM_COMMAND_USE_SPECIAL_VAR1 : 0u) |
      (source.useSpecialVar2 ? LS_ANIM_COMMAND_USE_SPECIAL_VAR2 : 0u);
  target.strict_movement = static_cast<int32_t>(source.strictMovement);
  target.modifier = source.modifier;
  target.desired_direction = copy_vec2(source.desiredDirection);
  target.desired_velocity = source.desiredVelocityFloat;
  target.desired_look_at = copy_vec2(source.desiredLookAt);
  target.trip_type = source.tripType;
  target.desired_trip_direction = copy_vec2(source.desiredTripDirection);
  target.special_var1 = source.specialVar1;
  target.special_var2 = source.specialVar2;
  target.touch_input_direction = copy_vec2(source.touchInfo.inputDirection);
  target.touch_input_power = source.touchInfo.inputPower;
  target.touch_auto_direction_bias = source.touchInfo.autoDirectionBias;
  target.touch_auto_power_bias = source.touchInfo.autoPowerBias;
  target.touch_desired_direction = copy_vec2(source.touchInfo.desiredDirection);
  target.touch_desired_power = source.touchInfo.desiredPower;
  target.touch_target_player_id = source.touchInfo.targetPlayer
                                      ? source.touchInfo.targetPlayer->GetID()
                                      : LS_ANIMATION_SELECTION_PLAYER_NONE;
  target.touch_forced_target_player_id = source.touchInfo.forcedTargetPlayer
                                             ? source.touchInfo.forcedTargetPlayer->GetID()
                                             : LS_ANIMATION_SELECTION_PLAYER_NONE;
  return target;
}

inline void begin_context(CaptureContext& context, uint64_t tick, int32_t team_id,
                          int32_t player_id, int32_t interruption,
                          const PlayerCommandQueue& queue, uint32_t command_index) {
  context = CaptureContext{};
  LSAnimationSelectionSnapshot& s = context.snapshot;
  s.schema_version = LS_ANIMATION_SELECTION_SCHEMA_VERSION;
  s.valid = 1u;
  s.simulation_tick = tick;
  s.team_id = team_id;
  s.player_id = player_id;
  s.interruption_cause = interruption;
  s.outcome = LS_ANIM_SELECTION_OUTCOME_PRE_QUERY_REJECTED;
  s.rejection_stage = LS_ANIM_REJECTION_STAGE_UNCLASSIFIED;
  s.selected_animation_id = LS_ANIMATION_SELECTION_NONE;
  s.rejected_animation_id = LS_ANIMATION_SELECTION_NONE;
  s.selected_command_index = command_index;
  s.command_queue_count = static_cast<uint32_t>(queue.size());
  s.command_count = std::min(s.command_queue_count, LS_ANIMATION_SELECTION_MAX_COMMANDS);
  s.commands_truncated = s.command_queue_count > s.command_count ? 1u : 0u;
  for (uint32_t i = 0; i < s.command_count; ++i) s.commands[i] = copy_command(queue[i]);
  if (command_index < s.command_queue_count) {
    s.selected_command = copy_command(queue[command_index]);
    s.selected_command_valid = 1u;
  }
}

inline void publish(CaptureContext& context) {
  if (context.published) return;
  std::lock_guard<std::mutex> lock(records_mutex);
  LSAnimationSelectionSnapshot& s = context.snapshot;
  s.capture_sequence = next_capture_sequence++;
  ++cumulative_runtime_totals.total_decisions;
  ++cumulative_runtime_totals.total_published;
  if (s.outcome == LS_ANIM_SELECTION_OUTCOME_SELECTED ||
      s.outcome == LS_ANIM_SELECTION_OUTCOME_MOVEMENT_IDLE_FALLBACK)
    ++cumulative_runtime_totals.total_selected;
  if (s.outcome < cumulative_runtime_totals.outcomes.size())
    ++cumulative_runtime_totals.outcomes[s.outcome];
  if (s.simulation_tick != current_tick) {
    current_tick = s.simulation_tick;
    record_count = 0;
    dropped_record_count = 0;
  }
  if (record_count < kMaxRecordsPerTick) {
    records[record_count++] = s;
  } else {
    ++dropped_record_count;
    ++cumulative_runtime_totals.total_dropped;
  }
  context.published = true;
}

inline void capture_pre_query_rejection(CaptureContext* context, uint32_t stage) {
  if (!context) return;
  context->snapshot.outcome = LS_ANIM_SELECTION_OUTCOME_PRE_QUERY_REJECTED;
  context->snapshot.rejection_stage = stage;
  publish(*context);
}

inline void capture_query(CaptureContext& context, const CrudeSelectionQuery& query) {
  LSAnimationSelectionQuery& target = context.snapshot.query;
  target.filter_flags =
      (query.byFunctionType ? LS_ANIM_QUERY_BY_FUNCTION_TYPE : 0u) |
      (query.byFoot ? LS_ANIM_QUERY_BY_FOOT : 0u) |
      (query.heedForcedFoot ? LS_ANIM_QUERY_HEED_FORCED_FOOT : 0u) |
      (query.bySide ? LS_ANIM_QUERY_BY_SIDE : 0u) |
      (query.allowLastDitchAnims ? LS_ANIM_QUERY_ALLOW_LAST_DITCH : 0u) |
      (query.byIncomingVelocity ? LS_ANIM_QUERY_BY_INCOMING_VELOCITY : 0u) |
      (query.incomingVelocity_Strict ? LS_ANIM_QUERY_INCOMING_VELOCITY_STRICT : 0u) |
      (query.incomingVelocity_NoDribbleToIdle ? LS_ANIM_QUERY_NO_DRIBBLE_TO_IDLE : 0u) |
      (query.incomingVelocity_NoDribbleToSprint ? LS_ANIM_QUERY_NO_DRIBBLE_TO_SPRINT : 0u) |
      (query.incomingVelocity_ForceLinearity ? LS_ANIM_QUERY_INCOMING_VELOCITY_LINEAR : 0u) |
      (query.byOutgoingVelocity ? LS_ANIM_QUERY_BY_OUTGOING_VELOCITY : 0u) |
      (query.byPickupBall ? LS_ANIM_QUERY_BY_PICKUP_BALL : 0u) |
      (query.byIncomingBodyDirection ? LS_ANIM_QUERY_BY_INCOMING_BODY_DIRECTION : 0u) |
      (query.incomingBodyDirection_Strict ? LS_ANIM_QUERY_INCOMING_BODY_STRICT : 0u) |
      (query.incomingBodyDirection_ForceLinearity ? LS_ANIM_QUERY_INCOMING_BODY_LINEAR : 0u) |
      (query.byIncomingBallDirection ? LS_ANIM_QUERY_BY_INCOMING_BALL_DIRECTION : 0u) |
      (query.byOutgoingBallDirection ? LS_ANIM_QUERY_BY_OUTGOING_BALL_DIRECTION : 0u) |
      (query.byTripType ? LS_ANIM_QUERY_BY_TRIP_TYPE : 0u);
  target.function_type = static_cast<int32_t>(query.functionType);
  target.foot = static_cast<int32_t>(query.foot);
  target.strong_foot = static_cast<int32_t>(query.strongFoot);
  target.side = query.bySide ? 1 : 0;
  target.incoming_velocity = static_cast<int32_t>(query.incomingVelocity);
  target.outgoing_velocity = static_cast<int32_t>(query.outgoingVelocity);
  target.trip_type = query.tripType;
  target.pickup_ball = query.pickupBall ? 1 : 0;
  target.look_at_relative = copy_vec2(query.lookAtVecRel);
  target.incoming_body_direction = copy_vec2(query.incomingBodyDirection);
  target.incoming_ball_direction = copy_vec2(query.incomingBallDirection);
  target.outgoing_ball_direction = copy_vec2(query.outgoingBallDirection);

  const auto* properties = query.properties.GetProperties();
  if (!properties) return;
  for (const auto& entry : *properties) {
    if (context.snapshot.property_count >= LS_ANIMATION_SELECTION_MAX_PROPERTIES) {
      context.snapshot.properties_truncated = 1u;
      break;
    }
    LSAnimationSelectionProperty& property =
        context.snapshot.properties[context.snapshot.property_count++];
    copy_bounded_string(property.key, LS_ANIMATION_SELECTION_PROPERTY_CAPACITY,
                        property.key_length, context.snapshot.properties_truncated, entry.first);
    uint32_t value_truncated = 0;
    copy_bounded_string(property.value, LS_ANIMATION_SELECTION_PROPERTY_CAPACITY,
                        property.value_length, value_truncated, entry.second);
    if (value_truncated) context.snapshot.properties_truncated = 1u;
  }
}

template <typename CandidateSet>
inline void capture_candidates(CaptureContext& context, const CandidateSet& candidates) {
  LSAnimationSelectionSnapshot& s = context.snapshot;
  s.candidate_count = 0;
  s.candidates_truncated = 0;
  for (auto it = candidates.begin(); it != candidates.end(); ++it) {
    if (s.candidate_count < LS_ANIMATION_SELECTION_MAX_CANDIDATES) {
      s.candidate_ids[s.candidate_count++] = *it;
    } else {
      s.candidates_truncated = 1u;
      break;
    }
  }
}

inline void capture_no_candidate(CaptureContext* context, const CrudeSelectionQuery& query) {
  if (!context) return;
  capture_query(*context, query);
  context->snapshot.outcome = LS_ANIM_SELECTION_OUTCOME_NO_CANDIDATE;
  context->snapshot.rejection_stage = LS_ANIM_REJECTION_STAGE_NONE;
  publish(*context);
}

template <typename CandidateSet>
inline void capture_suitability_rejection(CaptureContext* context,
                                          const CrudeSelectionQuery& query,
                                          const CandidateSet& candidates) {
  if (!context) return;
  capture_query(*context, query);
  capture_candidates(*context, candidates);
  context->snapshot.outcome = LS_ANIM_SELECTION_OUTCOME_SUITABILITY_REJECTED;
  context->snapshot.rejection_stage = LS_ANIM_REJECTION_STAGE_MOVEMENT_SUITABILITY;
  publish(*context);
}

template <typename CandidateSet>
inline void capture_need_touch_rejection(CaptureContext* context,
                                         const CrudeSelectionQuery& query,
                                         const CandidateSet& candidates) {
  if (!context) return;
  capture_query(*context, query);
  capture_candidates(*context, candidates);
  context->snapshot.outcome = LS_ANIM_SELECTION_OUTCOME_SELECTION_FAILED;
  context->snapshot.rejection_stage = LS_ANIM_REJECTION_STAGE_NEED_TOUCH;
  publish(*context);
}

template <typename CandidateSet>
inline void capture_selection_failed(CaptureContext* context,
                                     const CrudeSelectionQuery& query,
                                     const CandidateSet& candidates) {
  if (!context) return;
  capture_query(*context, query);
  capture_candidates(*context, candidates);
  context->snapshot.outcome = LS_ANIM_SELECTION_OUTCOME_SELECTION_FAILED;
  context->snapshot.rejection_stage = LS_ANIM_REJECTION_STAGE_NONE;
  publish(*context);
}

template <typename CandidateSet>
inline void capture_requeue_rejected(CaptureContext* context,
                                     const CrudeSelectionQuery& query,
                                     const CandidateSet& candidates, int32_t rejected_id) {
  if (!context) return;
  capture_query(*context, query);
  capture_candidates(*context, candidates);
  context->snapshot.outcome = LS_ANIM_SELECTION_OUTCOME_REQUEUE_REJECTED;
  context->snapshot.rejected_animation_id = rejected_id;
  context->snapshot.rejection_stage = LS_ANIM_REJECTION_STAGE_SAME_QUADRANT_REQUEUE;
  publish(*context);
}

template <typename CandidateSet, typename CollectionType, typename AnimationType>
inline void capture_selected(CaptureContext* context, const CrudeSelectionQuery& query,
                             const CandidateSet& candidates, const CollectionType& collection,
                             const AnimationType& animation, int32_t animation_id,
                             int32_t function_type, uint32_t start_frame,
                             const std::vector<Vector3>& generated_positions,
                             const std::vector<Vector3>& source_animation_positions,
                             const Vector3& incoming_movement, const Vector3& outgoing_movement,
                             float rotation_smuggle_offset) {
  if (!context) return;
  capture_query(*context, query);
  capture_candidates(*context, candidates);
  LSAnimationSelectionSnapshot& s = context->snapshot;
  s.outcome = context->movement_idle_fallback
                  ? LS_ANIM_SELECTION_OUTCOME_MOVEMENT_IDLE_FALLBACK
                  : LS_ANIM_SELECTION_OUTCOME_SELECTED;
  s.rejection_stage = LS_ANIM_REJECTION_STAGE_NONE;
  s.selected_animation_id = animation_id;
  s.rejected_animation_id = LS_ANIMATION_SELECTION_NONE;
  s.selected_function_type = function_type;
  s.selected_start_frame = start_frame;
  s.selected_frame_count = static_cast<uint32_t>(std::max(0, animation.GetFrameCount()));
  s.animation_collection_revision = collection.GetRevision();
  copy_bounded_string(s.animation_name, LS_ANIMATION_SELECTION_NAME_CAPACITY,
                      s.animation_name_length, s.animation_name_truncated,
                      animation.GetNameRef());

  const auto copy_samples = [](const std::vector<Vector3>& positions, uint32_t& count,
                               uint32_t& captured, LSAnimationSelectionSample* samples) {
    count = static_cast<uint32_t>(positions.size());
    const uint32_t indices[6] = {
        0u, count > 1u ? 1u : 0u, count / 4u, count / 2u,
        count > 1u ? count - 2u : 0u, count > 0u ? count - 1u : 0u};
    for (uint32_t i = 0; i < 6u && count > 0u; ++i) {
      const uint32_t index = indices[i];
      bool duplicate = false;
      for (uint32_t j = 0; j < captured; ++j)
        if (samples[j].sample_index == index) duplicate = true;
      if (duplicate || index >= count || captured >= LS_ANIMATION_SELECTION_MAX_SAMPLES)
        continue;
      LSAnimationSelectionSample& sample = samples[captured++];
      sample.sample_index = index;
      sample.position = {positions[index].coords[0], positions[index].coords[1]};
    }
  };
  copy_samples(generated_positions, s.generated_position_sample_count,
               s.generated_captured_sample_count, s.generated_samples);
  copy_samples(source_animation_positions, s.source_animation_position_sample_count,
               s.source_animation_captured_sample_count, s.source_animation_samples);
  s.incoming_movement = copy_vec2(incoming_movement);
  s.outgoing_movement = copy_vec2(outgoing_movement);
  s.rotation_smuggle_offset_radians = rotation_smuggle_offset;
  publish(*context);
}

inline void capture_fallback_after_return(CaptureContext& context, bool selected,
                                          const AnimCollection& collection,
                                          const Anim* current_animation) {
  if (context.published) return;
  if (selected && current_animation && current_animation->anim) {
    LSAnimationSelectionSnapshot& s = context.snapshot;
    s.outcome = LS_ANIM_SELECTION_OUTCOME_SELECTED;
    s.rejection_stage = LS_ANIM_REJECTION_STAGE_NONE;
    s.selected_animation_id = current_animation->id;
    s.rejected_animation_id = LS_ANIMATION_SELECTION_NONE;
    s.selected_function_type = static_cast<int32_t>(current_animation->functionType);
    s.selected_start_frame = static_cast<uint32_t>(std::max(0, current_animation->frameNum));
    s.selected_frame_count =
        static_cast<uint32_t>(std::max(0, current_animation->anim->GetFrameCount()));
    s.animation_collection_revision = collection.GetRevision();
    copy_bounded_string(s.animation_name, LS_ANIMATION_SELECTION_NAME_CAPACITY,
                        s.animation_name_length, s.animation_name_truncated,
                        current_animation->anim->GetNameRef());
    s.generated_position_sample_count = static_cast<uint32_t>(current_animation->positions.size());
    s.incoming_movement = copy_vec2(current_animation->incomingMovement);
    s.outgoing_movement = copy_vec2(current_animation->outgoingMovement);
  }
  publish(context);
}

inline uint32_t copy(LSAnimationSelectionSnapshot* destination, uint32_t capacity) {
  if (!destination || capacity == 0u) return 0u;
  std::lock_guard<std::mutex> lock(records_mutex);
  const uint32_t copied = std::min(record_count, capacity);
  for (uint32_t i = 0; i < copied; ++i) destination[i] = records[i];
  return copied;
}
inline uint32_t count() {
  std::lock_guard<std::mutex> lock(records_mutex);
  return record_count;
}
inline uint32_t dropped() {
  std::lock_guard<std::mutex> lock(records_mutex);
  return dropped_record_count;
}
inline RuntimeTotals get_runtime_totals() {
  std::lock_guard<std::mutex> lock(records_mutex);
  return cumulative_runtime_totals;
}

inline bool emit_runtime_smoke_result() {
  const RuntimeTotals totals = get_runtime_totals();
  const bool passed = totals.total_published > 0u && totals.total_selected > 0u &&
                      totals.total_dropped == 0u;
  if (passed) {
    std::printf(
        "[animation-runtime-smoke] PASS decisions=%llu selected=%llu dropped=%llu\\n",
        static_cast<unsigned long long>(totals.total_decisions),
        static_cast<unsigned long long>(totals.total_selected),
        static_cast<unsigned long long>(totals.total_dropped));
  } else {
    std::printf(
        "[animation-runtime-smoke] FAIL decisions=%llu selected=%llu dropped=%llu\\n",
        static_cast<unsigned long long>(totals.total_decisions),
        static_cast<unsigned long long>(totals.total_selected),
        static_cast<unsigned long long>(totals.total_dropped));
  }
  std::fflush(stdout);
  return passed;
}

}  // namespace league_soccer_animation_snapshot

extern "C" {
inline uint32_t league_soccer_copy_animation_selection_snapshots(
    LSAnimationSelectionSnapshot* destination, uint32_t capacity) {
  return league_soccer_animation_snapshot::copy(destination, capacity);
}
inline uint32_t league_soccer_get_animation_selection_snapshot_count() {
  return league_soccer_animation_snapshot::count();
}
inline uint32_t league_soccer_get_animation_selection_snapshot_dropped_count() {
  return league_soccer_animation_snapshot::dropped();
}
}

#endif
