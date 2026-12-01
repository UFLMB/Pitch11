// C ABI for the extracted, pinned upstream Ball::CalculatePrediction kernel.
// The native kernel is parity-checked against the upstream source before WASM build.
#include "league-soccer-ball-prediction-kernel.hpp"

#include <cmath>
#include <cstdint>

namespace {
bool finiteArray(const float* values, uint32_t count) {
  if (!values) return false;
  for (uint32_t i = 0; i < count; ++i) {
    if (!std::isfinite(values[i])) return false;
  }
  return true;
}
}

extern "C" int league_soccer_ball_prediction_run(
    const float* position,
    const float* momentum,
    const float* rotation,
    const float* orientation,
    const float* physics,
    int ball_is_in_goal,
    uint32_t prediction_horizon_ms,
    float* positions,
    uint32_t position_capacity,
    float* first_momentum,
    float* first_rotation,
    float* first_orientation,
    uint32_t* sample_count,
    uint32_t* events) {
  if (!finiteArray(position, 3) || !finiteArray(momentum, 3) ||
      !finiteArray(rotation, 4) || !finiteArray(orientation, 4) ||
      !finiteArray(physics, 12) || !positions || !first_momentum ||
      !first_rotation || !first_orientation || !sample_count || !events ||
      (ball_is_in_goal != 0 && ball_is_in_goal != 1) ||
      prediction_horizon_ms < 20 || prediction_horizon_ms > 3000 ||
      prediction_horizon_ms % 10 != 0) {
    return -1;
  }

  const uint32_t required_samples = prediction_horizon_ms / 10;
  if (position_capacity < required_samples) return -2;

  BallSimulationState state;
  state.position.Set(position[0], position[1], position[2]);
  state.momentum.Set(momentum[0], momentum[1], momentum[2]);
  state.rotation.Set(rotation[0], rotation[1], rotation[2], rotation[3]);
  state.orientation.Set(orientation[0], orientation[1], orientation[2], orientation[3]);

  state.physics.ballRadius = physics[0];
  state.physics.bounce = physics[1];
  state.physics.linearBounce = physics[2];
  state.physics.drag = physics[3];
  state.physics.friction = physics[4];
  state.physics.linearFriction = physics[5];
  state.physics.gravity = physics[6];
  state.physics.grassHeight = physics[7];
  state.physics.wind.Set(physics[8], physics[9], physics[10]);
  state.physics.wetness = physics[11];

  BallPredictionOptions options;
  options.ballIsInGoal = ball_is_in_goal != 0;
  options.predictionHorizonMs = prediction_horizon_ms;
  const BallPredictionResult result = CalculateBallPrediction(state, options);
  if (result.frame.positions.size() != required_samples) return -3;

  for (uint32_t i = 0; i < required_samples; ++i) {
    positions[i * 3] = result.frame.positions[i].coords[0];
    positions[i * 3 + 1] = result.frame.positions[i].coords[1];
    positions[i * 3 + 2] = result.frame.positions[i].coords[2];
  }
  for (uint32_t i = 0; i < 3; ++i) first_momentum[i] = result.frame.firstSampleMomentum.coords[i];
  for (uint32_t i = 0; i < 4; ++i) {
    first_rotation[i] = result.frame.firstSampleRotation.elements[i];
    first_orientation[i] = result.frame.firstSampleOrientation.elements[i];
  }
  *sample_count = required_samples;
  events[0] = result.events.woodwork ? 1u : 0u;
  events[1] = result.events.net ? 1u : 0u;
  return 0;
}
