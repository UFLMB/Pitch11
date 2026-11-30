import fs from 'node:fs';
import assert from 'node:assert/strict';

const screenPattern=/(scoreboard|jumbotron|billboard|advert|sponsor|signage|monitor|television|videowall|video[_ -]?wall|display|led[_ -]?(?:panel|screen)|(?:video|stadium|pitch)[_ -]?screen)/i;
const graphicPattern=/(banner|poster|wayfinding|graphic|decal|branding|mural|wall[_ -]?art|pictogram|logo|perimeter[_ -]?boards?|advertising[_ -]?boards?|pitchside[_ -]?boards?|adboards?|hoardings?)/i;

function readGlb(path){
 const bytes=fs.readFileSync(path);
 assert.equal(bytes.toString('ascii',0,4),'glTF',`Invalid GLB header: ${path}`);
 assert.equal(bytes.readUInt32LE(4),2,`Unsupported GLB version: ${path}`);
 const jsonLength=bytes.readUInt32LE(12),jsonType=bytes.readUInt32LE(16);
 assert.equal(jsonType,0x4e4f534a,`GLB JSON chunk missing: ${path}`);
 return JSON.parse(bytes.toString('utf8',20,20+jsonLength).replace(/\\0+$/,'').trim());
}
function audit(path){
 const gltf=readGlb(path),surfaces=[];
 for(const node of gltf.nodes||[]){
  if(!Number.isInteger(node.mesh))continue;
  const mesh=gltf.meshes?.[node.mesh];if(!mesh)continue;
  const materialNames=(mesh.primitives||[]).map(primitive=>gltf.materials?.[primitive.material]?.name||'');
  const searchable=[node.name||'',mesh.name||'',...materialNames].join(' ');
  const name=node.name||mesh.name||`mesh-${node.mesh}`;
  surfaces.push({name,screen:screenPattern.test(searchable),graphic:graphicPattern.test(searchable),hasUv:(mesh.primitives||[]).some(p=>Number.isInteger(p.attributes?.TEXCOORD_0)),hasPosition:(mesh.primitives||[]).some(p=>Number.isInteger(p.attributes?.POSITION))});
 }
 const facade=surfaces.find(item=>/facade screen/i.test(item.name));
 const fins=surfaces.find(item=>/screen fins/i.test(item.name));
 const perimeter=surfaces.find(item=>/perimeter boards/i.test(item.name));
 assert.ok(facade,`Facade screen mesh not found in ${path}`);
 assert.ok(fins,`Screen fins mesh not found in ${path}`);
 assert.ok(perimeter,`Perimeter boards mesh not found in ${path}`);
 assert.equal(facade.screen,false,`Architectural facade mesh was misclassified as a content screen in ${path}`);
 assert.equal(fins.screen,false,`Architectural screen fins were misclassified as a content screen in ${path}`);
 assert.equal(perimeter.graphic,true,`Perimeter advertising boards were not classified as editable graphics in ${path}`);
 assert.ok(perimeter.hasUv&&perimeter.hasPosition,`Perimeter board mesh lacks UV or position data in ${path}`);
 console.log(`PITCHY model coverage ${path}: ${surfaces.filter(x=>x.screen).length} real screen candidates, ${surfaces.filter(x=>x.graphic).length} editable graphic candidates; Perimeter boards included, facade/screen fins excluded.`);
}
for(const path of process.argv.slice(2))audit(path);
if(process.argv.length<=2)throw new Error('Pass desktop and mobile GLB paths.');
