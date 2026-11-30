import * as THREE from '../vendor/three.module.js';
import { GLTFLoader } from '../vendor/addons/loaders/GLTFLoader.js';
import { places, desk, spacing, byId } from './places.js';

const material=(color,extra={})=>new THREE.MeshStandardMaterial({color,roughness:.82,...extra});
const glow=color=>new THREE.MeshBasicMaterial({color});
export function buildCity(scene) {
 const loader=new GLTFLoader(),buildings=new Map(),boxes=[],lamps=new Map();
 const asphalt=material(0x24353f),curb=material(0x627075),stone=material(0x49535a),iron=material(0x263b45),brass=material(0xa68954);
 const paint=glow(0x65737a), amber=glow(0xffcf87), mint=glow(0x8fbac3);
 const unit=new THREE.BoxGeometry(1,1,1),dummy=new THREE.Object3D();
 const batches=new Map();
 function box(mat,x,y,z,w,h,d){
  if(!batches.has(mat))batches.set(mat,[]);
  dummy.position.set(x,y,z);dummy.scale.set(w,h,d);dummy.updateMatrix();batches.get(mat).push(dummy.matrix.clone());
 }
 box(asphalt,0,-.25,0,168,.46,130);
 const lampPosts=[];
 for(const p of places){
  box(curb,p.x,.075,p.z,17.9,.18,17.9);box(stone,p.x,.18,p.z,17.65,.16,17.65);
  for(const dx of [-7.8,7.8]){
   const x=p.x+dx,z=p.z+7.9;
   box(iron,x,1.68,z,.095,2.88,.095);box(iron,x,3.1,z,.58,.12,.46);box(amber,x,2.96,z,.41,.22,.32);
   box(iron,x,.43,z,.34,.44,.34);lampPosts.push([x,z]);
  }
  for(const dx of [-6,-3,0,3,6])box(paint,p.x+dx,.276,p.z+7.6,.027,.014,1.55);
  // Street-facing plinths double as discoverable interaction points.
  if([2,7,17,20,8,24,18].includes(p.id)){
   box(iron,p.x+.82,.66,p.z+8.06,.62,.78,.39);
   box(brass,p.x+.82,1.09,p.z+8.06,.70,.08,.45);
  }
  // Door positions stay reachable while detailed building meshes are streaming.
  boxes.push({id:p.id,x:p.x,z:p.z,halfX:7.35,halfZ:7.35});
 }
 for(let r=0;r<=4;r++){
  const z=(r-2)*spacing;for(let x=-64;x<=65;x+=5)box(paint,x,.003,z,2.0,.009,.07);
  for(let c=0;c<=6;c++){const x=(c-3)*spacing;for(let k=-2;k<=2;k++)box(paint,x+k*.56,.006,z+3.25,.29,.01,1.5);}
 }
 for(let c=0;c<=6;c++){
  const x=(c-3)*spacing;for(let z=-43;z<=43;z+=5)box(paint,x,.003,z,.07,.009,1.8);
 }
 // Distant blue silhouettes frame the playable blocks.
 const tower=material(0x344557),windowLight=glow(0x78888a);
 for(let i=0;i<54;i++){
  const a=i/54*Math.PI*2,rad=108+10*Math.sin(i*31),height=8+(Math.sin(i*13.94)*.5+.5)*23;
  const x=Math.cos(a)*rad,z=Math.sin(a)*rad*.77;
  box(tower,x,height/2-.05,z,4+(i%4),height,5);
  if(i%3===0)for(let k=2;k<height-1;k+=4)box(windowLight,x,k,z+2.51,2.2,.13,.04);
 }
 for(const [mat,arr] of batches){const mesh=new THREE.InstancedMesh(unit,mat,arr.length);arr.forEach((m,i)=>mesh.setMatrixAt(i,m));mesh.receiveShadow=true;scene.add(mesh);}
 // Each streetlight casts a soft pool across the pavement, with one batched draw.
 const glowCanvas=document.createElement('canvas');glowCanvas.width=glowCanvas.height=64;
 const ctx=glowCanvas.getContext('2d'),halo=ctx.createRadialGradient(32,32,0,32,32,32);
 halo.addColorStop(0,'rgba(255,195,112,.52)');halo.addColorStop(.4,'rgba(250,177,97,.27)');halo.addColorStop(1,'rgba(250,168,83,0)');
 ctx.fillStyle=halo;ctx.fillRect(0,0,64,64);
 const glowTexture=new THREE.CanvasTexture(glowCanvas);glowTexture.colorSpace=THREE.SRGBColorSpace;
 const pools=new THREE.InstancedMesh(new THREE.PlaneGeometry(1,1),new THREE.MeshBasicMaterial({map:glowTexture,transparent:true,depthWrite:false,blending:THREE.AdditiveBlending,opacity:.72}),lampPosts.length);
 lampPosts.forEach(([x,z],i)=>{dummy.position.set(x,.282,z+.64);dummy.rotation.set(-Math.PI/2,0,0);dummy.scale.set(5.0,4.15,1);dummy.updateMatrix();pools.setMatrixAt(i,dummy.matrix);});scene.add(pools);
 const moon=new THREE.Mesh(new THREE.SphereGeometry(4,24,16),glow(0xf6d9ad));moon.position.set(-52,61,-108);scene.add(moon);
 const marker=new THREE.Group(),ring=new THREE.Mesh(new THREE.TorusGeometry(.7,.055,8,48),amber);
 ring.rotation.x=-Math.PI/2;marker.add(ring);
 const gem=new THREE.Mesh(new THREE.OctahedronGeometry(.19),amber);gem.position.y=1.63;marker.add(gem);scene.add(marker);
 const light=new THREE.PointLight(0xffc27b,28,12,1.55);scene.add(light);
 function switchOn(id){
  if(lamps.has(id))return;const p=byId.get(id);const group=new THREE.Group();
  for(let i=-3;i<=3;i++){const bulb=new THREE.Mesh(new THREE.SphereGeometry(.14,8,6),amber);bulb.position.set(p.x+i*1.3,2.6+.18*Math.cos(i),p.z+7.4);group.add(bulb);}
  scene.add(group);lamps.set(id,group);
 }
 const catalog=[...places];
 async function load(start,onReady,onError){
  catalog.sort((a,b)=>Math.hypot(a.x-start.x,a.z-start.z)-Math.hypot(b.x-start.x,b.z-start.z));
  let next=0;
  async function worker(){
   while(next<catalog.length){
    const p=catalog[next++];
    try{
     const gltf=await loader.loadAsync(p.src);const obj=gltf.scene;
     const span=([15,17,18,19,21,23].includes(p.id)?16.25:15.35);obj.scale.setScalar(span);obj.position.set(p.x,.27,p.z);scene.add(obj);
     obj.updateMatrixWorld(true);const bounds=new THREE.Box3().setFromObject(obj);
     const b=boxes.find(b=>b.id===p.id);
     b.halfX=Math.min(8.18,(bounds.max.x-bounds.min.x)/2+.24);b.halfZ=Math.min(8.18,(bounds.max.z-bounds.min.z)/2+.24);
     obj.traverse(n=>{if(n.isMesh)n.receiveShadow=true;});
     buildings.set(p.id,{obj,bounds});onReady(p);
    }catch(error){onError(p,error);}
   }
  }
  await Promise.all([worker(),worker(),worker()]);
 }
 const ray=new THREE.Ray(),v=new THREE.Vector3(),point=new THREE.Vector3(),playerEye=new THREE.Vector3();
 function updateOcclusion(player,camera){
  playerEye.set(player.x,2,player.z);v.copy(camera.position).sub(playerEye).normalize();ray.set(playerEye,v);
  for(const {obj,bounds} of buildings.values()){
   // Cut away just the foreground building if its volume would cover the player.
   const hit=ray.intersectBox(bounds,point);
   obj.visible=!(hit&&point.distanceTo(playerEye)<playerEye.distanceTo(camera.position));
  }
 }
 function walkable(x,z){
  return Math.abs(x)<=67.4&&Math.abs(z)<=45.4&&!boxes.some(b=>Math.abs(x-b.x)<b.halfX+.25&&Math.abs(z-b.z)<b.halfZ+.25);
 }
 return {load,switchOn,walkable,updateOcclusion,buildings,marker,screenPoint:new THREE.Vector3(),
  mark(p,time){
   marker.visible=Boolean(p);light.visible=Boolean(p);
   if(!p)return;
   const d=desk(p);marker.position.set(d.x,.34,d.z);gem.position.y=1.63+.10*Math.sin(time*2);gem.rotation.y=time*.7;
   light.position.set(d.x+.8,3.1,d.z);
  }};
}

// A small pavement graph keeps map-guided walks on roads, including a walk
// started midway along another road. Candidate connections must clear buildings.
export function streetRoute(start,end,walkable){
 const nodes=[];
 for(let r=0;r<=4;r++)for(let c=0;c<=6;c++)nodes.push({x:(c-3)*spacing,z:(r-2)*spacing});
 for(const p of places)nodes.push({x:p.x,z:p.z+spacing/2});
 const startIndex=nodes.push({...start})-1,goal=nodes.push({...end})-1;
 const edges=nodes.map(()=>[]);
 for(let i=0;i<nodes.length;i++)for(let j=i+1;j<nodes.length;j++){
  const a=nodes[i],b=nodes[j],dx=b.x-a.x,dz=b.z-a.z,d=Math.hypot(dx,dz);
  if(d>spacing*1.45&&i!==startIndex&&j!==goal)continue;
  let clear=true;
  for(let k=0,n=Math.max(1,Math.ceil(d/.32));k<=n;k++){if(!walkable(a.x+dx*k/n,a.z+dz*k/n)){clear=false;break;}}
  if(clear){edges[i].push([j,d]);edges[j].push([i,d]);}
 }
 const cost=nodes.map(()=>Infinity),prev=nodes.map(()=>-1),open=new Set(nodes.keys());cost[startIndex]=0;
 while(open.size){let u=-1;for(const n of open)if(u===-1||cost[n]<cost[u])u=n;
  if(!Number.isFinite(cost[u])||u===goal)break;open.delete(u);
  for(const [v,d] of edges[u])if(open.has(v)&&cost[u]+d<cost[v]){cost[v]=cost[u]+d;prev[v]=u;}
 }
 if(!Number.isFinite(cost[goal]))return [];
 const route=[];for(let i=goal;i!==startIndex;i=prev[i])route.unshift(nodes[i]);return route;
}
