#!/usr/bin/env python3
"""Extract a host-independent reference from pinned upstream Ball::CalculatePrediction()."""
from pathlib import Path
import re
import sys

source_path = Path(sys.argv[1])
output_path = Path(sys.argv[2])
source = source_path.read_text(encoding="utf-8")
signature = "BallSpatialInfo Ball::CalculatePrediction()"
start = source.find(signature)
if start < 0:
    raise SystemExit("pinned upstream Ball::CalculatePrediction() signature not found")
open_brace = source.find("{", start)
if open_brace < 0:
    raise SystemExit("prediction function opening brace not found")

depth = 0
end = None
for index in range(open_brace, len(source)):
    if source[index] == "{":
        depth += 1
    elif source[index] == "}":
        depth -= 1
        if depth == 0:
            end = index
            break
if end is None:
    raise SystemExit("prediction function closing brace not found")
body = source[open_brace + 1:end]

def remove_block(text: str, marker: str) -> str:
    pos = text.find(marker)
    if pos < 0:
        raise SystemExit(f"expected upstream block not found: {marker}")
    brace = text.find("{", pos)
    depth = 0
    close = None
    for i in range(brace, len(text)):
        if text[i] == "{":
            depth += 1
        elif text[i] == "}":
            depth -= 1
            if depth == 0:
                close = i
                break
    if close is None:
        raise SystemExit(f"unterminated upstream block: {marker}")
    return text[:pos] + text[close + 1:]

# Replace only the presentation side effects; preserve the upstream collision decision.
body = body.replace(
    "      if (woodwork) {",
    "      if (woodwork) { result.events.woodwork = true;"
)
body = remove_block(body, "      if (woodwork) { result.events.woodwork = true;")
# The removed block was the sound, excitement and controller-rumble adapter.
body = body.replace(
    "BallPhysicsConfig physicsConfig;\n"
    "  physicsConfig.bounce = bounce;\n"
    "  physicsConfig.linearBounce = linearBounce;\n"
    "  physicsConfig.drag = drag;\n"
    "  physicsConfig.friction = friction;\n"
    "  physicsConfig.linearFriction = linearFriction;\n"
    "  physicsConfig.gravity = gravity;\n"
    "  physicsConfig.grassHeight = grassHeight;\n"
    "  physicsConfig.wind = weatherWind;\n"
    "  physicsConfig.wetness = weatherWetness;",
    "BallPhysicsConfig physicsConfig = state.physics;"
)
body = body.replace("  ballTouchesNet = false;", "  result.frame.touchesNet = false;")
body = body.replace("ballTouchesNet = true;", "result.frame.touchesNet = true;")
body = body.replace("match->IsBallInGoal()", "options.ballIsInGoal")
body = body.replace("predictions[0]", "result.frame.positions[0]")
body = body.replace("predictions[predictTime_ms / 10]", "result.frame.positions[predictTime_ms / 10]")
body = body.replace("ballPredictionSize_ms", "options.predictionHorizonMs")
body = body.replace("newMomentum = momentumPredict;\n      newRotation_ms = rotationPredict_ms;\n      orientPrediction = nextOrientation;",
                    "result.frame.firstSampleMomentum = momentumPredict;\n"
                    "      result.frame.firstSampleRotation = rotationPredict_ms;\n"
                    "      result.frame.firstSampleOrientation = nextOrientation;")
body = body.replace("  Vector3 newMomentum;\n  Quaternion newRotation_ms;\n", "")
body = body.replace("  return BallSpatialInfo(newMomentum, newRotation_ms);",
                    "  result.events.net = result.frame.touchesNet;\n  return result;")

for old, new in [
    ("pitchHalfW", "g.pitchHalfLength"),
    ("goalDepth", "g.goalDepth"),
    ("goalHeight", "g.goalHeight"),
    ("goalHalfWidth", "g.goalHalfWidth"),
]:
    body = re.sub(r"\b" + old + r"\b", new, body)

required = [
    "BallPhysicsConfig physicsConfig = state.physics;",
    "options.ballIsInGoal",
    "result.frame.positions[predictTime_ms / 10]",
    "result.frame.firstSampleMomentum = momentumPredict;",
    "result.events.woodwork = true;",
    "result.events.net = result.frame.touchesNet;",
]
for token in required:
    if token not in body:
        raise SystemExit(f"reference extraction did not produce required token: {token}")
if "match->" in body or "goalpostsound" in body or "predictions[" in body:
    raise SystemExit("host-owned dependency remained in extracted reference")

header = """// Generated from pinned upstream src/onthepitch/ball.cpp by
// upstream-patches/extract-ball-prediction-reference.py. Do not edit by hand.
#pragma once
#include "league-soccer-ball-prediction-kernel.hpp"

inline BallPredictionResult CalculateUpstreamBallPredictionReference(
    const BallSimulationState& state,
    const BallPredictionOptions& options = BallPredictionOptions()) {
  using namespace blunted;
  const auto& g = options.geometry;
  BallPredictionResult result;
  result.frame.positions.resize(options.predictionHorizonMs / 10);
  Vector3 positionBuffer = state.position;
  Quaternion orientationBuffer = state.orientation;
  Vector3 momentum = state.momentum;
  Quaternion rotation_ms = state.rotation;
"""
header += body
header += "\n}\n"
output_path.parent.mkdir(parents=True, exist_ok=True)
output_path.write_text(header, encoding="utf-8")
print(f"extracted pinned upstream prediction reference: {output_path}")
