# Native Match Runtime: Dependency Inventory

Pinned upstream: `087414cde936c3e26ed0b8c244d9d85425ec5657`

This inventory is experiment-only. It does not change `main`, deployed gameplay, or the upstream implementation.

## Constructor responsibilities

| Responsibility in `Match::Match` | Current dependency | Headless treatment |
|---|---|---|
| Match clock/configuration and phase flags | Global configuration, scheduler, environment clock | Inject configuration and deterministic simulation clock |
| Ball, teams, players, referee, officials | Match-owned gameplay objects | Keep in simulation core; constructors must not require presentation objects |
| Player animation database and fullbody template | Scene3D, animation/resource loader, media assets | Move presentation initialization to a renderer adapter; preserve gameplay animation state only if AI depends on it |
| Dynamic node and debug geometry | Scene3D, Node/Geometry | Presentation-only; remove from core tick or provide no-op observer |
| Stadium, goal geometry, generated pitch and netting | ObjectLoader, scene geometry, spatial collision | Separate physical pitch/collision representation from render meshes; collision queries must be deterministic and headless |
| Camera and audio receiver | ObjectFactory, Scene3D, camera/audio systems | Presentation-only; update outside authoritative simulation |
| Crowd sounds | ResourceManager, audio objects, scene audio | Presentation-only |
| Human controller setup | MenuTask, HID devices, configuration | Replace HID reads with explicit per-tick input commands; native AI remains authoritative |
| HUD, radar, scoreboard, overlays, captions | WindowManager/GUI widgets | Presentation-only observer consuming snapshots/events |
| Replay spatial registration | Scene spatials and replay buffers | Keep logical replay data in core; renderer-specific spatial capture outside core |

## Authoritative 10 ms tick responsibilities

The current `Match::Process()` is a coupled orchestration point. Its gameplay sequence includes referee processing, ball processing, `MentalImage::TakeSnapshot()`, team switch/AI/player processing, officials, possession calculations, humanoid collision checks, match-clock updates, goal checks, and set-piece/period logic.

The following operations are presentation or application side effects and must not run inside a headless authoritative tick:
- global wall-clock reads used to derive tick timing;
- global keyboard polling;
- camera and camera-follow updates;
- crowd audio updates and rumble;
- debug overlay / GUI updates;
- renderer spatial synchronization and HUD/scoreboard writes.

Some collision checks currently read scene geometry (`CheckBallCollisions`, `CheckHumanoidCollisions`). They cannot simply be omitted: the core needs equivalent deterministic collision data/queries before those checks can be moved into a headless target.

## Proposed extraction seams

1. **Explicit tick context**: `tickIndex`, fixed `deltaMs = 10`, simulation time, configuration, and immutable input-command frame. No wall-clock lookup inside the simulation.
2. **Simulation-owned state**: ball, teams/players, referee, officials, match phase/time, possession and score. Keep native implementations; do not port AI to JavaScript.
3. **Collision service**: deterministic pitch/goal/player collision queries backed by simulation geometry, not renderer scene graph.
4. **Presentation observer**: receives read-only snapshots and events (goal, foul, phase change, crowd/rumble cue); it cannot mutate authoritative match state.
5. **Headless harness**: constructs only simulation-owned state, supplies explicit commands, advances exactly one 10 ms native tick, and serializes the existing snapshot ABI.
6. **WASM**: compile the same headless native core and harness. Browser rendering interpolates snapshots; browser code does not synthesize AI, score, clock, referee, or player state.

## First implementation slice

The safest first code extraction is to make the simulation clock and external input explicit at the tick boundary, then move global time/input reads out of `Match::Process()`. This is not sufficient for a headless match by itself: scene-based collision and constructor resource loading remain blockers and must be addressed before claiming a playable headless runtime.

## Verification boundary

Verified today: native source compilation, controller snapshot ABI, upstream ball physics WASM, browser ball integration/fixed-step tests, and native-reference parity tests for selected controller calculations.

Not yet verified: headless `Match` construction, deterministic full native match tick, renderer-independent collision, or full match WASM.
