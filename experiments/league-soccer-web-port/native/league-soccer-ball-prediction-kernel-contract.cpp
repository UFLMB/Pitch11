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

BallSimulationState makeState(float x, float y, float z,
                              float vx = 0.0f, float vy = 0.0f, float vz = 0.0f) {
  BallSimulationState state;
  state.position.Set(x, y, z);
  state.momentum.Set(vx, vy, vz);
  state.rotation.Set(0.0f, 0.0f, 0.0f, 1.0f);
  state.orientation.Set(0.0f, 0.0f, 0.0f, 1.0f);
  return state;
}
}

int main() {
  BallSimulationState state = makeState(0.0f, 0.0f, 0.11f, 8.0f, 1.5f, 0.0f);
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

  // Side, rear and top netting must all be gated by the Match goal-state input.
  const BallSimulationState sideNetState = makeState(56.0f, 4.2f, 1.5f, 2.0f, 1.0f, 0.0f);
  BallPredictionOptions goalOptions;
  goalOptions.ballIsInGoal = true;
  const BallPredictionResult sideNet = CalculateBallPrediction(sideNetState, goalOptions);
  if (!sideNet.events.net || !sideNet.frame.touchesNet) return 5;

  const BallSimulationState rearNetState = makeState(58.0f, 0.0f, 1.5f, 2.0f, 0.0f, 0.0f);
  const BallPredictionResult rearNet = CalculateBallPrediction(rearNetState, goalOptions);
  if (!rearNet.events.net || !rearNet.frame.touchesNet) return 6;

  const BallSimulationState topNetState = makeState(56.0f, 0.0f, 2.8f, 2.0f, 0.0f, 0.0f);
  const BallPredictionResult topNet = CalculateBallPrediction(topNetState, goalOptions);
  if (!topNet.events.net || !topNet.frame.touchesNet) return 7;

  goalOptions.ballIsInGoal = false;
  const BallPredictionResult outsideGoal = CalculateBallPrediction(sideNetState, goalOptions);
  if (outsideGoal.events.net || outsideGoal.frame.touchesNet) return 8;

  // All four post corners and both crossbar ends use the same upstream response.
  const float signs[2] = {-1.0f, 1.0f};
  for (float xSign : signs) {
    for (float ySign : signs) {
      const BallSimulationState postState =
          makeState(xSign * 55.0f, ySign * 3.7f, 1.5f);
      const BallPredictionResult post = CalculateBallPrediction(postState);
      if (!post.events.woodwork) return 9;
    }
    const BallSimulationState crossbarState =
        makeState(xSign * 55.0f, 0.0f, 2.5f);
    const BallPredictionResult crossbar = CalculateBallPrediction(crossbarState);
    if (!crossbar.events.woodwork) return 10;
  }

  BallPredictionOptions invalidStep;
  invalidStep.timeStepSeconds = 0.02f;
  if (!CalculateBallPrediction(state, invalidStep).frame.positions.empty()) return 11;

  BallPredictionOptions invalidHorizon;
  invalidHorizon.predictionHorizonMs = 3050;
  if (!CalculateBallPrediction(state, invalidHorizon).frame.positions.empty()) return 12;

  std::cout << "full ball prediction kernel geometry contract: PASS\n";
  return 0;
}
