import * as THREE from "../vendor/three/build/three.module.js";

const FORMAT = "PITCH11_ANIMATION_V1";

function normalizeBoneName(name) {
  return String(name || "")
    .replace(/_\$AssimpFbx\$_(Translation|Rotation|Scaling)$/i, "")
    .replace(/^mixamorig:/i, "")
    .replace(/[\s_]/g, "")
    .replace(/[^a-z0-9]/gi, "")
    .replace(/^mixamorig\d*/i, "")
    .toLowerCase();
}

/**
 * Converts a Character Studio PITCH11_ANIMATION_V1 document into a Three.js
 * clip bound to the supplied runtime skeleton. Invalid/unknown tracks are
 * ignored; malformed documents fail closed with a descriptive error.
 */
export function createCustomCharacterAnimationClip(data, bones, options = {}) {
  if (!data || data.format !== FORMAT || !Array.isArray(data.tracks)) {
    throw new TypeError("Unsupported Pitch11 custom animation document.");
  }
  if (!Array.isArray(bones) || !bones.length) {
    throw new TypeError("A loaded character skeleton is required.");
  }
  if (data.tracks.length > bones.length) {
    throw new RangeError("Custom animation has more tracks than the character skeleton.");
  }

  const duration = THREE.MathUtils.clamp(Number(data.duration) || 2, 0.5, 10);
  const byName = new Map();
  for (const bone of bones) {
    if (!bone?.isBone || !bone.name) continue;
    const key = normalizeBoneName(bone.name);
    if (!byName.has(key)) byName.set(key, bone);
  }

  const tracks = [];
  const seen = new Set();
  for (const source of data.tracks) {
    if (!source || typeof source.bone !== "string" || !Array.isArray(source.keys)) continue;
    const bone = byName.get(normalizeBoneName(source.bone));
    if (!bone) continue;
    const bindingName = bone.name;
    if (seen.has(bindingName)) continue;
    seen.add(bindingName);
    if (source.keys.length > 2000) throw new RangeError("A custom animation track exceeds 2,000 keyframes.");

    const keys = source.keys
      .filter(key => key && Number.isFinite(Number(key.time)) &&
        Number(key.time) >= 0 && Number(key.time) <= duration &&
        Array.isArray(key.position) && key.position.length === 3 &&
        Array.isArray(key.quaternion) && key.quaternion.length === 4)
      .map(key => {
        const position = key.position.map(Number);
        const quaternion = key.quaternion.map(Number);
        if (!position.every(Number.isFinite) || !quaternion.every(Number.isFinite)) return null;
        const rotation = new THREE.Quaternion(...quaternion);
        if (rotation.lengthSq() < 1e-10) return null;
        rotation.normalize();
        return { time: Number(key.time), position, quaternion: rotation.toArray() };
      })
      .filter(Boolean)
      .sort((a, b) => a.time - b.time);

    const unique = [];
    for (const key of keys) {
      if (unique.length && Math.abs(unique[unique.length - 1].time - key.time) < 0.001) unique[unique.length - 1] = key;
      else unique.push(key);
    }
    if (!unique.length) continue;

    const times = unique.map(key => key.time);
    const positions = unique.flatMap(key => key.position);
    const quaternions = unique.flatMap(key => key.quaternion);
    tracks.push(new THREE.VectorKeyframeTrack(`${bindingName}.position`, times, positions));
    tracks.push(new THREE.QuaternionKeyframeTrack(`${bindingName}.quaternion`, times, quaternions));
  }

  if (!tracks.length) throw new Error("Custom animation contains no valid tracks for this character.");
  const name = String(data.name || options.name || "P11_Custom_Animation").slice(0, 64);
  const clip = new THREE.AnimationClip(name, duration, tracks);
  clip.userData = { ...(clip.userData || {}), p11CustomAnimation: true, sourceFormat: FORMAT };
  return clip;
}

export { FORMAT as PITCH11_CUSTOM_ANIMATION_FORMAT };
