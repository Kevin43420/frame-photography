import * as THREE from './vendor/three.module.js';

// The uploaded architecture stays intact. These small additions turn its
// surrounding space into a walkable place, rather than a model turntable.
export async function createVenues(scene, loaderOrOptions) {
  const loadGLB = typeof loaderOrOptions === 'function' ? loaderOrOptions : loaderOrOptions?.loadGLB;
  if (typeof loadGLB !== 'function') throw new TypeError('createVenues needs a loadGLB(url) function.');
  const root = new THREE.Group(); root.name = 'Museum walks'; scene.add(root);
  const planeGeometry = new THREE.PlaneGeometry(1, 1);
  const cubeGeometry = new THREE.BoxGeometry(1, 1, 1);
  const cylinderGeometry = new THREE.CylinderGeometry(1, 1, 1, 10);
  const crownGeometry = new THREE.IcosahedronGeometry(1, 1);
  const scratch = new THREE.Object3D(), tint = new THREE.Color();
  const resources = new Set([planeGeometry, cubeGeometry, cylinderGeometry, crownGeometry]);
  const materials = new Map();
  let active = null, animationTime = 0;
  const list = [];
  const material = (hex, extra = {}) => {
    const key = hex + JSON.stringify(extra);
    if (!materials.has(key)) { const m = new THREE.MeshStandardMaterial({ color: hex, roughness: .83, ...extra }); materials.set(key, m); resources.add(m); }
    return materials.get(key);
  };
  function mesh(parent, geometry, mat, position, scale, rotation) {
    const m = new THREE.Mesh(geometry, mat); if (position) m.position.set(...position); if (scale) m.scale.set(...scale); if (rotation) m.rotation.set(...rotation);
    m.castShadow = true; m.receiveShadow = true; parent.add(m); return m;
  }
  function box(parent, hex, position, scale, extra) { return mesh(parent, cubeGeometry, material(hex, extra), position, scale); }
  function flat(parent, hex, x, z, width, depth, y = .012, extra) { return mesh(parent, planeGeometry, material(hex, { side: THREE.DoubleSide, ...extra }), [x, y, z], [width, depth, 1], [-Math.PI / 2, 0, 0]); }
  function instances(parent, geometry, mat, transforms) {
    const m = new THREE.InstancedMesh(geometry, mat, transforms.length);
    transforms.forEach((p, i) => {
      scratch.position.set(...p.position); scratch.rotation.set(...(p.rotation || [0, 0, 0])); scratch.scale.set(...(p.scale || [1, 1, 1])); scratch.updateMatrix(); m.setMatrixAt(i, scratch.matrix);
      if (p.color) m.setColorAt(i, tint.set(p.color));
    }); m.castShadow = true; m.receiveShadow = true; parent.add(m); return m;
  }
  function collider(entry, x, z, width, depth, height = 4, bottom = 0) {
    const b = new THREE.Box3(new THREE.Vector3(x - width / 2, bottom, z - depth / 2), new THREE.Vector3(x + width / 2, bottom + height, z + depth / 2)); entry.colliders.push(b); return b;
  }
  function makeEntry(id, name, en, description, bounds, groundHex, lighting, spawn) {
    const group = new THREE.Group(); group.name = name; group.visible = false; root.add(group);
    const entry = { id, name, en, description, root: group, bounds, groundY: .05, spawn: new THREE.Vector3(...spawn), heading: 0,
      cameraYaw: 0, cameraPitch: .05, model: null, modelMeshes: [], colliders: [], npcs: [], animations: [], lights: [], lighting,
      background: lighting.background, fog: lighting.fog, night: lighting.night || false };
    const ground = flat(group, groundHex, 0, 0, 180, 160, .004); ground.name = `${id} walkable plaza`; ground.castShadow = false; entry.ground = ground;
    entry.walkBounds = new THREE.Box3(new THREE.Vector3(bounds.minX, -1, bounds.minZ), new THREE.Vector3(bounds.maxX, 35, bounds.maxZ));
    list.push(entry); return entry;
  }
  function paving(entry, x, z, width, depth, hex, lineHex, spacing = 2) {
    flat(entry.root, hex, x, z, width, depth, .021);
    const lines = [];
    for (let a = -width / 2; a <= width / 2; a += spacing) lines.push({ position: [x + a, .026, z], scale: [.018, .007, depth] });
    for (let a = -depth / 2; a <= depth / 2; a += spacing) lines.push({ position: [x, .027, z + a], scale: [width, .007, .018] });
    instances(entry.root, cubeGeometry, material(lineHex), lines).castShadow = false;
  }
  function treeLine(entry, positions, leaf = '#617865', scale = 1) {
    const trunks = [], crowns = [], planters = [];
    positions.forEach(([x, z], i) => {
      const h = (3.2 + (i % 3) * .35) * scale;
      trunks.push({ position: [x, h / 2, z], scale: [.14 * scale, h, .14 * scale] });
      for (let j = 0; j < 3; j++) crowns.push({ position: [x + Math.sin(j * 2.1) * .7 * scale, h + (.65 + j * .25) * scale, z + Math.cos(j * 2.1) * .7 * scale], scale: [1.38 * scale, 1.55 * scale, 1.35 * scale], color: j === 1 ? '#79957a' : leaf });
      planters.push({ position: [x, .24, z], scale: [2.9 * scale, .48, 2.9 * scale] });
      collider(entry, x, z, 2.7 * scale, 2.7 * scale, .6);
    });
    instances(entry.root, cylinderGeometry, material('#796b57'), trunks);
    const foliage = instances(entry.root, crownGeometry, material('#ffffff'), crowns);
    entry.animations.push((dt, t) => { foliage.rotation.z = Math.sin(t * .8) * .0015; });
    instances(entry.root, cubeGeometry, material(entry.night ? '#3d474a' : '#a2a79b'), planters);
  }
  function lamps(entry, positions, height = 5, warm = '#f4d4a0') {
    const poles = [], heads = [], bulbs = [];
    positions.forEach(([x, z]) => {
      poles.push({ position: [x, height / 2, z], scale: [.07, height, .07] });
      heads.push({ position: [x + .45, height - .07, z], scale: [1.1, .12, .28] });
      bulbs.push({ position: [x + .49, height - .15, z], scale: [.75, .035, .2] });
      collider(entry, x, z, .25, .25, height);
    });
    instances(entry.root, cylinderGeometry, material('#404b4c', { metalness: .4 }), poles);
    instances(entry.root, cubeGeometry, material('#404b4c', { metalness: .4 }), heads);
    instances(entry.root, cubeGeometry, material(warm, { emissive: warm, emissiveIntensity: entry.night ? 1.8 : .5, toneMapped: false }), bulbs);
  }
  function benches(entry, positions, rotation = 0) {
    const seats = [], legs = [];
    for (const [x, z] of positions) {
      for (let j = 0; j < 4; j++) seats.push({ position: [x, .65, z + (j - 1.5) * .16], scale: [2.9, .095, .12], rotation: [0, rotation, 0] });
      for (const dx of [-1.08, 1.08]) legs.push({ position: [x + dx, .31, z], scale: [.13, .62, .7], rotation: [0, rotation, 0] });
      collider(entry, x, z, 3, .8, .9);
    }
    instances(entry.root, cubeGeometry, material('#96785e'), seats); instances(entry.root, cubeGeometry, material('#4b5553'), legs);
  }
  function danceFloor(entry, center, radius = 4, accent = '#c6a36b') {
    const y = entry.groundY + .008, ringGeometry = new THREE.RingGeometry(radius - .045, radius, 96);
    resources.add(ringGeometry);
    const ring = mesh(entry.root, ringGeometry, material(accent, { emissive: accent, emissiveIntensity: entry.night ? .6 : .08, side: THREE.DoubleSide, transparent: true, opacity: .8 }), [center[0], y, center[1]], null, [-Math.PI / 2, 0, 0]);
    ring.castShadow = false;
    const ticks = [];
    for (let i = 0; i < 32; i++) {
      const a = i / 32 * Math.PI * 2;
      ticks.push({ position: [center[0] + Math.sin(a) * (radius - .35), y, center[1] + Math.cos(a) * (radius - .35)], scale: [.035, .008, i % 4 === 0 ? .2 : .1], rotation: [0, a, 0] });
    }
    instances(entry.root, cubeGeometry, material(accent, { emissive: accent, emissiveIntensity: entry.night ? .45 : 0 }), ticks).castShadow = false;
    const floor = { center: new THREE.Vector3(center[0], entry.groundY, center[1]), radius, active: false, mesh: ring };
    entry.danceFloor = floor;
    entry.animations.push((dt, t) => { ring.material.emissiveIntensity = (entry.night ? .5 : .06) + (floor.active ? .25 * (.5 + .5 * Math.sin(t * 6)) : 0); });
  }
  function pinLight(entry, color, position, intensity, distance) {
    const l = new THREE.PointLight(color, intensity, distance, 2); l.position.set(...position); entry.root.add(l); entry.lights.push(l); return l;
  }

  const mplus = makeEntry('mplus', '香港 M+ 海滨', 'M+ · WEST KOWLOON', '在维港晚风里遇见电影角色，走进属于你的艺术广场。',
    { minX: -48, maxX: 48, minZ: -28, maxZ: 23.1 }, '#b7b5a9',
    { background: '#b7c4d0', fog: '#b7c4d0', fogDensity: .0035, sky: '#e5e4da', ground: '#555e65', hemisphereIntensity: 1.65, sun: '#ffd0a1', sunIntensity: 2.35, sunPosition: [-38, 44, 34], exposure: 1.02, night: false }, [-1, .05, 21.8]);
  mplus.ground.position.z = -29; mplus.ground.scale.set(180, 110, 1); mplus.cameraPitch = -.14;
  mplus.npcs = [
    { id: 'mplus-guide', kind: 'noface', name: '无脸人', role: '海滨向导', position: new THREE.Vector3(-4.1, .05, 18.8), heading: Math.PI },
    { id: 'mplus-dancer', kind: 'po', name: '小波', role: '广场舞伴', position: new THREE.Vector3(3.3, .05, 19.1), heading: Math.PI },
  ];
  // Ground additions stop at the model's original esplanade and rail.
  paving(mplus, 0, 21.4, 82, 4.2, '#b6b4a6', '#a3a696', 2.6);
  danceFloor(mplus, [5.6, 19.4], 3.2, '#bf9f72');
  treeLine(mplus, [[-39, 17], [-32, 19.5], [31, 19.5], [39, 17], [-43, 4], [43, 4]], '#5f7a6d', .95);
  benches(mplus, [[-20, 21.5], [21, 21.5], [-29, 14], [29, 14]]);
  lamps(mplus, [[-35, 22.6], [-24, 22.6], [24, 22.6], [35, 22.6]], 4.9);
  collider(mplus, 0, -2.5, 70, 28.8, 6.2); // elevated podium and the hall's rear wall
  collider(mplus, -42, -2.5, 2, 29, 6); collider(mplus, 42, -2.5, 2, 29, 6);
  collider(mplus, 0, 23.65, 84, .18, 1.1); // waterside rail, never the plaza floor
  const waterGeo = new THREE.PlaneGeometry(210, 110, 80, 34); resources.add(waterGeo);
  const waterMat = material('#4f7c85', { roughness: .27, metalness: .28, transparent: true, opacity: .97 });
  const sea = mesh(mplus.root, waterGeo, waterMat, [0, -.16, 82], null, [-Math.PI / 2, 0, 0]); sea.castShadow = false;
  const seaTime = { value: 0 };
  waterMat.onBeforeCompile = shader => {
    shader.uniforms.harbourTime = seaTime;
    shader.vertexShader = 'uniform float harbourTime;\n' + shader.vertexShader;
    shader.vertexShader = shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed.z += sin(position.x * 0.17 + harbourTime * 0.85) * .07 + sin(position.y * .25 - harbourTime * 1.2) * .055;');
  }; waterMat.customProgramCacheKey = () => 'harbour-small-waves-v1';
  mplus.animations.push((dt, t) => { seaTime.value = t; });
  const city = [], windows = [];
  for (let i = 0; i < 42; i++) {
    const x = -105 + i * 5.2, h = 9 + (Math.sin(i * 3.12) * .5 + .5) * 24;
    city.push({ position: [x, h / 2 - .3, 134 + Math.sin(i) * 9], scale: [3 + (i % 3) * .8, h, 4 + i % 4], color: ['#7e939d', '#93a6af', '#708994'][i % 3] });
    for (let j = 0; j < Math.floor(h / 2.3); j++) if ((j + i) % 3) windows.push({ position: [x, j * 2.3 + 1.1, 131.85 + Math.sin(i) * 9 - (i % 4) / 2], scale: [1.65, .12, .06] });
  }
  instances(mplus.root, cubeGeometry, material('#ffffff'), city).castShadow = false;
  instances(mplus.root, cubeGeometry, material('#e7c997', { emissive: '#dcb274', emissiveIntensity: .65 }), windows).castShadow = false;
  const boat = new THREE.Group(); mplus.root.add(boat);
  box(boat, '#e6ddd0', [0, .65, 0], [5.8, .9, 1.65]); box(boat, '#465b62', [0, .12, 0], [7.2, .8, 2]); box(boat, '#8aa6ad', [.5, 1.35, 0], [3.1, .55, 1.45]);
  mplus.animations.push((dt, t) => { boat.position.set(-35 + (t * .7) % 95, Math.sin(t * .8) * .08, 60); boat.rotation.z = Math.sin(t * .6) * .018; });

  const guggenheim = makeEntry('guggenheim', '纽约古根海姆', 'GUGGENHEIM · FIFTH AVENUE', '沿着螺旋建筑的弧线散步，在纽约街角收集新的相遇。',
    { minX: -36, maxX: 36, minZ: -32, maxZ: 26 }, '#b9b9af',
    { background: '#c7d5dd', fog: '#c7d5dd', fogDensity: .004, sky: '#f4ecda', ground: '#69756b', hemisphereIntensity: 1.9, sun: '#ffe5bf', sunIntensity: 2.4, sunPosition: [-28, 42, 30], exposure: 1, night: false }, [-.5, .05, 14.5]);
  guggenheim.cameraPitch = -.05;
  guggenheim.npcs = [
    { id: 'guggenheim-guide', kind: 'noface', name: '无脸人', role: '美术馆访客', position: new THREE.Vector3(-3.6, .05, 11.1), heading: Math.PI },
    { id: 'guggenheim-dancer', kind: 'po', name: '小波', role: '街角舞伴', position: new THREE.Vector3(3.3, .05, 11.7), heading: Math.PI },
  ];
  paving(guggenheim, 0, 15, 72, 21, '#c4c4b6', '#aaafa4', 2.8);
  flat(guggenheim.root, '#626b6d', 0, 32.7, 150, 13, .015);
  const streetPaint = [];
  for (let i = -10; i <= 10; i++) streetPaint.push({ position: [i * 6.5, .026, 32.7], scale: [3.1, .008, .13] });
  for (let i = 0; i < 8; i++) streetPaint.push({ position: [24.5, .026, 27.6 + i * 1.32], scale: [6, .008, .64] });
  instances(guggenheim.root, cubeGeometry, material('#d0c9a8'), streetPaint).castShadow = false;
  flat(guggenheim.root, '#718574', 0, 56, 150, 32, .01);
  treeLine(guggenheim, [[-31, 5], [-31, 18], [31, 5], [31, 18], [-27, 47], [-14, 47], [0, 47], [14, 47], [27, 47]], '#60755d', 1.15);
  lamps(guggenheim, [[-27, 24], [-13, 24], [13, 24], [27, 24]], 5.3);
  benches(guggenheim, [[-23, 17], [24, 17]]);
  danceFloor(guggenheim, [6, 14], 4, '#9e9a83');
  // Facade colliders leave the entire entrance sidewalk free.
  collider(guggenheim, -9.3, -13.5, 26.6, 28, 18);
  collider(guggenheim, 12.3, -10.6, 23.7, 23.1, 5.9);
  const neighbours = [];
  for (const x of [-53, -42, 43, 55]) neighbours.push({ position: [x, 11 + Math.abs(x) % 7, -18], scale: [9, 22 + Math.abs(x) % 13, 27], color: x < 0 ? '#8b8175' : '#a19b8e' });
  instances(guggenheim.root, cubeGeometry, material('#ffffff'), neighbours);
  const neighbourWindows = [];
  for (const x of [-53, -42, 43, 55]) for (let y = 2; y < 24; y += 3.3) for (const dx of [-2.4, 0, 2.4]) neighbourWindows.push({ position: [x + dx, y, -4.42], scale: [1.05, 1.8, .05] });
  instances(guggenheim.root, cubeGeometry, material('#52666e'), neighbourWindows).castShadow = false;

  const cinema = makeEntry('cinematheque', '夜映电影馆', 'NIGHT REEL · CINEMATHEQUE', '霓虹亮起，故事开场。和熟悉的角色聊聊天，或者一起跳支舞。',
    { minX: -35, maxX: 35, minZ: -25.5, maxZ: 28 }, '#444d52',
    { background: '#18232e', fog: '#18232e', fogDensity: .008, sky: '#9daeca', ground: '#312b35', hemisphereIntensity: 1.1, sun: '#9fb6df', sunIntensity: .65, sunPosition: [-20, 35, -18], exposure: 1.12, night: true }, [-.4, .05, 15.5]);
  cinema.cameraPitch = .02;
  cinema.npcs = [
    { id: 'cinematheque-guide', kind: 'noface', name: '无脸人', role: '午夜影迷', position: new THREE.Vector3(-3.5, .05, 12), heading: Math.PI },
    { id: 'cinematheque-dancer', kind: 'po', name: '小波', role: '霓虹舞伴', position: new THREE.Vector3(3.3, .05, 12.1), heading: Math.PI },
  ];
  paving(cinema, 0, 12.4, 70, 30, '#555b5c', '#41494d', 1.9);
  flat(cinema.root, '#303b43', 0, 34.1, 150, 13, .018);
  const cinemaStreetPaint = [];
  for (let i = -12; i <= 12; i++) cinemaStreetPaint.push({ position: [i * 5, .026, 34.1], scale: [2.5, .008, .08] });
  instances(cinema.root, cubeGeometry, material('#a49e87'), cinemaStreetPaint).castShadow = false;
  lamps(cinema, [[-30, 22], [-16, 24], [16, 24], [30, 22]], 4.9, '#dfb98b');
  treeLine(cinema, [[-31, 8], [-31, 21], [31, 8], [31, 21]], '#3f665e', .95);
  benches(cinema, [[-21, 19], [22, 19]]);
  danceFloor(cinema, [6.2, 12.5], 4, '#54b8bd');
  pinLight(cinema, '#ffc174', [0, 7, 2.4], 40, 24);
  pinLight(cinema, '#ffe0b7', [0, 6, 19], 38, 25);
  pinLight(cinema, '#69c4da', [-13, 5, 6], 22, 21);
  pinLight(cinema, '#c183a8', [14, 4.2, 11], 24, 18);
  // Keep the cinema's central entrance and public foyer accessible. The rear
  // auditorium walls and two facade panels are solid, not the whole footprint.
  collider(cinema, 0, -23, 24.4, 4.3, 9);
  collider(cinema, -12.65, -12, .5, 22, 11); collider(cinema, 12.65, -12, .5, 22, 11);
  collider(cinema, -8.7, -1.85, 9.1, .5, 6.5); collider(cinema, 8.7, -1.85, 9.1, .5, 6.5);
  collider(cinema, -20.2, -19.6, 15, .6, 6.8); collider(cinema, 20.2, -19.6, 15, .6, 6.8);
  const cityNight = [], nightWindows = [];
  for (let i = 0; i < 14; i++) {
    const x = -70 + i * 10.5, h = 12 + (i * 17 % 29);
    cityNight.push({ position: [x, h / 2, -49], scale: [7.6, h, 14], color: ['#2d3945', '#36404b', '#30343f'][i % 3] });
    for (let y = 3; y < h - 2; y += 3) for (const dx of [-2.1, .2, 2.1]) if ((i + y + dx) % 4 > 1) nightWindows.push({ position: [x + dx, y, -41.96], scale: [.8, 1.25, .05], color: y % 2 ? '#c5aa84' : '#87abb9' });
  }
  instances(cinema.root, cubeGeometry, material('#ffffff'), cityNight).castShadow = false;
  instances(cinema.root, cubeGeometry, material('#ffffff', { emissive: '#bea07b', emissiveIntensity: .65 }), nightWindows).castShadow = false;

  const specifications = [
    { entry: mplus, url: './assets/mplus.glb', scale: .72, z: 0 },
    { entry: guggenheim, url: './assets/guggenheim.glb', scale: 1.25, z: -10 },
    { entry: cinema, url: './assets/cinematheque.glb', scale: 1.65, z: -12 },
  ];
  await Promise.all(specifications.map(async ({ entry, url, scale, z }) => {
    const result = await loadGLB(url), model = result.scene || result;
    if (!model?.isObject3D) throw new TypeError(`The venue at ${url} did not contain a Three.js scene.`);
    model.scale.setScalar(scale); model.position.set(0, .02, z); model.name = `${entry.name} · uploaded architecture`;
    entry.root.add(model); entry.model = model;
    const luminous = [];
    model.traverse(o => {
      if (!o.isMesh) return;
      o.castShadow = true; o.receiveShadow = true; entry.modelMeshes.push(o);
      for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
        const name = m.name || '';
        if (/letter illumination|opal sign|incandescent|cyan neon|art screen/i.test(name)) {
          // Respect the uploaded base colours; emissive light only makes the
          // lettering and media art legible at their intended evening setting.
          if (m.emissive) m.emissive.copy(m.color);
          m.emissiveIntensity = /art screen/i.test(name) ? .24 : entry.night ? .8 : .32;
          luminous.push({ material: m, intensity: m.emissiveIntensity, phase: luminous.length * .73 });
        }
      }
    });
    if (luminous.length) entry.animations.push((dt, t) => { for (const l of luminous) l.material.emissiveIntensity = l.intensity * (1 + .035 * Math.sin(t * .65 + l.phase)); });
    model.updateMatrixWorld(true); entry.modelBounds = new THREE.Box3().setFromObject(model);
  }));

  function setScene(id) {
    active = list.find(v => v.id === id) || null;
    for (const entry of list) entry.root.visible = entry === active;
    return active;
  }
  function update(dt) {
    if (!active || !(dt > 0)) return;
    animationTime += Math.min(dt, .06);
    for (const animate of active.animations) animate(dt, animationTime);
  }
  function dispose() {
    root.removeFromParent();
    root.traverse(o => { if (o.isMesh || o.isPoints) { if (o.geometry) resources.add(o.geometry); for (const m of Array.isArray(o.material) ? o.material : [o.material]) if (m) resources.add(m); } });
    for (const resource of resources) resource.dispose?.();
  }
  return {
    root, scenes: list, setScene, update, heightAt: () => active?.groundY ?? .05,
    getColliders: () => active?.colliders || [], dispose,
    get activeId() { return active?.id || null; },
    get active() { return active; },
    get ground() { return active?.ground || null; },
    get modelMeshes() { return active?.modelMeshes || []; },
  };
}
