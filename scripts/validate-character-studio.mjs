import { readFile, access, writeFile } from "node:fs/promises";
import { spawnSync } from "node:child_process";
import path from "node:path";

const pagePath = path.resolve("character-studio.html");
const page = await readFile(pagePath, "utf8");
const moduleMatch = page.match(/<script type="module">([\s\S]*?)<\/script>/i);
if (!moduleMatch) throw new Error("Character Geometry Studio module script is missing.");
if (!page.includes("import {CapsuleGeometry} from 'three';") || page.includes("three/addons/geometries/CapsuleGeometry.js")) {
  throw new Error("CapsuleGeometry must be imported from the pinned Three.js core module.");
}
if (page.includes("bodyRadius(bone.name,style,scale)/Math.max(1e-6,root.scale.x)")) {
  throw new Error("Terminal sphere radii must stay in world units after the root inverse transform.");
}

const modulePath = "/tmp/pitch11-character-studio-check.mjs";
await writeFile(modulePath, moduleMatch[1]);
const syntax = spawnSync(process.execPath, ["--check", modulePath], { encoding: "utf8" });
if (syntax.status !== 0) throw new Error(syntax.stderr || syntax.stdout || "Character Studio module syntax check failed.");
const browserSyntax = spawnSync(process.execPath, ["--check", path.resolve("scripts/character-studio-browser-smoke.mjs")], { encoding: "utf8" });
if (browserSyntax.status !== 0) throw new Error(browserSyntax.stderr || browserSyntax.stdout || "Character Studio browser smoke test syntax check failed.");

const requiredPaths = [
  "engine/mixamo-track-binding.mjs",
  "input/player-model-candidate/character.fbx",
  "input/player-package/offensive idle.fbx",
  "input/player-package/jog forward.fbx",
  "scripts/character-studio-browser-smoke.mjs"
];
for (const relativePath of requiredPaths) {
  try {
    await access(path.resolve(relativePath));
  } catch {
    throw new Error("Character Studio dependency is missing: " + relativePath);
  }
}
for (const token of [
  "normalizeMixamoTrackTargets",
  "new THREE.SkinnedMesh",
  "function makeMaterial(kind)",
  "function segmentShape(name)",
  "SEMI-REALISTIC CHARACTER GEOMETRY",
  "new THREE.Skeleton(bones)",
  "skinWeights.push(1-t,t,0,0)",
  "new GLTFExporter()",
  "PITCH11_Editable_Character.glb",
  "Own animation workshop",
  "new THREE.AnimationMixer(workingRoot)",
  "new THREE.VectorKeyframeTrack",
  "new THREE.QuaternionKeyframeTrack",
  "PITCH11_ANIMATION_V1",
  "2*1024*1024",
  "rotation.normalize()",
  "animations:[clip]",
  "evaluateCustomPose",
  "CAPTURE FULL POSE",
  "function captureFullPose()",
  "function deleteFullPose()",
  "function upsertBoneKey(bone,time)",
  "P11_Hair_Cap",
  "P11_Eye_White",
  "P11_Nose",
  "P11_Hair_Front",
  "P11_Ear",
  "const headBone=bones.find",
  "P11_Shirt_Torso",
  "P11_Shorts_Waist",
  "P11_Shirt_Shoulder",
  "const addBoneVolume=",
  "Attached anatomy / clothing forms",
  "P11_Shorts_Thigh",
  "P11_Forearm",
  "if(/hand|finger|thumb|head|neck|forearm/.test(n))return 0;",
  "P11_Shirt_Sleeve",
  "P11_Sock_Calf",
  "P11_Boot_Toe",
  "P11_Boot_Sole",
  "result.mesh.computeBoundingBox()",
  "Skeleton span · world",
  "Skinned bounds · local",
  "bodyRadius(bone.name,style,scale)",
  "rootInverse,worldMatrix",
  "const headWorldScale=",
  "const boneWorldScale=",
  "node.userData?.p11Generated",
  "geometries.forEach(geometry=>geometry.dispose())",
  "materials.forEach(material=>material.dispose())"
]) {
  if (!page.includes(token)) throw new Error("Character Studio required feature is missing: " + token);
}
console.log("Character Geometry Studio syntax, rigging hooks, and source/animation dependencies validated.");
