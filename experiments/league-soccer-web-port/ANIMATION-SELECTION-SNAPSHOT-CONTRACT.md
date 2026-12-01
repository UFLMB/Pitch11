# Animation selection snapshot contract (read-only)

Status: schema v3 and an isolated read-only runtime observer prototype are implemented on the experiment branch. The exact-source Humanoid observer patcher, patched native League-Soccer library, all five native ABI/root-motion contract steps, WASM physics build/smoke test, parity checks, and browser frame contracts passed in GitHub Actions run [46594660607](https://github.com/UFLMB/Pitch11/actions/runs/46594660607) (28/28 steps). This does not claim browser animation playback or full runtime decision parity.

Pinned upstream: `awest813/League-Soccer`
`087414cde936c3e26ed0b8c244d9d85425ec5657`.

## Authority and non-goals

The active upstream `Humanoid::SelectAnim()` path, `AnimCollection::CrudeSelection()`,
candidate filtering/ranking, `CalculatePhysicsVector()`, interruption and
requeue lifecycle, and animation frame progression remain authoritative. The
base-class selector remains upstream code but is not the active match-player
dispatch path.
This boundary is observational only: it must not change candidate ordering,
command queue order, selected animation, physics samples, smuggle values,
timing, or animation assets.

No Pitch11 animation assets, retargeting, or replacement state machine are
introduced by this contract.

## Source facts confirmed in the pinned revision

- `CrudeSelectionQuery` is declared in
  `src/onthepitch/player/humanoid/animcollection.hpp`. It includes opt-in
  filters and values for function type, foot, side/look-at, incoming and
  outgoing velocity, pickup-ball behavior, incoming body direction, incoming
  and outgoing ball direction, trip type, and `Properties`.
- `DataSet` is an alias for a container of integer animation indices in
  `src/gamedefines.hpp`; its concrete container is build-configuration
  dependent (`std::list<int>` or `std::deque<int>`). A snapshot must copy
  values in iteration order and must not expose iterators or pointers.
- `PlayerCommand` and `PlayerCommandQueue` are declared in
  `src/gamedefines.hpp`. The queue is a vector and its order is meaningful.
  Commands contain function type, desired movement/velocity, strictness,
  look-at, touch information, trip data, special variables, and modifier.
- `Anim` is declared in `humanoidbase.hpp`. It carries the selected
  collection index (`id`), frame, function type, interruption cause,
  incoming/outgoing movement, generated position samples, rotation-smuggle
  values/offset, touch metadata, and originating command.
- `Animation` exposes name, frame count, foot, and movement/body-direction
  metadata through methods in `src/utils/animation.hpp`.

## Proposed schema v1: decision record

Capture one record at the successful selection boundary, after upstream has
chosen the candidate and generated its physics vector, without changing that
path. A separate optional query/queue record may be captured immediately
before the attempt sequence.

Required decision fields:

- schema version and validity;
- monotonically increasing capture sequence and simulation tick;
- player/team identity and interruption cause;
- requested command queue length, the ordered command summaries, and the
  index of the command that succeeded (or an explicit no-selection outcome);
- query filter flags and values actually passed to `CrudeSelection()`;
- ordered candidate collection indices returned by the crude query, if
  captured at that exact point;
- selected collection index and animation name, function type, frame count,
  and selected start frame (normally frame zero on a successful switch);
- original position-cache sample count and a bounded set of samples with
  explicit sample indices (at minimum first, selected/current, penultimate,
  and final when present);
- incoming/outgoing movement vectors and rotation-smuggle offset;
- explicit outcome: selected, movement-idle-fallback, rejected-requeue,
  or no-candidate/failure.

The query/queue record and decision record must share the same sequence/tick
key. Do not infer the command index from matching command values: duplicate
commands are possible, so capture the actual queue position.

## ABI and validation rules

- Use a packed C-compatible struct with a schema version and fixed-width
  integer types; assert every exported struct size and important offset.
- Use bounded arrays and explicit counts. Reject counts above capacity.
- Copy strings into bounded UTF-8 byte arrays with explicit lengths; never
  export C++ string pointers.
- Export collection indices only together with the animation collection
  identity/revision supplied by the integration layer. An index alone is not
  a durable animation identity across database reloads.
- Validate finite vector/scalar values, legal enum ranges, frame bounds,
  sample-index bounds, and selected-index consistency.
- Use explicit sentinels for absent command/candidate/animation values.
- The capture path must not allocate, mutate upstream objects, retain raw
  pointers, or affect selection timing. If a safe bounded copy cannot be
  made at the source seam, omit that optional field rather than perturbing
  gameplay.
- Tests must cover ABI layout/version, zero and maximum counts, overflow,
  invalid indices, non-finite values, truncated strings, duplicate commands,
  stable queue/candidate order, frame/sample boundaries, and all outcome codes.

## Extraction seam and stop conditions

The existing controller snapshot is captured in `PlayerController::Process()`,
before the humanoid's later animation decision. It cannot truthfully report
the chosen animation or the final generated root samples. The new decision record is captured through the active `Humanoid::Process()`
queue call site and the derived `Humanoid::SelectAnim()` path. The candidate
list is copied after the upstream filtering/ranking stages, where its ordered
contents are available. Current instrumentation distinguishes selected,
no-candidate, movement-suitability, and generic failure outcomes; early
pre-query and same-quadrant requeue rejection still need separate stages.

Do not add a second, approximate selector in the browser. Do not serialize
the entire animation database or the full `Animation` object graph. If the
ordered candidate set or successful queue index cannot be observed without
changing upstream semantics, record that limitation and stop rather than
reconstructing it later from heuristics.

## Parity gate before any migration

Run the same deterministic command/query fixtures against pinned native
upstream and the extracted snapshot boundary. Require exact agreement for
queue order, query flags/values, ordered candidate indices, selected
collection identity, selected start frame, outcome/interruption cause, and
sample indices. Compare float vectors and rotation-smuggle values using a
documented tolerance appropriate to the existing native/WASM numeric path.

Passing this gate only validates observation. It does not authorize replacing
upstream animation selection, physics-vector generation, frame progression,
or assets. Those remain upstream-owned until a separate, explicitly reviewed
migration milestone.


## Pinned-source field inventory: schema v1 is not runtime-complete

The v1 header and its native contract test are implemented and CI-verified, but v1 is a transport skeleton, not a complete representation of the pinned upstream decision. A field-by-field comparison against commit `087414cde936c3e26ed0b8c244d9d85425ec5657` found these omissions:

### PlayerCommand

The upstream `PlayerCommand` in `src/gamedefines.hpp` contains more than the v1 command record currently exports:

- `useDesiredMovement` (the v1 record currently has no corresponding presence bit);
- `useDesiredLookAt` (the v1 record currently has no corresponding presence bit);
- `useTouchInfo` and the complete `TouchInfo`: input direction/power, auto direction/power biases, desired direction/power, and target/forced-target player references;
- `onlyDeflectAnimsThatPickupBall`;
- `useTripType` and `useDesiredTripDirection` presence flags;
- `useSpecialVar1` and `useSpecialVar2` presence flags;
- all scalar/vector values must remain distinguishable from values that are inactive because their presence flag is false.

The target player references are raw pointers upstream. A snapshot must never export those pointers; if needed, convert them to stable player IDs at capture time, with an explicit absent sentinel. This conversion must be verified against the actual player identity API before implementation.

### CrudeSelectionQuery

The complete upstream query in `src/onthepitch/player/humanoid/animcollection.hpp` includes the following switches and values. The v1 `filter_flags` is currently undocumented and does not encode this complete inventory:

- function type: `byFunctionType`, `functionType`;
- foot: `byFoot`, `foot`, `heedForcedFoot`, `strongFoot`;
- side/look-at: `bySide`, `lookAtVecRel`, `allowLastDitchAnims`;
- incoming velocity: `byIncomingVelocity`, `incomingVelocity`, `incomingVelocity_Strict`, `incomingVelocity_NoDribbleToIdle`, `incomingVelocity_NoDribbleToSprint`, `incomingVelocity_ForceLinearity`;
- outgoing velocity: `byOutgoingVelocity`, `outgoingVelocity`;
- pickup: `byPickupBall`, `pickupBall`;
- incoming body direction: `byIncomingBodyDirection`, `incomingBodyDirection`, `incomingBodyDirection_Strict`, `incomingBodyDirection_ForceLinearity`;
- incoming/outgoing ball direction: their respective enable flags and vectors;
- trip type: `byTripType`, `tripType`;
- `properties`, whose upstream representation is a `std::map<std::string, std::string>`.

The current `SelectAnim()` path sets only a subset of these fields, but the schema should represent the full upstream query type rather than silently making the DTO specific to today's assignments. Property capture must be bounded and preserve exact key/value strings and deterministic map order; an overflow/truncation indicator is required.

### Collection identity and candidate semantics

`AnimCollection::CrudeSelection()` enumerates the current `animations` vector in ascending collection index and pushes matching indices into `DataSet`. In this pinned build `DataSet` is a `std::deque<int>` unless `dataSetSortable` is defined. The later `SelectAnim()` ranking stages reorder that candidate sequence using stable sorts. The snapshot candidate list must be copied only after those ranking stages if it is intended to represent the final ordered candidates.

The isolated upstream patch adds a monotonic 64-bit collection revision that advances at construction, after Clear(), and after Load(). The observer copies this revision into each selected-animation snapshot; a raw pointer or vector index is never used as collection identity.

### Runtime-hook status and safe next seam

The experiment now instruments the active derived path rather than the unused base selector. The CI applies the observer with an exact-source Python patcher that requires each source anchor to match exactly once. A bounded per-call context is created at the `Humanoid::Process()` queue call site, preserving the exact queue index even when commands have duplicate values. The context is active only around the existing `Humanoid::SelectAnim()` call; no second selector is introduced and the virtual contract is unchanged.

The observer currently records the selected animation and its ID/name/frame count, collection revision, bounded original-position samples, incoming/outgoing movement, and rotation-smuggle offset. It distinguishes initial no-candidate, movement-suitability rejection, same-quadrant requeue rejection, and generic selection failure. The selected candidate list is copied after the upstream filtering/ranking stages.

The 14 pre-query returns are now classified at their source sites: ball distance, ball moving away, ball prediction divergence, and eleven requeue guards. The patcher fails closed unless the audited source contains exactly fourteen such returns before query construction. This classification has passed patch application and native compilation in CI; dedicated runtime fixture coverage for each guard is still outstanding.


## Schema v2 implementation update

Schema v2 now closes the field-inventory gaps identified above at the transport-contract level:

- The command record has explicit presence/behavior bits for desired movement/look-at, touch info, deflect-pickup restriction, trip type/direction, and both special variables.
- TouchInfo values are represented explicitly. The two upstream Player pointers are represented as player IDs with `LS_ANIMATION_SELECTION_PLAYER_NONE`; raw pointers are not part of the ABI.
- Query flags now have named bit definitions for every enable/behavior switch in the pinned `CrudeSelectionQuery`. The query record includes `pickup_ball` as a value separate from its enable bit.
- Query `Properties` are represented as bounded key/value UTF-8 byte arrays. The contract requires lexicographically ordered keys (matching the upstream `std::map` iteration order), explicit lengths, and a truncation flag.
- The ABI now asserts the command, query, property, vector, and sample sizes, plus the query offset. Validation checks known flag masks, property bounds/termination/order, finite touch values, and boolean/range constraints.

The v2 native contract tests exercise duplicate command values with an explicit queue index, touch target IDs, query flags, bounded properties, ordering, invalid flags, invalid strings, overflow, and non-finite touch data.

GitHub Actions run [46589312240](https://github.com/UFLMB/Pitch11/actions/runs/46589312240) completed successfully on commit `18055bfcc8d9be81dbead70e27d427bfc26ac314`. The v2 animation-selection contract step passed, and the complete configured workflow also passed the patched native League-Soccer library build, WASM build/smoke test, controller/travel-time parity tests, and browser frame contracts.

Schema v3 is now connected to the active `Humanoid` runtime path through the queue-context bridge and derived selector observer. The collection revision and non-allocating animation-name accessor are included in the isolated upstream patch set. The native contract tests and patched native library compile have passed in run [46593140045](https://github.com/UFLMB/Pitch11/actions/runs/46593140045). This is still not proof of full runtime decision parity: early pre-query guards and same-quadrant requeue rejection need distinct capture, and the complete WASM/browser workflow must pass.


## Animation collection generation source

A small upstream patch now gives each `AnimCollection` a monotonic 64-bit revision:

- a new collection receives a unique revision at construction;
- `Clear()` advances the revision after invalidating the animation vector;
- `Load()` advances it after the new collection is ready;
- `GetRevision()` exposes the value read-only.

The revision is generated by a process-wide atomic counter in the upstream translation unit. It is not a pointer, vector index, or hash of mutable animation contents. The patch is applied only in the isolated experiment build. GitHub Actions run [46590080548](https://github.com/UFLMB/Pitch11/actions/runs/46590080548) passed, including patch application, native League-Soccer library compilation, the v2 snapshot contract, and the full configured WASM/parity/browser test suite.

This supplies a stable collection-generation field for a future runtime decision record. It does not itself capture any animation decision.


## Critical selector-dispatch correction: active players use Humanoid overrides

A deeper dispatch audit found that the earlier extraction-seam description naming `HumanoidBase::Process()` and `HumanoidBase::SelectAnim()` was incomplete for actual match players.

Pinned upstream `Humanoid` declares its own overrides in `humanoid.hpp`:

- `Humanoid::Process()` implements the player update and command-queue iteration itself; it does not call `HumanoidBase::Process()`.
- `Humanoid::SelectAnim()` is a protected override. The `Humanoid::Process()` loop calls this derived selector directly. The derived selector does not delegate to `HumanoidBase::SelectAnim()`.

The active selection path is therefore:

1. `Humanoid::Process()` builds the actual `PlayerCommandQueue`, including the trip-command fallback.
2. It iterates commands in order and calls `Humanoid::SelectAnim(command, interruptAnim, preferPassAndShot)`; the first success ends the loop.
3. `Humanoid::SelectAnim()` first applies player-specific ball-distance/ball-motion guards and requeue guards. These can reject a command before any `CrudeSelectionQuery` exists.
4. It then builds the derived query (including function-type remapping, touch-driven outgoing-ball direction, velocity/body-direction flags, pickup-ball filter, incoming-ball direction, last-ditch allowance, and properties).
5. It runs `AnimCollection::CrudeSelection()`, applies player-specific filters and ranking (including priority/idle-level, foot, incoming body direction/velocity, trip direction, base-animation and deflect/catch ordering), chooses the function-specific candidate path, and may reject a candidate for movement suitability or same-quadrant requeue.
6. On success it assigns `currentAnim`, including the generated position samples, smuggle state, movement vectors, touch metadata, and originating command.

The runtime observer is now installed at the `Humanoid::Process()` queue call site and inside the derived `Humanoid::SelectAnim()` decision path. It preserves queue order and the exact command index, and observes selected/no-candidate/suitability/same-quadrant-requeue/generic-failure outcomes without changing selector behavior. The schema is v3.

The derived selector still has early-return paths before query construction. All fourteen are now captured as `PRE_QUERY_REJECTED` with explicit stages: ball-distance, ball-moving-away, ball-prediction-divergence, or requeue-guard. Same-quadrant requeue rejection is captured separately after candidate ranking. Do not label these as “no candidate”, and do not claim full outcome parity until they are explicitly instrumented.


## Animation-selection observer checkpoint — 2026-12-01, run 46596487137

The exact-source patcher now instruments all fourteen pre-query rejection returns with explicit stage values. The first three correspond to the audited ball-distance, ball-moving-away, and ball-prediction-divergence checks; the remaining eleven are requeue guards. The patcher requires the exact expected count and aborts if the pinned source changes.

GitHub Actions run [46596487137](https://github.com/UFLMB/Pitch11/actions/runs/46596487137) completed successfully on experiment commit `f5bcd1a89fe02a68a9f2fb03b75d81a5b890c356`. It passed:
- exact-source runtime observer patch application;
- all five native contract/root-motion test steps;
- patched native League-Soccer controller/game-library compilation;
- upstream math and ball-physics WASM build;
- native-vs-JavaScript controller reaction and travel-time parity checks;
- browser WASM bridge, fixed-step/frame integration, match-clock contract, and C ABI smoke test;
- isolated browser physics demo packaging.

This establishes that the instrumented native library and the existing physics/browser contracts build and pass in CI. It does **not** establish full animation-decision parity or browser animation playback. Remaining work includes exercising each outcome against deterministic runtime fixtures, verifying observer buffer access under the actual simulation/render threading model, measuring capture overhead, and checking that captured candidate/query/selected fields match the native decision path. The observer currently uses a shared fixed-size record buffer and counters; concurrent publication/read access must not be assumed safe without an explicit threading guarantee or synchronization.


## Animation-selection observer schema v4 checkpoint — 2026-12-01

Schema v4 corrects the position-sample semantics. The observer reads
`currentAnim->positions`, which is assigned from the selected action's
`positions_tmp` after upstream `CalculatePhysicsVector()` / action-specific
generation. These are the generated per-animation position samples used by
the active animation state, not the raw source animation database cache.
Accordingly, the ABI field is `generated_position_sample_count`. This avoids
misrepresenting generated root samples as raw cached source data.

The successful-selection record now copies the actual
`currentAnim->functionType` and `currentAnim->frameNum` rather than assuming
the requested command type and frame zero. This preserves the value at the
actual selected-state boundary.

The fixed per-tick observer buffer is now protected by a mutex for publication
and reads. The unsafe raw-pointer getter has been replaced by
`league_soccer_copy_animation_selection_snapshots(destination, capacity)`,
which copies a consistent bounded prefix while holding the same lock.
Publication remains bounded and non-allocating; mutex contention/latency still
needs measurement under realistic match load.

GitHub Actions run [46597109248](https://github.com/UFLMB/Pitch11/actions/runs/46597109248)
completed successfully on commit
`d392964e577ce2b82885d840e078fd0c9224a69f`. It passed the schema v4 ABI
contract, exact-source Humanoid observer patching, native patched
League-Soccer library compilation, WASM build/smoke test, native-vs-JavaScript
controller/travel-time parity checks, and browser bridge/fixed-step/frame
contracts.

This remains an observer/build milestone, not completion of the full
animation milestone. The remaining work is deterministic runtime fixture
coverage for every recorded outcome, end-to-end verification that the
captured query/candidate/selected data match the live native decision,
measurement of mutex/capture overhead, and frame-progression/root-motion
parity tests. Browser animation playback and Pitch11 animation migration
remain deferred.


## Animation-selection observer schema v5 — source cache and generated samples

Schema v5 separates two position sources that must not be conflated:

- `source_animation_position_sample_count` and
  `source_animation_samples` are copied from the raw animation position cache
  returned by `Match::GetAnimPositionCache(currentAnim->anim)`. This is the
  cache used by the upstream `CalculateMovementAtFrame()` path for
  `SpatialState::animMovement`.
- `generated_position_sample_count` and `generated_samples` are copied from
  `currentAnim->positions`, assigned by the selected action's generated
  `positions_tmp` after upstream physics/action generation. These are the
  generated per-animation root samples, not the raw source cache.

Both arrays carry independent counts, bounded sample counts, ordered sample
indices, and finite-value validation. The observer copies representative
bounded indices from each source without changing either upstream vector.
The native contract now checks bounds, ordering, finiteness, and the two
independent sample counts.

GitHub Actions run [46598025464](https://github.com/UFLMB/Pitch11/actions/runs/46598025464)
completed successfully on experiment commit
`91e18259428919c8b26faa216d80073ca7b4a05f`. It passed schema v5 tests,
the frame-step/root-motion contracts, exact-source Humanoid patching, patched
native League-Soccer library compilation, WASM build/smoke test, native-vs-JS
parity checks, and browser frame contracts.

The observer is now able to report both source-cache and generated-root
samples at the successful animation-selection boundary. This still does not
prove full animation playback parity: the bounded samples are diagnostic
summaries, and deterministic live-match fixtures are still needed to compare
all relevant frame values, selection outcomes, and root-motion/SpatialState
results.


## Animation-selection observer schema v6 — NeedTouch gate

The active `Humanoid::SelectAnim()` BallControl path now records the
`NeedTouch()` gate explicitly. If `NeedTouch()` returns false, no
`GetBestCheatableAnimID()` search is attempted and the command ends in
selection failure. The observer records this as
`SELECTION_FAILED / NEED_TOUCH`, distinct from an empty crude candidate set,
movement-suitability rejection, same-quadrant requeue rejection, and generic
selection failure.

Schema v6 validator tests allow `NEED_TOUCH` only with
`SELECTION_FAILED`; other outcomes retain their own required rejection-stage
rules. The exact-source patcher instruments the actual BallControl branch and
fails closed if the source anchor changes.

GitHub Actions run [46598539375](https://github.com/UFLMB/Pitch11/actions/runs/46598539375)
completed successfully on commit
`9e55304112b26f78c5cffe5aba2becf371827d6e`. It passed the v6 snapshot
contract, exact-source Humanoid patch application, frame-step and root-motion
contracts, WASM build and smoke test, native-vs-JavaScript parity checks, and
browser frame contracts. A subsequent build-target audit found that this run
compiled `leaguelib` but did not compile the `gamelib` target containing
`Humanoid::SelectAnim()`; it therefore did not yet prove the modified Humanoid
translation unit compiled.

The observer now distinguishes the audited pre-query guards, NeedTouch gate,
no-candidate, movement-idle fallback, movement-suitability rejection,
same-quadrant requeue rejection, successful selection, and generic failure.
This is source-level/runtime-hook coverage plus build verification; live
deterministic match fixtures and measured observer overhead are still needed
before claiming full animation-decision parity.


## Follow-up native build and observer-buffer concurrency gate

The workflow has been corrected to copy the schema header into the upstream
Humanoid include directory and build both `gamelib` and `leaguelib`, ensuring
the actual patched `humanoid.cpp` is compiled. A dedicated native concurrency
contract now exercises parallel publishers and a concurrent snapshot reader,
sequence uniqueness, per-tick reset, bounded capacity/drop accounting, and the
mutex-protected C ABI copy function. This gate is being verified in the
follow-up Actions run [46599207258](https://github.com/UFLMB/Pitch11/actions/runs/46599207258);
do not treat the Humanoid translation unit or buffer concurrency test as
verified until that run completes successfully.


## Observer publication-overhead benchmark

A native microbenchmark now compares the cost of constructing the per-player capture context (including copying an eight-command queue) with the same operation plus publishing a pre-query rejection into the mutex-protected fixed buffer. It runs 2,000 simulated ticks with 22 player records per tick and verifies that the final tick stores all 22 records without drops. CI prints baseline, observed, and incremental nanoseconds per attempt.

This is an isolated microbenchmark, not a live-match performance claim. It does not model renderer contention, real selector candidate ranking, successful-selection sample copying, or worst-case simultaneous readers. Use its result as an initial observer-cost baseline only; full performance acceptance still requires profiling an actual match workload.


## Live full-match Humanoid runtime smoke gate (2026-12-01)

The next validation layer now uses the pinned upstream's existing full-match smoke scenario (data/menu_smoke_gamepad_match.config). CI builds the complete patched gameplayfootball executable, runs a real match under a virtual X server with the scripted gamepad, and waits for the normal full-time smoke completion marker.

The observer now keeps cumulative, mutex-protected outcome totals in addition to its bounded per-tick diagnostic snapshot buffer. At full time the smoke runner reports total decision records and outcome counts, and emits [animation-runtime-smoke] PASS only when the live match produced at least one decision record and at least one successful animation selection. The native capture contract also checks the cumulative outcome counters against its known synthetic fixture totals.

This gate is intended to prove that the patched active Humanoid::Process() queue loop and derived Humanoid::SelectAnim() path actually execute and publish records in a full match. It is not yet a native-vs-browser animation parity test, nor does it prove every selector branch was hit. The full-match runtime result must be confirmed by CI before treating this gate as verified.
