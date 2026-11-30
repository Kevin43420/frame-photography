import * as THREE from './vendor/three.module.js';
import { avatarCatalog, createAvatar, avatarPortrait, loadGLB } from './avatars.js';
import { createVenues } from './venues.js';
import { createNPCGames } from './npc-games.js';
import { dampAngle } from './motion.js';

export async function createSocialWorld({scene,camera,renderer,player,icons,openPanel,closePanel,onLock,onVenueChanged,toast,onSoundRequest,isSoundEnabled,getVolume}) {
  const venues=await createVenues(scene,loadGLB),npcRoot=new THREE.Group();npcRoot.name='Friends in the city';scene.add(npcRoot);
  const npcGroups=new Map(),npcsByScene=new Map(),state={scene:'mplus',avatar:'zorro',nearest:null,activeNPC:null,dance:false,time:0,portraitSerial:0};
  let saved={met:[],gestureWins:0,danceBest:0,visited:[]};
  try{saved={...saved,...JSON.parse(localStorage.getItem('small-magic-city-progress')||'{}')};state.avatar=localStorage.getItem('small-magic-avatar')||'zorro';state.scene=localStorage.getItem('small-magic-venue')||'mplus';}catch{}
  const save=()=>{try{localStorage.setItem('small-magic-city-progress',JSON.stringify(saved));}catch{}};
  const controls=document.createElement('div');controls.className='world-tools';controls.innerHTML=`<button id="venue-picker" class="world-tool" aria-label="切换场景">${icons.compass}<span><small>你在这里</small><b id="venue-name">香港 M+ 海滨</b></span>${icons.chevron}</button><button id="avatar-picker" class="world-tool" aria-label="选择主角">${icons.spark}<span><small>你的角色</small><b id="avatar-name">佐罗</b></span>${icons.chevron}</button>`;document.querySelector('#game').append(controls);
  const cityJournal=document.createElement('aside');cityJournal.className='journal city-journal';cityJournal.id='city-journal';cityJournal.innerHTML=`<div class="journal-head">${icons.compass}<span>城市里的小相遇</span></div><p>一起散步，一起玩，一起跳支舞。</p><div class="city-note"><span class="city-note-symbol">◎</span><span>认识新朋友<small>靠近后按 E，与他们聊聊天</small></span><b id="friends-met">0/2</b></div><div class="city-note"><span class="city-note-symbol">✧</span><span>猜拳友谊赛<small>石头、剪刀、布，三局两胜</small></span><b id="gesture-wins">0</b></div><div class="city-note"><span class="city-note-symbol">♫</span><span>广场街舞 PK<small>用 WASD 跟上 24 秒的节拍</small></span><b id="dance-best">0</b></div><div class="journal-foot"><span>留下脚印的街区</span><span id="visited-venues">1 / 3</span></div>`;document.querySelector('#game').append(cityJournal);
  const prompt=document.createElement('button');prompt.id='interact-prompt';prompt.className='interact-prompt';prompt.hidden=true;prompt.innerHTML='<kbd>E</kbd><span>与朋友交谈</span><small>猜拳 · 街舞 PK</small>';document.querySelector('#game').append(prompt);
  const labels=document.createElement('div');labels.className='npc-world-labels';labels.setAttribute('aria-hidden','true');document.querySelector('#game').append(labels);
  for(const entry of venues.scenes){
    const group=new THREE.Group();group.name=`${entry.id} friends`;group.visible=false;npcRoot.add(group);npcGroups.set(entry.id,group);
    const npcs=await Promise.all(entry.npcs.map(async metadata=>{
      const avatar=await createAvatar(metadata.kind,{height:metadata.kind==='po'?2.8:3.35}),actor=new THREE.Group();actor.position.copy(metadata.position);actor.rotation.y=metadata.heading;actor.add(avatar.root);group.add(actor);
      const label=document.createElement('div');label.className='npc-world-label';label.innerHTML=`<span>${metadata.name}</span><small>${metadata.role}</small>`;label.hidden=true;labels.append(label);
      return {...metadata,id:metadata.kind,sceneKey:metadata.id,avatar,actor,label,home:metadata.position.clone(),description:metadata.kind==='po'?'小波最喜欢节拍和新朋友，一起在城市里玩吧。':'沉默的朋友带着煤球精灵，在等你先开口。',color:metadata.kind==='po'?'#d17c70':'#9f99b5'};
    }));npcsByScene.set(entry.id,npcs);
  }
  function updateJournal(){document.querySelector('#friends-met').textContent=`${new Set(saved.met).size}/2`;document.querySelector('#gesture-wins').textContent=saved.gestureWins;document.querySelector('#dance-best').textContent=saved.danceBest;document.querySelector('#visited-venues').textContent=`${new Set(saved.visited).size} / 3`;}
  function setDance(info){
    const npc=state.activeNPC;if(!npc)return;
    player.socialDance=info.active?info:null;
    const preparing=info.quality==='prepare';
    if(preparing){
      const floor=venues.active?.danceFloor;
      if(floor){floor.active=true;player.pos.copy(floor.center).add(new THREE.Vector3(-1.3,0,.8));npc.actor.position.copy(floor.center).add(new THREE.Vector3(1.3,0,.2));}
      player.facing=Math.PI;npc.actor.rotation.y=Math.PI;
    }
    state.dance=!!info.active||preparing||info.quality==='ready';
    player.avatar?.dance(info);npc.avatar.dance(info);
    if(!info.active&&info.quality==='end'){state.dance=false;if(venues.active?.danceFloor)venues.active.danceFloor.active=false;}
  }
  const games=createNPCGames({icons,isSoundEnabled,getVolume,onSoundRequest,
    onDance:setDance,
    onGesture(info){if(info.phase!=='idle'){state.activeNPC?.avatar.gesture(info.phase==='countdown'?1.4:1.8);player.avatar?.gesture(info.phase==='countdown'?1.4:1.6);player.socialGesture=1.6;}},
    onFinished(result){if(result.game==='gesture'&&result.result==='win')saved.gestureWins++;if(result.game==='dance')saved.danceBest=Math.max(saved.danceBest,result.score);save();updateJournal();},
    onStateChange(active){
      document.querySelector('#game').classList.toggle('social-interacting',active);onLock?.(active);prompt.hidden=active||!state.nearest;
      if(!active){state.dance=false;player.socialDance=null;player.socialGesture=0;player.avatar?.dance(null);if(venues.active?.danceFloor)venues.active.danceFloor.active=false;state.activeNPC?.avatar.dance(null);state.activeNPC=null;}
    },
  });
  async function setAvatar(id){
    const definition=avatarCatalog.find(a=>a.id===id);if(!definition)id='zorro';
    const next=id==='wizard'?null:await createAvatar(id);
    player.avatar?.dispose();player.avatar=next;player.body.visible=!next;if(next)player.mesh.add(next.root);
    state.avatar=id;document.querySelector('#avatar-name').textContent=avatarCatalog.find(a=>a.id===id).name;
    document.querySelector('#duel-hud>div:first-child>span').textContent=`你 · ${avatarCatalog.find(a=>a.id===id).name}`;
    try{localStorage.setItem('small-magic-avatar',id);}catch{}
  }
  function setScene(id){
    if(![...venues.scenes.map(s=>s.id),'meadow'].includes(id))id='mplus';
    games.close();state.scene=id;state.nearest=null;state.activeNPC=null;prompt.hidden=true;const entry=venues.setScene(id);
    for(const [key,group] of npcGroups)group.visible=key===id;
    for(const list of npcsByScene.values())for(const npc of list){npc.actor.position.copy(npc.home);npc.actor.rotation.y=npc.heading;npc.label.hidden=true;npc.avatar.dance(null);}
    document.querySelector('#game').classList.toggle('in-city',id!=='meadow');document.querySelector('#game').classList.toggle('night-city',!!entry?.night);
    document.querySelector('#venue-name').textContent=entry?.name||'微光原野';
    if(entry&&!saved.visited.includes(id)){saved.visited.push(id);save();}
    const intro=document.querySelector('#intro');
    intro.querySelector('.eyebrow').innerHTML=`<span></span>${entry?.en||'THE MEADOW IS YOURS'}`;
    intro.querySelector('h1').innerHTML=entry?'在城市里，<br>遇见一点奇妙。':'让世界，<br>发生一点魔法。';
    intro.querySelector('p').innerHTML=entry?'与熟悉的角色，成为新朋友。<br>聊聊天，猜个拳，或来一场街舞 PK。':'没有任务，没有终点。<br>只有你，和一片等待奇迹的原野。';
    intro.querySelector('.location').innerHTML=`${icons.compass}${entry?.name||'微光原野'}<span class="location-divider">/</span>${entry?.night?'霓虹 · 夜行':entry?'艺术 · 漫游':'晴 · 微风'}`;
    document.querySelector('#sandbox-mode').innerHTML=`${icons.leaf}自由探索`;
    const mobileCast=document.querySelector('#mobile-cast');mobileCast.innerHTML=entry?'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M20 11a8 8 0 0 1-8 8H5l-4 3 1-7a8 8 0 1 1 18-4Z"/><path d="M7 10h8M7 14h5"/></svg>':icons.spark;mobileCast.setAttribute('aria-label',entry?'与附近朋友交谈':'施放法术');
    updateJournal();onVenueChanged?.(entry,id);
    try{localStorage.setItem('small-magic-venue',id);}catch{}
    return entry;
  }
  function interact(){
    if(games.isOpen())return;
    const npc=state.nearest;if(!npc){toast('靠近小波或无脸人，再按 E 交谈');return;}
    state.activeNPC=npc;state.dance=false;player.facing=Math.atan2(npc.actor.position.x-player.pos.x,npc.actor.position.z-player.pos.z)+Math.PI;
    if(!saved.met.includes(npc.id)){saved.met.push(npc.id);save();updateJournal();}games.open(npc);npc.avatar.gesture();player.avatar?.gesture();
  }
  function update(dt){
    if(state.scene==='meadow')return;
    venues.update(dt);state.time+=dt;
    const list=npcsByScene.get(state.scene)||[];
    let closest=null,distance=6;
    for(const npc of list){
      const d=npc.actor.position.distanceTo(player.pos);
      if(d<distance){distance=d;closest=npc;}
      if(!games.isOpen()||npc!==state.activeNPC){
        const desired=d<9?Math.atan2(player.pos.x-npc.actor.position.x,player.pos.z-npc.actor.position.z)+Math.PI:npc.heading;
        npc.actor.rotation.y=dampAngle(npc.actor.rotation.y,desired,4,dt);
      }
      npc.avatar.update(dt,{speed:0});
      const projected=npc.actor.position.clone().add(new THREE.Vector3(0,npc.avatar.height+.55,0)).project(camera);
      const visible=projected.z<1&&projected.z>-1&&Math.abs(projected.x)<.94&&Math.abs(projected.y)<.88&&!games.isOpen();npc.label.hidden=!visible;
      if(visible){npc.label.style.left=`${(projected.x+1)*50}%`;npc.label.style.top=`${(1-projected.y)*50}%`;npc.label.classList.toggle('nearby',d<6);}
    }
    state.nearest=closest;prompt.hidden=!closest||games.isOpen();
    if(closest){prompt.querySelector('span').textContent=`与${closest.name}交谈`;prompt.setAttribute('aria-label',`与${closest.name}交谈，猜拳或街舞 PK`);}
  }
  function frameCamera(dt){
    if(!games.isOpen()||!state.activeNPC)return false;
    const npc=state.activeNPC,center=player.pos.clone().lerp(npc.actor.position,.5),mobile=innerWidth<760;
    const desired=center.clone().add(new THREE.Vector3(mobile?-.3:-1.2,state.dance?3.7:3.3,mobile?10.5:9));
    camera.position.lerp(desired,1-Math.exp(-dt*6));camera.lookAt(center.x+(mobile?.25:1.2),center.y+1.65,center.z);
    const fov=mobile?55:48;if(Math.abs(camera.fov-fov)>.01){camera.fov=THREE.MathUtils.lerp(camera.fov,fov,1-Math.exp(-dt*6));camera.updateProjectionMatrix();}player.mesh.visible=true;return true;
  }
  function clickedNPC(raycaster){
    const hits=raycaster.intersectObjects((npcsByScene.get(state.scene)||[]).map(n=>n.actor),true);
    if(!hits.length)return;
    const picked=(npcsByScene.get(state.scene)||[]).find(n=>{let node=hits[0].object;while(node){if(node===n.actor)return true;node=node.parent;}return false;});
    if(picked&&picked.actor.position.distanceTo(player.pos)<6){state.nearest=picked;interact();}
  }
  function showAvatarPicker(){
    openPanel(`<div class="modal-eyebrow">CHOOSE YOUR CHARACTER</div><h2 class="modal-title">今天，想成为谁？</h2><p class="modal-description">角色随时切换，带着喜欢的模样继续漫游。</p><div class="avatar-grid">${avatarCatalog.map(a=>`<button class="avatar-choice ${a.id===state.avatar?'active':''}" data-avatar-choice="${a.id}" aria-pressed="${a.id===state.avatar}"><div class="avatar-portrait" data-portrait="${a.id}"><span>${a.id==='wizard'?icons.spark:icons.compass}</span></div><b>${a.name}</b><small>${a.en}</small></button>`).join('')}</div><p class="setting-hint">选好角色，随时在城市里切换身份。</p>`);
    const serial=++state.portraitSerial;
    for(const a of avatarCatalog.filter(a=>a.src))avatarPortrait(a.id).then(image=>{const el=document.querySelector(`[data-portrait="${a.id}"]`);if(el&&serial===state.portraitSerial)el.innerHTML=`<img src="${image}" alt="${a.name} 3D 模型预览">`;}).catch(()=>{});
    document.querySelectorAll('[data-avatar-choice]').forEach(button=>button.onclick=async()=>{
      const buttons=document.querySelectorAll('[data-avatar-choice]');buttons.forEach(b=>b.disabled=true);button.classList.add('loading-choice');
      try{await setAvatar(button.dataset.avatarChoice);closePanel();toast(`现在由${avatarCatalog.find(a=>a.id===state.avatar).name}继续漫游`);}catch(error){console.error(error);toast('角色暂时没有载入成功，请再试一次');buttons.forEach(b=>b.disabled=false);button.classList.remove('loading-choice');}
    });
  }
  const scenePortraits=new Map();
  function venuePortrait(entry){
    if(scenePortraits.has(entry.id))return scenePortraits.get(entry.id);
    const preview=new THREE.Scene();preview.background=new THREE.Color(entry.night?'#283641':'#e0e4df');const model=entry.model.clone(true);preview.add(model);preview.add(new THREE.HemisphereLight('#fff6e2','#69736c',2.4));const light=new THREE.DirectionalLight('#fff4dc',3);light.position.set(-50,70,60);preview.add(light);
    const box=new THREE.Box3().setFromObject(model),center=box.getCenter(new THREE.Vector3()),size=box.getSize(new THREE.Vector3()),distance=Math.max(size.x,size.y,size.z)*1.3,cam=new THREE.PerspectiveCamera(32,2,.1,800);cam.position.copy(center).add(new THREE.Vector3(.65,.65,1).normalize().multiplyScalar(distance));cam.lookAt(center);
    const r=new THREE.WebGLRenderer({antialias:true});r.setSize(480,240);r.outputColorSpace=THREE.SRGBColorSpace;r.toneMapping=THREE.ACESFilmicToneMapping;r.render(preview,cam);const image=r.domElement.toDataURL('image/png');r.dispose();scenePortraits.set(entry.id,image);return image;
  }
  function showScenePicker(){
    openPanel(`<div class="modal-eyebrow">A SMALL WORLD, MANY STORIES</div><h2 class="modal-title">下一站，去哪里？</h2><div class="venue-grid">${venues.scenes.map(entry=>`<button class="venue-choice ${state.scene===entry.id?'active':''}" data-venue-choice="${entry.id}" aria-pressed="${state.scene===entry.id}"><img src="${venuePortrait(entry)}" alt="${entry.name}建筑预览"><span><b>${entry.name}</b><small>${entry.en}</small></span>${icons.chevron}</button>`).join('')}<button class="venue-choice meadow-choice ${state.scene==='meadow'?'active':''}" data-venue-choice="meadow"><span class="meadow-symbol">${icons.leaf}</span><span><b>微光原野</b><small>THE MAGIC MEADOW · 魔法与对决</small></span>${icons.chevron}</button></div>`);
    document.querySelectorAll('[data-venue-choice]').forEach(button=>button.onclick=()=>{setScene(button.dataset.venueChoice);closePanel();toast(state.scene==='meadow'?'回到魔法原野':`抵达${venues.active.name} · 和新朋友打个招呼吧`);});
  }
  controls.querySelector('#venue-picker').onclick=showScenePicker;controls.querySelector('#avatar-picker').onclick=showAvatarPicker;prompt.onclick=interact;updateJournal();
  return {venues,games,initialAvatar:state.avatar,initialScene:state.scene,setAvatar,setScene,interact,update,frameCamera,clickedNPC,
    updateGames:dt=>games.update(dt),isInteracting:()=>games.isOpen(),
    get activeId(){return state.scene;},get active(){return venues.active;},get avatarId(){return state.avatar;},
    get ground(){return state.scene==='meadow'?null:venues.ground;},get modelMeshes(){return venues.modelMeshes;},
    heightAt:(x,z)=>venues.heightAt(x,z),getColliders:()=>venues.getColliders(),
    showAvatarPicker,showScenePicker,
  };
}
