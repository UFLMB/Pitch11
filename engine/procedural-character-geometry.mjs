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
    ["skin", options.skinColor ?? 0xa96f50, 0.82],
    ["shirt", options.shirtColor ?? 0x2869dc, 0.78],
    ["shorts", options.shortsColor ?? 0xe9e9eb, 0.78],
    ["socks", options.socksColor ?? 0xe9e9eb, 0.78],
    ["boots", options.bootsColor ?? 0x20252d, 0.58]
  ];
  return definitions.map(([name, color, roughness]) => {
    const material = new THREE.MeshStandardMaterial({ color, roughness, metalness: 0 });
    material.name = "P11_" + name[0].toUpperCase() + name.slice(1) + "_Material";
    return material;
  });
}

/**
 * Builds one editable low-poly footballer mesh from an existing Mixamo rig.
 * The source FBX meshes are hidden but not destroyed; the original bones and
 * animation targets remain intact. Geometry is authored in root-local space.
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
  const positions = [], normals = [], uvs = [], skinIndices = [], skinWeights = [], groups = [];
  let vertexStart = 0, segmentCount = 0, detailCount = 0;

  // Hide only the original FBX meshes. They remain in the cloned hierarchy
  // as a safe fallback reference and are never disposed from the shared asset.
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
    if (indexA === undefined || indexB === undefined) {
      geometry.dispose();
      throw new Error("A procedural geometry segment could not be bound to the Mixamo skeleton.");
    }
    const direction = start && end ? end.clone().sub(start) : null;
    const lengthSq = direction ? direction.lengthSq() : 0;
    for (let i = 0; i < position.count; i++) {
      const local = new THREE.Vector3(position.getX(i), position.getY(i), position.getZ(i));
      const world = local.clone().applyMatrix4(root.matrixWorld);
      let t = 0;
      if (direction && lengthSq > 1e-8) {
        t = THREE.MathUtils.clamp(world.clone().sub(start).dot(direction) / lengthSq, 0, 1);
      }
      positions.push(position.getX(i), position.getY(i), position.getZ(i));
      normals.push(normal.getX(i), normal.getY(i), normal.getZ(i));
      uvs.push(uv.getX(i), uv.getY(i));
      skinIndices.push(indexA, indexB, 0, 0);
      skinWeights.push(1 - t, t, 0, 0);
    }
    groups.push({ start: vertexStart, count: position.count, materialIndex: materialSlot });
    vertexStart += position.count;
    segmentCount++;
    geometry.dispose();
  }

  for (const bone of bones) {
    const children = bone.children.filter(child => child.isBone && !/end$/i.test(normalizeName(child.name)));
    if (!children.length) continue;
    const start = bone.getWorldPosition(new THREE.Vector3());
    for (const child of children) {
      const end = child.getWorldPosition(new THREE.Vector3());
      const distance = start.distanceTo(end);
      if (distance < 0.025) continue;
      const midpoint = start.clone().add(end).multiplyScalar(0.5);
      const direction = end.clone().sub(start).normalize();
      const radius = bodyRadius(bone.name, style, proportion);
      const cylinderLength = Math.max(0.005, distance - 2 * radius);
      const geometry = new THREE.CapsuleGeometry(radius, cylinderLength, Math.max(3, Math.floor(radial / 2)), radial).toNonIndexed();
      const shape = segmentShape(bone.name);
      geometry.scale(shape.x, 1, shape.z);
      const rotation = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction);
      const worldMatrix = new THREE.Matrix4().compose(midpoint, rotation, new THREE.Vector3(1, 1, 1));
      geometry.applyMatrix4(new THREE.Matrix4().multiplyMatrices(rootInverse, worldMatrix));
      appendGeometry(geometry, materialIndex(bone.name), bone, child, start, end);
    }
  }

  // Head, hands and feet close the open ends of the capsule segments.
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

  if (!segmentCount) throw new Error("No usable bone segments were found in this character rig.");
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
  mesh.frustumCulled = false;
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  root.add(mesh);
  root.updateMatrixWorld(true);
  mesh.bind(new THREE.Skeleton(bones), root.matrixWorld);

  const headBone = bones.find(bone => /head$/i.test(normalizeName(bone.name)));
  if (headBone) {
    const skinDetail = new THREE.MeshStandardMaterial({ color: options.skinColor ?? 0xa96f50, roughness: 0.82 });
    skinDetail.name = "P11_Skin_Detail";
    const hairDetail = new THREE.MeshStandardMaterial({ color: options.hairColor ?? 0x302722, roughness: 0.9 });
    hairDetail.name = "P11_Hair_Detail";
    const eyeWhite = new THREE.MeshStandardMaterial({ color: 0xe9e5dc, roughness: 0.48 });
    eyeWhite.name = "P11_Eye_White_Material";
    const iris = new THREE.MeshStandardMaterial({ color: 0x4c6b75, roughness: 0.42 });
    iris.name = "P11_Iris_Material";
    const mouthMaterial = new THREE.MeshStandardMaterial({ color: 0x51352f, roughness: 0.9 });
    mouthMaterial.name = "P11_Mouth_Material";
    const headScale = headBone.getWorldScale(new THREE.Vector3());
    const inverseHeadScale = new THREE.Vector3(
      1 / Math.max(1e-6, Math.abs(headScale.x)),
      1 / Math.max(1e-6, Math.abs(headScale.y)),
      1 / Math.max(1e-6, Math.abs(headScale.z))
    );
    const addDetail = (detailGeometry, material, name, offset, rotation = null) => {
      detailGeometry.scale(inverseHeadScale.x, inverseHeadScale.y, inverseHeadScale.z);
      const part = new THREE.Mesh(detailGeometry, material);
      part.name = name;
      part.userData.p11Generated = true;
      part.userData.p11AnatomyForm = true;
      part.position.set(offset[0] * inverseHeadScale.x, offset[1] * inverseHeadScale.y, offset[2] * inverseHeadScale.z);
      if (rotation) part.rotation.set(...rotation);
      part.castShadow = true;
      part.receiveShadow = true;
      headBone.add(part);
      detailCount++;
      return part;
    };

    const hair = addDetail(new THREE.SphereGeometry(0.105, radial, Math.max(8, Math.floor(radial * 0.7))), hairDetail, "P11_Hair_Cap", [0, 0.072, -0.002]);
    hair.scale.set(0.98, 0.68, 0.98);
    const fringe = addDetail(new THREE.SphereGeometry(0.078, Math.max(10, radial - 2), 8), hairDetail, "P11_Hair_Front", [0, 0.045, 0.066]);
    fringe.scale.set(1.12, 0.42, 0.42);
    for (const side of [-1, 1]) {
      const eye = addDetail(new THREE.SphereGeometry(0.012, 10, 8), eyeWhite, "P11_Eye_White", [side * 0.038, 0.012, 0.094]);
      eye.scale.set(1.25, 0.78, 0.55);
      addDetail(new THREE.SphereGeometry(0.006, 8, 6), iris, "P11_Iris", [side * 0.038, 0.012, 0.100]);
      addDetail(new THREE.SphereGeometry(0.018, 10, 8), skinDetail, "P11_Ear", [side * 0.092, -0.002, 0]).scale.set(0.55, 1, 0.65);
      const brow = addDetail(new THREE.SphereGeometry(0.022, 10, 6), hairDetail, "P11_Eyebrow", [side * 0.038, 0.034, 0.091]);
      brow.scale.set(1.35, 0.24, 0.28);
    }
    const nose = addDetail(new THREE.SphereGeometry(0.014, 10, 8), skinDetail, "P11_Nose", [0, -0.012, 0.104]);
    nose.scale.set(0.72, 0.9, 1.05);
    const mouth = addDetail(new THREE.SphereGeometry(0.025, 12, 6), mouthMaterial, "P11_Mouth", [0, -0.052, 0.091]);
    mouth.scale.set(1, 0.18, 0.2);
  }

  const addBoneVolume = (bone, material, name, size, offset = [0, 0, 0]) => {
    if (!bone) return;
    const position = bone.worldToLocal(bone.getWorldPosition(new THREE.Vector3()).add(new THREE.Vector3(...offset)));
    const worldScale = bone.getWorldScale(new THREE.Vector3());
    const part = new THREE.Mesh(new THREE.SphereGeometry(1, Math.max(12, radial), Math.max(8, Math.floor(radial * 0.75))), material);
    part.name = name;
    part.userData.p11Generated = true;
    part.userData.p11AnatomyForm = true;
    part.position.copy(position);
    part.scale.set(
      size[0] / Math.max(1e-6, Math.abs(worldScale.x)),
      size[1] / Math.max(1e-6, Math.abs(worldScale.y)),
      size[2] / Math.max(1e-6, Math.abs(worldScale.z))
    );
    part.castShadow = true;
    part.receiveShadow = true;
    bone.add(part);
    detailCount++;
  };

  const findBone = pattern => bones.find(bone => pattern.test(normalizeName(bone.name)));
  const chestBone = findBone(/spine2$|chest$/) || findBone(/spine1$/);
  const pelvisBone = findBone(/hips$|pelvis$/);
  const shoulderBones = bones.filter(bone => /shoulder$|shoulder[lr]$|leftshoulder|rightshoulder/.test(normalizeName(bone.name)));
  const torsoWidth = style === "lean" ? 0.135 : style === "strong" ? 0.19 : 0.16;

  if (chestBone) {
    addBoneVolume(chestBone, materials[1], "P11_Shirt_Torso", [torsoWidth, 0.185, 0.09]);
    const collarGeometry = new THREE.TorusGeometry(0.052, 0.009, 6, 16);
    const chestScale = chestBone.getWorldScale(new THREE.Vector3());
    collarGeometry.scale(
      1 / Math.max(1e-6, Math.abs(chestScale.x)),
      1 / Math.max(1e-6, Math.abs(chestScale.y)),
      1 / Math.max(1e-6, Math.abs(chestScale.z))
    );
    const collar = new THREE.Mesh(collarGeometry, materials[0]);
    collar.name = "P11_Neck_Collar";
    collar.userData.p11Generated = true;
    collar.userData.p11AnatomyForm = true;
    collar.position.set(0, 0.105 / Math.max(1e-6, Math.abs(chestScale.y)), 0);
    collar.rotation.x = Math.PI / 2;
    collar.castShadow = true;
    chestBone.add(collar);
    detailCount++;
  }
  if (pelvisBone) addBoneVolume(pelvisBone, materials[2], "P11_Shorts_Waist", [0.145, 0.085, 0.09]);
  for (const shoulder of shoulderBones) addBoneVolume(shoulder, materials[1], "P11_Shirt_Shoulder", [0.06, 0.062, 0.06]);

  for (const bone of bones) {
    const n = normalizeName(bone.name);
    if (/upleg|thigh/.test(n)) {
      addBoneVolume(bone, materials[2], "P11_Shorts_Thigh", [0.058, 0.09, 0.058]);
    } else if (/forearm/.test(n)) {
      addBoneVolume(bone, materials[0], "P11_Forearm", [0.038, 0.09, 0.038]);
    } else if (/arm$/.test(n) && !/shoulder/.test(n)) {
      addBoneVolume(bone, materials[1], "P11_Shirt_Sleeve", [0.046, 0.09, 0.046]);
    } else if (/(?:^|left|right)leg$|calf|shin/.test(n)) {
      addBoneVolume(bone, materials[3], "P11_Sock_Calf", [0.043, 0.105, 0.043]);
    }
    if (/foot$/.test(n)) {
      addBoneVolume(bone, materials[4], "P11_Boot_Toe", [0.06, 0.04, 0.095], [0, -0.018, 0.048]);
      addBoneVolume(bone, materials[4], "P11_Boot_Sole", [0.062, 0.016, 0.095], [0, -0.043, 0.042]);
    }
  }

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
    debug: { rootScale: root.scale.x, rawSize, skeletonSize, skinnedSize }
  };
}
