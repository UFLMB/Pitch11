# League-Soccer Web Port — isolated experiment

This folder is an isolated browser-port experiment on the branch
`experiment/league-soccer-web-port`. It is not wired into the live Pitch11 game
and does not change `main`.

## Current step

- Port the source project's small, engine-independent simulation routines first.
- Keep source attribution and Apache-2.0 terms for derived code.
- Test each port before connecting it to a browser match loop.

## First module

`ball-physics.mjs` is a JavaScript port of
`awest813/League-Soccer/src/onthepitch/ballphysics.cpp`. It retains the
source routine's gravity, quadratic drag, wind, ground bounce, grass influence,
and wetness-adjusted friction. State vectors are mutable 3-element arrays
`[x, y, z]`, with `z` vertical.

Run the unit tests from this directory:

```sh
node --test ball-physics.test.mjs
```

## Important limitation

This is a verified first simulation-module port, **not yet a playable web game**.
The original game is C++/SDL2/OpenGL with native scene, animation, input, and UI
systems. The browser build still needs a web render/input layer and a match loop;
the native renderer cannot simply be uploaded to GitHub Pages.
