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


## WASM ball-physics bridge

A browser-side adapter now exists at `wasm/league-soccer-physics-bridge.mjs`. It accepts an initialized Emscripten module, allocates reusable WASM buffers, marshals the six-float ball state and twelve-float upstream config, and returns the two ground-interaction outputs. The bridge deliberately preserves upstream coordinates (X/Y ground plane, Z vertical, metres); any Three.js Y-up conversion must happen once at the renderer boundary.

Contract tests use a deterministic fake Emscripten module and are run in CI before the real C ABI smoke test. This validates the JavaScript/WASM boundary shape and memory lifecycle, but **does not yet load the module in a browser or connect it to a gameplay simulation**. The handwritten JavaScript physics adaptation and legacy Pitch11 game remain untouched and are not authoritative for the League-Soccer port.


## Isolated browser ball demo

`wasm/demo.html` is a minimal 2D browser presentation of a ball whose state is stepped through the upstream WASM physics bridge. To run it locally, build the module with the branch workflow, download the `league-soccer-upstream-physics-wasm-module` artifact, and place `league-soccer-physics.js` and `league-soccer-physics.wasm` beside `demo.html`. Serve this directory over HTTP (ES modules and WASM should not be opened from `file://`) and open `demo.html`.

The demo is a physics proof-of-concept only: no player, match state, collisions with goals/boundaries, Three.js rendering, or multiplayer is connected. The workflow's Node smoke test also exercises this bridge against the real generated WASM module before artifact upload.
