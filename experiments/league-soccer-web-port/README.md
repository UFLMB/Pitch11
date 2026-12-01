# League-Soccer → Pitch11 Web Migration (isolated experiment)

## Product direction

League-Soccer / GameplayFootball is the target gameplay foundation. Pitch11 is adapted around it—not the other way around. Preserve Pitch11 assets, presentation, tools, and systems wherever they are compatible and worth keeping.

This branch is experimental. Do not merge to `main`, change the live game, or deploy until the web port is playable and validated.

## Integration principles

1. **Port the upstream gameplay core first.** Do not treat Pitch11's existing simulation as the new authoritative match engine.
2. **Keep the native upstream source intact.** Make a clearly separated browser port/adaptation; do not make irreversible upstream edits.
3. **Reuse Pitch11 content selectively:** stadium/pitch, player FBX and kit pipeline, goal assets, animations, match presentation, menu/loading/audio, Viewer and tooling after compatibility and license checks.
4. **Do not maintain duplicate systems.** Audit existing modules (including the League-Soccer ball-physics adaptation and match clock) and reuse or replace them deliberately.
5. **No live-game regressions.** Keep all work on this branch until full-match browser testing passes on desktop and mobile.

## Work stages

- [x] Isolated migration branch exists.
- [x] Ported and tested a small engine-independent match-clock module (8 tests).
- [x] Audit upstream architecture and identify simulation/render/input/audio/platform boundaries.
- [x] Define and test a versioned renderer-facing match-frame contract (snapshot schema only; no simulated player state is fabricated).
- [ ] Build a browser-only proof of concept using the upstream match/gameplay logic as the authority.
- [ ] Validate one player + ball + pitch, then full 22-player match.
- [ ] Replace/adapt upstream rendering with Pitch11's player, pitch, stadium and presentation assets where feasible.
- [ ] Mobile controls, performance, pause/resume, match phases and restart rules.
- [ ] License/asset attribution audit and automated test/build checks.
- [ ] Only after validation: prepare a review PR; do not auto-merge or deploy.

## Current status

The upstream project is a C++/SDL2/OpenGL game. It is not currently a browser game. A direct browser build may require Emscripten plus SDL/WebGL adaptation, or a staged port of gameplay modules. Feasibility must be proven from the upstream source before promising a complete browser build.

Pitch11 already has browser assets and a Three.js environment that may be reused, but its existing simulation remains a separate legacy/prototype system—not the target gameplay authority.

## Match clock

`match-clock.mjs` is a port of upstream `src/onthepitch/matchclock.hpp`; its tests are run with:

```sh
node --test match-clock.test.mjs
```

The clock is currently standalone and is not wired into the browser match. Integrate it with the upstream-based web port, not the legacy Pitch11 simulation.


## Headless match-frame boundary

`match-frame-contract.mjs` defines a versioned, immutable snapshot shape for the future browser renderer. It carries the upstream match phase, clock, score, ball state, and up to 22 player states using League-Soccer world coordinates (X/Y ground plane, Z vertical; metres; heading in radians). The validator rejects malformed vectors, non-finite values, duplicate team/player identities, invalid phases, and more than 22 players.

This is deliberately a data contract, **not** a new simulation and not yet emitted by upstream `Match`. It allows the future headless core and Pitch11 renderer to be developed against one explicit boundary without moving authority into the old Pitch11 gameplay. CI tests this contract alongside the upstream-derived match clock. Next, the upstream player update path must be decomposed into deterministic state/command logic and presentation-only humanoid animation/rendering.

## WASM ball-physics bridge

A browser-side adapter now exists at `wasm/league-soccer-physics-bridge.mjs`. It accepts an initialized Emscripten module, allocates reusable WASM buffers, marshals the six-float ball state and twelve-float upstream config, and returns the two ground-interaction outputs. The bridge deliberately preserves upstream coordinates (X/Y ground plane, Z vertical, metres); any Three.js Y-up conversion must happen once at the renderer boundary.

Contract tests use a deterministic fake Emscripten module and are run in CI before the real C ABI smoke test. This validates the JavaScript/WASM boundary shape and memory lifecycle, but **does not yet load the module in a browser or connect it to a gameplay simulation**. The handwritten JavaScript physics adaptation and legacy Pitch11 game remain untouched and are not authoritative for the League-Soccer port.



## Native controller snapshot → Three.js scene binding

`league-soccer-native-render-frame.mjs` projects one decoded upstream controller snapshot into a renderer DTO. It retains the selected controller identity and its effective reaction delay so the caller cannot silently present a merged view assembled from different controllers' MentalImages.

`league-soccer-native-three-scene-binding.mjs` applies that one view to existing Three.js player and ball objects keyed by `teamId:playerId`. It performs the coordinate conversion once at the renderer boundary (League-Soccer X/Y ground plane + Z-up → Three.js X/Z ground plane + Y-up), rejects stale ticks and malformed frames before mutating scene objects, and reports unbound players rather than fabricating meshes.

This is a renderer binding contract with fake-object tests, **not yet a live browser match**. The current workflow builds and exports the upstream ball-physics WASM module only; it does not yet export the controller snapshot ABI or a headless 22-player Match core. The binding therefore awaits a real browser-callable upstream controller snapshot source and existing Pitch11 player/ball scene objects. No legacy Pitch11 simulation is made authoritative.

## Isolated browser ball demo

`wasm/demo.html` is a minimal 2D browser presentation of a ball whose state is stepped through the upstream WASM physics bridge. To run it locally, build the module with the branch workflow, download the `league-soccer-upstream-physics-wasm-module` artifact, and place `league-soccer-physics.js` and `league-soccer-physics.wasm` beside `demo.html`. Serve this directory over HTTP (ES modules and WASM should not be opened from `file://`) and open `demo.html`.

The demo is a physics proof-of-concept only: no player, match state, collisions with goals/boundaries, Three.js rendering, or multiplayer is connected. The workflow's Node smoke test also exercises this bridge against the real generated WASM module before artifact upload.


## Critical upstream porting constraint (architecture audit)

The pinned upstream `Match` class is not a headless simulation object. Its header directly includes and owns presentation/runtime systems such as the scoreboard, player HUD, radar, stats overlay, menu task, Scene3D camera/audio objects, and renderer-facing team/player/ball objects. Its constructor creates and attaches scene nodes through the global Scene3D runtime. Its `Process()` loop also reads global scheduler/environment/input state and advances referee, ball, AI mental-image, and team processing in one coupled sequence.

The dependency chain is also visible below `Match`: `Team` owns scene nodes, kits, human HID devices, and renderer-backed `Player` instances; `Player` inherits the humanoid/rendering stack and menu captions; `Ball` owns geometry, sound, Scene3D state, and temporal render buffers. Therefore, compiling the existing `Match`/ `Team` / `Player` classes directly into a browser WASM module is not a small build-flag change. The physics WASM module alone does not make the game engine browser-playable.

### Required extraction order

1. Identify and isolate the authoritative simulation data and deterministic update functions from Scene3D, GUI, audio, scheduler globals, and HID access.
2. Keep upstream gameplay algorithms as the source of truth; introduce narrow interfaces/adapters for time, input commands, and presentation output rather than replacing AI or match rules with a new Pitch11 simulation.
3. Build a headless WASM match-core target and test deterministic ball/player state updates before connecting any renderer.
4. Connect that core to a browser presentation layer; initially render one player, the ball, and a pitch, then scale to 22 players and full match phases.
5. Only after the single-player browser match is stable should online authority, replication, prediction, and reconnect behavior be designed and tested.

This audit is a scope guard: do not claim a browser port or multiplayer is complete based on the ball-physics artifact. The current successful workflow proves only the upstream ball-physics library and its JS/WASM bridge.

## Player decision-to-animation command boundary

The next extraction boundary is the upstream `PlayerCommandQueue` passed from `PlayerBase::RequestCommand()` / controller implementations into `Humanoid::Process()` and its active derived `Humanoid::SelectAnim()` override. At the pinned upstream revision, the command structure is declared in `src/gamedefines.hpp`: function type, desired movement/look-at, strict-movement mode, optional touch metadata, trip parameters, special variables, and modifier bits.

`player-command-contract.mjs` defines a versioned, immutable, pointer-free DTO for that existing command shape. Player pointers in upstream `TouchInfo` are represented by stable player IDs at the boundary. Its tests validate enum names, numeric/vector fields, optional touch data, identity, and immutability. CI runs these tests with the match clock and frame snapshot contract.

## Active Humanoid animation-selection observer

The experiment now instruments the real match-player path: the command queue at
`Humanoid::Process()` and the derived `Humanoid::SelectAnim()` decision path.
A bounded per-call context preserves the exact queue index (including duplicate
command values). Schema v3 captures the selected animation identity and name,
frame count, collection revision, bounded original-position samples,
incoming/outgoing movement, rotation-smuggle offset, and the final ordered
candidate IDs. It distinguishes selected, movement-idle fallback,
no-candidate, movement-suitability rejection, same-quadrant requeue rejection,
and generic selection failure. Early pre-query guards are recorded as
`PRE_QUERY_REJECTED/UNCLASSIFIED`; their exact reason remains a known gap.

The observer is applied by an exact-source Python patcher that fails unless
each expected upstream code anchor occurs exactly once. GitHub Actions run
[46594660607](https://github.com/UFLMB/Pitch11/actions/runs/46594660607)
passed all 28 configured steps, including native patched-game-library
compilation, the five native ABI/root-motion contracts, WASM physics build,
native parity checks, browser frame contracts, and demo packaging.

This is an observation/validation seam only. League-Soccer animation
selection, animation assets, frame progression, interruption/requeue logic,
and physics-vector generation remain authoritative and unchanged. It does
not yet provide browser-side Humanoid animation playback or prove full
native-vs-browser animation-decision parity; the animation milestone remains
open.

This is still a **transport contract only**: it does not call `ElizaController`, make tactical decisions, generate commands, select animations, or update player positions. The pinned source audit shows why the split must be staged: `PlayerBase::Process()` invokes controller then humanoid in one update; `PlayerController::Process()` obtains reaction-time-filtered `MentalImage`; `ElizaController::RequestCommand()` and `TeamAIController::Process()` read live Match/Team/Player objects; `Humanoid::Process()` and its derived `Humanoid::SelectAnim()` combine gameplay spatial state, animation selection, and render-facing animation buffers. Actual match players do not use the base-class selector as their active dispatch path. The next extraction must preserve the upstream order and behavior while replacing object-pointer dependencies with explicit state/query interfaces—no substitute AI or movement algorithm should be introduced.

## Upstream Eliza pass-safety calculation

`eliza-passing-odds.mjs` ports both overloads of `ElizaController::_GetPassingOdds()` from the pinned upstream revision. The receiver overload retains the upstream 0.7 s + 0.03 s/m braking estimate, 0.5 s cap, 10 m high-pass exclusion, and long-pass lead offset. The position overload preserves the upstream 0.12 s passer extrapolation, 0.2 s opponent extrapolation, XY line projection, 1.2 line-parameter danger window, high-pass u-windows, 2.5 s high-ball trapping penalty, 8 m/s canonical sprint constant, 0.4 high-pass bias, and [0,1] danger clamp. Float32 rounding is applied at arithmetic boundaries to track the upstream `real=float` behavior.

The module is a pure query with explicit position/movement inputs and no Match/Team/Player pointers. CI tests both overloads and key upstream thresholds. It does **not** choose the best receiver, compare tactical ratings, issue commands, or replace `ElizaController::GetOnTheBallCommands()`. That larger method still depends on tactical situation snapshots, pass requests, AI_GetPass, AI_GetBestDribbleMovement, and random/set-piece state. Next step is to extract those dependencies one at a time behind explicit snapshot/query interfaces and validate against the native implementation before integrating the controller.


## Upstream Eliza tactical pass-candidate selection

`eliza-pass-selection.mjs` extracts the candidate-scoring portion of the pinned upstream `ElizaController::GetOnTheBallCommands()` into an explicit immutable-input DTO function. It retains the upstream two-stage tactical selection: role-mindset-weighted forward-space/space/forward ratings, progressive-pass threshold, support-pass eligibility and bonus from `AITactics`, best-of-short/long/high passing odds, tactical-difference weighting, one-touch difficulty deduction, pass minimum and pass threshold, including the goalkeeper back-pass penalty and possession-duration factors.

This is only the **pass candidate ranking/selection** segment. The input snapshot must be supplied by a future headless match core. It does not yet port upstream pass-request consumption, panic clearances, shot selection, pass command construction (`AI_GetPass`), dribble movement (`AI_GetBestDribbleMovement`), random shot variation, or set-piece decisions. The original controller is tightly coupled to live Match/Team/Player/MentalImage objects; those dependencies must be extracted separately before this function can drive a playable match. CI runs its isolated deterministic tests.


## Eliza one-touch and panic decision primitives

`eliza-decision-primitives.mjs` isolates two deterministic calculations from the pinned upstream `ElizaController::GetOnTheBallCommands()`:
- one-touch difficulty from the 3D ball/player movement delta and the player's `technical_shortpass` attribute;
- panic-pass eligibility using role mindset, distance to the opponent goal, possession amount, best-pass rating, and the separate goalkeeper possession threshold.

The panic-pass function reports the decision and reason only; the upstream panic command queue (high pass, shot, long pass alternatives) is not emitted here. Its random-free eligibility conditions are separated from the command construction. The module is tested in CI.


## Eliza shot decision

`eliza-shot-decision.mjs` isolates the shot-selection segment of the pinned upstream `GetOnTheBallCommands()`. It preserves the ideal-shot-position gate (including the upstream sine curve), center/left/right goal-target comparison order and strict tie behavior, square-root conversion of the best passing-odds estimate, bounded random threshold, technical-shot aim spread, movement lead, velocity-based direction blend, and distance-scaled power range.

Random draws are explicit normalized inputs so the decision is reproducible in tests. The function consumes the three shot-odds values calculated by the upstream `_GetPassingOdds()` geometry query; it does not yet calculate those odds itself, enqueue a PlayerCommand, or integrate with the live controller. Dribble movement selection remains a separate upstream dependency.


## Eliza dribble movement

`eliza-dribble-movement.mjs` extracts the pinned upstream `AI_GetBestDribbleMovement()` force-field decision. It retains the five-nearest-active-opponent selection, 250 ms opponent/player extrapolation, opponent repulsion, sideline/backline repulsion, opponent-goal attraction, center-magnet setting, upstream field dimensions, and velocity quantisation thresholds.

The module accepts explicit player/opponent snapshots and tactical settings instead of Match/Team/Player/MentalImage pointers. It returns a desired movement vector and quantised velocity; it does not yet update a player, control the ball, or issue a PlayerCommand. The native source also contains debug-overlay drawing, which is intentionally excluded as presentation-only. CI tests the deterministic extraction. Arithmetic uses JavaScript Float32 rounding at key operations; bit-for-bit equivalence against a native runtime reference is still a separate validation task.


## Eliza ball-interception movement

`eliza-to-ball-movement.mjs` isolates the candidate-selection and movement-output portion of the pinned upstream `AI_GetToBallMovement()`. It keeps the 16-way quantization in ball-direction space, attainable-ball sample filtering, just-in-time and shallow-angle forced cutoffs, movement/direction/time/perpendicularity scoring, prior-target continuity slot, adaptive prediction stepping, time-based velocity, velocity smoothing, and look-at clamping.

The input is an explicit 10 ms ball-prediction snapshot. For each candidate, the module now computes `usual_ms` by calling the extracted `AI_GetTimeNeededForDistance_ms()` port with the current player position/movement, effective maximum velocity, designated-player precision mode, and the candidate time as `maxTime_ms`. The infinite-line projection used for the perpendicularity baseline follows the upstream `Line::GetClosestToPoint()` semantics (the projection parameter is not clamped to the segment).

The module returns a target prediction time, desired direction, velocity, and look-at point; it does not yet update Player state or enqueue a PlayerCommand. The native debug drawing and commented-out experimental scoring branches are excluded. Float32 rounding is applied at key arithmetic boundaries, but bit-exact native equivalence remains to be validated with shared golden fixtures. CI runs its isolated contract tests.


### Time-needed movement estimator

- `eliza-time-needed-for-distance.mjs` extracts the pinned upstream `AI_GetTimeNeededForDistance_ms()` calculation into a deterministic DTO function.
- It preserves the 16 m / 48 m precision thresholds, front-of-foot offset, 700 ms acceleration window, 10 ms integration step, usual/optimistic reach radii, max-time cutoff, and fallback estimate.
- `idleDribbleSwitch` is sourced from the pinned upstream `src/onthepitch/velocitystate.hpp` constant (`1.8f`), not guessed.
- `eliza-time-needed-for-distance.test.mjs` covers fast-path, near-target integration, max-time cutoff, and the pinned constant. The estimator is now called by `eliza-to-ball-movement.mjs`; native golden-fixture equivalence is still pending.


## Eliza interception → PlayerCommand bridge

`eliza-to-ball-command.mjs` now applies the pinned upstream `PlayerController::_MovementCommand` blend to an `AI_GetToBallMovement()` result and emits the existing versioned `PlayerCommand` DTO. It preserves the upstream auto/manual movement blend, absolute look-at construction, velocity clamp, dynamic strict-movement default, and the 1.8 m/s idle/dribble direction switch. The caller must provide the already-computed upstream `autoBias`, quantized manual input, and effective velocity limit; those depend on match possession, human-control, switch history, and configuration state.

This is a tested command-generation bridge, not yet a live `ElizaController` runtime integration: the C++ controller still owns the match-specific eligibility and bias decisions, and the browser port does not yet produce the complete player/mental-image snapshot from a headless match core. CI tests the bridge against the pointer-free command contract. Next, extract the controller's minimal movement-decision snapshot (player state, predicted ball samples, manual input, possession/switch context) and feed this bridge from the same deterministic update tick.


## Eliza controller movement-decision snapshot

`eliza-controller-movement-snapshot.mjs` now extracts the to-ball magnet branch from the pinned `PlayerController::_MovementCommand()`. It reproduces the upstream eligibility gates (ball-retainer override, designated possession player, designated team possession player, last-touch bias, possession amount, opposing-team possession, and force-magnet), the 1.1 possession haste threshold, and the post-interception auto-bias blend including same-direction factor, last-touch decay, last-switch bias, human control, and own-half direction attenuation.

The high-level `evaluateElizaToBallCommand()` now takes a same-tick `controllerSnapshot`: it resolves branch/haste first, runs the extracted interception selector with that haste, then resolves the final auto-bias from the selected interception direction and emits the PlayerCommand DTO. Ball-retainer, ball-control and non-magnet branches return without fabricating a to-ball command. This is still a deterministic snapshot adapter—not yet a native `Match`/ `PlayerController` runtime or a full 22-player headless simulation. Remaining snapshot producers include mental-image prediction, possession/time-needed state, human-input quantization and match/team identity.


## Pointer-free upstream MentalImage snapshot boundary

`league-soccer-mental-image-snapshot.mjs` defines the first concrete, pointer-free capture boundary for the upstream `MentalImage` used by the player controllers. It mirrors the pinned `MentalImage::TakeSnapshot()`, `GetPlayerImage()`, and `GetBallPrediction()` data behavior:

- carries the 10 ms match tick, source snapshot tick, and controller reaction-time offset;
- copies the active players' team/player identity, side, position, facing/body directions, velocity, movement, and both formation entries (including the upstream role enum and positions) without native `Player*` pointers;
- applies the upstream 2.5 m maximum position/ball-prediction deviation and 5.0 m/s `walkVelocity` movement-deviation limit against live values;
- reconstructs the 300 ball-prediction samples at 10 ms intervals, applying the reaction-time index offset and clamping against current `Ball::Predict(t)`;
- rejects mismatched ticks, identities, missing samples and malformed/non-finite state.

The source ordering matters: `Match::Process()` advances the ball, creates the MentalImage, then processes the teams; each `PlayerController::Process()` selects a reaction-time-filtered MentalImage before its controller requests a command. This adapter therefore accepts the source image and live values captured for the same controller decision; it does not create a new simulation tick or claim to be a live C++ Match binding.

The boundary is now tested in CI. The remaining work is to expose these values from a headless upstream match-core update (including per-player controller situation, possession and input state), then feed the snapshot directly into the already-extracted Eliza movement/command pipeline. The legacy Pitch11 simulation remains untouched.


## Headless match-frame and controller reaction-time boundary

`league-soccer-headless-match-frame.mjs` adds a typed DTO boundary for the exact upstream `Match::Process()` lifecycle seam at the pinned SHA:

1. `Ball::Process()` has advanced the ball prediction state.
2. `MentalImage::TakeSnapshot()` has copied active players and the ball prediction array.
3. `Team::Process()` has not yet started; player controllers will consume this frame.

The adapter requires the capture stage explicitly and rejects paused ticks, wrong team ordering, malformed identities and incomplete state. It carries the match's in-play/set-piece flags, possession/retainer IDs, last-touch context (matched by both team and player identity) and per-team human gamer counts.

It also ports the controller reaction-time selection:
- `IController::GetReactionTime_ms()`: `round(80 - physical_reaction * 40)`;
- AI-only difficulty adjustment, with C++ integer truncation of `(1 - difficulty) * 100`;
- the last non-accidental toucher receives zero delay;
- `Match::GetMentalImage()` rounds to the nearest 10 ms image and clamps to the available 1..30 retained snapshots.

`createLeagueSoccerControllerFrame()` then resolves the selected player's delayed MentalImage through the already-tested pointer-free snapshot adapter. This is the first unified frame contract joining match lifecycle context, controller reaction timing, player images and ball predictions.

This remains an explicit browser-side DTO contract. The pinned upstream C++ Match is not yet compiled as a headless runtime and does not yet call this adapter. The next integration milestone is to expose the DTO from a native headless Match tick and compare captured frames against the C++ reference before wiring it to the browser gameplay.


A separate native parity harness (`native-reaction-time-reference.cpp`) compiles the pinned upstream arithmetic for `IController::GetReactionTime_ms()`, `PlayerController::GetReactionTime_ms()`, last-touch override, and `Match::GetMentalImage()` history-index selection. CI compares the JavaScript controller-frame resolver against this C++ reference across AI/human control, accidental/non-accidental last touch, fractional difficulty and short history buffers. This validates the timing math independently; it does not yet execute the full upstream Match runtime.


## Native PlayerController → browser snapshot seam

The pinned upstream source now has an isolated patch at `upstream-patches/0001-capture-native-player-controller-frame.patch`. It inserts a capture call immediately after `PlayerController::Process()` obtains its reaction-time-selected `MentalImage`. CI applies the patch to a fresh checkout of the exact pinned upstream SHA before continuing the existing build checks.

The accompanying `upstream-patches/league-soccer-controller-snapshot.hpp` reads the real `Match`, `Team`, `Player`, `Ball`, and selected `MentalImage` objects at that controller seam. It captures each active controller's own reaction-adjusted player images and 300 ball-prediction samples, plus tick/time, play/set-piece state, team sides and human counts, possession/retainer identities, last-touch identity/type, and reaction-history index. It does not serialize pointers.

The packed C ABI is defined in `native/league-soccer-controller-snapshot.h`; its size/offset contract is compiled and tested natively. `league-soccer-native-controller-snapshot.mjs` decodes the fixed-layout records from Emscripten `HEAPU8`, and tests malformed/truncated data. The decoded player and ball states are already reaction-adjusted by upstream `MentalImage`; consumers must not extrapolate or clamp them a second time.

**Boundary / remaining work:** CI currently verifies that the patch applies cleanly, the ABI layout compiles, and the JS decoder tests pass. It does not yet compile the full upstream `PlayerController` translation unit or run a complete native `Match`; the upstream Match/Team/Player runtime remains coupled to SDL/Scene3D/HID/presentation. The snapshot also does not yet include raw manual input, `GetLastSwitchBias()`, `autoBias`, effective max velocity, or the final `PlayerCommand`. Those are the next controller-command extraction inputs. The earlier `league-soccer-headless-match-frame.mjs` remains a synthetic DTO contract; this new native per-controller capture is the preferred source once the patched runtime is built.


### Native movement-decision and PlayerCommand capture

The same isolated upstream patch now adds a second hook at the end of `PlayerController::_MovementCommand()`, immediately before the final `PlayerCommand` is queued. This captures the result of the original C++ decision path rather than reimplementing `autoBias` in JavaScript.

For each controller snapshot, the native payload now includes raw and quantized input direction, manual input speed, selected automatic direction/speed/look direction, final `PlayerCommand` direction/look-at/function/strict-movement/modifier, `autoBias`, `GetLastSwitchBias()` equivalent, configured input sprint cap, effective player max velocity (including physical-velocity stat and fatigue), current velocity, possession ratio, and own/opponent time-to-ball. It also records force-magnet/extra-haste and possession-state flags.

The capture intentionally avoids reading `PlayerCommand::useTouchInfo`: the pinned upstream constructor does not initialize that member for movement commands. This avoids introducing undefined behavior merely for telemetry. The switch-bias snapshot mirrors the getter's out-of-play/set-piece reset semantics without mutating controller state a second time.

The packed ABI now appends a 136-byte movement-command record. The JS decoder exposes it as `frame.movementCommand`; it is the authoritative native output for the movement tick. The existing JS `createElizaToBallPlayerCommand()` remains a tested DTO bridge, but it must not overwrite this native command when the full upstream controller is running.

**Validation boundary:** CI applies both capture hooks and tests ABI size/layout plus JS decoding. It still does not compile the patched full `playercontroller.cpp` translation unit or run a complete native `Match`; the native snapshot adapter's full runtime compilation remains the next integration validation gate.


## WASM physics substep inside a match frame

`wasm/league-soccer-wasm-frame-step.mjs` now connects the versioned renderer-facing `match-frame-contract.mjs` snapshot to the upstream WASM ball-physics bridge. It validates the frame schema before passing ball state to WASM, then applies the upstream momentum-to-position integration and returns a newly validated immutable frame. Match tick, match clock, phase, score, and player snapshots are preserved exactly: this operation is a physics substep, not a fabricated `Match::Process()` tick or a full match simulation. The integration contract is tested in CI alongside the real WASM C ABI smoke test. The native headless match-core and live PlayerController snapshot producer remain separate, not yet integrated.


## Fixed-step WASM physics driver

`wasm/fixed-step-physics-driver.mjs` runs the upstream ball-physics substep at a fixed 10 ms interval independent of renderer cadence. It clamps a single render stall to 250 ms (at most 25 catch-up substeps), reports discarded wall time, and freezes without accumulating time while paused. CI compares the same 1-second motion at 30, 60, and 120 Hz and checks pause/stall behavior. This driver still does not advance `Match::Process`, player AI, score, or match clock; those must come from the authoritative native match-frame producer.


## Explicit native tick-context and dispatch boundary

`native/league-soccer-tick-context.h` defines a packed version-1 C ABI for one deterministic simulation tick: tick index, 10 ms fixed delta, simulation time, pause state, and up to 22 explicit player inputs. The input record contains team/player identifiers, button bits, validity, and normalized axes. Validation rejects malformed metadata, invalid axis values, and duplicate player identifiers.

`native/league-soccer-native-tick-runner.h` exposes `ls_native_tick_dispatch`: it validates the context, skips the callback when paused, and otherwise dispatches the same immutable tick context to a native simulation callback. CI tests callback delivery, callback return propagation, invalid callback rejection, and pause freeze.

**Scope:** this is a native execution boundary for the future extracted simulation core. It does not yet adapt upstream `Match::Process()`, read/write upstream Player objects, or make the full match headless.


## First scene-independent native headless core

`native/league-soccer-headless-core.h` adds a deliberately small native state owner behind the explicit 10 ms tick context. It stores up to 22 player identities with planar position and velocity, consumes normalized movement axes at a fixed 5 m/s input speed, and advances position using the supplied fixed delta. Player identities are retained across ticks; a player with no input has velocity set to zero. Tick index and simulation time must be sequential and consistent.

The native contract test exercises dispatch, two deterministic movement ticks, pause freeze, invalid tick ordering/time, and zero-input stopping. This is only the first scene-independent state slice: it does not yet include upstream acceleration, player attributes, ball state, collision services, AI, referee, goals, or the authoritative `Match::Process()`. It is not a playable match and does not replace the pinned upstream gameplay. CI compiles and runs this native test independently.


## Kickoff pass-animation runtime gate — 2026-12-01

The live full-match smoke now has an additional required marker:
`[kickoff-runtime-smoke] PASS: kickoff taker selected a pass animation`.
The kickoff diagnostics emit this marker only when the designated set-piece taker
successfully selects a ShortPass, LongPass, or HighPass animation in the active
Humanoid selector. The CI smoke runner requires the marker in addition to the
full-match and general animation-runtime markers. This turns the kickoff fix
from a source-level patch into an explicit live-runtime acceptance gate.

The gate is pending until the next `league-soccer-wasm-spike` workflow run
completes successfully. A failed/missing marker must be treated as a kickoff
regression or an unexercised smoke scenario—not as proof that kickoff works.
