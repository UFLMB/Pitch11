#ifndef PITCH11_LEAGUE_SOCCER_ROOT_MOTION_H
#define PITCH11_LEAGUE_SOCCER_ROOT_MOTION_H

#include <cmath>
#include <cstdint>

#ifdef __cplusplus
extern "C" {
#endif

typedef struct LSRootMotionVec2 {
  float x;
  float y;
} LSRootMotionVec2;

typedef struct LSRootMotionInput {
  LSRootMotionVec2 start_position;
  LSRootMotionVec2 previous_position;
  LSRootMotionVec2 animation_root_position;
  LSRootMotionVec2 action_smuggle_offset;
  LSRootMotionVec2 action_smuggle_sustain_offset;
  LSRootMotionVec2 movement_smuggle_offset;
  float start_angle_radians;
  uint32_t rotate_root_by_start_angle;
  LSRootMotionVec2 action_smuggle_movement;
  LSRootMotionVec2 movement_smuggle_movement;
  LSRootMotionVec2 position_offset_movement;
} LSRootMotionInput;

typedef struct LSRootMotionOutput {
  LSRootMotionVec2 position;
  LSRootMotionVec2 actual_movement_mps;
  LSRootMotionVec2 physics_movement_mps;
} LSRootMotionOutput;

typedef struct LSBodyDirectionInput {
  LSRootMotionVec2 body_direction_world;
  float movement_angle_radians;
  uint32_t velocity_class; /* 0 idle, 1 dribble, 2 walk, 3 sprint */
} LSBodyDirectionInput;

typedef struct LSBodyDirectionOutput {
  LSRootMotionVec2 relative_direction_nonquantized;
  LSRootMotionVec2 world_direction_nonquantized;
  LSRootMotionVec2 relative_direction_quantized;
  LSRootMotionVec2 world_direction_quantized;
  float relative_angle_radians;
  float world_angle_radians;
  float relative_angle_quantized_radians;
  float world_angle_quantized_radians;
} LSBodyDirectionOutput;

/*
 * Extracted from HumanoidBase::CalculateSpatialState at the pinned upstream
 * revision. The upstream engine reports movement in metres/second by
 * multiplying the per-frame position delta by 100 for its 10ms tick.
 * This helper covers only root-position composition, not animation choice,
 * collisions, AI, velocity classification, or body orientation.
 */
static inline int32_t ls_calculate_root_motion(const LSRootMotionInput* in,
                                               LSRootMotionOutput* out) {
  if (!in || !out) return -1;
  const float values[] = {
    in->start_position.x, in->start_position.y,
    in->previous_position.x, in->previous_position.y,
    in->animation_root_position.x, in->animation_root_position.y,
    in->action_smuggle_offset.x, in->action_smuggle_offset.y,
    in->action_smuggle_sustain_offset.x, in->action_smuggle_sustain_offset.y,
    in->movement_smuggle_offset.x, in->movement_smuggle_offset.y,
    in->start_angle_radians,
    in->action_smuggle_movement.x, in->action_smuggle_movement.y,
    in->movement_smuggle_movement.x, in->movement_smuggle_movement.y,
    in->position_offset_movement.x, in->position_offset_movement.y
  };
  for (float v : values) if (!std::isfinite(v)) return -1;

  const float c = std::cos(in->start_angle_radians);
  const float s = std::sin(in->start_angle_radians);
  if (in->rotate_root_by_start_angle > 1) return -1;
  const float rx = in->rotate_root_by_start_angle
      ? in->animation_root_position.x * c - in->animation_root_position.y * s
      : in->animation_root_position.x;
  const float ry = in->rotate_root_by_start_angle
      ? in->animation_root_position.y * c + in->animation_root_position.x * s
      : in->animation_root_position.y;

  out->position.x = in->start_position.x + rx +
                    in->action_smuggle_offset.x +
                    in->action_smuggle_sustain_offset.x +
                    in->movement_smuggle_offset.x;
  out->position.y = in->start_position.y + ry +
                    in->action_smuggle_offset.y +
                    in->action_smuggle_sustain_offset.y +
                    in->movement_smuggle_offset.y;
  out->actual_movement_mps.x =
      (out->position.x - in->previous_position.x) * 100.0f;
  out->actual_movement_mps.y =
      (out->position.y - in->previous_position.y) * 100.0f;
  out->physics_movement_mps.x = out->actual_movement_mps.x -
      in->action_smuggle_movement.x - in->movement_smuggle_movement.x -
      in->position_offset_movement.x * 0.5f;
  out->physics_movement_mps.y = out->actual_movement_mps.y -
      in->action_smuggle_movement.y - in->movement_smuggle_movement.y -
      in->position_offset_movement.y * 0.5f;
  return 0;
}


/*
 * Source-derived from humanoid_utils.cpp::CalculateMovementAtFrame.
 * Position-cache deltas are converted to m/s with the upstream 100x factor.
 * The upstream call site passes a float frame expression to an unsigned-int
 * parameter, so C++ truncates it before sampling; this API accepts that
 * already-truncated frame index explicitly.
 */
static inline int32_t ls_calculate_animation_movement(
    const LSRootMotionVec2* positions, uint32_t position_count,
    uint32_t frame_num, uint32_t smooth_frames, LSRootMotionVec2* out) {
  if (!positions || !out || position_count < 2 || frame_num >= position_count)
    return -1;
  for (uint32_t i = 0; i < position_count; ++i) {
    if (!std::isfinite(positions[i].x) || !std::isfinite(positions[i].y))
      return -1;
  }

  if (frame_num == position_count - 1 || frame_num == 0) {
    const uint32_t from = frame_num == 0 ? 0 : position_count - 2;
    out->x = (positions[from + 1].x - positions[from].x) * 100.0f;
    out->y = (positions[from + 1].y - positions[from].y) * 100.0f;
    return 0;
  }

  int64_t first = static_cast<int64_t>(frame_num) -
                  static_cast<int64_t>(smooth_frames);
  int64_t last = static_cast<int64_t>(frame_num) +
                 static_cast<int64_t>(smooth_frames);
  if (first < 1) first = 1;
  const int64_t final_index = static_cast<int64_t>(position_count) - 1;
  if (last > final_index) last = final_index;
  float total_x = 0.0f;
  float total_y = 0.0f;
  uint32_t samples = 0;
  for (int64_t frame = first; frame <= last; ++frame) {
    if (frame > 0 && frame < static_cast<int64_t>(position_count)) {
      const uint32_t index = static_cast<uint32_t>(frame);
      total_x += (positions[index].x - positions[index - 1].x) * 100.0f;
      total_y += (positions[index].y - positions[index - 1].y) * 100.0f;
      ++samples;
    }
  }
  if (samples == 0) return -1;
  out->x = total_x / static_cast<float>(samples);
  out->y = total_y / static_cast<float>(samples);
  return 0;
}

/* Exact upstream velocity bands from velocitystate.hpp. */
static inline uint32_t ls_float_to_velocity_class(float velocity_mps) {
  if (!std::isfinite(velocity_mps)) return UINT32_MAX;
  if (velocity_mps < 1.8f) return 0;
  if (velocity_mps < 4.4f) return 1;
  if (velocity_mps < 6.2f) return 2;
  return 3;
}

static inline LSRootMotionVec2 ls_rotate_vec2(LSRootMotionVec2 v, float angle) {
  const float c = std::cos(angle);
  const float s = std::sin(angle);
  return {v.x * c - v.y * s, v.y * c + v.x * s};
}

static inline float ls_direction_angle(LSRootMotionVec2 v) {
  return std::atan2(v.x, -v.y);
}

static inline int32_t ls_calculate_body_direction(
    const LSBodyDirectionInput* in, LSBodyDirectionOutput* out) {
  if (!in || !out || in->velocity_class > 3 ||
      !std::isfinite(in->body_direction_world.x) ||
      !std::isfinite(in->body_direction_world.y) ||
      !std::isfinite(in->movement_angle_radians)) return -1;

  LSRootMotionVec2 relative = ls_rotate_vec2(in->body_direction_world,
                                             -in->movement_angle_radians);
  if (in->velocity_class == 0) relative = {0.0f, -1.0f};
  float angle = ls_direction_angle(relative);
  const float pi = 3.14159265358979323846f;
  if (in->velocity_class == 3 && std::fabs(angle) >= 0.125f * pi)
    angle = 0.12f * pi * (angle < 0.0f ? -1.0f : 1.0f);
  else if (in->velocity_class == 2 && std::fabs(angle) >= 0.5f * pi)
    angle = 0.495f * pi * (angle < 0.0f ? -1.0f : 1.0f);

  relative = {std::sin(angle), -std::cos(angle)};
  const LSRootMotionVec2 allowed[] = {
    {0.0f, -1.0f},
    {0.7071067811865475f, -0.7071067811865475f},
    {-0.7071067811865475f, -0.7071067811865475f},
    {0.7071067811865475f, 0.7071067811865475f},
    {-0.7071067811865475f, 0.7071067811865475f}
  };
  uint32_t best = 0;
  float best_dot = -1.0f;
  for (uint32_t i = 0; i < 5; ++i) {
    const float dot = allowed[i].x * relative.x + allowed[i].y * relative.y;
    if (dot > best_dot) { best_dot = dot; best = i; }
  }
  const LSRootMotionVec2 world = ls_rotate_vec2(relative, in->movement_angle_radians);
  const LSRootMotionVec2 quantized_world =
      ls_rotate_vec2(allowed[best], in->movement_angle_radians);
  out->relative_direction_nonquantized = relative;
  out->world_direction_nonquantized = world;
  out->relative_direction_quantized = allowed[best];
  out->world_direction_quantized = quantized_world;
  out->relative_angle_radians = ls_direction_angle(relative);
  out->world_angle_radians = ls_direction_angle(world);
  out->relative_angle_quantized_radians = ls_direction_angle(allowed[best]);
  out->world_angle_quantized_radians = ls_direction_angle(quantized_world);
  return 0;
}


typedef struct LSSpatialMotionInput {
  LSRootMotionInput root_motion;
  const LSRootMotionVec2* original_animation_positions;
  uint32_t original_animation_position_count;
  uint32_t frame_num;
  uint32_t smooth_frames;
} LSSpatialMotionInput;

typedef struct LSSpatialMotionOutput {
  LSRootMotionOutput root_motion;
  LSRootMotionVec2 animation_movement_mps;
} LSSpatialMotionOutput;

/*
 * Reproduces the motion-vector portion of HumanoidBase::CalculateSpatialState:
 * physics movement comes from the current root position and smuggle deltas;
 * animation movement comes from the ORIGINAL animation position cache,
 * rotated by startAngle, when that cache exists. If it does not exist,
 * upstream leaves animMovement equal to physicsMovement.
 */
static inline int32_t ls_calculate_spatial_motion(
    const LSSpatialMotionInput* in, LSSpatialMotionOutput* out) {
  if (!in || !out) return -1;
  if (ls_calculate_root_motion(&in->root_motion, &out->root_motion) != 0)
    return -1;

  if (in->original_animation_position_count == 0) {
    if (in->original_animation_positions != nullptr) return -1;
    out->animation_movement_mps = out->root_motion.physics_movement_mps;
    return 0;
  }
  if (!in->original_animation_positions) return -1;

  LSRootMotionVec2 local_movement{};
  if (ls_calculate_animation_movement(
          in->original_animation_positions,
          in->original_animation_position_count,
          in->frame_num, in->smooth_frames, &local_movement) != 0)
    return -1;
  out->animation_movement_mps =
      ls_rotate_vec2(local_movement, in->root_motion.start_angle_radians);
  return 0;
}


typedef struct LSSpatialStateInput {
  LSSpatialMotionInput motion;
  LSRootMotionVec2 body_direction_world;
  float rotation_smuggle_offset_radians;
} LSSpatialStateInput;

typedef struct LSSpatialStateOutput {
  LSRootMotionVec2 position;
  LSRootMotionVec2 movement;
  LSRootMotionVec2 direction;
  float float_velocity_mps;
  uint32_t velocity_class;
  float angle_radians;
  LSBodyDirectionOutput body_direction;
} LSSpatialStateOutput;

/*
 * Source-derived continuation of HumanoidBase::CalculateSpatialState.
 * Upstream currently selects physicsMovement as SpatialState::movement.
 * body_direction_world is the animation "body" keyframe direction rotated
 * by keyframe-Z + startAngle; this helper then applies the separate
 * rotationSmuggleOffset. The upstream quaternion vector temporary is not
 * used by the source function.
 *
 * The current upstream preference is preferCorrectVeloOverCorrectAngle=true:
 * sprint/walk angle limits therefore adjust facing, not velocity.
 */
static inline int32_t ls_calculate_spatial_state(
    const LSSpatialStateInput* in, LSSpatialStateOutput* out) {
  if (!in || !out || !std::isfinite(in->rotation_smuggle_offset_radians))
    return -1;

  LSSpatialMotionOutput motion{};
  if (ls_calculate_spatial_motion(&in->motion, &motion) != 0) return -1;

  const LSRootMotionVec2 movement = motion.root_motion.physics_movement_mps;
  const float velocity = std::sqrt(movement.x * movement.x + movement.y * movement.y);
  if (!std::isfinite(velocity)) return -1;
  const uint32_t velocity_class = ls_float_to_velocity_class(velocity);
  if (velocity_class > 3) return -1;

  const float pi = 3.14159265358979323846f;
  LSRootMotionVec2 body_world = in->body_direction_world;
  if (!std::isfinite(body_world.x) || !std::isfinite(body_world.y)) return -1;
  body_world = ls_rotate_vec2(body_world, in->rotation_smuggle_offset_radians);

  LSRootMotionVec2 direction = body_world;
  if (velocity_class != 0) {
    direction = {movement.x / velocity, movement.y / velocity};
  }
  const float angle = std::atan2(direction.x, -direction.y);
  if (!std::isfinite(angle)) return -1;

  LSBodyDirectionInput body_in{};
  body_in.body_direction_world = body_world;
  body_in.movement_angle_radians = angle;
  body_in.velocity_class = velocity_class;
  LSBodyDirectionOutput body_out{};
  if (ls_calculate_body_direction(&body_in, &body_out) != 0) return -1;

  out->position = motion.root_motion.position;
  out->movement = movement; /* upstream: PICK DEFAULT = physicsMovement */
  out->direction = direction;
  out->float_velocity_mps = velocity;
  out->velocity_class = velocity_class;
  out->angle_radians = std::fmod(angle + pi, 2.0f * pi);
  if (out->angle_radians < 0.0f) out->angle_radians += 2.0f * pi;
  out->angle_radians -= pi;
  out->body_direction = body_out;
  return 0;
}

#ifdef __cplusplus
}
#endif

#endif
