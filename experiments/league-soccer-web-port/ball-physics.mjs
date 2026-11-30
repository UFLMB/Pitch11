// Derived from League-Soccer / GameplayFootball, src/onthepitch/ballphysics.cpp
// Copyright 2019 Google LLC & Bastiaan Konings
// Licensed under Apache-2.0; see ../../LICENSES/Apache-2.0.txt.
// This is a JavaScript port of the source routine, not a rewrite of the game engine.

export const DEFAULT_BALL_PHYSICS_CONFIG = Object.freeze({
  ballRadius: 0.11,
  bounce: 0.64,
  linearBounce: 0.05,
  drag: 0.017,
  friction: 0.06,
  linearFriction: 1.55,
  gravity: -9.81,
  grassHeight: 0.025,
  wind: Object.freeze([0, 0, 0]),
  wetness: 0,
});

const clamp = (value, min, max) => Math.min(Math.max(value, min), max);
const length3 = (v) => Math.hypot(v[0], v[1], v[2]);

/**
 * Mutates state.position and state.momentum in-place, matching the C++ routine.
 * Coordinates are [x, y, z], with z vertical. timeStep_s is seconds.
 * Returns { frictionFactor, grassInfluenceBias }.
 */
export function applyBallMotionForces(state, config = {}, timeStep_s) {
  if (!state?.position || !state?.momentum ||
      state.position.length < 3 || state.momentum.length < 3) {
    throw new TypeError('state.position and state.momentum must be 3-element arrays');
  }
  if (!Number.isFinite(timeStep_s) || timeStep_s < 0) {
    throw new RangeError('timeStep_s must be a finite non-negative number');
  }

  const c = { ...DEFAULT_BALL_PHYSICS_CONFIG, ...config };
  c.wind = config.wind ?? DEFAULT_BALL_PHYSICS_CONFIG.wind;
  const p = state.position;
  const m = state.momentum;
  const interaction = { frictionFactor: 0, grassInfluenceBias: 0 };

  m[2] += c.gravity * timeStep_s;

  const speed = length3(m);
  const draggedSpeed = speed - c.drag * speed ** 2 * timeStep_s;
  if (speed > 0) {
    const scale = draggedSpeed / speed;
    m[0] *= scale;
    m[1] *= scale;
    m[2] *= scale;
  } else {
    m[0] = m[1] = m[2] = 0;
  }

  const ballBottom = p[2] - c.ballRadius;
  interaction.grassInfluenceBias = clamp(1 - ballBottom / c.grassHeight, 0, 1) ** 0.7;

  const airborneFactor = 1 - interaction.grassInfluenceBias;
  m[0] += c.wind[0] * airborneFactor * timeStep_s;
  m[1] += c.wind[1] * airborneFactor * timeStep_s;
  m[2] += c.wind[2] * airborneFactor * timeStep_s;

  if (p[2] < c.ballRadius) {
    if (m[2] < 0) {
      interaction.frictionFactor = clamp((-m[2] - 0.5) / 12, 0, 1);
      m[2] = Math.max(-m[2] * c.bounce - c.linearBounce, 0);
    }
    p[2] = c.ballRadius;
  }

  if (p[2] < c.ballRadius + c.grassHeight) {
    const wetnessFrictionScale = 1 - clamp(c.wetness, 0, 1) * 0.5;
    const adaptedFriction = c.friction * interaction.grassInfluenceBias * wetnessFrictionScale;
    const vx = m[0];
    const vy = m[1];
    const velo = Math.hypot(vx, vy);
    let newVelo = velo - adaptedFriction * velo ** 2 * timeStep_s;
    newVelo = clamp(
      newVelo - c.linearFriction * interaction.grassInfluenceBias *
        wetnessFrictionScale * timeStep_s,
      0,
      100000,
    );
    if (velo > 0) {
      const scale = newVelo / velo;
      m[0] = vx * scale;
      m[1] = vy * scale;
    } else {
      m[0] = 0;
      m[1] = 0;
    }
  }

  return interaction;
}
