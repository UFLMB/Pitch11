import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const read = path => readFile(new URL(path, import.meta.url), "utf8");

test("match entry point exposes custom animation assignment and clear operations", async () => {
  const index = await read("../index.html");
  assert.match(index, /window\.P11SetCustomCharacterAnimation=/);
  assert.match(index, /player\.customAnimationData=documentData/);
  assert.match(index, /player\.customAnimationToken=revision/);
  assert.match(index, /window\.P11ClearCustomCharacterAnimation=/);
  assert.match(index, /p11AnimationImport\.accept="\.json,application\/json"/);
  assert.match(index, /p11AnimationLoad\.addEventListener\("click",\(\)=>p11AnimationImport\.click\(\)\)/);
  assert.match(index, /window\.P11SetCustomCharacterAnimation\(documentData,"all"\)/);
});

test("legacy player mapping forwards custom animation data to the skinned renderer", async () => {
  const mapping = await read("./player-model-state.mjs");
  const renderer = await read("./match-player-renderer.mjs");
  assert.match(mapping, /customAnimationData: player\.customAnimationData/);
  assert.match(mapping, /customAnimationToken: Number\.isFinite\(player\.customAnimationToken\)/);
  assert.match(renderer, /state\.customAnimationData/);
  assert.match(renderer, /createCustomCharacterAnimationClip\(customData/);
});

test("invalid custom animation documents fall back without breaking the renderer update", async () => {
  const renderer = await read("./match-player-renderer.mjs");
  assert.match(renderer, /catch \(error\) \{\s+entry\.customAnimationClip = null;/);
  assert.match(renderer, /if \(!clip\) \{\s+if \(this\.modelSource === "mixamo-fbx"\)/);
});
