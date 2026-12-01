#include "onthepitch/ballphysics.hpp"

#include <cmath>

namespace {
bool near(float actual, float expected, float tolerance = 1e-4f) {
  return std::fabs(actual - expected) <= tolerance;
}

bool step_case(const blunted::Vector3& position, const blunted::Vector3& momentum,
               const BallPhysicsConfig& config, float dt,
               const blunted::Vector3& expectedMomentum,
               float expectedFrictionFactor, float expectedGrassBias) {
  BallPhysicsState state{position, momentum};
  const BallGroundInteraction interaction = ApplyBallMotionForces(state, config, dt);
  return near(state.momentum.coords[0], expectedMomentum.coords[0]) &&
         near(state.momentum.coords[1], expectedMomentum.coords[1]) &&
         near(state.momentum.coords[2], expectedMomentum.coords[2]) &&
         near(interaction.frictionFactor, expectedFrictionFactor) &&
         near(interaction.grassInfluenceBias, expectedGrassBias);
}
}  // namespace

int main() {
  BallPhysicsConfig defaults;
  if (!near(defaults.ballRadius, 0.11f) || !near(defaults.bounce, 0.64f) ||
      !near(defaults.gravity, -9.81f) || !near(defaults.wetness, 0.0f)) return 1;

  // Ground roll: same reference vector used by the WASM C ABI smoke test.
  BallPhysicsConfig ground = defaults;
  ground.drag = 0.0f;
  ground.gravity = 0.0f;
  if (!step_case(blunted::Vector3(0, 0, 0.11f), blunted::Vector3(10, 0, 0),
                 ground, 0.1f, blunted::Vector3(9.245f, 0, 0), 0.0f, 1.0f)) return 2;

  // Airborne drag and gravity.
  BallPhysicsConfig air = defaults;
  air.gravity = 0.0f;
  air.friction = 0.0f;
  air.linearFriction = 0.0f;
  if (!step_case(blunted::Vector3(0, 0, 10), blunted::Vector3(10, 0, 0),
                 air, 0.1f, blunted::Vector3(9.83f, 0, 0), 0.0f, 0.0f)) return 3;

  // Airborne wind accelerates all three momentum axes.
  BallPhysicsConfig wind = air;
  wind.drag = 0.0f;
  wind.wind.Set(2.0f, -1.0f, 0.0f);
  if (!step_case(blunted::Vector3(0, 0, 10), blunted::Vector3(0),
                 wind, 0.1f, blunted::Vector3(0.2f, -0.1f, 0), 0.0f, 0.0f)) return 4;

  // Wet turf retains more horizontal speed than dry turf.
  BallPhysicsConfig dry = ground;
  dry.wetness = 0.0f;
  BallPhysicsConfig wet = ground;
  wet.wetness = 1.0f;
  if (!step_case(blunted::Vector3(0, 0, 0.11f), blunted::Vector3(10, 0, 0),
                 dry, 0.1f, blunted::Vector3(9.245f, 0, 0), 0.0f, 1.0f)) return 5;
  if (!step_case(blunted::Vector3(0, 0, 0.11f), blunted::Vector3(10, 0, 0),
                 wet, 0.1f, blunted::Vector3(9.6225f, 0, 0), 0.0f, 1.0f)) return 6;

  // Ground impact and bounce.
  BallPhysicsConfig bounce = defaults;
  bounce.gravity = 0.0f;
  bounce.drag = 0.0f; // isolate restitution from the upstream drag step
  if (!step_case(blunted::Vector3(0, 0, 0.05f), blunted::Vector3(0, 0, -10),
                 bounce, 0.1f, blunted::Vector3(0, 0, 6.35f), 9.5f / 12.0f, 1.0f)) return 7;

  return 0;
}
