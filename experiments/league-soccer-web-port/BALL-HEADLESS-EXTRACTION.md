# Ball Headless Extraction Audit

## Scope
Pinned upstream: `087414cde936c3e26ed0b8c244d9d85425ec5657`. This is an experiment-only source audit. No upstream gameplay source, Pitch11 main branch, or deployment is changed.

## Finding
The reusable upstream force integrator `ApplyBallMotionForces` is already separated in `ballphysics.cpp` and is compiled to WASM by the current spike. It is not equivalent to the full upstream `Ball::Process()` or `Ball::CalculatePrediction()`.

## Constructor and ownership dependencies
`Ball::Ball(Match*)` currently:
- reads weather and wetness from global configuration;
- obtains the global Scene3D;
- loads the ball object and geometry;
- creates ball and goalpost audio objects and reads audio volume;
- attaches the visual node to the Match dynamic node;
- calculates initial prediction.

A headless ball state must therefore not instantiate `Ball` until visual/audio ownership has been separated or injected.

## Simulation versus presentation responsibilities
The existing `Ball` implementation mixes these concerns:
- **Simulation state:** position buffer, momentum, orientation, spin/rotation, weather, bounce/drag/friction parameters, prediction history, previous position/momentum, and ball-touch/net state.
- **Reusable force integration:** `ApplyBallMotionForces(BallPhysicsState, BallPhysicsConfig, dt)` applies gravity, drag, wind, ground contact, bounce and wetness effects.
- **Prediction-specific rules:** woodwork response, goal-net interaction, ground-induced spin, Magnus/swerve, and prediction history. These are not all covered by the isolated force integrator.
- **Match coupling:** `Match::IsBallInGoal()`, `Match::AddExcitementBoost()`, and `Match::RumblePlayingPads()`.
- **Presentation coupling:** goalpost and ball audio playback, ball geometry transforms, visual goal-net deformation, and scene attachment.

## Safe extraction boundary
Do not replace `Ball::Process()` with repeated calls to the current WASM force integrator and call it equivalent. That would omit upstream woodwork/net behavior, collision interactions, prediction state, and Match side effects.

The first safe target is a state-only ball kernel that preserves the exact upstream equations and ordering while receiving explicit inputs:
1. `BallPhysicsConfig` and weather values;
2. fixed `dt` (the upstream prediction currently uses 10 ms);
3. explicit goal-state and pitch/goal geometry query results where the original implementation consults Match/scene state;
4. deterministic collision inputs/results where body/goalpost interactions affect the ball.

It should return updated ball state plus typed events (woodwork impact, net contact, sound/rumble/excitement requests). The native Match adapter consumes those events to retain existing audio, rumble, excitement and presentation behavior. The browser renderer may observe state/events but must not synthesize them.

## Required parity tests before WASM integration
- Golden native reference trajectories for rolling, airborne, bounce, wet pitch, wind and spin/swerve.
- Woodwork impacts on all four posts and both crossbars.
- Goal/net contact and leaving the net.
- Identical 10 ms stepping and prediction horizon to upstream.
- Explicit checks for event ordering and that side effects are emitted once, not once per prediction sample.
- Native Match integration test proving the adapter consumes events without changing score, possession or collision ordering.
- Only after native parity passes: compile the same extracted kernel to WASM and compare its output against the native reference.

## Current status
- Verified reusable upstream force integrator exists and is already available in the isolated WASM physics build.
- Not yet extracted: full Ball state/prediction behavior, Match collision queries, woodwork/net logic, and Match side effects.
- Not yet verified: full upstream ball behavior in WASM or a headless Match tick.
- The current MatchClock WASM work is a separate verified candidate subsystem; it does not make the full match headless.
