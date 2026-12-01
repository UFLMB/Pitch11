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

This remains a narrow mathematical extraction. It does not include body quaternion extraction or animation state progression, and is not a replacement for upstream `HumanoidBase::Process()`.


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

This does not require guessing the allowed-direction table. Velocity classification is now supplied by the exact upstream thresholds in `velocitystate.hpp`. The sprint/walk angle clamps remain based on the verified constants in `CalculateSpatialState`.


## Exact velocity classification

Located the pinned upstream definition in `src/onthepitch/velocitystate.hpp`. The extracted classifier now uses the exact inclusive boundaries:

- idle: below 1.8 m/s
- dribble: 1.8 to below 4.4 m/s
- walk: 4.4 to below 6.2 m/s
- sprint: 6.2 m/s and above

This corrects the earlier three-state abstraction: upstream has four velocity classes, and dribble is a moving state. The body-angle adaptation now treats dribble as moving but applies the special angular clamp only to walk and sprint, matching `CalculateSpatialState`.

The contract test covers values immediately below and exactly at each threshold, plus NaN rejection. These changes are still awaiting a confirmed CI run.


## Animation position-cache movement sampling

The pinned upstream source is `src/onthepitch/player/humanoid/humanoid_utils.cpp`, function `CalculateMovementAtFrame()`.

- The input is the original animation position cache from `Match::GetAnimPositionCache(anim)`, not the per-animation cache after smuggle offsets.
- Each adjacent 2D position delta is multiplied by 100 to produce metres/second for the 10 ms simulation tick.
- Frame 0 uses the forward difference (cache[1] - cache[0]); the final cache frame uses the backward difference (last - previous). Both endpoint rules bypass smoothing.
- Interior frames average the adjacent per-frame movement vectors over the inclusive window `frameNum - smoothFrames` through `frameNum + smoothFrames`, excluding frame 0 as a delta source and ignoring indices outside the cache.
- The normal spatial-state call uses the current integer animation frame with `smoothFrames=1`.
- The physics-vector call supplies a fractional frame expression to an unsigned-integer parameter. C++ therefore truncates that expression before the helper samples the cache; it does not interpolate between frame indices. The port API takes the already-truncated integer frame explicitly.

A native contract helper now reproduces these rules, validates cache pointers/counts/frame bounds and finite cache coordinates, and bounds the smoothing window even for an extreme `smoothFrames` input. Tests cover both endpoints, an interior centred average, an integer frame sample, an oversized smoothing window, and invalid inputs.

The helper header also now contains the body-direction and velocity-classification implementations exercised by the existing contract test. During this step, inspection of the actual branch file revealed those implementations were absent even though the test referenced them; they have been restored before extending the contract. CI must confirm the complete translation unit compiles and runs.


## Root motion + animation movement composition

Added `ls_calculate_spatial_motion()` to reproduce the motion-vector composition in the pinned `HumanoidBase::CalculateSpatialState()`:

- `root_motion.position` and `physics_movement_mps` are calculated from the current animation root sample, previous 2D position, and the three smuggle/offset movement terms.
- When the original animation position cache is present, `animation_movement_mps` is sampled using `CalculateMovementAtFrame(cache, frameNum, smoothFrames)` and rotated by `startAngle`.
- When the original animation position cache is absent, upstream leaves `animMovement` equal to `physicsMovement`; the helper follows that fallback.
- The API rejects inconsistent cache pointer/count combinations rather than silently selecting a different path.

Contract coverage now checks the rotated original-cache vector, the no-cache fallback, and invalid cache combinations. This is still only the motion-vector portion of `CalculateSpatialState`; it does not yet execute body-keyframe quaternion extraction, velocity/direction selection, `SpatialState::movement` default selection, animation progression, or the later command/physics pipeline.

## Complete spatial-state selection and integration policy

The next extraction stage now covers the remaining deterministic selection in
`HumanoidBase::CalculateSpatialState()`:

- `SpatialState::movement` keeps the upstream default: `physicsMovement`.
  The separately sampled `animMovement` remains available; it is not silently
  substituted for the selected movement.
- Velocity is the length of the selected movement and uses the exact upstream
  four-class thresholds.
- Moving direction is the normalized selected movement. Idle direction falls
  back to the animation body's facing vector.
- The body-facing vector is formed from the animation `body` keyframe's Z
  angle, `startAngle`, and `rotationSmuggleOffset`. The source's additional
  quaternion-to-vector temporary is unused in this function.
- The current upstream setting is explicitly
  `preferCorrectVeloOverCorrectAngle = true`; sprint/walk facing is clamped
  rather than reducing velocity. The extracted helper preserves that active
  behavior.
- The movement angle is normalized to the upstream `[-pi, pi]` range, and the
  body-direction stage produces both quantized and non-quantized directions.

This remains a deterministic spatial-state extraction, not a complete player
simulation. Animation selection, animation frame progression, interruption and
requeue logic, command generation, collision response, and the later physics
pipeline remain upstream responsibilities until independently extracted and
parity-tested.

## Preserve the best working subsystem; animation migration is deferred

The integration rule is **capability-first, not replacement-first**:

- Keep the League-Soccer implementation wherever it already behaves better or
  is more complete. Do not replace a working subsystem merely to make it look
  like Pitch11 or to force a uniform rewrite.
- Where Pitch11 has a demonstrably better, compatible subsystem, retain or
  integrate it only after a focused comparison and regression test. Do not
  regress League-Soccer gameplay, physics, AI, keeper behavior, or animation
  timing for visual consistency.
- For the current integration phase, use League-Soccer's original animation
  assets, animation selection, and animation progression. Do not migrate
  Pitch11 animations into the gameplay path yet.
- Revisit Pitch11 animation assets and their mapping/retargeting only in a
  later, dedicated migration phase, after the unified League-Soccer-based game
  is stable and its movement/animation contracts have parity coverage.
- Pitch11 stadium, pitch, models, kits, UI, loading screen, and audio remain
  candidates for selective integration; each must earn its place through
  compatibility and quality checks rather than being copied wholesale.

The browser game is not yet a playable unified match. This policy does not
change that status, and does not alter Pitch11 `main` or the live deployment.

## Base-class animation lifecycle reference (not active player dispatch)

Pinned reference source: `src/onthepitch/player/humanoid/humanoidbase.cpp`,
`HumanoidBase::Process()` and `HumanoidBase::SelectAnim()`.

Important: this section describes the base-class lifecycle only. Active match
players use the derived `Humanoid::Process()` and `Humanoid::SelectAnim()`
path documented in the later dispatch-correction section.

The current browser extraction must not replace this logic with a simplified
state machine. The source establishes the following order:

1. `HumanoidBase::Process()` calculates the current spatial state before it
   advances `currentAnim->frameNum` and `previousAnim->frameNum`.
2. The current animation reaching its final frame schedules a switch
   interruption. Existing interruption state is considered before any new
   requeue decision.
3. For an interruption, the humanoid requests a `PlayerCommandQueue` from the
   player/controller (or constructs the trip command fallback). It tries
   commands in queue order and stops at the first command for which
   `SelectAnim()` succeeds.
4. `SelectAnim()` first updates factual spatial state when required, then
   builds a `CrudeSelectionQuery` filtered by function type, incoming velocity,
   incoming body direction, outgoing special-state continuity, possession
   retain-state continuity, optional special variables, and trip type.
5. If a movement query has no candidate, the source falls back to the idle
   movement animation. For non-movement function types, no candidates means
   selection failure; it does not invent a substitute action.
6. Candidate ranking is staged and stable: desired movement/body look-at
   handling (including quadrant filtering for movement), idle-level similarity,
   foot continuity, incoming body-direction similarity, incoming velocity
   similarity, optional trip-direction similarity, and base-animation
   similarity for non-movement actions. The ordering is meaningful because
   stable sorts preserve earlier ranking when later predicates tie.
7. For movement, trip, and special actions, the selected candidate is passed
   through `CalculatePhysicsVector()`. This is not a cosmetic adjustment:
   it consumes player attributes, maximum velocity, touch state, current
   movement, animation metadata, original position cache, smuggle state and
   gameplay configuration to produce the next animation's position samples
   and rotation offset.
8. A requeue can be rejected when it would repeat the same movement quadrant
   (or nearly the same idle outgoing angle). A rejected requeue leaves the
   current animation running.
9. On success, the old animation is copied to `previousAnim`; the selected
   League-Soccer animation becomes `currentAnim` at frame 0; touch metadata,
   smuggle values, incoming/outgoing movement, original-cache-derived positions,
   originating command and interrupt cause are stored. Body rotation smoothing
   is derived from the previous relative body angle and the new animation's
   incoming body angle.
10. The next frame is then prepared using the selected animation's position
    cache when present, or its keyframe fallback, while smuggle offsets and
    rotation are applied. Rendering consumes the resulting animation apply
    buffer separately from the authoritative simulation update.

### Extraction boundary and why it is not being rewritten yet

The selection path depends on the upstream animation database's crude query
and quadrant tables, animation metadata conventions, player attributes,
ball-retention state, command queue semantics, `CalculatePhysicsVector()`,
and the original animation position cache. Porting only the ranking function
would not preserve behavior: the query candidate set and the calculated
per-frame root path are equally important.

Accordingly, the current integration keeps the League-Soccer animation assets,
database, candidate query, ranking order, frame progression, interruption /
requeue behavior, and physics-vector generation as the authoritative
implementation. The next safe extraction work is to expose the minimum
read-only animation metadata and command/query inputs through explicit
snapshots, then compare the selected animation ID, start frame, root samples,
and rotation-smuggle values against the pinned native upstream reference.
Only after those parity tests pass should any part be moved behind a browser
boundary. No Pitch11 animation assets are substituted in this phase.


## Read-only animation decision snapshot contract

The pinned upstream source structures and their ownership boundaries have now
been inspected. The concrete schema proposal, ABI validation rules, exact
capture seam, outcome instrumentation requirements, and parity gate are
specified in `ANIMATION-SELECTION-SNAPSHOT-CONTRACT.md`.

Important boundary: the existing controller snapshot is taken before the
humanoid's animation selection. It cannot report the selected animation or
the final generated root samples. Those values are now observed through a
bounded per-call context at the actual `Humanoid::Process()` queue call site
and the derived `Humanoid::SelectAnim()` path. The selector itself remains
unchanged; no second selector or animation replacement state machine is used.

The candidate list is copied only after the upstream filtering/ranking stages.
The observer currently distinguishes selected, no-candidate,
movement-suitability, and generic selection-failure outcomes. Pre-query
ball/requeue guards and same-quadrant requeue rejection still need more
specific outcome instrumentation.


## Animation-selection snapshot implementation status (2026-12-01)

- The initial v1 ABI and validator were a transport skeleton. The schema has since advanced to v3 with complete bounded `PlayerCommand`/touch/query/property records, stable target-player IDs, collection revision, ordered candidate IDs, selected/rejected identifiers, and bounded animation samples.
- The active-player dispatch audit confirmed that match players use `Humanoid::Process()` and its derived `Humanoid::SelectAnim()`, not the `HumanoidBase` selector path.
- The runtime observer now captures the exact queue index and selected/no-candidate/suitability/generic-failure outcomes. It is installed only in the experiment build and does not replace or reorder the upstream selector.
- Remaining parity gap: pre-query ball-distance/ball-motion/requeue guards are recorded as `PRE_QUERY_REJECTED/UNCLASSIFIED` rather than with their exact reason. Same-quadrant requeue rejection is now captured separately. Browser animation playback/migration is not implemented.


## Animation-selection snapshot schema v2 (2026-12-01)

The snapshot ABI was expanded to v2 from the pinned upstream field inventory:

- Complete `PlayerCommand` presence flags and values, including all `TouchInfo` scalar/vector fields; raw touch target pointers are represented by stable player IDs/sentinels only.
- Named flags for all `CrudeSelectionQuery` enable/behavior fields, with the pickup-ball value represented separately.
- Bounded ordered key/value capture for the upstream `Properties` map, including a truncation flag.
- Additional ABI size/offset assertions and validation for flag masks, finite touch values, property bounds, string termination, map order, and truncation markers.

Native contract tests for schema v2 passed in GitHub Actions run [46589312240](https://github.com/UFLMB/Pitch11/actions/runs/46589312240), commit `18055bfcc8d9be81dbead70e27d427bfc26ac314`. The full workflow completed successfully, including native patched League-Soccer compilation and the WASM/parity/browser contract steps.

### Later runtime-observer update (schema v3)

Runtime capture is now implemented as an isolated observer on the active `Humanoid::Process()` queue loop and derived `Humanoid::SelectAnim()` path. It preserves the queue index and captures selected animation metadata and bounded samples, with explicit no-candidate/suitability/generic-failure outcomes. The collection revision source is also present. Full parity is not yet established: pre-query guard outcomes and same-quadrant requeue rejection remain coarse, and the complete WASM/browser workflow must pass.


## Animation collection generation

The isolated upstream patch `0002-add-animation-collection-revision.patch` adds a monotonic 64-bit `AnimCollection` revision. It advances at construction, after `Clear()`, and after `Load()`; `GetRevision()` is read-only. This gives future animation-selection snapshots a generation identity without exporting pointers or relying on collection indices alone.

The revision patch applied and compiled in the earlier isolated build. The current animation observer copies this revision into selected-animation records; see the runtime status below.


## Active Humanoid dispatch correction (pinned upstream audit)

The earlier movement/animation notes described `HumanoidBase::Process()` and `HumanoidBase::SelectAnim()`, but actual match players instantiate `Humanoid`, which overrides both methods.

Verified in pinned `humanoid.hpp` and `humanoid.cpp`:

- `Humanoid::Process()` is the active player update and contains its own `PlayerCommandQueue` loop; it does not call `HumanoidBase::Process()`.
- That loop calls the protected virtual override `Humanoid::SelectAnim()` directly.
- `Humanoid::SelectAnim()` contains additional ball-distance/ball-motion guards, requeue guards, query construction, player-specific filtering/ranking, function-specific candidate selection, physics-vector generation, and final animation assignment. It does not delegate to `HumanoidBase::SelectAnim()`.

Consequently, the runtime animation-decision snapshot is attached to the queue at `Humanoid::Process()` and the real decision path in `Humanoid::SelectAnim()`. A hook only in the base selector would miss actual player decisions. The observer now exists. Early pre-query rejection is recorded as `PRE_QUERY_REJECTED/UNCLASSIFIED`, not as an empty candidate set; exact ball-distance/ball-motion/requeue stages still need instrumentation.


## Animation-selection observer native build checkpoint (2026-12-01)

The isolated runtime observer patch set now applies to pinned upstream commit
`087414cde936c3e26ed0b8c244d9d85425ec5657`. The CI uses an exact-source
Python patcher that fails closed unless each expected selector anchor appears
exactly once. In GitHub Actions run
[46594660607](https://github.com/UFLMB/Pitch11/actions/runs/46594660607), the
following steps completed successfully:

- upstream patch application and observer-header integration;
- native controller snapshot ABI contract;
- native tick-context/input ABI contract;
- scene-independent headless core contract;
- animation-selection snapshot ABI contract;
- extracted upstream humanoid root-motion contract;
- patched native League-Soccer controller/game-library compilation.

The complete configured workflow subsequently passed in runs
[46593140045](https://github.com/UFLMB/Pitch11/actions/runs/46593140045),
[46594149131](https://github.com/UFLMB/Pitch11/actions/runs/46594149131), and
[46594660607](https://github.com/UFLMB/Pitch11/actions/runs/46594660607)
(28/28 steps each), including WASM physics build/smoke test, parity checks,
browser bridge/fixed-step/frame contracts, and demo packaging. This checkpoint still
does not close the animation milestone: no browser-side Humanoid animation
playback or native-vs-browser animation-decision parity test exists yet.
