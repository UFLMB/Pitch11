#include "league-soccer-root-motion.h"

#include <cassert>
#include <cmath>
#include <limits>

static bool near(float a, float b) { return std::fabs(a - b) < 0.001f; }

int main() {
  LSRootMotionInput in{};
  LSRootMotionOutput out{};

  in.start_position = {10.0f, 20.0f};
  in.previous_position = {10.0f, 20.0f};
  in.animation_root_position = {0.1f, 0.0f};
  assert(ls_calculate_root_motion(&in, &out) == 0);
  assert(near(out.position.x, 10.1f));
  assert(near(out.position.y, 20.0f));
  assert(near(out.actual_movement_mps.x, 10.0f));
  assert(near(out.actual_movement_mps.y, 0.0f));
  assert(near(out.physics_movement_mps.x, 10.0f));
  assert(near(out.physics_movement_mps.y, 0.0f));

  in.start_angle_radians = 1.57079632679f;
  in.rotate_root_by_start_angle = 1;
  in.previous_position = {10.0f, 20.0f};
  in.action_smuggle_offset = {0.01f, 0.02f};
  in.action_smuggle_movement = {1.0f, 2.0f};
  in.movement_smuggle_movement = {0.5f, 0.5f};
  in.position_offset_movement = {2.0f, 4.0f};
  in.action_smuggle_sustain_offset = {0.01f, 0.0f};
  in.movement_smuggle_offset = {0.0f, 0.01f};
  assert(ls_calculate_root_motion(&in, &out) == 0);
  assert(near(out.position.x, 10.02f));
  assert(near(out.position.y, 20.13f));
  assert(near(out.actual_movement_mps.x, 2.0f));
  assert(near(out.actual_movement_mps.y, 13.0f));
  assert(near(out.physics_movement_mps.x, -0.5f));
  assert(near(out.physics_movement_mps.y, 8.5f));

  LSBodyDirectionInput bodyIn{};
  LSBodyDirectionOutput bodyOut{};
  bodyIn.body_direction_world = {1.0f, 0.0f};
  bodyIn.movement_angle_radians = 0.0f;
  bodyIn.velocity_class = 3;
  assert(ls_calculate_body_direction(&bodyIn, &bodyOut) == 0);
  assert(near(bodyOut.relative_direction_nonquantized.x,
              std::sin(0.12f * 3.14159265358979323846f)));
  assert(near(bodyOut.relative_direction_nonquantized.y,
              -std::cos(0.12f * 3.14159265358979323846f)));

  bodyIn.velocity_class = 2;
  assert(ls_calculate_body_direction(&bodyIn, &bodyOut) == 0);
  assert(near(bodyOut.relative_angle_radians,
              0.495f * 3.14159265358979323846f));

  bodyIn.body_direction_world = {
    std::sin(0.4f * 3.14159265358979323846f),
    -std::cos(0.4f * 3.14159265358979323846f)
  };
  bodyIn.movement_angle_radians = 0.0f;
  bodyIn.velocity_class = 1;
  assert(ls_calculate_body_direction(&bodyIn, &bodyOut) == 0);
  assert(near(bodyOut.relative_angle_quantized_radians,
              0.25f * 3.14159265358979323846f));
  assert(near(bodyOut.relative_direction_quantized.x,
              std::sin(0.25f * 3.14159265358979323846f)));

  bodyIn.velocity_class = 0;
  bodyIn.movement_angle_radians = 1.57079632679f;
  assert(ls_calculate_body_direction(&bodyIn, &bodyOut) == 0);
  assert(near(bodyOut.relative_direction_nonquantized.x, 0.0f));
  assert(near(bodyOut.relative_direction_nonquantized.y, -1.0f));
  assert(near(bodyOut.world_direction_nonquantized.x, 1.0f));
  assert(near(bodyOut.world_direction_nonquantized.y, 0.0f));
  assert(near(bodyOut.relative_direction_quantized.x, 0.0f));
  assert(near(bodyOut.relative_direction_quantized.y, -1.0f));
  assert(near(bodyOut.world_direction_quantized.x, 1.0f));
  assert(near(bodyOut.world_direction_quantized.y, 0.0f));

  bodyIn.velocity_class = 1;
  bodyIn.movement_angle_radians = 0.0f;
  bodyIn.body_direction_world = {1.0f, 0.0f};
  assert(ls_calculate_body_direction(&bodyIn, &bodyOut) == 0);
  assert(near(bodyOut.relative_angle_radians,
              0.5f * 3.14159265358979323846f));

  assert(ls_float_to_velocity_class(1.799f) == 0);
  assert(ls_float_to_velocity_class(1.8f) == 1);
  assert(ls_float_to_velocity_class(4.399f) == 1);
  assert(ls_float_to_velocity_class(4.4f) == 2);
  assert(ls_float_to_velocity_class(6.199f) == 2);
  assert(ls_float_to_velocity_class(6.2f) == 3);
  assert(ls_float_to_velocity_class(-1.0f) == 0);
  assert(ls_float_to_velocity_class(std::numeric_limits<float>::quiet_NaN()) ==
         UINT32_MAX);

  bodyIn.velocity_class = 4;
  assert(ls_calculate_body_direction(&bodyIn, &bodyOut) == -1);
  assert(ls_calculate_body_direction(nullptr, &bodyOut) == -1);
  assert(ls_calculate_body_direction(&bodyIn, nullptr) == -1);

  in.rotate_root_by_start_angle = 2;
  assert(ls_calculate_root_motion(&in, &out) == -1);
  in.rotate_root_by_start_angle = 1;
  in.animation_root_position.x = NAN;
  assert(ls_calculate_root_motion(&in, &out) == -1);
  assert(ls_calculate_root_motion(nullptr, &out) == -1);
  assert(ls_calculate_root_motion(&in, nullptr) == -1);

  /* CalculateMovementAtFrame: endpoint derivatives and a centred 3-frame mean. */
  const LSRootMotionVec2 cache[] = {
    {0.00f, 0.00f}, {0.01f, 0.00f}, {0.03f, 0.00f},
    {0.06f, 0.00f}, {0.10f, 0.00f}
  };
  LSRootMotionVec2 animMovement{};
  assert(ls_calculate_animation_movement(cache, 5, 0, 1, &animMovement) == 0);
  assert(near(animMovement.x, 1.0f));
  assert(near(animMovement.y, 0.0f));
  assert(ls_calculate_animation_movement(cache, 5, 2, 1, &animMovement) == 0);
  assert(near(animMovement.x, 2.0f));
  assert(ls_calculate_animation_movement(cache, 5, 4, 1, &animMovement) == 0);
  assert(near(animMovement.x, 4.0f));
  assert(ls_calculate_animation_movement(cache, 5, 1, 1, &animMovement) == 0);
  assert(near(animMovement.x, 1.5f));
  assert(ls_calculate_animation_movement(cache, 5, 2, UINT32_MAX, &animMovement) == 0);
  assert(near(animMovement.x, 2.5f));
  assert(ls_calculate_animation_movement(cache, 5, 5, 1, &animMovement) == -1);
  assert(ls_calculate_animation_movement(cache, 1, 0, 1, &animMovement) == -1);
  assert(ls_calculate_animation_movement(nullptr, 5, 1, 1, &animMovement) == -1);
  assert(ls_calculate_animation_movement(cache, 5, 1, 1, nullptr) == -1);
  LSRootMotionVec2 invalidCache[] = {{0.0f, 0.0f}, {NAN, 1.0f}};
  assert(ls_calculate_animation_movement(invalidCache, 2, 0, 1, &animMovement) == -1);


  /* CalculateSpatialState composition: original cache is rotated by startAngle. */
  LSSpatialMotionInput spatialIn{};
  LSSpatialMotionOutput spatialOut{};
  spatialIn.root_motion.start_position = {5.0f, 7.0f};
  spatialIn.root_motion.previous_position = {5.0f, 7.0f};
  spatialIn.root_motion.animation_root_position = {0.02f, 0.0f};
  spatialIn.root_motion.start_angle_radians = 0.5f * 3.14159265358979323846f;
  spatialIn.root_motion.rotate_root_by_start_angle = 1;
  spatialIn.original_animation_positions = cache;
  spatialIn.original_animation_position_count = 5;
  spatialIn.frame_num = 2;
  spatialIn.smooth_frames = 1;
  assert(ls_calculate_spatial_motion(&spatialIn, &spatialOut) == 0);
  assert(near(spatialOut.root_motion.position.x, 5.0f));
  assert(near(spatialOut.root_motion.position.y, 7.02f));
  assert(near(spatialOut.animation_movement_mps.x, 0.0f));
  assert(near(spatialOut.animation_movement_mps.y, 2.0f));

  /* No original position cache: upstream falls back to physicsMovement. */
  spatialIn.original_animation_positions = nullptr;
  spatialIn.original_animation_position_count = 0;
  spatialIn.root_motion.action_smuggle_movement = {0.5f, 0.25f};
  assert(ls_calculate_spatial_motion(&spatialIn, &spatialOut) == 0);
  assert(near(spatialOut.animation_movement_mps.x,
              spatialOut.root_motion.physics_movement_mps.x));
  assert(near(spatialOut.animation_movement_mps.y,
              spatialOut.root_motion.physics_movement_mps.y));
  spatialIn.original_animation_positions = cache;
  spatialIn.original_animation_position_count = 0;
  assert(ls_calculate_spatial_motion(&spatialIn, &spatialOut) == -1);
  spatialIn.original_animation_positions = nullptr;
  spatialIn.original_animation_position_count = 5;
  assert(ls_calculate_spatial_motion(&spatialIn, &spatialOut) == -1);


  /* Full SpatialState: movement defaults to physicsMovement; direction follows
     movement while moving and animation body facing while idle. */
  LSSpatialStateInput fullStateIn{};
  LSSpatialStateOutput fullStateOut{};
  fullStateIn.motion.root_motion.start_position = {0.0f, 0.0f};
  fullStateIn.motion.root_motion.previous_position = {0.0f, 0.0f};
  fullStateIn.motion.root_motion.animation_root_position = {0.1f, 0.0f};
  fullStateIn.motion.root_motion.rotate_root_by_start_angle = 0;
  fullStateIn.motion.original_animation_positions = nullptr;
  fullStateIn.motion.original_animation_position_count = 0;
  fullStateIn.body_direction_world = {0.0f, -1.0f};
  fullStateIn.rotation_smuggle_offset_radians = 0.1f;
  assert(ls_calculate_spatial_state(&fullStateIn, &fullStateOut) == 0);
  assert(near(fullStateOut.position.x, 0.1f));
  assert(near(fullStateOut.movement.x, 10.0f));
  assert(near(fullStateOut.float_velocity_mps, 10.0f));
  assert(fullStateOut.velocity_class == 3);
  assert(near(fullStateOut.direction.x, 1.0f));
  assert(near(fullStateOut.direction.y, 0.0f));

  fullStateIn.motion.root_motion.animation_root_position = {0.0f, 0.0f};
  assert(ls_calculate_spatial_state(&fullStateIn, &fullStateOut) == 0);
  assert(fullStateOut.velocity_class == 0);
  assert(near(fullStateOut.float_velocity_mps, 0.0f));
  assert(near(fullStateOut.movement.x, 0.0f));
  assert(near(fullStateOut.direction.x, std::sin(0.1f)));
  assert(near(fullStateOut.direction.y, -std::cos(0.1f)));

  fullStateIn.rotation_smuggle_offset_radians = NAN;
  assert(ls_calculate_spatial_state(&fullStateIn, &fullStateOut) == -1);
  assert(ls_calculate_spatial_state(nullptr, &fullStateOut) == -1);
  assert(ls_calculate_spatial_state(&fullStateIn, nullptr) == -1);

  return 0;
}
