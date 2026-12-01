#ifndef PITCH11_LEAGUE_SOCCER_ANIMATION_FRAME_STEP_H
#define PITCH11_LEAGUE_SOCCER_ANIMATION_FRAME_STEP_H

#include <limits.h>
#include <stdint.h>

#ifdef __cplusplus
extern "C" {
#endif

#define LS_ANIMATION_FRAME_STEP_SCHEMA_VERSION 1u

typedef struct LSAnimationFrameStepInput {
  int32_t current_frame;
  int32_t previous_frame;
  int32_t current_frame_count;
  uint32_t interruption_pending;
  uint32_t selection_succeeded;
} LSAnimationFrameStepInput;

typedef struct LSAnimationFrameStepOutput {
  int32_t current_frame;
  int32_t previous_frame;
  uint32_t switch_requested;
} LSAnimationFrameStepOutput;

/*
 * Mirrors the pinned Humanoid::Process() ordering:
 * 1. increment current and previous frame counters;
 * 2. request a switch only when the incremented current frame equals
 *    frame_count - 1 and no interruption was already pending;
 * 3. on a successful SelectAnim(), copy the incremented old current frame
 *    into previousAnim and reset the new current animation to frame zero.
 *
 * This is a contract helper only; it does not drive or replace upstream.
 */
static inline int32_t ls_calculate_animation_frame_step(
    const LSAnimationFrameStepInput* input, LSAnimationFrameStepOutput* output) {
  if (!input || !output || input->current_frame_count <= 0 ||
      input->interruption_pending > 1u || input->selection_succeeded > 1u ||
      input->current_frame == INT32_MAX || input->previous_frame == INT32_MAX)
    return -1;

  const int32_t incremented_current = input->current_frame + 1;
  const int32_t incremented_previous = input->previous_frame + 1;

  output->switch_requested =
      (!input->interruption_pending &&
       incremented_current == input->current_frame_count - 1)
          ? 1u
          : 0u;

  if (input->selection_succeeded) {
    output->previous_frame = incremented_current;
    output->current_frame = 0;
  } else {
    output->previous_frame = incremented_previous;
    output->current_frame = incremented_current;
  }
  return 0;
}

#ifdef __cplusplus
}
static_assert(sizeof(LSAnimationFrameStepInput) == 20,
              "Animation frame-step input ABI changed");
static_assert(sizeof(LSAnimationFrameStepOutput) == 12,
              "Animation frame-step output ABI changed");
#endif

#endif
