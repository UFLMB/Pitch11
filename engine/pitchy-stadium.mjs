const STORAGE_KEY='p11-pitchy-stadium-draft-v1';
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
 const unit=amount?.[2]||'',isAngle=/fok|degree|deg/i.test(unit);\n const value=amount?Number(amount[1].replace(',','.'))*(/^cm$/i.test(unit)?.01:1):null;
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
 if(/matt|matte/i.test(text))patch.roughness=.9;
 if(/fényes|csillogó|glossy|shiny/i.test(text))patch.roughness=.22;
 if(/fémes|metallic|króm|chrome/i.test(text))patch.metalness=.75;
 if(!Object.keys(patch).length)throw new Error('Ezt az utasítást még nem tudom biztonságosan végrehajtani. Példa: Legyen arany; emeld fel 2 méterrel; forgasd Y tengelyen 15 fokkal; tüntesd el.');
 return patch;
}
function readDraft(){try{const v=JSON.parse(localStorage.getItem(STORAGE_KEY)||'null');return v?.version===1&&Array.isArray(v.patches)?v:{version:1,patches:[]};}catch{return{version:1,patches:[]};}}
function writeDraft(v){try{localStorage.setItem(STORAGE_KEY,JSON.stringify(v));return true;}catch{return false;}}
export function mountPitchyStadium({api=()=>window.P11Stadium,host=document.body}={}){
 if(document.querySelector('#p11-pitchy-stadium'))return null;
 const style=document.createElement('style');
 style.textContent=[
 "#p11-pitchy-stadium{position:fixed;z-index:20;right:14px;top:66px;bottom:58px;width:min(390px,calc(100vw - 28px));display:none;grid-template-rows:auto auto minmax(0,1fr) auto;gap:10px;padding:13px;border:1px solid #c5a46d66;border-radius:15px;background:linear-gradient(155deg,#151b20f5,#080d12f5);box-shadow:0 18px 60px #000b;backdrop-filter:blur(18px);color:#edf2f5;font:12px Inter,system-ui,sans-serif}",
 "#p11-pitchy-stadium.open{display:grid}#p11-pitchy-stadium *{box-sizing:border-box}",
 ".p11ps-head{display:flex;align-items:center;justify-content:space-between;gap:8px}.p11ps-brand{font-weight:900;letter-spacing:.13em;color:#e5c88f}.p11ps-sub{font-size:9px;color:#91a0ad;margin-top:3px;letter-spacing:.08em}",
 ".p11ps-prompt{display:grid;gap:7px}.p11ps-prompt textarea{width:100%;min-height:72px;resize:vertical;padding:10px;border:1px solid #526171;border-radius:9px;background:#080e14;color:#fff;font:12px/1.5 Inter,system-ui,sans-serif}",
 ".p11ps-row{display:flex;gap:7px;flex-wrap:wrap}.p11ps-btn{border:1px solid #687786;background:#1a2530;color:#e8eef3;border-radius:8px;padding:8px 10px;font:800 9px Inter,system-ui;letter-spacing:.04em;cursor:pointer}.p11ps-btn.primary{background:linear-gradient(135deg,#d2b37d,#9a794b);border-color:#e4c997;color:#101317}.p11ps-btn:disabled{opacity:.42;cursor:not-allowed}",
 ".p11ps-main{display:grid;grid-template-rows:auto minmax(90px,1fr) auto;gap:7px;min-height:0}.p11ps-label{font-size:9px;color:#a8b7c3;letter-spacing:.12em;font-weight:800}.p11ps-list{overflow:auto;min-height:0;border:1px solid #354351;border-radius:9px;background:#090f15}",
 ".p11ps-item{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:8px 9px;border-bottom:1px solid #ffffff0d;cursor:pointer}.p11ps-item.active{background:#263323;border-left:2px solid #a3e635}.p11ps-name{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:10px}.p11ps-meta{font-size:8px;color:#83919e;white-space:nowrap}",
 ".p11ps-selected{display:grid;gap:5px;padding:9px;border:1px solid #354351;border-radius:9px;background:#101820}.p11ps-selected strong{font-size:10px;color:#e8d2a7;overflow-wrap:anywhere}.p11ps-fields{display:grid;grid-template-columns:repeat(3,1fr);gap:5px}.p11ps-fields label{font-size:8px;color:#94a3b1}.p11ps-fields input{width:100%;min-width:0;margin-top:3px;padding:6px;border:1px solid #354351;border-radius:6px;background:#080e14;color:#fff;font:10px ui-monospace,monospace}",
 ".p11ps-foot{display:grid;gap:7px}.p11ps-status{font-size:9px;line-height:1.45;color:#aebbc6;min-height:13px}.p11ps-status[data-state=error]{color:#ffaaa0}.p11ps-status[data-state=success]{color:#b6ed78}.p11ps-note{font-size:8px;line-height:1.4;color:#d9b979}",
 "@media(max-width:700px){#p11-pitchy-stadium{top:auto;left:8px;right:8px;bottom:8px;width:auto;max-height:76dvh;padding:10px;gap:7px}.p11ps-prompt textarea{min-height:56px}.p11ps-item{padding:7px}.p11ps-btn{padding:8px}.p11ps-main{grid-template-rows:auto minmax(75px,1fr) auto}}"
 ].join('');
 document.head.appendChild(style);
 const panel=document.createElement('section');panel.id='p11-pitchy-stadium';panel.setAttribute('aria-label','PITCHY STADIUM editor');
 panel.innerHTML='<div class="p11ps-head"><div><div class="p11ps-brand">✦ PITCHY STADIUM</div><div class="p11ps-sub">OBJECT-BY-OBJECT · PROMPT EDITION</div></div><button class="p11ps-btn" data-action="close" aria-label="Close">×</button></div><div class="p11ps-prompt"><textarea maxlength="500" data-role="prompt" placeholder="Válassz ki egy objektumot, majd írd le a módosítást…"></textarea><div class="p11ps-row"><button class="p11ps-btn primary" data-action="prompt">✦ PITCHY · ELŐNÉZET</button><button class="p11ps-btn" data-action="reset-one">OBJEKTUM VISSZAÁLLÍTÁSA</button></div></div><div class="p11ps-main"><div class="p11ps-label">STADION OBJEKTUMAI · KATTINTS A KIJELÖLÉSHEZ</div><div class="p11ps-list" data-role="objects">Stadion betöltése…</div><div class="p11ps-selected" data-role="selected">Nincs kijelölt objektum</div></div><div class="p11ps-foot"><div class="p11ps-row"><button class="p11ps-btn" data-action="save">MENTÉS · PISZKOZAT</button><button class="p11ps-btn" data-action="restore">PISZKOZAT BETÖLTÉSE</button><button class="p11ps-btn" data-action="discard">PISZKOZAT TÖRLÉSE</button></div><div class="p11ps-row"><button class="p11ps-btn" data-action="undo">VISSZAVONÁS</button><button class="p11ps-btn" data-action="global" disabled title="Hitelesített szerveroldali publikálás szükséges.">ÉLES ALKALMAZÁS · MINDENHOL</button></div><div class="p11ps-note">A globális élesítés zárolt: a GitHub Pages kliens nem rendelkezik biztonságos írási jogosultsággal. Nem írhatunk közvetlenül publikus fájlokat a böngészőből.</div><div class="p11ps-status" data-role="status" aria-live="polite">Előnézet módban · az eredeti stadionfájl nem módosul.</div></div>';
 host.appendChild(panel);
 const $=s=>panel.querySelector(s),prompt=$('[data-role=prompt]'),list=$('[data-role=objects]'),selectedBox=$('[data-role=selected]'),status=$('[data-role=status]');
 let objects=[],selected=null,patches=[],undoStack=[],busy=false;
 const setStatus=(s,state='')=>{status.textContent=s;status.dataset.state=state;};
 const find=id=>objects.find(o=>o.id===id);
 const renderSelected=()=>{
  selectedBox.replaceChildren();if(!selected){selectedBox.textContent='Nincs kijelölt objektum';return;}
  const title=document.createElement('strong');title.textContent=selected.name||selected.id;selectedBox.appendChild(title);
  const meta=document.createElement('span');meta.className='p11ps-meta';meta.textContent=selected.category+' · '+selected.kind;selectedBox.appendChild(meta);
  const fields=document.createElement('div');fields.className='p11ps-fields';
  for(const axis of ['x','y','z']){const label=document.createElement('label');label.textContent='POSITION '+axis.toUpperCase();const input=document.createElement('input');input.type='number';input.step='.1';input.value=Number(selected.position?.[axis]||0).toFixed(2);input.addEventListener('change',()=>{const p={x:Number(selected.position?.x)||0,y:Number(selected.position?.y)||0,z:Number(selected.position?.z)||0};p[axis]=clamp(Number(input.value)||0,-500,500);applyPatch(selected.id,{position:p});});label.appendChild(input);fields.appendChild(label);}
  selectedBox.appendChild(fields);
 };
 const renderObjects=()=>{
  list.replaceChildren();if(!objects.length){list.textContent='Nem található szerkeszthető stadionobjektum.';return;}
  const fragment=document.createDocumentFragment();for(const item of objects){const row=document.createElement('div');row.className='p11ps-item'+(selected?.id===item.id?' active':'');const name=document.createElement('span');name.className='p11ps-name';name.textContent=item.name||item.kind;const meta=document.createElement('span');meta.className='p11ps-meta';meta.textContent=item.category;row.append(name,meta);row.addEventListener('click',()=>select(item.id));fragment.appendChild(row);}list.appendChild(fragment);
 };
 const select=id=>{const item=find(id);if(!item)return;selected={...item};window.P11PitchyStadiumSelected=id;renderObjects();renderSelected();setStatus('Kijelölve: '+(item.name||item.kind),'success');};
 const applyPatch=(id,patch)=>{
  if(patches.length>=MAX_PATCHES&&!patches.some(p=>p.id===id))throw new Error('Elérted a módosítások biztonsági korlátját.');
  undoStack.push(JSON.parse(JSON.stringify(patches)));const old=patches.find(p=>p.id===id);patches=patches.filter(p=>p.id!==id);patches.push({id,patch:{...(old?.patch||{}),...patch}});
  if(!api()?.applyObjectPatch?.(id,patches.at(-1).patch))throw new Error('Az objektum módosítása nem sikerült.');
  objects=api()?.listEditableObjects?.()||objects;selected=find(id)||selected;renderObjects();renderSelected();setStatus('Előnézet frissítve · '+(selected?.name||id),'success');
 };
 const loadObjects=()=>{const a=api();if(!a?.ready)return false;objects=a.listEditableObjects?.()||[];renderObjects();const d=readDraft();if(d.patches.length)setStatus('Korábbi helyi piszkozat található. Betöltéshez válaszd a PISZKOZAT BETÖLTÉSE gombot.');return true;};
 panel.addEventListener('click',event=>{
  const button=event.target.closest('button[data-action]');if(!button)return;const action=button.dataset.action;
  if(action==='close'){panel.classList.remove('open');window.P11PitchyStadiumActive=false;return;}
  if(action==='prompt'){if(busy)return;try{const patch=parseStadiumPrompt(prompt.value,selected);busy=true;button.disabled=true;applyPatch(selected.id,patch);prompt.value='';}catch(e){setStatus(e.message,'error');}finally{busy=false;button.disabled=false;}}
  if(action==='reset-one'&&selected){undoStack.push(JSON.parse(JSON.stringify(patches)));patches=patches.filter(p=>p.id!==selected.id);api()?.resetObjectPatch?.(selected.id);objects=api()?.listEditableObjects?.()||objects;selected=find(selected.id)||selected;renderObjects();renderSelected();setStatus('Objektum visszaállítva.','success');}
  if(action==='save'){const ok=writeDraft({version:1,savedAt:new Date().toISOString(),patches});setStatus(ok?'Piszkozat mentve ezen az eszközön.':'A helyi mentés nem sikerült.',ok?'success':'error');}
  if(action==='restore'){const d=readDraft();api()?.resetAllObjectPatches?.();patches=[];for(const p of d.patches){if(api()?.applyObjectPatch?.(p.id,p.patch))patches.push(p);}objects=api()?.listEditableObjects?.()||objects;selected=selected?find(selected.id):null;renderObjects();renderSelected();setStatus('Piszkozat betöltve · '+patches.length+' módosítás.','success');}
  if(action==='discard'){writeDraft({version:1,patches:[]});api()?.resetAllObjectPatches?.();patches=[];undoStack=[];objects=api()?.listEditableObjects?.()||objects;selected=selected?find(selected.id):null;renderObjects();renderSelected();setStatus('Piszkozat törölve; eredeti objektumállapot visszaállítva.','success');}
  if(action==='undo'&&undoStack.length){const previous=undoStack.pop();api()?.resetAllObjectPatches?.();patches=[];for(const p of previous){if(api()?.applyObjectPatch?.(p.id,p.patch))patches.push(p);}objects=api()?.listEditableObjects?.()||objects;selected=selected?find(selected.id):null;renderObjects();renderSelected();setStatus('Utolsó lépés visszavonva.','success');}
  if(action==='global')setStatus('A globális élesítéshez hitelesített publikálási háttérszolgáltatás szükséges.','error');
 });
 document.querySelector('#pitchy-stadium-toggle')?.addEventListener('click',()=>{const open=!panel.classList.contains('open');panel.classList.toggle('open',open);window.P11PitchyStadiumActive=open;if(open){loadObjects();if(!selected&&objects.length)select(objects[0].id);}});
 window.addEventListener('p11stadiumready',loadObjects);window.addEventListener('p11stadiumobjectselected',e=>{if(e.detail?.id)select(e.detail.id);});loadObjects();
 return{panel,refresh:loadObjects,select};
}