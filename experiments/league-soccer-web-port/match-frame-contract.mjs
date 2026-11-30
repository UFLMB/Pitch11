// Versioned renderer-facing snapshot contract for a future headless League-Soccer core.
// This validates data only; it does not simulate players or claim that Match emits snapshots.
export const MATCH_FRAME_SCHEMA_VERSION = 1;

export const MATCH_FRAME_PHASES = Object.freeze([
  "preMatch", "firstHalf", "halfTime", "secondHalf", "fullTime",
  "firstExtraTime", "extraTimeBreak", "secondExtraTime", "penalties", "final"
]);

function finite(value, label) {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    throw new TypeError(`${label} must be a finite number`);
  }
  return value;
}

function vector3(value, label) {
  if (!Array.isArray(value) || value.length !== 3) {
    throw new TypeError(`${label} must be a three-number array`);
  }
  return Object.freeze(value.map((part, index) => finite(part, `${label}[${index}]`)));
}

function nonNegativeInteger(value, label) {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new RangeError(`${label} must be a non-negative safe integer`);
  }
  return value;
}

/**
 * Validate and copy one upstream-coordinate match snapshot.
 * Units: metres, seconds-independent match clock in milliseconds, radians.
 * Coordinates: X/Y ground plane and Z vertical, matching League-Soccer.
 */
export function createMatchFrameSnapshot(input) {
  if (!input || typeof input !== "object") {
    throw new TypeError("A match frame object is required");
  }
  if (!MATCH_FRAME_PHASES.includes(input.phase)) {
    throw new RangeError("Unknown match phase");
  }
  if (!Array.isArray(input.score) || input.score.length !== 2) {
    throw new TypeError("score must contain exactly two team scores");
  }
  if (!input.ball || typeof input.ball !== "object") {
    throw new TypeError("ball state is required");
  }
  if (!Array.isArray(input.players) || input.players.length > 22) {
    throw new RangeError("players must be an array containing at most 22 players");
  }

  const seen = new Set();
  const players = input.players.map((player, index) => {
    if (!player || typeof player !== "object") {
      throw new TypeError(`players[${index}] must be an object`);
    }
    const teamId = player.teamId;
    if (teamId !== 0 && teamId !== 1) {
      throw new RangeError(`players[${index}].teamId must be 0 or 1`);
    }
    const playerId = nonNegativeInteger(player.playerId, `players[${index}].playerId`);
    const identity = `${teamId}:${playerId}`;
    if (seen.has(identity)) throw new RangeError(`duplicate player identity ${identity}`);
    seen.add(identity);
    if (typeof player.active !== "boolean") {
      throw new TypeError(`players[${index}].active must be boolean`);
    }
    return Object.freeze({
      teamId,
      playerId,
      active: player.active,
      position: vector3(player.position, `players[${index}].position`),
      velocity: vector3(player.velocity, `players[${index}].velocity`),
      heading: finite(player.heading, `players[${index}].heading`)
    });
  });

  const ball = Object.freeze({
    position: vector3(input.ball.position, "ball.position"),
    velocity: vector3(input.ball.velocity, "ball.velocity")
  });

  return Object.freeze({
    schemaVersion: MATCH_FRAME_SCHEMA_VERSION,
    tick: nonNegativeInteger(input.tick, "tick"),
    matchTimeMs: nonNegativeInteger(input.matchTimeMs, "matchTimeMs"),
    phase: input.phase,
    score: Object.freeze(input.score.map((value, index) =>
      nonNegativeInteger(value, `score[${index}]`))),
    ball,
    players: Object.freeze(players)
  });
}
