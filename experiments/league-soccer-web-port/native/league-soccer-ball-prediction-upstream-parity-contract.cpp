#include "league-soccer-ball-prediction-upstream-reference.generated.hpp"

#include <cmath>
#include <iostream>

namespace {
bool near(float a, float b, float epsilon = 3e-5f) {
  return std::fabs(a - b) <= epsilon;
}

bool sameVector(const blunted::Vector3& a, const blunted::Vector3& b) {
  return near(a.elements[0], b.elements[0]) &&
         near(a.elements[1], b.elements[1]) &&
         near(a.elements[2], b.elements[2]);
}

bool sameQuaternion(const blunted::Quaternion& a, const blunted::Quaternion& b) {
  return near(a.elements[0], b.elements[0]) &&
         near(a.elements[1], b.elements[1]) &&
         near(a.elements[2], b.elements[2]) &&
         near(a.elements[3], b.elements[3]);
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

bool compare(const char* label, const BallSimulationState& state,
             const BallPredictionOptions& options = BallPredictionOptions()) {
  const BallPredictionResult extracted = CalculateBallPrediction(state, options);
  const BallPredictionResult upstream =
      CalculateUpstreamBallPredictionReference(state, options);
  if (extracted.frame.positions.size() != 300 ||
      upstream.frame.positions.size() != 300) {
    std::cerr << label << ": prediction sample count mismatch\n";
    return false;
  }
  for (std::size_t i = 0; i < 300; ++i) {
    if (!sameVector(extracted.frame.positions[i], upstream.frame.positions[i])) {
      std::cerr << label << ": position mismatch at sample " << i << '\n';
      return false;
    }
  }
  if (!sameVector(extracted.frame.firstSampleMomentum,
                  upstream.frame.firstSampleMomentum) ||
      !sameQuaternion(extracted.frame.firstSampleRotation,
                      upstream.frame.firstSampleRotation) ||
      !sameQuaternion(extracted.frame.firstSampleOrientation,
                      upstream.frame.firstSampleOrientation) ||
      extracted.frame.touchesNet != upstream.frame.touchesNet ||
      extracted.events.woodwork != upstream.events.woodwork ||
      extracted.events.net != upstream.events.net) {
    std::cerr << label << ": first-sample state or event mismatch\n";
    return false;
  }
  return true;
}
}  // namespace

int main() {
  BallSimulationState ground = makeState(0.0f, 0.0f, 0.11f, 8.0f, 1.5f, 0.0f);
  if (!compare("ground roll", ground)) return 1;

  BallSimulationState airborne = makeState(2.0f, -1.0f, 8.0f, 18.0f, 3.0f, 4.0f);
  if (!compare("airborne drag", airborne)) return 2;

  BallSimulationState windy = makeState(0.0f, 0.0f, 6.0f, 12.0f, 0.0f, 2.0f);
  windy.physics.wind.Set(2.0f, -1.0f, 0.0f);
  if (!compare("wind", windy)) return 3;

  BallSimulationState wet = makeState(0.0f, 0.0f, 0.11f, 10.0f, 0.5f, 0.0f);
  wet.physics.wetness = 1.0f;
  if (!compare("wet turf", wet)) return 4;

  BallSimulationState bounce = makeState(0.0f, 0.0f, 0.05f, 1.0f, 0.0f, -10.0f);
  if (!compare("bounce", bounce)) return 5;

  BallSimulationState spin = makeState(0.0f, 0.0f, 1.0f, 20.0f, 4.0f, 2.0f);
  spin.rotation.SetAngles(0.25f, -0.18f, 0.12f);
  if (!compare("spin and swerve", spin)) return 6;

  BallSimulationState post = makeState(55.0f, 3.7f, 1.5f);
  if (!compare("post", post)) return 7;

  BallSimulationState crossbar = makeState(55.0f, 0.0f, 2.5f);
  if (!compare("crossbar", crossbar)) return 8;

  BallPredictionOptions goal;
  goal.ballIsInGoal = true;
  BallSimulationState sideNet = makeState(56.0f, 4.2f, 1.5f, 2.0f, 1.0f, 0.0f);
  if (!compare("side net", sideNet, goal)) return 9;

  BallSimulationState rearNet = makeState(58.0f, 0.0f, 1.5f, 2.0f, 0.0f, 0.0f);
  if (!compare("rear net", rearNet, goal)) return 10;

  BallSimulationState topNet = makeState(56.0f, 0.0f, 2.8f, 2.0f, 0.0f, 0.0f);
  if (!compare("top net", topNet, goal)) return 11;

  std::cout << "full upstream Ball::CalculatePrediction parity: PASS (11 scenarios, 300 samples each)\n";
  return 0;
}
