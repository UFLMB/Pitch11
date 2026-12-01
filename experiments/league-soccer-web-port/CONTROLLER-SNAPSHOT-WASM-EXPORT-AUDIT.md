# Controller snapshot → WebAssembly export audit

Date: 2026-12-01  
Pinned upstream: `awest813/League-Soccer@087414cde936c3e26ed0b8c244d9d85425ec5657`

## Finding

The native controller snapshot is captured in the real upstream controller path, but it is **not part of any current WebAssembly module**.

The native capture hook is inserted into `src/onthepitch/player/controller/playercontroller.cpp` by `upstream-patches/0001-capture-native-player-controller-frame.patch`. It calls `league_soccer_web_snapshot::capture(...)` after the controller obtains its reaction-time-selected `MentalImage`, and calls `capture_movement(...)` when the final movement command is formed.

The packed ABI in `native/league-soccer-controller-snapshot.h` and the JS decoder in `league-soccer-native-controller-snapshot.mjs` define a useful memory contract. The patched header `upstream-patches/league-soccer-controller-snapshot.hpp` owns the inline snapshot storage and exposes C-linkage getters for its pointer, record count, and byte size. Native ABI compilation and JS decoding tests validate those contracts separately.

## Why adding getter exports alone would be incorrect

The current Emscripten workflow configures upstream with:

```sh
emcmake cmake -S . -B build-wasm -G Ninja \
  -DGAMEPLAYFOOTBALL_BUILD_GAME=OFF \
  -DGAMEPLAYFOOTBALL_BUILD_DOCS=OFF
```

In the pinned upstream `CMakeLists.txt`, `gf_mathlib` and `gf_ballphysicslib` are defined outside the `GAMEPLAYFOOTBALL_BUILD_GAME` block. The gameplay/runtime targets—including `gamelib`, `leaguelib`, `hidlib`, `blunted2`, and the `gameplayfootball` executable—are defined inside that block. Consequently, the current WASM build does not compile or link the patched `PlayerController` translation unit or the live `Match` / `Team` / `Player` runtime.

A small Emscripten translation unit that merely includes the snapshot header and exports its getters would therefore expose storage that is not populated by upstream controller decisions. It could return a valid pointer and a zero count, but it would not be a live match snapshot. That would be a misleading integration and is deliberately not implemented.

The existing Emscripten artifacts are separate modules for ball physics, ball prediction, and MatchClock. They do not execute `Match::Process()` or the patched controller capture path.

## Required implementation path

1. **Create a dedicated headless gameplay target** from the pinned upstream gameplay sources, separate from the SDL/OpenGL executable target. Do not enable the full game target as a shortcut.
2. **Resolve presentation/platform dependencies explicitly.** The current upstream gameplay libraries are built with the broader runtime object libraries and HID/platform dependencies. Identify and split only the dependencies required by `Match`, `Team`, `Player`, `MentalImage`, and `PlayerController`; provide browser-compatible replacements at deliberate boundaries rather than stubbing gameplay behavior.
3. **Compile the patched controller source into that target.** The capture storage and its capture call must belong to the same linked program as the live controller execution. Preserve the C++17 inline-variable ODR identity; do not create a second independent snapshot store.
4. **Add a narrow C ABI bridge** that exports the snapshot pointer, count, and byte size with Emscripten keep-alive/export settings. Exporting getters is only meaningful after the live producer is linked.
5. **Add an Emscripten smoke test that advances a real upstream headless match tick**, then checks a non-zero snapshot count, valid schema/version, unique `team_id:player_id` identities, monotonic tick/generation, expected record bounds, and successful decoding from `HEAPU8`. A getter-only or synthetic-buffer test must be labelled ABI-only, not live-match.
6. **Only then connect the decoded records to the render-frame adapter and Three.js binding.** Validate player orientation and interpolation separately; the current scene binding only updates positions.

## Acceptance boundary

A future milestone may be called **WASM controller snapshot export** only when the Emscripten module contains the actual patched controller producer and a browser/Node smoke test proves that a real simulated tick populates and decodes the snapshot.

Even that milestone is not a playable 22-player browser match. A playable match additionally requires authoritative headless `Match::Process()`, AI, ball/player collision, goals, referee, match phases, input, and sustained desktop/mobile browser validation.

## Current status

- Native packed snapshot ABI contract: present and separately tested in the workflow.
- JavaScript snapshot decoder: present and separately tested.
- Native capture hooks in pinned upstream controller source: applied and compiled as part of the native runtime build workflow.
- Controller snapshot getters exported from WASM: **not implemented**.
- Patched `PlayerController` linked into a WASM gameplay runtime: **not implemented**.
- Real headless upstream `Match::Process()` running in WASM: **not implemented**.
- Full browser match: **not ready**.

This audit intentionally makes no claim that the controller snapshot is already available in browser memory.
