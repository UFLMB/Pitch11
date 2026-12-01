# Browser-port integration boundary (working plan)

Status: integration boundary plus a tested native `IHIDevice` web-frame adapter. The adapter is not yet attached to a constructed `Match` or browser runtime.

## Authority rule

League-Soccer / GameplayFootball owns match state and gameplay behavior. Pitch11 provides the browser host, compatible content, rendering/presentation and controls. Pitch11's existing live simulation must not be used as the authority for this port.

## Current input adapter status

- Implemented on the experiment branch: `LSWebFrameHIDevice` implements upstream `IHIDevice`; frame buttons/axes and previous button states are covered by native contract tests. `LSWebControllerSlot` owns the device and appends its stable pointer to the existing `std::vector<IHIDevice*>` consumed by `Match`; it exposes the controller index for side selection.
- Implemented: tick-context validation/routing helper and callback bridge. The bridge now queries the current native selected-player ID every simulation tick, routes that player's frame, clears input when no player is selected, and then invokes the supplied simulation tick callback.
- Not implemented: browser host creates/owns the device, passes it through `Match`'s controller vector, calls `Match::Process()` from a browser loop, or delivers selected team/controller input end-to-end. The host must retain `LSWebControllerSlot` for the full lifetime of `Match`, pass the controller vector into `Match`, and choose the returned controller index for the intended side. The selected-player callback must be wired to that team's `HumanGamer::GetSelectedPlayerID()` and the simulation callback to the actual authoritative tick; tests currently validate the bridge with stand-in callbacks.
- Important upstream behavior: `Match` receives `std::vector<IHIDevice*>`; `UpdateControllerSetup()` attaches each device to a `HumanGamer`; `HumanGamer`'s `HumanController` is reassigned to the selected player during player switching. Therefore live browser input should normally be routed to the human gamer/controller slot, not hard-bound to a player ID that changes during gameplay.

\n### Native controller hookup sketch\n\n```cpp\nLSWebControllerSlot webSlot;\nstd::vector<IHIDevice*> controllers = existingControllers;\nwebSlot.AppendTo(controllers);\n// Construct Match with controllers; retain webSlot until Match is destroyed.\n// After Match::UpdateControllerSetup(), get the HumanGamer assigned to\n// webSlot.ControllerIndex() and bind its selection callback:\n// binding.get_selected_player_id = ls_web_selected_player_id;\n// binding.controller_user_data = humanGamer;\n```\n\n`ls_web_selected_player_id` is implemented in `league-soccer-web-human-gamer-selection.hpp`. The actual host must connect the matching HumanGamer and call the authoritative simulation tick; this sketch is not a running browser match.\n\n## Proposed runtime boundary

```text
Pitch11 browser host (menu/loading, input, WebGL renderer, audio, assets)
                  |
          narrow gameplay bridge
                  |
League-Soccer gameplay core (match clock, teams/players, decisions, ball)
                  |
      immutable frame/state snapshot
                  |
Pitch11 Three.js presentation (player/kit, ball, pitch, stadium, camera)
```

The bridge must not let rendering code mutate authoritative gameplay state directly. Inputs are commands (move/press/pass/shoot/pause); gameplay returns state snapshots/events (player transforms, ball transform, possession, score, phase, whistle/goal events).

## Candidate Pitch11 reuse (subject to compatibility and asset audit)

| Pitch11 component | Planned treatment |
|---|---|
| Stadium/pitch and goal assets | Reuse as renderer content; verify scale, coordinate axes and collision bounds |
| `input/player-model-candidate/character.fbx` and kit pipeline | Reuse for visuals only; map upstream player animation/state to available clips |
| Celebration / rally animation | Reuse as event-driven presentation after authoritative goal event |
| Menu, loading screen, match HUD and audio | Keep as host/presentation; bind to core match phases and events |
| Stadium Viewer | Keep as content/preview tool; edits must feed the same stadium asset/config used by browser match |
| Existing Pitch11 simulation | Do not make authoritative; retire or leave isolated after migration |
| Existing League-Soccer ball-physics adaptation | Treat as provisional only; compare against pinned upstream C++ behavior before adopting |
| Match clock module | Keep as a tested port, then wire to the upstream-based match lifecycle |

## First vertical slice

1. Build pinned upstream physics/math for WASM (current CI probe).
2. Make a tiny WASM-callable wrapper with explicit POD input/output structs and no scene/audio/UI dependencies.
3. Add deterministic fixture tests: ground roll, airborne drag, bounce, wind, wet ground and zero-speed edge.
4. Render one upstream-controlled ball in the Pitch11 Three.js pitch; no player AI yet.
5. Add one upstream-controlled player, then 22 players and match lifecycle.
6. Only after parity and stability, integrate Pitch11 stadium/player/kit/animation assets.

## Coordinate contract (must be verified, not assumed)

- Upstream source uses Z as vertical in ball physics.
- Pitch11 browser scene may use Y as vertical; convert at the bridge boundary exactly once.
- Document units and pitch axes; verify ball radius and pitch dimensions from source assets.
- Never alter existing live-game ball size/physics to fit this experiment.

## Exit criteria for this checkpoint

- No live or main-branch changes.
- Upstream source revision pinned.
- The WASM build probe succeeds.
- Wrapper tests compare against upstream C++ reference outputs within a stated float tolerance.
- Browser demo shows state produced by upstream code, not a handwritten imitation.
