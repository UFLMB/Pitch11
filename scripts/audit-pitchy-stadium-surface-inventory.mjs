import fs from 'node:fs';
import assert from 'node:assert/strict';

const componentCount = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };
const componentBytes = { 5121: 1, 5123: 2, 5125: 4, 5126: 4 };

function readModel(path) {
  const bytes = fs.readFileSync(path);
  assert.equal(bytes.toString('ascii', 0, 4), 'glTF', `Invalid GLB: ${path}`);
  assert.equal(bytes.readUInt32LE(4), 2, `Unsupported GLB version: ${path}`);
  const jsonLength = bytes.readUInt32LE(12);
  const gltf = JSON.parse(bytes.toString('utf8', 20, 20 + jsonLength).replace(/\\0+$/,'').trim());
  const binaryHeader = 20 + jsonLength;
  assert.equal(bytes.readUInt32LE(binaryHeader + 4), 0x004e4942, `Missing BIN chunk: ${path}`);
  return { gltf, bytes, binaryStart: binaryHeader + 8 };
}

function readAccessor(model, index) {
  const a = model.gltf.accessors[index];
  const view = model.gltf.bufferViews[a.bufferView];
  const n = componentCount[a.type], size = componentBytes[a.componentType];
  assert.ok(n && size, `Unsupported accessor ${index}`);
  const stride = view.byteStride || n * size;
  const start = model.binaryStart + (view.byteOffset || 0) + (a.byteOffset || 0);
  const dv = new DataView(model.bytes.buffer, model.bytes.byteOffset, model.bytes.byteLength);
  const read = a.componentType === 5126 ? o => dv.getFloat32(o, true)
    : a.componentType === 5123 ? o => dv.getUint16(o, true)
    : a.componentType === 5125 ? o => dv.getUint32(o, true) : o => dv.getUint8(o);
  return Array.from({ length: a.count }, (_, i) =>
    Array.from({ length: n }, (_, c) => read(start + i * stride + c * size)));
}

function range(values, axis) {
  if (!values.length) return 'n/a';
  const xs = values.map(v => v[axis]);
  return `${Math.min(...xs).toFixed(3)}..${Math.max(...xs).toFixed(3)}`;
}

function audit(path) {
  const model = readModel(path), { gltf } = model;
  console.log(`\\n=== STADIUM SURFACE INVENTORY: ${path} ===`);
  console.log(`nodes=${(gltf.nodes || []).length}, meshes=${(gltf.meshes || []).length}, materials=${(gltf.materials || []).length}, textures=${(gltf.textures || []).length}, images=${(gltf.images || []).length}`);
  for (const [nodeIndex, node] of (gltf.nodes || []).entries()) {
    if (!Number.isInteger(node.mesh)) continue;
    const mesh = gltf.meshes[node.mesh];
    const primitiveRows = [];
    for (const [primitiveIndex, primitive] of (mesh.primitives || []).entries()) {
      const material = gltf.materials?.[primitive.material] || {};
      const pbr = material.pbrMetallicRoughness || {};
      const pos = primitive.attributes?.POSITION === undefined ? [] : readAccessor(model, primitive.attributes.POSITION);
      const uv = primitive.attributes?.TEXCOORD_0 === undefined ? [] : readAccessor(model, primitive.attributes.TEXCOORD_0);
      const materialTextures = [
        ['baseColor', pbr.baseColorTexture?.index],
        ['metallicRoughness', pbr.metallicRoughnessTexture?.index],
        ['normal', material.normalTexture?.index],
        ['occlusion', material.occlusionTexture?.index],
        ['emissive', material.emissiveTexture?.index]
      ].filter(([, index]) => Number.isInteger(index)).map(([kind, index]) => `${kind}:tex${index}`);
      const uvRange = uv.length ? `u=${range(uv,0)} v=${range(uv,1)}` : 'uv=none';
      const posRange = pos.length ? `x=${range(pos,0)} y=${range(pos,1)} z=${range(pos,2)}` : 'position=none';
      primitiveRows.push(`p${primitiveIndex} material="${material.name || '(unnamed)'}" mode=${primitive.mode ?? 4} vertices=${pos.length} ${posRange} ${uvRange} textures=[${materialTextures.join(',')}]`);
    }
    console.log(`NODE ${nodeIndex} "${node.name || '(unnamed)'}" mesh=${node.mesh} "${mesh.name || '(unnamed)'}" primitives=${primitiveRows.length}`);
    for (const row of primitiveRows) console.log(`  ${row}`);
  }
  console.log('=== END INVENTORY ===');
}

for (const path of process.argv.slice(2)) audit(path);
if (process.argv.length <= 2) throw new Error('Pass desktop and mobile GLB paths.');
