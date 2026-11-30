import * as THREE from './vendor/three.module.js';
import { createMoonFX } from './moon-vfx.js';
import { createCombatPose } from './combat-pose.js';

const smooth=t=>{t=Math.max(0,Math.min(1,t));return t*t*(3-2*t);};
export function moonPower(charge){
  const p=smooth(charge),full=charge>=.94;
  return {power:p,full,damage:Math.round(32+68*p+(full?18:0)),width:4.2+3.6*p,range:17+16*p,speed:24+16*p,cooldown:full?1.05:.58};
}
export function sweptDistance(point,a,b){
  const dx=b.x-a.x,dz=b.z-a.z,l=dx*dx+dz*dz;
  const t=l>1e-8?Math.max(0,Math.min(1,((point.x-a.x)*dx+(point.z-a.z)*dz)/l)):0;
  return Math.hypot(point.x-a.x-dx*t,point.z-a.z-dz*t);
}

export function createMoonSkill({scene,player,magic,world,getAim,getYaw,getScene,getMode,getEnemy,groundHeight,onDamage=()=>{},onImpact=()=>{},onSound=()=>{},onStatus=()=>{},onLunge=()=>{}}){
  const fx=createMoonFX(scene,magic),pose=createCombatPose(player),waves=[],dummies=[],floating=[];
  const practice=new THREE.Group();practice.name='Moonlight training';scene.add(practice);
  const uiRoot=document.createElement('div');uiRoot.className='moon-world-labels';document.querySelector('#game').append(uiRoot);
  const stemMat=new THREE.MeshStandardMaterial({color:'#7b6044',roughness:.9}),woodMat=new THREE.MeshStandardMaterial({color:'#b2986d',roughness:.85}),metalMat=new THREE.MeshStandardMaterial({color:'#84968a',metalness:.48,roughness:.5}),targetMat=new THREE.MeshStandardMaterial({color:'#9cd8db',emissive:'#77c4cf',emissiveIntensity:.25,roughness:.45});
  const materialList=[stemMat,woodMat,metalMat,targetMat],geometries=[];
  function part(parent,geometry,material,x,y,z){geometries.push(geometry);const mesh=new THREE.Mesh(geometry,material);mesh.position.set(x,y,z);mesh.castShadow=true;mesh.receiveShadow=true;parent.add(mesh);return mesh;}
  for(const [i,x,z] of [[0,-2.9,6],[1,0,.5],[2,2.9,-5]]){
    const root=new THREE.Group();root.position.set(x,groundHeight(x,z),z);practice.add(root);
    part(root,new THREE.CylinderGeometry(.13,.2,2.7,7),stemMat,0,1.35,0);
    part(root,new THREE.BoxGeometry(.85,1.18,.48),woodMat,0,1.67,0);
    part(root,new THREE.BoxGeometry(1.95,.2,.24),woodMat,0,2.05,0);
    part(root,new THREE.SphereGeometry(.25,10,8),metalMat,0,2.6,0);
    part(root,new THREE.TorusGeometry(.27,.045,5,24),targetMat,0,1.85,.28);
    part(root,new THREE.CylinderGeometry(.6,.72,.16,12),metalMat,0,.08,0);
    const label=document.createElement('div');label.className='moon-target-label';label.innerHTML=`<span>试炼木桩 ${i+1}</span><div><i></i></div>`;uiRoot.append(label);
    dummies.push({root,label,health:90,max:90,home:root.position.clone(),recovery:0,shake:0});
  }
  const shards=new THREE.InstancedMesh(new THREE.BoxGeometry(1,1,1),woodMat,96);shards.castShadow=true;shards.frustumCulled=false;scene.add(shards);
  const debris=Array.from({length:96},()=>({life:0,pos:new THREE.Vector3(),v:new THREE.Vector3(),rotation:new THREE.Euler(),scale:new THREE.Vector3()})),dummyMatrix=new THREE.Object3D();let debrisCursor=0;
  for(let i=0;i<96;i++){dummyMatrix.scale.setScalar(0);dummyMatrix.updateMatrix();shards.setMatrixAt(i,dummyMatrix.matrix);}
  let phase='idle',age=0,held=0,charge=0,cooldown=0,enabled=true,launched=false,time=0,lastStatus='',disposed=false;
  let facing=new THREE.Vector3(0,0,-1),castPosition=new THREE.Vector3(),attacks=0,lastDamage=0,totalHits=0,combo=0,comboLife=0,lungeProgress=0;
  const origin=new THREE.Vector3(),tip=new THREE.Vector3(),screen=new THREE.Vector3();
  function report(){const value={enabled,phase,charge,cooldown,full:charge>=.94,damage:lastDamage,hits:totalHits,attacks,combo};const signature=`${enabled}:${phase}:${Math.round(charge*100)}:${Math.ceil(cooldown*10)}:${lastDamage}:${totalHits}:${combo}`;if(signature!==lastStatus){lastStatus=signature;onStatus(value);}}
  function direction(){const target=getAim();facing.copy(target).sub(player.pos);facing.y=0;if(facing.lengthSq()<.05)facing.set(-Math.sin(getYaw()),0,-Math.cos(getYaw()));facing.normalize();return facing;}
  function begin(){
    if(disposed||cooldown>0||!['idle','recover'].includes(phase))return false;
    enabled=true;pose.setEnabled(true);phase='charge';age=held=charge=0;launched=false;direction();player.facing=Math.atan2(facing.x,facing.z)+Math.PI;onSound('charge',0);report();return true;
  }
  function release(){if(phase!=='charge')return false;charge=Math.min(1,held/1.12);phase='windup';age=0;direction();castPosition.copy(player.pos);report();return true;}
  function cancel(){if(['charge','windup'].includes(phase)){onSound('cancel');phase='idle';age=held=charge=0;pose.reset();report();}}
  function setEnabled(value){enabled=!!value;pose.setEnabled(enabled);if(!enabled)cancel();report();}
  function launch(){
    if(launched)return;launched=true;attacks++;
    const power=moonPower(charge),hilt=pose.getOrigin(origin),ground=player.pos.clone();ground.y=groundHeight(ground.x,ground.z);
    const start=player.pos.clone().addScaledVector(facing,1.1);start.y=ground.y+.85;
    fx.release({origin:hilt.clone(),ground,direction:facing.clone(),power:power.power});
    const handle=fx.spawnWave({origin:start.clone(),direction:facing.clone(),power:power.power,speed:power.speed,maxDistance:power.range});
    waves.push({pos:start,previous:start.clone(),direction:facing.clone(),travel:0,elapsed:0,...power,handle,hitSet:new Set(),enemyHit:false,scars:0});
    cooldown=power.cooldown;lungeProgress=0;comboLife=2.6;onSound('release',power.power);onImpact({kind:'release',point:hilt.clone(),power:power.power});
  }
  function damageText(point,text,heavy){
    const el=document.createElement('div');el.className=`moon-damage${heavy?' heavy':''}`;el.textContent=text;uiRoot.append(el);floating.push({el,point:point.clone(),age:0});
    while(floating.length>10)floating.shift().el.remove();
  }
  function breakDummy(target,wave){
    target.root.visible=false;target.recovery=5;
    for(let n=0;n<22;n++){
      const d=debris[debrisCursor++%96];d.life=1.7+Math.random()*.7;d.pos.copy(target.home).add(new THREE.Vector3((Math.random()-.5)*.9,.5+Math.random()*2,(Math.random()-.5)*.5));
      d.v.copy(wave.direction).multiplyScalar(4+wave.power*8);d.v.x+=(Math.random()-.5)*6;d.v.z+=(Math.random()-.5)*6;d.v.y=3+Math.random()*5;
      d.scale.set(.1+Math.random()*.2,.14+Math.random()*.3,.12+Math.random()*.18);d.rotation.set(Math.random()*3,Math.random()*3,Math.random()*3);
    }
  }
  function contact(point,wave,damage){
    lastDamage=damage;totalHits++;combo++;comboLife=2.6;
    const ground=point.clone();ground.y=groundHeight(ground.x,ground.z);fx.impact({point:point.clone(),ground,direction:wave.direction.clone(),power:wave.power});
    damageText(point.clone().add(new THREE.Vector3(0,1.6,0)),damage,wave.full);
    onSound('impact',wave.power);onImpact({kind:'hit',point:point.clone(),power:wave.power,full:wave.full});report();
  }
  function update(dt,simulationDt=dt){
    if(disposed||!(dt>0))return;time+=dt;cooldown=Math.max(0,cooldown-dt);comboLife-=dt;if(comboLife<=0)combo=0;
    const poseDt=['charge','windup'].includes(phase)?dt:simulationDt;age+=poseDt;
    if(phase==='charge'){
      held+=dt;charge=Math.min(1,held/1.12);direction();player.facing=Math.atan2(facing.x,facing.z)+Math.PI;
      if(simulationDt>0)fx.charge({origin:pose.getOrigin(origin).clone(),ground:player.pos.clone(),direction:facing.clone(),power:moonPower(charge).power,dt:simulationDt});
    }else if(phase==='windup'&&age>=.065){phase='slash';age=0;launch();}
    else if(phase==='slash'&&age>=.22){phase='recover';age=0;}
    else if(phase==='recover'&&age>=.34){phase='idle';age=0;charge=held=0;}
    if(phase==='slash'){const p=smooth(age/.22),step=p-lungeProgress;lungeProgress=p;if(step>0)onLunge(facing.clone().multiplyScalar(step*(.65+charge*.75)));}
    const practiceVisible=getScene()==='meadow'&&getMode()!=='duel';practice.visible=practiceVisible;shards.visible=practiceVisible;
    if(simulationDt>0){
      for(let i=waves.length-1;i>=0;i--){
        const w=waves[i];w.previous.copy(w.pos);const step=Math.min(w.speed*simulationDt,w.range-w.travel);w.travel+=step;w.pos.addScaledVector(w.direction,step);w.elapsed+=simulationDt;
        w.pos.y=groundHeight(w.pos.x,w.pos.z)+.85;
        w.handle.update(w.pos,w.travel/w.range,simulationDt);
        if(getScene()==='meadow'){
          w.scars+=w.speed*simulationDt;
          if(w.scars>=1.8){w.scars=0;const affected=world.hit(w.pos,w.width*.42,{id:'cleave',moon:true,power:w.power,direction:w.direction,hitSet:w.hitSet});if(affected&&w.elapsed>.05){onImpact({kind:'scenery',point:w.pos.clone(),power:w.power});}}
          if(practiceVisible)for(const target of dummies){
            if(target.health<=0||w.hitSet.has(target)||sweptDistance(target.root.position,w.previous,w.pos)>w.width*.5+.3)continue;
            w.hitSet.add(target);target.health=Math.max(0,target.health-w.damage);target.shake=.3;contact(target.home,w,w.damage);if(target.health<=0)breakDummy(target,w);
          }
          const enemy=getEnemy();
          if(enemy&&!w.enemyHit&&sweptDistance(enemy.position,w.previous,w.pos)<w.width*.5+.5){w.enemyHit=true;onDamage(w.damage,w.direction.clone(),w.power);contact(enemy.position,w,w.damage);}
        }
        if(w.travel>=w.range){w.handle.dispose();waves.splice(i,1);}
      }
      for(let i=0;i<debris.length;i++){
        const d=debris[i];d.life-=simulationDt;
        if(d.life>0){d.v.y-=simulationDt*14;d.pos.addScaledVector(d.v,simulationDt);const floor=groundHeight(d.pos.x,d.pos.z)+.1;if(d.pos.y<floor){d.pos.y=floor;d.v.y=Math.abs(d.v.y)*.28;d.v.x*=.8;d.v.z*=.8;}d.rotation.x+=simulationDt*5;d.rotation.z+=simulationDt*3;dummyMatrix.position.copy(d.pos);dummyMatrix.rotation.copy(d.rotation);dummyMatrix.scale.copy(d.scale).multiplyScalar(Math.min(1,d.life*3));}
        else dummyMatrix.scale.setScalar(0);
        dummyMatrix.updateMatrix();shards.setMatrixAt(i,dummyMatrix.matrix);
      }shards.instanceMatrix.needsUpdate=true;
      for(const target of dummies){
        if(target.recovery>0){target.recovery-=simulationDt;if(target.recovery<=0){target.health=target.max;target.root.visible=true;}}
        target.shake=Math.max(0,target.shake-simulationDt);target.root.rotation.z=Math.sin(time*46)*target.shake*.15;
        target.label.querySelector('i').style.width=`${target.health/target.max*100}%`;
      }
    }
    fx.update(simulationDt);report();
  }
  function applyPose(dt){const progress=phase==='slash'?Math.min(1,age/.22):phase==='recover'?Math.min(1,age/.34):phase==='windup'?Math.min(1,age/.065):0;pose.update(dt,{phase,charge,progress});}
  function updateLabels(camera,dt=1/60){
    const visible=practice.visible;
    for(const target of dummies){screen.copy(target.home).y+=3.3;screen.project(camera);target.label.hidden=!visible||target.health<=0||screen.z>1||screen.z< -1||Math.abs(screen.x)>1||Math.abs(screen.y)>1;if(!target.label.hidden){target.label.style.left=`${(screen.x+1)*50}%`;target.label.style.top=`${(1-screen.y)*50}%`;}}
    for(let i=floating.length-1;i>=0;i--){const f=floating[i];f.age+=dt;screen.copy(f.point);screen.y+=f.age*.9;screen.project(camera);f.el.style.left=`${(screen.x+1)*50}%`;f.el.style.top=`${(1-screen.y)*50}%`;f.el.style.opacity=Math.min(1,(1-f.age)*2);if(f.age>=1){f.el.remove();floating.splice(i,1);}}
  }
  function reset(){phase='idle';age=held=charge=cooldown=0;launched=false;for(const w of waves)w.handle.dispose();waves.length=0;fx.clear();pose.reset();for(const d of dummies){d.health=d.max;d.recovery=0;d.root.visible=true;d.root.position.copy(d.home);}for(let i=0;i<debris.length;i++){debris[i].life=0;dummyMatrix.scale.setScalar(0);dummyMatrix.updateMatrix();shards.setMatrixAt(i,dummyMatrix.matrix);}shards.instanceMatrix.needsUpdate=true;for(const f of floating)f.el.remove();floating.length=0;combo=totalHits=lastDamage=0;report();}
  return {begin,release,cancel,setEnabled,update,applyPose,updateLabels,reset,
    get enabled(){return enabled;},get phase(){return phase;},get charge(){return charge;},get busy(){return ['windup','slash','recover'].includes(phase);},
    get movementScale(){return phase==='charge'?.3:phase==='windup'||phase==='slash'?.05:phase==='recover'?.5:1;},
    get stats(){return {phase,charge,cooldown,attacks,hits:totalHits,lastDamage,waves:waves.length,practiceTargets:dummies.map(d=>d.health)};},
    dispose(){if(disposed)return;disposed=true;reset();fx.dispose();pose.dispose();uiRoot.remove();practice.removeFromParent();shards.removeFromParent();shards.geometry.dispose();for(const g of geometries)g.dispose();for(const m of materialList)m.dispose();},
  };
}
