# Headless gameplay dependency map

Date: 2026-12-01  
Pinned upstream: `awest813/League-Soccer@087414cde936c3e26ed0b8c244d9d85425ec5657`

This is a source-level extraction map, not a claim that a headless target has been built.

## 1. Authoritative update order in `Match::Process()`

The pinned `src/onthepitch/match.cpp` has the following live update sequence (inside `if (!pause)`):

1. Read elapsed time from `EnvironmentManager::GetInstance().GetTime_ms()` relative to the scheduler's game sequence.
2. Run `CheckBallCollisions()` while in play.
3. Run `referee->Process()`.
4. Save the previous ball position and run `ball->Process()`.
5. Construct `MentalImage(this)`, call `TakeSnapshot()`, and retain up to 30 history frames.
6. Call `Team::UpdateSwitch()` for both teams.
7. Call `Team::Process()` for team 0, then team 1. This is where player/controller/humanoid processing runs.
8. Process officials, update possession stats, calculate best possession, and choose the designated possession player.
9. Run humanoid collision handling.
10. Advance match/actual time, possession time, goal checks, scoring/tactics updates, and referee/camera-related match behavior.
11. Increment the match iteration counter.

The controller snapshot hook is placed inside step 7, after a controller has selected its reaction-time-adjusted MentalImage. The pointer-free MentalImage adapter and controller-frame DTO already model steps 5–7, but are not called by a headless C++ Match.

## 2. Concrete compile-time coupling

The current source groups in upstream `sources.cmake` are:

- `GAME_SOURCES`: match, team, ball, referee, officials, player/playerbase, humanoid, PlayerController, HumanController, ElizaController, AI functions, MentalImage, team AI, and procedural pitch.
- `HID_SOURCES`: gamepad, keyboard, scripted gamepad.
- Renderer/runtime object groups: graphics, audio, loaders, scene, managers, framework, GUI2, and base utility sources.

These are source-list groupings, not proof of separable link targets. The relevant direct dependencies observed at the pinned revision:

| Class / source | Coupled dependencies | Extraction implication |
|---|---|---|
| `Match` header | MatchData, HUD/radar/scoreboard/stats/tactics GUI, MenuTask, MentalImage, Ball, Scheduler, officials/referee, scene audio/camera/light/sound, Team, GUI caption | Cannot be the first minimal headless interface unchanged; its public class layout already pulls in presentation/runtime types |
| `Match::Match` | Global MenuTask/configuration, Scene3D node creation, debug objects, Ball, animation collection and asset loading, fullbody object loader, stadium/lighting/crowd construction | Constructor must be split into simulation-state construction and presentation/asset setup |
| `Match::Process` | EnvironmentManager clock, Scheduler sequence, UserEventManager/SDL keyboard, referee, ball, MentalImage, teams, officials, collision geometry, MatchData, Localization, camera, crowd audio, logging | The update loop itself must be decomposed into ordered simulation stages with explicit clock/input/output interfaces |
| `Team` | TeamData, HumanGamer/HID, kit clash, renderer-backed Player, TeamAIController; `team.cpp` loads player scene nodes and reads SDL input | Split team simulation/AI state from kits, scene nodes, and physical HID devices |
| `Player` | Humanoid/HumanoidBase, PlayerBase, MenuTask and GUI caption | Player simulation identity/state cannot inherit from the render/animation/UI hierarchy in a headless core |
| `PlayerBase` | PlayerData, controller interface, HumanoidBase, Scene3D Node; Process calls controller and humanoid | Preserve controller-before-humanoid semantics, but move their state/query interfaces away from Node/render objects |
| `PlayerController` | global configuration/main, AI functions, MentalImage, Match, Team, Humanoid utilities, Player | Existing controller algorithm is not yet a standalone object-free simulation module |
| `Ball` | geometry, sound, Scene3D, global managers, Match, object loader, sound buffers | Keep ball state/integration and collision rules separate from scene/audio resources |
| `MentalImage` | Its header is relatively small; implementation includes Match and reads active player/ball state | This is a useful early extraction seam; preserve its 30-frame history and stale-state clamps |

## 3. Correct first extraction seam

Do not start by compiling `match.cpp` into WASM or by turning the existing `GAME_SOURCES` list into a new target wholesale. That would retain the same constructor, object-layout, global-manager, SDL and presentation dependencies.

The safer sequence is:

1. **Define a simulation-owned state model** for Match, Team, Player and Ball. It must contain the data required by upstream algorithms, not just renderer transforms.
2. **Extract the clock and tick orchestration** from `Match::Process()` into an explicit tick context. Preserve the observed ordering: collisions/referee → ball step → MentalImage history → team/controller processing → officials/possession → time/goals.
3. **Extract MentalImage production and history** against explicit player/ball state arrays. Preserve reaction-time indexing, 30-frame history, stale-state clamps and 10 ms prediction semantics.
4. **Separate Team/Player simulation state** from Player/Humanoid/Node inheritance and scene/kit creation. Keep stable team/player IDs at all boundaries.
5. **Adapt controller input** through an explicit per-player input snapshot. Do not call SDL or HID from the headless target.
6. **Keep the existing upstream AI/controller decisions** and command ordering. Any extracted decision function must be checked against the pinned C++ implementation; the existing JavaScript DTO functions are not a replacement for the live controller.
7. **Only after these boundaries compile independently**, link the headless simulation target into Emscripten and export a tick function plus a versioned frame/snapshot buffer.

## 4. Explicit non-goals for this milestone

- No new Pitch11-authoritative AI, movement or ball simulation.
- No fake Match implementation that emits fabricated player positions.
- No stub getter that returns an empty controller snapshot and is described as live data.
- No removal of native SDL/OpenGL presentation features from the upstream project.
- No change to the `main` branch or production deployment.

## 5. Acceptance checks for the next implementation milestone

A headless-core milestone is accepted only when:

- the Emscripten target compiles the extracted authoritative simulation sources without SDL, OpenGL, Scene3D, GUI, audio or global scheduler dependencies;
- a real tick advances the same ordered upstream stages;
- the tick emits 22 or fewer active player records with unique stable identities, ball state, phase/clock and score;
- controller decisions and movement commands are produced by the preserved upstream logic, not fabricated by the renderer;
- deterministic fixtures compare the extracted tick with the pinned native reference for ball/player state and command output;
- the browser smoke test advances multiple ticks and decodes the real WASM memory buffer.

Until those checks pass, the project remains at the extraction/design stage; the current physics, match-clock and DTO/WASM modules are useful components but do not constitute a playable browser match.


## Extraction progress update — Ball::Process state transition

The first scene-independent portion of the upstream `Ball::Process()` sequence is now represented in code:

- `native/league-soccer-ball-process-step.hpp` calls the already extracted prediction kernel and commits its first 10 ms sample into `BallSimulationState`.
- The commit order mirrors the upstream method: update momentum/rotation from the first prediction sample, set the current position from prediction sample 1, update orientation, append position history with an explicit caller-supplied capacity, then synchronize previous momentum/position.
- Woodwork and net detections are returned as data events. Audio, rumble, match excitement and scene effects remain outside this pure state transition.
- Invalid prediction frames are rejected before state mutation.
- `native/league-soccer-ball-process-step-contract.cpp` compares the wrapper against the existing kernel-plus-commit sequence and checks repeated history truncation and atomic rejection.
- The native contract is added to the WASM spike workflow's C++ contract stage.

This is a state-transition extraction, not yet a complete authoritative match tick: upstream collision ordering in `Match::CheckBallCollisions()`, referee processing, player/team updates and the MentalImage snapshot remain separate dependencies. The history capacity is deliberately supplied by the caller rather than guessed.


## Extraction progress update — MentalImage history storage

The pinned upstream source is `src/onthepitch/AIsupport/mentalimage.cpp` and `src/onthepitch/match.cpp`.

Verified upstream behavior:
- `MentalImage::TakeSnapshot()` copies active players from team 0 then team 1, including team ID, side, player ID, position, direction/body direction, float velocity, movement, formation entry and dynamic formation entry; it then copies the ball prediction array.
- `Match::Process()` inserts each new MentalImage at the front of `mentalImages` and removes the back when the size exceeds 30.
- `Match::GetMentalImage(history_ms)` computes `int(round(float(history_ms) / 10.0))`, clamps to the available range, and sets the selected image's negative timestamp to `index * 10`.
- `Match::ResetSituation()` clears the history.
- The MentalImage itself caps extrapolated player position deviation at 2.5 m, movement deviation at `walkVelocity`, and ball prediction deviation at 2.5 m. Those data reconstruction rules remain in the existing pointer-free JS snapshot adapter; this native extraction handles history ownership and lookup only.

Implemented:
- `native/league-soccer-mental-image-history.hpp`: generic value-owned history with newest-at-index-zero ordering, 30-entry cap, 10 ms lookup rounding/clamping, negative timestamp metadata, and safe empty-history result.
- `native/league-soccer-mental-image-history-contract.cpp`: verifies ordering, trimming, round-up/round-down behavior, negative and over-age clamping, reset/clear, and reuse.
- The native contract is included in the WASM spike workflow.

Boundary: this is the native history container, not yet the live upstream `MentalImage::TakeSnapshot()` producer. It intentionally does not manufacture PlayerImage values or replace upstream Player/Team access. The next seam is to supply a pointer-free active-player and ball-prediction capture payload from the real upstream match state, then compare the resulting snapshot values with the existing JS decoder.


## Extraction progress update — pointer-free upstream PlayerImage payload

Pinned source inspection confirms the exact upstream `PlayerImage` fields in `src/gamedefines.hpp`:
- `teamID`, `side`, `playerID`
- `position`, `directionVec`, `bodyDirectionVec`
- `velocity`, `movement`
- `formationEntry` and `dynamicFormationEntry`, each containing role, database position and adapted position
- a `Player*` back-reference, used by MentalImage lookup to compare delayed values with the live Player state

The capture boundary now has a pointer-free ABI:
- `native/league-soccer-mental-image-player-abi.h` defines the 3D vector, formation entry, PlayerImage and complete MentalImage snapshot layouts, including the 300 ball-prediction samples.
- `native/league-soccer-mental-image-player-capture.hpp` copies caller-supplied values into an owned snapshot. It validates finite numeric values, team/side/role ranges, the 22-player capacity, duplicate (team, player) identities and exactly 300 ball samples. Failed captures leave the destination unchanged.
- `native/league-soccer-mental-image-player-capture-contract.cpp` checks a 22-player two-team fixture, all formation fields, prediction endpoints, empty active-player sets, and invalid/duplicate input rejection.
- The native capture contract is added to the WASM spike workflow.

Historical boundary note: when the pointer-free capture contract was first added, it was not yet wired to the upstream producer. That gap is addressed by the later `live upstream MentalImage producer hook` section below: the workflow now patches the pinned `MentalImage::TakeSnapshot()` and compiles the patched native gameplay library. The browser decoder is also implemented; the remaining gap is linking that producer into a headless Emscripten target and reading a real tick in the browser.


## Extraction progress update — live upstream MentalImage producer hook

The previous pointer-free ABI is now connected to the pinned upstream producer by an exact-anchor patcher:
- `upstream-patches/apply-mental-image-snapshot-capture.py` installs the ABI/capture headers beside upstream `mentalimage.cpp`, inserts the capture immediately after the real `UpdateBallPredictions()` call in `MentalImage::TakeSnapshot()`, and refuses unexpected source drift.
- It copies each actual upstream `PlayerImage` field, including both formation entries, into the pointer-free DTO. The native `Player*` back-reference is deliberately not copied.
- It copies the real `ballPredictions[300]` array produced by `Ball::GetPredictionArray()`.
- The snapshot is stamped with the upstream match iteration plus one (the current `Match::Process()` tick, whose iteration counter increments later in the tick) and the current `GetActualTime_ms()` value at the snapshot point.
- The exported C accessor `league_soccer_get_mental_image_snapshot()` is defined in the same upstream translation unit as the producer, so it returns the same owned snapshot buffer rather than a second header-local copy.
- The patcher clears the exported buffer before capture, so invalid input cannot leave a previous tick's data looking current.
- The workflow applies the patch twice to verify idempotence, checks the producer and accessor are present, and compiles the patched native gameplay libraries. This is native producer integration; it does not yet mean the accessor is exported from a WASM module or consumed by the browser.

The existing native capture contract still tests the ABI's 22-player copy and rejection rules. The full pinned native library build is the compile check for the real producer patch. A live Match tick, WASM export list, and browser-side read of this snapshot remain separate acceptance gates.


## Extraction progress update — browser decoder for the pointer-free MentalImage ABI

Added a byte-accurate browser boundary for the 6,260-byte packed snapshot:
- `league-soccer-mental-image-wasm.mjs` reads one snapshot from an Emscripten `HEAPU8` byte range (or a supplied `Uint8Array` + byte offset).
- It validates schema/version/valid flag, tick metadata, player count, unique team/player identities, team and side ranges, formation roles, finite floats, and the complete 300-sample ball prediction region.
- It decodes the exact packed offsets from `league-soccer-mental-image-player-abi.h`: 20-byte header, 120-byte PlayerImage records, and 300 × 12-byte ball vectors. It returns frozen JS objects and never mutates WASM memory.
- `league-soccer-mental-image-wasm.test.mjs` covers the 22-slot ABI layout, two-team identity ordering, formation offsets, ball prediction endpoint, Emscripten heap access, invalid headers, truncated memory, duplicate identities and non-finite values. The test is added to the existing Node CI suite.

Critical boundary: this completes the browser decoder, not the actual WASM producer export. The current Emscripten target still configures upstream with `GAMEPLAYFOOTBALL_BUILD_GAME=OFF`; therefore `mentalimage.cpp` and the real Match/Team/Player producer are not linked into that WASM module. The C accessor is compiled and verified in the native `gamelib` build, but adding its name to `EXPORTED_FUNCTIONS` now would create a false export because the symbol is absent from the WASM link. The remaining producer-to-browser gate is to build the extracted authoritative simulation/PlayerImage producer in a headless Emscripten target, then export this accessor and read its live buffer after a real upstream Match tick.
