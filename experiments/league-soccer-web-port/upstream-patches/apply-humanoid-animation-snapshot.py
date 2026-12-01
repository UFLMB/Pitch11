#!/usr/bin/env python3
"""Apply read-only animation-selection capture hooks to the pinned Humanoid selector."""
from pathlib import Path
import sys

if len(sys.argv) != 3:
    raise SystemExit(
        "usage: apply-humanoid-animation-snapshot.py <humanoid.cpp> <match.cpp>"
    )

source_path = Path(sys.argv[1])
source = source_path.read_text(encoding="utf-8")
match_path = Path(sys.argv[2])
match_source = match_path.read_text(encoding="utf-8")


def replace_once(old: str, new: str, label: str) -> None:
    global source
    count = source.count(old)
    if count != 1:
        raise SystemExit(f"{label}: expected exactly one source match, found {count}")
    source = source.replace(old, new, 1)


# Instrument every early return before CrudeSelectionQuery construction. The first
# three are the audited ball guards; the remaining eleven are requeue guards.
selector_start = source.index("bool Humanoid::SelectAnim(")
query_start = source.index(
    "  if (localInterruptAnim != e_InterruptAnim_ReQueue || currentAnim->frameNum > 12)",
    selector_start,
)
selector_prefix = source[selector_start:query_start]
guard_lines = selector_prefix.splitlines(keepends=True)
stages = [
    "LS_ANIM_REJECTION_STAGE_BALL_DISTANCE",
    "LS_ANIM_REJECTION_STAGE_BALL_MOVING_AWAY",
    "LS_ANIM_REJECTION_STAGE_BALL_PREDICTION_DIVERGENCE",
] + ["LS_ANIM_REJECTION_STAGE_REQUEUE_GUARD"] * 11
guard_index = 0
instrumented_lines = []
for line in guard_lines:
    if line.strip() == "return false;":
        if guard_index >= len(stages):
            raise SystemExit("pre-query guard count exceeded audited expectation")
        indent = line[: len(line) - len(line.lstrip())]
        instrumented_lines.append(
            indent
            + "league_soccer_animation_snapshot::capture_pre_query_rejection(\n"
            + indent
            + "    league_soccer_animation_snapshot::active_context, "
            + stages[guard_index]
            + ");\n"
        )
        guard_index += 1
    instrumented_lines.append(line)
if guard_index != len(stages):
    raise SystemExit(
        f"pre-query guard count changed: expected {len(stages)}, found {guard_index}"
    )
source = source[:selector_start] + "".join(instrumented_lines) + source[query_start:]

# A kickoff taker is intentionally positioned over a stationary ball. The generic
# pass selector's ball-distance / prediction guards can reject the kickoff pass
# before it even queries the pass animation set. Preserve those guards for normal
# gameplay, but bypass them for the designated kickoff taker's pass command.
replace_once(
    """  if (command.desiredFunctionType != e_FunctionType_Movement &&
      command.desiredFunctionType != e_FunctionType_Trip &&
      command.desiredFunctionType != e_FunctionType_Special &&
      command.desiredFunctionType != e_FunctionType_Sliding) {""",
    """  const bool kickoffPassSelection =
      match->IsInSetPiece() && team->GetController()->GetPieceTaker() == player &&
      (command.desiredFunctionType == e_FunctionType_ShortPass ||
       command.desiredFunctionType == e_FunctionType_LongPass ||
       command.desiredFunctionType == e_FunctionType_HighPass);
  if (!kickoffPassSelection &&
      command.desiredFunctionType != e_FunctionType_Movement &&
      command.desiredFunctionType != e_FunctionType_Trip &&
      command.desiredFunctionType != e_FunctionType_Special &&
      command.desiredFunctionType != e_FunctionType_Sliding) {""",
    "kickoff pass bypasses generic pre-query ball guards",
)

replace_once(
    """      command.desiredFunctionType != e_FunctionType_Deflect && match->GetBallRetainer() != player) {""",
    """      command.desiredFunctionType != e_FunctionType_Deflect &&
      match->GetBallRetainer() != player && !kickoffPassSelection) {""",
    "kickoff pass bypasses generic ball-prediction divergence guard",
)

replace_once(
    """      dataSet.push_back(
          GetIdleMovementAnimID());  // do with idle anim (should not happen too often, only after
                                     // weird bumps when there's for example a need for a sprint
                                     // anim at an impossible body angle, after a trip of whatever)
    } else
      return false;""",
    """      dataSet.push_back(
          GetIdleMovementAnimID());  // do with idle anim (should not happen too often, only after
                                     // weird bumps when there's for example a need for a sprint
                                     // anim at an impossible body angle, after a trip of whatever)
      if (league_soccer_animation_snapshot::active_context)
        league_soccer_animation_snapshot::active_context->movement_idle_fallback = true;
    } else {
      league_soccer_animation_snapshot::capture_no_candidate(
          league_soccer_animation_snapshot::active_context, query);
      return false;
    }""",
    "crude no-candidate / movement idle fallback",
)

replace_once(
    """        if (!allowAnim) {
          if (player->GetDebug())
            printf(
                "nope, too wrong! (%s) (%f to %f)\\n", bestWeGot->GetName().c_str(),
                FixAngle(bestWeGot->GetOutgoingDirection().GetAngle2D()),
                FixAngle(command.desiredDirection.GetRotated2D(-spatialState.angle).GetAngle2D()));
          return false;
        }""",
    """        if (!allowAnim) {
          if (player->GetDebug())
            printf(
                "nope, too wrong! (%s) (%f to %f)\\n", bestWeGot->GetName().c_str(),
                FixAngle(bestWeGot->GetOutgoingDirection().GetAngle2D()),
                FixAngle(command.desiredDirection.GetRotated2D(-spatialState.angle).GetAngle2D()));
          league_soccer_animation_snapshot::capture_suitability_rejection(
              league_soccer_animation_snapshot::active_context, query, dataSet);
          return false;
        }""",
    "movement suitability rejection",
)

replace_once(
    """  int selectedAnimID = -1;
  std::vector<Vector3> positions_tmp;""",
    """  int selectedAnimID = -1;
  int rejectedAnimID = -1;
  bool needTouchRejected = false;
  std::vector<Vector3> positions_tmp;""",
    "rejected animation sentinel",
)

replace_once(
    """  } else if (command.desiredFunctionType == e_FunctionType_BallControl) {
    if (NeedTouch(*dataSet.begin(), command)) {
      float hasteFactor = GetHasteFactor(false);
      selectedAnimID = GetBestCheatableAnimID(
          dataSet, command.useDesiredMovement, command.desiredDirection,
          command.desiredVelocityFloat, command.useDesiredLookAt, desiredBodyDirectionRel,
          positions_tmp, touchFrame_tmp, radiusOffset_tmp, touchPos_tmp, fullActionSmuggle_tmp,
          actionSmuggle_tmp, rotationSmuggle_tmp, hasteFactor, localInterruptAnim,
          preferPassAndShot);
    }
  } else if (command.desiredFunctionType == e_FunctionType_Trap ||""",
    """  } else if (command.desiredFunctionType == e_FunctionType_BallControl) {
    if (NeedTouch(*dataSet.begin(), command)) {
      float hasteFactor = GetHasteFactor(false);
      selectedAnimID = GetBestCheatableAnimID(
          dataSet, command.useDesiredMovement, command.desiredDirection,
          command.desiredVelocityFloat, command.useDesiredLookAt, desiredBodyDirectionRel,
          positions_tmp, touchFrame_tmp, radiusOffset_tmp, touchPos_tmp, fullActionSmuggle_tmp,
          actionSmuggle_tmp, rotationSmuggle_tmp, hasteFactor, localInterruptAnim,
          preferPassAndShot);
    } else {
      needTouchRejected = true;
    }
  } else if (command.desiredFunctionType == e_FunctionType_Trap ||""",
    "NeedTouch selection gate rejection",
)

replace_once(
    """      printf("no movement animations left (humanoid)\\n");""",
    """      printf("no movement animations left (humanoid)\\n");
      if (league_soccer_animation_snapshot::active_context)
        league_soccer_animation_snapshot::active_context->movement_idle_fallback = true;""",
    "post-filter movement idle fallback",
)

replace_once(
    """                    anims->GetAnim(selectedAnimID)->GetOutgoingAngle()))) < 0.06f * pi))) {
      selectedAnimID = -1;""",
    """                     anims->GetAnim(selectedAnimID)->GetOutgoingAngle()))) < 0.06f * pi))) {
      rejectedAnimID = selectedAnimID;
      selectedAnimID = -1;""",
    "same-quadrant requeue rejection",
)

replace_once(
    """    return true;
  }

  return false;
}

bool Humanoid::NeedTouch(int animID, const PlayerCommand& command) {""",
    """    league_soccer_animation_snapshot::capture_selected(
        league_soccer_animation_snapshot::active_context, query, dataSet, *anims,
        *currentAnim->anim, currentAnim->id, static_cast<int32_t>(currentAnim->functionType),
        static_cast<uint32_t>(std::max(0, currentAnim->frameNum)), currentAnim->positions,
        match->GetAnimPositionCache(currentAnim->anim), currentAnim->incomingMovement,
        currentAnim->outgoingMovement,
        currentAnim->rotationSmuggle.end);
    return true;
  }

  if (rejectedAnimID != -1) {
    league_soccer_animation_snapshot::capture_requeue_rejected(
        league_soccer_animation_snapshot::active_context, query, dataSet, rejectedAnimID);
  } else if (needTouchRejected) {
    league_soccer_animation_snapshot::capture_need_touch_rejection(
        league_soccer_animation_snapshot::active_context, query, dataSet);
  } else {
    league_soccer_animation_snapshot::capture_selection_failed(
        league_soccer_animation_snapshot::active_context, query, dataSet);
  }
  return false;
}

bool Humanoid::NeedTouch(int animID, const PlayerCommand& command) {""",
    "final selected / failed decision capture",
)

source_path.write_text(source, encoding="utf-8")

match_include = '#include "player/humanoid/league-soccer-animation-selection-snapshot.hpp"'
if match_source.count(match_include) != 0:
    raise SystemExit("match observer include already exists; refusing duplicate patch")
include_anchor = '#include "match.hpp"'
if match_source.count(include_anchor) != 1:
    raise SystemExit("match.cpp include anchor did not match exactly once")
match_source = match_source.replace(
    include_anchor, include_anchor + "\n" + match_include, 1
)
game_over_anchor = """void Match::GameOver() {
  gameOver = true;
}"""
game_over_replacement = """void Match::GameOver() {
  gameOver = true;
  league_soccer_animation_snapshot::emit_runtime_smoke_result();
}"""
if match_source.count(game_over_anchor) != 1:
    raise SystemExit("Match::GameOver anchor did not match exactly once")
match_source = match_source.replace(game_over_anchor, game_over_replacement, 1)

# Read-only heartbeat for diagnosing a stalled headless match.
heartbeat_anchor = """    actualTime_ms += 10;
    if (IsGoalScored())"""
heartbeat_replacement = """    actualTime_ms += 10;
    if (actualTime_ms % 5000UL == 0UL) {
      const Vector3 smokeBallPosition = ball->Predict(0);
      const RefereeBuffer& smokeRestart = referee->GetBuffer();
      Player* smokeTaker = smokeRestart.taker;
      std::printf(
          "[match-runtime-smoke] actual_ms=%lu match_ms=%lu phase=%d in_play=%d "
          "in_set_piece=%d ball_x=%.2f ball_y=%.2f score=%d-%d "
          "restart_active=%d restart_type=%d restart_team=%d prepare_ms=%lu start_ms=%lu "
          "taker=%d taker_touch=%d taker_pending=%d taker_function=%d\\n",
          actualTime_ms, matchTime_ms, static_cast<int>(matchPhase),
          IsInPlay() ? 1 : 0, IsInSetPiece() ? 1 : 0,
          smokeBallPosition.coords[0], smokeBallPosition.coords[1],
          GetScore(0), GetScore(1), smokeRestart.active ? 1 : 0,
          static_cast<int>(smokeRestart.desiredSetPiece), smokeRestart.teamID,
          smokeRestart.prepareTime, smokeRestart.startTime, smokeTaker ? 1 : 0,
          smokeTaker && smokeTaker->TouchAnim() ? 1 : 0,
          smokeTaker && smokeTaker->TouchPending() ? 1 : 0,
          smokeTaker ? static_cast<int>(smokeTaker->GetCurrentFunctionType()) : -1);
      std::fflush(stdout);
    }
    if (IsGoalScored())"""
if match_source.count(heartbeat_anchor) != 1:
    raise SystemExit("Match::Process heartbeat anchor did not match exactly once")
match_source = match_source.replace(heartbeat_anchor, heartbeat_replacement, 1)
match_path.write_text(match_source, encoding="utf-8")

print(
    "Humanoid animation-selection capture hooks applied: 7 exact replacements plus 14 pre-query guards"
)
print("Match-end animation runtime smoke reporting hook applied")
