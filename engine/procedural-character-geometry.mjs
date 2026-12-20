import * as THREE from "../vendor/three/build/three.module.js";

function normalizeName(name) {
  return String(name || "").replace(/^mixamorig:/i, "").replace(/[^a-z0-9]/gi, "").toLowerCase();
}

function bodyRadius(name, style, proportion) {
  const n = normalizeName(name);
  let radius = 0.045;
  if (/head/.test(n)) radius = 0.115;
  else if (/neck/.test(n)) radius = 0.052;
  else if (/spine|chest/.test(n)) radius = 0.095;
  else if (/hips|pelvis/.test(n)) radius = 0.105;
  else if (/upleg|thigh/.test(n)) radius = 0.07;
  else if (/leg|calf|shin/.test(n)) radius = 0.052;
  else if (/shoulder/.test(n)) radius = 0.058;
  else if (/forearm/.test(n)) radius = 0.038;
  else if (/arm/.test(n)) radius = 0.047;
  else if (/hand/.test(n)) radius = 0.04;
  else if (/foot/.test(n)) radius = 0.055;
  else if (/finger|thumb|toe/.test(n)) radius = 0.012;
  if (style === "lean") radius *= 0.88;
  if (style === "strong" && /spine|chest|hips|thigh|arm/.test(n)) radius *= 1.13;
  return radius * proportion;
}

function segmentShape(name) {
  const n = normalizeName(name);
  if (/spine|chest/.test(n)) return { x: 1.55, z: 1.18 };
  if (/hips|pelvis/.test(n)) return { x: 1.38, z: 1.18 };
  if (/shoulder/.test(n)) return { x: 1.28, z: 1.12 };
  if (/head/.test(n)) return { x: 0.88, z: 0.92 };
  if (/foot/.test(n)) return { x: 0.88, z: 1.35 };
  if (/hand/.test(n)) return { x: 0.82, z: 0.78 };
  return { x: 1, z: 1 };
}

function materialIndex(name) {
  const n = normalizeName(name);
  if (/hand|finger|thumb|head|neck|forearm/.test(n)) return 0;
  if (/foot|toe/.test(n)) return 4;
  if (/hips|pelvis|upleg|thigh/.test(n)) return 2;
  if (/leg|calf|shin/.test(n)) return 3;
  if (/spine|chest|shoulder|arm/.test(n)) return 1;
  return 0;
}

function createMaterials(options) {
  const definitions = [
    ["P11_Skin_Material", options.skinColor ?? 0xa96f50, 0.82],
    ["P11_Shirt_Material", options.shirtColor ?? 0x2869dc, 0.78],
    ["P11_Shorts_Material", options.shortsColor ?? 0xe9e9eb, 0.78],
    ["P11_Socks_Material", options.socksColor ?? 0xe9e9eb, 0.78],
    ["P11_Boots_Material", options.bootsColor ?? 0x20252d, 0.58],
    ["P11_Hair_Material", options.hairColor ?? 0x302722, 0.9],
    ["P11_Eye_White_Material", 0xe9e5dc, 0.48],
    ["P11_Iris_Material", 0x4c6b75, 0.42],
    ["P11_Mouth_Material", 0x51352f, 0.9]
  ];
  return definitions.map(([name, color, roughness]) =>
    new THREE.MeshStandardMaterial({ name, color, roughness, metalness: 0 })
  );
}

/**
 * Builds one editable skinned footballer mesh from an existing Mixamo rig.
 * All anatomy and clothing forms are merged into one material-grouped mesh
 * (one draw call per used material), while the original FBX bones and clips
 * remain available for animation. Source FBX meshes are hidden, not disposed.
 */
export function createProceduralCharacterGeometry(root, options = {}) {
  if (!root?.isObject3D) throw new TypeError("A Three.js character root is required.");
  const style = ["athletic", "lean", "strong"].includes(options.style) ? options.style : "athletic";
  const proportion = THREE.MathUtils.clamp(Number(options.proportion) || 1, 0.85, 1.15);
  const radial = THREE.MathUtils.clamp(Math.round(Number(options.radialSegments) || 10), 6, 18);
  root.updateMatrixWorld(true);

  const bones = [];
  root.traverse(node => { if (node.isBone) bones.push(node); });
  if (!bones.length) throw new Error("The selected character contains no named skeleton bones.");
  const boneIndex = new Map(bones.map((bone, index) => [bone, index]));
  const rootInverse = root.matrixWorld.clone().invert();
  const materials = createMaterials(options);
  const materialBuffers = materials.map(() => ({
    positions: [], normals: [], uvs: [], skinIndices: [], skinWeights: [], vertexCount: 0
  }));
  let segmentCount = 0, detailCount = 0;
  const formNames = [];

  root.traverse(node => { if (node.isMesh) node.visible = false; });

  function appendGeometry(geometry, materialSlot, boneA, boneB = null, start = null, end = null) {
    const position = geometry.getAttribute("position");
    const normal = geometry.getAttribute("normal");
    const uv = geometry.getAttribute("uv");
    if (!position || !normal || !uv) {
      geometry.dispose();
      throw new Error("Procedural character geometry is missing required vertex attributes.");
    }
    const indexA = boneIndex.get(boneA);
    const indexB = boneB ? boneIndex.get(boneB) : indexA;
    if (indexA === undefined || indexB === undefined || !materialBuffers[materialSlot]) {
      geometry.dispose();
      throw new Error("A procedural geometry segment could not be bound to the Mixamo skeleton or material.");
    }
    const target = materialBuffers[materialSlot];
    const direction = start && end ? end.clone().sub(start) : null;
    const lengthSq = direction ? direction.lengthSq() : 0;
    for (let i = 0; i < position.count; i++) {
      const local = new THREE.Vector3(position.getX(i), position.getY(i), position.getZ(i));
      const world = local.clone().applyMatrix4(root.matrixWorld);
      let t = 0;
      if (direction && lengthSq > 1e-8) {
        t = THREE.MathUtils.clamp(world.clone().sub(start).dot(direction) / lengthSq, 0, 1);
      }
      target.positions.push(position.getX(i), position.getY(i), position.getZ(i));
      target.normals.push(normal.getX(i), normal.getY(i), normal.getZ(i));
      target.uvs.push(uv.getX(i), uv.getY(i));
      target.skinIndices.push(indexA, indexB, 0, 0);
      target.skinWeights.push(1 - t, t, 0, 0);
    }
    target.vertexCount += position.count;
    segmentCount++;
    geometry.dispose();
  }

  function appendAttachedGeometry(geometry, materialSlot, bone, localPosition, localScale, localRotation = [0, 0, 0], name = "") {
    const localMatrix = new THREE.Matrix4().compose(
      new THREE.Vector3(...localPosition),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(...localRotation)),
      new THREE.Vector3(...localScale)
    );
    const worldMatrix = new THREE.Matrix4().multiplyMatrices(bone.matrixWorld, localMatrix);
    geometry.applyMatrix4(new THREE.Matrix4().multiplyMatrices(rootInverse, worldMatrix));
    appendGeometry(geometry, materialSlot, bone, bone);
    detailCount++;
    if (name) formNames.push(name);
  }

  // Bone-spanning capsules form the continuous skinned body.
  for (const bone of bones) {
    const children = bone.children.filter(child => child.isBone && !/end$/i.test(normalizeName(child.name)));
    if (!children.length) continue;
    const start = bone.getWorldPosition(new THREE.Vector3());
    for (const child of children) {
      const end = child.getWorldPosition(new THREE.Vector3());
      const distance = start.distanceTo(end);
      if (distance < 0.025) continue;
      // The torso is built as one tapered surface below; omit its individual
      // spine/hip capsules so they cannot show through as stacked bubbles.
      if (/^(?:mixamorig)?(?:hips|pelvis|spine\\d*|chest)$/i.test(normalizeName(bone.name))) continue;
      const midpoint = start.clone().add(end).multiplyScalar(0.5);
      const direction = end.clone().sub(start).normalize();
      const radius = bodyRadius(bone.name, style, proportion);
      // Extend each capsule slightly past both joint centres. Exact end-to-end
      // capsules leave visible pinched seams when the rig bends; a small overlap
      // keeps the silhouette continuous without adding another draw call.
      const cylinderLength = Math.max(0.005, distance + radius * 0.9 - 2 * radius);
      const geometry = new THREE.CapsuleGeometry(radius, cylinderLength, Math.max(3, Math.floor(radial / 2)), radial).toNonIndexed();
      const shape = segmentShape(bone.name);
      geometry.scale(shape.x, 1, shape.z);
      const rotation = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction);
      const worldMatrix = new THREE.Matrix4().compose(midpoint, rotation, new THREE.Vector3(1, 1, 1));
      geometry.applyMatrix4(new THREE.Matrix4().multiplyMatrices(rootInverse, worldMatrix));
      appendGeometry(geometry, materialIndex(bone.name), bone, child, start, end);
    }
  }

  // One tapered, ring-built torso replaces the stacked spine/hip capsules.
  // The vertex weights blend from pelvis to upper spine for natural bending.
  const torsoLower = bones.find(bone => /^(?:mixamorig)?hips$|pelvis$/i.test(normalizeName(bone.name)));
  const torsoUpper = bones.find(bone => /spine2$|chest$/i.test(normalizeName(bone.name)))
    || bones.find(bone => /spine1$/i.test(normalizeName(bone.name)));
  if (torsoLower && torsoUpper) {
    const torsoStart = torsoLower.getWorldPosition(new THREE.Vector3());
    const torsoEnd = torsoUpper.getWorldPosition(new THREE.Vector3());
    const axis = torsoEnd.clone().sub(torsoStart);
    const torsoLength = axis.length();
    if (torsoLength > 0.12) {
      axis.normalize();
      const reference = Math.abs(axis.y) > 0.92 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0);
      const side = new THREE.Vector3().crossVectors(axis, reference).normalize();
      const front = new THREE.Vector3().crossVectors(side, axis).normalize();
      const width = style === "lean" ? 0.125 : style === "strong" ? 0.155 : 0.14;
      const depth = width * 0.62;
      const profiles = [
        [0.00, 0.78, 0.68], [0.12, 0.94, 0.82], [0.34, 0.88, 0.76],
        [0.58, 0.92, 0.78], [0.82, 1.12, 0.84], [1.00, 0.98, 0.76]
      ];
      const around = Math.max(12, radial * 2);
      const torsoPositions = [], torsoUvs = [], torsoIndices = [];
      for (let ring = 0; ring < profiles.length; ring++) {
        const [t, widthScale, depthScale] = profiles[ring];
        const center = torsoStart.clone().addScaledVector(axis, torsoLength * t);
        for (let j = 0; j < around; j++) {
          const angle = j / around * Math.PI * 2;
          const point = center.clone()
            .addScaledVector(side, Math.cos(angle) * width * widthScale)
            .addScaledVector(front, Math.sin(angle) * depth * depthScale);
          point.applyMatrix4(rootInverse);
          torsoPositions.push(point.x, point.y, point.z);
          torsoUvs.push(j / around, t);
        }
      }
      for (let ring = 0; ring < profiles.length - 1; ring++) {
        for (let j = 0; j < around; j++) {
          const a = ring * around + j, b = ring * around + (j + 1) % around;
          const c = (ring + 1) * around + (j + 1) % around, d = (ring + 1) * around + j;
          torsoIndices.push(a, b, d, b, c, d);
        }
      }
      const torsoGeometry = new THREE.BufferGeometry();
      torsoGeometry.setAttribute("position", new THREE.Float32BufferAttribute(torsoPositions, 3));
      torsoGeometry.setAttribute("uv", new THREE.Float32BufferAttribute(torsoUvs, 2));
      torsoGeometry.setIndex(torsoIndices);
      torsoGeometry.computeVertexNormals();
      const torsoNonIndexed = torsoGeometry.toNonIndexed();
      torsoGeometry.dispose();
      appendGeometry(torsoNonIndexed, 1, torsoLower, torsoUpper, torsoStart, torsoEnd);
      formNames.push("P11_Shirt_Continuous_Tapered_Torso");
    }
  }

  // Terminal forms close the open ends of the head, hands and feet.
  for (const bone of bones) {
    const name = normalizeName(bone.name);
    let kind = "";
    if (/head$/.test(name)) kind = "head";
    else if (/hand$/.test(name)) kind = "hand";
    else if (/foot$/.test(name)) kind = "foot";
    if (!kind) continue;
    const radius = bodyRadius(bone.name, style, proportion);
    const geometry = new THREE.SphereGeometry(radius, radial, Math.max(8, Math.floor(radial * 0.9))).toNonIndexed();
    if (kind === "head") geometry.scale(0.88, 1.18, 0.94);
    else if (kind === "foot") geometry.scale(0.9, 0.62, 1.55);
    else geometry.scale(0.82, 0.72, 0.9);
    const point = bone.getWorldPosition(new THREE.Vector3());
    const translation = new THREE.Matrix4().makeTranslation(point.x, point.y, point.z);
    geometry.applyMatrix4(new THREE.Matrix4().multiplyMatrices(rootInverse, translation));
    appendGeometry(geometry, materialIndex(bone.name), bone);
  }

  // Face details are part of the same skinned mesh, not separate draw calls.
  const headBone = bones.find(bone => /head$/i.test(normalizeName(bone.name)));
  if (headBone) {
    const headScale = headBone.getWorldScale(new THREE.Vector3());
    const inverseHeadScale = [
      1 / Math.max(1e-6, Math.abs(headScale.x)),
      1 / Math.max(1e-6, Math.abs(headScale.y)),
      1 / Math.max(1e-6, Math.abs(headScale.z))
    ];
    const addHeadDetail = (radius, slot, name, offset, extraScale = [1, 1, 1], width = radial, height = Math.max(8, Math.floor(radial * 0.7))) => {
      const geometry = new THREE.SphereGeometry(radius, width, height).toNonIndexed();
      const position = offset.map((value, index) => value * inverseHeadScale[index]);
      const scale = inverseHeadScale.map((value, index) => value * extraScale[index]);
      appendAttachedGeometry(geometry, slot, headBone, position, scale, [0, 0, 0], name);
    };
    addHeadDetail(0.105, 5, "P11_Hair_Cap", [0, 0.072, -0.002], [0.98, 0.68, 0.98]);
    addHeadDetail(0.078, 5, "P11_Hair_Front", [0, 0.045, 0.066], [1.12, 0.42, 0.42], Math.max(10, radial - 2), 8);
    for (const side of [-1, 1]) {
      addHeadDetail(0.012, 6, "P11_Eye_White", [side * 0.038, 0.012, 0.094], [1.25, 0.78, 0.55], 10, 8);
      addHeadDetail(0.006, 7, "P11_Iris", [side * 0.038, 0.012, 0.100], [1, 1, 1], 8, 6);
      addHeadDetail(0.018, 0, "P11_Ear", [side * 0.092, -0.002, 0], [0.55, 1, 0.65], 10, 8);
      addHeadDetail(0.022, 5, "P11_Eyebrow", [side * 0.038, 0.034, 0.091], [1.35, 0.24, 0.28], 10, 6);
    }
    addHeadDetail(0.014, 0, "P11_Nose", [0, -0.012, 0.104], [0.72, 0.9, 1.05], 10, 8);
    addHeadDetail(0.025, 8, "P11_Mouth", [0, -0.052, 0.091], [1, 0.18, 0.2], 12, 6);
  }

  const addBoneVolume = (bone, materialSlot, name, size, offset = [0, 0, 0]) => {
    if (!bone) return;
    const position = bone.worldToLocal(bone.getWorldPosition(new THREE.Vector3()).add(new THREE.Vector3(...offset))).toArray();
    const worldScale = bone.getWorldScale(new THREE.Vector3());
    const scale = [
      size[0] / Math.max(1e-6, Math.abs(worldScale.x)),
      size[1] / Math.max(1e-6, Math.abs(worldScale.y)),
      size[2] / Math.max(1e-6, Math.abs(worldScale.z))
    ];
    const geometry = new THREE.SphereGeometry(1, Math.max(8, radial), Math.max(6, Math.floor(radial * 0.75))).toNonIndexed();
    appendAttachedGeometry(geometry, materialSlot, bone, position, scale, [0, 0, 0], name);
  };

  const findBone = pattern => bones.find(bone => pattern.test(normalizeName(bone.name)));
  const chestBone = findBone(/spine2$|chest$/) || findBone(/spine1$/);
  const pelvisBone = findBone(/hips$|pelvis$/);
  const shoulderBones = bones.filter(bone => /shoulder$|shoulder[lr]$|leftshoulder|rightshoulder/.test(normalizeName(bone.name)));
  const torsoWidth = style === "lean" ? 0.135 : style === "strong" ? 0.19 : 0.16;

  if (chestBone) {

    const collarGeometry = new THREE.TorusGeometry(0.052, 0.009, 6, 16).toNonIndexed();
    const chestScale = chestBone.getWorldScale(new THREE.Vector3());
    const inverseChestScale = [
      1 / Math.max(1e-6, Math.abs(chestScale.x)),
      1 / Math.max(1e-6, Math.abs(chestScale.y)),
      1 / Math.max(1e-6, Math.abs(chestScale.z))
    ];
    appendAttachedGeometry(collarGeometry, 0, chestBone, [0, 0.105 * inverseChestScale[1], 0], inverseChestScale, [Math.PI / 2, 0, 0], "P11_Neck_Collar");
  }

  for (const shoulder of shoulderBones) addBoneVolume(shoulder, 1, "P11_Shirt_Shoulder", [0.06, 0.062, 0.06]);

  for (const bone of bones) {
    const n = normalizeName(bone.name);
    if (/upleg|thigh/.test(n)) {
      addBoneVolume(bone, 2, "P11_Shorts_Thigh", [0.058, 0.09, 0.058]);
    } else if (/forearm/.test(n)) {
      addBoneVolume(bone, 0, "P11_Forearm", [0.038, 0.09, 0.038]);
    } else if (/arm$/.test(n) && !/shoulder/.test(n)) {
      addBoneVolume(bone, 1, "P11_Shirt_Sleeve", [0.046, 0.09, 0.046]);
    } else if (/(?:^|left|right)leg$|calf|shin/.test(n)) {
      addBoneVolume(bone, 3, "P11_Sock_Calf", [0.043, 0.105, 0.043]);
    }
    if (/foot$/.test(n)) {
      addBoneVolume(bone, 4, "P11_Boot_Toe", [0.06, 0.04, 0.095], [0, -0.018, 0.048]);
      addBoneVolume(bone, 4, "P11_Boot_Sole", [0.062, 0.016, 0.095], [0, -0.043, 0.042]);
    }
  }

  // Small construction details make the kit read as clothing rather than a set of capsules.
  // Cuffs and boot studs remain attached to the existing Mixamo bones and are merged
  // into the same material-grouped SkinnedMesh, so the character still has one draw mesh.
  const addRing = (bone, materialSlot, name, radius, tube, offsetY = 0) => {
    if (!bone) return;
    const worldScale = bone.getWorldScale(new THREE.Vector3());
    const inverseScale = [
      1 / Math.max(1e-6, Math.abs(worldScale.x)),
      1 / Math.max(1e-6, Math.abs(worldScale.y)),
      1 / Math.max(1e-6, Math.abs(worldScale.z))
    ];
    const geometry = new THREE.TorusGeometry(radius, tube, 6, Math.max(12, radial * 2)).toNonIndexed();
    appendAttachedGeometry(geometry, materialSlot, bone, [0, offsetY * inverseScale[1], 0], inverseScale, [Math.PI / 2, 0, 0], name);
  };

  for (const bone of bones) {
    const n = normalizeName(bone.name);
    if (/forearm/.test(n)) {
      addRing(bone, 1, "P11_Shirt_Cuff", 0.036, 0.005, 0.075);
    } else if (/(?:^|left|right)leg$|calf|shin/.test(n)) {
      addRing(bone, 3, "P11_Sock_Top_Cuff", 0.041, 0.006, 0.075);
    }
    if (/foot$/.test(n)) {
      // Four understated molded studs per boot; kept as low-poly geometry.
      for (const side of [-1, 1]) {
        for (const fore of [-1, 1]) {
          addBoneVolume(bone, 4, "P11_Boot_Stud", [0.009, 0.008, 0.009], [side * 0.034, -0.052, 0.018 + fore * 0.035]);
        }
      }
    }
  }

  const positions = [], normals = [], uvs = [], skinIndices = [], skinWeights = [], groups = [];
  let vertexStart = 0;
  for (let slot = 0; slot < materialBuffers.length; slot++) {
    const buffer = materialBuffers[slot];
    if (!buffer.vertexCount) continue;
    for (const value of buffer.positions) positions.push(value);
    for (const value of buffer.normals) normals.push(value);
    for (const value of buffer.uvs) uvs.push(value);
    for (const value of buffer.skinIndices) skinIndices.push(value);
    for (const value of buffer.skinWeights) skinWeights.push(value);
    groups.push({ start: vertexStart, count: buffer.vertexCount, materialIndex: slot });
    vertexStart += buffer.vertexCount;
  }
  if (!vertexStart || !segmentCount) throw new Error("No usable bone segments were found in this character rig.");

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("normal", new THREE.Float32BufferAttribute(normals, 3));
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setAttribute("skinIndex", new THREE.Uint16BufferAttribute(skinIndices, 4));
  geometry.setAttribute("skinWeight", new THREE.Float32BufferAttribute(skinWeights, 4));
  for (const group of groups) geometry.addGroup(group.start, group.count, group.materialIndex);

  const mesh = new THREE.SkinnedMesh(geometry, materials);
  mesh.name = "P11_Generated_Character_Mesh";
  mesh.userData.p11Generated = true;
  mesh.userData.p11GeneratedCharacter = true;
  mesh.userData.p11FormNames = formNames;
  mesh.frustumCulled = false;
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  root.add(mesh);
  root.updateMatrixWorld(true);
  mesh.bind(new THREE.Skeleton(bones), root.matrixWorld);

  const rawBounds = new THREE.Box3().setFromBufferAttribute(mesh.geometry.getAttribute("position"));
  const rawSize = rawBounds.getSize(new THREE.Vector3());
  const skeletonBounds = new THREE.Box3();
  for (const bone of bones) skeletonBounds.expandByPoint(bone.getWorldPosition(new THREE.Vector3()));
  const skeletonSize = skeletonBounds.getSize(new THREE.Vector3());
  mesh.computeBoundingBox();
  const skinnedSize = mesh.boundingBox?.getSize(new THREE.Vector3()) || new THREE.Vector3();

  return {
    mesh,
    bones,
    boneIndex,
    materials,
    segments: segmentCount,
    vertices: positions.length / 3,
    details: detailCount,
    debug: { rootScale: root.scale.x, rawSize, skeletonSize, skinnedSize, materialGroups: groups.length }
  };
}
