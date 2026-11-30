const STORAGE_KEY='p11-pitchy-stadium-draft-v1';
const SUPABASE_URL='https://ujuptqzlpubcdelrjmja.supabase.co';
const SUPABASE_KEY='sb_publishable_mI4mGppqhAbG3T2H3b7z3Q_PK09LaD_';
const MAX_PATCHES=500;
const clamp=(n,min,max)=>Math.max(min,Math.min(max,n));
const COLOR_WORDS=[['fekete','#151719'],['black','#151719'],['fehér','#f3f1e9'],['white','#f3f1e9'],['piros','#c83232'],['red','#c83232'],['kék','#2456a6'],['blue','#2456a6'],['zöld','#28784b'],['green','#28784b'],['arany','#c5a46d'],['gold','#c5a46d'],['ezüst','#aeb7c2'],['silver','#aeb7c2'],['szürke','#777f88'],['grey','#777f88'],['gray','#777f88']];
export function parseStadiumPrompt(prompt,selected){
 const text=String(prompt||'').trim();if(!text)throw new Error('Írj egy szerkesztési utasítást.');
 if(!selected?.id)throw new Error('Először jelölj ki egy stadionobjektumot.');
 const patch={},hex=text.match(/#[0-9a-f]{6}\b/i),color=COLOR_WORDS.find(([word])=>new RegExp('(^|\\s)'+word+'(?=\\s|$)','i').test(text));
 if(hex||color)patch.color=(hex?.[0]||color[1]).toLowerCase();
 if(/elrejt|tüntesd el|hide\b|invisible/i.test(text))patch.visible=false;
 if(/jelenítsd meg|mutasd meg|látható|show\b|visible/i.test(text))patch.visible=true;
 const amount=text.match(/(-?\d+(?:[.,]\d+)?)\s*(m(?:éter)?(?:rel)?|meter|metre|cm|fok(?:kal)?|degrees?|deg)\b/i);
 const unit=amount?.[2]||'',isAngle=/fok|degree|deg/i.test(unit),value=amount?Number(amount[1].replace(',','.'))*(/^cm$/i.test(unit)?.01:1):null;
 const axis=/\b(x|y|z)\b/i.exec(text)?.[1]?.toLowerCase();
 if(value!==null&&Number.isFinite(value)){
  if(/emeld|feljebb|raise|move up|higher|lejjebb|süllyeszd|lower|move|helyezd|position|arrébb/i.test(text)){
   const current=selected.position||{x:0,y:0,z:0},next={x:Number(current.x)||0,y:Number(current.y)||0,z:Number(current.z)||0};
   const a=axis||(/feljebb|emeld|raise|higher|up|süllyeszd|lejjebb|lower|down/i.test(text)?'y':null);
   if(!a)throw new Error('Mozgatáshoz add meg a tengelyt (X/Y/Z), vagy írd: emeld fel.');
   next[a]=clamp(next[a]+value,-500,500);patch.position=next;
  }else if(/forgasd|fordítsd|rotate|turn/i.test(text)){
   const current=selected.rotation||{x:0,y:0,z:0},next={x:Number(current.x)||0,y:Number(current.y)||0,z:Number(current.z)||0},a=axis||'y';
   next[a]=clamp(next[a]+(isAngle?value*Math.PI/180:value),-Math.PI*8,Math.PI*8);patch.rotation=next;
  }else if(/nagyobb|kisebb|méretezd|scale|bigger|smaller|resize/i.test(text)){
   const factor=/kisebb|smaller/i.test(text)?1/Math.max(1.01,Math.abs(value)):Math.max(.05,Math.abs(value)),current=selected.scale||{x:1,y:1,z:1};
   patch.scale={x:clamp((Number(current.x)||1)*factor,.05,10),y:clamp((Number(current.y)||1)*factor,.05,10),z:clamp((Number(current.z)||1)*factor,.05,10)};
  }
 }
 const scaleMatch=text.match(/(?:nagyobb|kisebb|méretezd|scale|bigger|smaller|resize)[^0-9-]{0,24}(-?\d+(?:[.,]\d+)?)\s*(%|x|×|szeres(?:ére)?|times)?/i)||text.match(/(-?\d+(?:[.,]\d+)?)\s*(%|x|×|szeres(?:ére)?|times)?[^a-záéíóöőúüű]{0,5}(?:nagyobb|kisebb|bigger|smaller)/i);
 if(scaleMatch&&!patch.scale){
  const raw=Number(scaleMatch[1].replace(',','.')),unit=scaleMatch[2]||'',smaller=/kisebb|smaller/i.test(text);
  const factor=unit==='%'?(smaller?1-raw/100:1+raw/100):(smaller?1/Math.max(1.01,Math.abs(raw)):Math.max(.05,Math.abs(raw)));
  const current=selected.scale||{x:1,y:1,z:1};
  patch.scale={x:clamp((Number(current.x)||1)*factor,.05,10),y:clamp((Number(current.y)||1)*factor,.05,10),z:clamp((Number(current.z)||1)*factor,.05,10)};
 }
 if(/matt|matte/i.test(text))patch.roughness=.9;
 if(/fényes|csillogó|glossy|shiny/i.test(text))patch.roughness=.22;
 if(/fémes|metallic|króm|chrome/i.test(text))patch.metalness=.75;
 if(!Object.keys(patch).length)throw new Error('Ezt az utasítást még nem tudom biztonságosan végrehajtani. Példa: Legyen arany; emeld fel 2 méterrel; forgasd Y tengelyen 15 fokkal; tüntesd el.');
 return patch;
}
function readDraft(){try{const v=JSON.parse(localStorage.getItem(STORAGE_KEY)||'null');return v?.version===1&&Array.isArray(v.patches)?v:{version:1,patches:[]};}catch{return{version:1,patches:[]};}}
function writeDraft(v){try{localStorage.setItem(STORAGE_KEY,JSON.stringify(v));return true;}catch{return false;}}
function mergePatchSets(base,local){
 const merged=new Map((Array.isArray(base)?base:[]).map(item=>[item.id,{id:item.id,patch:{...item.patch}}]));
 for(const item of Array.isArray(local)?local:[]){
  const previous=merged.get(item.id)||{id:item.id,patch:{}},patch={...previous.patch};
  for(const [key,value] of Object.entries(item.patch||{})){
   if(['position','rotation','scale'].includes(key))patch[key]={...(patch[key]||{}),...value};
   else patch[key]=value;
  }
  merged.set(item.id,{id:item.id,patch});
 }
 return [...merged.values()];
}
export function mountPitchyStadium({api=()=>window.P11Stadium,host=document.body}={}){
 if(document.querySelector('#p11-pitchy-stadium'))return null;
 const style=document.createElement('style');
 style.textContent=[
 "#p11-pitchy-stadium{position:fixed;z-index:20;right:14px;top:66px;bottom:58px;width:min(410px,calc(100vw - 28px));min-height:0;overflow:hidden;display:none;grid-template-rows:auto auto minmax(0,1fr) auto;gap:9px;padding:13px;border:1px solid #c5a46d66;border-radius:15px;background:linear-gradient(155deg,#151b20f5,#080d12f5);box-shadow:0 18px 60px #000b;backdrop-filter:blur(18px);color:#edf2f5;font:12px Inter,system-ui,sans-serif}",
 "#p11-pitchy-stadium.open{display:grid}#p11-pitchy-stadium *{box-sizing:border-box}.p11ps-head{display:flex;align-items:center;justify-content:space-between;gap:8px}.p11ps-brand{font-weight:900;letter-spacing:.13em;color:#e5c88f}.p11ps-sub{font-size:9px;color:#91a0ad;margin-top:3px;letter-spacing:.08em}",
 ".p11ps-prompt{display:grid;gap:7px}.p11ps-prompt textarea{width:100%;min-height:64px;resize:vertical;padding:10px;border:1px solid #526171;border-radius:9px;background:#080e14;color:#fff;font:12px/1.5 Inter,system-ui,sans-serif}",
 ".p11ps-row{display:flex;gap:6px;flex-wrap:wrap}.p11ps-btn{border:1px solid #687786;background:#1a2530;color:#e8eef3;border-radius:8px;padding:8px 9px;font:800 9px Inter,system-ui;letter-spacing:.035em;cursor:pointer}.p11ps-btn.primary{background:linear-gradient(135deg,#d2b37d,#9a794b);border-color:#e4c997;color:#101317}.p11ps-btn.publish{background:linear-gradient(135deg,#c5a46d,#e6d3a9);color:#121820;border-color:#f0d9a8}.p11ps-btn:disabled{opacity:.42;cursor:not-allowed}",
 ".p11ps-main{display:grid;grid-template-rows:auto minmax(70px,1fr) minmax(0,auto);gap:7px;min-height:0;overflow:hidden}.p11ps-label{font-size:9px;color:#a8b7c3;letter-spacing:.12em;font-weight:800}.p11ps-list{overflow:auto;min-height:0;border:1px solid #354351;border-radius:9px;background:#090f15}",
 ".p11ps-item{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:7px 9px;border-bottom:1px solid #ffffff0d;cursor:pointer}.p11ps-item.active{background:#263323;border-left:2px solid #a3e635}.p11ps-name{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:10px}.p11ps-meta{font-size:8px;color:#83919e;white-space:nowrap}",
 ".p11ps-selected{display:grid;gap:5px;min-height:0;max-height:min(32vh,260px);overflow:auto;overscroll-behavior:contain;padding:8px;border:1px solid #354351;border-radius:9px;background:#101820}.p11ps-selected strong{font-size:10px;color:#e8d2a7;overflow-wrap:anywhere}.p11ps-property-grid{display:grid;gap:7px;max-height:34vh;overflow:auto}.p11ps-property-group{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:5px;border:1px solid #354351;border-radius:7px;padding:6px;margin:0}.p11ps-property-group legend{font-size:8px;color:#d9b979;padding:0 4px}.p11ps-property-group label,.p11ps-property-toggle{font-size:8px;color:#94a3b1}.p11ps-property-group input:not([type=range]):not([type=color]),.p11ps-auth input{width:100%;min-width:0;margin-top:3px;padding:7px;border:1px solid #354351;border-radius:6px;background:#080e14;color:#fff;font:10px ui-monospace,monospace}.p11ps-property-toggle{display:flex;align-items:center;gap:7px}.p11ps-material{grid-template-columns:repeat(3,minmax(0,1fr))}.p11ps-material label{display:grid;gap:4px}.p11ps-material input[type=color]{width:100%;height:28px;padding:2px;border:1px solid #354351;border-radius:5px;background:#080e14}.p11ps-material input[type=range]{width:100%;min-width:0}.p11ps-material output{font:8px ui-monospace,monospace;color:#e5c88f}",
 ".p11ps-content-editor{display:grid;gap:6px;border:1px solid #8e744d66;border-radius:8px;padding:7px;background:#0a1118}.p11ps-content-editor label{display:grid;gap:3px;font-size:8px;color:#c5b18c}.p11ps-content-editor input[type=text]{width:100%;min-width:0;padding:7px;border:1px solid #354351;border-radius:6px;background:#080e14;color:#fff;font:10px Inter,system-ui}.p11ps-content-colors{display:grid;grid-template-columns:1fr 1fr;gap:6px}.p11ps-content-colors input{width:100%;height:27px;background:#080e14;border:1px solid #354351;border-radius:5px}.p11ps-content-colors select{width:100%;padding:7px;border:1px solid #354351;border-radius:6px;background:#080e14;color:#fff;font:9px Inter,system-ui}.p11ps-content-colors input[type=range]{height:20px;padding:0}.p11ps-content-colors output{font:8px ui-monospace,monospace;color:#e5c88f}",
 ".p11ps-foot{display:grid;gap:6px}.p11ps-status{font-size:9px;line-height:1.45;color:#aebbc6;min-height:13px}.p11ps-status[data-state=error]{color:#ffaaa0}.p11ps-status[data-state=success]{color:#b6ed78}.p11ps-note{font-size:8px;line-height:1.4;color:#d9b979}.p11ps-auth{display:grid;grid-template-columns:minmax(0,1fr) auto auto;gap:5px;align-items:end}.p11ps-auth label{font-size:8px;color:#a8b7c3}.p11ps-auth input{font-size:10px}.p11ps-version{font-size:8px;color:#9daab6;align-self:center}",
 "@media(max-width:700px){#p11-pitchy-stadium{top:auto;left:8px;right:8px;bottom:8px;width:auto;height:min(82dvh,760px);max-height:calc(100dvh - 16px);min-height:0;padding:9px;gap:6px;grid-template-rows:auto auto minmax(0,1fr) auto}.p11ps-prompt textarea{min-height:54px}.p11ps-item{padding:6px}.p11ps-btn{padding:7px}.p11ps-main{grid-template-rows:auto minmax(64px,1fr) minmax(0,auto)}.p11ps-selected{max-height:22dvh}.p11ps-auth{grid-template-columns:minmax(0,1fr) auto}.p11ps-auth [data-action=signout]{grid-column:2}}"
 ].join('');
 document.head.appendChild(style);
 const panel=document.createElement('section');panel.id='p11-pitchy-stadium';panel.setAttribute('aria-label','PITCHY STADIUM editor');
 panel.innerHTML='<div class="p11ps-head"><div><div class="p11ps-brand">✦ PITCHY STADIUM</div><div class="p11ps-sub">OBJECT-BY-OBJECT · PROMPT EDITION</div></div><button class="p11ps-btn" data-action="close" aria-label="Close">×</button></div><div class="p11ps-prompt"><textarea maxlength="500" data-role="prompt" placeholder="Válassz ki egy objektumot, majd írd le a módosítást…"></textarea><div class="p11ps-row"><button class="p11ps-btn primary" data-action="prompt">✦ PITCHY · ELŐNÉZET</button><button class="p11ps-btn" data-action="reset-one">OBJEKTUM VISSZAÁLLÍTÁSA</button></div></div><div class="p11ps-main"><div class="p11ps-label">TELJES STADIONHIERARCHIA · OBJEKTUMOK, TÁBLÁK ÉS SZERKEZETI CSOPORTOK</div><div class="p11ps-list" data-role="objects">Stadion betöltése…</div><div class="p11ps-selected" data-role="selected">Nincs kijelölt objektum</div></div><div class="p11ps-foot"><div class="p11ps-row"><button class="p11ps-btn" data-action="save">MENTÉS · PISZKOZAT</button><button class="p11ps-btn" data-action="restore">PISZKOZAT BETÖLTÉSE</button><button class="p11ps-btn" data-action="discard">PISZKOZAT TÖRLÉSE</button></div><div class="p11ps-row"><button class="p11ps-btn" data-action="undo">VISSZAVONÁS</button><button class="p11ps-btn publish" data-action="global" disabled>ÉLES ALKALMAZÁS · MINDENHOL</button><button class="p11ps-btn" data-action="rollback" disabled>ELŐZŐ VERZIÓ VISSZAÁLLÍTÁSA</button></div><div class="p11ps-auth"><label>ADMIN BELÉPÉS · EMAIL<input type="email" data-role="email" autocomplete="email" placeholder="Admin email"></label><button class="p11ps-btn" data-action="login">BELÉPÉSI LINK</button><button class="p11ps-btn" data-action="signout" disabled>KIJELENTKEZÉS</button></div><div class="p11ps-version" data-role="version">Közös stadionverzió: betöltés…</div><div class="p11ps-note">A globális publikálás csak a PITCH 11 adminisztrátorainak engedélyezett. Minden élesítés előtt automatikus verziómentés készül.</div><div class="p11ps-status" data-role="status" aria-live="polite">Előnézet módban · az eredeti stadionfájl nem módosul.</div></div>';
 host.appendChild(panel);
 const $=s=>panel.querySelector(s),prompt=$('[data-role=prompt]'),list=$('[data-role=objects]'),selectedBox=$('[data-role=selected]'),status=$('[data-role=status]'),email=$('[data-role=email]'),publishButton=$('[data-action=global]'),rollbackButton=$('[data-action=rollback]'),loginButton=$('[data-action=login]'),signoutButton=$('[data-action=signout]'),versionLabel=$('[data-role=version]');
 let objects=[],selected=null,patches=[],globalPatches=[],globalVersion=0,undoStack=[],busy=false,adminReady=false,supabasePromise=null;
 const setStatus=(s,state='')=>{status.textContent=s;status.dataset.state=state;};
 const getClient=()=>{if(!supabasePromise)supabasePromise=import('https://esm.sh/@supabase/supabase-js@2.95.0').then(({createClient})=>createClient(SUPABASE_URL,SUPABASE_KEY,{auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:true,flowType:'pkce'}}));return supabasePromise;};
 const find=id=>objects.find(o=>o.id===id);
 const allEditable=()=>[...(api()?.listEditableObjects?.()||[]),...(api()?.listEditableContent?.()||[])];
 const syncPublishControls=()=>{const sharedReady=!!api()?.publishedStadiumReady,sharedAvailable=!!api()?.publishedStadiumAvailable;publishButton.disabled=!adminReady||!sharedAvailable||!patches.length;rollbackButton.disabled=!adminReady||!sharedAvailable||globalVersion<1;signoutButton.disabled=!adminReady;versionLabel.textContent=sharedAvailable?'Közös stadionverzió: v'+globalVersion+(adminReady?' · ADMIN JOGOSULTSÁG AKTÍV':' · csak előnézet'):sharedReady?'Közös stadionverzió: nem elérhető · helyi előnézet':'Közös stadionverzió: betöltés alatt';};
 const renderSelected=()=>{
  selectedBox.replaceChildren();if(!selected){selectedBox.textContent='Nincs kijelölt objektum';return;}
  const title=document.createElement('strong');title.textContent=selected.name||selected.id;selectedBox.appendChild(title);
  const meta=document.createElement('span');meta.className='p11ps-meta';meta.textContent=selected.category+' · '+selected.kind;selectedBox.appendChild(meta);
  const hint=document.createElement('span');hint.className='p11ps-meta';hint.textContent=selected.editableType==='content'?'Grafikai tartalom · külön overlayként szerkeszthető, az eredeti stadiontextúra megmarad.':selected.editableType==='group'?'Teljes szerkezeti csoport · a benne lévő elemek külön is kijelölhetők.':'3D-elem · pozíció, forgatás, méret és láthatóság szerkeszthető.';selectedBox.appendChild(hint);
  if(selected.surfaceDetails){const details=selected.surfaceDetails,inventory=document.createElement('span');inventory.className='p11ps-meta';const materialNames=(details.materials||[]).join(', ')||'Nincs anyag';const textureNames=(details.textures||[]).join(', ')||'Nincs textúrakötés';const uv=details.uvRange?('U '+details.uvRange.minU+'…'+details.uvRange.maxU+' · V '+details.uvRange.minV+'…'+details.uvRange.maxV):'UV-koordináta nincs';inventory.textContent=(details.vertices||0).toLocaleString('hu-HU')+' vertex · '+details.materialCount+' material · '+(details.hasUV?'UV kész':'UV nélkül')+' · '+textureNames+' · '+materialNames+' · '+uv;selectedBox.appendChild(inventory);}
  if(selected.editableType==='content'){
   const editor=document.createElement('div');editor.className='p11ps-content-editor';const current={...(selected.content||{})};
   const addTextField=(labelText,key,value,maxLength=90,index=null)=>{const label=document.createElement('label');label.textContent=labelText;const input=document.createElement('input');input.type='text';input.maxLength=maxLength;input.value=String(value??'');input.addEventListener('change',()=>{const latest=find(selected.id)?.content||current,content={...latest};if(index!==null){content.lines=Array.isArray(latest.lines)?latest.lines.slice():[];content.lines[index]=input.value;}else content[key]=input.value;applyPatch(selected.id,{content});});label.appendChild(input);editor.appendChild(label);};
   if(Array.isArray(current.lines))current.lines.forEach((value,index)=>addTextField('LED ÜZENET '+(index+1),'lines',value,30,index));
   else {addTextField('FŐFELIRAT','title',current.title,70);addTextField('ALFELIRAT','subtitle',current.subtitle,100);}
   const colors=document.createElement('div');colors.className='p11ps-content-colors';
   for(const [key,labelText] of [['accentColor','KIEMELŐ SZÍN'],['backgroundColor','HÁTTÉRSZÍN'],['textColor','SZÖVEGSZÍN'],['subtitleColor','ALFELIRAT SZÍNE']]){if(!current[key]&&!(key==='accentColor'&&selected.kind==='led')&&!(key==='textColor')&&!(key==='subtitleColor'&&!Array.isArray(current.lines)))continue;const label=document.createElement('label');label.textContent=labelText;const input=document.createElement('input');input.type='color';input.value=current[key]||'#b5e65b';input.addEventListener('change',()=>applyPatch(selected.id,{content:{...(find(selected.id)?.content||current),[key]:input.value}}));label.appendChild(input);colors.appendChild(label);}
   if(colors.childElementCount)editor.appendChild(colors);
   if(!Array.isArray(current.lines)){const typography=document.createElement('div');typography.className='p11ps-content-colors';const alignLabel=document.createElement('label');alignLabel.textContent='FELIRAT IGAZÍTÁSA';const align=document.createElement('select');for(const [value,label] of [['left','BALRA'],['center','KÖZÉPRE'],['right','JOBBRA']]){const option=document.createElement('option');option.value=value;option.textContent=label;align.appendChild(option);}align.value=current.align||'center';align.addEventListener('change',()=>applyPatch(selected.id,{content:{...(find(selected.id)?.content||current),align:align.value}}));alignLabel.appendChild(align);typography.appendChild(alignLabel);const scaleLabel=document.createElement('label');scaleLabel.textContent='BETŰMÉRET';const scale=document.createElement('input');scale.type='range';scale.min='.65';scale.max='1.5';scale.step='.05';scale.value=String(current.fontScale||1);const scaleValue=document.createElement('output');scaleValue.textContent=Math.round(Number(scale.value)*100)+'%';scale.addEventListener('input',()=>{scaleValue.textContent=Math.round(Number(scale.value)*100)+'%';});scale.addEventListener('change',()=>applyPatch(selected.id,{content:{...(find(selected.id)?.content||current),fontScale:Number(scale.value)}}));scaleLabel.append(scale,scaleValue);typography.appendChild(scaleLabel);editor.appendChild(typography);}
   selectedBox.appendChild(editor);return;
  }
  const fields=document.createElement('div');fields.className='p11ps-property-grid';
  const vectorField=(title,key,step,min,max,multiplier=1)=>{const group=document.createElement('fieldset');group.className='p11ps-property-group';const legend=document.createElement('legend');legend.textContent=title;group.appendChild(legend);for(const axis of ['x','y','z']){const label=document.createElement('label');label.textContent=axis.toUpperCase();const input=document.createElement('input');input.type='number';input.step=String(step);input.min=String(min);input.max=String(max);input.value=(Number(selected[key]?.[axis]??(key==='scale'?1:0))*multiplier).toFixed(key==='rotation'?1:2);input.addEventListener('change',()=>{const next={x:Number(selected[key]?.x??(key==='scale'?1:0)),y:Number(selected[key]?.y??(key==='scale'?1:0)),z:Number(selected[key]?.z??(key==='scale'?1:0))};next[axis]=clamp((Number(input.value)||0)/multiplier,min/multiplier,max/multiplier);applyPatch(selected.id,{[key]:next});});label.appendChild(input);group.appendChild(label);}fields.appendChild(group);};
  vectorField('POZÍCIÓ · MÉTER','position',.1,-500,500);
  vectorField('FORGATÁS · FOK','rotation',1,-1440,1440,180/Math.PI);
  vectorField('MÉRET · SKÁLA','scale',.05,.05,10);
  const visibility=document.createElement('label');visibility.className='p11ps-property-toggle';const visible=document.createElement('input');visible.type='checkbox';visible.checked=selected.visible!==false;visible.addEventListener('change',()=>applyPatch(selected.id,{visible:visible.checked}));visibility.append(visible,document.createTextNode('LÁTHATÓ'));fields.appendChild(visibility);
  if(selected.editableType==='mesh'&&selected.color){const material=document.createElement('fieldset');material.className='p11ps-property-group p11ps-material';const legend=document.createElement('legend');legend.textContent='ANYAG';material.appendChild(legend);const colorLabel=document.createElement('label');colorLabel.textContent='SZÍN';const color=document.createElement('input');color.type='color';color.value=/^#[0-9a-f]{6}$/i.test(selected.color)?selected.color:'#ffffff';color.addEventListener('change',()=>applyPatch(selected.id,{color:color.value}));colorLabel.appendChild(color);material.appendChild(colorLabel);for(const [key,labelText] of [['roughness','ÉRDESSÉG'],['metalness','FÉMESSÉG']]){if(!Number.isFinite(Number(selected[key])))continue;const label=document.createElement('label');label.textContent=labelText;const range=document.createElement('input');range.type='range';range.min='0';range.max='1';range.step='.01';range.value=String(selected[key]);const value=document.createElement('output');value.textContent=Number(range.value).toFixed(2);range.addEventListener('input',()=>{value.textContent=Number(range.value).toFixed(2);});range.addEventListener('change',()=>applyPatch(selected.id,{[key]:Number(range.value)}));label.append(range,value);material.appendChild(label);}fields.appendChild(material);}
  selectedBox.appendChild(fields);
 };
 const renderObjects=()=>{
  list.replaceChildren();if(!objects.length){list.textContent='Nem található szerkeszthető stadionobjektum.';return;}
  const fragment=document.createDocumentFragment();for(const item of objects){const row=document.createElement('div');row.className='p11ps-item'+(selected?.id===item.id?' active':'');const name=document.createElement('span');name.className='p11ps-name';name.textContent=item.name||item.kind;const meta=document.createElement('span');meta.className='p11ps-meta';meta.textContent=item.editableType==='content'?'GRAFIKAI TARTALOM':item.editableType==='group'?'CSOPORT':(item.surfaceLabel||item.category)+(item.surfaceDetails?.hasUV?' · UV':'');row.append(name,meta);row.addEventListener('click',()=>select(item.id));fragment.appendChild(row);}list.appendChild(fragment);
 };
 const select=id=>{const item=find(id);if(!item)return;selected={...item};window.P11PitchyStadiumSelected=id;api()?.setSelectedObject?.(id);renderObjects();renderSelected();setStatus('Kijelölve: '+(item.name||item.kind),'success');};
 const applyPatch=(id,patch)=>{
  if(!api()?.publishedStadiumReady)throw new Error('A közös stadionverzió betöltése folyamatban van. Várj néhány másodpercet.');
  if(patches.length>=MAX_PATCHES&&!patches.some(p=>p.id===id))throw new Error('Elérted a módosítások biztonsági korlátját.');
  undoStack.push(JSON.parse(JSON.stringify(patches)));const old=patches.find(p=>p.id===id);patches=patches.filter(p=>p.id!==id);patches.push({id,patch:{...(old?.patch||{}),...patch}});
  if(!api()?.applyObjectPatch?.(id,patches.at(-1).patch))throw new Error('Az objektum módosítása nem sikerült.');
  objects=allEditable();selected=find(id)||selected;renderObjects();renderSelected();syncPublishControls();setStatus('Előnézet frissítve · '+(selected?.name||id),'success');
 };
 const loadObjects=()=>{
  const a=api();if(!a?.ready)return false;objects=allEditable();globalVersion=Number(a.publishedStadiumVersion)||0;globalPatches=a.getPublishedStadiumPatches?.()||[];renderObjects();
  const d=readDraft();if(d.patches.length)setStatus('Korábbi helyi piszkozat található. Betöltéshez válaszd a PISZKOZAT BETÖLTÉSE gombot.');
  syncPublishControls();return true;
 };
 const refreshAdmin=async()=>{
  try{
   const client=await getClient(),{data:{session}}=await client.auth.getSession();
   if(!session){adminReady=false;syncPublishControls();return false;}
   const {data,error}=await client.functions.invoke('publish-stadium',{body:{action:'status'}});
   adminReady=!error&&data?.isAdmin===true;
   if(adminReady){setStatus('Admin belépés ellenőrizve · globális publikálás engedélyezett.','success');}
   else setStatus(error?.message||'A bejelentkezett fiók nem PITCH 11 adminisztrátor.','error');
   syncPublishControls();return adminReady;
  }catch(error){adminReady=false;syncPublishControls();setStatus('Admin kapcsolat nem érhető el: '+(error?.message||'ismeretlen hiba'),'error');return false;}
 };
 const publish=async(action)=>{
  if(!adminReady||busy)return;
  const combined=action==='publish'?mergePatchSets(globalPatches,patches):globalPatches;
  const targetVersion=globalVersion-1;
  if(action==='publish'&&!patches.length)return;
  const promptText=action==='publish'?'A módosítások minden felhasználó közös stadionjába bekerülnek. A régi verzióról automatikus biztonsági mentés készül. Folytatod?':'Visszaállítod az előző éles stadionverziót? A jelenlegi verzió is biztonsági mentésbe kerül.';
  if(!window.confirm(promptText))return;
  busy=true;publishButton.disabled=true;rollbackButton.disabled=true;
  try{
   const client=await getClient(),{data,error}=await client.functions.invoke('publish-stadium',{body:action==='publish'?{action,expectedVersion:globalVersion,patches:combined}:{action:'rollback',expectedVersion:globalVersion,targetVersion}});
   if(error)throw new Error(data?.error||error.message||'A globális művelet nem sikerült.');
   if(!data?.ok)throw new Error(data?.error||'A globális művelet nem sikerült.');
   writeDraft({version:1,patches:[]});api()?.setPublishedStadiumState?.(data.version,data.patches);setStatus('Sikeres globális élesítés · stadionverzió v'+data.version+'. Újratöltés…','success');
   setTimeout(()=>location.reload(),1600);
  }catch(error){setStatus(error?.message||'A globális művelet nem sikerült.','error');}
  finally{busy=false;syncPublishControls();}
 };
 panel.addEventListener('click',async event=>{
  const button=event.target.closest('button[data-action]');if(!button)return;const action=button.dataset.action;
  if(action==='close'){panel.classList.remove('open');window.P11PitchyStadiumActive=false;api()?.clearSelectedObject?.();return;}
  if(action==='prompt'){if(busy)return;try{const patch=parseStadiumPrompt(prompt.value,selected);busy=true;button.disabled=true;applyPatch(selected.id,patch);prompt.value='';}catch(e){setStatus(e.message,'error');}finally{busy=false;button.disabled=false;}}
  if(action==='reset-one'&&selected){undoStack.push(JSON.parse(JSON.stringify(patches)));patches=patches.filter(p=>p.id!==selected.id);api()?.resetObjectPatch?.(selected.id);objects=allEditable();selected=find(selected.id)||selected;renderObjects();renderSelected();syncPublishControls();setStatus('Objektum visszaállítva az éles stadionverzióra.','success');}
  if(action==='save'){const ok=writeDraft({version:1,savedAt:new Date().toISOString(),patches});setStatus(ok?'Piszkozat mentve ezen az eszközön.':'A helyi mentés nem sikerült.',ok?'success':'error');}
  if(action==='restore'){if(!api()?.publishedStadiumReady){setStatus('A stadionverzió betöltésére várni kell.','error');return;}const d=readDraft();api()?.resetAllObjectPatches?.();patches=[];for(const p of d.patches){if(api()?.applyObjectPatch?.(p.id,p.patch))patches.push(p);}objects=allEditable();selected=selected?find(selected.id):null;renderObjects();renderSelected();syncPublishControls();setStatus('Piszkozat betöltve · '+patches.length+' módosítás.','success');}
  if(action==='discard'){writeDraft({version:1,patches:[]});api()?.resetAllObjectPatches?.();patches=[];undoStack=[];objects=allEditable();selected=selected?find(selected.id):null;renderObjects();renderSelected();syncPublishControls();setStatus('Piszkozat törölve; az éles stadionverzió visszaállítva.','success');}
  if(action==='undo'&&undoStack.length){const previous=undoStack.pop();api()?.resetAllObjectPatches?.();patches=[];for(const p of previous){if(api()?.applyObjectPatch?.(p.id,p.patch))patches.push(p);}objects=allEditable();selected=selected?find(selected.id):null;renderObjects();renderSelected();syncPublishControls();setStatus('Utolsó lépés visszavonva.','success');}
  if(action==='login'){
   const address=email.value.trim();if(!address){setStatus('Add meg az admin email címet.','error');return;}
   loginButton.disabled=true;try{const client=await getClient(),{error}=await client.auth.signInWithOtp({email:address,options:{shouldCreateUser:false,emailRedirectTo:location.origin+location.pathname}});if(error)throw error;setStatus('Belépési link elküldve. A link visszairányít ide: '+(location.origin+location.pathname)+'. Ha a Supabase elutasítja az átirányítást, add hozzá ezt az URL-t az Auth → URL Configuration → Redirect URLs listához.','success');}catch(error){setStatus(error?.message||'Nem sikerült belépési linket küldeni.','error');}finally{loginButton.disabled=false;}
  }
  if(action==='signout'){try{const client=await getClient();await client.auth.signOut();adminReady=false;syncPublishControls();setStatus('Kijelentkeztél.','success');}catch(error){setStatus(error?.message||'Kijelentkezés nem sikerült.','error');}}
  if(action==='global')await publish('publish');
  if(action==='rollback')await publish('rollback');
 });
 document.querySelector('#pitchy-stadium-toggle')?.addEventListener('click',()=>{const open=!panel.classList.contains('open');panel.classList.toggle('open',open);window.P11PitchyStadiumActive=open;if(open){loadObjects();if(!selected&&objects.length)select(objects[0].id);refreshAdmin();}});
 window.addEventListener('p11stadiumready',loadObjects);window.addEventListener('p11stadiumoverridesready',loadObjects);window.addEventListener('p11stadiumoverrideserror',e=>{loadObjects();setStatus('A közös stadionverzió nem tölthető be: '+(e.detail||'kapcsolati hiba')+' · helyi előnézet továbbra is használható.','error');});window.addEventListener('p11stadiumobjectselected',e=>{if(e.detail?.id)select(e.detail.id);});loadObjects();syncPublishControls();
 return{panel,refresh:loadObjects,select};
}