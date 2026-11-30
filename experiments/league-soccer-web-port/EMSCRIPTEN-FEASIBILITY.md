# Emscripten feasibility checkpoint

This checkpoint is based on reading upstream source and CMake configuration on 2026-11-30. It is not a successful compiler build.

## Findings

### Match orchestration is not headless today

Upstream `src/onthepitch/match.hpp` directly includes in-game HUD/radar/scoreboard/stat overlays, menu task, mental-image support, referee/officials, animation collection, scene camera/light/audio objects, team and scene types. Its constructor in `match.cpp` creates scene nodes, loads animation and player object assets, constructs teams and officials, creates camera/audio receiver, and loads stadium geometry.

Therefore, the upstream `Match` class cannot currently be instantiated as a clean browser simulation module merely by compiling `match.cpp` with SDL disabled. A true headless extraction would be a significant refactor and risks diverging from upstream behavior.

### CMake has a partial separation, but not a full gameplay-only target

The upstream CMake supports `GAMEPLAYFOOTBALL_BUILD_GAME=OFF`; however, that option only skips SDL/OpenGL/game runtime dependency discovery. It still requires Boost headers. It does not expose a standalone match-simulation target.

### Candidate paths

1. **Emscripten SDL/OpenGL build spike (preferred first feasibility test):** build upstream as a whole with SDL2 ports and test whether the legacy OpenGL renderer can be translated to WebGL-compatible calls. This preserves more upstream logic if it works, but is blocked by desktop GL APIs, filesystem/database access, audio, threads and asset loading until individually validated.
2. **Headless gameplay extraction:** separate match/team/player/ball simulation from scene, animation, menu, audio and resource objects. This is architecturally cleaner for a Pitch11 renderer, but the inspected Match class is currently deeply coupled, so estimate it as a larger port rather than a quick wrapper.
3. **Selective JS port:** only if the first two paths fail or specific modules are demonstrably independent. Keep upstream source as the behavior reference and write parity tests; do not make Pitch11's existing simulation authoritative.

## Added compile probe (2026-11-30)

A branch-only GitHub Actions workflow was added at `.github/workflows/league-soccer-wasm-spike.yml`. It checks out upstream commit `087414cde936c3e26ed0b8c244d9d85425ec5657`, configures CMake with `GAMEPLAYFOOTBALL_BUILD_GAME=OFF`, and attempts to compile the upstream `gf_ballphysicslib` target with Emscripten. The workflow uploads the resulting static archive if the build succeeds.

This is deliberately a **physics/math compile probe**, not a full-game build and not proof of browser gameplay. It is intended to validate the upstream toolchain boundary without pulling SDL/OpenGL into the first test. The workflow has been committed but its run result has not yet been verified.

## Gate before any code is presented as a playable port

- A reproducible Emscripten build command and toolchain version.
- Build output proves the upstream executable/module compiles.
- Browser smoke test opens, loads assets, advances a match frame and exposes a state snapshot.
- No live Pitch11 files changed.
- If the build fails, record exact first blocker and choose between fixing the compatibility layer and extracting simulation.

## Next action

Create a separate Emscripten build spike against an upstream checkout (not a copied or rewritten Pitch11 simulation). This requires a build environment with Emscripten and upstream dependencies; this GitHub-only session can inspect and commit configuration/docs but cannot honestly claim a native/WASM compile or browser test without running that toolchain.
