#!/usr/bin/env python3
"""Patch the pinned upstream smoke-only ScriptedGamepad with query-stable input."""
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
  unsigned long buttonQueryCount = 0;
  int actionTimer = 0;  // GetDirection reads remaining in the pass window
  int idleTimer = 0;    // GetDirection reads remaining in the release window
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

// The scripted HID is not driven through the real gamepad Process() path in
// this headless menu smoke. Keep the pass state stable across many direction
// reads so repeated GetDirection() calls cannot consume a one-frame press
// before HumanController samples the button.
constexpr int kActionHoldReads = 1024;
constexpr int kIdleGapReads = 1024;

}  // namespace
""",
    )

    replace_once(
        cpp,
        """void ScriptedGamepad::Process() {}
""",
        """void ScriptedGamepad::Process() {
  // The smoke harness does not call this method for the scripted device.
  // Input timing therefore intentionally lives in GetDirection().
}
""",
    )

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
  if (buttonFunction == e_ButtonFunction_ShortPass) {
    ++buttonQueryCount;
    if (buttonQueryCount <= 12) {
      printf("[menu-smoke] scripted gamepad: short-pass sample=%lu held=%d reads_left=%d\\n",
             buttonQueryCount, actionTimer > 0 ? 1 : 0, actionTimer);
    }
    return (actionTimer > 0) ? 1.0f : 0.0f;
  }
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
        """bool ScriptedGamepad::GetPreviousButtonState(e_ButtonFunction) {
  // The scripted device has no per-frame HID Process() callback. Returning
  // false preserves a detectable press while the stable read-window is active.
  return false;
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

  if (actionTimer > 0) {
    --actionTimer;
  } else if (idleTimer > 0) {
    --idleTimer;
  } else {
    actionTimer = kActionHoldReads;
    idleTimer = kIdleGapReads;
    printf("[menu-smoke] scripted gamepad: short-pass window opened at direction_read=%lu\\n",
           queryCount);
  }

  if (queryCount % 256 == 0) {
    printf("[menu-smoke] scripted gamepad: direction_reads=%lu pass_reads_left=%d idle_reads_left=%d\\n",
           queryCount, actionTimer, idleTimer);
  }

  // Keep moving along the pitch length (X axis, never toward touchline Y) so
  // the human-selected player stays in play for the duration of the simulated match.
  return Vector3(1.0, 0.0, 0.0);
}
""",
    )

    cpp_text = cpp.read_text(encoding="utf-8")
    hpp_text = hpp.read_text(encoding="utf-8")
    for marker in ("kActionHoldReads = 1024", "short-pass sample=", "short-pass window opened"):
        if marker not in cpp_text:
            raise SystemExit(f"patched ScriptedGamepad is missing marker: {marker}")
    if "buttonQueryCount" not in hpp_text or "actionTimer" not in cpp_text:
        raise SystemExit("query-stable ScriptedGamepad state is incomplete")
    print("[scripted-gamepad-patch] PASS: stable query-window input and button diagnostics installed")


if __name__ == "__main__":
    main()
