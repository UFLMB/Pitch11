# Upstream Web-Port Source Audit

Date: 2026-11-30
Scope: repository-tree/source inspection only; no local native build or browser runtime test has been performed.

## Confirmed upstream structure

Repository: [awest813/League-Soccer](https://github.com/awest813/League-Soccer)
Fork lineage: GameplayFootball.

Relevant gameplay modules present in upstream:
- `src/onthepitch/match.cpp/.hpp` — match orchestration
- `src/onthepitch/ball.cpp/.hpp` and `ballphysics.cpp/.hpp` — ball state/physics
- `src/onthepitch/player/` — player controllers and strategies, including human, AI, referee, goalkeeper and special/celebration behavior
- `src/onthepitch/matchclock.hpp` and `matchduration.hpp` — match timing
- `src/data/playerdata.*`, `teamdata.*`, `matchdata.*` — data models
- `src/hid/` — input abstractions
- `src/menu/ingame/` — in-game UI and presentation
- `data/databases/default/database.sqlite` and team/competition image folders — data and associated art

The project is a C++ application built around SDL2 and OpenGL, with CMake build configuration. This confirms it is not directly deployable as static web assets without a port/build adaptation.

## First implementation decision

Do not start by replacing Pitch11's live match or importing the entire native renderer. First isolate a minimal upstream gameplay loop and define a stable browser-facing interface:

- initialize match state and teams
- advance deterministic simulation by fixed `deltaTime`
- expose player transforms, ball transform, score and match phase
- accept controller commands
- reset/restart and serialize a snapshot for tests

The browser renderer should consume this interface. The upstream simulation remains authoritative; Pitch11's old simulation must not silently become the gameplay source.

## Feasibility routes to evaluate

A. **Emscripten route:** compile native C++ and SDL to WebAssembly, adapt OpenGL to WebGL-compatible calls, and resolve filesystem/database/input/audio dependencies. This may preserve more upstream code but needs toolchain and platform compatibility work.

B. **Selective gameplay port:** port core C++ gameplay modules to JavaScript/TypeScript while preserving upstream behavior and tests. This gives a browser-native rendering integration but is not a literal full-engine port and requires careful behavioral parity.

Evaluate both with a minimal vertical slice before choosing. Do not promise that all upstream features/assets can be carried over unchanged.

## Pitch11 preservation inventory (to audit and migrate)

- Player: `input/player-model-candidate/character.fbx` is the known gameplay model; do not substitute `player.glb`.
- Kit/UV mapping and uniform texture workflow.
- Stadium, pitch, dedicated goal asset and shared stadium data.
- Existing animations and celebration assets, after skeleton/clip compatibility checks.
- Menu, loading screen, match HUD, audio and pause/half-time/full-time presentation.
- Viewer/editor tooling only where it can be decoupled safely; do not restore the removed stadium-editor behavior.
- Mobile-first controls, touch layout and performance settings.

Each item must be marked **reuse**, **adapt**, **replace**, or **not compatible** after an actual dependency/asset audit. Preserve original files until the corresponding replacement is tested.

## Risks / gates

- SDL/OpenGL and native library dependencies may prevent a quick WASM build.
- The upstream rendering and gameplay may be tightly coupled; verify call boundaries before porting.
- Database and asset loading paths need browser-compatible loading and licensing review.
- Animation skeletons and coordinate conventions may not match Pitch11's Mixamo character.
- Full 11v11 on mobile requires profiling, not assumptions.
- Online multiplayer is a separate networking feature; browser-playable does not imply multiplayer.

## Next concrete milestone

Create a small web vertical slice whose simulation authority is upstream-derived: one controllable player, ball, fixed-step update, and a simple web renderer. Confirm movement, ball interaction, reset and deterministic tests before expanding to 22 players or importing Pitch11's full stadium.
