# League-Soccer Web Port — isolated experiment

Branch: `experiment/league-soccer-web-port`

This experiment does not change the live Pitch11 game or `main`.

## Audit result

Pitch11 already contains a tested JavaScript adaptation of the upstream League-Soccer ball physics:

- `engine/league-soccer-ballphysics.mjs`
- `engine/league-soccer-ballphysics.test.mjs`

That implementation is already part of `main`; do not create a second ball-physics system.

The candidate's match simulation is C++ and is coupled to native SDL/scene/UI/rendering classes. The browser port should therefore focus on reusable, engine-independent gameplay logic and a web runtime bridge—not try to upload the native OpenGL executable to Pages.

## Next port targets

1. Inspect the existing Pitch11 simulation and adapter boundaries.
2. Identify one self-contained League-Soccer rule or AI module that Pitch11 does not already implement.
3. Port it into the existing engine structure and add regression tests.
4. Only then connect the port to the live browser match loop on this branch.

## Safety

No files in `main` were changed. Do not merge this branch into `main` until the port has been tested in the browser and on mobile.
