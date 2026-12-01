#include "league-soccer-ball-prediction-kernel.hpp"

#include <cmath>
#include <iostream>

namespace {
bool finite(const blunted::Vector3& v) {
  return std::isfinite(v.coords[0]) && std::isfinite(v.coords[1]) &&
         std::isfinite(v.coords[2]);
}
bool near(float a, float b, float epsilon = 1e-5f) {
  return std::fabs(a - b) <= epsilon;
}
}

int main() {
  BallSimulationState state;
  state.position.Set(0.0f, 0.0f, 0.11f);
  state.momentum.Set(8.0f, 1.5f, 0.0f);
  state.rotation.Set(0.0f, 0.0f, 0.0f, 1.0f);
  state.orientation.Set(0.0f, 0.0f, 0.0f, 1.0f);

  const BallPredictionResult rolling = CalculateBallPrediction(state);
  if (rolling.frame.positions.size() != 300) return 1;
  if (!near(rolling.frame.positions.front().coords[0], 0.0f) ||
      !near(rolling.frame.positions.front().coords[1], 0.0f) ||
      !near(rolling.frame.positions.front().coords[2], 0.11f)) return 2;
  if (!finite(rolling.frame.firstSampleMomentum) ||
      !finite(rolling.frame.positions[1]) ||
      rolling.events.woodwork || rolling.events.net ||
      rolling.frame.touchesNet) return 3;
  for (const auto& position : rolling.frame.positions) {
    if (!finite(position)) return 4;
  }

  BallSimulationState netState;
  netState.position.Set(56.0f, 4.2f, 1.5f);
  netState.momentum.Set(2.0f, 1.0f, 0.0f);
  netState.rotation.Set(0.0f, 0.0f, 0.0f, 1.0f);
  netState.orientation.Set(0.0f, 0.0f, 0.0f, 1.0f);

  BallPredictionOptions goalOptions;
  goalOptions.ballIsInGoal = true;
  const BallPredictionResult net = CalculateBallPrediction(netState, goalOptions);
  if (!net.events.net || !net.frame.touchesNet) return 5;

  goalOptions.ballIsInGoal = false;
  const BallPredictionResult outsideGoal = CalculateBallPrediction(netState, goalOptions);
  if (outsideGoal.events.net || outsideGoal.frame.touchesNet) return 6;

  BallPredictionOptions invalidStep;
  invalidStep.timeStepSeconds = 0.02f;
  if (!CalculateBallPrediction(state, invalidStep).frame.positions.empty()) return 7;

  std::cout << "full ball prediction kernel contract: PASS\n";
  return 0;
}
