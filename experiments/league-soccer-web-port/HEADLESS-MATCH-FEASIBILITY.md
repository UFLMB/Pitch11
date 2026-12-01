# Headless Match Runtime Feasibility

## Scope

This audit is against the pinned upstream revision `087414cde936c3e26ed0b8c244d9d85425ec5657`. It is an experiment-only design record; it does not change gameplay, the Pitch11 main branch, or deployment.

## Finding

The upstream `Match` class is **not currently headless**. Its constructor and per-tick processing are coupled to rendering, global application services, input devices, audio, GUI, and scene geometry. The existing browser WASM demo therefore proves upstream ball physics and the browser-side integration layer only; it does not prove a complete native match simulation running in the browser.

## Evidence from the pinned source

- `src/onthepitch/match.cpp`: `Match::Match` creates a dynamic scene node, loads animations and a full-body object, initializes teams and officials, creates camera/audio objects, loads stadium and goal geometry, generates the pitch, creates crowd sounds, initializes GUI/HUD widgets, and initializes replay spatials.
- `src/onthepitch/match.cpp`: `Match::Process()` is the authoritative 10 ms gameplay tick. It calls referee processing, ball processing, `MentalImage::TakeSnapshot()`, team switching and team AI/player processing, officials, possession calculations, humanoid geometry collision checks, match-clock updates, goal detection and referee/set-piece behavior. It also reads global environment time and keyboard state and updates camera/crowd behavior.
- `src/onthepitch/match.cpp`: `Match::Put()` is a separate presentation path that updates camera, scene transforms, player/ball rendering, HUD, scoreboard, replay capture, and goal-net geometry.
- `src/onthepitch/match.hpp`: `Match` directly includes GUI widgets, scene camera/light/audio types, animation collection, officials, referee, team, and menu task headers.
- `src/onthepitch/team.cpp`: `Team::Process()` invokes team controller AI, dynamic role and marking calculations, each active player's `Process()`, and human controller/HID selection logic.
- `src/onthepitch/ball.cpp`: `Ball::Process()` updates prediction/momentum buffers and ball history; it is a component of the full tick, not a standalone match loop.

## Newly confirmed input seam

The browser HID path now has a native `IHIDevice` implementation, an owned controller-slot wrapper for the existing `Match` controller vector, and a tick bridge that resolves the current selected player through `HumanGamer` each frame. This preserves upstream player switching rather than maintaining a second browser-side selection system.

The input seam is **not** the simulation seam: it can feed a constructed native `Match`, but it does not make `Match` constructible or processable without its scene/application dependencies. The host still needs to retain the controller owner, select its controller index in the menu's side setup, resolve the assigned `HumanGamer`, and call the actual native tick.

## Safe extraction boundary

Do not call `Match::Process()` from a browser loop until its global services, renderer/geometry dependencies, HID handling, and presentation side effects are separated and tested. Do not replace missing native tick behavior with invented JavaScript player AI or match state.

## Process extraction order from source audit

The first extraction should preserve the current `Match::Process()` order and move one dependency group at a time:

1. **Explicit time/input:** replace `EnvironmentManager` elapsed-time reads with the scheduler-provided fixed 10 ms tick context; remove global keyboard polling from the authoritative tick. Keep pause gating at the tick dispatcher.
2. **Core update sequence:** retain referee → ball → mental-image snapshot → team switch/process → officials → possession/designated player → humanoid collision → clock/goal/phase checks. This order affects gameplay and must not be casually rearranged.
3. **Collision service:** `CheckBallCollisions()` and `CheckHumanoidCollisions()` currently read scene geometry. Provide deterministic pitch/goal/player collision queries before making those calls headless; do not skip collision checks.
4. **Side effects:** move camera-follow/foul camera, crowd audio, rumble, HUD messages, debug lighting, position logging, and presentation camera interpolation behind observer/application interfaces.
5. **Headless constructor:** separate simulation-owned ball/team/player/referee/official state from Scene3D nodes, loaders, stadium render meshes, audio and GUI construction.
6. **Harness then WASM:** build a native fixed-tick harness first, verify deterministic state and full match lifecycle, then compile that same harness to WASM.

## Current implementation boundary

The `league-soccer-headless-core.h` / `league-soccer-headless-core-contract.cpp` pair is a **synthetic contract fixture only**. It applies constant-speed movement to a tiny owned state so CI can validate fixed-tick sequencing, pause gating, and deterministic state ownership without scene dependencies. It does not call upstream player, team, ball, referee, official, collision, or match-clock logic. Its green test is not a gameplay milestone and must never be used as the browser game's simulation.

The actual extraction has not yet started at the level of authoritative upstream match behavior. The next code milestone is to isolate a real upstream state-only operation or service boundary from `Match::Process()`, retain the native implementation, and prove parity against the upstream native reference before moving on.

## Recommended next implementation sequence

1. **Native dependency inventory and seams:** map each authoritative tick call to the services/data it reads or mutates; distinguish simulation state from presentation side effects.
2. **Snapshot/command boundary:** keep the existing native controller snapshot ABI as an observation boundary. Define a native input-command frame for human controls; do not wire browser controls into the game yet.
3. **Extract one deterministic native subsystem at a time:** start with state-only operations that can be compiled and tested without scene/HUD/audio; preserve native logic and add native reference tests.
4. **Headless native match harness:** only after dependencies are injectable or removed, construct a match without a renderer and run fixed 10 ms ticks with explicit inputs. Validate deterministic frame output and match clock.
5. **WASM match target:** compile that same native headless harness to WASM; browser rendering consumes snapshots and must not own or fabricate gameplay state.

## Current status

- Verified: pinned native libraries and controller compile; WASM upstream ball physics; browser ball integration/fixed-step driver; native parity tests for reaction-time and travel-time helpers.
- Verified contract only: synthetic headless tick fixture; fixed-tick validation and pause gating.
- Not yet verified: headless construction of `Match`; full native `Match::Process()` in WASM; native player AI/officials/goal/referee loop in browser; playable browser match.
- No changes to `main`; no merge or deploy.
