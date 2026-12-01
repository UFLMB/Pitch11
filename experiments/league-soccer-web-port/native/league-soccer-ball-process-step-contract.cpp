#include "league-soccer-ball-process-step.hpp"

#include <cmath>

namespace {
bool near(float a, float b, float epsilon = 1e-6f) {
  return std::fabs(a - b) <= epsilon;
}
bool same(const blunted::Vector3& a, const blunted::Vector3& b) {
  return near(a.coords[0], b.coords[0]) &&
         near(a.coords[1], b.coords[1]) &&
         near(a.coords[2], b.coords[2]);
}
bool sameState(const BallSimulationState& a, const BallSimulationState& b) {
  if (!same(a.position, b.position) || !same(a.momentum, b.momentum) ||
      !same(a.previousPosition, b.previousPosition) ||
      !same(a.previousMomentum, b.previousMomentum) ||
      a.predictions.size() != b.predictions.size() ||
      a.positionHistory.size() != b.positionHistory.size() ||
      a.touchesNet != b.touchesNet) return false;
  for (std::size_t i = 0; i < a.predictions.size(); ++i)
    if (!same(a.predictions[i], b.predictions[i])) return false;
  auto ai = a.positionHistory.begin();
  auto bi = b.positionHistory.begin();
  for (; ai != a.positionHistory.end(); ++ai, ++bi)
    if (!same(*ai, *bi)) return false;
  return true;
}
}

int main() {
  BallSimulationState wrapped;
  ResetBallSimulationState(wrapped, blunted::Vector3(0, 0, 0), 300);
  wrapped.momentum = blunted::Vector3(12.0f, 1.5f, 2.0f);

  BallSimulationState reference = wrapped;
  BallPredictionOptions options;
  options.predictionHorizonMs = 3000;

  // Reference the exact two operations that Ball::Process performs after
  // CalculatePrediction: take sample 1 and commit the first-sample state.
  const BallPredictionResult prediction = CalculateBallPrediction(reference, options);
  if (prediction.frame.positions.size() != 300) return 1;
  if (!CommitBallPrediction(reference, prediction.frame, 3)) return 2;

  const auto step = ProcessBallSimulationTick(wrapped, options, 3);
  if (!step.committed || step.events.woodwork != prediction.events.woodwork ||
      step.events.net != prediction.events.net) return 3;
  if (!sameState(wrapped, reference)) return 4;
  if (!same(wrapped.position, prediction.frame.positions[1])) return 5;
  if (wrapped.positionHistory.size() != 1) return 6;

  // Repeated steps preserve upstream history truncation semantics.
  for (int i = 0; i < 5; ++i) {
    const auto repeated = ProcessBallSimulationTick(wrapped, options, 3);
    if (!repeated.committed) return 7;
  }
  if (wrapped.positionHistory.size() != 3) return 8;

  // Invalid prediction options must not partially mutate live simulation state.
  const BallSimulationState before = wrapped;
  BallPredictionOptions invalid = options;
  invalid.timeStepSeconds = 0.02f;
  const auto rejected = ProcessBallSimulationTick(wrapped, invalid, 3);
  if (rejected.committed || !sameState(wrapped, before)) return 9;

  return 0;
}
