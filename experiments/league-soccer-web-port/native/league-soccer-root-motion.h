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

#ifdef __cplusplus
}
#endif

#endif
