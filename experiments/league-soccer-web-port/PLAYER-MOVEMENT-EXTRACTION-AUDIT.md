# League-Soccer player movement extraction audit

Pinned upstream: `awest813/League-Soccer` commit `087414cde936c3e26ed0b8c244d9d85425ec5657`.

This document records the source-level movement path before porting it. It is intentionally an audit, not a replacement movement implementation.

## Confirmed update order

- `src/onthepitch/player/player.cpp`, `Player::Process()`: process controller (or external controller), then capture the humanoid position before/after `CastHumanoid()->Process()`; use the resulting displacement for fatigue accounting.
- `src/onthepitch/player/playerbase.cpp`, `PlayerBase::Process()`: controller `Process()` followed by humanoid `Process()`.
- `src/onthepitch/player/humanoid/humanoidbase.cpp`, `HumanoidBase::Process()`: refresh gameplay configuration factors; decay offsets/difficulty; obtain the current mental image; calculate spatial state; advance current/previous animation frame counters; handle animation interruption/requeue; ask the player/controller for a command queue; select an applicable animation; establish animation start position/angle and predicted situation; then apply animation state and update motion buffers.
- `src/onthepitch/player/humanoid/humanoid.cpp`, `Humanoid::Process()`: specialized humanoid/player animation processing layered on the base humanoid state and match-dependent ball/player queries.

## Important conclusion

Upstream movement is **not** a direct `input axis × speed × delta` integrator. Player commands request a function/action, desired direction and velocity, strict-movement behavior, and optional touch/trip metadata. The humanoid chooses and advances an animation. Root displacement, animation movement, movement/action smuggle offsets, body orientation, current spatial state and gameplay configuration all contribute to the resulting world movement.

Therefore, the current `league-soccer-headless-core.h` is only a contract-test stub and must not be used as the real player movement implementation. Its constant input speed is deliberately not authoritative.

## Safe extraction sequence

1. **Freeze the authoritative command order.** Preserve controller → command queue → humanoid command selection → spatial update. Do not invent a new AI or reorder phases.
2. **Separate render-only animation data from root-motion data.** Identify the smallest animation fields needed for position, velocity, facing, and animation frame progression. Keep skeleton pose, mesh skinning, debug pilons, and renderer buffers outside the headless target.
3. **Port the deterministic root-motion calculation.** Start with the upstream spatial-state and root displacement calculations, retaining upstream float precision and configuration factors. Use source-derived test vectors and compare against a native reference harness.
4. **Expose explicit dependencies.** Replace hidden Match/Team/Player/configuration lookups with immutable per-tick snapshots and narrow query interfaces. Keep ball/nearby-player queries explicit; do not silently substitute zero or synthetic values.
5. **Validate parity before wiring.** For identical command, initial spatial state, animation root-motion sample, config, and tick duration, compare native upstream and extracted core position, velocity, heading, and frame index. Cover idle, acceleration, turns, sprint, stop, possession/touch transitions, interruption/requeue, and pause.
6. **Only then replace the demo core.** Feed actual upstream controller commands and extracted root motion into the headless match frame. Keep the old constant-speed contract test as a boundary test only, renamed/documented so it cannot be mistaken for gameplay.

## Current limitations

- No authoritative player movement has been ported into the browser yet.
- The snapshot and command DTOs are transport contracts; they do not themselves execute controller or humanoid logic.
- The ball WASM artifact and successful native build do not establish a playable browser match.
- No changes are made to Pitch11 `main` or the live deployment.


## Root-motion extraction progress

The first native helper now preserves both branches of upstream position reconstruction:

- cached per-frame positions are added directly to `startPos`;
- fallback player keyframe positions are rotated by `startAngle` before being added.

It also reproduces the upstream separation between actual displacement and physics movement:

`physicsMovement = actualMovement - actionSmuggleMovement - movementSmuggleMovement - positionOffsetMovement * 0.5`

This remains a narrow mathematical extraction. It does not yet include `CalculateMovementAtFrame` animation-cache sampling, body quaternion extraction, allowed body-direction quantization, velocity enum thresholds, or animation state progression. Those dependencies must be extracted separately before this can replace upstream `HumanoidBase::Process()`.


## Non-quantized body-direction stage

A separate helper now reproduces the non-quantized direction adaptation from the same upstream function:

- idle movement uses the canonical local forward direction;
- moving players transform the world body direction into movement-relative space;
- sprint body angle is constrained to 0.12π when the original 0.125π limit is reached;
- walk body angle is constrained to 0.495π when the original 0.5π limit is reached;
- the relative direction is transformed back into world space.

The helper accepts an explicit velocity class (idle/walk/sprint); mapping the upstream velocity enum and speed thresholds is intentionally not guessed. The upstream `ForceIntoAllowedBodyDirectionVec` quantization is also not reproduced yet. Therefore these outputs are non-quantized intermediate values, not a complete replacement for `SpatialState`.


## Allowed body-direction quantization

The upstream implementation is now fully identified for this stage:

- `ForceIntoAllowedBodyDirectionVec` selects the allowed direction with the greatest dot product against the source vector.
- The upstream constructor's exact allowed local directions are forward, ±45°, and ±135° (in its signed angle convention).
- The chosen local direction is rotated back by the player's movement angle to produce the quantized world-space body direction.
- Both non-quantized and quantized relative/world vectors and angles are retained in the helper output.

This does not require guessing the allowed-direction table. Velocity classification remains an explicit input because the upstream `FloatToEnumVelocity` implementation and its threshold constants have not yet been located in the pinned source files inspected so far. The sprint/walk angle clamps remain based on the verified constants in `CalculateSpatialState`.


## Exact velocity classification

Located the pinned upstream definition in `src/onthepitch/velocitystate.hpp`. The extracted classifier now uses the exact inclusive boundaries:

- idle: below 1.8 m/s
- dribble: 1.8 to below 4.4 m/s
- walk: 4.4 to below 6.2 m/s
- sprint: 6.2 m/s and above

This corrects the earlier three-state abstraction: upstream has four velocity classes, and dribble is a moving state. The body-angle adaptation now treats dribble as moving but applies the special angular clamp only to walk and sprint, matching `CalculateSpatialState`.

The contract test covers values immediately below and exactly at each threshold, plus NaN rejection. These changes are still awaiting a confirmed CI run.
