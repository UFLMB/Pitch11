// Versioned DTO for the upstream PlayerCommand -> Humanoid animation-selection boundary.
// Mirrors src/gamedefines.hpp at upstream SHA 087414cde936c3e26ed0b8c244d9d85425ec5657.
// This validates/copies commands only; it does not generate AI decisions or select animations.
export const PLAYER_COMMAND_SCHEMA_VERSION = 1;

export const PLAYER_COMMAND_FUNCTIONS = Object.freeze([
  "none", "movement", "ballControl", "trap", "shortPass", "longPass",
  "highPass", "header", "shot", "deflect", "catch", "interfere",
  "trip", "sliding", "special"
]);

export const PLAYER_COMMAND_STRICT_MOVEMENT = Object.freeze([
  "false", "true", "dynamic"
]);

const finite = (value, label) => {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    throw new TypeError(`${label} must be a finite number`);
  }
  return value;
};

const integer = (value, label, min = 0, max = Number.MAX_SAFE_INTEGER) => {
  if (!Number.isSafeInteger(value) || value < min || value > max) {
    throw new RangeError(`${label} must be an integer from ${min} to ${max}`);
  }
  return value;
};

const boolean = (value, label) => {
  if (typeof value !== "boolean") throw new TypeError(`${label} must be boolean`);
  return value;
};

const vector3 = (value, label) => {
  if (!Array.isArray(value) || value.length !== 3) {
    throw new TypeError(`${label} must be a three-number array`);
  }
  return Object.freeze(value.map((part, index) => finite(part, `${label}[${index}]`)));
};

const nullablePlayerId = (value, label) =>
  value === null ? null : integer(value, label);

function copyTouchInfo(value, label) {
  if (!value || typeof value !== "object") throw new TypeError(`${label} is required`);
  return Object.freeze({
    inputDirection: vector3(value.inputDirection, `${label}.inputDirection`),
    inputPower: finite(value.inputPower, `${label}.inputPower`),
    autoDirectionBias: finite(value.autoDirectionBias, `${label}.autoDirectionBias`),
    autoPowerBias: finite(value.autoPowerBias, `${label}.autoPowerBias`),
    desiredDirection: vector3(value.desiredDirection, `${label}.desiredDirection`),
    desiredPower: finite(value.desiredPower, `${label}.desiredPower`),
    targetPlayerId: nullablePlayerId(value.targetPlayerId, `${label}.targetPlayerId`),
    forcedTargetPlayerId: nullablePlayerId(value.forcedTargetPlayerId, `${label}.forcedTargetPlayerId`)
  });
}

function copyCommand(command, index) {
  const label = `commands[${index}]`;
  if (!command || typeof command !== "object") throw new TypeError(`${label} must be an object`);
  if (!PLAYER_COMMAND_FUNCTIONS.includes(command.desiredFunctionType)) {
    throw new RangeError(`${label}.desiredFunctionType is unknown`);
  }
  if (!PLAYER_COMMAND_STRICT_MOVEMENT.includes(command.strictMovement)) {
    throw new RangeError(`${label}.strictMovement is unknown`);
  }
  const useTouchInfo = boolean(command.useTouchInfo, `${label}.useTouchInfo`);
  const modifier = integer(command.modifier, `${label}.modifier`, 0, 31);
  return Object.freeze({
    desiredFunctionType: command.desiredFunctionType,
    useDesiredMovement: boolean(command.useDesiredMovement, `${label}.useDesiredMovement`),
    desiredDirection: vector3(command.desiredDirection, `${label}.desiredDirection`),
    strictMovement: command.strictMovement,
    desiredVelocityFloat: finite(command.desiredVelocityFloat, `${label}.desiredVelocityFloat`),
    useDesiredLookAt: boolean(command.useDesiredLookAt, `${label}.useDesiredLookAt`),
    desiredLookAt: vector3(command.desiredLookAt, `${label}.desiredLookAt`),
    useTouchInfo,
    touchInfo: useTouchInfo ? copyTouchInfo(command.touchInfo, `${label}.touchInfo`) : null,
    onlyDeflectAnimsThatPickupBall: boolean(command.onlyDeflectAnimsThatPickupBall, `${label}.onlyDeflectAnimsThatPickupBall`),
    useTripType: boolean(command.useTripType, `${label}.useTripType`),
    tripType: integer(command.tripType, `${label}.tripType`, 0),
    useDesiredTripDirection: boolean(command.useDesiredTripDirection, `${label}.useDesiredTripDirection`),
    desiredTripDirection: vector3(command.desiredTripDirection, `${label}.desiredTripDirection`),
    useSpecialVar1: boolean(command.useSpecialVar1, `${label}.useSpecialVar1`),
    specialVar1: integer(command.specialVar1, `${label}.specialVar1`, -2147483648, 2147483647),
    useSpecialVar2: boolean(command.useSpecialVar2, `${label}.useSpecialVar2`),
    specialVar2: integer(command.specialVar2, `${label}.specialVar2`, -2147483648, 2147483647),
    modifier
  });
}

/** Create a deeply immutable, pointer-free command frame for one player. */
export function createPlayerCommandFrame(input) {
  if (!input || typeof input !== "object") throw new TypeError("A player command frame is required");
  if (!Array.isArray(input.commands) || input.commands.length > 64) {
    throw new RangeError("commands must be an array containing at most 64 entries");
  }
  return Object.freeze({
    schemaVersion: PLAYER_COMMAND_SCHEMA_VERSION,
    tick: integer(input.tick, "tick"),
    teamId: integer(input.teamId, "teamId", 0, 1),
    playerId: integer(input.playerId, "playerId"),
    commands: Object.freeze(input.commands.map(copyCommand))
  });
}
