import * as THREE from './vendor/three.module.js';
import { createWorld } from './world.js';
import { icons, spells } from './icons.js';
import { createMagicFX } from './magic-fx.js';
import { damp, dampAngle, advanceVelocity } from './motion.js';
import { createSocialWorld } from './social-world.js';
import { createMoonSkill } from './moon-skill.js';
import { createScenePost } from './scene-post.js';

const $ = s => document.querySelector(s);
const canvas = $('#world');
document.querySelectorAll('[data-icon]').forEach(el => el.innerHTML = icons[el.dataset.icon] || '');
const modal = $('#modal');
let lastFocused;
let prefs = { sound: false, volume: .35, quality: 'high', sensitivity: 1 };
try { prefs = { ...prefs, ...JSON.parse(localStorage.getItem('small-magic-prefs') || '{}') }; } catch {}
function savePrefs() { try { localStorage.setItem('small-magic-prefs', JSON.stringify(prefs)); } catch {} }
let found = new Set();
try { found = new Set(JSON.parse(localStorage.getItem('small-magic-discovered') || '[]')); } catch {}
let toastTimer;
function toast(message, duration = 3000) {
  $('#toast').textContent = message; $('#toast').classList.add('visible');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => $('#toast').classList.remove('visible'), duration);
}
function updateDiscovery() {
  $('#discovered').textContent = found.size;
  $('#discovery-progress').style.width = `${found.size * 10}%`;
  document.querySelectorAll('.note').forEach(el => {
    const done = found.has(el.dataset.note); el.classList.toggle('complete', done);
    el.querySelector('.note-check').textContent = done ? '✓' : '';
  });
}
updateDiscovery();
const spellButtons = spells.map((s, i) => {
  const b = document.createElement('button'); b.className = `spell-button${i === 0 ? ' active' : ''}`;
  b.style.setProperty('--accent', s.color); b.setAttribute('aria-label', `${s.name} · ${s.key}`);
  b.setAttribute('aria-pressed', String(i === 0)); b.dataset.spell = s.id;
  b.innerHTML = `${icons[s.id]}<span class="spell-key">${s.key}</span><span class="spell-tooltip">${s.name} · ${s.en}</span>`;
  b.addEventListener('click', () => selectSpell(i)); $('#spells').append(b); return b;
});
let selected = 0, mode = 'sandbox', paused = false, firstPerson = false, frozenFor = 0, orbiting = false;
let renderer, scene, camera, world, player, enemy, aimRing, magic, social, hemisphere, sunlight, moon, post;
const keys = new Set(), clock = new THREE.Clock();
const aim = new THREE.Vector3(0, 0, 0), pointer = new THREE.Vector2(0, 0);
let pointerHasMoved = false, casting = false, holdTime = 0, castCooldown = .2, elapsed = 0, worldTime = 0, lastPointerX = 0, lastPointerY = 0, aimHit = true;
let yaw = .23, desiredYaw = .23, pitch = 0, desiredPitch = 0, jumpVelocity = 0, jumpHeight = 0, playerHP = 100, enemyHP = 100;
let playerWins = 0, enemyWins = 0, round = 1, roundOver = false, enemyCooldown = 2, shieldTime = 0, hurtTime = 0;
let castCount = 0, joy = { x: 0, y: 0 }, touchStart;
let castPointerId = null;
let moonInput=null,hitPause=0,moonCameraKick=0,lastMoonImpact=-10,chargeVoice=null,noiseBuffer=null,moonPreviousPhase='idle';
const enemyKnock=new THREE.Vector3();
const effects = [], projectiles = [];
let audio;
let cameraGround = 0, cameraTrauma = 0, dashTime = 0, dashCooldown = 0, activeCastSpell = -1;
const movementVelocity = new THREE.Vector2(), dashDirection = new THREE.Vector2(0,-1), castOrigin = new THREE.Vector3();
const spellReadyTimes = new Array(10).fill(0);
const cameraLook = new THREE.Vector3(), cameraRay = new THREE.Raycaster();
const raycaster = new THREE.Raycaster();
const cameraTarget = new THREE.Vector3(), cameraDesired = new THREE.Vector3();
const WORLD_SPELL = { blast: 'explosion', void: 'singularity' };
const inCity = () => !!social && social.activeId !== 'meadow';
const floorHeight = (x,z) => inCity() ? social.heightAt(x,z) : world.heightAt(x,z);
const settingsQuality = () => {
  if (!renderer) return;
  renderer.setPixelRatio(Math.min(devicePixelRatio, prefs.quality === 'high' ? 1.7 : 1));
  renderer.shadowMap.enabled = prefs.quality === 'high';
  renderer.setSize(innerWidth, innerHeight);
  if(post){post.setQuality(prefs.quality);post.resize(innerWidth,innerHeight,renderer.getPixelRatio());}
};
function selectSpell(index, notify = false) {
  moon?.setEnabled(false);moonInput=null;
  casting = false; holdTime = 0; activeCastSpell = -1;
  selected = (index + 10) % 10; const s = spells[selected];
  castCooldown = spellReadyTimes[selected] - elapsed;
  spellButtons.forEach((b, i) => { b.classList.toggle('active', i === selected); b.setAttribute('aria-pressed', String(i === selected)); });
  $('#spell-name').textContent = s.name; $('#spell-en').textContent = s.en;
  document.documentElement.style.setProperty('--spell', s.color);
  if (aimRing) aimRing.material.color.set(s.color);
  if (player) player.crystal.material.color.set(s.color);
  $('.cast-tip').innerHTML = s.id === 'fire' ? '<span class="mouse-icon"></span>按住蓄力 <span class="dot">·</span> 松开释放火焰 <span class="desktop-tip"><span class="dot">·</span> 数字键 / 滚轮切换</span>' : '<span class="mouse-icon"></span>点击施法 <span class="dot">·</span> 按住持续施法 <span class="desktop-tip"><span class="dot">·</span> 数字键 / 滚轮切换</span>';
  if (notify) toast(`${s.name} · ${s.description}`, 2600);
  tone(350 + index * 45, .045, .05, 'sine');
}
function tone(freq = 400, duration = .15, gain = .12, type = 'sine', end = freq * .55) {
  if (!prefs.sound) return;
  try {
    audio ||= new (window.AudioContext || window.webkitAudioContext)();
    if (audio.state === 'suspended') audio.resume();
    const o = audio.createOscillator(), g = audio.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, audio.currentTime); o.frequency.exponentialRampToValueAtTime(Math.max(end, 20), audio.currentTime + duration);
    g.gain.setValueAtTime(0, audio.currentTime); g.gain.linearRampToValueAtTime(gain * prefs.volume, audio.currentTime + .01); g.gain.exponentialRampToValueAtTime(.0001, audio.currentTime + duration);
    o.connect(g); g.connect(audio.destination); o.start(); o.stop(audio.currentTime + duration);
  } catch {}
}
function syncSound() {
  $('#sound').innerHTML = icons[prefs.sound ? 'sound' : 'muted'];
  $('#sound').setAttribute('aria-label', prefs.sound ? '关闭声音' : '开启声音');
  $('#sound').setAttribute('aria-pressed', String(prefs.sound));
}
syncSound();
function toggleSound() { prefs.sound = !prefs.sound;if(!prefs.sound)stopMoonCharge(); syncSound(); savePrefs(); tone(620, .2, .15); toast(prefs.sound ? '声音已开启 · 听见魔法的回应' : '声音已关闭'); }
$('#sound').addEventListener('click', toggleSound);
function stopMoonCharge(){
  if(!chargeVoice||!audio)return;const voice=chargeVoice;chargeVoice=null;
  try{voice.gain.gain.cancelScheduledValues(audio.currentTime);voice.gain.gain.setTargetAtTime(.0001,audio.currentTime,.025);voice.nodes.forEach(node=>node.stop(audio.currentTime+.12));}catch{}
}
function moonSound(kind,power=0){
  if(kind==='cancel'){stopMoonCharge();return;}
  if(kind!=='charge')stopMoonCharge();
  if(!prefs.sound)return;
  try{
    audio ||= new (window.AudioContext||window.webkitAudioContext)();if(audio.state==='suspended')audio.resume();
    const now=audio.currentTime,volume=prefs.volume;
    if(!noiseBuffer){noiseBuffer=audio.createBuffer(1,audio.sampleRate,audio.sampleRate);const data=noiseBuffer.getChannelData(0);for(let i=0;i<data.length;i++)data[i]=Math.random()*2-1;}
    const oscillator=(freq,end,duration,gain,type='sine',delay=0)=>{
      const o=audio.createOscillator(),g=audio.createGain();o.type=type;o.frequency.setValueAtTime(freq,now+delay);o.frequency.exponentialRampToValueAtTime(end,now+delay+duration);g.gain.setValueAtTime(.0001,now+delay);g.gain.exponentialRampToValueAtTime(Math.max(.0002,gain*volume),now+delay+.008);g.gain.exponentialRampToValueAtTime(.0001,now+delay+duration);o.connect(g);g.connect(audio.destination);o.start(now+delay);o.stop(now+delay+duration+.02);o.onended=()=>{o.disconnect();g.disconnect();};
    };
    const noise=(duration,gain,freq,end,type='bandpass')=>{
      const source=audio.createBufferSource(),filter=audio.createBiquadFilter(),g=audio.createGain();source.buffer=noiseBuffer;filter.type=type;filter.frequency.setValueAtTime(freq,now);filter.frequency.exponentialRampToValueAtTime(end,now+duration);filter.Q.value=.7;g.gain.setValueAtTime(.0001,now);g.gain.exponentialRampToValueAtTime(gain*volume,now+.012);g.gain.exponentialRampToValueAtTime(.0001,now+duration);source.connect(filter);filter.connect(g);g.connect(audio.destination);source.start(now);source.stop(now+duration);source.onended=()=>{source.disconnect();filter.disconnect();g.disconnect();};
    };
    if(kind==='charge'){
      stopMoonCharge();const o=audio.createOscillator(),h=audio.createOscillator(),g=audio.createGain();o.type='triangle';h.type='sine';o.frequency.setValueAtTime(85,now);o.frequency.exponentialRampToValueAtTime(220,now+1.15);h.frequency.setValueAtTime(170,now);h.frequency.exponentialRampToValueAtTime(660,now+1.15);g.gain.setValueAtTime(.0001,now);g.gain.linearRampToValueAtTime(.055*volume,now+.2);g.gain.linearRampToValueAtTime(.09*volume,now+1.1);o.connect(g);h.connect(g);g.connect(audio.destination);o.onended=()=>{o.disconnect();h.disconnect();g.disconnect();};o.start();h.start();chargeVoice={nodes:[o,h],gain:g};setTimeout(()=>{if(chargeVoice?.gain===g)stopMoonCharge();},2200);
    }else if(kind==='release'){
      noise(.23+power*.13,.26+power*.12,650,3500);oscillator(220+power*70,65,.22,.1+power*.06,'triangle');
      [1470,2130,3370].forEach((f,i)=>oscillator(f,f*.82,.25+power*.13,.027/(i+1),'sine',.025));
    }else if(kind==='impact'){
      oscillator(92+power*30,32,.32+power*.12,.22+power*.12);noise(.38+power*.2,.32,2100,260,'lowpass');oscillator(720,330,.35,.045,'triangle',.025);oscillator(1650,780,.45,.02,'sine',.04);
    }
  }catch{}
}
function makeMoonHUD(){
  const el=document.createElement('section');el.className='moon-console';el.setAttribute('aria-label','月光斩武器技能');
  el.innerHTML=`<button id="moon-trigger" class="moon-trigger" aria-label="月光斩，按住蓄力，松开斩出"><span class="moon-emblem">${icons.cleave}</span><span><strong>月光斩</strong><small id="moon-status">按住 F 或左键蓄力，松手斩出</small></span><kbd class="moon-key">F</kbd><span class="moon-charge-track" role="progressbar" aria-label="月光斩蓄力" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0"><i></i></span></button><button id="moon-trial" class="moon-trial">${icons.compass}<span>武器试炼</span></button><span class="moon-announcement" id="moon-announcement"></span>`;
  $('#game').append(el);
  $('#moon-trigger').addEventListener('pointerdown',event=>{event.preventDefault();event.currentTarget.setPointerCapture(event.pointerId);beginMoon(event.pointerId);});
  $('#moon-trial').onclick=async()=>{if(!social)return;try{if(social.avatarId!=='zorro')await social.setAvatar('zorro');social.setScene('meadow');desiredYaw=yaw=0;pointerHasMoved=false;updateCamera(1);updateAim();moon.setEnabled(true);toast('月光试炼 · 对准木桩，长按 F 蓄满后松手',5000);}catch(error){console.error(error);toast('角色载入失败，请稍后重试');}};
}
function moonStatus(value){
  const button=$('#moon-trigger');if(!button)return;button.dataset.phase=value.phase;button.dataset.attacks=value.attacks;button.dataset.hits=value.hits;button.dataset.damage=value.damage;
  $('#game').classList.toggle('moon-stance',value.enabled);button.classList.toggle('inactive',!value.enabled);button.classList.toggle('charging',value.phase==='charge');button.classList.toggle('full',value.full&&value.phase==='charge');
  button.querySelector('.moon-charge-track i').style.width=`${value.charge*100}%`;button.querySelector('[role="progressbar"]').setAttribute('aria-valuenow',Math.round(value.charge*100));
  $('#moon-status').textContent=value.phase==='charge'?(value.full?'月华已满 · 松手释放重斩':`凝月 ${Math.round(value.charge*100)}% · 松手斩出`):value.phase==='slash'?'破空 · 月光出鞘':value.phase==='windup'||value.phase==='recover'?'收势 · 剑气正在前行':value.cooldown>0?`回气 ${value.cooldown.toFixed(1)} 秒`:value.enabled?'按住 F 或左键蓄力，松手斩出':'按 F 或点击，切换月光斩';
  $('#moon-announcement').textContent=value.combo>0?`${value.damage} 伤害 · ${value.combo} 连击`:value.damage>0?`上一击 ${value.damage} · 累计命中 ${value.hits}`:value.full&&value.phase==='charge'?'满蓄重斩 · 更宽、更远、更强':'';
  if(value.enabled){spellButtons.forEach(b=>{b.classList.remove('active');b.setAttribute('aria-pressed','false');});$('#spell-name').textContent='月光斩';$('#spell-en').textContent='MOONLIGHT';$('.cast-tip').innerHTML='<span class="mouse-icon"></span>按住 F / 左键凝月 <span class="dot">·</span> 松开斩出 <span class="desktop-tip"><span class="dot">·</span> 数字键切换元素法术</span>';}
  if(value.phase==='idle'&&moonPreviousPhase!=='idle')stopMoonCharge();moonPreviousPhase=value.phase;
}
function moonImpact(event){
  const hit=event.kind==='hit'||event.kind==='scenery';
  cameraTrauma=Math.max(cameraTrauma,hit?.2+event.power*.25:.035+event.power*.07);moonCameraKick=Math.max(moonCameraKick,hit?1+event.power*2:.7+event.power*2.3);
  if(hit&&elapsed-lastMoonImpact>.11){hitPause=Math.max(hitPause,.032+event.power*.033);lastMoonImpact=elapsed;}
  const projected=event.point.clone().project(camera),center=new THREE.Vector2(THREE.MathUtils.clamp((projected.x+1)*.5,.05,.95),THREE.MathUtils.clamp((projected.y+1)*.5,.05,.95));
  post?.pulse({center,strength:hit?.45+event.power*.55:.3+event.power*.35,duration:hit?.65:1.2});
}
function beginMoon(source){
  if(!moon||paused||modal.open||roundOver||social?.isInteracting())return;
  casting=false;activeCastSpell=-1;castPointerId=null;
  if(moon.begin()){moonInput=source;$('#game').classList.add('exploring');}
}
const mat = (color, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: .85, flatShading: true, ...extra });
function applyVenue(entry,id) {
  world.root.visible=id==='meadow';
  const light=entry?.lighting||{background:'#c5d8d4',fog:'#c5d8d4',fogDensity:.006,sky:'#fff8e7',ground:'#658254',hemisphereIntensity:1.5,sun:'#fff1d7',sunIntensity:2.1,sunPosition:[-25,50,25],exposure:.98};
  scene.background.set(light.background);scene.fog.color.set(light.fog);scene.fog.density=light.fogDensity;
  hemisphere.color.set(light.sky);hemisphere.groundColor.set(light.ground);hemisphere.intensity=light.hemisphereIntensity;
  sunlight.color.set(light.sun);sunlight.intensity=light.sunIntensity;sunlight.position.set(...light.sunPosition);renderer.toneMappingExposure=light.exposure;
  mode='sandbox';$('#game').classList.remove('is-duel');$('#sandbox-mode').classList.add('active');$('#duel-mode').classList.remove('active');$('#sandbox-mode').setAttribute('aria-pressed','true');$('#duel-mode').setAttribute('aria-pressed','false');$('#duel-hud').hidden=true;enemy.mesh.visible=false;
  resetRound();player.facing=0;pointerHasMoved=false;
  cameraGround=floorHeight(player.pos.x,player.pos.z);yaw=desiredYaw;pitch=desiredPitch;
  camera.position.set(player.pos.x+Math.sin(yaw)*8.8,player.pos.y+3.7,player.pos.z+Math.cos(yaw)*8.8);cameraLook.copy(player.pos).add(new THREE.Vector3(0,2.55,-10));updateCamera(1);
  $('.movement>span').innerHTML=`${entry?'漫步街区':'漫步原野'}<small><b>Shift</b> 冲刺 <span>·</span> <b>Space</b> 跳跃</small>`;
  $('#reset').innerHTML=`${icons.reset}${entry?'回到入口':'重置原野'} <kbd>R</kbd>`;
  $('#game').classList.remove('exploring');
}
function wizard(color, trim) {
  const group = new THREE.Group(), body = new THREE.Group(); group.add(body);
  const robe = mat(color), dark = mat('#333d35'), gold = mat(trim), skin = mat('#e4c49c');
  function part(geo, material, x, y, z, parent = body) { const m = new THREE.Mesh(geo, material); m.position.set(x,y,z); m.castShadow = true; parent.add(m); return m; }
  part(new THREE.ConeGeometry(.58,1.35,7),robe,0,1.13,0);
  part(new THREE.CylinderGeometry(.25,.4,.7,7),robe,0,1.72,0);
  part(new THREE.SphereGeometry(.29,8,7),skin,0,2.28,-.02);
  const hat = part(new THREE.ConeGeometry(.55,1.27,7),robe,.1,3.02,.01); hat.rotation.z = -.16;
  part(new THREE.CylinderGeometry(.64,.64,.065,10),robe,0,2.48,0);
  part(new THREE.CylinderGeometry(.36,.38,.12,8),gold,.015,2.58,0);
  part(new THREE.TorusGeometry(.31,.09,5,9),gold,0,2.01,0).rotation.x = Math.PI / 2;
  const scarf = part(new THREE.BoxGeometry(.18,.6,.08),gold,-.21,1.74,-.32); scarf.rotation.z = .17;
  const legs = [], knees = [];
  for(const side of [-1,1]) {
    const leg = new THREE.Group(); leg.position.set(side*.21,.86,0); body.add(leg);
    part(new THREE.CylinderGeometry(.125,.115,.38,6),dark,0,-.18,0,leg);
    const knee = new THREE.Group(); knee.position.y=-.36;leg.add(knee);
    part(new THREE.CylinderGeometry(.11,.13,.34,6),dark,0,-.16,0,knee);
    part(new THREE.BoxGeometry(.25,.18,.39),dark,0,-.33,-.08,knee);
    legs.push(leg);knees.push(knee);
  }
  const arm = new THREE.Group(); arm.position.set(.39,1.83,0); body.add(arm);
  part(new THREE.CylinderGeometry(.13,.16,.63,6),robe,.15,-.15,-.04,arm).rotation.z = .5;
  part(new THREE.SphereGeometry(.13,6,5),skin,.3,-.28,-.06,arm);
  const staff = new THREE.Group(); staff.position.set(.4,-.23,-.07); staff.rotation.z = -.14; arm.add(staff);
  part(new THREE.CylinderGeometry(.045,.065,2.35,6),mat('#716446'),0,.4,0,staff);
  part(new THREE.TorusGeometry(.16,.035,4,8),gold,0,1.64,0,staff);
  const crystal = part(new THREE.OctahedronGeometry(.15),mat('#edb86a',{emissive:'#d9a45e',emissiveIntensity:.45}),0,1.69,0,staff);
  const left = part(new THREE.CylinderGeometry(.13,.15,.7,6),robe,-.44,1.58,0); left.rotation.z=-.22;
  group.userData = { body, arm, legs, crystal }; scene.add(group);
  return { mesh:group, body, arm, legs, knees, leftArm:left, crystal, scarf, hat, pos:group.position, facing:0,
    motion:{stride:0,speed:0,charge:0,recoil:0,landing:0,vertical:0} };
}
async function boot() {
  try {
    renderer = new THREE.WebGLRenderer({canvas, antialias:true, powerPreference:'high-performance'});
    renderer.outputColorSpace = THREE.SRGBColorSpace; renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = .98;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap; post=createScenePost(renderer);settingsQuality();
    scene = new THREE.Scene(); scene.background = new THREE.Color('#c5d8d4'); scene.fog = new THREE.FogExp2('#c5d8d4', .006);
    camera = new THREE.PerspectiveCamera(58, innerWidth/innerHeight, .1, 270);
    hemisphere=new THREE.HemisphereLight('#fff8e7','#658254',1.5);scene.add(hemisphere);
    const sun = sunlight = new THREE.DirectionalLight('#fff1d7',2.1); sun.position.set(-25,50,25); sun.castShadow=true;
    sun.shadow.mapSize.set(2048,2048); sun.shadow.camera.left=-60; sun.shadow.camera.right=60; sun.shadow.camera.top=60; sun.shadow.camera.bottom=-60; sun.shadow.camera.far=150; sun.shadow.normalBias=.04; sun.shadow.bias=-.0004; scene.add(sun);
    world = createWorld(scene);
    magic = createMagicFX(scene);
    player = wizard('#495a45','#c8ac68'); player.pos.set(0,floorHeight(0,20),20);
    enemy = wizard('#6f7e98','#e3c38b'); enemy.pos.set(0,floorHeight(0,-9),-9); enemy.mesh.visible=false;
    aimRing = new THREE.Mesh(new THREE.RingGeometry(.48,.52,40),new THREE.MeshBasicMaterial({color:spells[0].color,transparent:true,opacity:.6,depthWrite:false,side:THREE.DoubleSide}));
    aimRing.rotation.x=-Math.PI/2; scene.add(aimRing);
    makeMoonHUD();
    moon=createMoonSkill({scene,player,magic,world,getAim:()=>aim,getYaw:()=>yaw,getScene:()=>social?.activeId||'meadow',getMode:()=>mode,
      getEnemy:()=>mode==='duel'&&!roundOver?{position:enemy.pos}:null,groundHeight:floorHeight,
      onDamage(damage,direction,power){enemyHP=Math.max(0,enemyHP-damage);enemyKnock.copy(direction).multiplyScalar(5+power*11);updateHealth();if(enemyHP<=0)endRound(true);},
      onImpact:moonImpact,onSound:moonSound,onStatus:moonStatus,
      onLunge(delta){const b=inCity()?social.active.bounds:{minX:-64,maxX:64,minZ:-64,maxZ:64},nx=THREE.MathUtils.clamp(player.pos.x+delta.x,b.minX,b.maxX),nz=THREE.MathUtils.clamp(player.pos.z+delta.z,b.minZ,b.maxZ);if(canMoveTo(nx,player.pos.z))player.pos.x=nx;if(canMoveTo(player.pos.x,nz))player.pos.z=nz;},
    });
    $('#loading').querySelector('span:not(.loading-spark)').textContent='正在打开城市地图';
    social=await createSocialWorld({scene,camera,renderer,player,icons,openPanel:openModal,closePanel:closeModal,toast,
      onLock(active){keys.clear();movementVelocity.set(0,0);casting=false;activeCastSpell=-1;joy={x:0,y:0};if(active){moon?.cancel();moonInput=null;stopMoonCharge();}},
      onVenueChanged:applyVenue,
      onSoundRequest(){prefs.sound=true;syncSound();savePrefs();},
      isSoundEnabled:()=>prefs.sound,getVolume:()=>prefs.volume,
    });
    $('#loading').querySelector('span:not(.loading-spark)').textContent='正在准备你的角色';
    await social.setAvatar(social.initialAvatar);
    social.setScene(social.initialScene);
    cameraGround=floorHeight(player.pos.x,player.pos.z);
    camera.position.set(2,3.7+cameraGround,28.8);cameraLook.set(0,2.55+cameraGround,8);updateCamera(1); renderer.render(scene,camera);
    selectSpell(0);moon.setEnabled(true);moon.applyPose(1/60);
    $('#loading').classList.add('done'); setTimeout(()=>$('#loading').remove(),1000);
    requestAnimationFrame(tick);
  } catch (error) {
    console.error(error); $('#loading').hidden=true; $('#loading').style.display='none'; $('#fatal').hidden=false;
  }
}
function ring(point,color,radius=4,life=.8) {
  const mesh=new THREE.Mesh(new THREE.RingGeometry(.91,1,48),new THREE.MeshBasicMaterial({color,transparent:true,opacity:.65,side:THREE.DoubleSide,depthWrite:false}));
  mesh.rotation.x=-Math.PI/2; mesh.position.copy(point); mesh.position.y+=.12; mesh.scale.setScalar(.1); scene.add(mesh);
  effects.push({mesh,life,max:life,update(e){const p=1-e.life/e.max;e.mesh.scale.setScalar(.2+p*radius);e.mesh.material.opacity=(1-p)*.65;}});
}
function orb(point,color,radius=1,life=1,kind='orb') {
  const mesh=new THREE.Mesh(new THREE.IcosahedronGeometry(radius,1),new THREE.MeshStandardMaterial({color,emissive:color,emissiveIntensity:.7,transparent:true,opacity:.7,flatShading:true,depthWrite:false}));
  mesh.position.copy(point);scene.add(mesh);effects.push({mesh,life,max:life,update(e,dt){const p=1-e.life/e.max;e.mesh.rotation.y+=dt*1.8;e.mesh.scale.setScalar(kind==='void'? .5+Math.sin(p*Math.PI)*1.4:1+p*2);e.mesh.material.opacity=(1-p)*.65;}}); return mesh;
}
function staffPoint(who = player) {
  who.mesh.updateWorldMatrix(true,true);
  return (who.avatar?.socket||who.crystal).getWorldPosition(castOrigin).clone();
}
function beginCast(pointerId = null) {
  if(!player||paused||modal.open||roundOver||social?.isInteracting())return;
  if(inCity()){social.clickedNPC(raycaster);if(social.isInteracting()||!moon.enabled)return;}
  if(moon.enabled){beginMoon(pointerId);return;}
  casting=true;holdTime=0;activeCastSpell=selected;castPointerId=pointerId;
  player.facing=Math.atan2(aim.x-player.pos.x,aim.z-player.pos.z)+Math.PI;
  if(spells[selected].id!=='fire'&&castCooldown<=0)castSpell();
}
function releaseCast(event) {
  if(event&&castPointerId!==null&&event.pointerId!==castPointerId)return;
  const releaseFire=casting&&activeCastSpell===selected&&spells[selected].id==='fire';
  casting=false;activeCastSpell=-1;castPointerId=null;
  if(releaseFire&&castCooldown<=0)castSpell(Math.min(1,holdTime/1.15));
  holdTime=0;
}
function castSpell(power=0) {
  if(!player||paused||modal.open||roundOver)return;
  const s=spells[selected],target=aim.clone();
  const offset=target.clone().sub(player.pos),distance=offset.length();
  if(distance>48)target.copy(player.pos).add(offset.multiplyScalar(48/distance));
  const isProjectile=['fire','frost','cleave'].includes(s.id);
  if(!isProjectile)target.y=floorHeight(target.x,target.z)+.12;
  $('#game').classList.add('exploring');
  castCount++;
  if(!found.has(s.id)){found.add(s.id);updateDiscovery();try{localStorage.setItem('small-magic-discovered',JSON.stringify([...found]));}catch{}}
  player.facing=Math.atan2(target.x-player.pos.x,target.z-player.pos.z)+Math.PI;
  player.motion.recoil=.65+power*.45;
  castCooldown=s.id==='time'?5.5:s.id==='void'||s.id==='gather'?2.4:s.id==='tornado'?2.1:s.id==='frost'?.22:s.id==='wind'||s.id==='growth'?.35:s.id==='fire'?.36:.68;
  spellReadyTimes[selected]=elapsed+castCooldown;
  const origin=staffPoint(),color=s.color;
  if(isProjectile){
    const size=s.id==='cleave'?.42:s.id==='frost'?.085:.16+power*.28;
    const mesh=new THREE.Mesh(s.id==='cleave'?new THREE.BoxGeometry(1.1,.055,.12):new THREE.IcosahedronGeometry(size,1),new THREE.MeshBasicMaterial({color:s.id==='fire'?'#fff2b9':color}));
    mesh.position.copy(origin);scene.add(mesh);
    const velocity=target.clone().sub(origin).normalize().multiplyScalar(s.id==='cleave'?65:s.id==='frost'?45:33+power*9);
    projectiles.push({mesh,start:origin,end:target,progress:0,duration:Math.max(.12,origin.distanceTo(target)/velocity.length()),spell:s.id,color,enemy:false,power,hitWorld:aimHit,velocity,trailClock:0});
    tone(s.id==='frost'?1100:350+power*120,.2+power*.18,.08+power*.06,s.id==='fire'?'triangle':'sine',s.id==='frost'?500:70);
    if(s.id==='fire')cameraTrauma=Math.max(cameraTrauma,.018+power*.035);
  }else{impact(target,s.id,color,power);tone(s.id==='time'?500:180,.3,.08,'sine',s.id==='growth'?680:45);}
}
function impact(point,spell,color,power=0) {
  const baseRadius=spell==='blast'?6:spell==='gather'?8:spell==='void'?7:spell==='tornado'?6:spell==='wind'?5:3.8;
  const radius=baseRadius*(1+power*.5);
  if(spell==='time'){
    frozenFor=5;$('#game').classList.add('time-frozen');ring(player.pos,'#ded1a2',25,1.5);effects[effects.length-1].realtime=true;toast('时间暂缓 · 原野静止 5 秒');return;
  }
  const affected=world.hit(point,radius,WORLD_SPELL[spell]||spell);
  magic.impact(point,spell,color,1+power*.7);
  const shake={blast:.15,gather:.19,fire:.045,cleave:.035}[spell]||0;
  cameraTrauma=Math.max(cameraTrauma,shake*Math.max(.12,1-player.pos.distanceTo(point)/30));
  if(mode==='duel'&&!roundOver){
    const range=enemy.pos.distanceTo(point),damage=({fire:19+power*18,frost:8,wind:10,growth:0,blast:28,void:22,tornado:19,cleave:24,gather:30})[spell]||0;
    if(spell==='growth'){playerHP=Math.min(100,playerHP+7);updateHealth();}
    if(range<radius+1&&damage){enemyHP=Math.max(0,enemyHP-damage);magic.emit(enemy.pos.clone().add(new THREE.Vector3(0,1.4,0)),{color,count:24,speed:3,life:.5});enemy.motion.recoil=.35;if(spell==='frost')enemyCooldown+=.6;updateHealth();if(enemyHP<=0)endRound(true);}
  }
  if(affected>0&&castCount<=3)toast(spell==='growth'?'草木正在重生':spell==='frost'?'霜花落在了原野上':`魔法触碰了 ${affected} 处风景`,1800);
}
function disposeEffect(mesh) { mesh.traverse(o=>{if(o.geometry)o.geometry.dispose();if(o.material){if(Array.isArray(o.material))o.material.forEach(m=>m.dispose());else o.material.dispose();}});scene.remove(mesh); }
function updateProjectiles(dt) {
  if(dt<=0)return;
  for(let i=projectiles.length-1;i>=0;i--){
    const p=projectiles[i];p.progress+=dt/p.duration;const f=Math.min(1,p.progress);
    p.mesh.position.lerpVectors(p.start,p.end,f);
    p.mesh.position.y+=Math.sin(f*Math.PI)*(p.spell==='cleave'?0:.12);
    if(p.spell==='cleave')p.mesh.lookAt(p.end);
    magic.trail(p.mesh.position,p.spell||'fire',p.color,p.velocity||p.end.clone().sub(p.start),1+(p.power||0),dt);
    if(f<1)continue;
    scene.remove(p.mesh);p.mesh.geometry.dispose();p.mesh.material.dispose();projectiles.splice(i,1);
    if(p.enemy){
      magic.impact(p.end,'fire',p.color,.6);
      if(player.pos.distanceTo(p.end)<2.8){
        if(shieldTime>0){magic.pulse(player.pos.clone().add(new THREE.Vector3(0,1.4,0)),'#c4e7df',2);enemyHP=Math.max(0,enemyHP-8);toast('护盾挡住了火球');if(enemyHP<=0)endRound(true);}
        else{playerHP=Math.max(0,playerHP-15);hurtTime=.25;cameraTrauma=.12;if(playerHP<=0)endRound(false);}updateHealth();
      }
    }else if(p.hitWorld!==false)impact(p.end,p.spell,p.color,p.power||0);
    else magic.emit(p.end,{color:p.color,count:12,speed:1,life:.3});
  }
}
function updateAim() {
  if(!pointerHasMoved)pointer.set(0,-.04);
  raycaster.setFromCamera(pointer,camera);
  const targets=inCity()?[social.ground,...social.modelMeshes]:[world.ground,...world.destructibles.filter(d=>!d.dead&&d.mesh.visible).map(d=>d.mesh)];
  if(mode==='duel'&&enemy.mesh.visible)targets.push(enemy.mesh);
  const hits=raycaster.intersectObjects(targets,true);
  const hit=hits.find(h=>h.distance>.3);
  aimHit=!!hit;
  if(hit)aim.copy(hit.point);
  else aim.copy(raycaster.ray.origin).addScaledVector(raycaster.ray.direction,48);
  aimRing.position.copy(aim);aimRing.position.y+=.055;
  aimRing.scale.setScalar(.5+Math.sin(elapsed*2)*.025);
  aimRing.visible=!inCity()&&!paused&&aimHit;
}
function updateCamera(dt) {
  yaw=dampAngle(yaw,desiredYaw,11,dt);pitch=damp(pitch,desiredPitch,11,dt);
  const mobile=innerWidth<760,distance=firstPerson?.08:mobile?9.6:8.8,shoulder=firstPerson?0:mobile?.65:1.55;
  cameraGround=damp(cameraGround,floorHeight(player.pos.x,player.pos.z),8,dt);
  const lift=jumpHeight*.2,cp=Math.cos(pitch),sp=Math.sin(pitch),sx=Math.sin(yaw),cz=Math.cos(yaw);
  cameraDesired.set(player.pos.x+sx*distance*cp+cz*shoulder,cameraGround+(firstPerson?2.85:3.7)+sp*distance+lift,player.pos.z+cz*distance*cp-sx*shoulder);
  let obstructed=false;
  if(!firstPerson){
    const origin=new THREE.Vector3(player.pos.x,cameraGround+2.4+lift,player.pos.z);
    const boom=cameraDesired.clone().sub(origin),length=boom.length();
    cameraRay.set(origin,boom.normalize());cameraRay.far=length;
    const blockers=inCity()?social.modelMeshes:world.destructibles.filter(d=>!d.dead&&d.mesh.visible).map(d=>d.mesh);
    const collision=cameraRay.intersectObjects(blockers,false).find(h=>h.distance>.1);
    if(collision){cameraDesired.copy(origin).addScaledVector(boom,Math.max(.25,collision.distance-.25));obstructed=true;}
  }
  cameraDesired.y=Math.max(cameraDesired.y,floorHeight(cameraDesired.x,cameraDesired.z)+.65);
  if(obstructed)camera.position.copy(cameraDesired);else camera.position.lerp(cameraDesired,1-Math.exp(-dt*13));
  cameraTarget.set(player.pos.x-sx*12*cp,cameraGround+2.55-sp*12+lift,player.pos.z-cz*12*cp);
  cameraLook.lerp(cameraTarget,1-Math.exp(-dt*16));
  camera.lookAt(cameraLook);
  cameraTrauma=damp(cameraTrauma,0,12,dt);
  if(cameraTrauma>.001){camera.rotation.z+=Math.sin(elapsed*37)*cameraTrauma*.06;camera.rotation.x+=Math.sin(elapsed*43)*cameraTrauma*.035;}
  moonCameraKick=damp(moonCameraKick,0,8,dt);
  const running=movementVelocity.length()>7,targetFov=(mobile?64:58)+(dashTime>0?5:running?2:0)+moonCameraKick-(moon?.phase==='charge'?moon.charge*2:0)-(casting&&spells[selected].id==='fire'?Math.min(holdTime,1)*1.2:0);
  const fov=damp(camera.fov,targetFov,7,dt);if(Math.abs(fov-camera.fov)>.001){camera.fov=fov;camera.updateProjectionMatrix();}
  player.mesh.visible=!firstPerson&&camera.position.distanceTo(player.pos.clone().add(new THREE.Vector3(0,2.3,0)))>1.6;
}
function animateWizard(who,dt,speed,charging=false,amount=0) {
  const m=who.motion;
  m.speed=damp(m.speed,speed,13,dt);m.stride+=m.speed*dt*2.9;
  m.charge=damp(m.charge,charging?.3+amount*.7:0,charging?9:15,dt);
  m.recoil=damp(m.recoil,0,8,dt);m.landing=damp(m.landing,0,15,dt);
  const ratio=Math.min(1,m.speed/5.5),step=Math.sin(m.stride);
  who.body.position.y=Math.cos(m.stride*2)*.035*ratio-m.landing*.12;
  who.body.rotation.x=damp(who.body.rotation.x,-Math.min(.12,m.speed*.012)+m.recoil*.07,12,dt);
  who.body.rotation.z=damp(who.body.rotation.z,step*.022*ratio,16,dt);
  for(let i=0;i<2;i++){const phase=m.stride+i*Math.PI;who.legs[i].rotation.x=damp(who.legs[i].rotation.x,Math.sin(phase)*.57*ratio,22,dt);who.knees[i].rotation.x=Math.max(0,-Math.sin(phase))*.68*ratio;}
  who.arm.rotation.x=damp(who.arm.rotation.x,-m.charge*.65-m.recoil*.85-step*.2*ratio*(1-m.charge),18,dt);
  who.arm.rotation.z=damp(who.arm.rotation.z,-m.charge*.16,12,dt);
  who.leftArm.rotation.x=damp(who.leftArm.rotation.x,step*.36*ratio-m.charge*.18,16,dt);
  who.scarf.rotation.x=damp(who.scarf.rotation.x,m.speed*.025+Math.sin(m.stride)*ratio*.05,8,dt);
  who.hat.rotation.z=damp(who.hat.rotation.z,-.16-step*.018*ratio-m.recoil*.025,9,dt);
  who.crystal.rotation.y+=dt*(.7+m.charge*2);who.crystal.scale.setScalar(1+m.charge*.5+m.recoil*.2);
  who.crystal.material.emissiveIntensity=.35+m.charge*2+m.recoil*.7;
  who.mesh.rotation.y=dampAngle(who.mesh.rotation.y,who.facing,16,dt);
  if(!who.avatar&&who.socialDance?.active){
    const beat=who.socialDance.beat*Math.PI,step=Math.sin(beat);
    who.body.position.y=Math.abs(step)*.12;who.body.rotation.z=step*.11;who.body.rotation.y=Math.sin(beat*.5)*.2;
    who.legs[0].rotation.x=step*.38;who.legs[1].rotation.x=-step*.38;who.knees.forEach(k=>k.rotation.x=Math.abs(step)*.25);
    who.arm.rotation.x=-.7+Math.cos(beat)*.35;who.leftArm.rotation.x=-.5-Math.cos(beat)*.35;
  }else if(!who.avatar){who.body.rotation.y=damp(who.body.rotation.y,0,10,dt);}
  who.socialGesture=Math.max(0,(who.socialGesture||0)-dt);
  if(!who.avatar&&who.socialGesture>0)who.arm.rotation.x=-.9+Math.sin(elapsed*8)*.16;
  who.avatar?.update(dt,{speed,charge:m.charge,recoil:m.recoil,landing:m.landing});
}
function jump() {
  if(jumpHeight<=.01&&!paused&&!modal.open){jumpVelocity=7.3;player.motion.landing=.3;tone(300,.15,.04,'sine',600);}
}
function dash() {
  if(!player||dashCooldown>0||paused||modal.open||roundOver)return;
  const x=(keys.has('KeyD')?1:0)-(keys.has('KeyA')?1:0)+joy.x,z=(keys.has('KeyS')?1:0)-(keys.has('KeyW')?1:0)+joy.y;
  dashDirection.set(x*Math.cos(yaw)+z*Math.sin(yaw),-x*Math.sin(yaw)+z*Math.cos(yaw));
  if(dashDirection.length()<.1)dashDirection.set(-Math.sin(yaw),-Math.cos(yaw));else dashDirection.normalize();
  dashTime=.19;dashCooldown=.85;cameraTrauma=.025;
  if(jumpHeight>.05)jumpVelocity=Math.max(jumpVelocity,5.4);
  magic.emit(player.pos.clone().add(new THREE.Vector3(0,.15,0)),{color:'#d5d4ae',kind:'dust',count:30,speed:2,life:.5,gravity:.8});tone(180,.15,.05,'sine',50);
}
function shield() {
  if(mode!=='duel'||paused||roundOver)return;
  shieldTime=1.5;const bubble=orb(player.pos.clone().add(new THREE.Vector3(0,1.5,0)),'#a4c4bd',1.65,1.5);
  const e=effects[effects.length-1];e.update=(effect,dt)=>{bubble.position.copy(player.pos).y+=1.5;const p=1-effect.life/effect.max;bubble.scale.setScalar(.9+Math.sin(Math.min(1,p*5)*Math.PI/2)*.12);bubble.material.opacity=Math.min(.22,effect.life*.4);bubble.rotation.y+=dt*.5;};
  e.realtime=true;
  toast('护盾展开 · 可反弹来袭的火球',1300);
}
function canMoveTo(x,z) {
  if(inCity())return !social.getColliders().some(b=>x>b.min.x-.3&&x<b.max.x+.3&&z>b.min.z-.3&&z<b.max.z+.3);
  for(const d of world.destructibles){
    if(d.dead||!d.mesh.visible||d.mesh.position.y>d.originalPosition.y+.8)continue;
    if(d.type==='tree'){if(Math.hypot(x-d.originalPosition.x,z-d.originalPosition.z)<.7)return false;continue;}
    if(!['cottage','tower','wall','keep','windmill'].includes(d.type))continue;
    if(!d.walkBounds){d.mesh.updateWorldMatrix(true,false);d.walkBounds=new THREE.Box3().setFromObject(d.mesh);}
    const b=d.walkBounds;if(x>b.min.x-.3&&x<b.max.x+.3&&z>b.min.z-.3&&z<b.max.z+.3)return false;
  }return true;
}
function tick() {
  requestAnimationFrame(tick);const realDt=Math.min(clock.getDelta(),.5),dt=Math.min(realDt,.05);social?.updateGames(dt);let renderDt=0;
  if(!paused&&!modal.open){
    elapsed+=dt;
    if(frozenFor>0){frozenFor-=dt;if(frozenFor<=0){$('#game').classList.remove('time-frozen');toast('时间又开始流动');}}
    hitPause=Math.max(0,hitPause-dt);const worldDt=frozenFor>0?0:hitPause>0?dt*.06:dt;renderDt=worldDt;worldTime+=worldDt;if(inCity())social.update(worldDt);else world.update(worldDt,worldTime);moon.update(realDt,worldDt);
    if(keys.has('ArrowLeft'))desiredYaw-=dt*1.2;if(keys.has('ArrowRight'))desiredYaw+=dt*1.2;
    let x=(keys.has('KeyD')?1:0)-(keys.has('KeyA')?1:0)+joy.x,z=(keys.has('KeyS')?1:0)-(keys.has('KeyW')?1:0)+joy.y;
    if(social?.isInteracting())x=z=0;
    const input=Math.hypot(x,z),len=Math.max(1,input);x/=len;z/=len;
    dashTime=Math.max(0,dashTime-dt);dashCooldown=Math.max(0,dashCooldown-dt);
    const speed=keys.has('ShiftLeft')||keys.has('ShiftRight')?9:5.8;
    let tx=(x*Math.cos(yaw)+z*Math.sin(yaw))*speed,tz=(-x*Math.sin(yaw)+z*Math.cos(yaw))*speed;
    if(dashTime>0){tx=dashDirection.x*20;tz=dashDirection.y*20;}
    tx*=moon.movementScale;tz*=moon.movementScale;if(roundOver||social?.isInteracting())tx=tz=0;
    const rate=dashTime>0?45:input>.05?14:19;
    const motionDt=hitPause>0?worldDt:dt,stepX=advanceVelocity(movementVelocity.x,tx,rate,motionDt),stepZ=advanceVelocity(movementVelocity.y,tz,rate,motionDt);
    movementVelocity.set(stepX.velocity,stepZ.velocity);
    const bounds=inCity()?social.active.bounds:{minX:-64,maxX:64,minZ:-64,maxZ:64};
    const nx=THREE.MathUtils.clamp(player.pos.x+stepX.displacement,bounds.minX,bounds.maxX),nz=THREE.MathUtils.clamp(player.pos.z+stepZ.displacement,bounds.minZ,bounds.maxZ);
    if(!social?.isInteracting()&&canMoveTo(nx,player.pos.z))player.pos.x=nx;else movementVelocity.x=0;
    if(!social?.isInteracting()&&canMoveTo(player.pos.x,nz))player.pos.z=nz;else movementVelocity.y=0;
    const actualSpeed=movementVelocity.length();
    if(actualSpeed>.1){$('#game').classList.add('exploring');if(!casting&&moon.phase==='idle')player.facing=Math.atan2(movementVelocity.x,movementVelocity.y)+Math.PI;}
    if(casting)player.facing=Math.atan2(aim.x-player.pos.x,aim.z-player.pos.z)+Math.PI;
    if(jumpHeight>0||jumpVelocity>0){jumpVelocity-=dt*20;jumpHeight=Math.max(0,jumpHeight+jumpVelocity*dt);if(jumpHeight<=0){player.motion.landing=Math.min(1,Math.abs(jumpVelocity)/9);magic.emit(player.pos,{color:'#c9c6a1',kind:'dust',count:12,speed:1.4,life:.35});jumpVelocity=0;}}
    player.pos.y=floorHeight(player.pos.x,player.pos.z)+jumpHeight;
    castCooldown-=dt;shieldTime=Math.max(0,shieldTime-dt);hurtTime=Math.max(0,hurtTime-dt);
    if(casting&&!orbiting){holdTime+=dt;if(spells[selected].id!=='fire'&&castCooldown<=0)castSpell();}
    animateWizard(player,motionDt,actualSpeed,casting,Math.min(1,holdTime/1.15));moon.applyPose(motionDt);
    if(casting)magic.charge(staffPoint(),spells[selected].id,spells[selected].color,Math.min(1,holdTime/1.15),worldDt);
    updateProjectiles(worldDt);magic.update(worldDt);
    for(let i=effects.length-1;i>=0;i--){const e=effects[i],effectDt=e.realtime?dt:worldDt;if(effectDt<=0)continue;e.life-=effectDt;e.update(e,effectDt);if(e.life<=0){disposeEffect(e.mesh);effects.splice(i,1);}}
    if(mode==='duel'&&!roundOver)updateEnemy(worldDt);
    if(!social?.frameCamera(dt))updateCamera(dt);updateAim();moon.updateLabels(camera,dt);
  }
  scene.fog.color.set(hurtTime>0?'#dbcfb9':inCity()?social.active.lighting.fog:'#c5d8d4');post.setCharge(moon.phase==='charge'?moon.charge:0);post.render(scene,camera,renderDt);
}
function updateEnemy(dt) {
  if(dt<=0)return;
  enemy.pos.addScaledVector(enemyKnock,dt);enemyKnock.multiplyScalar(Math.exp(-dt*7));enemy.pos.x=THREE.MathUtils.clamp(enemy.pos.x,-55,55);enemy.pos.z=THREE.MathUtils.clamp(enemy.pos.z,-55,55);
  const t=worldTime*.6,desired=new THREE.Vector3(Math.sin(t)*7,0,-5+Math.cos(t*.7)*5);
  const diff=desired.sub(enemy.pos);diff.y=0;const moving=diff.length()>.2;
  if(moving)enemy.pos.addScaledVector(diff.normalize(),dt*2);
  enemy.pos.y=floorHeight(enemy.pos.x,enemy.pos.z);enemy.facing=Math.atan2(player.pos.x-enemy.pos.x,player.pos.z-enemy.pos.z)+Math.PI;
  animateWizard(enemy,dt,moving?2:0,false,0);enemyCooldown-=dt;
  if(enemyCooldown<=0){
    enemyCooldown=2.7+Math.random()*1.2;const origin=staffPoint(enemy),target=player.pos.clone();target.x+=(Math.random()-.5)*2;target.z+=(Math.random()-.5)*2;
    const mesh=new THREE.Mesh(new THREE.IcosahedronGeometry(.18,1),new THREE.MeshBasicMaterial({color:'#fff0cb'}));mesh.position.copy(origin);scene.add(mesh);
    projectiles.push({mesh,start:origin,end:target,progress:0,duration:1.1,enemy:true,spell:'fire',velocity:target.clone().sub(origin).normalize().multiplyScalar(24),color:'#d2a076'});enemy.motion.recoil=.75;tone(200,.15,.04);
  }
}
function updateHealth(){ $('#player-health').style.width=`${playerHP}%`;$('#enemy-health').style.width=`${enemyHP}%`;$('#player-health').parentElement.setAttribute('aria-valuenow',playerHP);$('#enemy-health').parentElement.setAttribute('aria-valuenow',enemyHP); }
function setMode(next) {
  if(!world)return;
  if(next==='duel'&&inCity())social.setScene('meadow');
  mode=next;$('#game').classList.toggle('is-duel',mode==='duel');
  $('#sandbox-mode').classList.toggle('active',mode==='sandbox');$('#duel-mode').classList.toggle('active',mode==='duel');
  $('#sandbox-mode').setAttribute('aria-pressed',String(mode==='sandbox'));$('#duel-mode').setAttribute('aria-pressed',String(mode==='duel'));
  $('#duel-hud').hidden=mode!=='duel';enemy.mesh.visible=mode==='duel';
  playerWins=enemyWins=0;round=1;resetRound();
  toast(mode==='duel'?'练习对决开始 · 命中对手，Q 展开护盾':'回到自由沙盒 · 让好奇心带路',4000);
}
function clearMagic(){moon?.reset();post?.clear();moonInput=null;hitPause=moonCameraKick=0;enemyKnock.set(0,0,0);stopMoonCharge();for(const e of effects)disposeEffect(e.mesh);effects.length=0;for(const p of projectiles){scene.remove(p.mesh);p.mesh.geometry.dispose();p.mesh.material.dispose();}projectiles.length=0;magic.clear();frozenFor=0;$('#game').classList.remove('time-frozen');}
function resetRound() {
  clearMagic();roundOver=false;playerHP=enemyHP=100;enemyCooldown=3;updateHealth();
  player.pos.set(0,floorHeight(0,20),20);enemy.pos.set(0,floorHeight(0,-5),-5);desiredYaw=.23;desiredPitch=0;movementVelocity.set(0,0);dashTime=0;jumpHeight=jumpVelocity=0;casting=false;holdTime=0;activeCastSpell=-1;
  if(inCity()){player.pos.copy(social.active.spawn);desiredYaw=social.active.cameraYaw;desiredPitch=social.active.cameraPitch;}
  spellReadyTimes.fill(0);castCooldown=0;cameraTrauma=0;dashCooldown=0;shieldTime=0;hurtTime=0;player.motion.recoil=0;player.motion.charge=0;player.motion.speed=0;player.motion.stride=0;
  $('#score').textContent=`${playerWins} : ${enemyWins}`;$('#round').textContent=`三局两胜 · 第 ${round} 回合`;
}
function endRound(won) {
  if(roundOver)return;roundOver=true;casting=false;
  if(won)playerWins++;else enemyWins++;
  $('#score').textContent=`${playerWins} : ${enemyWins}`;
  const finished=playerWins>=2||enemyWins>=2;
  openModal(`<div class="modal-eyebrow">${finished?'DUEL COMPLETE':'A LITTLE MORE MAGIC'}</div><h2 class="modal-title">${finished?(won?'原野的新魔法师。':'下次再来一点魔法。'):(won?'漂亮的一击。':'休息一下，再试一次。')}</h2><p class="modal-description">${won?'你的魔法击败了练习对手。':'岚赢下了这一回合。移动躲避火球，按 Q 可以展开护盾。'}<br>当前比分 ${playerWins} : ${enemyWins}</p><div class="modal-actions"><button class="primary-button" id="next-round">${finished?'再玩一局':'下一回合'}</button><button class="secondary-button" id="back-sandbox">回到沙盒</button></div>`);
  $('#next-round').onclick=()=>{closeModal();if(finished){playerWins=enemyWins=0;round=1;}else round++;resetRound();};
  $('#back-sandbox').onclick=()=>{closeModal();setMode('sandbox');};
}
function resetWorld(){$('#game').classList.remove('exploring');world.reset();clearMagic();if(inCity())social.setScene(social.activeId);else resetRound();castCount=0;toast(inCity()?'回到广场入口 · 新朋友还在等你':'原野焕然一新 · 所有风景都回来了');}
function openModal(content){moon?.cancel();moonInput=null;stopMoonCharge();lastFocused=document.activeElement;casting=false;keys.clear();joy={x:0,y:0};$('#modal-content').innerHTML=content;if(!modal.open)modal.showModal();}
function closeModal(){modal.close();paused=false;$('#game').classList.remove('paused');if(lastFocused&&lastFocused!==canvas)lastFocused.focus();else canvas.focus({preventScroll:true});}
$('#modal-close').onclick=closeModal;
modal.addEventListener('click',e=>{if(e.target===modal){const r=modal.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)closeModal();}});
modal.addEventListener('close',()=>{paused=false;casting=false;$('#game').classList.remove('paused');if(roundOver){roundOver=false;if(mode==='duel'){if(playerWins>=2||enemyWins>=2){playerWins=enemyWins=0;round=1;}else round++;resetRound();}}});
function showHelp(){openModal(`<div class="modal-eyebrow">A SMALL FIELD GUIDE</div><h2 class="modal-title">每个人，都会一点魔法。</h2><p class="modal-description">在原野上点击想施法的位置。用火焰点燃草木，用冰霜覆盖大地，再用生长让一切回来。</p><div class="control-row"><span>移动 / 冲刺 / 跳跃</span><span><kbd>WASD</kbd><kbd>Shift</kbd><kbd>Space</kbd></span></div><div class="control-row"><span>月光斩 · 按住蓄力，松开重斩</span><kbd>F / 技能卡</kbd></div><div class="control-row"><span>火焰蓄力 / 其他法术持续施放</span><span><kbd>左键 / 按住</kbd></span></div><div class="control-row"><span>切换法术</span><span><kbd>1–0</kbd><kbd>滚轮</kbd></span></div><div class="control-row"><span>旋转镜头</span><span><kbd>右键拖动</kbd><kbd>← →</kbd></span></div><div class="control-row"><span>视角 / 对决护盾</span><span><kbd>V</kbd><kbd>Q</kbd></span></div><div class="control-row"><span>暂停 / 重置 / 声音</span><span><kbd>P</kbd><kbd>R</kbd><kbd>M</kbd></span></div><p class="setting-hint">手机上用左侧摇杆移动；按住魔法按钮蓄力，松开释放。冲刺与跳跃可组合使用。<br>对决为本地 AI 练习，三局两胜。试试生长法术恢复体力。</p><div class="modal-actions"><button id="help-done" class="primary-button">去原野试试</button></div>`);$('#help-done').onclick=closeModal;}
function showSettings(){openModal(`<div class="modal-eyebrow">MAKE YOURSELF AT HOME</div><h2 class="modal-title">你的原野，你的节奏。</h2><div class="setting-row"><label for="volume">魔法音量 <span id="volume-label">${Math.round(prefs.volume*100)}%</span></label><input id="volume" type="range" min="0" max="100" value="${prefs.volume*100}"></div><div class="setting-row"><label for="quality">画面质量</label><select id="quality"><option value="high" ${prefs.quality==='high'?'selected':''}>精致 · 动态阴影</option><option value="low" ${prefs.quality==='low'?'selected':''}>流畅 · 轻量渲染</option></select></div><div class="setting-row"><label for="sensitivity">镜头灵敏度 <span id="sensitivity-label">${prefs.sensitivity.toFixed(1)}</span></label><input id="sensitivity" type="range" min="5" max="20" value="${prefs.sensitivity*10}"></div><p class="setting-hint">设置自动保存在当前浏览器。右上角声音按钮可开启或关闭音效。</p><div class="modal-actions"><button id="settings-done" class="primary-button">继续探索</button></div>`);
  $('#volume').oninput=e=>{prefs.volume=Number(e.target.value)/100;$('#volume-label').textContent=`${e.target.value}%`;savePrefs();};$('#quality').onchange=e=>{prefs.quality=e.target.value;settingsQuality();savePrefs();};$('#sensitivity').oninput=e=>{prefs.sensitivity=Number(e.target.value)/10;$('#sensitivity-label').textContent=prefs.sensitivity.toFixed(1);savePrefs();};$('#settings-done').onclick=closeModal;
}
function showPause(){if(modal.open){closeModal();return;}paused=true;$('#game').classList.add('paused');openModal(`<div class="modal-eyebrow">TAKE A BREATH</div><h2 class="modal-title">魔法，也需要片刻休息。</h2><p class="modal-description">原野会在这里等你。准备好时，继续你的探索。</p><div class="modal-actions"><button id="resume" class="primary-button">继续游戏</button><button id="pause-help" class="secondary-button">操作指南</button></div>`);$('#resume').onclick=closeModal;$('#pause-help').onclick=helpForPlace;}
function confirmReset(){openModal(`<div class="modal-eyebrow">A FRESH START</div><h2 class="modal-title">让原野重新醒来？</h2><p class="modal-description">草木、建筑和地形将恢复原样，你会回到起点。已探索的法术记录会保留。</p><div class="modal-actions"><button id="confirm-reset" class="primary-button">重置原野</button><button id="cancel-reset" class="secondary-button">继续探索</button></div>`);$('#confirm-reset').onclick=()=>{closeModal();resetWorld();};$('#cancel-reset').onclick=closeModal;}
function helpForPlace(){
  if(!inCity()){showHelp();return;}
  openModal(`<div class="modal-eyebrow">A LITTLE GUIDE TO THE CITY</div><h2 class="modal-title">和城市里的朋友，玩起来。</h2><p class="modal-description">在三个街区自由漫游。靠近小波或无脸人后按 E，或点击下方的交谈按钮。</p><div class="control-row"><span>走动 / 冲刺 / 跳跃</span><span><kbd>WASD</kbd><kbd>Shift</kbd><kbd>Space</kbd></span></div><div class="control-row"><span>月光斩 / 前往原野试炼</span><span><kbd>按住 F</kbd><kbd>武器试炼</kbd></span></div><div class="control-row"><span>与附近的 NPC 交谈</span><kbd>E</kbd></div><div class="control-row"><span>观察街区 / 切换视角</span><span><kbd>右键拖动</kbd><kbd>V</kbd></span></div><div class="control-row"><span>街舞节奏</span><span><kbd>WASD</kbd><kbd>方向键</kbd></span></div><p class="setting-hint">左上角可切换角色与场景。猜拳三局两胜；街舞音符碰到横线时按下对应键。手机提供摇杆和屏幕按钮。魔法与巫师对决在「微光原野」中体验。</p><div class="modal-actions"><button id="help-done" class="primary-button">继续逛逛</button></div>`);$('#help-done').onclick=closeModal;
}
function resetForPlace(){
  if(!inCity()){confirmReset();return;}
  openModal(`<div class="modal-eyebrow">BACK TO THE ENTRANCE</div><h2 class="modal-title">回到街区入口？</h2><p class="modal-description">你和朋友们会回到初始位置，角色选择和小游戏成绩会保留。</p><div class="modal-actions"><button id="confirm-reset" class="primary-button">回到入口</button><button id="cancel-reset" class="secondary-button">继续漫游</button></div>`);$('#confirm-reset').onclick=()=>{closeModal();resetWorld();};$('#cancel-reset').onclick=closeModal;
}
$('#help').onclick=helpForPlace;$('#settings').onclick=showSettings;$('#pause').onclick=showPause;$('#reset').onclick=resetForPlace;
$('#sandbox-mode').onclick=()=>{if(mode!=='sandbox')setMode('sandbox');};$('#duel-mode').onclick=()=>{if(mode!=='duel')setMode('duel');};
$('.brand').onclick=e=>{e.preventDefault();if(world){setMode('sandbox');resetWorld();}};
$('#fullscreen').onclick=async()=>{try{if(document.fullscreenElement)await document.exitFullscreen();else await $('#game').requestFullscreen();}catch{toast('浏览器不支持此页面全屏，可使用浏览器的全屏功能');}};
canvas.addEventListener('pointermove',e=>{
  const r=canvas.getBoundingClientRect();pointer.set((e.clientX-r.left)/r.width*2-1,-(e.clientY-r.top)/r.height*2+1);pointerHasMoved=true;
  if(orbiting){desiredYaw-=(e.clientX-lastPointerX)*.0045*prefs.sensitivity;desiredPitch=THREE.MathUtils.clamp(desiredPitch+(e.clientY-lastPointerY)*.003*prefs.sensitivity,-.4,.72);pointer.set(0,-.04);}
  $('#reticle').style.left=orbiting?'50%':`${(pointer.x+1)*50}%`;$('#reticle').style.top=orbiting?'52%':`${(1-pointer.y)*50}%`;
  lastPointerX=e.clientX;lastPointerY=e.clientY;
});
canvas.addEventListener('pointerdown',e=>{
  if(!world||modal.open)return;canvas.focus({preventScroll:true});const r=canvas.getBoundingClientRect();
  pointer.set((e.clientX-r.left)/r.width*2-1,-(e.clientY-r.top)/r.height*2+1);pointerHasMoved=true;updateAim();
  if(e.button===2){orbiting=true;lastPointerX=e.clientX;lastPointerY=e.clientY;canvas.setPointerCapture(e.pointerId);}
  else if(e.button===0){canvas.setPointerCapture(e.pointerId);beginCast(e.pointerId);}
});
window.addEventListener('pointerup',e=>{if(moonInput===e.pointerId){moon.release();moonInput=null;}else releaseCast(e);orbiting=false;});window.addEventListener('pointercancel',()=>{moon?.cancel();moonInput=null;stopMoonCharge();casting=false;activeCastSpell=-1;castPointerId=null;orbiting=false;joy={x:0,y:0};});
canvas.addEventListener('contextmenu',e=>e.preventDefault());
canvas.addEventListener('wheel',e=>{e.preventDefault();if(!modal.open)selectSpell(selected+(e.deltaY>0?1:-1));},{passive:false});
window.addEventListener('keydown',e=>{
  if(social?.isInteracting()||e.target instanceof HTMLInputElement||e.target instanceof HTMLSelectElement)return;
  if((e.target instanceof HTMLButtonElement||e.target instanceof HTMLAnchorElement)&&['Space','Enter'].includes(e.code))return;
  if(modal.open){if(e.code==='KeyP'){e.preventDefault();closeModal();}return;}
  if(['Space','ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(e.code)&&e.target===canvas)e.preventDefault();
  if(e.repeat){keys.add(e.code);return;}
  const digits=['Digit1','Digit2','Digit3','Digit4','Digit5','Digit6','Digit7','Digit8','Digit9','Digit0'];
  if(digits.includes(e.code)){selectSpell(digits.indexOf(e.code),true);return;}
  switch(e.code){case 'KeyF':e.preventDefault();beginMoon('KeyF');break;case 'Space':e.preventDefault();jump();break;case 'ShiftLeft':case 'ShiftRight':keys.add(e.code);dash();break;case 'KeyV':firstPerson=!firstPerson;toast(firstPerson?'第一人称视角 · V 切回第三人称':'第三人称视角');break;case 'KeyM':toggleSound();break;case 'KeyH':helpForPlace();break;case 'KeyP':showPause();break;case 'Escape':showPause();break;case 'KeyR':resetForPlace();break;case 'KeyQ':shield();break;case 'KeyE':if(inCity())social.interact();break;default:keys.add(e.code);}
});
window.addEventListener('keyup',e=>{keys.delete(e.code);if(e.code==='KeyF'&&moonInput==='KeyF'){moon.release();moonInput=null;}});
window.addEventListener('blur',()=>{moon?.cancel();moonInput=null;stopMoonCharge();keys.clear();casting=false;orbiting=false;joy={x:0,y:0};});
document.addEventListener('visibilitychange',()=>{if(document.hidden){moon?.cancel();moonInput=null;stopMoonCharge();keys.clear();casting=false;}});
window.addEventListener('resize',()=>{if(renderer){camera.aspect=innerWidth/innerHeight;camera.updateProjectionMatrix();settingsQuality();}});
const joystick=$('#joystick');
joystick.addEventListener('pointerdown',e=>{e.preventDefault();joystick.setPointerCapture(e.pointerId);const r=joystick.getBoundingClientRect();touchStart={x:r.left+r.width/2,y:r.top+r.height/2};moveJoystick(e);});
function moveJoystick(e){if(!touchStart)return;const dx=e.clientX-touchStart.x,dy=e.clientY-touchStart.y,len=Math.max(30,Math.hypot(dx,dy));joy={x:dx/len,y:dy/len};joystick.firstElementChild.style.transform=`translate(${joy.x*22}px,${joy.y*22}px)`;}
joystick.addEventListener('pointermove',moveJoystick);joystick.addEventListener('pointerup',()=>{touchStart=null;joy={x:0,y:0};joystick.firstElementChild.style.transform='';});joystick.addEventListener('pointercancel',()=>{touchStart=null;joy={x:0,y:0};joystick.firstElementChild.style.transform='';});
$('#mobile-jump').onclick=jump;$('#mobile-shield').onclick=shield;$('#mobile-dash').onclick=dash;$('#mobile-cast').addEventListener('pointerdown',e=>{e.preventDefault();e.currentTarget.setPointerCapture(e.pointerId);if(inCity())social.interact();else beginCast(e.pointerId);});
boot();
