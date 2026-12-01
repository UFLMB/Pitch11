#!/usr/bin/env python3
"""Add an explicit simulation-time entry point to pinned upstream Match::Process.

The scheduler-facing Process() keeps its original EnvironmentManager time source
and delegates to the same body. Browser/headless hosts can call
ProcessAtSimulationTime() with their deterministic match-relative clock.
"""
from pathlib import Path
import sys

if len(sys.argv) != 3:
    raise SystemExit("usage: apply-match-process-explicit-time.py match.cpp match.hpp")

cpp_path = Path(sys.argv[1])
hpp_path = Path(sys.argv[2])
cpp = cpp_path.read_text()
hpp = hpp_path.read_text()

header_anchor = "  void Process();\n"
header_replacement = (
    "  void Process();\n"
    "  // Host-driven entry point; simulationTime_ms is relative to match start.\n"
    "  void ProcessAtSimulationTime(unsigned long simulationTime_ms);\n"
)
if header_replacement not in hpp:
    if hpp.count(header_anchor) != 1:
        raise SystemExit("Match::Process declaration anchor changed; refusing patch")
    hpp = hpp.replace(header_anchor, header_replacement, 1)
    hpp_path.write_text(hpp)

body_anchor = """void Match::Process() {
  unsigned long time_ms =
      EnvironmentManager::GetInstance().GetTime_ms() - gameSequenceInfo.startTime_ms;
  timeSincePreviousProcess_ms = time_ms - GetPreviousProcessTime_ms();
  previousProcessTime_ms = time_ms;
"""
body_replacement = """void Match::Process() {
  const unsigned long time_ms =
      EnvironmentManager::GetInstance().GetTime_ms() - gameSequenceInfo.startTime_ms;
  ProcessAtSimulationTime(time_ms);
}

void Match::ProcessAtSimulationTime(unsigned long simulationTime_ms) {
  const unsigned long time_ms = simulationTime_ms;
  timeSincePreviousProcess_ms = time_ms - GetPreviousProcessTime_ms();
  previousProcessTime_ms = time_ms;
"""
if body_replacement not in cpp:
    if cpp.count(body_anchor) != 1:
        raise SystemExit("Match::Process body anchor changed; refusing patch")
    cpp = cpp.replace(body_anchor, body_replacement, 1)
    cpp_path.write_text(cpp)

if cpp.count("void Match::ProcessAtSimulationTime(unsigned long simulationTime_ms)") != 1:
    raise SystemExit("Explicit Match::Process time entry point missing or duplicated")
if hpp.count("void ProcessAtSimulationTime(unsigned long simulationTime_ms);") != 1:
    raise SystemExit("Explicit Match::Process declaration missing or duplicated")

print("MATCH_PROCESS_EXPLICIT_SIMULATION_TIME_PATCH_PASS")
