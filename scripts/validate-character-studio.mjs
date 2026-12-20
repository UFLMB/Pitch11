import { readFile, access, writeFile } from "node:fs/promises";
import { spawnSync } from "node:child_process";
import path from "node:path";

const pagePath = path.resolve("character-studio.html");
const geometryPath = path.resolve("engine/procedural-character-geometry.mjs");
const page = await readFile(pagePath, "utf8");
const geometry = await readFile(geometryPath, "utf8");
const rendererPath = path.resolve("engine/match-player-renderer.mjs");
const renderer = await readFile(rendererPath, "utf8");
const statePath = path.resolve("engine/player-model-state.mjs");
const state = await readFile(statePath, "utf8");
const runtimePath = path.resolve("stadium-runtime.js");
const runtime = await readFile(runtimePath, "utf8");
const indexPath = path.resolve("index.html");
const indexHtml = await readFile(indexPath, "utf8");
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
const browserSyntax = spawnSync(process.execPath, ["--check", path.resolve("scripts/character-studio-browser-smoke.mjs")], { encoding: "utf8" });
if (browserSyntax.status !== 0) throw new Error(browserSyntax.stderr || browserSyntax.stdout || "Character Studio browser smoke test syntax check failed.");
const rendererBrowserSyntax = spawnSync(process.execPath, ["--check", path.resolve("scripts/match-player-renderer-browser-smoke.mjs")], { encoding: "utf8" });
if (rendererBrowserSyntax.status !== 0) throw new Error(rendererBrowserSyntax.stderr || rendererBrowserSyntax.stdout || "Match renderer browser smoke test syntax check failed.");
const rendererSyntax = spawnSync(process.execPath, ["--check", rendererPath], { encoding: "utf8" });
if (rendererSyntax.status !== 0) throw new Error(rendererSyntax.stderr || rendererSyntax.stdout || "Match player renderer syntax check failed.");
for (const [label, target] of [["Player state module", statePath], ["Stadium runtime", runtimePath]]) {
  const result = spawnSync(process.execPath, ["--check", target], { encoding: "utf8" });
  if (result.status !== 0) throw new Error(result.stderr || result.stdout || label + " syntax check failed.");
}

const requiredPaths = [
  "engine/mixamo-track-binding.mjs",
  "engine/procedural-character-geometry.mjs",
  "input/player-model-candidate/character.fbx",
  "input/player-package/offensive idle.fbx",
  "input/player-package/jog forward.fbx",
  "scripts/character-studio-browser-smoke.mjs",
  "scripts/match-player-renderer-browser-smoke.mjs",
  "match-player-renderer-smoke.html",
  "engine/player-model-state.mjs",
  "stadium-runtime.js",
  "index.html"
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
  "const cylinderLength = Math.max(0.005, distance + radius * 0.9 - 2 * radius)",
  "P11_Shirt_Continuous_Tapered_Torso",
  "One tapered, ring-built torso replaces the stacked spine/hip capsules.",
  "const torsoLower = bones.find",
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
  "mesh.userData.p11FormNames = formNames",
  "function appendAttachedGeometry(geometry, materialSlot, bone, localPosition, localScale, localRotation = [0, 0, 0], name = \"\")",
  "const materialBuffers = materials.map"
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

const stateTokens = [
  "export function mapLegacyOfficials(officials, alpha = 1)",
  "state.officialType = official.type || official.officialType || \"referee\"",
  "state.officialKit =",
  "state.flagRaised ="
];
for (const token of stateTokens) {
  if (!state.includes(token)) throw new Error("Official character state mapping is missing: " + token);
}
const officialRendererTokens = [
  "mapLegacyOfficials(context.officials, alpha)",
  "this.officialCount = officialStates.length",
  "if (state.officialType) return;",
  "player.officialKit?.[part]",
  "get renderedOfficialCount()"
];
for (const token of officialRendererTokens) {
  if (!renderer.includes(token)) throw new Error("Official 3D rendering integration is missing: " + token);
}
if (!runtime.includes("get officials3DEnabled(){return playerRenderer.ready&&playerRenderer.officialCount>0;}")) {
  throw new Error("Stadium runtime does not expose official 3D readiness.");
}
for (const token of ["function get3DOfficials()", "officials:get3DOfficials()", "window.P11Stadium?.officials3DEnabled"]) {
  if (!indexHtml.includes(token)) throw new Error("Index does not wire 3D official rendering: " + token);
}

const inlineScripts = [...indexHtml.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)];
let checkedInlineScripts = 0;
for (const match of inlineScripts) {
  const attributes = match[1] || "";
  const source = match[2] || "";
  if (!source.trim() || /type\s*=\s*["'](?:importmap|application\/json)/i.test(attributes)) continue;
  const extension = /type\s*=\s*["']module["']/i.test(attributes) ? "mjs" : "js";
  const target = "/tmp/pitch11-index-inline-" + checkedInlineScripts + "." + extension;
  await writeFile(target, source);
  const result = spawnSync(process.execPath, ["--check", target], { encoding: "utf8" });
  if (result.status !== 0) throw new Error(result.stderr || result.stdout || "Index inline script syntax check failed.");
  checkedInlineScripts++;
}
console.log("Index inline scripts syntax-checked: " + checkedInlineScripts);
