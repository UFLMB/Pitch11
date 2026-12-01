#include "league-soccer-animation-frame-step.h"
#include "league-soccer-root-motion.h"

#include <cassert>
#include <cmath>
#include <cstdint>
#include <limits>

int main() {
  LSAnimationFrameStepInput input{8, 2, 10, 0, 0};
  LSAnimationFrameStepOutput output{};
  assert(ls_calculate_animation_frame_step(&input, &output) == 0);
  assert(output.current_frame == 9);
  assert(output.previous_frame == 3);
  assert(output.switch_requested == 1);

  /* Exact equality is preserved: a counter already beyond the last-frame boundary does not switch. */
  input = {9, 2, 10, 0, 0};
  assert(ls_calculate_animation_frame_step(&input, &output) == 0);
  assert(output.current_frame == 10);
  assert(output.switch_requested == 0);

  /* An already pending interruption suppresses the automatic end switch. */
  input = {8, 2, 10, 1, 0};
  assert(ls_calculate_animation_frame_step(&input, &output) == 0);
  assert(output.current_frame == 9);
  assert(output.previous_frame == 3);
  assert(output.switch_requested == 0);

  /* The switch is an exact equality check after increment, not >=. */
  input = {7, 2, 10, 0, 0};
  assert(ls_calculate_animation_frame_step(&input, &output) == 0);
  assert(output.current_frame == 8);
  assert(output.switch_requested == 0);

  input = {8, 2, 10, 0, 1};
  assert(ls_calculate_animation_frame_step(&input, &output) == 0);
  assert(output.current_frame == 0);
  assert(output.previous_frame == 9);
  assert(output.switch_requested == 1);

  /* A successful requeue copies the incremented old frame to previousAnim. */
  input = {4, 17, 24, 1, 1};
  assert(ls_calculate_animation_frame_step(&input, &output) == 0);
  assert(output.current_frame == 0);
  assert(output.previous_frame == 5);
  assert(output.switch_requested == 0);

  /* A rejected/failed selection keeps both independently incremented frames. */
  input = {4, 17, 24, 1, 0};
  assert(ls_calculate_animation_frame_step(&input, &output) == 0);
  assert(output.current_frame == 5);
  assert(output.previous_frame == 18);
  assert(output.switch_requested == 0);

  /* SpatialState samples the current frame before Humanoid::Process increments it. */
  const LSRootMotionVec2 cache[] = {
      {0.0f, 0.0f}, {0.1f, 0.0f}, {0.3f, 0.0f}, {0.6f, 0.0f}};
  LSSpatialMotionInput motion{};
  motion.root_motion.start_position = {0.0f, 0.0f};
  motion.root_motion.previous_position = {0.0f, 0.0f};
  motion.root_motion.animation_root_position = {0.6f, 0.0f};
  motion.original_animation_positions = cache;
  motion.original_animation_position_count = 4;
  motion.frame_num = 2;  /* sample frame 2, not the incremented frame 3 */
  motion.smooth_frames = 1;
  LSSpatialMotionOutput motion_output{};
  assert(ls_calculate_spatial_motion(&motion, &motion_output) == 0);
  assert(std::fabs(motion_output.animation_movement_mps.x - 20.0f) < 0.0001f);

  input = {2, 0, 4, 0, 1};
  assert(ls_calculate_animation_frame_step(&input, &output) == 0);
  assert(output.switch_requested == 1);
  assert(output.previous_frame == 3);
  assert(output.current_frame == 0);

  assert(ls_calculate_animation_frame_step(nullptr, &output) == -1);
  assert(ls_calculate_animation_frame_step(&input, nullptr) == -1);
  input.current_frame_count = 0;
  assert(ls_calculate_animation_frame_step(&input, &output) == -1);
  input = {INT32_MAX, 0, 24, 0, 0};
  assert(ls_calculate_animation_frame_step(&input, &output) == -1);
  input = {0, INT32_MAX, 24, 0, 0};
  assert(ls_calculate_animation_frame_step(&input, &output) == -1);
  input = {0, 0, 24, 2, 0};
  assert(ls_calculate_animation_frame_step(&input, &output) == -1);
  input = {0, 0, 24, 0, 2};
  assert(ls_calculate_animation_frame_step(&input, &output) == -1);
  return 0;
}
