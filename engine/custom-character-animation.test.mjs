import test from "node:test";
import assert from "node:assert/strict";
import * as THREE from "../vendor/three/build/three.module.js";
import { createCustomCharacterAnimationClip } from "./custom-character-animation.mjs";

function makeRig() {
  const root = new THREE.Bone();
  root.name = "mixamorig:Hips";
  const spine = new THREE.Bone();
  spine.name = "mixamorig:Spine";
  root.add(spine);
  return [root, spine];
}

function document(overrides = {}) {
  return {
    format: "PITCH11_ANIMATION_V1",
    name: "Test stride",
    duration: 2,
    tracks: [{
      bone: "mixamorig:Hips",
      keys: [
        { time: 0, position: [0, 0, 0], quaternion: [0, 0, 0, 1] },
        { time: 1, position: [0, 0.1, 0], quaternion: [0, 0.1, 0, 0.995] }
      ]
    }],
    ...overrides
  };
}

test("compiles Character Studio tracks to runtime position and quaternion tracks", () => {
  const clip = createCustomCharacterAnimationClip(document(), makeRig());
  assert.equal(clip.name, "Test stride");
  assert.equal(clip.duration, 2);
  assert.equal(clip.tracks.length, 2);
  assert.equal(clip.tracks[0].name, "mixamorig:Hips.position");
  assert.equal(clip.tracks[1].name, "mixamorig:Hips.quaternion");
  assert.equal(clip.userData.p11CustomAnimation, true);
});

test("normalizes imported Mixamo bone aliases", () => {
  const rig = makeRig();
  const clip = createCustomCharacterAnimationClip(document({
    tracks: [{ bone: "Hips", keys: [{ time: 0, position: [0,0,0], quaternion: [0,0,0,1] }] }]
  }), rig);
  assert.equal(clip.tracks[0].name, "mixamorig:Hips.position");
});

test("rejects unsupported documents and empty skeleton tracks", () => {
  assert.throws(() => createCustomCharacterAnimationClip({ format: "bad", tracks: [] }, makeRig()), /Unsupported/);
  assert.throws(() => createCustomCharacterAnimationClip(document({ tracks: [] }), makeRig()), /no valid tracks/);
});

test("drops invalid keyframes and rejects oversized tracks", () => {
  const clip = createCustomCharacterAnimationClip(document({
    tracks: [{ bone: "Hips", keys: [
      { time: 0, position: [0,0,0], quaternion: [0,0,0,1] },
      { time: 8, position: [0,0,0], quaternion: [0,0,0,1] },
      { time: 1, position: [0,0,0], quaternion: [0,0,0,0] }
    ] }]
  }), makeRig());
  assert.equal(clip.tracks[0].times.length, 1);
  assert.throws(() => createCustomCharacterAnimationClip(document({
    tracks: [{ bone: "Hips", keys: Array.from({length: 2001}, (_, time) => ({
      time: time / 2000, position: [0,0,0], quaternion: [0,0,0,1]
    })) }]
  }), makeRig()), /2,000/);
});

test("compiled custom animation drives a real Three.js skeleton through an AnimationMixer", () => {
  const bones = makeRig();
  const root = bones[0];
  const character = new THREE.Group();
  character.add(root);
  const clip = createCustomCharacterAnimationClip(document(), bones);
  const mixer = new THREE.AnimationMixer(character);
  const action = mixer.clipAction(clip);
  action.setLoop(THREE.LoopOnce, 1);
  action.clampWhenFinished = true;
  action.play();
  mixer.update(0.5);
  assert.ok(root.position.y > 0.045 && root.position.y < 0.055,
    "the imported Hips position keyframes must be evaluated by the mixer");
  assert.ok(Math.abs(root.quaternion.y) > 0.04,
    "the imported Hips quaternion keyframes must be evaluated by the mixer");
  mixer.stopAllAction();
});
