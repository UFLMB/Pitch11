# Headless WASM producer extraction audit

Date: 2026-12-01  
Pinned upstream: `awest813/League-Soccer@087414cde936c3e26ed0b8c244d9d85425ec5657`

## Purpose and evidence boundary

This audit defines the next safe extraction boundary for the real upstream `MentalImage::TakeSnapshot()` producer. It is based on the pinned-source dependency map already recorded in `HEADLESS-GAMEPLAY-DEPENDENCY-MAP.md`, the current CI workflow, and the exact-source producer patcher. It is an architecture decision record, not a claim that a headless target or live browser match exists.

The latest workflow configures the upstream Emscripten build with `GAMEPLAYFOOTBALL_BUILD_GAME=OFF`. That build currently excludes the native gameplay runtime containing `Match`, `Team`, `Player`, and `MentalImage`; consequently the native C accessor is not yet a symbol in the existing physics WASM module.

## 1. Producer dependency chain

The real data path is:

```text
Match::Process()
  ├─ referee / collision ordering
  ├─ Ball::Process()
  ├─ MentalImage(this)
  │    └─ MentalImage::TakeSnapshot()
  │         ├─ active players: Team 0, then Team 1
  │         │    └─ PlayerImage values copied from live Player state
  │         ├─ UpdateBallPredictions()
  │         └─ pointer-free capture hook
  │              ├─ PlayerImage fields + formation entries
  │              ├─ 300 ball prediction vectors
  │              └─ 6,260-byte ABI snapshot
  ├─ insert MentalImage into 30-frame history
  ├─ Team::UpdateSwitch() / Team::Process()
  └─ officials, possession, time and match progression
```

Important timing constraint: the snapshot is taken before the current tick's team/controller processing in the observed `Match::Process()` order. Do not move capture after `Team::Process()` merely to make the frame appear newer; that would change the upstream controller's MentalImage semantics. The ABI's iteration stamp and actual-time stamp must continue to represent the exact capture point.

## 2. Coupling classification

| Upstream area | Current coupling | Headless treatment |
|---|---|---|
| `MentalImage::TakeSnapshot()` | Reads live `Match`, teams, players and ball prediction state | Keep the producer algorithm/order; extract a narrow read-only state view or compile its minimal data dependencies |
| `MentalImage` history | Owned by Match; newest-first, maximum 30, 10 ms lookup rounding/clamping | Reuse the already-tested value-owned history contract only after parity is demonstrated |
| `Match` | Header/object layout includes GUI, MenuTask, scene, audio, camera, scheduler and presentation objects; constructor creates scene/assets | Do not compile unchanged into the first headless target |
| `Team` | Owns renderer-backed players, kits, human-gamer/HID and team AI; source creates scene/player nodes and reads SDL input | Split simulation/AI state and stable player roster from presentation and physical input |
| `Player` / `PlayerBase` | Humanoid/render hierarchy, Scene3D node, controller and animation processing | Extract simulation identity/state and command/query interfaces; preserve controller-before-humanoid ordering |
| `PlayerController` / Eliza AI | Reads Match/Team/Player/MentalImage objects and global configuration | Retain original decisions; progressively replace object/global access with explicit query snapshots |
| `Ball` | Physics/state is mixed with geometry, sound, Scene3D, global managers and Match | Reuse already extracted pure state transitions where parity is proven; keep effects outside |
| Clock/input | Scheduler, EnvironmentManager, SDL/HID globals | Supply explicit tick time and browser command/input adapters |

## 3. Recommended target split

Do not change the existing physics target's build flags to turn the full game on. Add a separate, opt-in headless target only after its source list is explicit.

Proposed conceptual targets:

1. **`league_soccer_simulation_state` (portable C++):** value-owned Match/Team/Player/Ball state, stable identities, phase/score and deterministic tick context. No SDL, OpenGL, Scene3D, GUI, audio, asset loaders or global scheduler.
2. **`league_soccer_mental_image` (portable C++):** the upstream MentalImage value production and history semantics against explicit state/query interfaces. The producer must preserve player ordering, all PlayerImage fields, prediction samples, timing and history behavior.
3. **`league_soccer_controller_core` (portable C++):** upstream controller and AI decision path with explicit read-only match queries and input commands. Do not substitute JavaScript AI or simplified movement.
4. **`league_soccer_headless_match` (portable C++):** ordered tick orchestration, referee/collision/ball/team/controller stages and the snapshot publication point.
5. **`league_soccer_headless_wasm` (Emscripten executable/module):** links only the preceding portable targets plus minimal math/physics dependencies; exports initialization, input submission, fixed-step tick, and a versioned frame/snapshot accessor.

These are proposed boundaries, not existing CMake targets. Exact source membership must be justified by compile dependency evidence before adding them to `sources.cmake`.

## 4. Extraction order and guardrails

1. **Inventory compile dependencies first.** Use the pinned checkout's `compile_commands.json` and include graph to identify which headers pull SDL, Scene3D, GUI, audio, asset loaders and global managers into each intended translation unit.
2. **Extract state without changing algorithms.** Introduce value-owned state/query interfaces around existing data; do not rewrite Eliza decisions, collision rules, physics, or animation selection as part of this seam.
3. **Preserve tick order exactly.** In particular, preserve the current MentalImage capture point relative to Ball::Process and Team::Process, plus controller-before-humanoid execution.
4. **Compile a native headless contract first.** The same portable source set must compile with a normal C++ compiler and without graphics/platform development packages.
5. **Compare against the pinned native runtime.** Feed identical initial state and inputs to the reference and extracted path; compare player commands, player state, ball state, clock, phase and MentalImage contents over multiple ticks.
6. **Only then create the Emscripten target.** Export the real producer accessor only when the target's link map/symbol table proves that `mentalimage.cpp` (or its extracted equivalent) is present.
7. **Browser acceptance.** Advance multiple real WASM match ticks, decode the same memory buffer with `league-soccer-mental-image-wasm.mjs`, and verify monotonically advancing tick/time plus real player and ball values.

## 5. Immediate blocker and next implementation task

The immediate blocker is not the 6,260-byte ABI or JavaScript decoder; those boundaries now exist. It is the object graph required to construct and advance authoritative upstream simulation state without constructing the renderer-backed `Match`, `Team`, `Player` and `Ball` objects.

The next implementation task should therefore be a **compile-dependency extraction experiment**, not an exported stub:

- capture the exact include/dependency closure for `mentalimage.cpp`, `match.cpp`, `team.cpp`, `playerbase.cpp`, and `ball.cpp` from the pinned native build;
- identify which headers are only needed for object layout versus which functions are actually called by the producer/tick;
- determine whether a minimal upstream-owned `MentalImage` value producer can accept explicit player and ball views without changing the existing native path;
- if it cannot, record the smallest upstream refactor needed and add a compile-only headless proof before moving runtime behavior.

No empty accessor, synthetic match state, or fabricated player frame may be used to satisfy the WASM export check.

## 6. Current acceptance status

- [x] Pointer-free PlayerImage ABI and native capture contract exist.
- [x] Exact-source patcher connects the pinned native `MentalImage::TakeSnapshot()` producer.
- [x] Browser decoder and malformed-memory tests exist.
- [x] Existing workflow checks the native patched gameplay-library build.
- [ ] Dedicated headless simulation-state target exists.
- [ ] Real upstream Match tick runs without SDL/Scene3D/GUI/audio dependencies.
- [ ] MentalImage producer is linked into a headless Emscripten module.
- [ ] Browser reads a snapshot produced by a real WASM match tick.
- [ ] Desktop and mobile browser full-match validation.

Until the unchecked items are completed, this work is an extraction foundation—not a playable browser match. The experiment remains isolated on `experiment/league-soccer-web-port`; do not merge to `main` or deploy.


## Source-anchored dependency audit — 2026-12-01

The pinned upstream source was re-read at `087414cde936c3e26ed0b8c244d9d85425ec5657`. The following are direct source facts, not inferred target names:

- `match.hpp` directly includes HUD/radar/scoreboard/statistics/tactics UI, MenuTask, Scheduler, referee, animation collection, audio receiver, camera, lights, sound, Team and GUI caption types. Its class layout also owns a `Scene3D` shared pointer.
- `Match::Match` obtains the MenuTask, constructs scene nodes, creates the Ball, loads animation collections and full-body scene objects. The constructor therefore cannot be reused as-is for a headless match object.
- The observed `Match::Process()` order is: collision check → referee → ball process → MentalImage snapshot/history insertion → team switch updates → Team 0 process → Team 1 process → officials → possession/collision and match-time progression. The MentalImage capture point must remain before the team/controller updates.
- `Team` directly owns HumanGamer, KitClash, Player and TeamAIController dependencies. Its source includes SDL_image, loads player scene objects, calls the team controller, processes active players and reads HID button/direction state.
- `PlayerBase` directly includes HumanoidBase and Scene3D Node in its header; its implementation includes global main/utils, Match, geometry and Eliza controller code.
- `Ball` directly includes geometry, sound and Scene3D types in its header. Its implementation includes global main, resource/event managers, Match, object factory, sound buffer and object loader. The existing pure Ball state-transition contracts therefore remain the safer extraction seam than compiling this class unchanged.
- `MentalImage` has a smaller header surface, but its implementation includes `match.hpp`; its producer enumerates active players from both live Team objects and obtains the prediction array from the live Ball.
- `sources.cmake` places Match, Team, Ball, PlayerBase, controller, referee and MentalImage sources in the common `GAME_SOURCES` collection. `CMakeLists.txt` creates `gamelib` from that collection only inside `if(GAMEPLAYFOOTBALL_BUILD_GAME)`; no separate upstream headless simulation target is currently defined.

A new source-structure guard, `upstream-patches/audit-headless-producer-dependencies.py`, checks these pinned-source anchors and the order inside the actual `Match::Process()` body. The WASM spike workflow runs it after applying the upstream snapshot patches.

**Limit:** this guard is deliberately not described as a compiler include-closure analysis. It confirms the architectural blockers and protects the observed source ordering; it does not prove that transitive includes are fully enumerated or that any authoritative tick can yet run headlessly. The next code extraction still needs a native compile proof against a minimal state/query interface.
