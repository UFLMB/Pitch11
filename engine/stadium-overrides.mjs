const SUPABASE_URL = "https://ujuptqzlpubcdelrjmja.supabase.co";
const SUPABASE_PUBLISHABLE_KEY = "sb_publishable_mI4mGppqhAbG3T2H3b7z3Q_PK09LaD_";

export function getStadiumObjectPath(object, root) {
  const parts = [];
  let node = object;
  while (node && node !== root) {
    const index = node.parent?.children?.indexOf(node) ?? 0;
    parts.push((node.name || node.type || "Object") + "[" + index + "]");
    node = node.parent;
  }
  return node === root ? parts.reverse().join("/") : "";
}

export async function fetchPublishedStadiumOverrides() {
  const url = SUPABASE_URL + "/rest/v1/stadium_overrides?id=eq.main&select=version,patches,updated_at";
  const response = await fetch(url, {
    headers: { apikey: SUPABASE_PUBLISHABLE_KEY, Accept: "application/json" },
    signal: AbortSignal.timeout(3500),
    cache: "no-store",
  });
  if (!response.ok) throw new Error("Published stadium data unavailable (HTTP " + response.status + ").");
  const rows = await response.json();
  const row = Array.isArray(rows) ? rows[0] : null;
  if (!row) return { version: 0, patches: [], updatedAt: null };
  return {
    version: Number(row.version) || 0,
    patches: Array.isArray(row.patches) ? row.patches : [],
    updatedAt: row.updated_at || null,
  };
}

function applyVector(target, values, min, max) {
  if (!values || typeof values !== "object") return;
  for (const axis of ["x", "y", "z"]) {
    if (Number.isFinite(Number(values[axis]))) target[axis] = Math.max(min, Math.min(max, Number(values[axis])));
  }
}

export function applyStadiumOverridePatches(root, patches) {
  if (!root || !Array.isArray(patches)) return { applied: 0, missing: 0 };
  const byPath = new Map();
  root.traverse((object) => {
    if (object !== root && ((object.isMesh && object.geometry) || (object.isGroup && object.name && object.children?.length))) {
      byPath.set(getStadiumObjectPath(object, root), object);
    }
  });
  let applied = 0, missing = 0;
  for (const entry of patches) {
    if (String(entry?.id || "").startsWith("runtime:") || String(entry?.id || "").startsWith("imported-content:")) continue;
    const object = byPath.get(entry?.id), patch = entry?.patch;
    if (!object || !patch || typeof patch !== "object") { missing++; continue; }
    applyVector(object.position, patch.position, -500, 500);
    applyVector(object.rotation, patch.rotation, -Math.PI * 8, Math.PI * 8);
    applyVector(object.scale, patch.scale, 0.05, 10);
    if (typeof patch.visible === "boolean") object.visible = patch.visible;
    if (object.material && (patch.color || Number.isFinite(Number(patch.roughness)) || Number.isFinite(Number(patch.metalness)))) {
      if (!object.userData.p11PublishedMaterialCloned) {
        object.material = Array.isArray(object.material)
          ? object.material.map((material) => material?.clone?.() || material)
          : object.material.clone();
        object.userData.p11PublishedMaterialCloned = true;
      }
      const materials = Array.isArray(object.material) ? object.material : [object.material];
      for (const material of materials) {
        if (!material) continue;
        if (patch.color && material.color) material.color.set(patch.color);
        if (Number.isFinite(Number(patch.roughness)) && "roughness" in material) material.roughness = Math.max(0, Math.min(1, Number(patch.roughness)));
        if (Number.isFinite(Number(patch.metalness)) && "metalness" in material) material.metalness = Math.max(0, Math.min(1, Number(patch.metalness)));
        material.needsUpdate = true;
      }
    }
    object.updateMatrixWorld(true);
    applied++;
  }
  root.updateMatrixWorld(true);
  return { applied, missing };
}