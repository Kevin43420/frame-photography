import * as THREE from '../vendor/three.module.js';
import {createAvatar} from '../avatars.js';
import {buildCity,streetRoute} from './city.js';
import {places,byId,desk,sequence,entries,sideStops,blocks} from './places.js';
import {swordModel,showRelic,reflections} from './relic.js';

const $=id=>document.getElementById(id);
const canvas=$('city'),sheet=$('sheet'),body=$('sheet-body'),pin=$('pin'),action=$('interact');
const storeKey='small-magic.midnight.rapier.v1',start={x:-33,z:-1.3};
const data={step:0,x:start.x,z:start.z,stops:[]};
try{
 const old=JSON.parse(localStorage.getItem(storeKey));
 if(old&&Number.isInteger(old.step)&&old.step>=0&&old.step<=4){
  data.step=old.step;data.stops=(Array.isArray(old.stops)?old.stops:[]).filter(id=>sideStops.has(id));
  if(Number.isFinite(old.x)&&Number.isFinite(old.z)&&Math.abs(old.x)<=67.4&&Math.abs(old.z)<=45.4){data.x=old.x;data.z=old.z;}
 }
}catch{}
const pos=new THREE.Vector3(data.x,0,data.z);let ready=false,avatar,city,renderer,camera,scene,holder,sheathed;
let yaw=.25,zoom=1,route=[],destination=null,nearest=null,dial=1,readerCleanup=null,frame=0,lastTime=0,lastSaved=0;
const keys=new Set(),joy={x:0,y:0};let interactionPlace,sceneLight,displaySword,assetErrors=[];
const text=(tag,content,cls)=>{const el=document.createElement(tag);el.textContent=content;if(cls)el.className=cls;return el;};
function button(label,fn,cls='primary'){const b=text('button',label,cls);b.type='button';b.onclick=fn;return b;}
function save(){try{localStorage.setItem(storeKey,JSON.stringify({...data,x:pos.x,z:pos.z}));}catch{}}
function nearestToPlayer(){return places.reduce((best,p)=>distance(p)<distance(best)?p:best,places[0]);}
function distance(p){const d=desk(p);return Math.hypot(d.x-pos.x,d.z-pos.z);}
function refreshHud(){
 const target=byId.get(sequence[data.step]);$('quest-title').textContent=data.step===4?'佩剑已寻回':'午夜寻剑';
 $('chapter').textContent=['00:17','00:26','00:38','00:51','01:04'][data.step]+'  ·  AFTER MIDNIGHT';
 $('tally').textContent=data.step+'/4';$('objective').textContent=target?entries[data.step].task:'带着佩剑，继续独自走过夜城。';
 nearest=nearestToPlayer();const close=distance(nearest)<3.35;interactionPlace=null;
 if(close&&target?.id===nearest.id){interactionPlace=nearest;action.querySelector('span').textContent=entries[data.step].action;}
 else if(close&&sideStops.has(nearest.id)){interactionPlace=nearest;action.querySelector('span').textContent=sideStops.get(nearest.id).action;}
 else if(close&&data.step===4&&nearest.id===17){interactionPlace=nearest;action.querySelector('span').textContent='端详佩剑';}
 action.hidden=!interactionPlace;
 const dest=destination||target;
 $('route').textContent=destination?'沿街前往'+destination.name+' · '+Math.ceil(distance(destination))+' 米':target?(close&&target===nearest?'已到达 · '+nearest.name:'目的地：'+target.name+' · '+Math.ceil(distance(target))+' 米'):'所在街区：'+nearest.name;
}
function clearReader(){if(readerCleanup){readerCleanup();readerCleanup=null;}}
function modal(mode,tag,title){
 clearReader();keys.clear();joy.x=joy.y=0;$('touch-pad').firstElementChild.style.transform='';
 sheet.dataset.mode=mode;$('sheet-title').textContent=title;$('sheet-tag').textContent=tag;body.replaceChildren();
 if(!sheet.open)sheet.showModal();
}
function closeModal(){sheet.close();}
$('close').onclick=closeModal;sheet.addEventListener('close',()=>{clearReader();canvas.focus({preventScroll:true});});
sheet.addEventListener('click',e=>{if(e.target!==sheet)return;const b=sheet.getBoundingClientRect();if(e.clientX<b.left||e.clientX>b.right||e.clientY<b.top||e.clientY>b.bottom)closeModal();});
let sound;
function soundAt(type){
 try{
  const Audio=window.AudioContext||window.webkitAudioContext;if(!Audio)return;
  sound??=new Audio();sound.resume().catch(()=>{});const t=sound.currentTime;
  if(type==='surf'){
   const buf=sound.createBuffer(1,sound.sampleRate*2,sound.sampleRate),samples=buf.getChannelData(0);let old=0;
   for(let i=0;i<samples.length;i++){old=old*.92+(Math.random()*2-1)*.08;samples[i]=old;}
   const src=sound.createBufferSource(),g=sound.createGain();src.buffer=buf;src.connect(g);g.connect(sound.destination);
   g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(.17,t+.7);g.gain.linearRampToValueAtTime(0,t+2);src.start(t);return;
  }
  const notes=type==='music'?[174.61,220,261.63,329.63]:[349.23,523.25];
  notes.forEach((hz,i)=>{const o=sound.createOscillator(),g=sound.createGain(),s=t+i*.21;o.type='sine';o.frequency.value=hz;o.connect(g);g.connect(sound.destination);g.gain.setValueAtTime(.0001,s);g.gain.exponentialRampToValueAtTime(.044,s+.025);g.gain.exponentialRampToValueAtTime(.0001,s+.65);o.start(s);o.stop(s+.7);});
 }catch{}
}
function progress(expected){
 if(data.step!==expected)return false;data.step++;
 route=[];destination=null;if(expected===1)city.switchOn(2);if(displaySword)displaySword.visible=data.step===3;save();refreshHud();soundAt('chime');return true;
}
async function carrySword(){
 if(sheathed||!holder)return;
 const blade=await swordModel();if(sheathed)return;
 blade.name='Recovered ornate rapier';blade.scale.setScalar(1.53);blade.position.set(-.48,1.0,.08);blade.rotation.set(-.30,0,-.30);holder.add(blade);sheathed=blade;
}
function artifact(recovered=false){
 const expected=data.step;
 modal('relic','04  /  装置艺术公园',recovered?'取回的佩剑':entries[3].title);
 body.append(text('p',recovered?'在展柜旁再端详一次熟悉的雕花护手。':entries[3].text));
 const view=text('div','','relic');body.append(view,text('p','拖动剑身可翻看护手细节。','hint'));
 const take=button(recovered?'收好佩剑':'取回佩剑',async()=>{
  if(!recovered&&expected===3&&progress(3))await carrySword();
  closeModal();
 });take.disabled=true;body.append(take);const status=text('p','正在打开展柜…','hint');body.append(status);
 swordModel().then(model=>{if(!view.isConnected||!sheet.open)return;readerCleanup=showRelic(view,model);status.remove();take.disabled=false;}).catch(()=>{if(view.isConnected){status.textContent='佩剑未能载入。';body.append(button('重试',()=>artifact(recovered),'minor'));}});
}
function finishEvidence(index){
 if(progress(index)){modal('note','手记  /  '+(index+1),'已记下线索');body.append(text('p',entries[index].note),button('继续探索',closeModal),button('在地图查看下一站',()=>openMap(sequence[data.step]),'minor'));}
}
function openEvidence(index){
 const entry=entries[index];if(index===3){artifact();return;}
 modal('evidence','0'+(index+1)+'  /  '+byId.get(sequence[index]).name,entry.title);body.append(text('p',entry.text));
 if(index===1)city.switchOn(2);
 if(index!==2){body.append(button('记入手记',()=>finishEvidence(index)));return;}
 const dialBox=text('div','','dial'),needle=text('i','','needle'),bearing=text('p','','hint'),confirm=button('读取交接记录',()=>{if(dial===0)finishEvidence(2);});
 dialBox.append(needle);const refresh=()=>{needle.style.transform='rotate('+dial*90+'deg)';bearing.textContent='当前指向：'+['月牙 · 午夜','东方 · 黎明','南方 · 正午','西方 · 黄昏'][dial];confirm.disabled=dial!==0;};
 body.append(dialBox,bearing,button('转动星盘',()=>{dial=(dial+1)%4;refresh();soundAt('chime');},'minor'),confirm);refresh();
}
function interact(){
 if(!ready||sheet.open||!interactionPlace)return;const id=interactionPlace.id;route=[];destination=null;
 if(id===sequence[data.step]){openEvidence(data.step);return;}
 if(id===17&&data.step===4){artifact(true);return;}
 const stop=sideStops.get(id);if(!stop)return;
 if(!data.stops.includes(id))data.stops.push(id);
 if(stop.type==='lights')city.switchOn(id);soundAt(stop.type);save();
 modal('aside','夜游  /  '+byId.get(id).name,stop.title);body.append(text('p',stop.text),button('继续夜游',closeModal));
}
action.onclick=interact;
function guideTo(p){
 const path=streetRoute(pos,desk(p),city.walkable);if(path.length){route=path;destination=p;}else{route=[];destination=null;}
 refreshHud();closeModal();
}
function openMap(selected=sequence[data.step]||nearest?.id||7){
 if(!ready)return;
 modal('map','N ↑  /  CITY ATLAS','街区地图');
 body.append(text('p','金色标出下一条线索，圆点标出你所在的街区。选择地点后，佐罗会沿街步行。','hint'));
 const grid=text('div','','grid-map'),info=text('p','','map-info'),go=button('步行前往',()=>guideTo(byId.get(selected)));
 function choose(id){
  selected=id;const p=byId.get(id);grid.querySelectorAll('button').forEach(b=>{b.classList.toggle('selected',Number(b.dataset.id)===id);b.setAttribute('aria-pressed',String(Number(b.dataset.id)===id));});
  info.textContent=p.name+' · '+Math.ceil(distance(p))+' 米'+(sequence[data.step]===id?' · 当前线索':sideStops.has(id)?' · '+sideStops.get(id).action:'');
 }
 for(const row of blocks)for(const id of row){const p=byId.get(id),b=button(p.name,()=>choose(id),'');
  b.dataset.id=id;b.classList.toggle('target',sequence[data.step]===id);b.classList.toggle('here',nearest?.id===id);grid.append(b);}
 body.append(grid,info,go);choose(selected);
}
function journal(){
 if(!ready)return;modal('notes','ZORRO  /  FIELD NOTES','夜行手记');
 if(!data.step)body.append(text('p','散场过后，腰间只剩一个空剑挂。先去大酒店门廊，看看今晚经过了哪些地方。'));
 const list=text('ol','','note-list');for(const row of entries.slice(0,data.step))list.append(text('li',row.note));if(data.step)body.append(list);
 if(data.stops.length)body.append(text('p','途中停留：'+data.stops.map(id=>byId.get(id).name).join('、'),'hint'));
 if(data.step===4)body.append(button('端详佩剑',()=>artifact(true)));
 else body.append(button('查看下一站',()=>openMap(sequence[data.step])));
 body.append(button('重新开始',()=>{modal('restart','MIDNIGHT WALK','重新开始这次寻剑？');body.append(text('p','本机保存的寻剑进度会清除。'),button('重新开始',()=>{data.step=0;data.stops=[];pos.set(start.x,0,start.z);save();location.reload();}),button('继续当前夜游',journal,'minor'));},'minor'));
}
$('map-open').onclick=()=>openMap();$('notes-open').onclick=journal;
function resetKeys(){keys.clear();joy.x=joy.y=0;$('touch-pad').firstElementChild.style.transform='';}
addEventListener('blur',resetKeys);addEventListener('pagehide',save);
document.addEventListener('visibilitychange',()=>{if(document.hidden){resetKeys();save();}});
addEventListener('keydown',e=>{
 if(!ready||e.ctrlKey||e.metaKey||e.altKey||e.target.isContentEditable)return;
 if(sheet.open)return;
 if((e.code==='KeyM'||e.code==='KeyJ'||e.code==='KeyE')&&!e.repeat){
  e.preventDefault();if(e.code==='KeyM')openMap();else if(e.code==='KeyJ')journal();else interact();return;
 }
 if(['KeyW','KeyA','KeyS','KeyD','ArrowLeft','ArrowRight','ArrowUp','ArrowDown','ShiftLeft','ShiftRight'].includes(e.code)){
  e.preventDefault();keys.add(e.code);route=[];destination=null;
 }
});addEventListener('keyup',e=>keys.delete(e.code));
const pad=$('touch-pad'),nub=pad.firstElementChild;
function steer(e){const b=pad.getBoundingClientRect(),x=e.clientX-b.x-b.width/2,y=e.clientY-b.y-b.height/2,dist=Math.max(1,Math.hypot(x,y)/25);
 joy.x=x/dist/25;joy.y=y/dist/25;nub.style.transform='translate('+joy.x*21+'px,'+joy.y*21+'px)';route=[];destination=null;}
pad.onpointerdown=e=>{pad.setPointerCapture(e.pointerId);steer(e);};pad.onpointermove=e=>{if(pad.hasPointerCapture(e.pointerId))steer(e);};pad.onlostpointercapture=resetKeys;
let orbit;canvas.onpointerdown=e=>{canvas.focus();canvas.setPointerCapture(e.pointerId);orbit=e.clientX;};
canvas.onpointermove=e=>{if(orbit!==undefined){yaw-=(e.clientX-orbit)*.006;orbit=e.clientX;}};
canvas.onlostpointercapture=()=>{orbit=undefined;};
canvas.addEventListener('wheel',e=>{e.preventDefault();zoom=Math.max(.70,Math.min(1.44,zoom+e.deltaY*.00065));resize();},{passive:false});
function resize(){
 if(!renderer)return;const w=canvas.clientWidth,h=canvas.clientHeight;renderer.setSize(w,h,false);
 const half=(w/h<.86?12.5:10.8)*zoom;camera.left=-half*w/h;camera.right=-camera.left;camera.top=half;camera.bottom=-half;camera.updateProjectionMatrix();
}
function move(dt){
 let dx=0,dz=0;
 if(route.length){
  const t=route[0],x=t.x-pos.x,z=t.z-pos.z,len=Math.hypot(x,z),speed=8;
  if(len<=speed*dt){dx=x;dz=z;route.shift();if(!route.length)destination=null;}else {dx=x/len*speed*dt;dz=z/len*speed*dt;}
 }else{
  const key=k=>Number(keys.has(k)),x=key('KeyD')+key('ArrowRight')-key('KeyA')-key('ArrowLeft')+joy.x;
  const z=key('KeyS')+key('ArrowDown')-key('KeyW')-key('ArrowUp')+joy.y;
  const speed=keys.has('ShiftLeft')||keys.has('ShiftRight')?9:6,scale=speed*dt/Math.max(1,Math.hypot(x,z));
  dx=(Math.cos(yaw)*x+Math.sin(yaw)*z)*scale;dz=(-Math.sin(yaw)*x+Math.cos(yaw)*z)*scale;
 }
 const prevX=pos.x,prevZ=pos.z;if(city.walkable(pos.x+dx,pos.z+dz)){pos.x+=dx;pos.z+=dz;}
 else {if(city.walkable(pos.x+dx,pos.z))pos.x+=dx;if(city.walkable(pos.x,pos.z+dz))pos.z+=dz;}
 const vx=pos.x-prevX,vz=pos.z-prevZ,speed=Math.hypot(vx,vz)/Math.max(dt,.001);
 if(speed>.04){const theta=Math.atan2(-vx,-vz),delta=theta-holder.rotation.y;holder.rotation.y+=Math.atan2(Math.sin(delta),Math.cos(delta))*(1-Math.exp(-dt*14));}
 avatar.update(dt,{speed});holder.position.set(pos.x,.30,pos.z);
}
const look=new THREE.Vector3(),offset=new THREE.Vector3(),labelPos=new THREE.Vector3();
function loop(now){
 requestAnimationFrame(loop);const dt=Math.min(.08,Math.max(0,(now-lastTime)/1000));lastTime=now;if(!ready||document.hidden)return;
 if(sheet.open){pin.hidden=true;return;}
 move(dt);
 frame++;look.set(pos.x,1.0,pos.z);offset.set(Math.sin(yaw)*24,19.6,Math.cos(yaw)*24);
 camera.position.copy(look).add(offset);camera.lookAt(look);camera.updateMatrixWorld();
 city.updateOcclusion(pos,camera);const target=byId.get(sequence[data.step]);city.mark(target,now/1000);
 sceneLight.position.set(pos.x-4,6.5,pos.z+4);sceneLight.target.position.copy(holder.position);
 if(frame%5===0){refreshHud();
  if(target&&distance(target)<17&&!sheet.open){const d=desk(target);labelPos.set(d.x+.17,2.58,d.z).project(camera);
   const x=(labelPos.x*.5+.5)*canvas.clientWidth,y=(-labelPos.y*.5+.5)*canvas.clientHeight;
   pin.hidden=x<45||x>canvas.clientWidth-45||y<70||y>canvas.clientHeight-55;pin.style.left=x+'px';pin.style.top=y+'px';pin.textContent=target.name;
  }else pin.hidden=true;
 }
 renderer.render(scene,camera);
 if(now-lastSaved>5000){lastSaved=now;save();}
}
async function launch(){
 renderer=new THREE.WebGLRenderer({canvas,antialias:true,powerPreference:'high-performance'});renderer.setPixelRatio(Math.min(devicePixelRatio,1.65));renderer.outputColorSpace=THREE.SRGBColorSpace;renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1.06;
 scene=new THREE.Scene();scene.background=new THREE.Color(0x263447);scene.fog=new THREE.FogExp2(0x263447,.011);
 scene.environment=reflections(renderer).texture;scene.environmentIntensity=.32;
 camera=new THREE.OrthographicCamera(-1,1,1,-1,.1,210);resize();addEventListener('resize',resize);
 scene.add(new THREE.HemisphereLight(0xb0d1f1,0x57606d,1.28));const key=new THREE.DirectionalLight(0xc7dbff,1.35);key.position.set(-35,58,-18);scene.add(key);
 sceneLight=new THREE.SpotLight(0xffe0a3,62,21,.70,.65,1.6);scene.add(sceneLight,sceneLight.target);
 city=buildCity(scene);if(!city.walkable(pos.x,pos.z))pos.set(start.x,0,start.z);
 const loadCity=city.load(pos,()=>{},(p,e)=>{assetErrors.push(p.name);console.error('Venue could not load',p.name,e);});
 avatar=await createAvatar('zorro',{height:2.55});holder=new THREE.Group();holder.add(avatar.root);scene.add(holder);holder.position.copy(pos);holder.rotation.y=-.25;
 const blob=new THREE.Mesh(new THREE.CircleGeometry(.79,32),new THREE.MeshBasicMaterial({color:0x08121c,transparent:true,opacity:.47,depthWrite:false}));
 blob.rotation.x=-Math.PI/2;blob.position.y=.014;blob.scale.set(1,.67,1);holder.add(blob);
 // The missing sword is displayed at the final street-side cabinet and moves to the belt on collection.
 const park=desk(byId.get(17));
 const cabinet=new THREE.Group();cabinet.position.set(park.x+.82,1.14,park.z-.39);scene.add(cabinet);
 const brass=new THREE.MeshStandardMaterial({color:0x9f8055,metalness:.62,roughness:.43});
 const base=new THREE.Mesh(new THREE.BoxGeometry(1.82,.09,.57),brass);cabinet.add(base);
 const glass=new THREE.Mesh(new THREE.BoxGeometry(1.78,.82,.54),new THREE.MeshStandardMaterial({color:0xabc2ca,transparent:true,opacity:.13,depthWrite:false}));glass.position.y=.45;cabinet.add(glass);
 const edges=new THREE.LineSegments(new THREE.EdgesGeometry(glass.geometry),new THREE.LineBasicMaterial({color:0xb6ac8c}));edges.position.copy(glass.position);cabinet.add(edges);
 swordModel().then(blade=>{displaySword=blade;blade.scale.setScalar(1.5);blade.position.y=.40;blade.rotation.z=-1.24;cabinet.add(blade);blade.visible=data.step===3;}).catch(()=>{});
 await loadCity;if(assetErrors.length)throw Error('请刷新以重新载入：'+assetErrors.join('、'));
 if(data.step>=2)city.switchOn(2);if(data.stops.includes(24))city.switchOn(24);if(data.step===4)await carrySword();
 ready=true;$('loading').hidden=true;refreshHud();canvas.focus({preventScroll:true});requestAnimationFrame(loop);
}
launch().catch(err=>{console.error(err);$('loading').hidden=true;$('fatal-message').textContent=err.message||'请刷新页面重试。';$('fatal').hidden=false;});
