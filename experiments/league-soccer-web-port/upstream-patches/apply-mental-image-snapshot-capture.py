#!/usr/bin/env python3
"""Wire the real pinned upstream MentalImage::TakeSnapshot() into the
pointer-free snapshot ABI. Refuses source drift and installs the exact helper
headers alongside mentalimage.cpp. Run from a patched League-Soccer checkout.
"""
from pathlib import Path
import shutil
import sys

if len(sys.argv) != 5:
    raise SystemExit(
        "usage: apply-mental-image-snapshot-capture.py mentalimage.cpp abi.h capture.hpp upstream-capture.hpp"
    )

cpp_path = Path(sys.argv[1])
helper_sources = [Path(p) for p in sys.argv[2:]]
if not cpp_path.is_file() or any(not p.is_file() for p in helper_sources):
    raise SystemExit("all source and helper files must exist")

target_dir = cpp_path.parent
helper_names = [
    "league-soccer-mental-image-player-abi.h",
    "league-soccer-mental-image-player-capture.hpp",
    "league-soccer-mental-image-upstream-capture.hpp",
]
for source, name in zip(helper_sources, helper_names):
    target = target_dir / name
    data = source.read_bytes()
    if target.exists() and target.read_bytes() != data:
        raise SystemExit(f"refusing to overwrite modified helper: {target}")
    if not target.exists():
        shutil.copyfile(source, target)

cpp = cpp_path.read_text()
include_line = '#include "league-soccer-mental-image-upstream-capture.hpp"'
if include_line not in cpp:
    include_anchor = '#include "mentalimage.hpp"\n'
    if cpp.count(include_anchor) != 1:
        raise SystemExit("mentalimage.hpp include anchor changed; refusing patch")
    cpp = cpp.replace(include_anchor, include_anchor + "\n" + include_line + "\n", 1)

capture_block = r"""
  // Browser/headless boundary: copy the actual upstream PlayerImage and
  // Ball prediction values. The native Player* back-reference is not exported.
  {
    std::vector<LSMentalImagePlayerImage> capturedPlayers;
    capturedPlayers.reserve(players.size());
    for (const auto& source : players) {
      LSMentalImagePlayerImage target{};
      target.team_id = source.teamID;
      target.side = source.side;
      target.player_id = source.playerID;
      target.position = {source.position.coords[0], source.position.coords[1], source.position.coords[2]};
      target.direction_vec = {source.directionVec.coords[0], source.directionVec.coords[1], source.directionVec.coords[2]};
      target.body_direction_vec = {source.bodyDirectionVec.coords[0], source.bodyDirectionVec.coords[1], source.bodyDirectionVec.coords[2]};
      target.velocity = source.velocity;
      target.movement = {source.movement.coords[0], source.movement.coords[1], source.movement.coords[2]};
      target.formation_entry.role = static_cast<int32_t>(source.formationEntry.role);
      target.formation_entry.database_position = {
          source.formationEntry.databasePosition.coords[0],
          source.formationEntry.databasePosition.coords[1],
          source.formationEntry.databasePosition.coords[2]};
      target.formation_entry.position = {
          source.formationEntry.position.coords[0],
          source.formationEntry.position.coords[1],
          source.formationEntry.position.coords[2]};
      target.dynamic_formation_entry.role = static_cast<int32_t>(source.dynamicFormationEntry.role);
      target.dynamic_formation_entry.database_position = {
          source.dynamicFormationEntry.databasePosition.coords[0],
          source.dynamicFormationEntry.databasePosition.coords[1],
          source.dynamicFormationEntry.databasePosition.coords[2]};
      target.dynamic_formation_entry.position = {
          source.dynamicFormationEntry.position.coords[0],
          source.dynamicFormationEntry.position.coords[1],
          source.dynamicFormationEntry.position.coords[2]};
      capturedPlayers.push_back(target);
    }

    LSMentalImageVec3 capturedBallPredictions[LS_MENTAL_IMAGE_BALL_SAMPLES]{};
    for (std::size_t i = 0; i < LS_MENTAL_IMAGE_BALL_SAMPLES; ++i) {
      capturedBallPredictions[i] = {
          ballPredictions[i].coords[0], ballPredictions[i].coords[1],
          ballPredictions[i].coords[2]};
    }

    league_soccer_mental_image_upstream::Snapshot() = LSMentalImageSnapshot{};
    league_soccer_mental_image::Capture(
        league_soccer_mental_image_upstream::Snapshot(),
        static_cast<uint32_t>(match->GetIterations() + 1),
        static_cast<uint32_t>(match->GetActualTime_ms()),
        capturedPlayers.data(), capturedPlayers.size(),
        capturedBallPredictions, LS_MENTAL_IMAGE_BALL_SAMPLES);
  }
"""
if capture_block.strip() not in cpp:
    anchor = "  UpdateBallPredictions();\n"
    if cpp.count(anchor) != 1:
        raise SystemExit("MentalImage::TakeSnapshot UpdateBallPredictions anchor changed; refusing patch")
    cpp = cpp.replace(anchor, anchor + capture_block, 1)

export_definition = (
    'extern "C" const LSMentalImageSnapshot* league_soccer_get_mental_image_snapshot() {\\n'
    '  return league_soccer_mental_image_upstream::Data();\\n'
    '}'
)
if export_definition not in cpp:
    cpp = cpp.rstrip() + "\\n\\n" + export_definition + "\\n"

if cpp.count(include_line) != 1 or cpp.count("league_soccer_mental_image::Capture(") != 1 or cpp.count("league_soccer_get_mental_image_snapshot()") != 1:
    raise SystemExit("upstream MentalImage capture patch missing or duplicated")

cpp_path.write_text(cpp)
print("UPSTREAM_MENTAL_IMAGE_CAPTURE_PATCH_PASS")
