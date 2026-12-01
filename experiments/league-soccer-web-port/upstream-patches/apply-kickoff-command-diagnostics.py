#!/usr/bin/env python3
"""Install read-only kickoff command-path diagnostics in pinned League-Soccer sources."""
from pathlib import Path
import sys


def replace_once(path: Path, source: str, old: str, new: str, label: str) -> str:
    count = source.count(old)
    if count != 1:
        raise SystemExit(f"{path}: {label}: expected exactly one anchor, found {count}")
    return source.replace(old, new, 1)


def main() -> None:
    if len(sys.argv) != 3:
        raise SystemExit("usage: apply-kickoff-command-diagnostics.py <humancontroller.cpp> <humanoid.cpp>")
    human_path, humanoid_path = map(Path, sys.argv[1:])

    human = human_path.read_text(encoding="utf-8")
    humanoid = humanoid_path.read_text(encoding="utf-8")
    human = replace_once(human_path, human, "#include <algorithm>\n", "#include <algorithm>\n#include <cstdio>\n", "HumanController cstdio include")
    humanoid = replace_once(humanoid_path, humanoid, "#include <cmath>\n", "#include <cmath>\n#include <cstdio>\n", "Humanoid cstdio include")

    human = replace_once(
        human_path, human,
        """  _SetInput(rawInputDirection, rawInputVelocityFloat);

  // clear buffer?""",
        """  _SetInput(rawInputDirection, rawInputVelocityFloat);

  if (match->IsInSetPiece() && team->GetController()->GetPieceTaker() == player) {
    std::printf(
        "[kickoff-controller] RequestCommand team=%d player=%d action=%d button=%d held=%d "
        "gauge_ms=%d buffer_ms=%d queue_before=%zu\\n",
        team->GetID(), CastPlayer()->GetID(), actionMode, static_cast<int>(actionButton),
        hid->GetButton(actionButton) ? 1 : 0, gauge_ms, actionBufferTime_ms, commandQueue.size());
  }

  // clear buffer?""",
        "HumanController RequestCommand entry",
    )
    human = replace_once(
        human_path, human,
        """        commandQueue.push_back(command);

      } else if (actionButton == e_ButtonFunction_ShortPass) {""",
        """        commandQueue.push_back(command);
        std::printf(
            "[kickoff-controller] forced-kickoff-pass queued team=%d player=%d queue_size=%zu "
            "target=%d\\n",
            team->GetID(), CastPlayer()->GetID(), commandQueue.size(),
            command.touchInfo.forcedTargetPlayer ? command.touchInfo.forcedTargetPlayer->GetID() : -1);

      } else if (actionButton == e_ButtonFunction_ShortPass) {""",
        "forced kickoff pass queue",
    )
    human = replace_once(
        human_path, human,
        """    _SetPieceCommand(commandQueue);
    // if (team->GetController()->GetPieceTaker() == player) printf("waiting to take set piece!\\n");""",
        """    _SetPieceCommand(commandQueue);
    if (team->GetController()->GetPieceTaker() == player) {
      std::printf(
          "[kickoff-controller] set-piece-command team=%d player=%d queue_size=%zu first_type=%d "
          "last_type=%d\\n",
          team->GetID(), CastPlayer()->GetID(), commandQueue.size(),
          commandQueue.empty() ? -1 : static_cast<int>(commandQueue.front().desiredFunctionType),
          commandQueue.empty() ? -1 : static_cast<int>(commandQueue.back().desiredFunctionType));
    }
    // if (team->GetController()->GetPieceTaker() == player) printf("waiting to take set piece!\\n");""",
        "set piece queue summary",
    )
    human = replace_once(
        human_path, human,
        """  _CalculateSituation();

  const PlayerSwitchMode switchMode""",
        """  _CalculateSituation();

  if (match->IsInSetPiece() && team->GetController()->GetPieceTaker() == player &&
      match->GetActualTime_ms() % 1000UL == 0UL) {
    std::printf(
        "[kickoff-controller] Process team=%d player=%d action=%d button=%d held=%d previous=%d "
        "gauge_ms=%d\\n",
        team->GetID(), CastPlayer()->GetID(), actionMode, static_cast<int>(actionButton),
        hid->GetButton(actionButton) ? 1 : 0,
        hid->GetPreviousButtonState(actionButton) ? 1 : 0, gauge_ms);
  }

  const PlayerSwitchMode switchMode""",
        "HumanController Process state heartbeat",
    )
    human_path.write_text(human, encoding="utf-8")

    humanoid = replace_once(
        humanoid_path, humanoid,
        """    } else {
      CastPlayer()->RequestCommand(commandQueue);
    }

    // iterate through the command queue and pick the first that is applicable""",
        """    } else {
      CastPlayer()->RequestCommand(commandQueue);
    }

    const bool smokeIsKickoffTaker =
        match->IsInSetPiece() && team->GetController()->GetPieceTaker() == player;
    if (smokeIsKickoffTaker) {
      std::printf("[kickoff-humanoid] queue team=%d player=%d interrupt=%d count=%zu\\n",
                  team->GetID(), CastPlayer()->GetID(), static_cast<int>(interruptAnim),
                  commandQueue.size());
      for (size_t smokeIndex = 0; smokeIndex < commandQueue.size(); ++smokeIndex) {
        std::printf("[kickoff-humanoid] command index=%zu type=%d\\n", smokeIndex,
                    static_cast<int>(commandQueue[smokeIndex].desiredFunctionType));
      }
    }

    // iterate through the command queue and pick the first that is applicable""",
        "Humanoid kickoff queue capture",
    )
    humanoid = replace_once(
        humanoid_path, humanoid,
        """      league_soccer_animation_snapshot::capture_fallback_after_return(
          capture_context, found, *anims, currentAnim);
      if (found)
        break;""",
        """      league_soccer_animation_snapshot::capture_fallback_after_return(
          capture_context, found, *anims, currentAnim);
      if (smokeIsKickoffTaker) {
        const auto& smokeSnapshot = capture_context.snapshot;
        std::printf(
            "[kickoff-humanoid] select index=%u type=%d found=%d outcome=%u reject=%u "
            "query_fn=%d candidates=%u selected_id=%d selected_fn=%d anim=%s "
            "forced_target=%d touch_target=%d touch_power=%.3f\\n",
            i, static_cast<int>(command.desiredFunctionType), found ? 1 : 0,
            smokeSnapshot.outcome, smokeSnapshot.rejection_stage,
            smokeSnapshot.query.function_type, smokeSnapshot.candidate_count,
            smokeSnapshot.selected_animation_id, smokeSnapshot.selected_function_type,
            smokeSnapshot.animation_name,
            smokeSnapshot.selected_command_valid
                ? smokeSnapshot.selected_command.touch_forced_target_player_id : -1,
            smokeSnapshot.selected_command_valid
                ? smokeSnapshot.selected_command.touch_target_player_id : -1,
            smokeSnapshot.selected_command_valid
                ? smokeSnapshot.selected_command.touch_desired_power : 0.0f);
        if (found &&
            (command.desiredFunctionType == e_FunctionType_ShortPass ||
             command.desiredFunctionType == e_FunctionType_LongPass ||
             command.desiredFunctionType == e_FunctionType_HighPass)) {
          std::printf("[kickoff-runtime-smoke] PASS: kickoff taker selected a pass animation\\n");
          std::fflush(stdout);
        }
      }
      if (found)
        break;""",
        "Humanoid kickoff selection result",
    )
    humanoid_path.write_text(humanoid, encoding="utf-8")

    checks = [
        "[kickoff-controller] RequestCommand",
        "[kickoff-controller] forced-kickoff-pass queued",
        "[kickoff-controller] Process",
    ]
    for marker in checks:
        if marker not in human:
            raise SystemExit(f"missing HumanController diagnostic marker: {marker}")
    for marker in ("[kickoff-humanoid] queue", "[kickoff-humanoid] select"):
        if marker not in humanoid:
            raise SystemExit(f"missing Humanoid diagnostic marker: {marker}")
    print("Kickoff command-path diagnostics installed: 4 HumanController and 2 Humanoid hooks")


if __name__ == "__main__":
    main()
