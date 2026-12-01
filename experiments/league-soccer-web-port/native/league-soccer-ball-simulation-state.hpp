#pragma once

#include "onthepitch/ballphysics.hpp"
#include "base/math/quaternion.hpp"

#include <cstddef>
#include <deque>
#include <vector>

// Data-only state for the upstream Ball simulation. Scene nodes, geometry,
// sounds, temporal render buffers and Match ownership intentionally stay out.
struct BallSimulationState {
  blunted::Vector3 position;
  blunted::Vector3 momentum;
  blunted::Quaternion rotation;
  blunted::Quaternion orientation;

  std::vector<blunted::Vector3> predictions;
  blunted::Quaternion firstSampleOrientation;
  std::deque<blunted::Vector3> positionHistory;

  blunted::Vector3 previousMomentum;
  blunted::Vector3 previousPosition;

  BallPhysicsConfig physics;
  bool touchesNet = false;
};

struct BallPredictionFrame {
  // Includes sample zero (the current position); sample one is the 10 ms
  // state committed by the original Ball::Process().
  std::vector<blunted::Vector3> positions;
  blunted::Vector3 firstSampleMomentum;
  blunted::Quaternion firstSampleRotation;
  blunted::Quaternion firstSampleOrientation;
  bool touchesNet = false;
};

inline void ResetBallSimulationState(BallSimulationState& state,
                                     const blunted::Vector3& focusPosition,
                                     std::size_t predictionSampleCount,
                                     std::size_t historyCapacity) {
  const blunted::Vector3 initialPosition =
      focusPosition + blunted::Vector3(0, 0, state.physics.ballRadius);
  state.position = initialPosition;
  state.momentum = blunted::Vector3(0);
  state.rotation = blunted::Quaternion(0, 0, 0, 1);
  state.orientation = blunted::Quaternion(0, 0, 0, 1);
  state.firstSampleOrientation = blunted::Quaternion(0, 0, 0, 1);
  state.predictions.assign(predictionSampleCount, initialPosition);
  state.positionHistory.clear();
  state.previousMomentum = state.momentum;
  state.previousPosition = initialPosition;
  state.touchesNet = false;
  (void)historyCapacity;  // Capacity is applied when committing a simulation tick.
}

inline bool CommitBallPrediction(BallSimulationState& state,
                                 const BallPredictionFrame& frame,
                                 std::size_t historyCapacity) {
  if (frame.positions.size() < 2 || state.predictions.size() != frame.positions.size()) {
    return false;
  }

  state.predictions = frame.positions;
  state.momentum = frame.firstSampleMomentum;
  state.rotation = frame.firstSampleRotation;
  state.position = frame.positions[1];
  state.orientation = frame.firstSampleOrientation;
  state.firstSampleOrientation = frame.firstSampleOrientation;
  state.touchesNet = frame.touchesNet;

  state.positionHistory.push_back(state.position);
  while (state.positionHistory.size() > historyCapacity) {
    state.positionHistory.pop_front();
  }

  state.previousMomentum = state.momentum;
  state.previousPosition = state.position;
  return true;
}
