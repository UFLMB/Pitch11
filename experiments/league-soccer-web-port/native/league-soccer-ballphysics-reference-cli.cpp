#include "onthepitch/ballphysics.hpp"

#include <iomanip>
#include <iostream>

struct Case {
  const char* name;
  blunted::Vector3 position;
  blunted::Vector3 momentum;
  BallPhysicsConfig config;
  float dt;
};

int main() {
  BallPhysicsConfig defaults;
  BallPhysicsConfig ground = defaults;
  ground.drag = 0.0f;
  ground.gravity = 0.0f;

  BallPhysicsConfig air = defaults;
  air.gravity = 0.0f;
  air.friction = 0.0f;
  air.linearFriction = 0.0f;

  BallPhysicsConfig wind = air;
  wind.drag = 0.0f;
  wind.wind.Set(2.0f, -1.0f, 0.0f);

  BallPhysicsConfig dry = ground;
  dry.wetness = 0.0f;
  BallPhysicsConfig wet = ground;
  wet.wetness = 1.0f;

  BallPhysicsConfig bounce = defaults;
  bounce.gravity = 0.0f;
  bounce.drag = 0.0f;

  const Case cases[] = {
    {"ground", blunted::Vector3(0, 0, 0.11f), blunted::Vector3(10, 0, 0), ground, 0.1f},
    {"air_drag", blunted::Vector3(0, 0, 10), blunted::Vector3(10, 0, 0), air, 0.1f},
    {"wind", blunted::Vector3(0, 0, 10), blunted::Vector3(0), wind, 0.1f},
    {"dry", blunted::Vector3(0, 0, 0.11f), blunted::Vector3(10, 0, 0), dry, 0.1f},
    {"wet", blunted::Vector3(0, 0, 0.11f), blunted::Vector3(10, 0, 0), wet, 0.1f},
    {"bounce", blunted::Vector3(0, 0, 0.05f), blunted::Vector3(0, 0, -10), bounce, 0.1f}
  };

  std::cout << std::setprecision(9);
  for (const Case& test : cases) {
    BallPhysicsState state{test.position, test.momentum};
    const BallGroundInteraction interaction =
        ApplyBallMotionForces(state, test.config, test.dt);
    std::cout << test.name << ','
              << state.position.coords[0] << ',' << state.position.coords[1] << ','
              << state.position.coords[2] << ',' << state.momentum.coords[0] << ','
              << state.momentum.coords[1] << ',' << state.momentum.coords[2] << ','
              << interaction.frictionFactor << ',' << interaction.grassInfluenceBias
              << '\n';
  }
  return 0;
}
