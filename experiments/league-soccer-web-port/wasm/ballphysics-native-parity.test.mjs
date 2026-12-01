import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import { createLeagueSoccerPhysicsBridge } from "./league-soccer-physics-bridge.mjs";

const require = createRequire(import.meta.url);
const createLeagueSoccerPhysics = require(process.argv[2]);
const executable = process.env.LEAGUE_SOCCER_BALL_REFERENCE;
assert.ok(executable, "LEAGUE_SOCCER_BALL_REFERENCE must point to the native reference executable");

const native = spawnSync(executable, [], { encoding: "utf8" });
assert.equal(native.status, 0, `native ball reference failed: ${native.stderr}`);
const nativeRows = new Map(native.stdout.trim().split(/\r?\n/).map(line => {
  const [name, ...values] = line.split(",");
  return [name, values.map(Number)];
}));

const Module = await createLeagueSoccerPhysics();
const bridge = createLeagueSoccerPhysicsBridge(Module);
// Capture the exact pinned-upstream defaults once. Each case is applied from\n// this baseline so setConfig() cannot leak overrides from a previous case.\nconst defaultConfig = bridge.getConfig();\nconst cases = [
  { name: "ground", ball: { x: 0, y: 0, z: 0.11, vx: 10, vy: 0, vz: 0 }, config: { drag: 0, gravity: 0 } },
  // setConfig applies overrides to the existing config; restore upstream drag
  // explicitly because the preceding ground-roll case disabled it.
  { name: "air_drag", ball: { x: 0, y: 0, z: 10, vx: 10, vy: 0, vz: 0 }, config: { drag: 0.017, gravity: 0, friction: 0, linearFriction: 0 } },
  { name: "wind", ball: { x: 0, y: 0, z: 10, vx: 0, vy: 0, vz: 0 }, config: { drag: 0, gravity: 0, windX: 2, windY: -1, windZ: 0 } },
  { name: "dry", ball: { x: 0, y: 0, z: 0.11, vx: 10, vy: 0, vz: 0 }, config: { drag: 0, gravity: 0, wetness: 0 } },
  { name: "wet", ball: { x: 0, y: 0, z: 0.11, vx: 10, vy: 0, vz: 0 }, config: { drag: 0, gravity: 0, wetness: 1 } },
  { name: "bounce", ball: { x: 0, y: 0, z: 0.05, vx: 0, vy: 0, vz: -10 }, config: { gravity: 0, drag: 0 } }
];

try {
  for (const testCase of cases) {
    const expected = nativeRows.get(testCase.name);
    assert.ok(expected, `missing native reference case: ${testCase.name}`);
    bridge.setConfig({ ...defaultConfig, ...testCase.config });
    const ball = { ...testCase.ball };
    const interaction = bridge.step(ball, 0.1);
    const actual = [ball.x, ball.y, ball.z, ball.vx, ball.vy, ball.vz,
      interaction.frictionFactor, interaction.grassInfluenceBias];
    assert.equal(actual.length, expected.length, `${testCase.name}: field count`);
    actual.forEach((value, index) => {
      assert.ok(Number.isFinite(value), `${testCase.name}[${index}] must be finite`);
      assert.ok(Math.abs(value - expected[index]) <= 2e-5,
        `${testCase.name}[${index}] native=${expected[index]} wasm=${value}`);
    });
  }
  process.stdout.write("League-Soccer native-to-WASM ball-physics parity: PASS\\n");
} finally {
  bridge.dispose();
}
