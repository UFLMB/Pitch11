#pragma once

#include "league-soccer-ball-prediction-kernel.hpp"

// Scene-independent extraction of the state-transition portion of upstream
// Ball::Process(). The prediction kernel preserves CalculatePrediction()
// ordering; this wrapper preserves the subsequent Process() commit order.
struct BallProcessStepResult {
  bool committed = false;
  BallPredictionEvents events;
};

inline BallProcessStepResult ProcessBallSimulationTick(
    BallSimulationState& state,
    const BallPredictionOptions& options = BallPredictionOptions(),
    std::size_t historyCapacity = 200) {
  BallProcessStepResult result;
  const BallPredictionResult prediction = CalculateBallPrediction(state, options);
  if (prediction.frame.positions.size() < 2 ||
      prediction.frame.positions.size() != state.predictions.size()) {
    return result;
  }

  if (!CommitBallPrediction(state, prediction.frame, historyCapacity)) {
    return result;
  }

  result.committed = true;
  result.events = prediction.events;
  return result;
}
