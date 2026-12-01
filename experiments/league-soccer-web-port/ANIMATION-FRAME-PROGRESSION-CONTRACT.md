# Animation frame progression contract

Status: extracted contract helper and native test are implemented on the
experiment branch. This is a source-faithful contract for the active
`Humanoid::Process()` frame-counter transition; it does not replace or drive
the upstream animation state machine.

Pinned upstream:
`awest813/League-Soccer`
`087414cde936c3e26ed0b8c244d9d85425ec5657`.

## Active update order

The actual match-player path is `Humanoid::Process()`, not
`HumanoidBase::Process()`. In the pinned source the relevant order is:

1. Refresh gameplay factors and mental image.
2. Run `CalculateSpatialState()` using the current animation state.
3. Clear `spatialState.positionOffsetMovement`.
4. Increment both `currentAnim->frameNum` and `previousAnim->frameNum`.
5. If the incremented current frame is exactly
   `currentAnim->anim->GetFrameCount() - 1`, and no interruption is already
   pending, set the interruption to `e_InterruptAnim_Switch`.
6. Evaluate whether requeue is allowed. Existing pending interruption blocks
   a new requeue; further conditions use possession/ball distance, match-time
   modulo predicates, animation function type, special-state metadata, and
   requeue delay.
7. If interrupted, build the command queue and call the derived
   `Humanoid::SelectAnim()` in queue order. The first successful command wins.
8. On success, `*previousAnim = *currentAnim` copies the old animation at its
   already-incremented frame. The new `currentAnim` receives the selected
   animation, generated position samples, smuggle state and metadata, and its
   frame counter is reset to zero.
9. If no selection succeeds during a requeue, the old current and previous
   counters remain incremented. The switch-interruption failure path has
   additional upstream diagnostics/recovery behavior and is not abstracted by
   this frame-step helper.
10. Requeue delay is decremented and the animation-apply buffer is updated
    using the upstream smoothing rules.

## Extracted helper boundary

`league-soccer-animation-frame-step.h` models only the deterministic counter
transition and automatic end-of-animation switch predicate:

- both current and previous frame counters increment first;
- automatic switch is an exact equality check after increment, not a
  greater-than-or-equal check;
- a pre-existing interruption suppresses that automatic switch request;
- on successful selection, the incremented old current frame becomes the
  previous animation frame and the new current animation starts at frame 0;
- when selection fails, both independently incremented counters remain.

The helper validates null pointers, invalid boolean values, non-positive frame
counts, and signed-counter overflow. It does not reproduce requeue scheduling,
command selection, rendering interpolation, root-motion generation, or
animation assets. Those remain upstream-owned.

## Contract tests

The native contract covers:
- final-frame equality and one-frame-before behavior;
- suppression by an already-pending interruption;
- successful switch reset and old-current-to-previous handoff;
- successful requeue reset;
- failed/rejected selection preserving both increments;
- invalid inputs and integer overflow;
- ordering with `ls_calculate_spatial_motion()`: sample the original animation cache at the pre-increment frame, then increment the frame counter and apply the end-switch/reset transition.

The combined fixture uses a non-linear four-sample cache so sampling the
pre-increment frame is distinguishable from sampling the next frame. It checks
the upstream order: spatial movement sample first, frame increment second,
then successful animation-switch handoff. This is still a helper-level
contract test, not a live match playback test. The next parity stage must
exercise the combined sequence against deterministic upstream runtime
fixtures and compare the captured selected animation/root samples. No Pitch11
animation replacement or browser playback is introduced here.


## CI verification

GitHub Actions run [46598025464](https://github.com/UFLMB/Pitch11/actions/runs/46598025464)
passed the extracted frame-step contract together with the root-motion
contract, the schema v5 snapshot contract, and the patched native
League-Soccer library build. The frame/root-motion fixture specifically
verifies that the original animation cache is sampled at the pre-increment
frame before the exact end-frame switch and successful frame-zero reset.
