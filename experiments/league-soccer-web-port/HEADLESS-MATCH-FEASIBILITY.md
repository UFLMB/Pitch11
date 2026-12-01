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

## Safe extraction boundary

Do not call `Match::Process()` from a browser loop until its global services, renderer/geometry dependencies, HID handling, and presentation side effects are separated and tested. Do not replace missing native tick behavior with invented JavaScript player AI or match state.

## Recommended next implementation sequence

1. **Native dependency inventory and seams:** map each authoritative tick call to the services/data it reads or mutates; distinguish simulation state from presentation side effects.
2. **Snapshot/command boundary:** keep the existing native controller snapshot ABI as an observation boundary. Define a native input-command frame for human controls; do not wire browser controls into the game yet.
3. **Extract one deterministic native subsystem at a time:** start with state-only operations that can be compiled and tested without scene/HUD/audio; preserve native logic and add native reference tests.
4. **Headless native match harness:** only after dependencies are injectable or removed, construct a match without a renderer and run fixed 10 ms ticks with explicit inputs. Validate deterministic frame output and match clock.
5. **WASM match target:** compile that same native headless harness to WASM; browser rendering consumes snapshots and must not own or fabricate gameplay state.

## Current status

- Verified: pinned native libraries and controller compile; WASM upstream ball physics; browser ball integration/fixed-step driver; native parity tests for reaction-time and travel-time helpers.
- Not yet verified: headless construction of `Match`; full native `Match::Process()` in WASM; native player AI/officials/goal/referee loop in browser; playable browser match.
- No changes to `main`; no merge or deploy.
