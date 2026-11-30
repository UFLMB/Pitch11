import fs from 'node:fs';
import assert from 'node:assert/strict';

const screenPattern=/(scoreboard|jumbotron|billboard|advert|sponsor|signage|monitor|television|videowall|video[_ -]?wall|display|led[_ -]?(?:panel|screen)|(?:video|stadium|pitch)[_ -]?screen)/i;
const graphicPattern=/(banner|poster|wayfinding|graphic|decal|branding|mural|wall[_ -]?art|pictogram|logo|perimeter[_ -]?boards?|advertising[_ -]?boards?|pitchside[_ -]?boards?|adboards?|hoardings?)/i;
const components={SCALAR:1,VEC2:2,VEC3:3,VEC4:4};
const componentBytes={5121:1,5123:2,5125:4,5126:4};

function readGlb(path){
 const bytes=fs.readFileSync(path);
 assert.equal(bytes.toString('ascii',0,4),'glTF',`Invalid GLB header: ${path}`);
 assert.equal(bytes.readUInt32LE(4),2,`Unsupported GLB version: ${path}`);
 const jsonLength=bytes.readUInt32LE(12),jsonType=bytes.readUInt32LE(16);
 assert.equal(jsonType,0x4e4f534a,`GLB JSON chunk missing: ${path}`);
 const gltf=JSON.parse(bytes.toString('utf8',20,20+jsonLength).replace(/\\0+$/,'').trim());
 const binaryHeader=20+jsonLength,binaryLength=bytes.readUInt32LE(binaryHeader),binaryType=bytes.readUInt32LE(binaryHeader+4);
 assert.equal(binaryType,0x004e4942,`GLB binary chunk missing: ${path}`);
 return {gltf,bytes,binaryStart:binaryHeader+8,binaryLength};
}
function accessorValues(model,index){
 const accessor=model.gltf.accessors[index],view=model.gltf.bufferViews[accessor.bufferView];
 const count=components[accessor.type],size=componentBytes[accessor.componentType];
 assert.ok(count&&size,'Unsupported GLB accessor layout');
 const stride=view.byteStride||count*size;
 const start=model.binaryStart+(view.byteOffset||0)+(accessor.byteOffset||0);
 const data=new DataView(model.bytes.buffer,model.bytes.byteOffset,model.bytes.byteLength);
 const read=accessor.componentType===5126?(offset)=>data.getFloat32(offset,true)
  :accessor.componentType===5123?(offset)=>data.getUint16(offset,true)
  :accessor.componentType===5125?(offset)=>data.getUint32(offset,true)
  :(offset)=>data.getUint8(offset);
 return Array.from({length:accessor.count},(_,i)=>Array.from({length:count},(_,c)=>read(start+i*stride+c*size)));
}
function auditPerimeterGeometry(model,node,path){
 const mesh=model.gltf.meshes[node.mesh],primitive=mesh.primitives.find(p=>p.attributes?.POSITION!==undefined&&p.attributes?.TEXCOORD_0!==undefined);
 assert.ok(primitive,'Perimeter boards must have position and UV attributes');
 const positions=accessorValues(model,primitive.attributes.POSITION);
 const indices=primitive.indices===undefined?positions.map((_,i)=>[i]).flat():accessorValues(model,primitive.indices).map(v=>v[0]);
 const min=[0,1,2].map(k=>Math.min(...positions.map(p=>p[k])));
 const max=[0,1,2].map(k=>Math.max(...positions.map(p=>p[k])));
 const maxAbsX=Math.max(Math.abs(min[0]),Math.abs(max[0])),maxAbsZ=Math.max(Math.abs(min[2]),Math.abs(max[2]));
 const faces=[];let longMin=Infinity,longMax=-Infinity,shortMin=Infinity,shortMax=-Infinity,heightMin=Infinity,heightMax=-Infinity;
 for(let t=0;t<Math.floor(indices.length/3);t++){
  const points=[0,1,2].map(k=>positions[indices[t*3+k]]);
  const a=points[0],b=points[1],c=points[2],u=b.map((v,k)=>v-a[k]),v=c.map((n,k)=>n-a[k]);
  const normal=[u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]],length=Math.hypot(...normal);
  if(length<1e-5||Math.abs(normal[1])/length>.18)continue;
  const axis=Math.abs(normal[2])>=Math.abs(normal[0])?'z':'x';
  const plane=points.reduce((sum,p)=>sum+p[axis==='z'?2:0],0)/3,outerExtent=axis==='z'?maxAbsZ:maxAbsX;
  if(Math.abs(plane)<outerExtent-Math.max(.25,outerExtent*.01))continue;
  for(const p of points){
   if(axis==='z'){longMin=Math.min(longMin,p[0]);longMax=Math.max(longMax,p[0]);}
   else{shortMin=Math.min(shortMin,p[2]);shortMax=Math.max(shortMax,p[2]);}
   heightMin=Math.min(heightMin,p[1]);heightMax=Math.max(heightMax,p[1]);
  }
  faces.push({points,axis,normal});
 }
 assert.equal(faces.length,16,`Expected 16 outward vertical advertising faces, found ${faces.length} in ${path}`);
 assert.ok(longMax-longMin>100&&shortMax-shortMin>60&&heightMax-heightMin>.8,'Perimeter board overlay bounds are incomplete');
 const mappedU=[];
 for(const face of faces)for(const p of face.points){
  let uv=face.axis==='z'?(p[0]-longMin)/(longMax-longMin):(p[2]-shortMin)/(shortMax-shortMin);
  if((face.axis==='z'&&face.normal[2]<0)||(face.axis==='x'&&face.normal[0]>0))uv=1-uv;
  mappedU.push(uv);
 }
 const uvMin=Math.min(...mappedU),uvMax=Math.max(...mappedU);
 assert.ok(Math.abs(uvMin)<.001&&Math.abs(uvMax-1)<.001,'Perimeter board U mapping must normalize to 0..1');
 console.log(`  Perimeter overlay geometry: ${faces.length} outward faces; U spans ${(longMax-longMin).toFixed(1)}m / ${(shortMax-shortMin).toFixed(1)}m; height ${(heightMax-heightMin).toFixed(1)}m.`);
}
function audit(path){
 const model=readGlb(path),surfaces=[];
 for(const node of model.gltf.nodes||[]){
  if(!Number.isInteger(node.mesh))continue;
  const mesh=model.gltf.meshes?.[node.mesh];if(!mesh)continue;
  const materialNames=(mesh.primitives||[]).map(primitive=>model.gltf.materials?.[primitive.material]?.name||'');
  const searchable=[node.name||'',mesh.name||'',...materialNames].join(' ');
  const name=node.name||mesh.name||`mesh-${node.mesh}`;
  surfaces.push({name,screen:screenPattern.test(searchable),graphic:graphicPattern.test(searchable)});
 }
 const facade=surfaces.find(item=>/facade screen/i.test(item.name));
 const fins=surfaces.find(item=>/screen fins/i.test(item.name));
 const perimeterNode=(model.gltf.nodes||[]).find(node=>/perimeter boards/i.test(node.name||''));
 const perimeter=surfaces.find(item=>/perimeter boards/i.test(item.name));
 assert.ok(facade&&fins&&perimeterNode&&perimeter,`Expected architectural facade, screen fins and perimeter boards in ${path}`);
 assert.equal(facade.screen,false,`Architectural facade mesh misclassified as content screen in ${path}`);
 assert.equal(fins.screen,false,`Architectural screen fins misclassified as content screen in ${path}`);
 assert.equal(perimeter.graphic,true,`Perimeter advertising boards not classified as editable graphics in ${path}`);
 auditPerimeterGeometry(model,perimeterNode,path);
 console.log(`PITCHY model coverage ${path}: ${surfaces.filter(x=>x.screen).length} screen candidates, ${surfaces.filter(x=>x.graphic).length} graphic candidates; facade/fins excluded.`);
}
for(const path of process.argv.slice(2))audit(path);
if(process.argv.length<=2)throw new Error('Pass desktop and mobile GLB paths.');
