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

def matching_brace(text: str, open_index: int) -> int:
    depth = 0
    state = "code"
    i = open_index
    while i < len(text):
        ch = text[i]
        nxt = text[i + 1] if i + 1 < len(text) else ""
        if state == "code":
            if ch == "/" and nxt == "/":
                state = "line"
                i += 2
                continue
            if ch == "/" and nxt == "*":
                state = "block"
                i += 2
                continue
            if ch == '"':
                state = "string"
            elif ch == "'":
                state = "char"
            elif ch == "{":
                depth += 1
            elif ch == "}":
                depth -= 1
                if depth == 0:
                    return i
        elif state == "line":
            if ch == "\n":
                state = "code"
        elif state == "block":
            if ch == "*" and nxt == "/":
                state = "code"
                i += 2
                continue
        elif state in ("string", "char"):
            if ch == "\\":
                i += 2
                continue
            if (state == "string" and ch == '"') or (state == "char" and ch == "'"):
                state = "code"
        i += 1
    raise SystemExit("unbalanced C++ braces in upstream source")

end = matching_brace(source, open_brace)
body = source[open_brace + 1:end]

def remove_block(text: str, marker: str) -> str:
    pos = text.find(marker)
    if pos < 0:
        raise SystemExit(f"expected upstream block not found: {marker}")
    brace = text.find("{", pos)
    if brace < 0:
        raise SystemExit(f"opening brace not found for upstream block: {marker}")
    close = matching_brace(text, brace)
    return text[:pos] + "      if (woodwork) result.events.woodwork = true;" + text[close + 1:]

# Replace only the presentation side effects; preserve the upstream collision decision.
# Keep upstream woodwork collision response intact; strip only presentation side effects.
body = body.replace("      if (woodwork) {", "      if (woodwork) { result.events.woodwork = true;")
body = re.sub(r"\s*goalpostsound->SetPosition\(nextPos\);\s*goalpostsound->SetGain\(.*?;\s*goalpostsound->Poke\(e_SystemType_Audio\);", "", body, flags=re.S)
body = re.sub(r"\s*match->AddExcitementBoost\(.*?;\s*", "\n", body, flags=re.S)
body = re.sub(r"\s*const float rumbleIntensity = .*?;\s*match->RumblePlayingPads\(.*?;\s*", "\n", body, flags=re.S)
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
code_only = re.sub(r"/\*.*?\*/|//[^\n]*", "", body, flags=re.S)
unresolved = [token for token in ("match->", "goalpostsound", "predictions[") if token in code_only]
if unresolved:
    excerpts = [line.strip() for line in code_only.splitlines() if any(token in line for token in unresolved)]
    raise SystemExit("host-owned dependency remained in extracted reference: " + " | ".join(excerpts))

header = """// Generated from pinned upstream src/onthepitch/ball.cpp by
// upstream-patches/extract-ball-prediction-reference.py. Do not edit by hand.
#pragma once
#include "league-soccer-ball-prediction-kernel.hpp"

inline BallPredictionResult CalculateUpstreamBallPredictionReference(
    const BallSimulationState& state,
    const BallPredictionOptions& options = BallPredictionOptions()) {
  using namespace blunted;
  const auto& g = options.geometry;
  const float grassHeight = state.physics.grassHeight;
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
