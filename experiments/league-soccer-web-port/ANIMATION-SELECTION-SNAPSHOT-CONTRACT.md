# Animation selection snapshot contract (read-only)

Status: design boundary only. This document does not claim that a runtime
snapshot hook or browser animation port exists yet.

Pinned upstream: `awest813/League-Soccer`
`087414cde936c3e26ed0b8c244d9d85425ec5657`.

## Authority and non-goals

The upstream `HumanoidBase::SelectAnim()`, `AnimCollection::CrudeSelection()`,
candidate filtering/ranking, `CalculatePhysicsVector()`, interruption and
requeue lifecycle, and animation frame progression remain authoritative.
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
the chosen animation or the final generated root samples. The new decision
record therefore belongs inside the successful `HumanoidBase::SelectAnim()`
path, with the candidate list captured only where its exact ordered contents
are still available. Requeue rejection and failed selection need separate
outcome instrumentation at their actual decision points.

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

The collection currently exposes its animation vector but no durable revision identifier. A runtime adapter must supply a monotonic collection generation/revision at load/clear boundaries; a raw pointer or vector index alone is not a durable identity. The v1 nonzero revision field is a contract placeholder, not evidence that such a generation source exists today.

### Runtime-hook status and safe next seam

CI now proves that the v1 ABI contract compiles and its native validation tests pass. It does **not** prove that the animation-selection snapshot is captured from the running upstream game. The existing upstream patch instruments `PlayerController`, not `HumanoidBase::SelectAnim()`; the animation snapshot header is currently only compiled by its standalone contract test.

The pinned `HumanoidBase::Process()` iterates the actual command queue and calls `SelectAnim()` in order, stopping at the first success. `SelectAnim()` owns the query, crude candidate set, ranking, `CalculatePhysicsVector()` result, requeue rejection, and successful `currentAnim` assignment. Capturing the final decision therefore requires a per-call context that preserves the actual queue index (including duplicate-valued commands) and a bounded observer at the actual selection decision points. Do not infer the command index from command contents, and do not add a second selector.

Before adding that observer, schema v2 must encode the complete command/query inventory above, including bounded properties and touch metadata. The hook design must also prove it can capture failed/no-candidate/requeue-rejected outcomes without retaining pointers, allocating, mutating upstream state, or changing the virtual `SelectAnim()` contract. If that cannot be demonstrated with a small, isolated patch, keep the runtime hook deferred and document the limitation.


## Schema v2 implementation update

Schema v2 now closes the field-inventory gaps identified above at the transport-contract level:

- The command record has explicit presence/behavior bits for desired movement/look-at, touch info, deflect-pickup restriction, trip type/direction, and both special variables.
- TouchInfo values are represented explicitly. The two upstream Player pointers are represented as player IDs with `LS_ANIMATION_SELECTION_PLAYER_NONE`; raw pointers are not part of the ABI.
- Query flags now have named bit definitions for every enable/behavior switch in the pinned `CrudeSelectionQuery`. The query record includes `pickup_ball` as a value separate from its enable bit.
- Query `Properties` are represented as bounded key/value UTF-8 byte arrays. The contract requires lexicographically ordered keys (matching the upstream `std::map` iteration order), explicit lengths, and a truncation flag.
- The ABI now asserts the command, query, property, vector, and sample sizes, plus the query offset. Validation checks known flag masks, property bounds/termination/order, finite touch values, and boolean/range constraints.

The v2 native contract tests exercise duplicate command values with an explicit queue index, touch target IDs, query flags, bounded properties, ordering, invalid flags, invalid strings, overflow, and non-finite touch data.

GitHub Actions run [46589312240](https://github.com/UFLMB/Pitch11/actions/runs/46589312240) completed successfully on commit `18055bfcc8d9be81dbead70e27d427bfc26ac314`. The v2 animation-selection contract step passed, and the complete configured workflow also passed the patched native League-Soccer library build, WASM build/smoke test, controller/travel-time parity tests, and browser frame contracts.

This is still **schema/contract completion only**. No `HumanoidBase::SelectAnim()` runtime capture hook has been added. The collection revision source, actual queue-context bridge, and non-allocating selected-animation name access remain to be implemented or explicitly omitted before runtime instrumentation. Do not treat the v2 ABI test as proof of runtime animation-decision capture.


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

The actual runtime observer must therefore be placed at the `Humanoid::Process()` queue call site and inside the `Humanoid::SelectAnim()` decision path. Instrumenting only `HumanoidBase::SelectAnim()` would miss the real player selector and would produce false confidence. The v2 schema remains a transport contract; no runtime observer has been added yet.

The derived selector has several early-return paths before query construction. A complete capture must either represent those as a distinct pre-query rejection outcome/stage or explicitly mark them as not captured. Do not label every early rejection as “no candidate”, because no candidate query may have run.
