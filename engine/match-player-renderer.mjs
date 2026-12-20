import * as THREE from "../vendor/three/build/three.module.js";
import { getGeneratedPlayerKit } from "./team-kit-template.mjs";
import { FBXLoader } from "../vendor/three/examples/jsm/loaders/FBXLoader.js";
import { GLTFLoader } from "../vendor/three/examples/jsm/loaders/GLTFLoader.js";
import { clone as cloneSkeleton } from "../vendor/three/examples/jsm/utils/SkeletonUtils.js";
import { resolvePlayerAnimationState, resolvePlayerClip, isOneShotAnimationState, stabilizeLocomotionAnimationState } from "./player-animation-map.mjs";
import { resolveMixamoClipCandidates, isMixamoClipFile } from "./mixamo-animation-catalog.mjs";
import { mapLegacyPlayers, mapLegacyOfficials } from "./player-model-state.mjs";
import { normalizeMixamoTrackTargets } from "./mixamo-track-binding.mjs";
import { createProceduralCharacterGeometry } from "./procedural-character-geometry.mjs";
import { createCustomCharacterAnimationClip } from "./custom-character-animation.mjs";
import { extractHorizontalRootMotion, flattenHorizontalRootMotion, removeLocomotionRootTranslation, shouldRemoveLocomotionRootTranslation, getHorizontalRootMotionDelta, getHorizontalRootMotionDisplacement, getLocomotionTimeScale, shouldFlattenHorizontalRootMotion } from "./locomotion-animation.mjs";

const CORE_MIXAMO_CLIPS = [
  "offensive idle.fbx",
  "jog forward.fbx",
  "jog backward.fbx",
  "jog strafe left.fbx",
  "jog strafe right.fbx",
  "goalkeeper idle.fbx",
  "goalkeeper idle (2).fbx",
  "goalkeeper sidestep.fbx",
  "goalkeeper sidestep (2).fbx"
];
function loadWithTimeout(promise, timeoutMs, label) {
  if (!(timeoutMs > 0)) return promise;
  let timeoutId;
  return Promise.race([
    promise,
    new Promise((_, reject) => {
      timeoutId = setTimeout(() => reject(new Error(`${label} load timed out after ${timeoutMs} ms`)), timeoutMs);
    })
  ]).finally(() => clearTimeout(timeoutId));
}

const TEAM_KITS = [
  { shirt: 0x1f6fff, shorts: 0xffffff, socks: 0xffffff, keeper: 0xf2c200 },
  { shirt: 0xe5342b, shorts: 0x1b1b1b, socks: 0x1b1b1b, keeper: 0x27c46b }
];

function generatedKitPart(meshName) {
  const name = String(meshName || "").toLowerCase();
  if (/jersey|shirt|kit|top/.test(name)) return "shirt";
  if (/short/.test(name)) return "shorts";
  if (/sock/.test(name)) return "socks";
  if (/shoe|boot/.test(name)) return "shoes";
  return "";
}

async function imageFromKitBlob(blob) {
  if (typeof createImageBitmap === "function") return createImageBitmap(blob);
  const url = URL.createObjectURL(blob);
  try {
    return await new Promise((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error("Generated kit texture could not be decoded."));
      image.src = url;
    });
  } finally {
    URL.revokeObjectURL(url);
  }
}

function kitMaterial(material, meshName, player, cache) {
  const label = (String(meshName || "") + " " + String(material.name || "")).toLowerCase();
  const part = /jersey|shirt|kit|top/.test(label) ? "shirt" : /short/.test(label) ? "shorts" : /sock/.test(label) ? "socks" : /shoe|boot/.test(label) ? "shoes" : /skin|body/.test(label) ? "skin" : /hair/.test(label) ? "hair" : "base";
  const variant = player.officialType ? "official-" + player.officialType : part === "shirt" ? (player.role === "GK" ? "keeper" : "shirt") : part;
  const teamKey = ["shirt", "shorts", "socks"].includes(part) ? player.team : 0;
  const toneKey = part === "skin" ? player.skinTone : part === "hair" ? player.hairTone : 0;
  const officialKey = player.officialType ? Object.values(player.officialKit || {}).join("|") : "";
  const key = [material.uuid, variant, teamKey, toneKey, officialKey].join(":");
  if (cache.has(key)) return cache.get(key);
  const copy = material.clone();
  const kit = TEAM_KITS[player.team] || TEAM_KITS[0];
  if (copy.color) {
    if (player.officialKit?.[part]) copy.color.set(player.officialKit[part]);
    else if (part === "shirt") copy.color.setHex(player.role === "GK" ? kit.keeper : kit.shirt);
    else if (part === "shorts") copy.color.setHex(kit.shorts);
    else if (part === "socks") copy.color.setHex(kit.socks);
    else if (part === "skin") copy.color.setHex(player.skinTone);
    else if (part === "hair") copy.color.setHex(player.hairTone);
  }
  cache.set(key, copy);
  return copy;
}

function inspectModelGeometry(root) {
  const meshNames = new Set();
  const materialNames = new Set();
  const kitParts = new Set();
  let meshCount = 0;
  let skinnedMeshCount = 0;
  root.traverse(node => {
    if (!node.isMesh || !node.visible) return;
    meshCount++;
    if (node.isSkinnedMesh) skinnedMeshCount++;
    if (node.name) {
      meshNames.add(node.name);
      const name = node.name.toLowerCase();
      if (/shirt|jersey|kit|top/.test(name)) kitParts.add("shirt");
      if (/short/.test(name)) kitParts.add("shorts");
      if (/sock/.test(name)) kitParts.add("socks");
      if (/body|skin/.test(name)) kitParts.add("body");
      if (/hair/.test(name)) kitParts.add("hair");
      if (/shoe|boot/.test(name)) kitParts.add("shoes");
    }
    for (const material of (Array.isArray(node.material) ? node.material : [node.material])) {
      if (material?.name) materialNames.add(material.name);
    }
  });
  return {
    meshCount,
    skinnedMeshCount,
    meshNames: [...meshNames].sort(),
    materialNames: [...materialNames].sort(),
    kitParts: [...kitParts].sort()
  };
}

function inspectSkinnedModel(root) {
  let skinnedMeshes = 0;
  let triangleCount = 0;
  const boneNames = new Set();
  root.traverse(node => {
    if (node.isBone && node.name) boneNames.add(node.name);
    if (node.isMesh && node.visible && node.isSkinnedMesh) skinnedMeshes++;
    if (node.isMesh && node.visible && node.geometry) {
      const geometry = node.geometry;
      const indexCount = geometry.index ? geometry.index.count : geometry.attributes.position?.count || 0;
      triangleCount += Math.floor(indexCount / 3);
    }
  });
  return { skinnedMeshes, triangleCount, boneNames };
}

export function validateDirectMixamoClip(root, sourceClip) {
  const boneNames = [];
  root.traverse(node => { if (node.isBone && node.name) boneNames.push(node.name); });
  const normalized = normalizeMixamoTrackTargets(boneNames, sourceClip?.tracks);
  if (!normalized.trackCount) throw new Error("FBX contains no animation tracks");
  if (normalized.unresolved.length || normalized.ambiguous.length) {
    const detail = [
      normalized.unresolved.length ? normalized.unresolved.length + " unresolved" : "",
      normalized.ambiguous.length ? normalized.ambiguous.length + " ambiguous" : ""
    ].filter(Boolean).join(", ");
    throw new Error(`Direct Mixamo bone binding failed: ${detail}`);
  }
  return {
    clip: new THREE.AnimationClip(sourceClip.name, sourceClip.duration, normalized.tracks),
    trackCount: normalized.trackCount,
    uniqueTargets: normalized.uniqueTargets
  };
}

export class MatchPlayerRenderer {
  constructor(scene, {
    mobile = false,
    modelUrl = new URL("../input/player-model-candidate/character.fbx", import.meta.url).href,
    // Phones load an 8.6 MB GLB (1024px JPEG maps) instead of the 52 MB FBX; the FBX stays the fallback.
    mobileModelUrl = new URL("../input/player-model-candidate/character-mobile.glb", import.meta.url).href,
    modelLoadTimeoutMs = 0,
    castShadows = false,
    onProgress = null
  } = {}) {
    this.scene = scene;
    this.mobile = !!mobile;
    this.groundHeight = 0;
    this.modelUrl = modelUrl;
    this.mobileModelUrl = mobileModelUrl;
    this.modelLoadTimeoutMs = Math.max(0, Number(modelLoadTimeoutMs) || 0);
    this.onProgress = typeof onProgress === 'function' ? onProgress : null;
    this.castShadows = !!castShadows;
    // The character ships 4096px/2048px maps (~300 MB of GPU memory once mip-mapped). Phones get them
    // downscaled as soon as the FBX's embedded textures finish decoding; desktop keeps up to 2048px.
    this.maxTextureSize = this.mobile ? 1024 : 2048;
    this.textureDownscales = 0;
    const manager = new THREE.LoadingManager();
    manager.onLoad = () => this.downscaleTemplateTextures();
    this.fbxLoader = new FBXLoader(manager);
    this.template = null;
    this.animations = [];
    this.players = new Map();
    this.status = "loading";
    this.animationLoadState = "not-started";
    this.animationLoadPromise = null;
    this.error = "";
    this.mixamoError = "";
    this.modelSource = "";
    this.clipCount = 0;
    this.clipCache = new Map();
    this.clipPromises = new Map();
    this.failedClips = new Map();
    this.pendingStates = new Map();
    this.lastAnimationUpdate = 0;
    this.animationAccumulator = 0;
    // Stadium runtime updates player models at 30 Hz on mobile and 60 Hz on desktop.
    this.animationHz = this.mobile ? 30 : 60;
    this.materialVariants = new Map();
    this.generatedKitTextureCache = new Map();
    this.ringGeometry = new THREE.TorusGeometry(0.62, 0.035, 6, 32);
    this.ringMaterial = new THREE.MeshBasicMaterial({ color: 0xa3e635, transparent: true, opacity: 0.9, depthWrite: false });
    this.modelTriangleCount = 0;
    this.modelDiagnostics = { meshCount: 0, skinnedMeshCount: 0, meshNames: [], materialNames: [], kitParts: [] };
    this.inputPlayerCount = 0;
    this.officialCount = 0;
    this.visiblePlayerCount = 0;
    this.visibleOfficialCount = 0;
    this.boneNames = new Set();
  }

  async load() {
    this.status = "loading-mixamo-model";
    this.error = "";
    if (this.mobile && this.mobileModelUrl) {
      try {
        return this.adoptTemplate(await this.loadMobileGlb(), "mixamo-glb-mobile");
      } catch (error) {
        this.mobileModelError = error?.message || String(error);   // fall through to the full FBX
      }
    }
    try {
      const fbxRequest = this.fbxLoader.loadAsync(this.modelUrl, event => {
        if (this.onProgress) this.onProgress({ loaded: Number(event.loaded) || 0, total: Number(event.total) || 0, lengthComputable: !!event.lengthComputable });
      });
      let fbx;
      if (this.modelLoadTimeoutMs > 0) {
        let timeoutId;
        try {
          fbx = await Promise.race([
            fbxRequest,
            new Promise((_, reject) => {
              timeoutId = setTimeout(() => reject(new Error(
                `Mixamo FBX load timed out after ${this.modelLoadTimeoutMs} ms`
              )), this.modelLoadTimeoutMs);
            })
          ]);
        } finally {
          clearTimeout(timeoutId);
        }
      } else {
        fbx = await fbxRequest;
      }
      fbx.updateMatrixWorld(true);
      return this.adoptTemplate(fbx, "mixamo-fbx");
    } catch (error) {
      return this.failModel(error);
    }
  }

  async loadMobileGlb() {
    const gltf = await new GLTFLoader().loadAsync(this.mobileModelUrl, event => {
      if (this.onProgress) this.onProgress({ loaded: Number(event.loaded) || 0, total: Number(event.total) || 0, lengthComputable: !!event.lengthComputable });
    });
    const root = gltf.scene;
    root.traverse(node => {
      if (!node.isMesh) return;
      for (const material of [].concat(node.material)) {
        if (!material) continue;
        if ("metalness" in material) material.metalness = 0;   // exported from Phong: keep it matte, not metallic
        if ("roughness" in material) material.roughness = 0.82;
      }
    });
    root.updateMatrixWorld(true);
    const stats = inspectSkinnedModel(root);
    if (!stats.skinnedMeshes || !stats.boneNames.size) throw new Error("mobile GLB has no skinned mesh");
    return root;
  }

  adoptTemplate(fbx, source) {
    try {
      const sourceStats = inspectSkinnedModel(fbx);
      if (!sourceStats.skinnedMeshes) throw new Error("Mixamo character FBX contains no skinned mesh");
      if (!sourceStats.boneNames.size) throw new Error("Mixamo character FBX contains no named bones");

      // Normalize the template once. Every player clone then shares the same
      // generated geometry and only receives its own skeleton/material variants.
      const sourceBounds = new THREE.Box3().setFromObject(fbx);
      const sourceHeight = sourceBounds.max.y - sourceBounds.min.y;
      if (!Number.isFinite(sourceHeight) || sourceHeight < 0.5) throw new Error("Mixamo character has invalid source dimensions.");
      fbx.scale.multiplyScalar(1.8 / sourceHeight);
      fbx.updateMatrixWorld(true);
      const scaledBounds = new THREE.Box3().setFromObject(fbx);
      fbx.position.y -= scaledBounds.min.y;
      fbx.updateMatrixWorld(true);

      this.proceduralGeometry = createProceduralCharacterGeometry(fbx, {
        style: "athletic",
        proportion: 1,
        radialSegments: this.mobile ? 8 : 10,
        skinColor: 0xb97f5e,
        shirtColor: TEAM_KITS[0].shirt,
        shortsColor: TEAM_KITS[0].shorts,
        socksColor: TEAM_KITS[0].socks,
        bootsColor: 0x20252d,
        hairColor: 0x302722
      });
      const generatedStats = inspectSkinnedModel(fbx);
      if (!generatedStats.skinnedMeshes) throw new Error("Procedural character generation produced no visible skinned mesh.");

      this.template = fbx;
      this.downscaleTemplateTextures();
      this.modelSource = source;
      this.modelTriangleCount = generatedStats.triangleCount;
      this.modelDiagnostics = inspectModelGeometry(fbx);
      this.boneNames = generatedStats.boneNames;
      // Make the validated procedural character renderable immediately.
      // Waiting for every animation FBX here hid the entire team on slow/mobile connections.
      this.status = "ready";
      this.animationLoadState = "loading";
      this.animationLoadPromise = Promise.allSettled(CORE_MIXAMO_CLIPS.map(file => this.loadMixamoClip(file)))
        .then(results => {
          const failures = results.flatMap((result, index) => result.status === "rejected" ? [`${CORE_MIXAMO_CLIPS[index]}: ${result.reason?.message || String(result.reason)}`] : []);
          this.clipCount = this.clipCache.size;
          this.error = failures.join("; ");
          this.animationLoadState = failures.length ? "partial" : "ready";
        })
        .catch(error => {
          this.animationLoadState = "error";
          this.error = error?.message || String(error);
        });
      return;
    } catch (error) {
      return this.failModel(error);
    }
  }

  failModel(error) {
    {
      this.mixamoError = error?.message || String(error || "Mixamo character unavailable");
      this.template = null;
      this.animations = [];
      this.clipCache.clear();
      this.clipPromises.clear();
      this.failedClips.clear();
      this.status = "asset-error";
      this.error = this.mixamoError;
      return;
    }
  }

  downscaleTemplateTextures() {
    if (!this.template || typeof document === "undefined") return;
    const max = this.maxTextureSize, done = new Set();
    this.template.traverse(node => {
      if (!node.isMesh) return;
      for (const material of Array.isArray(node.material) ? node.material : [node.material]) {
        if (!material) continue;
        for (const key of ["map", "normalMap", "specularMap", "bumpMap", "emissiveMap", "alphaMap", "aoMap"]) {
          const texture = material[key], image = texture?.image;
          if (!image || done.has(texture)) continue;
          done.add(texture);
          const width = image.naturalWidth || image.width, height = image.naturalHeight || image.height;
          if (!(width > max || height > max)) continue;
          const scale = max / Math.max(width, height), canvas = document.createElement("canvas");
          canvas.width = Math.max(1, Math.round(width * scale));
          canvas.height = Math.max(1, Math.round(height * scale));
          canvas.getContext("2d").drawImage(image, 0, 0, canvas.width, canvas.height);
          texture.image = canvas;
          texture.needsUpdate = true;
          this.textureDownscales++;
        }
      }
    });
  }

  async loadMixamoClip(file) {
    if (!isMixamoClipFile(file)) throw new Error(`Unknown Mixamo clip: ${file}`);
    if (this.clipCache.has(file)) return this.clipCache.get(file);
    if (this.clipPromises.has(file)) return this.clipPromises.get(file);
    if (this.failedClips.has(file)) throw new Error(this.failedClips.get(file));
    const promise = (async () => {
      const url = new URL(`../input/player-package/${encodeURIComponent(file)}`, import.meta.url).href;
      const source = await loadWithTimeout(this.fbxLoader.loadAsync(url), this.modelLoadTimeoutMs, `Mixamo animation ${file}`);
      const sourceClip = source.animations?.[0];
      if (!sourceClip) throw new Error("FBX contains no animation clip");
      const binding = validateDirectMixamoClip(this.template, sourceClip);
      const clip = binding.clip;
      clip.name = file.replace(/\.fbx$/i, "");
      // The simulation owns horizontal player movement for every animation.
      // Keeper sidesteps are the sole exception: extract their displacement
      // for one-time engine application and neutralize the mixer track.
      // One-shot action clips retain their authored translation channels.
      if (shouldRemoveLocomotionRootTranslation(file)) {
        // Lock Root/Hips translation to the rig bind pose. This prevents
        // root/pelvis drift and cross-fade pops while simulation owns movement.
        removeLocomotionRootTranslation(clip);
      } else if (/^goalkeeper sidestep(?: \(2\))?\.fbx$/i.test(file)) {
        extractHorizontalRootMotion(clip);
      } else if (shouldFlattenHorizontalRootMotion(file)) {
        flattenHorizontalRootMotion(clip);
      }
      clip.userData = { ...(clip.userData || {}), sourceFile: file, directBinding: binding };
      this.clipCache.set(file, clip);
      this.animations.push(clip);
      this.clipCount = this.clipCache.size;
      return clip;
    })();
    this.clipPromises.set(file, promise);
    try {
      return await promise;
    } catch (error) {
      const message = error?.message || String(error);
      this.failedClips.set(file, message);
      throw error;
    } finally {
      this.clipPromises.delete(file);
    }
  }

  async preloadGoalkeeperTestClips() {
    const files = [
      "gk_catch-middle-head_height.fbx",
      "gk_catch-middle-jump-above_head_height.fbx",
      "gk_catch-middle-rolling_ball_pickup.fbx",
      "gk_catch-middle-stomach_height.fbx",
      "gk_catch-middle_2_steps_forward_jump-above_head_height.fbx",
      "gk_dive-high_shot-left-ball_in_hand.fbx",
      "gk_dive-high_shot-right-ball_in_hand.fbx",
      "gk_dive-middle_shot-left-ball_in_hand.fbx",
      "gk_dive-middle_shot-right-ball_in_hand.fbx",
      "gk_dive-low_shot-left-ball_not_in_hand.fbx",
      "gk_dive-low_shot-right-ball_not_in_hand.fbx"
    ];
    const supportStates = [
      ["keeperSet", 0], ["keeperPenaltyReady", 0], ["keeperMove", 0],
      ["keeperPass", 0], ["keeperDropKick", 0], ["getUp", 0]
    ];
    const results = await Promise.allSettled([
      ...files.map(file => this.loadMixamoClip(file)),
      ...supportStates.map(([state, playerId]) => this.ensureMixamoState(state, playerId))
    ]);
    return results.map((result, index) => ({
      state: index < files.length ? files[index] : supportStates[index - files.length][0],
      ok: result.status === "fulfilled" && !!result.value,
      clip: result.status === "fulfilled" && result.value ? result.value.name : "",
      error: result.status === "rejected" ? result.reason?.message || String(result.reason) : ""
    }));
  }

  ensureMixamoState(state, playerId) {
    const key = `${state}:${playerId}`;
    if (this.pendingStates.has(key)) return this.pendingStates.get(key);
    const promise = (async () => {
      const candidates = resolveMixamoClipCandidates(state, playerId);
      for (const file of candidates) {
        if (this.clipCache.has(file)) return this.clipCache.get(file);
        if (this.failedClips.has(file)) continue;
        try {
          return await this.loadMixamoClip(file);
        } catch {}
      }
      return null;
    })();
    this.pendingStates.set(key, promise);
    promise.finally(() => this.pendingStates.delete(key));
    return promise;
  }

  createPlayer(state) {
    if (!this.template) return null;
    const group = new THREE.Group();
    const model = cloneSkeleton(this.template);
    model.updateMatrixWorld(true);
    const bounds = new THREE.Box3().setFromObject(model);
    const height = bounds.max.y - bounds.min.y;
    if (!Number.isFinite(height) || height < 0.5) return null;
    // The shared template was normalized and grounded once in adoptTemplate().
    // Keep each clone's scale identical so generated geometry and animation
    // tracks remain aligned across the whole 22-player squad.
    model.position.y -= bounds.min.y;
    model.updateMatrixWorld(true);
    model.traverse(node => {
      if (!node.isMesh || !node.visible) return;
      node.castShadow = this.castShadows;
      node.receiveShadow = this.castShadows;
      node.frustumCulled = false;
      if (Array.isArray(node.material)) node.material = node.material.map(material => kitMaterial(material, node.name, state, this.materialVariants));
      else if (node.material) node.material = kitMaterial(node.material, node.name, state, this.materialVariants);
    });
    group.add(model);

    const ring = new THREE.Mesh(this.ringGeometry, this.ringMaterial);
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 0.025;
    ring.visible = false;
    group.add(ring);

    const mixer = new THREE.AnimationMixer(model);
    const bones = new Map();
    model.traverse(node => {
      if (!node.isBone || !node.name) return;
      const key = node.name
        .replace(/_\$AssimpFbx\$_(Translation|Rotation|Scaling)$/i, "")
        .replace(/^mixamorig:/i, "")
        .replace(/[\s_]/g, "")
        .replace(/[^a-z0-9]/gi, "")
        .replace(/^mixamorig\d*/i, "")
        .toLowerCase();
      if (!bones.has(key)) bones.set(key, node);
    });
    // The simulation owns the player's world transform. Keep the authored
    // bind-pose translations for the skeleton roots so cyclic locomotion can
    // animate rotations (the gait) without translating the character away
    // from its simulation position marker.
    const locomotionRootBones = ["root", "hips"]
      .map(name => bones.get(name))
      .filter(Boolean)
      .map(node => ({ node, position: node.position.clone() }));
    const modelBasePosition = model.position.clone();
    const entry = { group, model, modelBasePosition, bones, locomotionRootBones, mixer, ring, activeAction: null, activeClip: null, activeClipName: "", activeManualClipToken: -1, state: "", pendingAnimationState: "", pendingAnimationFrames: 0, rootMotionAction: null, rootMotionLastTime: null, rootMotionPendingDelta: { x: 0, z: 0 }, rootMotionPendingDuration: 0, customAnimationDataRef: null, customAnimationToken: -1, customAnimationClip: null };
    this.scene.add(group);
    this.players.set(state.id, entry);
    this.ensureGeneratedKit(entry, state);
    return entry;
  }

  ensureGeneratedKit(entry, state) {
    if (state.officialType) return;
    const teamSlot = Number(state.team) === 1 ? 1 : 0;
    const role = state.role === "GK" ? "GK" : "OUTFIELD";
    const number = String(state.number ?? 0);
    const signature = [teamSlot, role, number].join(":");
    if (entry.generatedKitSignature === signature) return;
    entry.generatedKitSignature = signature;
    getGeneratedPlayerKit(teamSlot, role, number).then(async record => {
      if (!record || entry.generatedKitSignature !== signature) return;
      const personalizedParts = new Set(record.personalizedParts || []);
      const meshes = [];
      entry.model.traverse(node => { if (node.isMesh && node.visible) meshes.push(node); });
      const generatedParts = ["skin", "shirt", "shorts", "socks", "shoes"];
      const applyPartTexture = async (material, part, layer, materialIndex) => {
        if (!material || !layer?.blob) return material;
        const isPersonalized = personalizedParts.has(part);
        const cacheKey = [teamSlot, role, part, layer.materialIndex ?? materialIndex].join(":");
        let texture = isPersonalized ? null : this.generatedKitTextureCache.get(cacheKey);
        if (!texture) {
          const image = await imageFromKitBlob(layer.blob);
          texture = material.map ? material.map.clone() : new THREE.Texture();
          texture.source = new THREE.Source(image);
          texture.colorSpace = THREE.SRGBColorSpace;
          texture.needsUpdate = true;
          if (!isPersonalized) this.generatedKitTextureCache.set(cacheKey, texture);
        }
        const copy = material.clone();
        copy.map = texture;
        if (copy.color) copy.color.set(0xffffff);
        copy.needsUpdate = true;
        return copy;
      };
      for (const node of meshes) {
        if (node.userData?.p11AnatomyForm) continue;
        const sourceMaterials = Array.isArray(node.material) ? node.material : [node.material];
        if (node.userData?.p11GeneratedCharacter) {
          const nextMaterials = [];
          for (let index = 0; index < sourceMaterials.length; index++) {
            const part = generatedParts[index] || "";
            const layers = record.textures?.[part];
            const layer = layers?.find(candidate => candidate.materialIndex === index) || layers?.[0] || null;
            nextMaterials.push(await applyPartTexture(sourceMaterials[index], part, layer, index));
          }
          node.material = nextMaterials;
          continue;
        }
        const part = generatedKitPart(node.name);
        const layers = record.textures?.[part];
        if (!layers?.length) continue;
        const nextMaterials = [];
        for (let index = 0; index < sourceMaterials.length; index++) {
          const layer = layers.find(candidate => candidate.materialIndex === index) ||
            (sourceMaterials.length === 1 && layers.length === 1 ? layers[0] : null);
          nextMaterials.push(await applyPartTexture(sourceMaterials[index], part, layer, index));
        }
        node.material = Array.isArray(node.material) ? nextMaterials : nextMaterials[0];
      }
    }).catch(() => {
      // Missing or unavailable browser storage falls back to the built-in team kit.
    });
  }

  setGroundHeight(value) {
    this.groundHeight = Number.isFinite(value) ? value : 0;
  }

  update(legacyPlayers, selectedPlayer, alpha = 1, delta = 1 / 60, context = {}) {
    const playerStates = mapLegacyPlayers(legacyPlayers, alpha, selectedPlayer, context.ballOwner || null, context.restart || null);
    const officialStates = mapLegacyOfficials(context.officials, alpha);
    const states = playerStates.concat(officialStates);
    this.inputPlayerCount = playerStates.length;
    this.officialCount = officialStates.length;
    this.visiblePlayerCount = playerStates.reduce((count, state) => count + (state.visible ? 1 : 0), 0);
    this.visibleOfficialCount = officialStates.reduce((count, state) => count + (state.visible ? 1 : 0), 0);
    const activeIds = new Set(states.map(state => state.id));
    for (const [id, entry] of this.players) {
      if (activeIds.has(id)) continue;
      entry.generatedKitSignature = "";
      entry.mixer?.stopAllAction?.();
      entry.activeAction = null;
      entry.activeClip = null;
      this.scene.remove(entry.group);
      entry.ring?.geometry?.dispose?.();
      entry.ring?.material?.dispose?.();
      this.players.delete(id);
    }
    if (!this.template || this.status !== "ready") return false;
    const dt = Math.max(0, Math.min(0.05, Number(delta) || 0));
    this.animationAccumulator += dt;
    const animationStep = 1 / this.animationHz;
    const updateAnimations = this.animationAccumulator >= animationStep;
    const animationDelta = updateAnimations ? this.animationAccumulator : 0;
    if (updateAnimations) {
      this.animationAccumulator %= animationStep;
      this.lastAnimationUpdate = (this.lastAnimationUpdate || 0) + 1;
    }
    for (const state of states) {
      let entry = this.players.get(state.id);
      if (!entry) entry = this.createPlayer(state);
      if (!entry) continue;
      this.ensureGeneratedKit(entry, state);

      const { group, mixer, ring } = entry;
      group.visible = state.visible;
      group.position.set(state.x, this.groundHeight, state.z);
      const targetYaw = -state.facing + Math.PI / 2;
      const angleDelta = Math.atan2(Math.sin(targetYaw - group.rotation.y), Math.cos(targetYaw - group.rotation.y));
      group.rotation.y += angleDelta * (1 - Math.exp(-12 * Math.max(dt, 1 / 120)));
      ring.visible = state.selected;

      const requestedAnimationState = resolvePlayerAnimationState({ role: state.role, action: state.action }, state.speed);
      const stableAnimation = stabilizeLocomotionAnimationState(
        requestedAnimationState, entry.state, entry.pendingAnimationState, entry.pendingAnimationFrames
      );
      let animationState = stableAnimation.state;
      entry.pendingAnimationState = stableAnimation.pendingState;
      entry.pendingAnimationFrames = stableAnimation.pendingFrames;

      // Four running footfalls, followed by the dedicated Rallying FBX.
      // Half gait cycles are counted using the run clip duration and time scale.
      if (requestedAnimationState === "celebrate" && !entry.goalCelebrationPhase) {
        entry.goalCelebrationPhase = "run";
        entry.goalCelebrationStepProgress = 0;
        this.ensureMixamoState("celebrate", state.id);
      }
      if (entry.goalCelebrationPhase && entry.goalCelebrationPhase !== "complete") {
        if (entry.goalCelebrationPhase === "run" && updateAnimations) {
          const runningAction = entry.activeAction;
          const runningClip = runningAction?.getClip?.();
          if (runningClip && /jog forward/i.test(runningClip.name) && runningClip.duration > 0) {
            const stepRate = 2 * Math.max(0, Number(runningAction.timeScale) || 1) / runningClip.duration;
            entry.goalCelebrationStepProgress += animationDelta * stepRate;
            if (entry.goalCelebrationStepProgress >= 4) entry.goalCelebrationPhase = "rally";
          }
        }
        if (entry.goalCelebrationPhase === "rally" &&
            entry.activeClipName === "Rallying" &&
            entry.activeAction?.paused) {
          entry.goalCelebrationPhase = "complete";
        }
      }
      if (entry.goalCelebrationPhase === "complete" && requestedAnimationState !== "celebrate") {
        entry.goalCelebrationPhase = "";
        entry.goalCelebrationStepProgress = 0;
      }
      if (entry.goalCelebrationPhase === "run") animationState = "run";
      else if (entry.goalCelebrationPhase === "rally" || entry.goalCelebrationPhase === "complete") animationState = "celebrate";
      let clip = null;
      const customData = state.customAnimationData && typeof state.customAnimationData === "object"
        ? state.customAnimationData
        : null;
      const customToken = Number.isFinite(Number(state.customAnimationToken))
        ? Number(state.customAnimationToken)
        : 0;
      if (customData) {
        if (entry.customAnimationDataRef !== customData || entry.customAnimationToken !== customToken) {
          entry.customAnimationDataRef = customData;
          entry.customAnimationToken = customToken;
          try {
            entry.customAnimationClip = createCustomCharacterAnimationClip(customData, [...entry.bones.values()]);
            entry.customAnimationError = "";
          } catch (error) {
            entry.customAnimationClip = null;
            entry.customAnimationError = error instanceof Error ? error.message : String(error);
          }
        }
        clip = entry.customAnimationClip;
      }
      if (!clip) {
        if (this.modelSource === "mixamo-fbx") {
          if (state.manualClipFile) {
            clip = this.clipCache.get(state.manualClipFile) || null;
            if (!clip) this.loadMixamoClip(state.manualClipFile).catch(() => {});
          } else {
            const candidates = resolveMixamoClipCandidates(animationState, state.id);
            clip = candidates.map(file => this.clipCache.get(file)).find(Boolean) || null;
            if (!clip) this.ensureMixamoState(animationState, state.id);
          }
        } else {
          clip = resolvePlayerClip(this.animations, animationState);
        }
      }

      if (clip && (entry.activeClip !== clip || (state.manualClipFile && entry.activeManualClipToken !== state.manualClipToken) || (clip?.userData?.p11CustomAnimation && entry.activeCustomAnimationToken !== customToken))) {
        const nextAction = mixer.clipAction(clip);
        nextAction.reset();
        if (isOneShotAnimationState(animationState)) {
          nextAction.setLoop(THREE.LoopOnce, 1);
          nextAction.clampWhenFinished = true;
        } else {
          nextAction.setLoop(THREE.LoopRepeat, Infinity);
          nextAction.clampWhenFinished = false;
        }
        nextAction.fadeIn(0.16).play();
        if (entry.activeAction) entry.activeAction.crossFadeTo(nextAction, 0.16, false);
        entry.activeAction = nextAction;
        entry.activeClip = clip;
        entry.rootMotionAction = null;
        entry.rootMotionLastTime = null;
        entry.rootMotionPendingDelta = { x: 0, z: 0 };
        entry.rootMotionPendingDuration = 0;
        entry.activeClipName = clip.name;
      }
      // Logical locomotion states may share one FBX (walk/run/sprint all use
      // the jog cycle). Track the state without restarting that same action.
      // Persist the stabilized logical state even while its FBX is still
      // loading; otherwise the debounce window would restart on every frame.
      entry.state = animationState;
      if (clip) entry.activeManualClipToken = state.manualClipFile ? state.manualClipToken : -1;
      if (clip?.userData?.p11CustomAnimation) entry.activeCustomAnimationToken = customToken;
      else entry.activeCustomAnimationToken = -1;
      if (entry.activeAction && ["walk", "run", "sprint"].includes(animationState)) {
        entry.activeAction.timeScale = getLocomotionTimeScale(animationState, state.speed);
      }
      if (updateAnimations) {
        mixer.update(animationDelta);
        // Enforce in-place locomotion after the mixer has evaluated the clip.
        // This is a runtime guard in addition to FBX track sanitization: even
        // an unexpected Root/Hips translation channel cannot move the model
        // away from the simulation-owned group position. Bone rotations remain
        // untouched, preserving the complete running/walking leg cycle.
        if (["idle", "walk", "run", "sprint", "backward", "strafeLeft", "strafeRight",
          "forwardDiagonalLeft", "forwardDiagonalRight", "backwardDiagonalLeft",
          "backwardDiagonalRight"].includes(animationState)) {
          entry.model.position.copy(entry.modelBasePosition);
          for (const rootBone of entry.locomotionRootBones) {
            rootBone.node.position.copy(rootBone.position);
          }
        }
        const action = entry.activeAction;
        const activeClip = action?.getClip?.();
        if (activeClip?.userData?.rootMotionExtracted && activeClip.userData.rootMotion) {
          const previousTime = entry.rootMotionAction === action ? entry.rootMotionLastTime : NaN;
          const localDelta = getHorizontalRootMotionDelta(activeClip, previousTime, action.time);
          entry.rootMotionAction = action;
          entry.rootMotionLastTime = action.time;
          const worldDelta = new THREE.Vector3(localDelta.x * entry.model.scale.x, 0, localDelta.z * entry.model.scale.z).applyQuaternion(group.quaternion);
          const weight = action.getEffectiveWeight();
          entry.rootMotionPendingDelta.x += worldDelta.x * weight;
          entry.rootMotionPendingDelta.z += worldDelta.z * weight;
          entry.rootMotionPendingDuration += animationDelta;
        } else {
          entry.rootMotionAction = null;
          entry.rootMotionLastTime = null;
          entry.rootMotionPendingDelta = { x: 0, z: 0 };
          entry.rootMotionPendingDuration = 0;
        }
      }
    }
    return true;
  }

  consumeRootMotionDelta(deltaTime, playerId = 0) {
    const entry = this.players.get(playerId);
    if (!entry) return { x: 0, z: 0 };
    const duration = Math.max(0, entry.rootMotionPendingDuration || 0);
    const elapsed = Math.min(duration, Math.max(0, Number(deltaTime) || 0));
    if (duration <= 1e-8 || elapsed <= 0) return { x: 0, z: 0 };
    const fraction = elapsed / duration;
    const delta = { x: entry.rootMotionPendingDelta.x * fraction, z: entry.rootMotionPendingDelta.z * fraction };
    entry.rootMotionPendingDelta.x -= delta.x;
    entry.rootMotionPendingDelta.z -= delta.z;
    entry.rootMotionPendingDuration = Math.max(0, duration - elapsed);
    if (entry.rootMotionPendingDuration <= 1e-8) {
      entry.rootMotionPendingDuration = 0;
      entry.rootMotionPendingDelta = { x: 0, z: 0 };
    }
    return delta;
  }

  getRootMotionWorldDisplacement(file, playerId = 0) {
    const clip = this.clipCache.get(file);
    const entry = this.players.get(playerId);
    if (!clip?.userData?.rootMotionExtracted || !entry) return null;
    const local = getHorizontalRootMotionDisplacement(clip);
    const world = new THREE.Vector3(local.x * entry.model.scale.x, 0, local.z * entry.model.scale.z).applyQuaternion(entry.group.quaternion);
    return { x: world.x, z: world.z };
  }

  get ready() { return this.status === "ready" && !!this.template; }
  get loadedClipNames() { return [...this.clipCache.keys()].map(file => file.replace(/\.fbx$/i, "")).sort(); }
  get failedClipNames() { return [...this.failedClips.entries()].map(([file, error]) => ({ file, error })); }
  get coreAnimationReadiness() {
    const loaded = CORE_MIXAMO_CLIPS.filter(file => this.clipCache.has(file)).length;
    const failed = CORE_MIXAMO_CLIPS.filter(file => this.failedClips.has(file)).length;
    return { total: CORE_MIXAMO_CLIPS.length, loaded, failed, progress: loaded / CORE_MIXAMO_CLIPS.length, state: this.animationLoadState };
  }
  get count() { return this.players.size; }
  get renderedPlayerCount() { return [...this.players.keys()].filter(id => id < 1000).length; }
  get renderedOfficialCount() { return [...this.players.keys()].filter(id => id >= 1000).length; }
  get expectedCount() { return this.inputPlayerCount + this.officialCount; }
  get visibleCount() { return this.visiblePlayerCount + this.visibleOfficialCount; }
  get animatedCount() {
    let count = 0;
    for (const entry of this.players.values()) if (entry.activeAction) count++;
    return count;
  }
  get triangleCount() { return this.modelTriangleCount * this.players.size; }
  get animationUpdateRate() { return this.animationHz; }
}
