import * as THREE from './vendor/three.module.js';
import { GLTFLoader } from './vendor/addons/loaders/GLTFLoader.js';
import { clone as cloneSkeleton } from './vendor/addons/utils/SkeletonUtils.js';
import { damp } from './motion.js';

export const avatarCatalog = [
  {id:'zorro',name:'佐罗',en:'THE MASKED HERO',caption:'戴上面具，开启城市漫游。',color:'#c3a76e',src:'assets/zorro.glb'},
  {id:'po',name:'天线宝宝',en:'THE LITTLE DANCER',caption:'带着好奇心，跟上每一个节拍。',color:'#d17c70',src:'assets/po.glb'},
  {id:'noface',name:'无脸人',en:'THE QUIET FRIEND',caption:'安静的旅人，也有自己的节奏。',color:'#9f99b5',src:'assets/noface.glb'},
  {id:'wizard',name:'原野巫师',en:'THE MEADOW WIZARD',caption:'回到熟悉的原野魔法。',color:'#87976c'},
];
const gltfCache=new Map(),portraitCache=new Map();
const loader=new GLTFLoader();
export function loadGLB(path){
  const url=new URL(path,import.meta.url).href;
  if(!gltfCache.has(url))gltfCache.set(url,loader.loadAsync(url).catch(error=>{gltfCache.delete(url);throw error;}));
  return gltfCache.get(url);
}

export async function createAvatar(id,{height=3.3}={}) {
  const definition=avatarCatalog.find(a=>a.id===id);
  if(!definition?.src)throw new Error(`Unknown model: ${id}`);
  const gltf=await loadGLB(definition.src),model=cloneSkeleton(gltf.scene),root=new THREE.Group(),visual=new THREE.Group();
  root.name=`Avatar · ${definition.name}`;visual.name='Model orientation';root.add(visual);visual.add(model);
  model.updateMatrixWorld(true);
  const bounds=new THREE.Box3().setFromObject(model),size=bounds.getSize(new THREE.Vector3()),center=bounds.getCenter(new THREE.Vector3());
  const scale=height/Math.max(.01,size.y);
  model.position.add(new THREE.Vector3(-center.x,-bounds.min.y,-center.z));visual.scale.setScalar(scale);visual.rotation.y=Math.PI;
  const clonedMaterials=[];
  model.traverse(node=>{
    if(!node.isMesh)return;
    node.castShadow=true;node.receiveShadow=true;
    const copy=material=>{const m=material.clone();m.envMapIntensity=.7;if(m.metalness>.65)m.metalness=.55;clonedMaterials.push(m);return m;};
    node.material=Array.isArray(node.material)?node.material.map(copy):copy(node.material);
    node.frustumCulled=!node.isSkinnedMesh;
  });
  const mixer=gltf.animations.length?new THREE.AnimationMixer(model):null,actions=new Map();
  for(const clip of gltf.animations)actions.set(clip.name.toLowerCase(),mixer.clipAction(clip));
  let actionName='',currentAction=null,gestureTime=0,danceState=null,phase=0,speedValue=0;
  const baseHand=model.getObjectByName('hand.R')||model.getObjectByName('handR')||model.getObjectByName('RightHand')||model.getObjectByName('mixamorigRightHand');
  const socket=new THREE.Object3D();socket.name='Spell hand socket';
  if(baseHand)baseHand.add(socket);
  root.updateMatrixWorld(true);
  const armPivots=[];
  if(!mixer){
    // Separate authored hand/arm parts retain their world transforms when grouped.
    // Gentle puppet gestures complement these unrigged, sculpted NPC models.
    const armParts=[],palmParts=[],coalParts=[];
    const sourceCenter=node=>model.worldToLocal(new THREE.Box3().setFromObject(node).getCenter(new THREE.Vector3()));
    model.updateMatrixWorld(true);
    model.traverse(node=>{
      if(!node.isMesh)return;
      if(/手套|小手掌|细手指|前伸的手臂|红衣袖手臂|红衣圆肩/.test(node.name))armParts.push(node);
      if(/小手掌|一体红色手套/.test(node.name))palmParts.push(node);
      if(/煤球精灵/.test(node.name))coalParts.push(node);
    });
    function makePuppet(parts,side){
      if(!parts.length)return;
      const pivot=new THREE.Group();pivot.name=side===0?'Held spirit and hands':`Puppet arm ${side<0?'R':'L'}`;
      const shoulder=parts.find(node=>/圆肩/.test(node.name));
      if(shoulder)pivot.position.copy(sourceCenter(shoulder));
      else{
        const armBox=new THREE.Box3();
        for(const part of parts.filter(node=>/前伸的手臂|袖手臂/.test(node.name)))armBox.union(new THREE.Box3().setFromObject(part));
        if(armBox.isEmpty())for(const part of parts)armBox.union(new THREE.Box3().setFromObject(part));
        const top=new THREE.Vector3((armBox.min.x+armBox.max.x)/2,armBox.max.y,(armBox.min.z+armBox.max.z)/2);
        model.worldToLocal(top);pivot.position.copy(top);pivot.position.y-=size.y*.015;
        if(side===0)pivot.position.x=center.x;
      }
      model.add(pivot);model.updateMatrixWorld(true);
      for(const part of parts)pivot.attach(part);
      armPivots.push({pivot,side});
    }
    if(id==='noface'){
      // Both palms and every coal-spirit detail move as one offering gesture.
      // The authored eyes/hair remain attached to their held prop.
      makePuppet([...armParts,...coalParts],0);
    }else{
      for(const side of [-1,1])makePuppet(armParts.filter(node=>Math.sign(sourceCenter(node).x-center.x)===side),side);
    }
    if(!baseHand){
      model.updateMatrixWorld(true);
      // These +Z-facing source models have their anatomical right hand at -X.
      // visual's half-turn brings that hand to the avatar root's +X side.
      const palm=palmParts.filter(node=>sourceCenter(node).x<center.x).sort((a,b)=>sourceCenter(a).x-sourceCenter(b).x)[0];
      if(palm){
        palm.geometry.computeBoundingBox();socket.position.copy(palm.geometry.boundingBox.getCenter(new THREE.Vector3()));palm.add(socket);
      }else{
        const right=armPivots.find(arm=>arm.side<0)||armPivots[0];
        if(right)right.pivot.add(socket);else root.add(socket);
      }
    }
  }
  if(!socket.parent)root.add(socket);
  root.updateMatrixWorld(true);
  function play(name){
    if(!mixer||name===actionName)return;
    const next=actions.get(name.toLowerCase())||actions.get('idle');if(!next)return;
    const previous=currentAction;next.reset().setEffectiveWeight(1).setEffectiveTimeScale(1).fadeIn(.18).play();if(previous&&previous!==next)previous.fadeOut(.18);
    currentAction=next;actionName=name;
  }
  play('idle');
  return {id,root,model,height,mixer,socket,definition,
    gesture(duration=1.6){gestureTime=duration;play('wave');},
    dance(state){danceState=state?.active?state:null;},
    update(dt,{speed=0,charge=0,recoil=0,landing=0}={}){
      if(!(dt>0))return;
      phase+=dt;gestureTime=Math.max(0,gestureTime-dt);speedValue=damp(speedValue,speed,12,dt);
      const dancing=!!danceState,name=dancing?'dance':gestureTime>0?'wave':speedValue>7?'run':speedValue>.25?'walk':'idle';
      play(name);
      if(currentAction&&(name==='walk'||name==='run'))currentAction.timeScale=Math.max(.55,Math.min(1.7,speedValue/(name==='run'?8:4.8)));
      mixer?.update(dt);
      const beat=danceState?.beat??phase*2.2;
      root.position.x=dancing?Math.sin(beat*Math.PI)*.13:0;
      root.position.y=(dancing?Math.abs(Math.sin(beat*Math.PI))*.13:!mixer?Math.abs(Math.sin(phase*(speedValue>.3?7:1.5)))*Math.min(.045,speedValue*.015+.012):0)-landing*.05;
      root.rotation.z=damp(root.rotation.z,dancing?Math.sin(beat*Math.PI)*.075:!mixer&&speedValue>.3?Math.sin(phase*8)*.035:0,12,dt);
      root.rotation.x=damp(root.rotation.x,-Math.min(.07,speedValue*.009)+charge*.035-recoil*.035,12,dt);
      visual.rotation.y=Math.PI+(dancing?Math.sin(beat*Math.PI*.5)*.28:0);
      for(const {pivot,side} of armPivots){pivot.rotation.z=damp(pivot.rotation.z,dancing?side*(.1+Math.sin(beat*Math.PI)*.22):gestureTime>0?side*.25:0,9,dt);pivot.rotation.x=damp(pivot.rotation.x,gestureTime>0?-.32+Math.sin(phase*9)*.12:dancing?Math.sin(beat*Math.PI+side)*.18:0,9,dt);}
    },
    dispose(){mixer?.stopAllAction();if(mixer)mixer.uncacheRoot(model);root.removeFromParent();for(const material of clonedMaterials)material.dispose();},
  };
}

export async function avatarPortrait(id) {
  if(portraitCache.has(id))return portraitCache.get(id);
  if(id==='wizard')return null;
  const avatar=await createAvatar(id),scene=new THREE.Scene(),camera=new THREE.PerspectiveCamera(31,1,.1,30);
  avatar.root.rotation.y=Math.PI;scene.add(avatar.root);
  scene.add(new THREE.HemisphereLight('#fff7e6','#667e72',2.5));
  const sun=new THREE.DirectionalLight('#fff0d5',2.8);sun.position.set(-3,5,4);scene.add(sun);
  camera.position.set(1.8,2,6.2);camera.lookAt(0,1.72,0);
  const renderer=new THREE.WebGLRenderer({antialias:true,alpha:true});renderer.setSize(256,256);renderer.setPixelRatio(1);renderer.outputColorSpace=THREE.SRGBColorSpace;renderer.toneMapping=THREE.ACESFilmicToneMapping;
  renderer.render(scene,camera);const image=renderer.domElement.toDataURL('image/png');renderer.dispose();avatar.dispose();portraitCache.set(id,image);return image;
}
