#include "league-soccer-ball-simulation-state.hpp"

#include <cmath>
#include <iostream>

namespace {
bool near(float a, float b, float epsilon = 1e-5f) {
  return std::fabs(a - b) <= epsilon;
}
bool same(const blunted::Vector3& a, const blunted::Vector3& b) {
  return near(a.coords[0], b.coords[0]) &&
         near(a.coords[1], b.coords[1]) &&
         near(a.coords[2], b.coords[2]);
}
}

int main() {
  BallSimulationState state;
  if (!near(state.physics.bounce, 0.62f) ||
      !near(state.physics.linearBounce, 0.06f) ||
      !near(state.physics.drag, 0.015f) ||
      !near(state.physics.friction, 0.04f) ||
      !near(state.physics.linearFriction, 1.38f) ||
      !near(state.physics.gravity, -9.81f) ||
      !near(state.physics.grassHeight, 0.025f) ||
      !near(state.physics.ballRadius, 0.11f) ||
      !near(state.physics.wetness, 0.0f)) return 8;

  ResetBallSimulationState(state, blunted::Vector3(2, 3, 0), 4);

  if (state.predictions.size() != 4 ||
      !same(state.position, blunted::Vector3(2, 3, 0.11f)) ||
      !same(state.momentum, blunted::Vector3(0)) ||
      !same(state.previousPosition, state.position) ||
      state.touchesNet || !state.positionHistory.empty()) return 1;

  BallPredictionFrame frame;
  frame.positions = {
      blunted::Vector3(2, 3, 0.11f),
      blunted::Vector3(2.1f, 3, 0.11f),
      blunted::Vector3(2.2f, 3, 0.11f),
      blunted::Vector3(2.3f, 3, 0.11f)};
  frame.firstSampleMomentum = blunted::Vector3(10, 0, 0);
  frame.firstSampleRotation = blunted::Quaternion(0, 0, 0, 1);
  frame.firstSampleOrientation = blunted::Quaternion(0, 0, 0, 1);
  frame.touchesNet = true;

  if (!CommitBallPrediction(state, frame, 2)) return 2;
  if (!same(state.position, frame.positions[1]) ||
      !same(state.momentum, frame.firstSampleMomentum) ||
      !same(state.previousPosition, state.position) ||
      !same(state.previousMomentum, state.momentum) ||
      !state.touchesNet || state.positionHistory.size() != 1) return 3;

  frame.positions[1] = blunted::Vector3(2.4f, 3, 0.11f);
  if (!CommitBallPrediction(state, frame, 2)) return 4;
  frame.positions[1] = blunted::Vector3(2.5f, 3, 0.11f);
  if (!CommitBallPrediction(state, frame, 2)) return 5;
  if (state.positionHistory.size() != 2 ||
      !same(state.positionHistory.front(), blunted::Vector3(2.4f, 3, 0.11f)) ||
      !same(state.positionHistory.back(), blunted::Vector3(2.5f, 3, 0.11f))) return 6;

  BallPredictionFrame invalid;
  invalid.positions = {blunted::Vector3(0)};
  if (CommitBallPrediction(state, invalid, 2)) return 7;

  std::cout << "ball simulation state contract: PASS\n";
  return 0;
}
