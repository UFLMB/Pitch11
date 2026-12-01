# Full Ball Prediction Order Audit

## Scope and source
- Upstream repository: `awest813/League-Soccer`
- Pinned source revision: `087414cde936c3e26ed0b8c244d9d85425ec5657`
- Source inspected: `src/onthepitch/ball.hpp`, `ball.cpp`, `ballphysics.hpp`, `ballphysics.cpp`
- Experiment-only audit. No live Pitch11 gameplay, `main`, or deployment files are changed.

## Key finding
`ApplyBallMotionForces` is only the first stage of the prediction loop. The authoritative prediction behavior is the ordered combination in `Ball::CalculatePrediction()`. A browser port must preserve this order and the distinction between prediction-time effects and once-per-match-tick effects.

## State that must survive extraction

### Persistent simulation state
- `positionBuffer`: current authoritative ball position used as the prediction origin.
- `momentum`: current linear velocity.
- `rotation_ms`: angular orientation/rotation state used by prediction.
- `orientationBuffer`: presentation orientation updated from the 10 ms prediction sample.
- `predictions[]`: 10 ms position samples across the configured prediction horizon.
- `orientPrediction`: orientation at the first 10 ms prediction sample.
- `ballPosHistory`: recent 10 ms positions used by average-position queries.
- `previousMomentum` and `previousPosition`: previous-tick state.
- `weatherWind`, `weatherWetness`, and the physics coefficients (bounce, linear bounce, drag, friction, linear friction, gravity, grass height).
- `ballTouchesNet`: per-calculation net-contact flag, currently set only for a net interaction at the first prediction sample.

### Presentation-only state
- Scene node, geometry, sounds, scene attachment, temporal smoothing buffers, and fetched render buffers.
- These must not be required by a headless simulation kernel. They remain owned by the native/browser presentation adapter.

## Exact prediction-loop order
For each 10 ms prediction sample, upstream currently performs:

1. Construct `BallPhysicsState` from the current predicted position and momentum.
2. Run `ApplyBallMotionForces`: gravity, aerodynamic drag, grass influence, airborne wind, ground bounce, and wet/dry ground friction.
3. On the first prediction sample only, resolve post and crossbar woodwork geometry; alter position and horizontal/vertical momentum using the original response equations.
4. On the first prediction sample only, query whether the ball is in the goal and apply side, rear, and top netting response. Set `ballTouchesNet` when the first sample touches netting.
5. Apply ground-induced spin when the ball is close enough to the grass. This uses the friction/bounce interaction from step 2 and the current quaternion state.
6. Apply the Magnus/swerve force from the current angular state and predicted linear momentum.
7. Advance position using the updated momentum and fixed time step.
8. Advance orientation from the predicted angular state.
9. Store the position in `predictions[]` at each 10 ms sample.
10. Capture momentum, rotation, and orientation at the first 10 ms sample for `Ball::Process()`.

The fixed time step is currently 0.01 seconds. The loop's first-sample-only branches are semantically important: woodwork and net collision effects must not be replayed once per future prediction sample.

## Tick-level behavior outside the prediction loop
`Ball::Process()` calls `CalculatePrediction()`, commits the first 10 ms momentum/rotation result, advances `positionBuffer` to `Predict(10)`, copies `orientPrediction` into `orientationBuffer`, and appends the new position to history (bounded by `ballHistorySize_ms`).

`Touch()`, `SetPosition()`, `SetMomentum()`, `SetRotation()`, and `SetWeather()` have distinct state-reset/recalculation behavior. In particular, `Touch()` also updates both teams' possession stats and the latest mental-image ball predictions; those are Match side effects, not pure ball-kernel work.

## Match and geometry inputs that must become explicit
- Pitch half-length, goal half-width, goal height, and goal depth are currently read through shared game constants.
- Goal membership is queried through `Match::IsBallInGoal()`.
- Woodwork uses the post/crossbar geometry response in `CalculatePrediction()`.
- Goal-net deformation is separately visualized; the simulation-side net response changes momentum.
- Audio, rumble, and excitement requests are emitted from woodwork handling and must be represented as typed events if the kernel is extracted.

## Extraction design constraint
Do not replace this loop with repeated calls to `ApplyBallMotionForces`. The extracted kernel must preserve the sequence above, the exact upstream equations, the first-sample collision semantics, the 10 ms stepping, and the same prediction horizon. Geometry/goal queries should be explicit inputs; sound, rumble, excitement, and rendering should be output events consumed by adapters.

## Validation gates
1. Add native golden trajectory tests that cover linear motion, bounce, spin, swerve, and weather.
2. Add native geometry cases for all four posts and both crossbars, plus side/rear/top netting and leaving the net.
3. Verify first-sample-only events are emitted once and in the original order.
4. Verify `Ball::Process()` state commit and history behavior against upstream.
5. Only after native parity is established, compile the same extracted kernel to WASM and compare against native output.
6. Integrate with a headless Match tick only after the standalone kernel and event adapter pass.

## Current status
- Source-level order and state ownership audited against the pinned upstream revision.
- Full ball kernel not yet extracted.
- Full ball behavior is not yet verified in WASM.
- This audit does not establish a headless Match or playable browser game.
