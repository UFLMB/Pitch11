import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const runtime = readFileSync(new URL('../stadium-runtime.js', import.meta.url), 'utf8');

test('imported football goal replaces the procedural match goal at both ends', () => {
  assert.match(runtime, /\.\/assets\/football-goal-test\.glb/);
  assert.match(runtime, /PITCH 11 imported goal \+X/);
  assert.match(runtime, /PITCH 11 imported goal -X/);
  assert.match(runtime, /productionGoal:true/);
  assert.match(runtime, /goalModels\.push/);
  assert.doesNotMatch(runtime, /new THREE\.LineSegments\(geometry,material\)/);
});

test('imported goal dimensions remain configurable through the existing stadium API', () => {
  assert.match(runtime, /function setGoalDimensions\(/);
  assert.match(runtime, /entry\.model\.scale\.set\(entry\.baseScale\.x\*ratios\.x,entry\.baseScale\.y\*ratios\.y,entry\.baseScale\.z\*ratios\.z\)/);
  assert.match(runtime, /setGoalDimensions\(\);addFlags\(\)/);
});
