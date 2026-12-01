# Ball prediction kernel extraction contract

Pinned upstream: `awest813/League-Soccer@087414cde936c3e26ed0b8c244d9d85425ec5657`

Source of truth:
- `src/onthepitch/ball.cpp`, `Ball::CalculatePrediction()` and `Ball::Process()`
- `src/onthepitch/ballphysics.cpp`, `ApplyBallMotionForces()`
- `src/onthepitch/ballphysics.hpp`
- `src/gamedefines.hpp` pitch/goal dimensions

## Pure-kernel boundary

The extracted prediction kernel must accept:
- persistent `BallSimulationState` (position, momentum, rotation, orientation, physics config)
- explicit immutable pitch/goal dimensions
- the current match goal-membership flag (`Match::IsBallInGoal()` currently returns `ballIsInGoal`)
- prediction horizon and fixed 10 ms output interval

It must return:
- all prediction positions, including sample 0
- first 10 ms momentum and spin state
- first 10 ms orientation
- whether the first sample touches the net
- collision/event flags for woodwork and net contact

The kernel must not own or call:
- `Match`, `Scene3D`, geometry, sound, resource managers
- controller rumble, excitement boost, debug draw
- temporal render buffers or `Put()`

The host adapter remains responsible for translating event flags into goalpost audio, excitement boost, and controller rumble. Those effects must occur only where the original first-sample collision branch would have fired; prediction-only future woodwork must not trigger presentation effects.

## Exact upstream ordering to preserve

For each 10 ms prediction sample:
1. `ApplyBallMotionForces` updates gravity, drag, wind, bounce, and turf friction.
2. On the first sample only, resolve post and crossbar woodwork; apply the original positional correction and momentum response.
3. On the first sample only, resolve side/rear/top net response using the current `ballIsInGoal` flag.
4. Apply ground-induced spin and spin-to-horizontal-momentum coupling.
5. Apply Magnus/swerve to momentum.
6. Advance position by the updated momentum.
7. Advance orientation from the current spin quaternion.
8. Store each 10 ms prediction position.
9. Capture momentum, spin, and orientation at exactly 10 ms.

Do not reorder these stages. In particular, woodwork modifies the same sample's momentum before net response, ground spin, and Magnus; net response also occurs before position advance.

## Fixed upstream values

- prediction step: 0.01 s
- prediction horizon: `ballPredictionSize_ms = 3000`
- output positions: sample 0 plus one sample per 10 ms
- ball radius: physics config default 0.11 m
- post radius: 0.07 m
- pitch half-length: 55 m
- goal depth: 2.55 m
- goal height: 2.5 m
- goal half-width: 3.7 m
- woodwork and net checks: first sample only
- `ballTouchesNet`: set only when a net branch fires at 10 ms

## Semantic traps

- `Match::IsBallInGoal()` reads the match's current `ballIsInGoal` flag. It is not derived from the predicted ball position. The extracted kernel must receive this flag explicitly; do not silently replace it with a geometric test.
- Woodwork correction preserves the untouched axis exactly as the original source does.
- Post/crossbar responses use normalized vectors with explicit fallback normals; preserve these fallbacks.
- Net damping is `pow(0.95f, timeStep * 100.0f)`; preserve the source's side/rear/top thresholds and sign conventions.
- Ground rotation uses the source's quaternion delta, angular-rate cap, impact impulse, and grass influence bias.
- Magnus strength uses the source's 70 m/s normalized speed curve and 2.6 exponent.
- The current state-model contract tests state reset/commit/history only. It does not yet prove prediction-kernel parity.

## Validation gate before integration

1. Compile the extracted kernel against the pinned upstream math and ball-physics libraries.
2. Add golden trajectory fixtures covering ground roll, airborne drag, wind, wet/dry turf, bounce, spin, swerve, post, crossbar, and all three net surfaces.
3. Compare every 10 ms position plus first-sample momentum, rotation, orientation, and net-contact flag against a reference generated directly from the pinned upstream `Ball::CalculatePrediction()` source.
4. Require native parity before compiling the same kernel to WASM.
5. Keep the existing browser physics demo isolated; do not connect it to the live Pitch11 game until parity is established.

## Extraction implementation status (2026-12-01)

- Added `native/league-soccer-ball-prediction-kernel.hpp` with the complete ordered prediction loop, explicit geometry and `ballIsInGoal` inputs, and typed woodwork/net event flags.
- Added `native/league-soccer-ball-prediction-kernel-contract.cpp` covering the 300-position default horizon, finite rolling trajectory, first-sample net event behavior, and fixed 10 ms step validation.
- Added the native kernel contract to the experiment CI workflow.
- This is an extraction implementation and smoke contract, **not yet a proof of bit-for-bit or trajectory parity** with the upstream `Ball::CalculatePrediction()`. Native CI compilation is pending. Golden per-sample parity fixtures and the WASM adapter remain outstanding.


## Full upstream reference parity harness (2026-12-01)

- Added `upstream-patches/extract-ball-prediction-reference.py`. CI extracts the body of `Ball::CalculatePrediction()` from the pinned upstream checkout, strips only Match/presentation side effects, and binds the remaining algorithm to explicit state and goal/geometry inputs.
- Added `native/league-soccer-ball-prediction-upstream-parity-contract.cpp`. It compares all 300 position samples, first-sample momentum/rotation/orientation, and woodwork/net event flags for 11 scenarios: ground roll, airborne drag, wind, wet turf, bounce, spin/swerve, post, crossbar, and side/rear/top net contact.
- The workflow compiles and runs this generated reference contract immediately after the extracted-kernel contract. This is the first direct full-trajectory comparison against the pinned upstream function; it is not considered proven until the new CI step passes.
