import * as THREE from '../vendor/three.module.js';
import { GLTFLoader } from '../vendor/addons/loaders/GLTFLoader.js';

let source;
export async function swordModel(){
 source??=new GLTFLoader().loadAsync('assets/rapier.glb').catch(e=>{source=undefined;throw e;});
 return (await source).scene.clone(true);
}
export function reflections(renderer) {
 const studio=new THREE.Scene();studio.background=new THREE.Color(0x455767);
 const geo=new THREE.BoxGeometry(1,1,1);
 for(const [color,x,y,z,sx,sy] of [[0xffedce,3,3,2,2.8,4],[0xc4dfff,-3,1,1,1.2,4],[0xf7e8d3,0,2,-3,3,1]]){
  const panel=new THREE.Mesh(geo,new THREE.MeshBasicMaterial({color}));panel.scale.set(sx,sy,.1);panel.position.set(x,y,z);panel.lookAt(0,0,0);studio.add(panel);
 }
 const pmrem=new THREE.PMREMGenerator(renderer),target=pmrem.fromScene(studio,.04);pmrem.dispose();geo.dispose();studio.children.forEach(o=>o.material.dispose());return target;
}
export function showRelic(host,model){
 const renderer=new THREE.WebGLRenderer({alpha:true,antialias:true});renderer.setPixelRatio(Math.min(devicePixelRatio,1.6));renderer.setClearColor(0,0);host.append(renderer.domElement);
 const scene=new THREE.Scene(),camera=new THREE.OrthographicCamera(-.8,.8,.34,-.34,.01,10);
 const env=reflections(renderer);scene.environment=env.texture;scene.add(new THREE.HemisphereLight(0xfff2dd,0xb4bdc8,2));
 const lamp=new THREE.DirectionalLight(0xffdfb4,2.8);lamp.position.set(3,3,2);scene.add(lamp);
 const cradle=new THREE.Group();cradle.rotation.z=-1.22;cradle.add(model);scene.add(cradle);
 camera.position.z=2;let yaw=.25,drag,detail=false;
 const focus=document.createElement('button');focus.type='button';focus.className='detail-control';focus.textContent='放大护手';focus.setAttribute('aria-pressed','false');host.append(focus);
 focus.onclick=()=>{detail=!detail;focus.textContent=detail?'查看全剑':'放大护手';focus.setAttribute('aria-pressed',String(detail));draw();};
 function draw(){const w=host.clientWidth,h=host.clientHeight;if(!w||!h)return;renderer.setSize(w,h,false);const half=detail?.145:Math.max(.255,.55*h/w);camera.position.x=detail?.255:0;camera.position.y=detail?.095:0;camera.top=half;camera.bottom=-half;camera.left=-half*w/h;camera.right=-camera.left;camera.updateProjectionMatrix();model.rotation.y=yaw;renderer.render(scene,camera);}
 const canvas=renderer.domElement;canvas.tabIndex=0;canvas.setAttribute('aria-label','佩剑细节。拖动或按左右键转动。');
 canvas.onpointerdown=e=>{drag=e.clientX;canvas.setPointerCapture(e.pointerId);};
 canvas.onpointermove=e=>{if(drag!==undefined){yaw+=(e.clientX-drag)*.016;drag=e.clientX;draw();}};
 canvas.onlostpointercapture=()=>{drag=undefined;};canvas.onkeydown=e=>{if(e.key==='ArrowLeft'||e.key==='ArrowRight'){e.preventDefault();yaw+=e.key==='ArrowLeft'?-.2:.2;draw();}};
 const observer=new ResizeObserver(draw);observer.observe(host);draw();
 return ()=>{observer.disconnect();env.dispose();renderer.dispose();renderer.forceContextLoss();canvas.remove();};
}
