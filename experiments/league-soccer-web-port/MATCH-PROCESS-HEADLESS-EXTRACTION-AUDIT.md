# Native Match::Process headless-extraction audit

Status: source audit only. No upstream gameplay behavior has been changed. The audit is pinned to League-Soccer commit `087414cde936c3e26ed0b8c244d9d85425ec5657`.

## Finding

The successful ball-physics WASM module is not yet a browser match loop. It compiles the upstream ball-force calculation, but the authoritative `Match::Process()` update is a larger ordered transaction over referee, ball, AI mental images, both teams, officials, player collisions, match clock, goal detection, possession, and match events. A browser loop that calls only the WASM ball kernel would advance a ball without advancing the authoritative match.

## Authoritative update order observed

Source: `src/onthepitch/match.cpp`, `Match::Process()` (starts at line 1095).

1. Read scheduler/environment time and derive process timing (lines 1096-1099).
2. Emit the one-shot game-over signal when a listener is present (1111-1114).
3. While not paused:
   - Check ball/player body collisions while in play (1116-1119).
   - Advance referee logic (1123).
   - Save previous ball position, then run `Ball::Process()` (1125-1128).
   - Create and retain the AI `MentalImage` snapshot (1130-1137).
   - Update both teams' player-switch state, then process team 0 and team 1, then officials (1141-1145).
   - Update possession statistics, best possession team, and designated possession player (1147-1169).
   - Resolve humanoid/player-player collisions (1175).
   - Advance match time in active play outside set pieces; calculate added time (1177-1195).
   - Advance actual simulation time and goal-scored timer; update possession-time statistics (1196-1203).
   - Check both goals, update score, scorer/own-goal state, team tactics, and goal events (1205-1261).
   - Update possession-side history and referee/camera-related foul handling (1263-1288).
4. Outside the unpaused gameplay block, update crowd audio and camera presentation (1292-1295).
5. While not paused, apply opening camera animation and optional debug/position logging (1297-1379).

This order is gameplay-significant. In particular, the mental image is captured after ball processing but before both teams process; possession and collision resolution happen after team processing. Do not reorder these operations when extracting the deterministic core.

## Coupled dependencies confirmed

### Ball

Source: `src/onthepitch/ball.cpp`.

- `Ball::Process()` calls `CalculatePrediction()`, updates momentum and rotation from its result, then sets the current position from `Predict(10)` (558-582).
- The ball constructor loads scene geometry and sound objects (32-71).
- `Ball::Put()` writes the buffered position/orientation into the scene geometry (594-597).
- The WASM bridge currently exposes the upstream force-step ABI; the browser adapter performs the explicit position integration after the force step. It does not port the entire `Ball` object, prediction history, touch bookkeeping, net contact, sound, or scene geometry.

### Team and player updates

Source: `src/onthepitch/team.cpp`, `Team::Process()` (356 onward).

- Team processing updates fading possession values and human selection.
- In active play, it runs `teamController->Process()`, dynamic role calculation and man-marking on their upstream cadence (379-391).
- It then processes every active player (393-397).
- Player switching reads the attached `IHIDevice` and previous button state (399 onward).

The existing web HID adapter is only an input transport seam. It is not proof that a browser-created `Match` or upstream `Team::Process()` is running.

### Collision and goal rules

Source: `src/onthepitch/match.cpp`.

- `CheckBallCollisions()` (2280 onward) gathers active players and tests humanoid geometry AABBs against the ball; it also uses current animation/function type, possession, recent touch history, and mental-image prediction. This is not represented by the standalone WASM ball-force kernel.
- `CheckHumanoidCollisions()` (1782 onward) tests player pairs and applies position offsets based on their movements.
- `CheckForGoal()` (1723 onward) tests the previous-to-current ball segment against goal-plane triangles and includes an additional side-netting exclusion. A renderer-only goal mesh or simple out-of-bounds test is not a behavior-equivalent replacement.

## Safe extraction sequence

1. **Keep the WASM ball kernel isolated** until a native headless tick can own ball state and invoke the upstream kernel at the correct point in the update order.
2. Extract a pointer-free authoritative match-state DTO from upstream state: match phase/clock/score, ball position and momentum, active players and team identity, touch/possession data, and the minimal referee/set-piece state required by the tick.
3. Extract the update in dependency order, preserving `Match::Process()` sequencing: referee state transition; ball collision/touch and ball update; mental-image snapshot; team AI/player commands and player updates; possession; humanoid collision; clock; goal adjudication/events.
4. For every extracted behavior, add native golden/reference fixtures against the pinned upstream implementation before adding a WASM export.
5. Only when a real upstream-derived headless tick produces a validated `MatchFrameSnapshot` should the browser host run it from a fixed-step loop and pass snapshots to the Pitch11 renderer.
6. Keep audio, camera, HUD, scene graph, replay rendering and other presentation effects as event/snapshot consumers; do not make them dependencies of the headless simulation.

## Explicit non-goals for this checkpoint

- Do not connect the synthetic `LSHeadlessCoreState` fixture integrator to gameplay; its header explicitly labels it test-only.
- Do not use the legacy Pitch11 simulation as a fallback or second authority.
- Do not change ball radius, physics constants, player movement, keeper behavior, AI, camera, stadium, or live `main`.
- Do not claim full browser match, kickoff, match lifecycle, or multiplayer readiness from a ball-only demo.

## Exit criteria for the next implementation checkpoint

- A native contract test calls extracted upstream update functions (not the synthetic fixture integrator).
- The test demonstrates the pinned update ordering and stable 10 ms tick progression.
- Ball and player state are emitted into the existing versioned match-frame contract.
- Native reference fixtures pass before the same code is compiled to WASM.
- The branch CI passes; `main` and production deploy remain unchanged.
