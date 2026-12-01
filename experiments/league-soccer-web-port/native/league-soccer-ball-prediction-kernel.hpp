#pragma once

#include "league-soccer-ball-simulation-state.hpp"
#include "gamedefines.hpp"
#include "base/math/bluntmath.hpp"

#include <cmath>
#include <cstddef>
#include <vector>

// Pure extraction of Ball::CalculatePrediction() from the pinned upstream
// League-Soccer revision. Match/render/audio ownership is represented by inputs
// and output event flags; no presentation side effects occur here.
struct BallPredictionGeometry {
  float pitchHalfLength = 55.0f;
  float goalDepth = 2.55f;
  float goalHeight = 2.5f;
  float goalHalfWidth = 3.7f;
  float postRadius = 0.07f;
};

struct BallPredictionOptions {
  bool ballIsInGoal = false;  // exact Match::IsBallInGoal() snapshot
  float timeStepSeconds = 0.01f;
  std::size_t predictionHorizonMs = 3000;
  BallPredictionGeometry geometry;
};

struct BallPredictionEvents {
  bool woodwork = false;
  bool net = false;
};

struct BallPredictionResult {
  BallPredictionFrame frame;
  BallPredictionEvents events;
};

inline BallPredictionResult CalculateBallPrediction(
    const BallSimulationState& state,
    const BallPredictionOptions& options = BallPredictionOptions()) {
  using blunted::Quaternion;
  using blunted::Vector3;
  using blunted::clamp;
  using blunted::pi;

  BallPredictionResult result;
  const float timeStep = options.timeStepSeconds;
  if (!(timeStep > 0.0f) || std::fabs(timeStep - 0.01f) > 1e-7f ||
      options.predictionHorizonMs < 20 || options.predictionHorizonMs % 10 != 0) {
    return result;
  }

  const auto& g = options.geometry;
  const auto& physicsConfig = state.physics;
  Vector3 nextPos = state.position;
  Quaternion nextOrientation = state.orientation;
  Vector3 momentumPredict = state.momentum;
  Quaternion rotationPredict_ms = state.rotation;

  const std::size_t sampleCount = options.predictionHorizonMs / 10;
  result.frame.positions.resize(sampleCount);
  result.frame.positions[0] = nextPos;

  bool firstTime = true;
  bool touchesNet = false;
  const float netAbsorbInv = std::pow(0.95f, timeStep * 100.0f);
  const float powFactor = 2.6f;
  const float powerFac = 1.8f;
  const float postAbsorbInv = 0.8f;
  const float ballRadius = physicsConfig.ballRadius;

  for (std::size_t predictTimeMs = 10; predictTimeMs < options.predictionHorizonMs;
       predictTimeMs += 10) {
    BallPhysicsState physicsState{nextPos, momentumPredict};
    const BallGroundInteraction groundInteraction =
        ApplyBallMotionForces(physicsState, physicsConfig, timeStep);
    nextPos = physicsState.position;
    momentumPredict = physicsState.momentum;

    const float frictionFactor = groundInteraction.frictionFactor;
    const float grassInfluenceBias = groundInteraction.grassInfluenceBias;

    // Woodwork: upstream checks only the first 10 ms prediction sample.
    if (firstTime) {
      bool woodwork = false;

      // Four posts.
      if (nextPos.coords[2] < g.goalHeight + ballRadius + g.postRadius &&
          (nextPos.Get2D().GetAbsolute() -
           Vector3(g.pitchHalfLength, g.goalHalfWidth, 0)).GetLength() <
              ballRadius + g.postRadius) {
        Vector3 normal;
        if (nextPos.coords[0] < 0) {
          if (nextPos.coords[1] < 0) {
            normal = (nextPos.Get2D() -
                      Vector3(-g.pitchHalfLength, -g.goalHalfWidth, 0))
                         .GetNormalized(Vector3(1, 0, 0));
            const float z = nextPos.coords[2];
            nextPos = Vector3(-g.pitchHalfLength, -g.goalHalfWidth, 0) *
                          1.0f + normal * (g.postRadius + ballRadius);
            nextPos.coords[2] = z;
            woodwork = true;
          } else {
            normal = (nextPos.Get2D() -
                      Vector3(-g.pitchHalfLength, g.goalHalfWidth, 0))
                         .GetNormalized(Vector3(1, 0, 0));
            const float z = nextPos.coords[2];
            nextPos = Vector3(-g.pitchHalfLength, g.goalHalfWidth, 0) +
                      normal * (g.postRadius + ballRadius);
            nextPos.coords[2] = z;
            woodwork = true;
          }
        } else if (nextPos.coords[1] < 0) {
          normal = (nextPos.Get2D() -
                    Vector3(g.pitchHalfLength, -g.goalHalfWidth, 0))
                       .GetNormalized(Vector3(-1, 0, 0));
          const float z = nextPos.coords[2];
          nextPos = Vector3(g.pitchHalfLength, -g.goalHalfWidth, 0) +
                    normal * (g.postRadius + ballRadius);
          nextPos.coords[2] = z;
          woodwork = true;
        } else {
          normal = (nextPos.Get2D() -
                    Vector3(g.pitchHalfLength, g.goalHalfWidth, 0))
                       .GetNormalized(Vector3(-1, 0, 0));
          const float z = nextPos.coords[2];
          nextPos = Vector3(g.pitchHalfLength, g.goalHalfWidth, 0) +
                    normal * (g.postRadius + ballRadius);
          nextPos.coords[2] = z;
          woodwork = true;
        }

        momentumPredict =
            (momentumPredict.Get2D().GetNormalized(normal) + normal * 1.1f)
                    .GetNormalized() *
                momentumPredict.Get2D().GetLength() * postAbsorbInv +
            Vector3(0, 0, 1) * momentumPredict.coords[2];
      }

      // Crossbar collision.
      const Vector3 nextPosXZ = nextPos * Vector3(1, 0, 1);
      if ((nextPosXZ.GetAbsolute() - Vector3(g.pitchHalfLength, 0, g.goalHeight))
                  .GetLength() < ballRadius + g.postRadius &&
          std::fabs(nextPos.coords[1]) < g.goalHalfWidth + ballRadius + g.postRadius) {
        Vector3 normal;
        if (nextPos.coords[0] < 0) {
          normal = (nextPosXZ - Vector3(-g.pitchHalfLength, 0, g.goalHeight))
                       .GetNormalized(Vector3(0, 0, 1));
          const float y = nextPos.coords[1];
          nextPos = Vector3(-g.pitchHalfLength, 0, g.goalHeight) +
                    normal * (g.postRadius + ballRadius);
          nextPos.coords[1] = y;
          woodwork = true;
        } else {
          normal = (nextPosXZ - Vector3(g.pitchHalfLength, 0, g.goalHeight))
                       .GetNormalized(Vector3(0, 0, -1));
          const float y = nextPos.coords[1];
          nextPos = Vector3(g.pitchHalfLength, 0, g.goalHeight) +
                    normal * (g.postRadius + ballRadius);
          nextPos.coords[1] = y;
          woodwork = true;
        }

        const Vector3 momentumPredictXZ = momentumPredict * Vector3(1, 0, 1);
        momentumPredict =
            (momentumPredictXZ.GetNormalized(normal) + normal * 1.1f)
                    .GetNormalized() *
                momentumPredictXZ.GetLength() * postAbsorbInv +
            Vector3(0, 1, 0) * momentumPredict.coords[1];
      }
      result.events.woodwork = woodwork;
    }

    // Net response is also first-sample-only and uses Match's existing goal flag.
    if (predictTimeMs <= 10) {
      const bool inGoal = options.ballIsInGoal;
      const int inGoalSign = inGoal ? 1 : -1;
      const bool behindBackline = std::fabs(nextPos.coords[0]) > g.pitchHalfLength + 0.11f;
      const bool beforeGoalBack =
          std::fabs(nextPos.coords[0]) < g.pitchHalfLength + g.goalDepth - 0.11f;
      const bool belowGoalHeight = nextPos.coords[2] < g.goalHeight + 0.11f;
      const bool betweenGoalWidth = std::fabs(nextPos.coords[1]) < g.goalHalfWidth - 0.11f;

      if (inGoal && !betweenGoalWidth && behindBackline) {
        float netDist = clamp(std::fabs(std::fabs(nextPos.coords[1]) - g.goalHalfWidth), 0, 1);
        const float power = std::pow(netDist, powFactor) *
                            -static_cast<float>(blunted::signSide(nextPos.coords[1])) *
                            inGoalSign;
        const float woodworkTensionBiasInv =
            clamp((std::fabs(momentumPredict.coords[0]) - g.pitchHalfLength) * 2.0f, 0, 1);
        const float adaptedPowerFac = powerFac + (1.0f - woodworkTensionBiasInv) * 3.0f;
        momentumPredict.coords[1] =
            momentumPredict.coords[1] * netAbsorbInv + power * adaptedPowerFac * (100 * timeStep);
        touchesNet = true;
      }

      if (inGoal && !beforeGoalBack && behindBackline) {
        float netDist = clamp(
            std::fabs(std::fabs(nextPos.coords[0]) - (g.pitchHalfLength + g.goalDepth)), 0, 1);
        const float power = std::pow(netDist, powFactor) *
                            -static_cast<float>(blunted::signSide(nextPos.coords[0])) *
                            inGoalSign;
        momentumPredict.coords[0] =
            momentumPredict.coords[0] * netAbsorbInv + power * powerFac * (100 * timeStep);
        touchesNet = true;
      }

      if (inGoal && !belowGoalHeight && behindBackline) {
        float netDist = clamp(std::fabs(std::fabs(nextPos.coords[2]) - g.goalHeight), 0, 1);
        const float power = std::pow(netDist, powFactor) * -inGoalSign;
        const float woodworkTensionBiasInv =
            clamp((std::fabs(momentumPredict.coords[0]) - g.pitchHalfLength) * 2.0f, 0, 1);
        const float adaptedPowerFac = powerFac + (1.0f - woodworkTensionBiasInv) * 3.0f;
        momentumPredict.coords[2] =
            momentumPredict.coords[2] * netAbsorbInv + power * adaptedPowerFac * (100 * timeStep);
        touchesNet = true;
      }
    }

    // Ground-induced spin and spin-to-horizontal-momentum coupling.
    if (nextPos.coords[2] < 0.11f + physicsConfig.grassHeight) {
      const float radius = 0.11f;
      const float xR = momentumPredict.coords[1] / radius;
      const float yR = momentumPredict.coords[0] / radius;
      Quaternion rotX;
      rotX.SetAngleAxis(clamp(xR * 0.001f, -pi * 0.49f, pi * 0.49f), Vector3(-1, 0, 0));
      Quaternion rotY;
      rotY.SetAngleAxis(clamp(yR * 0.001f, -pi * 0.49f, pi * 0.49f), Vector3(0, 1, 0));
      const Quaternion groundRot = rotX * rotY;

      Quaternion oldToNewRotation =
          rotationPredict_ms.GetRotationTo(groundRot).GetNormalized();
      const float rotationChangePerSecond =
          std::fabs(oldToNewRotation.GetRotationAngle(Quaternion(0, 0, 0, 1))) * 1000.0f;
      float maxRotationChangePerSecond = 1.0f * pi * grassInfluenceBias;
      if (frictionFactor > 0.0f) maxRotationChangePerSecond += 4.0f * pi;
      volatile float factor = 1.0f;
      if (rotationChangePerSecond > maxRotationChangePerSecond)
        factor = maxRotationChangePerSecond / rotationChangePerSecond;
      if (factor < 1.0f) oldToNewRotation = oldToNewRotation.GetRotationMultipliedBy(factor);
      const Quaternion newRotationPredict_ms = oldToNewRotation * rotationPredict_ms;

      blunted::radian x, y, z;
      rotationPredict_ms.GetAngles(x, y, z);
      x = -x;
      Vector3 ballRotationMomentum;
      ballRotationMomentum.coords[0] = y * radius * 1000.0f;
      ballRotationMomentum.coords[1] = x * radius * 1000.0f;
      float rotBias = 0.01f * grassInfluenceBias;
      if (frictionFactor > 0.0f) rotBias += 0.5f * frictionFactor;
      rotBias = clamp(rotBias, 0.0f, 1.0f);
      momentumPredict.coords[0] =
          momentumPredict.coords[0] * (1.0f - rotBias) +
          ballRotationMomentum.coords[0] * rotBias;
      momentumPredict.coords[1] =
          momentumPredict.coords[1] * (1.0f - rotBias) +
          ballRotationMomentum.coords[1] * rotBias;
      rotationPredict_ms = newRotationPredict_ms;
    }

    // Magnus / swerve.
    Vector3 rotVec;
    rotationPredict_ms.GetAngles(rotVec.coords[0], rotVec.coords[1], rotVec.coords[2]);
    rotVec *= 10.0f;
    float swerveAmount = blunted::NormalizedClamp(momentumPredict.GetLength(), 0.0f, 70.0f);
    swerveAmount = std::pow(std::sin(swerveAmount * pi * 0.94f), 2.6f);
    const Vector3 adaptedMomentumPredict =
        momentumPredict.GetNormalized(0) * swerveAmount * 30.0f;
    const Vector3 swerve = adaptedMomentumPredict.GetCrossProduct(-rotVec);
    momentumPredict += swerve * timeStep;

    // Advance predicted position and orientation in upstream order.
    nextPos += momentumPredict * timeStep;
    Vector3 rotationVector;
    rotationPredict_ms.GetAngles(rotationVector.coords[0], rotationVector.coords[1],
                                 rotationVector.coords[2]);
    rotationVector *= timeStep / 0.001f;
    Quaternion rotationPredictTimeStepped;
    rotationPredictTimeStepped.SetAngles(rotationVector.coords[0], rotationVector.coords[1],
                                         rotationVector.coords[2]);
    nextOrientation = rotationPredictTimeStepped * nextOrientation;

    result.frame.positions[predictTimeMs / 10] = nextPos;
    if (predictTimeMs == 10) {
      result.frame.firstSampleMomentum = momentumPredict;
      result.frame.firstSampleRotation = rotationPredict_ms;
      result.frame.firstSampleOrientation = nextOrientation;
    }
    firstTime = false;
  }

  result.frame.touchesNet = touchesNet;
  result.events.net = touchesNet;
  return result;
}
