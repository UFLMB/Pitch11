#!/usr/bin/env python3
"""Guard the pinned upstream headless-extraction assumptions.

This is a source-structure audit, not a dependency-closure compiler and not
proof that the game runtime can run headlessly. It fails closed if the pinned
source changes around the observed ownership and tick-order boundaries.
"""
from pathlib import Path
import sys

if len(sys.argv) != 2:
    raise SystemExit("usage: audit-headless-producer-dependencies.py UPSTREAM_ROOT")

root = Path(sys.argv[1])
files = {
    "match_cpp": root / "src/onthepitch/match.cpp",
    "match_hpp": root / "src/onthepitch/match.hpp",
    "team_cpp": root / "src/onthepitch/team.cpp",
    "team_hpp": root / "src/onthepitch/team.hpp",
    "playerbase_cpp": root / "src/onthepitch/player/playerbase.cpp",
    "playerbase_hpp": root / "src/onthepitch/player/playerbase.hpp",
    "ball_cpp": root / "src/onthepitch/ball.cpp",
    "ball_hpp": root / "src/onthepitch/ball.hpp",
    "mental_cpp": root / "src/onthepitch/AIsupport/mentalimage.cpp",
    "mental_hpp": root / "src/onthepitch/AIsupport/mentalimage.hpp",
    "sources": root / "sources.cmake",
    "cmake": root / "CMakeLists.txt",
}
missing = [str(path) for path in files.values() if not path.is_file()]
if missing:
    raise SystemExit("missing pinned upstream source files: " + ", ".join(missing))
text = {name: path.read_text() for name, path in files.items()}

def require(name, fragments):
    source = text[name]
    absent = [fragment for fragment in fragments if fragment not in source]
    if absent:
        raise SystemExit(f"{name}: expected source anchors missing: {absent}")

def ordered(name, function_signature, fragments):
    source = text[name]
    start = source.find(function_signature)
    if start < 0:
        raise SystemExit(f"{name}: missing function {function_signature}")
    end = source.find("\nvoid Match::", start + len(function_signature))
    body = source[start:] if end < 0 else source[start:end]
    offsets = [body.find(fragment) for fragment in fragments]
    if any(offset < 0 for offset in offsets):
        raise SystemExit(f"{name}: missing tick-order anchor in {fragments}")
    if offsets != sorted(offsets):
        raise SystemExit(f"{name}: upstream tick order changed: {fragments}")

require("match_hpp", [
    '../menu/ingame/playerhud.hpp', '../menu/menutask.hpp',
    'AIsupport/mentalimage.hpp', 'framework/scheduler.hpp',
    'scene/objects/audioreceiver.hpp', 'scene/objects/camera.hpp',
    'scene/objects/light.hpp', 'scene/objects/sound.hpp',
    'utils/gui2/widgets/caption.hpp',
])
require("match_cpp", [
    'Match::Match(MatchData* matchData, const std::vector<IHIDevice*>& controllers)',
    'GetScene3D()->AddNode(dynamicNode)', 'new AnimCollection(GetScene3D())',
    'EnvironmentManager::GetInstance().GetTime_ms()',
    'UserEventManager::GetInstance().GetKeyboardState',
])
ordered("match_cpp", 'void Match::ProcessAtSimulationTime(unsigned long simulationTime_ms)', [
    'void Match::ProcessAtSimulationTime(unsigned long simulationTime_ms)',
    'CheckBallCollisions();',
    'referee->Process();',
    'ball->Process();',
    'mentalImage->TakeSnapshot();',
    'teams[0]->UpdateSwitch();',
    'teams[0]->Process();',
    'teams[1]->Process();',
    'officials->Process();',
    'CheckHumanoidCollisions();',
    'matchTimeExact_ms +=',
])

require("team_cpp", [
    '#include <SDL2/SDL_image.h>', '#include "../main.hpp"',
    'Team::Team(int id, Match* match, TeamData* teamData)',
    'loader.LoadObject(GetScene3D(), "media/objects/players/player.object")',
    'void Team::Process()', 'teamController->Process();',
    'humanGamers.at(i)->GetHIDevice()->GetButton',
    'players.at(i)->Process();',
])
require("team_hpp", [
    '#include "humangamer.hpp"', '#include "kitclash.hpp"',
    '#include "player/player.hpp"', '#include "teamAIcontroller.hpp"',
])
require("playerbase_hpp", [
    '#include "humanoid/humanoidbase.hpp"',
    '#include "scene/scene3d/node.hpp"',
])
require("playerbase_cpp", [
    '#include "../../main.hpp"', '#include "../match.hpp"',
    '#include "controller/elizacontroller.hpp"',
    'void PlayerBase::Process()',
])

require("ball_hpp", [
    '#include "scene/objects/geometry.hpp"',
    '#include "scene/objects/sound.hpp"',
    '#include "scene/scene3d/scene3d.hpp"',
])
require("ball_cpp", [
    '#include "../main.hpp"', '#include "managers/resourcemanagerpool.hpp"',
    '#include "managers/usereventmanager.hpp"', '#include "scene/objectfactory.hpp"',
    'void Ball::Process()',
])

require("mental_hpp", [
    '#include "../../gamedefines.hpp"', '#include "base/math/vector3.hpp"',
    'class Match;', 'void TakeSnapshot();',
])
require("mental_cpp", [
    '#include "../match.hpp"', 'void MentalImage::TakeSnapshot()',
    'match->GetTeam(0)->GetActivePlayers(allPlayers);',
    'match->GetTeam(1)->GetActivePlayers(allPlayers);',
    'UpdateBallPredictions();',
    'match->GetBall()->GetPredictionArray(ballPredictions);',
])

require("sources", [
    'set(GAME_SOURCES', 'src/onthepitch/match.cpp',
    'src/onthepitch/team.cpp', 'src/onthepitch/ball.cpp',
    'src/onthepitch/AIsupport/mentalimage.cpp',
])
require("cmake", [
    'option(GAMEPLAYFOOTBALL_BUILD_GAME',
    'if(GAMEPLAYFOOTBALL_BUILD_GAME)',
    'add_library(gamelib ${GAME_SOURCES} ${GAME_HEADERS})',
])

print("HEADLESS_PRODUCER_DEPENDENCY_AUDIT_PASS")
print("Confirmed: Match owns scene/runtime construction and the ordered tick.")
print("Confirmed: Team/Player/Ball retain HID, scene, audio or global-runtime coupling.")
print("Confirmed: MentalImage capture reads live Match/Team/Player/Ball objects.")
print("Confirmed: current CMake groups these sources under the full game build.")
print("Not proven: transitive include closure, extracted headless compile, or live WASM tick.")
