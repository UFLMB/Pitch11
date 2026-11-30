// C ABI bridge for the pinned League-Soccer ball physics implementation.
// Upstream source remains unchanged; this file only exposes a stable POD interface.
// Copyright 2019 Google LLC & Bastiaan Konings; Apache-2.0.
// Adapter Copyright 2026 UFLMB; Apache-2.0.

#include <cmath>
#include <cstddef>

#include "onthepitch/ballphysics.hpp"

extern "C" {

struct LeagueSoccerPhysicsState {
  float position[3];  // x, y, z (upstream Z is vertical)
  float momentum[3];  // vx, vy, vz
};

struct LeagueSoccerPhysicsConfig {
  float ballRadius;
  float bounce;
  float linearBounce;
  float drag;
  float friction;
  float linearFriction;
  float gravity;
  float grassHeight;
  float wind[3];
  float wetness;
};

struct LeagueSoccerPhysicsInteraction {
  float frictionFactor;
  float grassInfluenceBias;
};

void league_soccer_physics_config_defaults(LeagueSoccerPhysicsConfig* out) {
  if (!out) return;
  const BallPhysicsConfig defaults;
  out->ballRadius = defaults.ballRadius;
  out->bounce = defaults.bounce;
  out->linearBounce = defaults.linearBounce;
  out->drag = defaults.drag;
  out->friction = defaults.friction;
  out->linearFriction = defaults.linearFriction;
  out->gravity = defaults.gravity;
  out->grassHeight = defaults.grassHeight;
  out->wind[0] = defaults.wind.coords[0];
  out->wind[1] = defaults.wind.coords[1];
  out->wind[2] = defaults.wind.coords[2];
  out->wetness = defaults.wetness;
}

int league_soccer_physics_step(LeagueSoccerPhysicsState* state,
                               const LeagueSoccerPhysicsConfig* config,
                               float timeStepSeconds,
                               LeagueSoccerPhysicsInteraction* interaction) {
  if (!state || !config || !interaction || !std::isfinite(timeStepSeconds) ||
      timeStepSeconds < 0.0f) {
    return -1;
  }

  BallPhysicsState upstreamState;
  upstreamState.position.Set(state->position[0], state->position[1], state->position[2]);
  upstreamState.momentum.Set(state->momentum[0], state->momentum[1], state->momentum[2]);

  BallPhysicsConfig upstreamConfig;
  upstreamConfig.ballRadius = config->ballRadius;
  upstreamConfig.bounce = config->bounce;
  upstreamConfig.linearBounce = config->linearBounce;
  upstreamConfig.drag = config->drag;
  upstreamConfig.friction = config->friction;
  upstreamConfig.linearFriction = config->linearFriction;
  upstreamConfig.gravity = config->gravity;
  upstreamConfig.grassHeight = config->grassHeight;
  upstreamConfig.wind.Set(config->wind[0], config->wind[1], config->wind[2]);
  upstreamConfig.wetness = config->wetness;

  const BallGroundInteraction result =
      ApplyBallMotionForces(upstreamState, upstreamConfig, timeStepSeconds);

  state->position[0] = upstreamState.position.coords[0];
  state->position[1] = upstreamState.position.coords[1];
  state->position[2] = upstreamState.position.coords[2];
  state->momentum[0] = upstreamState.momentum.coords[0];
  state->momentum[1] = upstreamState.momentum.coords[1];
  state->momentum[2] = upstreamState.momentum.coords[2];
  interaction->frictionFactor = result.frictionFactor;
  interaction->grassInfluenceBias = result.grassInfluenceBias;
  return 0;
}

}  // extern "C"
