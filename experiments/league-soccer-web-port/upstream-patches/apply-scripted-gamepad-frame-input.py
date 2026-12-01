#!/usr/bin/env python3
"""Patch the pinned upstream smoke-only ScriptedGamepad to use frame-based HID state."""
from pathlib import Path
import sys


def replace_once(path: Path, old: str, new: str) -> None:
    source = path.read_text(encoding="utf-8")
    count = source.count(old)
    if count != 1:
        raise SystemExit(f"{path}: expected exactly one patch anchor, found {count}: {old[:100]!r}")
    path.write_text(source.replace(old, new, 1), encoding="utf-8")


def main() -> None:
    if len(sys.argv) != 3:
        raise SystemExit("usage: apply-scripted-gamepad-frame-input.py <scriptedgamepad.cpp> <scriptedgamepad.hpp>")
    cpp = Path(sys.argv[1])
    hpp = Path(sys.argv[2])

    replace_once(
        hpp,
        """  unsigned long queryCount = 0;
  int actionTimer = 0;  // input reads remaining in the current action window
  int idleTimer = 0;    // input reads remaining in the idle gap in between
""",
        """  unsigned long queryCount = 0;
  unsigned long frameCount = 0;
  bool started = false;
  bool passButton = false;
  bool previousPassButton = false;
""",
    )

    replace_once(
        cpp,
        """namespace {

// Scheduling (in units of controller input reads; robust to match time scale).
constexpr int kActionHoldReads = 6;
constexpr int kIdleGapReads = 55;

// The match clock only advances while the ball is in play and no set piece is
// being taken (see Match::Process). A controlled player that constantly shoots
// or blasts the ball out of bounds forces throw-ins / goal-kicks / corners,
// which stall the clock and make a full simulated match unreasonably long
// (and flaky) to run under CI. So this headless driver deliberately plays the
// ball forward with short passes only and keeps its movement from leaving the
// action, so the match flows at roughly CPU-vs-CPU speed.

}  // namespace
""",
        """namespace {

// HIDGamepad updates current/previous button states once per Process() frame.
// Keep the smoke device on the same contract: eight frames pressed, then a
// long release interval. This is deliberately frame-based, not getter-based,
// because GetDirection() may be queried multiple times during one player tick.
constexpr unsigned long kPassPeriodFrames = 120;
constexpr unsigned long kPassHoldFrames = 8;

}  // namespace
""",
    )

    replace_once(cpp, "void ScriptedGamepad::Process() {}\n", """void ScriptedGamepad::Process() {
  previousPassButton = passButton;
  if (!started) {
    passButton = false;
    return;
  }

  ++frameCount;
  const unsigned long phase = (frameCount - 1) % kPassPeriodFrames;
  passButton = phase < kPassHoldFrames;

  if (passButton && !previousPassButton) {
    printf("[menu-smoke] scripted gamepad: short-pass pressed at frame %lu\\n", frameCount);
  } else if (!passButton && previousPassButton) {
    printf("[menu-smoke] scripted gamepad: short-pass released at frame %lu\\n", frameCount);
  }
}
""")

    replace_once(
        cpp,
        """float ScriptedGamepad::GetButtonValue(e_ButtonFunction buttonFunction) {
  // Short passes only (see GetDirection). Shot stays 0 so the driver never
  // whacks the ball toward the stands, which would stall the match clock.
  if (buttonFunction == e_ButtonFunction_ShortPass)
    return (actionTimer > 0) ? 1.0f : 0.0f;
  return 0.0f;
}
""",
        """float ScriptedGamepad::GetButtonValue(e_ButtonFunction buttonFunction) {
  if (buttonFunction == e_ButtonFunction_ShortPass)
    return passButton ? 1.0f : 0.0f;
  return 0.0f;
}
""",
    )

    replace_once(
        cpp,
        """bool ScriptedGamepad::GetPreviousButtonState(e_ButtonFunction) {
  return false;
}
""",
        """bool ScriptedGamepad::GetPreviousButtonState(e_ButtonFunction buttonFunction) {
  return buttonFunction == e_ButtonFunction_ShortPass && previousPassButton;
}
""",
    )

    replace_once(
        cpp,
        """Vector3 ScriptedGamepad::GetDirection() {
  queryCount++;
  if (queryCount == 1) {
    printf(
        "[menu-smoke] scripted gamepad: input sampled, driving a human player in a live match\\n");
  }

  // Coarse action scheduler: hold a pass for a few reads, then rest. Only a
  // short pass is ever issued; shots are deliberately avoided because a human
  // player shooting at every opportunity blasts the ball out of play (goal
  // kicks, corners, throw-ins), which freezes the match clock and makes the
  // full simulated match far too slow to complete reliably under CI.
  if (actionTimer > 0) {
    actionTimer--;
  } else if (idleTimer > 0) {
    idleTimer--;
  } else {
    actionTimer = kActionHoldReads;
    idleTimer = kIdleGapReads;
  }

  // Keep moving along the pitch length (X axis, never toward touchline Y) so
  // the human-selected player stays in play for the duration of the simulated match.
  return Vector3(1.0, 0.0, 0.0);
}
""",
        """Vector3 ScriptedGamepad::GetDirection() {
  queryCount++;
  if (queryCount == 1) {
    printf(
        "[menu-smoke] scripted gamepad: input sampled, driving a human player in a live match\\n");
  }
  started = true;

  // Keep moving along the pitch length (X axis, never toward touchline Y) so
  // the human-selected player stays in play for the duration of the simulated match.
  return Vector3(1.0, 0.0, 0.0);
}
""",
    )

    # Fail closed if any getter-based scheduler survived the transformation.
    cpp_text = cpp.read_text(encoding="utf-8")
    hpp_text = hpp.read_text(encoding="utf-8")
    if "actionTimer" in cpp_text or "idleTimer" in cpp_text or "actionTimer" in hpp_text:
        raise SystemExit("legacy getter-driven scheduler remains after patch")
    for marker in ("kPassPeriodFrames", "previousPassButton", "short-pass pressed"):
        if marker not in cpp_text and marker not in hpp_text:
            raise SystemExit(f"patched ScriptedGamepad is missing marker: {marker}")
    print("[scripted-gamepad-patch] PASS: frame-based current/previous button state installed")


if __name__ == "__main__":
    main()
