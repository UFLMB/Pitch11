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
