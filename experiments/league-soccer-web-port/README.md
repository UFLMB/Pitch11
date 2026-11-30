# League-Soccer Web Port — isolated experiment

Branch: `experiment/league-soccer-web-port`

This experiment does not change the live Pitch11 game or `main`.

## Pitch11 already has a web match prototype

The existing `engine/simulation.mjs` is a DOM- and renderer-independent 22-player match simulation. It includes formations, player/team AI, movement, passing, shooting, tackles, goalkeeper saves, ball contacts, goal-frame collisions, offside, fouls/restarts, weather, and snapshots.

`simulation-lab.html` plus `engine/simulation-lab.mjs` already render a Three.js 3D 11v11 lab with keyboard and mobile controls. The `Pitch11SimulationAdapter` maps its metre-based simulation to the legacy world, but the live `pitch11.html` does not import this simulation yet. It remains a separate prototype.

Pitch11 also already contains the upstream League-Soccer ball-physics adaptation at `engine/league-soccer-ballphysics.mjs` with its own tests. Do not duplicate that module.

## First unique system ported

`match-clock.mjs` ports the engine-independent `src/onthepitch/matchclock.hpp` from League-Soccer / GameplayFootball. It adds:
- minute and stoppage-time display helpers;
- stoppage-time calculation;
- half-time/full-time transitions;
- extra time and extra-time break;
- penalty shootout state and tie handling.

Period lengths are configurable for tests; defaults retain upstream 45-minute halves and 15-minute extra-time periods.

Run tests from this directory:

```sh
node --test match-clock.test.mjs
```

## Current limitation and next integration step

The match-clock module is tested but is **not yet wired into** `FootballSimulation` or the 3D lab. Next step is to integrate it on this experiment branch while preserving the existing simulation API and its fixed-step update behavior. Only after tests and browser validation should it be considered for the live game.
