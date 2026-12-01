#!/usr/bin/env python3
"""Apply read-only animation-selection capture hooks to the pinned Humanoid selector."""
from pathlib import Path
import sys

if len(sys.argv) != 2:
    raise SystemExit("usage: apply-humanoid-animation-snapshot.py <humanoid.cpp>")

source_path = Path(sys.argv[1])
source = source_path.read_text(encoding="utf-8")


def replace_once(old: str, new: str, label: str) -> None:
    global source
    count = source.count(old)
    if count != 1:
        raise SystemExit(f"{label}: expected exactly one source match, found {count}")
    source = source.replace(old, new, 1)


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
  std::vector<Vector3> positions_tmp;""",
    "rejected animation sentinel",
)

replace_once(
    """    if (Verbose())
      printf("no movement animations left (humanoid)\\n");
    dataSet.push_back(""",
    """    if (Verbose())
      printf("no movement animations left (humanoid)\\n");
    if (league_soccer_animation_snapshot::active_context)
      league_soccer_animation_snapshot::active_context->movement_idle_fallback = true;
    dataSet.push_back(""",
    "post-filter movement idle fallback",
)

replace_once(
    """                     anims->GetAnim(selectedAnimID)->GetOutgoingAngle()))) < 0.06f * pi))) {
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
        *currentAnim->anim, currentAnim->id, static_cast<int32_t>(command.desiredFunctionType),
        currentAnim->positions, currentAnim->incomingMovement, currentAnim->outgoingMovement,
        currentAnim->rotationSmuggle.end);
    return true;
  }

  if (rejectedAnimID != -1) {
    league_soccer_animation_snapshot::capture_requeue_rejected(
        league_soccer_animation_snapshot::active_context, query, dataSet, rejectedAnimID);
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
print("Humanoid animation-selection capture hooks applied: 6 exact replacements")
