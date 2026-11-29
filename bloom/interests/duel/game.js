import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { KTX2Loader } from 'three/addons/loaders/KTX2Loader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { clone as cloneSkeleton } from 'three/addons/utils/SkeletonUtils.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { ASSETS } from './asset-config.js?v=1a89de6ee7';

const $ = id => document.getElementById(id);
const clamp = THREE.MathUtils.clamp;
const damp = THREE.MathUtils.damp;
const C = {
  fencing: { kitNames:['ivory','olive'], title:'A matter<br>of <em>distance.</em>', description:'Step onto the piste.<br>Watch the distance between you.', kicker:'A STUDY IN DISTANCE', caption:'THE PISTE', label:'Fencing', attack:'Strike', floor:.18, bound:5.8, start:1.68, minGap:.92, reach:2.24, speed:1.75, duration:120, windup:.23, active:.12, recovery:.41, attackCost:19, dodgeCost:24, scoreTo:5, camera:[1.6,4.4,12.8], rules:'First to five touches wins. A clean touch scores one point. Both fencers return to their marks after each touch.' },
  boxing: { kitNames:['terracotta','slate blue'], title:'A little<br><em>tension.</em>', description:'Step into the ring.<br>Find your rhythm between rounds.', kicker:'A STUDY IN RHYTHM', caption:'THE RING', label:'Boxing', attack:'Punch', floor:.51, bound:2.43, start:.91, minGap:.86, reach:1.39, speed:1.42, duration:120, windup:.17, active:.10, recovery:.31, attackCost:17, dodgeCost:23, scoreTo:0, camera:[5.8,5.0,8.4], rules:'Land punches to reduce your rival’s health. When time runs out, the boxer with more health wins.' },
};
const dom = {
  app:$('app'), stage:$('stage'), overlay:$('scene-overlay'), overlayKicker:$('overlay-kicker'), overlayTitle:$('overlay-title'), overlayText:$('overlay-text'), progress:$('load-progress'), loadTrack:$('load-track'), start:$('start-button'), retry:$('retry-button'), capability:$('capability-note'), pause:$('pause-button'), restart:$('restart-button'), announcement:$('announcement'), clock:$('match-clock'), playerScore:$('player-score'), opponentScore:$('opponent-score'), playerHealth:$('player-health'), opponentHealth:$('opponent-health'), range:$('range-readout'), rangeMarker:$('range-marker'), rangeLabel:$('range-label'), state:$('game-state'), tip:$('game-tip'), help:$('help-panel'), helpButton:$('help-button'),
};
const input = { left:false, right:false, guard:false };
const game = { mode:'fencing', phase:'loading', t:0, remaining:120, countdown:3, roundPause:0, cameraPreset:0, orbit:0, orbitGoal:0, shake:0, announceUntil:0, loadId:0, actors:[], aiNext:0, aiMove:0, aiGuardUntil:0, playerCombo:0, aiCombo:0, lastCountdown:null };
const effects = [];
const cache = new Map();
const v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), q1 = new THREE.Quaternion();
const swordWorldQ=new THREE.Quaternion(),swordGroupQ=new THREE.Quaternion();
let renderer, scene, camera, stageGroup, actorGroup, loader, clock, resizeObserver, environment;
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
let pointer = null;

function phase(next) {
  game.phase = next;
  dom.app.className = `app ${next}`;
  const available = !['loading','error'].includes(next);
  dom.pause.disabled = !available || ['ready','finished'].includes(next);
  dom.restart.disabled = !available;
  dom.pause.textContent = next === 'paused' ? 'Resume' : 'Pause';
  dom.pause.setAttribute('aria-pressed', String(next === 'paused'));
  dom.range.hidden = !['playing','countdown'].includes(next);
  dom.state.textContent = ({loading:'Loading athletes',error:'Waiting for athletes',ready:'Ready',countdown:'Ready',playing:'In play',paused:'Paused',finished:'Match over'})[next];
}

function overlay(kicker, title, text, action = null) {
  dom.overlay.hidden = false;
  dom.overlayKicker.textContent = kicker;
  dom.overlayTitle.textContent = title;
  dom.overlayText.textContent = text;
  dom.start.hidden = !action;
  if (action) dom.start.innerHTML = `${action} <span>ENTER</span>`;
}

function announce(text, seconds = .75, point = false) {
  dom.announcement.textContent = text;
  dom.announcement.className = `live-announcement visible${point ? ' point' : ''}`;
  game.announceUntil = performance.now() + seconds * 1000;
}

function material(color, roughness = .8, metalness = 0) {
  return new THREE.MeshStandardMaterial({color, roughness, metalness});
}
function box(parent, size, position, mat, shadow = true) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(...size), mat);
  mesh.position.set(...position); mesh.receiveShadow = shadow; mesh.castShadow = shadow;
  parent.add(mesh); return mesh;
}
function cylinder(parent, radius, length, position, mat, radial = 14) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, length, radial), mat);
  m.position.set(...position);m.castShadow = true;m.receiveShadow = true;parent.add(m);return m;
}
function lineBetween(parent, a, b, radius, mat) {
  const delta = new THREE.Vector3().subVectors(b, a);
  const m = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, delta.length(), 10), mat);
  m.position.copy(a).add(b).multiplyScalar(.5);
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0), delta.normalize());
  m.castShadow=true;parent.add(m);return m;
}
function canvasTexture(draw, width = 1024, height = 256) {
  const c = document.createElement('canvas');c.width=width;c.height=height;
  draw(c.getContext('2d'),width,height);
  const texture = new THREE.CanvasTexture(c);texture.colorSpace=THREE.SRGBColorSpace;
  texture.anisotropy=renderer.capabilities.getMaxAnisotropy();return texture;
}
function stageLabel(parent, text, width, height, y, z, opacity = .5) {
  const texture=canvasTexture((ctx,w,h)=>{ctx.clearRect(0,0,w,h);ctx.fillStyle='#d4d5b5';ctx.textAlign='center';ctx.textBaseline='middle';ctx.font='44px Georgia';ctx.fillText(text,w/2,h/2);});
  const m=new THREE.Mesh(new THREE.PlaneGeometry(width,height),new THREE.MeshBasicMaterial({map:texture,transparent:true,opacity,depthWrite:false}));
  m.rotation.x=-Math.PI/2;m.position.set(0,y,z);parent.add(m);return m;
}
function makePiste() {
  const g=new THREE.Group(), edge=material(0x6e7955,.65,.22), dark=material(0x2c3b25), border=material(0x8b9670,.55,.25);
  box(g,[14.7,.16,2.28],[0,0.01,0],dark);
  box(g,[14.4,.13,2.04],[0,.08,0],edge);
  const texture=canvasTexture((ctx,w,h)=>{ctx.fillStyle='#818d68';ctx.fillRect(0,0,w,h);for(let y=0;y<h;y+=4){ctx.strokeStyle=y%8?'#79845e':'#8c9673';ctx.lineWidth=.5;ctx.beginPath();ctx.moveTo(0,y);ctx.lineTo(w,y);ctx.stroke();}ctx.fillStyle='#79845e';ctx.fillRect(0,0,170,h);ctx.fillRect(w-170,0,170,h);});
  const top=new THREE.Mesh(new THREE.PlaneGeometry(14.1,1.83),new THREE.MeshStandardMaterial({map:texture,roughness:.83,metalness:.16}));
  top.rotation.x=-Math.PI/2;top.position.y=.151;top.receiveShadow=true;g.add(top);
  [-7.1,7.1].forEach(x=>box(g,[.025,.03,2.04],[x,.16,0],border,false));
  [-.98,.98].forEach(z=>box(g,[14.4,.024,.022],[0,.165,z],border,false));
  [-5,-2,0,2,5].forEach(x=>box(g,[x===0?.025:.018,.004,1.78],[x,.156,0],material(0xd0d5b5),false));
  for(const x of [-6.4,6.4]) {
    for(let j=0;j<10;j++) box(g,[.025,.006,.27],[x+(j-4.5)*.12,.158,0],material(0x505e40),false);
  }
  // Small side marker blocks anchor the scene without adding scenery clutter.
  [-3.9,3.9].forEach(x=>{box(g,[.32,.12,.32],[x,.04,-1.28],dark);box(g,[.19,.025,.13],[x,.115,-1.28],border);});
  stageLabel(g,'O L I V E    /    A T H L E T I C   C L U B',4.1,.45,.16,-.65,.3);
  return g;
}
function makeRing() {
  const g=new THREE.Group();const dark=material(0x2b3c24), apron=material(0x51663c), post=material(0x9a9870,.58,.14), rope=material(0xc7ccb0,.82), trim=material(0x8c9b6d);
  box(g,[7,.25,7],[0,.03,0],dark);box(g,[6.6,.24,6.6],[0,.25,0],apron);box(g,[6.38,.12,6.38],[0,.43,0],material(0x7b8d60));
  const texture=canvasTexture((ctx,w,h)=>{ctx.fillStyle='#7f9068';ctx.fillRect(0,0,w,h);ctx.strokeStyle='#7b8b64';ctx.lineWidth=.4;for(let i=0;i<w;i+=5){ctx.beginPath();ctx.moveTo(i,0);ctx.lineTo(i,h);ctx.stroke();}ctx.fillStyle='#74855d';ctx.fillRect(0,0,w,7);ctx.fillRect(0,h-7,w,7);},1024,1024);
  const canvas=new THREE.Mesh(new THREE.PlaneGeometry(6.25,6.25),new THREE.MeshStandardMaterial({map:texture,roughness:.95}));canvas.rotation.x=-Math.PI/2;canvas.position.y=.496;canvas.receiveShadow=true;g.add(canvas);
  for(const x of [-3.05,3.05])for(const z of [-3.05,3.05]) {
    box(g,[.15,1.77,.15],[x,1.12,z],post);box(g,[.22,.045,.22],[x,2.025,z],trim);
    const pad=box(g,[.22,.75,.24],[x,1.55,z],material(x<0?0xced0b7:0x455b35));pad.rotation.y=Math.atan2(x,z);
  }
  for(const height of [.96,1.31,1.66,1.97]) {
    // The front ropes are slightly translucent so both athletes remain readable.
    const front=rope.clone();front.transparent=true;front.opacity=.58;
    lineBetween(g,new THREE.Vector3(-3.04,height,3.04),new THREE.Vector3(3.04,height,3.04),.018,front);
    lineBetween(g,new THREE.Vector3(-3.04,height,-3.04),new THREE.Vector3(3.04,height,-3.04),.02,rope);
    for(const x of [-3.04,3.04])lineBetween(g,new THREE.Vector3(x,height,-3.04),new THREE.Vector3(x,height,3.04),.02,rope);
  }
  for(const z of [-3.04,3.04])for(const x of [-1.5,1.5])box(g,[.055,1.03,.035],[x,1.45,z],trim);
  for(let i=0;i<3;i++)box(g,[1,.14,1.05-i*.2],[-2.1,.07+i*.13,3.55-i*.15],dark);
  stageLabel(g,'O L I V E',2.8,.8,.502,.08,.34);
  stageLabel(g,'A   L I T T L E   T E N S I O N',3.4,.27,.503,2.22,.45);
  return g;
}
function disposeStage(g) {
  if(!g)return;const materials=new Set(),geometries=new Set(),textures=new Set();
  g.traverse(o=>{if(o.geometry)geometries.add(o.geometry);for(const m of o.material?(Array.isArray(o.material)?o.material:[o.material]):[]){materials.add(m);if(m.map)textures.add(m.map);}});
  geometries.forEach(x=>x.dispose());textures.forEach(x=>x.dispose());materials.forEach(x=>x.dispose());g.removeFromParent();
}

async function loadGLB(url) {
  if(!cache.has(url))cache.set(url,loader.loadAsync(url).catch(e=>{cache.delete(url);throw e;}));
  return cache.get(url);
}
const BONE_NAMES = {
  leftUpperArm: [/left.*upperarm/i,/leftarm$/i,/upperarm[._ -]?l$/i,/^l[._ -]?upperarm/i],
  rightUpperArm: [/right.*upperarm/i,/rightarm$/i,/upperarm[._ -]?r$/i,/^r[._ -]?upperarm/i],
  leftForearm: [/left.*forearm/i,/left.*lowerarm/i,/(forearm|lowerarm)[._ -]?l$/i],
  rightForearm: [/right.*forearm/i,/right.*lowerarm/i,/(forearm|lowerarm)[._ -]?r$/i],
  rightHand: [/righthand$/i,/hand[._ -]?r$/i,/^r[._ -]?hand$/i],
  leftThigh: [/leftupleg/i,/left.*thigh/i,/thigh[._ -]?l$/i,/upperleg[._ -]?l$/i],
  rightThigh: [/rightupleg/i,/right.*thigh/i,/thigh[._ -]?r$/i,/upperleg[._ -]?r$/i],
  leftShin: [/leftleg$/i,/left.*(shin|calf|lowerleg)/i,/(shin|calf|lowerleg)[._ -]?l$/i],
  rightShin: [/rightleg$/i,/right.*(shin|calf|lowerleg)/i,/(shin|calf|lowerleg)[._ -]?r$/i],
  spine: [/spine0?1$/i,/spine$/i,/chest$/i], head:[/head$/i],
};
const CLIP_NAMES = {idle:/idle|ready|stance|guard|待机/i,walk:/walk|run|step|move|行走/i,attack:/attack|punch|jab|cross|lunge|slash|strike|Punch|攻击/i,guard:/block|parry|defen|guard|Guard/i,dodge:/dodge|evade|duck|slip|Dodge/i,hit:/hit|react|hurt|stagger|受击/i,victory:/victory|win|celebrat|胜利/i};
function createActor(source, config, side) {
  const group=new THREE.Group(), visual=new THREE.Group(), model=cloneSkeleton(source.scene);
  group.add(visual);visual.add(model);visual.rotation.y=config.forwardYaw||0;
  group.rotation.y=side===0?Math.PI/2:-Math.PI/2;
  model.updateMatrixWorld(true);
  const bounds=new THREE.Box3().setFromObject(model),size=bounds.getSize(new THREE.Vector3());
  if(!Number.isFinite(size.y)||size.y<.001)throw new Error('The character model has no geometry.');
  const scale=(config.height||1.85)/size.y;
  model.scale.multiplyScalar(scale);
  bounds.setFromObject(model);const center=bounds.getCenter(new THREE.Vector3());
  model.position.x-=center.x;model.position.y-=bounds.min.y;model.position.z-=center.z;
  const bones=[],meshes=[];
  model.traverse(o=>{if(o.isBone)bones.push(o);if(o.isMesh){meshes.push(o);o.castShadow=true;o.receiveShadow=true;o.frustumCulled=false;o.material=Array.isArray(o.material)?o.material.map(m=>m.clone()):o.material.clone();for(const m of Array.isArray(o.material)?o.material:[o.material]){if('envMapIntensity'in m)m.envMapIntensity=.65;}}});
  if(!meshes.length)throw new Error('The character model has no mesh.');
  const mapped={};for(const [key,patterns]of Object.entries(BONE_NAMES))mapped[key]=bones.find(b=>patterns.some(p=>p.test(b.name.replace(/^mixamorig[:_]?/i,''))));
  if(config.boneAliases)for(const[key,name]of Object.entries(config.boneAliases))mapped[key]=model.getObjectByName(name);
  const rest=new Map(bones.map(b=>[b,b.quaternion.clone()]));
  const clips=source.animations||[],mixer=clips.length?new THREE.AnimationMixer(model):null,actions={};
  if(mixer)for(const[key,pattern]of Object.entries(CLIP_NAMES)){const override=config.animationAliases?.[key];const clip=clips.find(c=>override?c.name===override:pattern.test(c.name));if(clip)actions[key]=mixer.clipAction(clip);}
  const actor={group,visual,model,config,side,bones,mapped,rest,mixer,actions,currentAction:null,x:0,velocity:0,hp:100,score:0,stamina:100,guard:false,guardSince:0,action:null,cooldown:0,stun:0,moving:0,sword:null,swordAttached:false};
  actor.hasRig=Boolean(mapped.leftUpperArm&&mapped.rightUpperArm);
  actor.hasClips=Object.keys(actions).length>0;
  actorGroup.add(group);setClip(actor,'idle');return actor;
}
function makeSabre(source, config) {
  const pivot=new THREE.Group(), obj=cloneSkeleton(source.scene);pivot.add(obj);
  let b=new THREE.Box3().setFromObject(obj),s=b.getSize(new THREE.Vector3());
  if(Math.max(s.x,s.y,s.z)<.0001)throw new Error('The sabre model has invalid dimensions.');
  if(config.prepared){obj.traverse(o=>{if(o.isMesh){o.castShadow=true;o.receiveShadow=true;}});return pivot;}
  if(config.rotation)obj.rotation.set(...config.rotation);
  else if(s.x>s.y&&s.x>s.z)obj.rotation.y=-Math.PI/2;
  else if(s.y>s.z)obj.rotation.x=Math.PI/2;
  obj.updateMatrixWorld(true);b.setFromObject(obj);s=b.getSize(new THREE.Vector3());
  obj.scale.multiplyScalar(config.length/Math.max(s.x,s.y,s.z));
  obj.updateMatrixWorld(true);b.setFromObject(obj);const center=b.getCenter(new THREE.Vector3());
  obj.position.x-=center.x;obj.position.y-=center.y;obj.position.z-=b.min.z+.14;
  if(config.gripPosition)obj.position.sub(new THREE.Vector3(...config.gripPosition));
  obj.traverse(o=>{if(o.isMesh){o.castShadow=true;o.receiveShadow=true;}});return pivot;
}
function attachSabre(actor, source) {
  actor.sword=makeSabre(source,ASSETS.sabre);actor.group.add(actor.sword);
  const socket=actor.config.weaponSocket||{};
  actor.swordSocketQ=new THREE.Quaternion();
  if(socket.quaternion)actor.swordSocketQ.fromArray(socket.quaternion).normalize();
  else if(socket.rotation)actor.swordSocketQ.setFromEuler(new THREE.Euler(...socket.rotation));
  actor.swordAttached=Boolean(actor.mapped.rightHand||(socket.position&&!socket.followHand));
  actor.sword.visible=actor.swordAttached;
}
function setClip(actor,name,oneShot=false) {
  if(!actor.mixer)return;
  const action=actor.actions[name]||((name==='guard'||name==='walk')?actor.actions.idle:null);
  if(!action||actor.currentAction===action)return;
  const old=actor.currentAction;
  action.reset();action.enabled=true;action.setEffectiveWeight(1);
  const timing=C[game.mode],duration=name==='attack'?timing.windup+timing.active+timing.recovery:name==='dodge'?.42:name==='hit'?.4:null;
  action.setEffectiveTimeScale(duration?action.getClip().duration/duration:1);
  action.clampWhenFinished=oneShot;action.setLoop(oneShot?THREE.LoopOnce:THREE.LoopRepeat,oneShot?1:Infinity);action.play();
  if(old)old.crossFadeTo(action,.12,false);actor.currentAction=action;
}
function retireActors() {
  for(const a of game.actors){a.mixer?.stopAllAction();a.group.removeFromParent();a.model.traverse(o=>{if(o.isMesh)for(const m of Array.isArray(o.material)?o.material:[o.material])m.dispose();});}
  game.actors=[];
}
async function chooseMode(mode) {
  if(!C[mode])return;
  const id=++game.loadId;clearInput();game.mode=mode;game.t=0;game.roundPause=0;phase('loading');retireActors();clearEffects();
  dom.retry.hidden=true;dom.capability.hidden=true;dom.loadTrack.hidden=false;dom.progress.style.transform='scaleX(0)';dom.announcement.classList.remove('visible');
  const c=C[mode];game.remaining=c.duration;dom.app.dataset.mode=mode;$('mode-title').innerHTML=c.title;$('mode-description').innerHTML=c.description;document.querySelector('#intro-copy .section-kicker').textContent=c.kicker;$('stage-caption').textContent=c.caption;$('attack-key-label').textContent=c.attack;$('touch-attack-label').textContent=c.attack;$('rules-copy').textContent=c.rules;$('discipline').textContent=mode==='fencing'?'SABRE / FIRST TO 5':'BOXING / 120 SECONDS';
  document.querySelectorAll('[data-mode]').forEach(b=>{const chosen=b.dataset.mode===mode;b.classList.toggle('selected',chosen);b.setAttribute('aria-pressed',String(chosen));});
  const [playerKit, rivalKit] = c.kitNames;
  $('player-kit').textContent = playerKit.toUpperCase();
  $('rival-kit').textContent = rivalKit.toUpperCase();
  $('kit-help').textContent = `You wear ${playerKit} on the left. Your rival wears ${rivalKit}.`;
  document.querySelectorAll('.health-track').forEach(e=>e.classList.toggle('empty',mode==='fencing'));
  disposeStage(stageGroup);stageGroup=mode==='fencing'?makePiste():makeRing();scene.add(stageGroup);
  overlay('PREPARING THE SCENE','Lacing up.','Loading the athletes and their equipment.');
  const entries=[ASSETS[mode].ivory,ASSETS[mode].olive,...(mode==='fencing'?[ASSETS.sabre]:[])];let done=0;
  try {
    const loaded=await Promise.all(entries.map(async item=>{const gltf=await loadGLB(item.url);if(id===game.loadId)dom.progress.style.transform=`scaleX(${++done/entries.length})`;return gltf;}));
    if(id!==game.loadId)return;
    game.actors=[];
    game.actors.push(createActor(loaded[0],entries[0],0));
    game.actors.push(createActor(loaded[1],entries[1],1));
    if(mode==='fencing')game.actors.forEach(a=>attachSabre(a,loaded[2]));
    resetActors(true);updateHUD();dom.loadTrack.hidden=true;phase('ready');
    const rigMissing=game.actors.some(a=>!a.hasRig&&!a.hasClips),swordMissing=mode==='fencing'&&game.actors.some(a=>!a.swordAttached);
    dom.capability.hidden=!(rigMissing||swordMissing);
    dom.capability.textContent=[rigMissing?'This model has limited animation.':'',swordMissing?'The sabre could not be attached.':''].filter(Boolean).join(' ');
    overlay('MAKE YOUR MOVE',mode==='fencing'?'On the piste.':'In the ring.',mode==='fencing'?'First to five touches. Move into range and time your parry.':'A two-minute round. Find an opening and land a clean punch.','Start match');
  } catch(error) {
    if(id!==game.loadId)return;retireActors();phase('error');dom.loadTrack.hidden=true;dom.retry.hidden=false;
    overlay('WAITING FOR CHARACTERS','Still getting ready.','The athletes could not load. Try again to enter the arena.');
    console.warn('[OLIVE] Real GLB assets unavailable. No placeholder characters were created.',error);
  }
}

function resetActors(full=false) {
  const c=C[game.mode];
  game.actors.forEach((a,i)=>{a.x=(i===0?-1:1)*c.start;a.velocity=0;a.group.position.set(a.x,c.floor,0);a.action=null;a.guard=false;a.guardSince=game.t;a.cooldown=.2;a.stun=0;a.stamina=100;a.moving=0;if(full){a.hp=100;a.score=0;}setClip(a,'idle');});
  game.aiNext=game.t+.45;game.aiMove=0;game.aiGuardUntil=0;game.roundPause=0;
}
function startMatch() {
  if(['loading','error'].includes(game.phase)||game.actors.length!==2)return;
  clearInput();game.t=0;game.remaining=C[game.mode].duration;game.countdown=3;game.lastCountdown=null;game.winner=null;game.playerCombo=0;game.aiCombo=0;resetActors(true);phase('countdown');dom.overlay.hidden=true;updateHUD();
}
function pauseMatch() {
  if(game.phase==='paused'){phase(game.resumePhase||'playing');dom.overlay.hidden=true;clearInput();return;}
  if(!['playing','countdown'].includes(game.phase))return;
  game.resumePhase=game.phase;phase('paused');clearInput();overlay('TAKE A BREATH','Take a breath.','Return to the match when you are ready.','Resume match');
}
function finish(winner,reason) {
  game.winner=winner;phase('finished');clearInput();dom.range.hidden=true;
  const result=winner===0?'The match is yours.':winner===1?'Another round?':'A draw.';
  if(winner!==null)setClip(game.actors[winner],'victory',true);
  overlay('A LITTLE TENSION',result,reason,'Play again');
  $('round-label').textContent=winner===0?'You win':winner===1?'Rival wins':'Draw';
}
function attack(a) {
  if(game.phase!=='playing'||game.roundPause||a.action||a.cooldown>0||a.stun>0)return;
  if(a.stamina<18){if(a.side===0)announce('Recover stamina');return;}
  const c=C[game.mode];a.stamina-=c.attackCost;a.guard=false;a.action={type:'attack',t:0,hit:false,combo:(a.side===0?game.playerCombo++:game.aiCombo++)%2};setClip(a,'attack',true);
}
function dodge(a) {
  if(game.phase!=='playing'||game.roundPause||a.action||a.cooldown>0||a.stun>0||a.stamina<C[game.mode].dodgeCost)return;
  a.stamina-=C[game.mode].dodgeCost;a.guard=false;a.action={type:'dodge',t:0,direction:a.side===0?(input.left?-1:input.right?1:-1):1};setClip(a,'dodge',true);
}
function ai() {
  const [p,a]=game.actors,c=C[game.mode],gap=a.x-p.x;
  if(game.t<game.aiNext)return;
  game.aiNext=game.t+.15+Math.random()*.17;
  const opponentAttacking=p.action?.type==='attack'&&p.action.t<c.windup;
  if(opponentAttacking&&gap<c.reach+.26&&Math.random()<.62){
    if(Math.random()<.3&&a.stamina>c.dodgeCost)dodge(a);else game.aiGuardUntil=game.t+.24+Math.random()*.22;
    game.aiMove=1;return;
  }
  const desired=c.reach-(game.mode==='boxing'?.15:.2);
  game.aiMove=gap>desired+.18?-1:gap<desired-.25?1:0;
  if(a.stamina<28){game.aiMove=1;game.aiGuardUntil=0;return;}
  if(gap<c.reach-.04&&gap>.88&&!a.action&&Math.random()<.57)attack(a);
  else if(Math.random()<.12)game.aiGuardUntil=game.t+.3;
}
function setGuard(a,wanted,dt) {
  const can= wanted&&!a.action&&a.stun<=0&&a.cooldown<=0&&a.stamina>7;
  if(can&&!a.guard)a.guardSince=game.t;
  a.guard=Boolean(can);
  if(a.guard){a.stamina=Math.max(0,a.stamina-dt*20);if(a.stamina<=7){a.guard=false;a.cooldown=.42;if(a.side===0)announce('Guard lowered');}}
  else if(!a.action)a.stamina=Math.min(100,a.stamina+dt*20);
}
function stepActor(a,direction,dt) {
  const c=C[game.mode];a.cooldown=Math.max(0,a.cooldown-dt);a.stun=Math.max(0,a.stun-dt);
  if(a.action){a.action.t+=dt;const ac=a.action;
    if(ac.type==='dodge'){direction=ac.direction*2.7;if(ac.t>.42){a.action=null;a.cooldown=.17;}}
    else {direction=ac.t<c.windup?(a.side===0?1:-1)*(game.mode==='fencing'?.65:.14):0;if(ac.t>c.windup+c.active+c.recovery){a.action=null;a.cooldown=.12;}}
  }
  if(a.stun>0)direction=0;
  const speed=c.speed*(a.guard?.42:1);
  a.velocity=damp(a.velocity,direction*speed,14,dt);a.x=clamp(a.x+a.velocity*dt,-c.bound,c.bound);a.moving=damp(a.moving,Math.min(1,Math.abs(a.velocity)),10,dt);
}
function resolveAttack(a,b) {
  const ac=a.action,c=C[game.mode];if(!ac||ac.type!=='attack'||ac.hit||ac.t<c.windup)return null;
  ac.hit=true;const gap=Math.abs(a.x-b.x);
  if(gap>c.reach||gap<c.minGap-.08){if(a.side===0)announce('Just out of reach',.55);return null;}
  if(b.action?.type==='dodge'&&b.action.t>.045&&b.action.t<.34){if(b.side===0)announce('Evaded');return null;}
  if(b.guard){const perfect=game.t-b.guardSince<.23;b.stamina=Math.max(0,b.stamina-(perfect?3:16));a.stun=perfect?.25:0;impact(b,true);if(b.side===0||a.side===0)announce(perfect?'Perfect block':'Blocked',.55);if(game.mode==='boxing'&&!perfect)b.hp=Math.max(0,b.hp-2);return null;}
  return {a,b,started:game.t-ac.t,damage:ac.combo===1?16:12};
}
function applyHit(hit) {
  const {a,b,damage}=hit;impact(b,false);game.shake=reduceMotion?0:.045;
  b.stun=.26;b.guard=false;setClip(b,'hit',true);
  if(game.mode==='fencing') {
    a.score++;announce(a.side===0?'Touch scored':'Rival scores',1.1,true);
    if(a.score>=C.fencing.scoreTo){finish(a.side,'Five touches decide the match.');return;}
    game.roundPause=1.3;clearInput();
  } else {
    b.hp=Math.max(0,b.hp-damage);a.score++;announce(a.side===0?'Clean hit':'Keep your guard up',.55);
    b.x=clamp(b.x+(b.side===0?-.1:.1),-C.boxing.bound,C.boxing.bound);
    if(b.hp<=0)finish(a.side,'The round ends when one boxer runs out of health.');
  }
}
function tickGame(dt) {
  if(game.phase==='countdown'){
    game.countdown-=dt;const n=Math.ceil(game.countdown);
    if(n!==game.lastCountdown&&n>0){announce(String(n),.65,true);game.lastCountdown=n;}
    if(game.countdown<=0){phase('playing');announce('Play',.7);}
    return;
  }
  if(game.phase!=='playing')return;
  game.t+=dt;game.remaining=Math.max(0,game.remaining-dt);
  if(game.remaining<=0){const [p,a]=game.actors;const pv=game.mode==='boxing'?p.hp:p.score,av=game.mode==='boxing'?a.hp:a.score;finish(pv===av?null:pv>av?0:1,'Time is up.');return;}
  if(game.roundPause>0){game.roundPause-=dt;if(game.roundPause<=0)resetActors();return;}
  const [p,a]=game.actors;ai();setGuard(p,input.guard,dt);setGuard(a,game.t<game.aiGuardUntil,dt);
  stepActor(p,(input.right?1:0)-(input.left?1:0),dt);stepActor(a,game.aiMove,dt);
  const min=C[game.mode].minGap;if(a.x-p.x<min){const mid=(p.x+a.x)/2;p.x=clamp(mid-min/2,-C[game.mode].bound,C[game.mode].bound-min);a.x=p.x+min;}
  const hits=[resolveAttack(p,a),resolveAttack(a,p)].filter(Boolean).sort((x,y)=>x.started-y.started);
  if(game.mode==='fencing'){if(hits.length)applyHit(hits[0]);}else for(const hit of hits){if(game.phase==='playing')applyHit(hit);}
}

function rotateBone(a,key,x=0,y=0,z=0) {
  const b=a.mapped[key];if(!b)return;
  const original=a.rest.get(b);if(!original)return;
  b.quaternion.copy(original).multiply(q1.setFromEuler(new THREE.Euler(x,y,z)));
}
function poseActor(a,dt) {
  const c=C[game.mode],ac=a.action;const active=['playing','countdown'].includes(game.phase)&&!game.roundPause;
  a.group.position.x=a.x;a.group.position.y=c.floor;
  const desiredClip=game.phase==='finished'&&game.winner===a.side?'victory':ac?.type==='attack'?'attack':ac?.type==='dodge'?'dodge':a.stun>0?'hit':a.guard?'guard':a.moving>.15?'walk':'idle';
  setClip(a,desiredClip,['attack','dodge','hit'].includes(desiredClip));if(game.phase!=='paused')a.mixer?.update(dt);
  // Bone edits are made only when no matching authored animation is available.
  // Non-rigged GLBs remain intact: no invented limbs or vertex deformation.
  if(a.hasRig&&!a.actions[desiredClip]&&a.config.proceduralPose!==false) {
    const walk=Math.sin(game.t*10+a.side)*a.moving*(active?1:0), boxing=game.mode==='boxing';
    const swing=ac?.type==='attack'?Math.sin(clamp(ac.t/(c.windup+c.active),0,1)*Math.PI):0;
    const duck=ac?.type==='dodge'?Math.sin(clamp(ac.t/.42,0,1)*Math.PI):0;
    if(boxing){
      rotateBone(a,'leftUpperArm',-.55-swing*.62,0,.66);rotateBone(a,'rightUpperArm',-.65-swing*.3,0,-.66);
      rotateBone(a,'leftForearm',-1.25+swing*1.15);rotateBone(a,'rightForearm',-1.3+swing*.65);
    }else{
      rotateBone(a,'rightUpperArm',-.85-swing*.5,0,-.28);rotateBone(a,'rightForearm',-.75+swing*.7);
      rotateBone(a,'leftUpperArm',.1,0,.3);rotateBone(a,'leftForearm',-.5);
    }
    rotateBone(a,'leftThigh',walk*.28+.08);rotateBone(a,'rightThigh',-walk*.28-.08);
    rotateBone(a,'leftShin',Math.max(0,-walk)*.25+.1);rotateBone(a,'rightShin',Math.max(0,walk)*.25+.1);
    rotateBone(a,'spine',duck*.24,0,Math.sin(game.t*1.9)*.007);a.visual.position.y=-duck*.15;
  }else a.visual.position.y=0;
  if(a.sword&&a.swordAttached){
    a.group.updateMatrixWorld(true);
    const hand=a.mapped.rightHand,socket=a.config.weaponSocket||{};
    if(hand){
      hand.getWorldPosition(v1);hand.getWorldQuaternion(swordWorldQ);
      if(socket.position){v2.set(...socket.position).applyQuaternion(swordWorldQ);v1.add(v2);}
      a.group.worldToLocal(v1);a.sword.position.copy(v1);
      a.group.getWorldQuaternion(swordGroupQ);
      a.sword.quaternion.copy(swordGroupQ.invert().multiply(swordWorldQ)).multiply(a.swordSocketQ);
    }else{a.sword.position.set(...socket.position);a.sword.quaternion.copy(a.swordSocketQ);}
  }
}
function impact(actor,blocked) {
  const pos=new THREE.Vector3(actor.x,C[game.mode].floor+1.2,0);
  const mat=new THREE.MeshBasicMaterial({color:blocked?0xa4b38b:0xe2ddb1,transparent:true,opacity:.7,depthWrite:false});
  const ring=new THREE.Mesh(new THREE.TorusGeometry(blocked?.13:.07,.006,4,24),mat);ring.position.copy(pos);ring.rotation.y=Math.PI/2;scene.add(ring);effects.push({mesh:ring,life:0,duration:.32});
}
function clearEffects(){for(const fx of effects){fx.mesh.removeFromParent();fx.mesh.geometry.dispose();fx.mesh.material.dispose();}effects.length=0;}
function tickEffects(dt){for(let i=effects.length-1;i>=0;i--){const e=effects[i];e.life+=dt;const t=e.life/e.duration;e.mesh.scale.setScalar(1+t*2);e.mesh.material.opacity=(1-t)*.65;if(t>=1){e.mesh.removeFromParent();e.mesh.geometry.dispose();e.mesh.material.dispose();effects.splice(i,1);}}}
function textIfChanged(el,value){if(el.textContent!==value)el.textContent=value;}
function updateHUD() {
  const [p,a]=game.actors;const sec=Math.ceil(game.remaining);textIfChanged(dom.clock,`${String(Math.floor(sec/60)).padStart(2,'0')}:${String(sec%60).padStart(2,'0')}`);
  const score=x=>game.mode==='boxing'?String(Math.ceil(x?.hp??100)).padStart(2,'0'):String(x?.score??0).padStart(2,'0');
  textIfChanged(dom.playerScore,score(p));textIfChanged(dom.opponentScore,score(a));
  dom.playerHealth.style.transform=`scaleX(${(p?.hp??100)/100})`;dom.opponentHealth.style.transform=`scaleX(${(a?.hp??100)/100})`;
  if(!p||!a)return;
  const c=C[game.mode],gap=Math.abs(p.x-a.x),range=clamp((gap-.7)/3,0,1),width=dom.rangeMarker.parentElement.clientWidth;
  dom.rangeMarker.style.left=`${range*(width-2)}px`;textIfChanged(dom.rangeLabel,gap>c.reach?'Out of range':p.stamina<20?'Recover stamina':'In range');
  textIfChanged($('round-label'),game.phase==='finished'?$('round-label').textContent:game.mode==='boxing'?'Health remaining':'First to five');
}
function updateCamera(dt) {
  const c=C[game.mode],mobile=innerWidth<761, [p,a]=game.actors;
  const mid=p&&a?(p.x+a.x)/2:0,gap=p&&a?Math.abs(p.x-a.x):3;
  game.orbit=damp(game.orbit,game.orbitGoal,6,dt);game.shake=damp(game.shake,0,12,dt);
  const preset=game.cameraPreset===1?(game.mode==='boxing'?[.7,4.2,10.7]:[.5,3.3,12.8]):c.camera;
  const angle=game.orbit+(reduceMotion?0:Math.sin(performance.now()*.00008)*.018);
  let x=preset[0],y=preset[1],z=preset[2];
  if(mobile){x=game.mode==='boxing'?3.7:.8;y=game.mode==='boxing'?5.5:4.4;z=game.mode==='boxing'?12.8:13.8;}
  if(game.phase==='playing'||game.phase==='countdown'){x+=mid*.5;z+=Math.max(0,gap-4)*.8;}
  const rx=x*Math.cos(angle)+z*Math.sin(angle),rz=z*Math.cos(angle)-x*Math.sin(angle);
  v1.set(rx,y,rz);camera.position.lerp(v1,1-Math.exp(-dt*4));
  const targetX=(game.phase==='playing'?mid*.45:0)+(Math.random()-.5)*game.shake;
  camera.lookAt(targetX,c.floor+.7,0);
}
function clearInput(){input.left=false;input.right=false;input.guard=false;document.querySelectorAll('[data-input]').forEach(b=>b.classList.remove('active'));}
function bindInput() {
  const keyMap={KeyA:'left',ArrowLeft:'left',KeyD:'right',ArrowRight:'right',KeyK:'guard'};
  addEventListener('keydown',e=>{
    if(e.target instanceof HTMLInputElement||e.target instanceof HTMLTextAreaElement||e.metaKey||e.ctrlKey||e.altKey)return;
    if(['Space','ArrowLeft','ArrowRight'].includes(e.code))e.preventDefault();
    if(keyMap[e.code])input[keyMap[e.code]]=true;
    if(e.repeat)return;
    if(e.code==='KeyJ'&&game.actors[0])attack(game.actors[0]);
    if(e.code==='Space'&&game.actors[0])dodge(game.actors[0]);
    if(e.code==='KeyP'||e.code==='Escape')pauseMatch();
    if(e.code==='Enter'){if(game.phase==='paused')pauseMatch();else if(['ready','finished'].includes(game.phase))startMatch();}
  });
  addEventListener('keyup',e=>{if(keyMap[e.code])input[keyMap[e.code]]=false;});
  addEventListener('blur',()=>{clearInput();if(['playing','countdown'].includes(game.phase))pauseMatch();});
  document.addEventListener('visibilitychange',()=>{if(document.hidden&&['playing','countdown'].includes(game.phase))pauseMatch();});
  document.querySelectorAll('[data-input]').forEach(button=>{
    const name=button.dataset.input;
    const release=e=>{if(e)e.preventDefault();if(name in input)input[name]=false;button.classList.remove('active');};
    button.addEventListener('pointerdown',e=>{e.preventDefault();button.setPointerCapture(e.pointerId);button.classList.add('active');if(name in input)input[name]=true;if(name==='attack'&&game.actors[0])attack(game.actors[0]);if(name==='dodge'&&game.actors[0])dodge(game.actors[0]);});
    button.addEventListener('pointerup',release);button.addEventListener('pointercancel',release);button.addEventListener('lostpointercapture',release);button.addEventListener('contextmenu',e=>e.preventDefault());
  });
  dom.start.addEventListener('click',()=>game.phase==='paused'?pauseMatch():startMatch());
  dom.retry.addEventListener('click',()=>chooseMode(game.mode));dom.restart.addEventListener('click',startMatch);dom.pause.addEventListener('click',pauseMatch);
  document.querySelectorAll('[data-mode]').forEach(b=>b.addEventListener('click',()=>{if(b.dataset.mode!==game.mode)chooseMode(b.dataset.mode);}));
  $('camera-button').addEventListener('click',()=>{game.cameraPreset=(game.cameraPreset+1)%2;game.orbitGoal=0;});
  const help=open=>{dom.help.hidden=!open;dom.helpButton.setAttribute('aria-expanded',String(open));if(open&&['playing','countdown'].includes(game.phase))pauseMatch();};
  dom.helpButton.addEventListener('click',()=>help(dom.help.hidden));$('help-close').addEventListener('click',()=>help(false));
  dom.stage.addEventListener('pointerdown',e=>{pointer={id:e.pointerId,x:e.clientX,orbit:game.orbitGoal};dom.stage.setPointerCapture(e.pointerId);});
  dom.stage.addEventListener('pointermove',e=>{if(pointer?.id===e.pointerId)game.orbitGoal=clamp(pointer.orbit+(e.clientX-pointer.x)*.0012,-.25,.25);});
  dom.stage.addEventListener('pointerup',()=>{pointer=null;});dom.stage.addEventListener('pointercancel',()=>{pointer=null;});
}
function resize() {
  const w=dom.stage.clientWidth,h=dom.stage.clientHeight;renderer.setSize(w,h,false);camera.aspect=w/h;camera.updateProjectionMatrix();
}
function setup() {
  renderer=new THREE.WebGLRenderer({antialias:true,powerPreference:'high-performance'});renderer.setPixelRatio(Math.min(devicePixelRatio,innerWidth<761?1.75:2));
  renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFSoftShadowMap;renderer.outputColorSpace=THREE.SRGBColorSpace;renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=.86;dom.stage.appendChild(renderer.domElement);
  renderer.domElement.setAttribute('aria-hidden','true');scene=new THREE.Scene();scene.background=new THREE.Color(0x192412);scene.fog=new THREE.Fog(0x192412,16,44);scene.environmentIntensity=.6;
  camera=new THREE.PerspectiveCamera(36,1,.05,120);camera.position.set(...C.fencing.camera);actorGroup=new THREE.Group();scene.add(actorGroup);
  scene.add(new THREE.HemisphereLight(0xe7e6cc,0x354028,.95));
  const key=new THREE.DirectionalLight(0xfff1cc,2.1);key.position.set(-4,10,6);key.castShadow=true;key.shadow.mapSize.set(2048,2048);Object.assign(key.shadow.camera,{left:-10,right:10,top:9,bottom:-9,near:.1,far:30});key.shadow.normalBias=.025;key.shadow.bias=-.00015;scene.add(key);
  const rim=new THREE.DirectionalLight(0xb5c895,.8);rim.position.set(3,5,-7);scene.add(rim);
  const fill=new THREE.DirectionalLight(0xe9e7d2,.45);fill.position.set(5,3,7);scene.add(fill);
  const ground=new THREE.Mesh(new THREE.PlaneGeometry(200,200),material(0x28371f,.96));ground.rotation.x=-Math.PI/2;ground.position.y=-.11;ground.receiveShadow=true;scene.add(ground);
  const pmrem=new THREE.PMREMGenerator(renderer);const room=new RoomEnvironment();environment=pmrem.fromScene(room,.04).texture;scene.environment=environment;room.dispose();pmrem.dispose();
  const draco=new DRACOLoader();draco.setDecoderPath('./vendor/three/examples/jsm/libs/draco/gltf/');
  const ktx=new KTX2Loader();ktx.setTranscoderPath('./vendor/three/examples/jsm/libs/basis/');ktx.detectSupport(renderer);
  loader=new GLTFLoader();loader.setDRACOLoader(draco);loader.setKTX2Loader(ktx);loader.setMeshoptDecoder(MeshoptDecoder);
  bindInput();resizeObserver=new ResizeObserver(resize);resizeObserver.observe(dom.stage);resize();clock=new THREE.Clock();
  renderer.setAnimationLoop(()=>{const dt=Math.min(clock.getDelta(),.04);tickGame(dt);game.actors.forEach(a=>poseActor(a,game.phase==='paused'?0:dt));tickEffects(dt);updateCamera(dt);updateHUD();if(performance.now()>game.announceUntil)dom.announcement.classList.remove('visible');renderer.render(scene,camera);});
  chooseMode(new URLSearchParams(location.search).get('mode')==='boxing'?'boxing':'fencing');
  // Read-only integration audit for manual QA. Does not create or replace assets.
  window.OLIVE={getState:()=>({mode:game.mode,phase:game.phase,remaining:game.remaining,actors:game.actors.map(a=>({side:a.side,hp:a.hp,score:a.score,bones:a.bones.length,clips:Object.keys(a.actions),swordAttached:a.swordAttached}))}),reloadAssets:()=>{cache.clear();return chooseMode(game.mode);}};
}
try {setup();}catch(error){phase('error');dom.loadTrack.hidden=true;overlay('SCENE UNAVAILABLE','The arena is unavailable.','Open this page in a browser that supports WebGL 2.');console.error('[OLIVE] Renderer setup failed',error);}
