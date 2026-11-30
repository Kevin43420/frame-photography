import * as THREE from './vendor/three.module.js';

// An original little world, built entirely out of geometry and colour.
export function createWorld(scene) {
  const root = new THREE.Group();
  root.name = 'The wildflower meadow';
  scene.add(root);
  let seed = 91247;
  const rand = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
  const between = (a, b) => a + rand() * (b - a);
  const color = value => new THREE.Color(value);
  const destructibles = [];
  const vertexMaterial = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: .95 });
  const windClock = { value: 0 };
  const windGust = { value: new THREE.Vector4(0, 0, 1, 0) };
  // The same travelling breeze bends whole flower beds coherently. The roots
  // remain planted; this deformation never rewrites saved instance matrices.
  function breezy(material, amplitude, rootHeight, bendHeight) {
    const flex={value:1};material.userData.meadowFlex=flex;
    material.onBeforeCompile = shader => {
      shader.uniforms.meadowTime = windClock;
      shader.uniforms.meadowGust = windGust;
      shader.uniforms.meadowFlex = flex;
      shader.vertexShader = `uniform float meadowTime;\nuniform vec4 meadowGust;\nuniform float meadowFlex;\n` + shader.vertexShader;
      shader.vertexShader = shader.vertexShader.replace('#include <begin_vertex>', `
        #include <begin_vertex>
        vec3 meadowRoot = vec3(0.0);
        #ifdef USE_INSTANCING
          meadowRoot = instanceMatrix[3].xyz;
        #endif
        meadowRoot = (modelMatrix * vec4(meadowRoot, 1.0)).xyz;
        float meadowBend = smoothstep(${rootHeight.toFixed(3)}, ${bendHeight.toFixed(3)}, position.y) * meadowFlex;
        float meadowWave = sin(meadowRoot.x * 0.13 + meadowRoot.z * 0.09 - meadowTime * 1.75);
        float meadowFine = sin(meadowRoot.x * 0.39 - meadowRoot.z * 0.2 - meadowTime * 2.9);
        float meadowLocal = max(0.0, 1.0 - distance(meadowRoot.xz, meadowGust.xy) / max(meadowGust.z, 0.1));
        float meadowPush = meadowGust.w * meadowLocal * meadowLocal;
        transformed.x += meadowBend * (${amplitude.toFixed(3)} * (meadowWave * 0.75 + meadowFine * 0.25) + meadowPush * 0.25);
        transformed.z += meadowBend * ${amplitude.toFixed(3)} * sin(meadowRoot.z * 0.16 - meadowTime * 1.3) * 0.32;
      `);
    };
    material.customProgramCacheKey = () => `meadow-breeze-${amplitude}-${rootHeight}-${bendHeight}`;
    return material;
  }
  const scratch = new THREE.Object3D();
  const heightAt = (x, z) => .35 * Math.sin(x * .085 + z * .025) + .48 * Math.cos(z * .11) +
    1.55 * Math.exp(-((x - 26) ** 2 + (z + 27) ** 2) / 440) +
    1.2 * Math.exp(-((x + 34) ** 2 + (z - 7) ** 2) / 650);

  function tintedGeometry(geometry, tint, transform = {}) {
    geometry = geometry.index ? geometry.toNonIndexed() : geometry.clone();
    const c = color(tint);
    const colors = new Float32Array(geometry.attributes.position.count * 3);
    for (let i = 0; i < colors.length; i += 3) { colors[i] = c.r; colors[i + 1] = c.g; colors[i + 2] = c.b; }
    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    scratch.position.set(...(transform.p || [0, 0, 0]));
    scratch.rotation.set(...(transform.r || [0, 0, 0]));
    scratch.scale.set(...(transform.s || [1, 1, 1]));
    scratch.updateMatrix();
    geometry.applyMatrix4(scratch.matrix);
    return geometry;
  }
  function combined(parts) {
    const attributes = { position: [], normal: [], color: [] };
    for (const g of parts) for (const key of Object.keys(attributes)) attributes[key].push(...g.getAttribute(key).array);
    const g = new THREE.BufferGeometry();
    for (const [key, values] of Object.entries(attributes)) g.setAttribute(key, new THREE.Float32BufferAttribute(values, 3));
    g.computeBoundingSphere();
    parts.forEach(g => g.dispose());
    return g;
  }
  function box(w, h, d, tint, x = 0, y = 0, z = 0, ry = 0) {
    return tintedGeometry(new THREE.BoxGeometry(w, h, d), tint, { p: [x, y, z], r: [0, ry, 0] });
  }
  function cone(r, h, tint, x = 0, y = 0, z = 0, sides = 8) {
    return tintedGeometry(new THREE.ConeGeometry(r, h, sides), tint, { p: [x, y, z] });
  }
  function mesh(geometry, x = 0, y = 0, z = 0, material = vertexMaterial) {
    const m = new THREE.Mesh(geometry, material);
    m.position.set(x, y, z);
    m.castShadow = true;
    m.receiveShadow = true;
    root.add(m);
    return m;
  }
  function destructible(m, type, health = 3, radius = 2) {
    m.material = vertexMaterial.clone();
    if (type === 'tree') breezy(m.material, .15, 2, 7);
    const record = { mesh: m, type, health, maxHealth: health, radius,
      originalPosition: m.position.clone(), originalRotation: m.rotation.clone(), originalScale: m.scale.clone(),
      velocity: new THREE.Vector3(), angular: 0, frozen: false, dead: false,
      sway: new THREE.Vector2(), swayVelocity: new THREE.Vector2(), burn: 0, fragments: false };
    destructibles.push(record);
    return record;
  }

  // Soft, faceted terrain; the path is its own conforming ribbon.
  const terrain = new THREE.PlaneGeometry(170, 170, 128, 128);
  terrain.rotateX(-Math.PI / 2);
  const p = terrain.attributes.position;
  const terrainColors = new Float32Array(p.count * 3);
  const moss = color('#7caa63'), grass = color('#91b566'), darkGrass = color('#6f9859');
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), z = p.getZ(i);
    p.setY(i, heightAt(x, z));
    const mix = .5 + .25 * Math.sin(x * .2) * Math.cos(z * .14) + rand() * .19;
    const c = darkGrass.clone().lerp(grass, mix).lerp(moss, .15);
    c.toArray(terrainColors, i * 3);
  }
  terrain.setAttribute('color', new THREE.BufferAttribute(terrainColors, 3));
  const originalTerrainColors = terrainColors.slice();
  terrain.computeVertexNormals();
  const ground = mesh(terrain);
  ground.castShadow = false;
  ground.name = 'Meadow ground';

  function pathPoint(z) { return 3.5 * Math.sin(z * .055) + 1.5 * Math.sin(z * .15); }
  function ribbon(points, width, tint) {
    const vertices = [], colors = [];
    const c = color(tint);
    for (let i = 0; i < points.length - 1; i++) {
      const a = points[i], b = points[i + 1];
      const dx = b[0] - a[0], dz = b[1] - a[1], len = Math.hypot(dx, dz);
      const ox = dz / len * width / 2, oz = -dx / len * width / 2;
      const corners = [[a[0] - ox, a[1] - oz], [a[0] + ox, a[1] + oz], [b[0] - ox, b[1] - oz], [b[0] + ox, b[1] + oz]];
      for (const j of [0, 2, 1, 1, 2, 3]) { const [x, z] = corners[j]; vertices.push(x, heightAt(x, z) + .025, z); colors.push(c.r, c.g, c.b); }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    g.computeVertexNormals();
    const m = mesh(g); m.castShadow = false; return m;
  }
  const path = [];
  for (let z = 66; z >= -65; z -= 1.5) path.push([pathPoint(z), z]);
  ribbon(path, 3.6, '#c7b792');
  const branch = [];
  for (let i = 0; i <= 30; i++) { const t = i / 30; branch.push([pathPoint(1) - t * 24, 1 - t * 4 + Math.sin(t * Math.PI) * 3]); }
  ribbon(branch, 2.3, '#c7b792');
  const millPath = [];
  for (let i = 0; i <= 24; i++) { const t = i / 24; millPath.push([pathPoint(-18) + t * 29, -18 - t * 12]); }
  ribbon(millPath, 2, '#c7b792');

  // A blue-green pond edged with pebbles and reeds.
  const pondX = -30, pondZ = -25, pondY = heightAt(pondX, pondZ) + .13;
  const pond = new THREE.Mesh(new THREE.CircleGeometry(9, 48), new THREE.MeshStandardMaterial({ color: '#81b4aa', roughness: .28, metalness: .13, transparent: true, opacity: .94 }));
  pond.rotation.x = -Math.PI / 2; pond.scale.set(1.35, .8, 1); pond.position.set(pondX, pondY, pondZ); root.add(pond);
  const shore = new THREE.Mesh(new THREE.RingGeometry(8.7, 9.5, 48), new THREE.MeshStandardMaterial({ color: '#b0ba85', roughness: 1, side: THREE.DoubleSide }));
  shore.rotation.x = -Math.PI / 2; shore.scale.set(1.35, .8, 1); shore.position.set(pondX, pondY - .015, pondZ); root.add(shore);
  const waterRipples = [];
  for (let i = 0; i < 4; i++) {
    const r = new THREE.Mesh(new THREE.RingGeometry(1.5, 1.53, 32), new THREE.MeshBasicMaterial({ color: '#d8e4c9', transparent: true, opacity: .25, side: THREE.DoubleSide }));
    r.rotation.x = -Math.PI / 2; r.position.set(pondX + between(-7, 7), pondY + .02, pondZ + between(-4, 4)); root.add(r); waterRipples.push(r);
  }

  // Rounded broadleaf trees, each one a single coloured geometry.
  function tree(x, z, scale = 1, hue = '#628b4d') {
    const trunkH = between(3.5, 5);
    const parts = [tintedGeometry(new THREE.CylinderGeometry(.22, .42, trunkH, 6), '#796b52', { p: [0, trunkH / 2, 0] })];
    for (let i = 0; i < 7; i++) {
      const a = i * 2.399;
      const r = i ? 1.5 : .1;
      const leafColor = color(hue).lerp(color('#a1b96d'), (i % 4) * .11);
      parts.push(tintedGeometry(new THREE.IcosahedronGeometry(i ? between(1.35, 1.9) : 2, 1), leafColor, { p: [Math.cos(a) * r, trunkH + .35 + (i === 0 ? 1.6 : Math.sin(i * 1.8) * .75), Math.sin(a) * r], s: [1, .84 + rand() * .23, 1] }));
    }
    const m = mesh(combined(parts), x, heightAt(x, z), z); m.scale.setScalar(scale); m.rotation.y = rand() * 6.28;
    destructible(m, 'tree', 3, scale * 2.5);
    return m;
  }
  [[-12,12,1.35],[-22,20,1.05],[18,10,1.13],[27,7,1.05],[-16,-13,1.1],[-10,-29,.85],[20,-20,.9],[42,-9,1.25],[-40,9,1.45],[-49,-16,1.2],[45,22,1.25],[13,-43,.9],[-30,-46,1],[-45,-41,.9],[48,-44,1.15],[36,-56,.8],[0,-58,.9],[-57,28,1.2],[55,45,1.2],[-17,40,1.15]].forEach(([x,z,s],i) => tree(x,z,s,i % 3 === 0 ? '#7c954b' : '#628b4d'));
  function pine(x,z,s) {
    const g = combined([tintedGeometry(new THREE.CylinderGeometry(.15,.26,5,5),'#7f715c',{p:[0,2.5,0]}),cone(2.2,4.5,'#557e68',0,4.3,0,7),cone(1.8,3.5,'#628b70',0,6,0,7),cone(1.2,2.8,'#70967a',0,7.5,0,7)]);
    const m=mesh(g,x,heightAt(x,z),z);m.scale.setScalar(s);destructible(m,'tree',3,2*s);
  }
  [[-48,0,1.2],[-54,-30,1.25],[47,-26,1.4],[56,-7,1.1],[30,-48,1],[-23,-56,1.4],[51,-57,1.4],[-55,44,1]].forEach(p=>pine(...p));

  // Cottage with a terracotta gable, little chimney and warm windows.
  function cottage(x,z,rot=0) {
    const parts = [box(7,4.5,6,'#e9dfc3',0,2.25,0),box(7.4,.35,6.4,'#baab87',0,.2,0)];
    const roofShape = new THREE.Shape();roofShape.moveTo(-4,0);roofShape.lineTo(0,3.1);roofShape.lineTo(4,0);roofShape.closePath();
    const roof = new THREE.ExtrudeGeometry(roofShape,{depth:6.8,bevelEnabled:false,steps:1});
    parts.push(tintedGeometry(roof,'#b56f58',{p:[0,4.4,-3.4]}));
    parts.push(box(.9,3,.9,'#d6c5a5',2.1,6.4,-1.3),box(1.2,.25,1.2,'#a28a70',2.1,7.95,-1.3));
    parts.push(box(1.35,2.8,.12,'#706c53',.7,1.4,3.08),box(1.1,1.25,.15,'#859c91',-1.7,2.6,3.09));
    parts.push(box(.1,1.35,.17,'#d9ceaf',-1.7,2.6,3.15),box(1.2,.1,.17,'#d9ceaf',-1.7,2.6,3.15));
    for(const sx of [-3.56,3.56]) {parts.push(box(.12,1.2,1.2,'#7f9b8b',sx,2.6,0));parts.push(box(.14,.1,1.3,'#d5c9a9',sx,2.6,0));}
    parts.push(box(7,.18,.18,'#977e61',0,4.1,3.1),box(.18,4.1,.18,'#977e61',-3.45,2.1,3.1),box(.18,4.1,.18,'#977e61',3.45,2.1,3.1));
    const m=mesh(combined(parts),x,heightAt(x,z),z);m.rotation.y=rot;destructible(m,'cottage',8,5);
  }
  cottage(-23,-4,.2);
  cottage(-17,-44,-.3);
  // A fence at the cottage, with the rails and posts merged together.
  const fenceParts=[];
  for(let i=0;i<8;i++){const x=-34+i*1.8;const z=3.5;const h=heightAt(x,z);fenceParts.push(box(.2,1.2,.2,'#baa581',x,h+.6,z));if(i<7)for(const y of [.45,.95])fenceParts.push(box(1.8,.12,.15,'#c4b08a',x+.9,h+y,z));}
  mesh(combined(fenceParts));

  // The old keep: separate towers and walls can be broken by spells.
  const castleX=7,castleZ=-36;
  const stone='#bdc0ad',stoneShade='#a9b09f',edge='#d0d0ba';
  function tower(x,z,tall=1) {
    const h=8.5*tall;
    const parts=[tintedGeometry(new THREE.CylinderGeometry(2.2,2.45,h,8),stone,{p:[0,h/2,0]}),tintedGeometry(new THREE.CylinderGeometry(2.5,2.25,.65,8),edge,{p:[0,h+.15,0]})];
    for(let i=0;i<8;i++){const a=i/8*Math.PI*2;parts.push(box(.85,1.1,.9,stoneShade,Math.sin(a)*2,h+.85,Math.cos(a)*2,-a));}
    for(const y of [3.3,6])parts.push(box(.45,1.1,.1,'#68796c',0,y,2.23));
    const m=mesh(combined(parts),x,heightAt(x,z),z);destructible(m,'tower',9,2.7);
  }
  tower(castleX-6,castleZ+2,1);tower(castleX+6,castleZ+2,1.2);tower(castleX-6,castleZ-8,1.1);tower(castleX+6,castleZ-8,1.45);
  function wall(x,z,w,d,h) {
    const parts=[box(w,h,d,stone,0,h/2,0),box(w+.15,.45,d+.15,edge,0,h,0)];
    const count=Math.round(Math.max(w,d)/1.8);
    for(let i=0;i<count;i++)parts.push(box(w>d?.9:d,1,w>d?d:.9,stoneShade,w>d?-w/2+(i+.5)*w/count:0,h+.5,w>d?0:-d/2+(i+.5)*d/count));
    const m=mesh(combined(parts),x,heightAt(x,z),z);destructible(m,'wall',7,Math.max(w,d)/2);
  }
  wall(castleX-6,castleZ-3,1.2,9,5.7);wall(castleX+6,castleZ-3,1.2,9,5.7);wall(castleX,castleZ-8,11,1.1,6.2);
  wall(castleX-3.5,castleZ+2,3,1.3,5.2);wall(castleX+3.5,castleZ+2,3,1.3,5.2);
  wall(castleX,castleZ+2,4,1.3,1.4);destructibles[destructibles.length-1].mesh.position.y+=3.8;destructibles[destructibles.length-1].originalPosition.copy(destructibles[destructibles.length-1].mesh.position);
  const keep=mesh(combined([box(6,9,5,stoneShade,0,4.5,0),cone(4.5,5,'#657f77',0,11.5,0,4)]),castleX,heightAt(castleX,castleZ-4),castleZ-4);destructible(keep,'keep',12,4);
  const flagM=new THREE.MeshStandardMaterial({color:'#d7a66a',side:THREE.DoubleSide,roughness:.9});
  const flagPole=mesh(tintedGeometry(new THREE.CylinderGeometry(.045,.045,4,5),'#827d64'),castleX,heightAt(castleX,castleZ-4)+15,castleZ-4);
  const flag=new THREE.Mesh(new THREE.PlaneGeometry(1.8,.9,5,2),flagM);flag.position.set(castleX+.9,flagPole.position.y+1.45,castleZ-4);root.add(flag);

  // Windmill, with canvas sails turning lazily in the breeze.
  const millX=31,millZ=-22,millY=heightAt(millX,millZ);
  const millBody=mesh(combined([tintedGeometry(new THREE.CylinderGeometry(1.5,2.4,7,9),'#e1d8bb',{p:[0,3.5,0]}),cone(2.2,3,'#99725a',0,8.4,0,9),box(.9,1.8,.1,'#7b7d67',0,1,2.25),box(.6,.85,.1,'#6b8b85',0,5,1.65)]),millX,millY,millZ);destructible(millBody,'windmill',8,3);
  const sails=new THREE.Group();sails.position.set(millX,millY+6.5,millZ+1.9);root.add(sails);
  const sailParts=[];
  for(let i=0;i<4;i++){
    const g=new THREE.Group();
    const rail=new THREE.Mesh(new THREE.BoxGeometry(.17,5.7,.15),new THREE.MeshStandardMaterial({color:'#8c8063'}));rail.position.y=2.4;g.add(rail);
    const canvas=new THREE.Mesh(new THREE.BoxGeometry(.95,3.7,.09),new THREE.MeshStandardMaterial({color:'#eee7d0',roughness:1}));canvas.position.set(.38,3.1,.03);g.add(canvas);
    g.rotation.z=i*Math.PI/2;sails.add(g);
  }
  const hub=mesh(tintedGeometry(new THREE.SphereGeometry(.3,8,6),'#9b8a69'),millX,millY+6.5,millZ+2.1);

  // Far-away mountain silhouettes and banks of clouds keep the horizon quiet.
  const mountainParts=[];
  for(let i=0;i<18;i++){
    const a=(i/17)*Math.PI;
    const x=Math.cos(a)*105,z=-Math.sin(a)*96-18;
    const h=between(14,34),r=between(15,24);
    mountainParts.push(cone(r,h,i%3===0?'#a3bdac':'#afc5b3',x,h/2-5,z,5));
  }
  const mountains=mesh(combined(mountainParts));mountains.castShadow=false;mountains.receiveShadow=false;
  const cloudParts=[];
  for(let i=0;i<12;i++){
    const x=between(-100,100),z=between(-105,-38),y=between(25,40);
    for(let j=0;j<4;j++)cloudParts.push(tintedGeometry(new THREE.IcosahedronGeometry(1,1),'#f6f2de',{p:[x+j*3,y+Math.sin(j)*1.5,z],s:[4.5,2.2,2.6]}));
  }
  const clouds=mesh(combined(cloudParts));clouds.castShadow=false;clouds.receiveShadow=false;

  // Instanced wildflowers, meadow grass and stones: detail without a forest of draw calls.
  const dummy=new THREE.Object3D();
  const grassGeometry=new THREE.BufferGeometry();
  grassGeometry.setAttribute('position',new THREE.Float32BufferAttribute([-.07,0,0,.07,0,0,.09,.48,0,0,0,-.06,0,0,.06,0,.41,.09],3));
  grassGeometry.computeVertexNormals();
  const grassMesh=new THREE.InstancedMesh(grassGeometry,breezy(new THREE.MeshStandardMaterial({color:'#ffffff',roughness:1,side:THREE.DoubleSide}),.16,.02,.52),9500);
  const grassPositions=[];
  let grassCount=0;
  for(let i=0;i<11000 && grassCount<9500;i++){
    const foreground=rand()<.76;
    const x=foreground?between(-38,38):between(-67,67),z=foreground?between(-24,60):between(-65,62);
    if(Math.abs(x-pathPoint(z))<2.2||((x-pondX)/12)**2+((z-pondZ)/7.5)**2<1.1)continue;
    dummy.position.set(x,heightAt(x,z),z);dummy.rotation.set(0,rand()*6.28,between(-.15,.15));dummy.scale.setScalar(between(.55,1.5));dummy.updateMatrix();grassMesh.setMatrixAt(grassCount,dummy.matrix);
    grassMesh.setColorAt(grassCount,color('#62934d').lerp(color('#a1b86a'),rand()));grassPositions.push([x,z]);grassCount++;
  }
  grassMesh.count=grassCount;grassMesh.receiveShadow=true;root.add(grassMesh);
  const originalGrassColors=grassMesh.instanceColor.array.slice(),originalGrassMatrices=grassMesh.instanceMatrix.array.slice();
  const flowerColors=['#7883d4','#8d87cf','#b09cdb','#e78d76','#e7ba57','#eee2b4'];
  const flowerParts=[tintedGeometry(new THREE.CylinderGeometry(.017,.023,.64,3),'#648b4e',{p:[0,.32,0]})];
  for(let j=0;j<5;j++) {const a=j*Math.PI*2/5;flowerParts.push(tintedGeometry(new THREE.IcosahedronGeometry(.155,0),'#ffffff',{p:[Math.sin(a)*.17,.67,Math.cos(a)*.17],s:[1,.34,1]}));}
  flowerParts.push(tintedGeometry(new THREE.IcosahedronGeometry(.08,0),'#d7aa45',{p:[0,.71,0],s:[1,.6,1]}));
  const flowerGeometry=combined(flowerParts);
  const flowers=new THREE.InstancedMesh(flowerGeometry,breezy(vertexMaterial.clone(),.105,.12,.75),4000);
  const flowerPatches=[[-8,25,5.5,0],[13,31,7,3],[-17,36,7,2],[8,11,5.5,0],[-8,3,6,1],[22,14,5,4],[-27,22,8,3],[26,40,7,2],[-19,-12,6,0],[22,-11,7,4],[-38,-37,9,1],[15,-46,8,4]];
  const flowerPositions=[];
  let flowerCount=0;
  for(let i=0;i<5600&&flowerCount<4000;i++){
    const patchIndex=Math.floor(rand()*flowerPatches.length),patch=flowerPatches[patchIndex];
    const angle=rand()*Math.PI*2,r=Math.sqrt(rand())*patch[2];
    const x=patch[0]+Math.cos(angle)*r,z=patch[1]+Math.sin(angle)*r;
    if(Math.abs(x-pathPoint(z))<2.4||((x-pondX)/13)**2+((z-pondZ)/8)**2<1.1)continue;
    dummy.position.set(x,heightAt(x,z),z);dummy.rotation.set(0,rand()*6.28,between(-.12,.12));dummy.scale.setScalar(between(.75,1.35));dummy.updateMatrix();flowers.setMatrixAt(flowerCount,dummy.matrix);flowers.setColorAt(flowerCount,color(flowerColors[rand()<.82?patch[3]:(patch[3]+1)%flowerColors.length]));flowerPositions.push([x,z]);flowerCount++;
  }
  flowers.count=flowerCount;root.add(flowers);
  const originalFlowerColors=flowers.instanceColor.array.slice(),originalFlowerMatrices=flowers.instanceMatrix.array.slice();
  const rockGeometry=new THREE.IcosahedronGeometry(1,0);
  const stones=new THREE.InstancedMesh(rockGeometry,new THREE.MeshStandardMaterial({color:'#b4b9a2',flatShading:true,roughness:1}),90);
  for(let i=0;i<90;i++){
    const x=between(-61,61),z=between(-61,55);const s=between(.2,1.2);
    dummy.position.set(x,heightAt(x,z)+s*.15,z);dummy.rotation.set(rand(),rand()*6.28,rand());dummy.scale.set(s*1.4,s*.55,s);dummy.updateMatrix();stones.setMatrixAt(i,dummy.matrix);
    stones.setColorAt(i,color('#a2aa96').lerp(color('#d1cbb0'),rand()));
  }
  stones.castShadow=true;stones.receiveShadow=true;root.add(stones);

  // One instanced pool for loose masonry, roof tiles and wooden splinters.
  // Pieces keep their momentum, bounce, and settle; buildings never sink away.
  const debrisCapacity=320, debris=[];
  const debrisMesh=new THREE.InstancedMesh(new THREE.BoxGeometry(1,1,1),new THREE.MeshStandardMaterial({color:'#ffffff',flatShading:true,roughness:1}),debrisCapacity);
  debrisMesh.name='Loose stone and timber';debrisMesh.castShadow=true;debrisMesh.receiveShadow=true;debrisMesh.frustumCulled=false;
  debrisMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);root.add(debrisMesh);
  let debrisCursor=0;
  for(let i=0;i<debrisCapacity;i++){
    debris.push({active:false,pos:new THREE.Vector3(),velocity:new THREE.Vector3(),rotation:new THREE.Euler(),spin:new THREE.Vector3(),size:new THREE.Vector3(),life:0,maxLife:1,rest:false,source:null});
    dummy.position.set(0,-1000,0);dummy.scale.setScalar(0);dummy.updateMatrix();debrisMesh.setMatrixAt(i,dummy.matrix);debrisMesh.setColorAt(i,color('#b6b8a1'));
  }
  function writeDebris(i){
    const b=debris[i];dummy.position.copy(b.pos);dummy.rotation.copy(b.rotation);
    const fade=b.life<1.4?THREE.MathUtils.smoothstep(b.life,0,1.4):1;
    dummy.scale.copy(b.size).multiplyScalar(b.active?fade:0);dummy.updateMatrix();debrisMesh.setMatrixAt(i,dummy.matrix);
  }
  function fragment(d,point,power=1,complete=false){
    d.mesh.geometry.computeBoundingBox();const box=d.mesh.geometry.boundingBox;
    const count=complete?(d.type==='tree'?20:d.type==='keep'?42:30):5;
    const tintAttribute=d.mesh.geometry.attributes.color;
    d.mesh.updateMatrixWorld(true);
    for(let n=0;n<count;n++){
      const i=debrisCursor++%debrisCapacity,b=debris[i];b.active=true;b.rest=false;b.source=d;
      const local=new THREE.Vector3(between(box.min.x,box.max.x),between(Math.max(.3,box.min.y),box.max.y),between(box.min.z,box.max.z));
      if(!complete){d.mesh.worldToLocal(local.copy(point));local.y=THREE.MathUtils.clamp(local.y+.4,box.min.y+.3,box.max.y);local.x+=between(-1,1);local.z+=between(-1,1);}
      b.pos.copy(local);d.mesh.localToWorld(b.pos);
      const out=b.pos.clone().sub(point);out.y=0;if(out.lengthSq()<.01)out.set(between(-1,1),0,between(-1,1));out.normalize();
      b.velocity.copy(out).multiplyScalar(between(1.2,4)*power);b.velocity.y=between(2,5.5)*Math.sqrt(power);
      b.rotation.set(rand()*3,rand()*3,rand()*3);b.spin.set(between(-3,3),between(-3,3),between(-3,3));
      const scale=complete?between(.25,.72):between(.1,.28);b.size.set(scale*between(.7,1.6),scale*between(.65,1.1),scale*between(.7,1.5));
      if(d.type==='tree'&&n%3===0)b.size.set(.16,between(.65,1.4),.16);
      b.life=b.maxLife=between(12,18);
      const index=Math.floor(rand()*tintAttribute.count);terrainTint.fromBufferAttribute(tintAttribute,index).multiply(d.mesh.material.color);
      debrisMesh.setColorAt(i,terrainTint);writeDebris(i);
    }
    debrisMesh.instanceMatrix.needsUpdate=true;debrisMesh.instanceColor.needsUpdate=true;
    if(complete){d.dead=true;d.fragments=true;d.mesh.visible=false;d.velocity.set(0,0,0);}
  }

  // Small, soft fire/ash particles remain after the initial spell flash.
  const haloBytes=new Uint8Array(16*16*4);
  for(let y=0;y<16;y++)for(let x=0;x<16;x++){
    const offset=(y*16+x)*4,r=Math.hypot((x-7.5)/7.5,(y-7.5)/7.5);
    haloBytes[offset]=haloBytes[offset+1]=haloBytes[offset+2]=255;haloBytes[offset+3]=Math.round(Math.max(0,1-r)**2*255);
  }
  const halo=new THREE.DataTexture(haloBytes,16,16,THREE.RGBAFormat);halo.needsUpdate=true;
  function airPool(count,size,opacity,additive){
    const positions=new Float32Array(count*3),colors=new Float32Array(count*3),alpha=new Float32Array(count),data=[];
    for(let i=0;i<count;i++){positions[i*3+1]=-1000;data.push({active:false,pos:new THREE.Vector3(),velocity:new THREE.Vector3(),life:0,max:1,tint:new THREE.Color()});}
    const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.BufferAttribute(positions,3));g.setAttribute('color',new THREE.BufferAttribute(colors,3));g.setAttribute('airAlpha',new THREE.BufferAttribute(alpha,1));
    const material=new THREE.PointsMaterial({size,map:halo,vertexColors:true,transparent:true,opacity,depthWrite:false,blending:additive?THREE.AdditiveBlending:THREE.NormalBlending});
    material.onBeforeCompile=shader=>{
      shader.vertexShader='attribute float airAlpha; varying float vAirAlpha;\n'+shader.vertexShader;
      shader.vertexShader=shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nvAirAlpha = airAlpha;');
      shader.fragmentShader='varying float vAirAlpha;\n'+shader.fragmentShader;
      shader.fragmentShader=shader.fragmentShader.replace('#include <color_fragment>','#include <color_fragment>\ndiffuseColor.a *= vAirAlpha;');
    };material.customProgramCacheKey=()=> 'meadow-air-fade';
    const m=new THREE.Points(g,material);m.frustumCulled=false;root.add(m);
    return {data,positions,colors,alpha,mesh:m,cursor:0};
  }
  const embers=airPool(180,.5,.95,true),smoke=airPool(90,1.2,.27,false),burnSpots=[],fields=[];
  function air(pool,point,velocity,tint,life){
    const i=pool.cursor++%pool.data.length,a=pool.data[i];a.active=true;a.pos.copy(point);a.velocity.copy(velocity);a.tint.set(tint);a.life=a.max=life;
  }
  function burnAt(point,radius){
    const existing=burnSpots.find(b=>Math.hypot(b.pos.x-point.x,b.pos.z-point.z)<radius*.65);
    if(existing){existing.life=Math.max(existing.life,6);return;}
    if(burnSpots.length>=16)burnSpots.shift();burnSpots.push({pos:new THREE.Vector3(point.x,heightAt(point.x,point.z)+.2,point.z),radius:Math.min(radius*.45,1.7),life:6,emit:0});
  }
  function addField(point,radius,kind){
    const same=fields.find(f=>f.kind===kind&&f.pos.distanceTo(point)<radius*.6);
    if(same){same.life=Math.max(same.life,kind==='wind'?.65:2.6);same.pos.copy(point);return;}
    if(fields.length>=6)fields.shift();fields.push({pos:point.clone(),radius:radius+2,kind,life:kind==='wind'?.65:kind==='gather'?2.1:2.6,age:0});
  }
  const forceOffset=new THREE.Vector3();
  function fieldForce(position,field,acceleration){
    forceOffset.copy(position).sub(field.pos);const distance=Math.hypot(forceOffset.x,forceOffset.z);
    if(distance>field.radius||distance<.01)return false;
    const falloff=1-distance/field.radius,nx=forceOffset.x/distance,nz=forceOffset.z/distance;
    if(field.kind==='singularity'){
      acceleration.x+=(-nx*26-nz*13)*falloff;acceleration.z+=(-nz*26+nx*13)*falloff;
      acceleration.y+=(field.pos.y+2-position.y)*8*falloff+8;
    }else if(field.kind==='tornado'){
      acceleration.x+=(-nz*32-nx*8)*falloff;acceleration.z+=(nx*32-nz*8)*falloff;acceleration.y+=24*falloff;
    }else if(field.kind==='gather'){
      acceleration.x-=nx*25*falloff;acceleration.z-=nz*25*falloff;
      const lift=field.age<1.35?field.pos.y+7:field.pos.y-2;acceleration.y+=(lift-position.y)*12*falloff+9;
    }else{
      acceleration.x+=nx*34*falloff;acceleration.z+=nz*34*falloff;acceleration.y+=3*falloff;
    }
    return true;
  }

  const scorches=[];
  function mark(point,radius,tint) {
    const shape=new THREE.CircleGeometry(radius,32);shape.rotateX(-Math.PI/2);
    const positions=shape.attributes.position;
    for(let i=0;i<positions.count;i++)positions.setY(i,heightAt(point.x+positions.getX(i),point.z+positions.getZ(i))+.05);
    const m=new THREE.Mesh(shape,new THREE.MeshBasicMaterial({color:tint,transparent:true,opacity:.34,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-2}));
    m.position.set(point.x,0,point.z);root.add(m);scorches.push(m);
    if(scorches.length>32){const old=scorches.shift();root.remove(old);old.geometry.dispose();old.material.dispose();}
  }
  const terrainTint = new THREE.Color(), instanceTint = new THREE.Color();
  function changeMeadow(point,radius,{growth,frost,wind,fire,strong}) {
    if(!(growth||frost||wind||fire||strong))return;
    const area=Math.max(1.6,radius),isBurn=fire||strong;
    const target=frost?color('#a5d5dd'):isBurn?color('#4e4d36'):color('#739957');
    const terrainAttribute=terrain.attributes.color;
    for(let i=0;i<p.count;i++) {
      const distance=Math.hypot(p.getX(i)-point.x,p.getZ(i)-point.z);
      if(distance>area*1.25)continue;
      const blend=THREE.MathUtils.clamp((area*1.25-distance)/(area*.4),0,1);
      terrainTint.fromArray(growth?originalTerrainColors:terrainColors,i*3);
      if(!growth)terrainTint.lerp(target,blend*.92);
      terrainTint.toArray(terrainColors,i*3);
    }
    terrainAttribute.needsUpdate=true;
    for(let i=0;i<grassPositions.length;i++) {
      const [x,z]=grassPositions[i];if(Math.hypot(x-point.x,z-point.z)>area)continue;
      const offset=i*16;
      grassMesh.instanceMatrix.array.set(originalGrassMatrices.subarray(offset,offset+16),offset);
      if(isBurn||wind)for(let j=4;j<7;j++)grassMesh.instanceMatrix.array[offset+j]*=.12;
      instanceTint.fromArray(originalGrassColors,i*3);
      if(!growth)instanceTint.lerp(target,frost?.85:isBurn?.92:.2);
      grassMesh.setColorAt(i,instanceTint);
    }
    grassMesh.instanceMatrix.needsUpdate=true;grassMesh.instanceColor.needsUpdate=true;
    for(let i=0;i<flowerPositions.length;i++) {
      const [x,z]=flowerPositions[i];if(Math.hypot(x-point.x,z-point.z)>area)continue;
      const offset=i*16;
      flowers.instanceMatrix.array.set(originalFlowerMatrices.subarray(offset,offset+16),offset);
      if(isBurn)for(let j=0;j<12;j++)flowers.instanceMatrix.array[offset+j]*=.06;
      else if(wind)for(let j=4;j<7;j++)flowers.instanceMatrix.array[offset+j]*=.2;
      instanceTint.fromArray(originalFlowerColors,i*3);
      if(frost)instanceTint.lerp(color('#d5edf0'),.82);
      flowers.setColorAt(i,instanceTint);
    }
    flowers.instanceMatrix.needsUpdate=true;flowers.instanceColor.needsUpdate=true;
  }
  function hit(point,radius,spell) {
    const name=String(typeof spell==='object'?(spell.id||spell.name):spell).toLowerCase();
    const moon=typeof spell==='object'&&!!spell.moon,moonPower=moon?THREE.MathUtils.clamp(spell.power||0,0,1):0;
    const growth=/growth|grow|nature|生命|生长/.test(name),frost=/frost|ice|冰/.test(name),wind=/wind|tornado|风/.test(name);
    const fire=/fire|flame|火/.test(name),strong=/explosion|blast|singularity|void|black|cleave|gather|爆|黑|切|聚/.test(name);
    const fieldKind=/singularity|void|black|黑/.test(name)?'singularity':/tornado|龙卷/.test(name)?'tornado':/gather|聚/.test(name)?'gather':wind?'wind':null;
    if(fieldKind)addField(point,radius,fieldKind);
    if(fire)burnAt(point,radius);
    if(growth||frost){
      for(let i=burnSpots.length-1;i>=0;i--)if(burnSpots[i].pos.distanceTo(point)<radius+burnSpots[i].radius)burnSpots.splice(i,1);
      if(growth)for(let i=fields.length-1;i>=0;i--)if(fields[i].pos.distanceTo(point)<radius)fields.splice(i,1);
    }
    changeMeadow(point,radius,{growth,frost,wind,fire,strong});
    let affected=0;
    for(const d of destructibles){
      const dx=d.originalPosition.x-point.x,dz=d.originalPosition.z-point.z;
      if(Math.hypot(dx,dz)>radius+d.radius)continue;
      if(moon&&spell.hitSet?.has(d))continue;
      if(growth){
        restoreObject(d);affected++;
        for(let i=0;i<debris.length;i++)if(debris[i].source===d){debris[i].active=false;writeDebris(i);}
        debrisMesh.instanceMatrix.needsUpdate=true;continue;
      }
      if(d.dead)continue;
      if(moon)spell.hitSet?.add(d);
      affected++;
      if(frost){d.frozen=true;d.burn=0;if(d.mesh.material.userData.meadowFlex)d.mesh.material.userData.meadowFlex.value=0;d.mesh.material.color.set('#a8d8e5');d.health=Math.max(1,d.health-.5);continue;}
      d.frozen=false;d.health-=moon?3+11*moonPower:strong?5:wind?1.4:fire?2:1;
      if(d.mesh.material.userData.meadowFlex)d.mesh.material.userData.meadowFlex.value=1;
      if(fire){d.mesh.material.color.set('#8e7158');d.burn=7;}
      const distance=Math.max(1,Math.hypot(dx,dz));
      const impulse=d.type==='tree'?(wind?1.3:.5):.1;
      d.swayVelocity.x+=(Math.abs(dx)+Math.abs(dz)<.01?.6:dz/distance)*impulse;d.swayVelocity.y-=(Math.abs(dx)+Math.abs(dz)<.01?.3:dx/distance)*impulse;
      fragment(d,point,moon?1.6+moonPower*2.2:strong?1.4:wind?.8:.7,d.health<=0);
      if(moon&&spell.direction)for(const b of debris){if(b.active&&b.source===d){b.velocity.addScaledVector(spell.direction,3+moonPower*7);b.rest=false;}}
    }
    if(growth){
      for(let i=scorches.length-1;i>=0;i--)if(Math.hypot(scorches[i].position.x-point.x,scorches[i].position.z-point.z)<radius*2){root.remove(scorches[i]);scorches[i].geometry.dispose();scorches[i].material.dispose();scorches.splice(i,1);}
    }else if(frost)mark(point,radius*.8,'#b2d9dd');else if(fire||strong)mark(point,radius*.7,fire?'#765d42':'#8c8065');
    return affected;
  }
  function restoreObject(d){
    d.health=d.maxHealth;d.dead=false;d.frozen=false;d.burn=0;d.fragments=false;d.mesh.visible=true;
    d.mesh.position.copy(d.originalPosition);d.mesh.rotation.copy(d.originalRotation);d.mesh.scale.copy(d.originalScale);d.mesh.material.color.set('#ffffff');
    if(d.mesh.material.userData.meadowFlex)d.mesh.material.userData.meadowFlex.value=1;
    d.velocity.set(0,0,0);d.sway.set(0,0);d.swayVelocity.set(0,0);
  }
  function reset(){
    terrainColors.set(originalTerrainColors);terrain.attributes.color.needsUpdate=true;
    grassMesh.instanceColor.array.set(originalGrassColors);grassMesh.instanceColor.needsUpdate=true;
    grassMesh.instanceMatrix.array.set(originalGrassMatrices);grassMesh.instanceMatrix.needsUpdate=true;
    flowers.instanceColor.array.set(originalFlowerColors);flowers.instanceColor.needsUpdate=true;
    flowers.instanceMatrix.array.set(originalFlowerMatrices);flowers.instanceMatrix.needsUpdate=true;
    for(const d of destructibles)restoreObject(d);
    for(let i=0;i<debris.length;i++){debris[i].active=false;debris[i].source=null;writeDebris(i);}debrisMesh.instanceMatrix.needsUpdate=true;
    for(const pool of [embers,smoke]){for(let i=0;i<pool.data.length;i++){pool.data[i].active=false;pool.positions[i*3+1]=-1000;pool.alpha[i]=0;}pool.mesh.geometry.attributes.position.needsUpdate=true;pool.mesh.geometry.attributes.airAlpha.needsUpdate=true;}
    burnSpots.length=0;fields.length=0;windGust.value.w=0;
    for(const m of scorches){root.remove(m);m.geometry.dispose();m.material.dispose();}scorches.length=0;
  }
  const acceleration=new THREE.Vector3(),springPull=new THREE.Vector2();
  let animationTime=0;
  function update(dt,t){
    // Freeze means no motion, damping, particle ageing, or shader-time advance.
    if(!(dt>0))return;
    dt=Math.min(dt,.05);animationTime+=dt;const time=animationTime;windClock.value=time;
    sails.rotation.z=time*.16;const millAlive=!destructibles.find(d=>d.mesh===millBody)?.dead;sails.visible=millAlive;hub.visible=millAlive;
    flag.visible=flagPole.visible=!destructibles.find(d=>d.mesh===keep)?.dead;
    clouds.position.x=Math.sin(time*.012)*2;
    const a=flag.geometry.attributes.position;
    for(let i=0;i<a.count;i++){const x=a.getX(i);a.setZ(i,Math.sin(time*2+x*3)*.12*(x+.9)/1.8);}a.needsUpdate=true;
    waterRipples.forEach((r,i)=>{r.scale.setScalar(1+((time*.12+i*.25)%1)*1.3);r.material.opacity=.2*(1-((time*.12+i*.25)%1));});
    windGust.value.w*=Math.exp(-dt*4);
    for(let i=fields.length-1;i>=0;i--){
      const f=fields[i];f.life-=dt;f.age+=dt;
      if(f.life<=0){
        if(f.kind==='singularity')for(const b of debris){if(!b.active||b.pos.distanceTo(f.pos)>f.radius)continue;forceOffset.copy(b.pos).sub(f.pos);forceOffset.y=.4;forceOffset.normalize();b.velocity.addScaledVector(forceOffset,7);b.rest=false;}
        fields.splice(i,1);continue;
      }
      windGust.value.set(f.pos.x,f.pos.z,f.radius,Math.min(f.life,1)*(f.kind==='wind'?2:1));
      for(const d of destructibles){
        if(d.dead||d.frozen)continue;
        const distance=Math.hypot(d.originalPosition.x-f.pos.x,d.originalPosition.z-f.pos.z);
        if(distance>f.radius+d.radius)continue;
        const falloff=Math.max(.15,1-distance/(f.radius+d.radius));
        if(f.kind!=='wind'){
          d.health-=dt*(f.kind==='singularity'?4.4:f.kind==='gather'?3:1.4)*falloff;
          if(d.health<=0){fragment(d,f.pos,1.1,true);continue;}
        }
        springPull.set(d.originalPosition.z-f.pos.z,f.pos.x-d.originalPosition.x);if(springPull.lengthSq()<.01)springPull.set(.6,-.3);springPull.normalize().multiplyScalar(dt*(d.type==='tree'?5:.2)*falloff);
        d.swayVelocity.add(springPull);
      }
    }
    for(const d of destructibles){
      if(d.dead||!d.mesh.visible||d.frozen)continue;
      if(d.burn>0){d.burn-=dt;d.health-=dt*.18;if(d.health<=0){fragment(d,d.originalPosition,1,true);continue;}}
      d.swayVelocity.addScaledVector(d.sway,-dt*26).multiplyScalar(Math.exp(-dt*5.4));d.sway.addScaledVector(d.swayVelocity,dt);
      d.sway.clampScalar(-.18,.18);d.mesh.rotation.x=d.originalRotation.x+d.sway.x;d.mesh.rotation.z=d.originalRotation.z+d.sway.y;
    }
    let debrisDirty=false;
    for(let i=0;i<debris.length;i++){
      const b=debris[i];if(!b.active)continue;b.life-=dt;
      if(b.life<=0){b.active=false;writeDebris(i);debrisDirty=true;continue;}
      acceleration.set(0,-11,0);let influenced=false;
      for(const f of fields)if(fieldForce(b.pos,f,acceleration))influenced=true;
      if(influenced)b.rest=false;
      if(!b.rest){
        b.velocity.addScaledVector(acceleration,dt).multiplyScalar(Math.exp(-dt*.45));b.pos.addScaledVector(b.velocity,dt);
        b.rotation.x+=b.spin.x*dt;b.rotation.y+=b.spin.y*dt;b.rotation.z+=b.spin.z*dt;
        const floorY=heightAt(b.pos.x,b.pos.z)+b.size.y*.42;
        if(b.pos.y<floorY){
          b.pos.y=floorY;
          if(b.velocity.y<-.65){b.velocity.y*=-.27;b.velocity.x*=.72;b.velocity.z*=.72;b.spin.multiplyScalar(.55);}
          else{b.velocity.y=0;b.velocity.x*=Math.exp(-dt*9);b.velocity.z*=Math.exp(-dt*9);b.spin.multiplyScalar(Math.exp(-dt*9));if(b.velocity.lengthSq()<.02&&!influenced)b.rest=true;}
        }
      }
      writeDebris(i);debrisDirty=true;
    }
    if(debrisDirty)debrisMesh.instanceMatrix.needsUpdate=true;
    for(let i=burnSpots.length-1;i>=0;i--){
      const b=burnSpots[i];b.life-=dt;if(b.life<=0){burnSpots.splice(i,1);continue;}b.emit+=dt*15;
      while(b.emit>=1){
        b.emit--;const pos=b.pos.clone().add(new THREE.Vector3(between(-b.radius,b.radius),0,between(-b.radius,b.radius)));
        air(embers,pos,new THREE.Vector3(between(-.2,.35),between(1,2.5),between(-.2,.2)),rand()<.3?'#ffd17c':'#f18d3e',between(.5,1.2));
        if(rand()<.22)air(smoke,pos,new THREE.Vector3(.35,between(.8,1.4),.12),'#77796b',between(1.6,2.8));
      }
    }
    for(const pool of [embers,smoke]){
      let dirty=false;
      for(let i=0;i<pool.data.length;i++){
        const q=pool.data[i];if(!q.active)continue;q.life-=dt;dirty=true;
        if(q.life<=0){q.active=false;pool.positions[i*3+1]=-1000;pool.alpha[i]=0;continue;}
        q.pos.addScaledVector(q.velocity,dt);q.pos.x+=Math.sin(time*2+q.pos.z)*dt*.12;
        q.pos.toArray(pool.positions,i*3);q.tint.toArray(pool.colors,i*3);pool.alpha[i]=Math.sin(Math.PI*q.life/q.max);
      }
      if(dirty){pool.mesh.geometry.attributes.position.needsUpdate=true;pool.mesh.geometry.attributes.color.needsUpdate=true;pool.mesh.geometry.attributes.airAlpha.needsUpdate=true;}
    }
  }
  return {heightAt,destructibles,update,reset,hit,ground,root,pond};
}
