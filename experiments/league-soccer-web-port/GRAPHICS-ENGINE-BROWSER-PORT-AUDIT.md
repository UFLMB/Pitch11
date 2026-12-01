# League-Soccer graphics and presentation port boundary

Pinned source: `awest813/League-Soccer@087414cde936c3e26ed0b8c244d9d85425ec5657`.

Status: source inventory only. This document does not claim that the native renderer has been ported to the browser. No live Pitch11 graphics, gameplay, or deployment files are changed.

## Direct answer: what has and has not migrated

The complete League-Soccer graphics engine has **not** migrated into the browser version. The current experiment contains upstream native build support, selected gameplay/animation extraction seams, and an isolated browser WASM ball-physics demo. It does not contain a browser port of the upstream renderer, scene graph, resource pipeline, stadium renderer, or full match presentation.

The native upstream runtime still builds its own SDL/OpenGL application. The Emscripten target currently disables the native game executable and compiles selected math/ball-physics and MatchClock modules; this is not a browser build of the whole game engine.

## Upstream native presentation stack found in source

| Layer | Pinned upstream implementation | Browser-port implication |
|---|---|---|
| Application/window/input | SDL2 application/runtime and SDL event/HID services | Browser lifecycle, DOM input, pointer/gamepad and resize integration required |
| 3D renderer | `src/systems/graphics/rendering/opengl_renderer3d.cpp` | Must implement a WebGL2 renderer or a deliberate Three.js renderer adapter; native OpenGL calls do not become WebGL automatically |
| Graphics system | `src/systems/graphics/graphics_system.cpp` | Resource managers and renderer task/thread ownership need a browser-compatible host |
| Scene graph | `src/scene/scene3d/scene3d.cpp`, nodes and scene objects | Scene transforms, object lifetime, visibility, camera and render queues need a port/adapter |
| 2D/UI rendering | scene2d and renderer overlay path | HUD, menus and overlays need DOM/canvas/browser UI implementation |
| Audio | `src/systems/audio/` and OpenAL-backed runtime | Browser audio lifecycle and user-gesture restrictions need an adapter |
| Asset loading | `src/loaders/`, scene resources and resource managers | Asset formats may be reusable, but loading, decoding, GPU upload and caching must be browser-safe |
| Match presentation | `Match::Put()`, camera, replay, HUD, player/ball transforms, goal-net presentation | Must consume authoritative native-derived frame snapshots; must not own gameplay state |

The upstream OpenGL renderer includes platform-specific OpenGL headers, SDL window/context/swap-buffer calls, GL function loading, framebuffer readback, shaders, texture binding, lighting, and render queues. These are native presentation services, not portable simulation code.

## What can be reused versus what must be ported

### Reuse candidates (after compatibility checks)
- Upstream gameplay state, AI, ball physics, match clock and animation decisions.
- Original player/stadium/ball/kit assets and data where their formats and licenses permit.
- Existing Pitch11 Three.js/WebGL rendering components where they can display upstream-owned state without taking over simulation.
- Existing browser UI, loading screen and audio assets when they remain compatible and do not duplicate match authority.

### Browser implementation work still required
1. A browser host for application lifecycle, input, scheduling, asset fetch/decode and audio.
2. A single authoritative upstream-derived simulation runtime exposed through WASM/native bindings.
3. A browser scene/render adapter (Three.js is the current Pitch11 rendering technology; the upstream OpenGL renderer itself is not a drop-in browser renderer).
4. Player/Humanoid pose, skeleton, animation and root-motion integration driven by upstream animation state.
5. Stadium/pitch/goal/lighting/crowd rendering and performance validation on desktop and mobile.
6. HUD, menus, replay, camera and match events driven from the same authoritative match-frame/event stream.
7. End-to-end match lifecycle tests: menu selection → load → kickoff → active play → stoppages/goals → half-time → full-time/result → return/restart.

## Integration rule

Do not maintain two gameplay engines. The browser renderer may interpolate and display snapshots, but it must not independently simulate player movement, ball physics, AI, possession, collisions, referee decisions, score, or match clock.

Do not replace the upstream renderer with an untested stub and describe it as a graphics port. Migrate presentation layer-by-layer behind stable frame/event contracts, with visual and runtime regression tests at each step.

## Current milestone classification

- **Verified native/upstream:** pinned source checkout, native gameplay/library build, full native runtime smoke with animation decisions.
- **Verified isolated browser components:** ball-physics WASM, MatchClock WASM, input/tick ABI and selected frame/animation contracts.
- **Not migrated:** complete browser gameplay runtime, full browser graphics engine, native scene graph, full stadium presentation, complete browser match loop.
- **Production:** main branch and deployed Pitch11 remain unchanged.

## Next safe work sequence

1. Complete a genuine upstream-derived headless native match tick. The existing constant-speed headless core is explicitly test-fixture-only.
2. Preserve the authoritative `Match::Process()` update order and expose versioned match snapshots/events.
3. Compile that same validated simulation core to WASM; prove native/WASM parity before browser wiring.
4. Connect the browser renderer to those snapshots, first with a minimal pitch/players/ball diagnostic scene.
5. Migrate full Pitch11-compatible stadium, camera, animation, lighting, HUD and audio presentation incrementally.
6. Run full browser lifecycle and desktop/mobile performance regression tests before any production merge/deploy.
