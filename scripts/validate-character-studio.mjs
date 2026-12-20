import { readFile, access, writeFile } from "node:fs/promises";
import { spawnSync } from "node:child_process";
import path from "node:path";

const pagePath = path.resolve("character-studio.html");
const geometryPath = path.resolve("engine/procedural-character-geometry.mjs");
const page = await readFile(pagePath, "utf8");
const geometry = await readFile(geometryPath, "utf8");
const rendererPath = path.resolve("engine/match-player-renderer.mjs");
const renderer = await readFile(rendererPath, "utf8");
const pageModule = page.match(/<script type="module">([\s\S]*?)<\/script>/i);
if (!pageModule) throw new Error("Character Geometry Studio module script is missing.");
if (!page.includes("createProceduralCharacterGeometry") || !page.includes("./engine/procedural-character-geometry.mjs")) {
  throw new Error("Character Studio must use the shared procedural geometry module.");
}
if (geometry.includes("bodyRadius(bone.name, style, proportion) / root.scale")) {
  throw new Error("Terminal sphere radii must stay in world units after the root inverse transform.");
}

const pageCheckPath = "/tmp/pitch11-character-studio-check.mjs";
await writeFile(pageCheckPath, pageModule[1]);
for (const [label, target] of [["Character Studio", pageCheckPath], ["Procedural geometry module", geometryPath]]) {
  const result = spawnSync(process.execPath, ["--check", target], { encoding: "utf8" });
  if (result.status !== 0) throw new Error(result.stderr || result.stdout || label + " syntax check failed.");
}
const browserSyntax = spawnSync(process.execPath, ["--check", path.resolve("scripts/character-studio-browser-smoke.mjs",
  "scripts/match-player-renderer-browser-smoke.mjs",
  "match-player-renderer-smoke.html")], { encoding: "utf8" });
if (browserSyntax.status !== 0) throw new Error(browserSyntax.stderr || browserSyntax.stdout || "Character Studio browser smoke test syntax check failed.");
const rendererBrowserSyntax = spawnSync(process.execPath, ["--check", path.resolve("scripts/match-player-renderer-browser-smoke.mjs")], { encoding: "utf8" });
if (rendererBrowserSyntax.status !== 0) throw new Error(rendererBrowserSyntax.stderr || rendererBrowserSyntax.stdout || "Match renderer browser smoke test syntax check failed.");
const rendererSyntax = spawnSync(process.execPath, ["--check", rendererPath], { encoding: "utf8" });
if (rendererSyntax.status !== 0) throw new Error(rendererSyntax.stderr || rendererSyntax.stdout || "Match player renderer syntax check failed.");

const requiredPaths = [
  "engine/mixamo-track-binding.mjs",
  "engine/procedural-character-geometry.mjs",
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

const pageTokens = [
  "createProceduralCharacterGeometry",
  "SEMI-REALISTIC CHARACTER GEOMETRY",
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
  "result.mesh.computeBoundingBox()",
  "Skeleton span · world",
  "Skinned bounds · local",
  "node.userData?.p11Generated",
  "geometries.forEach(geometry=>geometry.dispose())",
  "materials.forEach(material=>material.dispose())"
];
for (const token of pageTokens) {
  if (!page.includes(token)) throw new Error("Character Studio required feature is missing: " + token);
}

const geometryTokens = [
  "export function createProceduralCharacterGeometry(root, options = {})",
  "new THREE.SkinnedMesh(geometry, materials)",
  "new THREE.CapsuleGeometry",
  "function segmentShape(name)",
  "function materialIndex(name)",
  "skinWeights.push(1 - t, t, 0, 0)",
  "new THREE.Skeleton(bones)",
  "P11_Hair_Cap",
  "P11_Eye_White",
  "P11_Nose",
  "P11_Hair_Front",
  "P11_Ear",
  "const headBone = bones.find",
  "P11_Shirt_Torso",
  "P11_Shorts_Waist",
  "P11_Shirt_Shoulder",
  "const addBoneVolume =",
  "P11_Shorts_Thigh",
  "P11_Forearm",
  "P11_Shirt_Sleeve",
  "P11_Sock_Calf",
  "P11_Boot_Toe",
  "P11_Boot_Sole",
  "const headScale = headBone.getWorldScale",
  "const worldScale = bone.getWorldScale",
  "mesh.userData.p11GeneratedCharacter = true",
  "part.userData.p11AnatomyForm = true"
];
for (const token of geometryTokens) {
  if (!geometry.includes(token)) throw new Error("Procedural geometry feature is missing: " + token);
}
console.log("Character Studio and shared procedural geometry module syntax, rigging hooks, and source/animation dependencies validated.");

const rendererTokens = [
  "createProceduralCharacterGeometry",
  "this.proceduralGeometry",
  "p11GeneratedCharacter",
  "generatedParts = [\"skin\", \"shirt\", \"shorts\", \"socks\", \"shoes\"]",
  "if (!node.isMesh || !node.visible) return;",
  "node.userData?.p11AnatomyForm"
];
for (const token of rendererTokens) {
  if (!renderer.includes(token)) throw new Error("Match renderer procedural integration is missing: " + token);
}
