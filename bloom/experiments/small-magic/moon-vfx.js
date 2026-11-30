import * as THREE from './vendor/three.module.js';

const UP=new THREE.Vector3(0,1,0),Z=new THREE.Vector3(0,0,1),TAU=Math.PI*2;
const clamp=THREE.MathUtils.clamp;
const VERTEX=`varying vec2 vUv;
void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}`;
const NOISE=`
float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453123);}
float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.0-2.0*f);return mix(mix(hash(i),hash(i+vec2(1.,0.)),f.x),mix(hash(i+vec2(0.,1.)),hash(i+vec2(1.)),f.x),f.y);}
float fbm(vec2 p){return noise(p)*.57+noise(p*2.07+13.1)*.28+noise(p*4.13+7.4)*.15;}`;
const BLADE_FRAGMENT=`
varying vec2 vUv;uniform float uTime,uOpacity,uPower,uLayer,uDissolve;
${NOISE}
void main(){
  float taper=pow(max(0.,sin(vUv.x*3.14159265)),.38);
  float across=1.-abs(vUv.y-.5)*2.;
  float edge=smoothstep(0.,.1,vUv.y)*(1.-smoothstep(.83,1.,vUv.y));
  float stream=fbm(vec2(vUv.x*24.-uTime*7.,vUv.y*7.+uTime*.9));
  float filaments=pow(max(0.,sin(vUv.x*97.-uTime*37.+stream*5.+vUv.y*12.)),10.);
  float core=pow(max(0.,across),5.);
  float erosion=smoothstep(uDissolve-.18,uDissolve+.16,stream*.72+across*.36);
  vec3 blue=vec3(.10,.52,2.3),cyan=vec3(.24,2.6,4.6),ivory=vec3(6.8,7.0,5.9);
  vec3 color=mix(blue,cyan,smoothstep(.06,.65,across));
  color=mix(color,ivory,core*.9);color+=vec3(.18,1.0,1.5)*filaments;
  color=mix(color,vec3(.7,.32,2.7),uLayer*.56);
  float alpha=uOpacity*taper*edge*erosion*(.63+stream*.37);
  if(alpha<.003)discard;
  gl_FragColor=vec4(color*(.86+uPower*.26),alpha);
  #include <colorspace_fragment>
}`;
const FLOOR_FRAGMENT=`
varying vec2 vUv;uniform float uTime,uOpacity,uPower,uProgress,uKind;
${NOISE}
void main(){
  vec2 p=vUv*2.-1.;float r=length(p),a=atan(p.y,p.x);
  float wave=fbm(p*7.-vec2(uTime*.8,-uTime*.5));
  float alpha;vec3 color;
  if(uKind<.5){
    float ring=(1.-smoothstep(.008,.023,abs(r-.72)))+(1.-smoothstep(.006,.014,abs(r-.9)))*.35;
    float runes=pow(max(0.,cos(a*12.+uTime*.7)),24.)*smoothstep(.63,.68,r)*(1.-smoothstep(.82,.86,r));
    alpha=(ring+runes*.7)*(1.-smoothstep(.95,1.,r))*uOpacity;
    color=vec3(.13,1.25,2.5)*(1.+uPower*.8);
  }else if(uKind<1.5){
    float front=exp(-pow((r-.7-wave*.028)/.045,2.));
    float ripples=pow(max(0.,sin(r*55.-uTime*13.)),7.)*smoothstep(.2,.45,r)*(1.-smoothstep(.58,.72,r));
    alpha=(front+ripples*.17)*(1.-smoothstep(.88,1.,r))*uOpacity;
    color=mix(vec3(.15,.6,1.6),vec3(.75,2.4,3.6),front);
  }else{
    float crack=exp(-pow((p.y-sin(p.x*4.)*.09-wave*.05)/.023,2.));
    float splits=exp(-pow((abs(p.y)-abs(p.x)*.25)/.015,2.))*.3;
    alpha=(crack+splits)*pow(max(0.,1.-abs(p.x)),.45)*(1.-uProgress)*uOpacity;
    color=mix(vec3(.12,.45,1.3),vec3(.6,2.,3.3),crack);
  }
  if(alpha<.003)discard;gl_FragColor=vec4(color,alpha);
  #include <colorspace_fragment>
}`;
const FLARE_FRAGMENT=`
varying vec2 vUv;uniform float uTime,uOpacity,uPower;
void main(){vec2 p=vUv*2.-1.;float r=length(p);
float core=exp(-r*r*24.);float halo=exp(-r*r*5.)*.2;
float rays=exp(-abs(p.y)*38.)*exp(-abs(p.x)*2.5)+exp(-abs(p.x)*65.)*exp(-abs(p.y)*4.);
float alpha=(core+halo+rays*.6)*uOpacity*(1.-smoothstep(.7,1.,r));
if(alpha<.003)discard;gl_FragColor=vec4(mix(vec3(.3,1.3,3.),vec3(7.,7.4,6.5),core)*(1.+uPower*.25),alpha);
#include <colorspace_fragment>
}`;

// A curved sheet whose ends taper to points: a visible blade silhouette, rather
// than a glowing hoop. UV.x follows the cut and UV.y crosses its cutting edge.
function crescentGeometry(width=.42){
  const vertices=[],uvs=[],indices=[],segments=88,radius=2.85;
  for(let i=0;i<=segments;i++){
    const t=i/segments,a=-Math.PI/2+t*Math.PI,thickness=width*Math.pow(Math.sin(t*Math.PI),.6);
    for(let side=0;side<2;side++){
      const r=radius-thickness*side;
      vertices.push(Math.sin(a)*r,(Math.cos(a)-.28)*r*.48,0);uvs.push(t,side);
    }
    if(i<segments){const n=i*2;indices.push(n,n+1,n+2,n+2,n+1,n+3);}
  }
  const geometry=new THREE.BufferGeometry();geometry.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));geometry.setAttribute('uv',new THREE.Float32BufferAttribute(uvs,2));geometry.setIndex(indices);geometry.computeVertexNormals();return geometry;
}

export function createMoonFX(scene,magic){
  const root=new THREE.Group();root.name='Moonlight · layered weapon effects';scene.add(root);
  const geometries=new Set(),materials=new Set(),effects=[],waves=new Set();
  const bladeGeometry=crescentGeometry(.48),fineBladeGeometry=crescentGeometry(.105),plane=new THREE.PlaneGeometry(2,2),coreGeometry=new THREE.OctahedronGeometry(.12,1);
  [bladeGeometry,fineBladeGeometry,plane,coreGeometry].forEach(g=>geometries.add(g));
  let time=0,disposed=false,lastCharge=-100,chargeAlpha=0,chargePower=0,chargeBudget=0,waveBudget=0;
  const scratchA=new THREE.Vector3(),scratchB=new THREE.Vector3(),scratchC=new THREE.Vector3(),scratchD=new THREE.Vector3();
  const matrix=new THREE.Matrix4(),rotation=new THREE.Quaternion(),tilt=new THREE.Quaternion();
  const track=material=>{materials.add(material);return material;};
  const drop=material=>{if(materials.delete(material))material.dispose();};
  function shader(fragment,extra={}){
    return track(new THREE.ShaderMaterial({vertexShader:VERTEX,fragmentShader:fragment,uniforms:{uTime:{value:0},uOpacity:{value:1},uPower:{value:0},uLayer:{value:0},uDissolve:{value:0},uProgress:{value:0},uKind:{value:0},...extra},transparent:true,depthWrite:false,side:THREE.DoubleSide,blending:THREE.AdditiveBlending,toneMapped:false}));
  }
  function orientation(direction){
    scratchA.copy(direction||Z).setY(0);if(scratchA.lengthSq()<.001)scratchA.set(0,0,-1);scratchA.normalize();
    scratchB.crossVectors(scratchA,UP).normalize();scratchC.copy(scratchA).negate();
    return rotation.setFromRotationMatrix(matrix.makeBasis(scratchB,UP,scratchC));
  }
  function addEffect(object,duration,owned,animate){
    const effect={object,duration,age:0,owned,animate};root.add(object);effects.push(effect);
    while(effects.length>22){const old=effects.shift();old.object.removeFromParent();old.owned.forEach(drop);}
    return effect;
  }
  function retire(effect){effect.object.removeFromParent();effect.owned.forEach(drop);}
  function emit(point,options){magic?.emit?.(point,options);}

  const lights=Array.from({length:4},()=>{
    const light=new THREE.PointLight('#90ddff',0,18,2);light.castShadow=false;root.add(light);
    return {light,age:0,duration:0,peak:0};
  });
  function flash(point,power=0,impact=false){
    const slot=lights.slice(1).find(l=>l.duration===0)||lights.slice(1).reduce((a,b)=>(a.duration-a.age)<(b.duration-b.age)?a:b);
    slot.light.position.copy(point);slot.light.position.y+=impact?.65:0;slot.light.color.set(impact?'#b7e9ff':'#a4dfff');slot.light.distance=impact?20:14;
    slot.age=0;slot.duration=impact?.38:.24;slot.peak=(impact?115:55)+power*(impact?160:90);slot.light.intensity=slot.peak;
  }
  const chargeGroup=new THREE.Group();chargeGroup.name='Moonlight charge';chargeGroup.visible=false;root.add(chargeGroup);
  const chargeMaterials=[];
  for(let i=0;i<3;i++){
    const m=shader(BLADE_FRAGMENT);m.uniforms.uLayer.value=i===2?1:0;m.uniforms.uOpacity.value=.45;
    const arc=new THREE.Mesh(fineBladeGeometry,m);arc.scale.setScalar(.14+i*.04);arc.rotation.set(i*.8,i*.4,i*TAU/3);chargeGroup.add(arc);chargeMaterials.push(m);
  }
  const chargeCoreMaterial=track(new THREE.MeshBasicMaterial({color:new THREE.Color(2.7,4.7,6.2),transparent:true,opacity:1,blending:THREE.AdditiveBlending,depthWrite:false,toneMapped:false}));
  const chargeCore=new THREE.Mesh(coreGeometry,chargeCoreMaterial);chargeGroup.add(chargeCore);
  const chargeFloorMaterial=shader(FLOOR_FRAGMENT),chargeFloor=new THREE.Mesh(plane,chargeFloorMaterial);chargeFloor.rotation.x=-Math.PI/2;chargeFloor.visible=false;chargeFloor.renderOrder=3;root.add(chargeFloor);

  function charge({origin,ground=origin,direction=Z,power=0,dt=0}={}){
    if(disposed||!origin||!(dt>0))return;
    power=clamp(power,0,1);lastCharge=time;chargePower=power;chargeAlpha+=(1-chargeAlpha)*(1-Math.exp(-dt*15));
    chargeGroup.visible=true;chargeGroup.position.copy(origin);chargeGroup.quaternion.copy(orientation(direction));chargeGroup.scale.setScalar(.75+power*.7);
    chargeFloor.visible=true;chargeFloor.position.copy(ground);chargeFloor.position.y+=.055;chargeFloor.scale.setScalar(1.1+power*.7);
    chargeBudget+=dt*(42+power*95);
    while(chargeBudget>=1){
      chargeBudget--;const a=Math.random()*TAU,r=.4+Math.random()*(.55+power*.4),dy=-.4-Math.random()*.6;
      scratchD.set(origin.x+Math.cos(a)*r,origin.y+dy,origin.z+Math.sin(a)*r);
      emit(scratchD,{color:Math.random()<.12?'#f5dc9e':'#85ddff',count:1,size:.08+power*.08,life:.28+power*.14,speed:0,gravity:0,orbit:{center:origin,radius:r,angle:a,speed:5.5,baseY:dy,rise:2.5,collapse:1}});
    }
    const light=lights[0].light;light.position.copy(origin);light.distance=10+power*3;light.intensity=(8+power*33)*chargeAlpha;
  }

  function slashSheet(origin,direction,power,duration=.34){
    const group=new THREE.Group();group.position.copy(origin);group.quaternion.copy(orientation(direction));
    const owned=[],base=.76+power*.72;
    for(let i=0;i<3;i++){
      const material=shader(BLADE_FRAGMENT);material.uniforms.uPower.value=power;material.uniforms.uLayer.value=i===2?1:0;owned.push(material);
      const arc=new THREE.Mesh(i===1?fineBladeGeometry:bladeGeometry,material);arc.position.set(i*.1,-i*.14,i*.2);arc.scale.setScalar(base*(1+i*.09));arc.rotation.z=-.45+i*.23;arc.renderOrder=7+i;group.add(arc);
    }
    addEffect(group,duration,owned,e=>{
      const p=clamp(e.age/e.duration,0,1),fade=(1-p)**1.3;
      group.children.forEach((arc,i)=>{arc.rotation.z=-.65+i*.23+p*.9;arc.scale.setScalar(base*(.6+Math.sin(Math.min(1,p*1.8)*Math.PI/2)*.65)*(1+i*.09));arc.material.uniforms.uOpacity.value=fade*(i===2?.26:i===1?1:.8);arc.material.uniforms.uDissolve.value=Math.max(0,p-.5)*.9;});
    });
  }
  function release({origin,ground=origin,direction=Z,power=0}={}){
    if(disposed||!origin)return;power=clamp(power,0,1);lastCharge=-100;chargeBudget=0;
    slashSheet(origin,direction,power);flash(origin,power);
    emit(origin,{color:'#e9f7ff',count:35+power*45,kind:'shard',size:.13+power*.13,speed:8+power*8,direction,spread:.25,life:.24+power*.12,gravity:.1,drag:1});
    emit(ground,{color:'#b1bbb8',kind:'dust',count:18+power*20,size:.35,alpha:.25,speed:2.5+power*2,life:.55,gravity:.2,growth:1.5});
  }

  function emitWaveTrail(position,direction,power,progress,dt,record){
    record.budget+=dt*(80+power*95);
    scratchA.copy(direction).setY(0).normalize();scratchB.crossVectors(scratchA,UP).normalize();
    const span=(2.85*(.82+power*.62))*.9;
    while(record.budget>=1){
      record.budget--;const side=(Math.random()-.5)*2;
      scratchD.copy(position).addScaledVector(scratchB,span*side);scratchD.y+=.3+(1-side*side)*.8;
      scratchC.copy(scratchA).negate();
      emit(scratchD,{color:Math.random()<.09?'#e7cc92':Math.random()<.55?'#94e8ff':'#a0aaff',kind:Math.random()<.25?'shard':'spark',count:1,size:.08+Math.random()*.1,life:.18+Math.random()*.3,speed:1+power*2,direction:scratchC,spread:.35,gravity:.15,drag:2.3});
    }
  }
  function wave({position,direction=Z,power=0,progress=0,dt=0}={}){
    if(disposed||!position||!(dt>0))return;
    const budget={budget:waveBudget};emitWaveTrail(position,direction,clamp(power,0,1),progress,dt,budget);waveBudget=budget.budget;
  }
  function spawnWave({origin,direction=Z,power=0,speed=26,maxDistance=28}={}){
    if(disposed||!origin)return {root:null,update(){return false;},dispose(){}};
    power=clamp(power,0,1);
    const group=new THREE.Group();group.name='Travelling lunar crescent';group.position.copy(origin);const dir=direction.clone().setY(0);if(dir.lengthSq()<.001)dir.set(0,0,-1);dir.normalize();
    const basis=orientation(dir).clone(),owned=[],size=.82+power*.62;
    for(let i=0;i<3;i++){
      const material=shader(BLADE_FRAGMENT);material.uniforms.uPower.value=power;material.uniforms.uLayer.value=i===2?1:0;owned.push(material);
      const mesh=new THREE.Mesh(i===1?fineBladeGeometry:bladeGeometry,material);mesh.renderOrder=8+i;mesh.scale.set(size*(i===2?1.07:1),size*(i===2?1.3:1),1);mesh.position.z=i*.18;mesh.position.y=i===2?-.15:0;group.add(mesh);
    }
    group.quaternion.copy(basis);root.add(group);
    const record={root:group,owned,budget:0,age:0,life:Math.min(4,maxDistance/Math.max(1,speed)+.8),disposed:false};waves.add(record);
    function destroy(){if(record.disposed)return;record.disposed=true;group.removeFromParent();owned.forEach(drop);waves.delete(record);}
    record.destroy=destroy;
    while(waves.size>8)waves.values().next().value.destroy();
    return {root:group,
      update(position,progress,dt){
        if(record.disposed||!(dt>0))return !record.disposed;
        const p=clamp(progress,0,1),envelope=Math.min(1,.3+p*12)*(.35+.65*(1-p)**.35);
        group.position.copy(position);group.quaternion.copy(basis).multiply(tilt.setFromAxisAngle(Z,-.29+p*.16));
        group.children.forEach((mesh,i)=>{mesh.material.uniforms.uOpacity.value=envelope*(i===2?.24:i===1?1:.82);mesh.material.uniforms.uDissolve.value=Math.max(0,p-.65)*1.15;});
        group.scale.setScalar(1+p*.13);emitWaveTrail(position,dir,power,p,dt,record);return true;
      },dispose:destroy,
    };
  }

  function impact({point,ground=point,direction=Z,power=0}={}){
    if(disposed||!point)return;power=clamp(power,0,1);flash(point,power,true);
    const orientationQ=orientation(direction).clone(),group=new THREE.Group();group.position.copy(point);group.quaternion.copy(orientationQ);
    const flareMat=shader(FLARE_FRAGMENT),flare=new THREE.Mesh(plane,flareMat);flare.renderOrder=12;group.add(flare);
    const flareScale=1.2+power*1.4;
    addEffect(group,.23,[flareMat],e=>{const p=e.age/e.duration;flare.scale.setScalar(flareScale*(.35+(1-(1-p)**3)*1.2));flareMat.uniforms.uOpacity.value=(1-p)**2;});
    const ringMat=shader(FLOOR_FRAGMENT);ringMat.uniforms.uKind.value=1;ringMat.uniforms.uPower.value=power;
    const ring=new THREE.Mesh(plane,ringMat);ring.rotation.x=-Math.PI/2;ring.position.copy(ground);ring.position.y+=.07;ring.renderOrder=4;
    const radius=5+power*4.5;
    addEffect(ring,.65,[ringMat],e=>{const p=e.age/e.duration;ring.scale.setScalar(.4+(1-(1-p)**3)*radius);ringMat.uniforms.uOpacity.value=.68*(1-p)**1.8;});
    const scarMat=shader(FLOOR_FRAGMENT);scarMat.uniforms.uKind.value=2;scarMat.uniforms.uPower.value=power;
    const scar=new THREE.Mesh(plane,scarMat);scar.position.copy(ground);scar.position.y+=.045;scar.rotation.set(-Math.PI/2,0,Math.atan2(direction.x,direction.z)+Math.PI/2);scar.scale.set(2.8+power*2.4,1.2+power,1);scar.renderOrder=3;
    addEffect(scar,1.5,[scarMat],e=>{const p=e.age/e.duration;scarMat.uniforms.uOpacity.value=.45*(1-p);scarMat.uniforms.uProgress.value=p;});
    emit(point,{color:'#e2f9ff',kind:'shard',count:85+power*100,speed:8+power*10,size:.16+power*.13,life:.45+power*.3,gravity:5,spin:7,drag:1.4});
    emit(point,{color:'#a3cbef',count:40+power*40,speed:4+power*7,size:.15,life:.7,gravity:1,drag:2});
    emit(point,{color:'#edcf93',count:12+power*18,speed:5+power*6,size:.08,life:.45,gravity:4,drag:1.3});
    emit(ground,{color:'#a4aaa2',kind:'dust',count:35+power*38,speed:4+power*4,size:.75+power*.4,alpha:.25,life:1.1+power*.4,gravity:.1,growth:1.8,drag:2.2});
  }

  function update(dt){
    if(disposed||!(dt>0))return;dt=Math.min(dt,.08);time+=dt;
    for(const material of materials)if(material.uniforms?.uTime)material.uniforms.uTime.value=time;
    if(time-lastCharge>.09)chargeAlpha*=Math.exp(-dt*16);
    chargeGroup.visible=chargeFloor.visible=chargeAlpha>.012;
    chargeGroup.children.forEach((arc,i)=>{if(arc===chargeCore)return;arc.rotation.z+=dt*(i%2?-3.3:2.4)*(1+chargePower*.5);arc.material.uniforms.uOpacity.value=chargeAlpha*(.48+chargePower*.25);arc.material.uniforms.uPower.value=chargePower;});
    chargeCore.rotation.y+=dt*2;chargeCore.scale.setScalar(.6+chargePower*1.5);chargeCoreMaterial.opacity=chargeAlpha;
    chargeFloorMaterial.uniforms.uOpacity.value=chargeAlpha*(.25+chargePower*.4);chargeFloorMaterial.uniforms.uPower.value=chargePower;
    if(time-lastCharge>.09)lights[0].light.intensity*=Math.exp(-dt*17);
    for(let i=1;i<lights.length;i++){
      const slot=lights[i];if(slot.duration<=0)continue;slot.age+=dt;const p=Math.min(1,slot.age/slot.duration);slot.light.intensity=slot.peak*(1-p)**2;
      if(p>=1){slot.duration=0;slot.light.intensity=0;}
    }
    for(let i=effects.length-1;i>=0;i--){const effect=effects[i];effect.age+=dt;effect.animate(effect,dt);if(effect.age>=effect.duration){retire(effect);effects.splice(i,1);}}
    for(const record of waves){record.age+=dt;if(record.age>=record.life)record.destroy();}
  }
  function clear(){
    for(const effect of effects)retire(effect);effects.length=0;for(const record of [...waves])record.destroy();
    chargeGroup.visible=chargeFloor.visible=false;chargeAlpha=chargePower=chargeBudget=waveBudget=0;lastCharge=-100;
    for(const slot of lights){slot.light.intensity=0;slot.duration=0;slot.age=0;}
  }
  function dispose(){if(disposed)return;clear();disposed=true;root.removeFromParent();for(const material of [...materials])drop(material);for(const geometry of geometries)geometry.dispose();geometries.clear();}
  return {charge,release,wave,spawnWave,impact,update,clear,dispose,
    get stats(){return {effects:effects.length,waves:waves.size,activeLights:lights.filter(s=>s.light.intensity>.02).length,charging:chargeGroup.visible,materials:materials.size,geometries:geometries.size,time,disposed};},
  };
}
