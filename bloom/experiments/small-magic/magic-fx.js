import * as THREE from './vendor/three.module.js';

// Soft point sprites share two fixed pools. No canvas textures, timers or per-frame
// geometry allocation: all motion is measured in world seconds.
const VERTEX = `
attribute vec3 tint;
attribute float particleSize;
attribute float opacity;
attribute float shape;
attribute float angle;
varying vec3 vTint;
varying float vOpacity;
varying float vShape;
varying float vAngle;
void main() {
  vec4 viewPosition = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * viewPosition;
  gl_PointSize = clamp(particleSize * 450.0 / max(0.4, -viewPosition.z), 0.0, 96.0);
  vTint = tint; vOpacity = opacity; vShape = shape; vAngle = angle;
}`;
const FRAGMENT = `
varying vec3 vTint;
varying float vOpacity;
varying float vShape;
varying float vAngle;
void main() {
  vec2 p = gl_PointCoord * 2.0 - 1.0;
  p = mat2(cos(vAngle), -sin(vAngle), sin(vAngle), cos(vAngle)) * p;
  float r = length(p);
  float alpha;
  if (vShape < 0.5) {
    alpha = exp(-r * r * 4.7) * (1.0 - smoothstep(0.65, 1.0, r));
  } else if (vShape < 1.5) {
    float leaf = length(p * vec2(1.1, 2.7));
    alpha = (1.0 - smoothstep(0.55, 1.0, leaf)) * (0.75 + 0.25 * (1.0 - smoothstep(0.0, 0.12, abs(p.y))));
  } else if (vShape < 2.5) {
    float diamond = abs(p.x) * 1.4 + abs(p.y) * 0.68;
    alpha = 1.0 - smoothstep(0.3, 0.75, diamond);
    alpha += 0.18 * exp(-r * r * 7.0);
  } else {
    float cloud = r + sin(p.x * 7.0 + vAngle) * 0.045 + cos(p.y * 8.0) * 0.04;
    alpha = (1.0 - smoothstep(0.0, 1.0, cloud)) * 0.55;
  }
  alpha *= vOpacity;
  if (alpha < 0.005) discard;
  gl_FragColor = vec4(vTint, alpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

const clamp = THREE.MathUtils.clamp;
const rand = (a, b) => a + Math.random() * (b - a);
const tmpColor = new THREE.Color();
const defaultDirection = new THREE.Vector3(0, 1, 0);
const UP = new THREE.Vector3(0, 1, 0);
const TAU = Math.PI * 2;

function createBatch(scene, capacity, additive) {
  const data = {
    position: new Float32Array(capacity * 3), tint: new Float32Array(capacity * 3),
    particleSize: new Float32Array(capacity), opacity: new Float32Array(capacity),
    shape: new Float32Array(capacity), angle: new Float32Array(capacity),
  };
  const geometry = new THREE.BufferGeometry();
  for (const [key, values] of Object.entries(data)) {
    geometry.setAttribute(key, new THREE.BufferAttribute(values, key === 'position' || key === 'tint' ? 3 : 1).setUsage(THREE.DynamicDrawUsage));
  }
  const material = new THREE.ShaderMaterial({
    vertexShader: VERTEX, fragmentShader: FRAGMENT, transparent: true,
    depthWrite: false, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
  });
  const points = new THREE.Points(geometry, material);
  points.frustumCulled = false;
  points.renderOrder = additive ? 5 : 4;
  scene.add(points);
  const particles = Array.from({ length: capacity }, () => ({
    active: false, pos: new THREE.Vector3(), velocity: new THREE.Vector3(),
    age: 0, life: 0, size: 0, alpha: 0, gravity: 0, drag: 0,
    growth: 0, rotation: 0, spin: 0, orbit: null,
  }));
  return { capacity, data, geometry, material, points, particles, cursor: 0 };
}

function destroyObject(scene, object) {
  const geometries = new Set(), materials = new Set();
  object.traverse(child => {
    if (child.geometry) geometries.add(child.geometry);
    if (child.material) (Array.isArray(child.material) ? child.material : [child.material]).forEach(m => materials.add(m));
  });
  scene.remove(object);
  geometries.forEach(g => g.dispose()); materials.forEach(m => m.dispose());
}

export function createMagicFX(scene) {
  const glow = createBatch(scene, 2300, true), soft = createBatch(scene, 1000, false);
  const batches = [glow, soft], transients = [];
  const trailBudgets = new Map();
  let time = 0, disposed = false;

  function particle(point, options = {}) {
    const kind = options.kind || 'spark';
    const batch = kind === 'smoke' || kind === 'dust' || kind === 'leaf' ? soft : glow;
    const i = batch.cursor++ % batch.capacity, p = batch.particles[i], offset = i * 3;
    p.active = true; p.age = 0; p.life = Math.max(.04, options.life || .75);
    p.pos.copy(point); p.velocity.copy(options.velocity || defaultDirection);
    p.size = options.size ?? .2; p.alpha = options.alpha ?? .9;
    p.drag = options.drag ?? 1.4; p.gravity = options.gravity ?? (kind === 'smoke' ? -.4 : 2.5);
    p.growth = options.growth ?? (kind === 'smoke' || kind === 'dust' ? 1.9 : -.3);
    p.rotation = rand(0, TAU); p.spin = options.spin ?? rand(-2, 2);
    p.orbit = options.orbit ? { ...options.orbit, center: options.orbit.center.clone() } : null;
    tmpColor.set(options.color || '#f6d58e');
    batch.data.tint[offset] = tmpColor.r; batch.data.tint[offset + 1] = tmpColor.g; batch.data.tint[offset + 2] = tmpColor.b;
    batch.data.position[offset] = point.x; batch.data.position[offset + 1] = point.y; batch.data.position[offset + 2] = point.z;
    batch.data.particleSize[i] = p.size; batch.data.opacity[i] = p.alpha;
    batch.data.shape[i] = kind === 'leaf' ? 1 : kind === 'shard' || kind === 'frost' ? 2 : kind === 'smoke' || kind === 'dust' ? 3 : 0;
    batch.data.angle[i] = p.rotation;
  }

  function emit(point, options = {}) {
    if (disposed) return;
    const direction = (options.direction || defaultDirection).clone().normalize();
    const count = Math.min(400, options.count ?? 35), speed = options.speed ?? 4;
    const spread = options.spread ?? 1;
    for (let i = 0; i < count; i++) {
      const a = rand(0, TAU), y = rand(-.2, 1), r = Math.sqrt(Math.max(0, 1 - y * y));
      const velocity = new THREE.Vector3(Math.cos(a) * r, y, Math.sin(a) * r);
      velocity.multiplyScalar(spread).addScaledVector(direction, 1 - spread).normalize().multiplyScalar(speed * rand(.25, 1));
      particle(point, { ...options, velocity, life: (options.life || .8) * rand(.6, 1.25), size: (options.size || .23) * rand(.6, 1.3) });
    }
  }

  function effect(duration, object, update) {
    if (disposed) return;
    if (object) scene.add(object);
    const e = { duration, age: 0, object, update, budget: 0 };
    transients.push(e);
    while (transients.length > 36) {
      const old = transients.shift(); if (old.object) destroyObject(scene, old.object);
    }
    return e;
  }

  function ring(point, color, radius, duration = .5, opacity = .24) {
    const mesh = new THREE.Mesh(new THREE.RingGeometry(.93, 1, 56), new THREE.MeshBasicMaterial({ color, transparent: true, opacity, side: THREE.DoubleSide, depthWrite: false }));
    mesh.position.copy(point); mesh.position.y += .09; mesh.rotation.x = -Math.PI / 2; mesh.scale.setScalar(.15);
    effect(duration, mesh, e => {
      const p = e.age / e.duration, ease = 1 - (1 - p) ** 3;
      mesh.scale.setScalar(.15 + radius * ease); mesh.material.opacity = opacity * (1 - p) ** 2;
    });
  }

  function pulse(point, color = '#d5dcb3', radius = 4) {
    ring(point, color, radius, .55, .26);
    emit(point, { color, count: 20, speed: radius * .8, life: .4, size: .3, gravity: 0 });
  }

  function smoke(point, color = '#706d5e', count = 18, scale = 1) {
    emit(point, { color, count, kind: 'smoke', speed: 1.5 * scale, life: 1.5, size: .7 * scale, alpha: .48, gravity: -.7, drag: 1.5, growth: 1.5, spread: .4 });
  }

  function impact(point, spell, color, scale = 1) {
    if (disposed) return;
    spell = ({ explosion: 'blast', singularity: 'void' })[spell] || spell;
    scale = clamp(scale, .4, 2.5);
    const center = point.clone().addScaledVector(UP, .12);
    if (spell === 'fire') {
      emit(center, { color: '#ffcc69', count: 65 * scale, speed: 7 * scale, life: .65, size: .32 * scale, gravity: 5 });
      emit(center, { color: '#ff7037', count: 40 * scale, speed: 4.5 * scale, life: .95, size: .16, gravity: 1 });
      smoke(center, '#777363', 25 * scale, scale);
      effect(1.15, null, (e, dt) => {
        e.budget += dt * 50 * (1 - e.age / e.duration);
        while (e.budget >= 1) { e.budget--; const p = center.clone().add(new THREE.Vector3(rand(-.7, .7), rand(0, .2), rand(-.7, .7))); particle(p, { color: Math.random() < .3 ? '#ffe1a0' : '#f78b42', velocity: new THREE.Vector3(rand(-.4, .4), rand(1.7, 4.4), rand(-.4, .4)), size: rand(.25, .6) * scale, life: rand(.3, .7), gravity: -1, growth: -.7 }); }
      });
    } else if (spell === 'frost') {
      emit(center, { color: '#d7f6fa', count: 85 * scale, kind: 'shard', speed: 7 * scale, life: 1, size: .34, gravity: 5, spin: 5 });
      emit(center, { color: '#87c9ec', count: 30 * scale, speed: 4 * scale, life: 1.2, size: .4, gravity: -.1 });
      smoke(center, '#c5e4df', 35 * scale, 1.2 * scale);
      ring(center, '#bbebed', 4 * scale, .6, .25);
    } else if (spell === 'growth') {
      emit(center, { color: '#8eae58', count: 48 * scale, kind: 'leaf', speed: 3.3, life: 1.6, size: .36, gravity: -1.2, spin: 5, drag: 1.8 });
      effect(1.65, null, (e, dt) => {
        e.budget += dt * 95;
        while (e.budget >= 1) { e.budget--; const a = rand(0, TAU), r = rand(.5, 3.8) * scale, p = center.clone().add(new THREE.Vector3(Math.cos(a) * r, .05, Math.sin(a) * r)); particle(p, { color: Math.random() < .25 ? '#f8e7a0' : '#b6d776', size: rand(.08, .24), velocity: new THREE.Vector3(0, rand(.8, 2.8), 0), gravity: -.2, life: rand(.5, 1.3), orbit: { center, radius: r, angle: a, speed: 1.8, rise: 1.5, baseY: 0, collapse: .3 } }); }
      });
    } else if (spell === 'blast') {
      emit(center, { color: '#fff1bb', count: 90 * scale, speed: 13 * scale, life: .4, size: .55, gravity: 2 });
      emit(center, { color: '#fba35d', count: 100 * scale, speed: 12 * scale, life: .9, size: .18, gravity: 10 });
      smoke(center, '#8a8170', 65 * scale, 1.6 * scale);
      ring(center, '#e9d3a4', 8 * scale, .55, .5);
    } else if (spell === 'void') {
      const group = new THREE.Group(); group.position.copy(center); group.position.y += 2.1;
      const core = new THREE.Mesh(new THREE.SphereGeometry(.9 * scale, 16, 12), new THREE.MeshBasicMaterial({ color: '#1c172a' }));
      const disk = new THREE.Mesh(new THREE.TorusGeometry(1.5 * scale, .045, 5, 64), new THREE.MeshBasicMaterial({ color: '#d9b4ff', transparent: true, opacity: .85, blending: THREE.AdditiveBlending, depthWrite: false }));
      disk.rotation.x = 1.18; group.add(core, disk);
      effect(2.8, group, (e, dt) => {
        const p = e.age / e.duration, envelope = Math.min(1, e.age * 6, (e.duration - e.age) * 4);
        group.scale.setScalar(Math.max(.001, envelope)); disk.rotation.z += dt * 1.8;
        disk.material.opacity = .75 + Math.sin(e.age * 8) * .12;
        e.budget += dt * 165;
        while (e.budget >= 1) { e.budget--; const a = rand(0, TAU), r = rand(1.2, 4.5) * scale, c = group.position.clone(); const pos = c.clone().add(new THREE.Vector3(Math.cos(a) * r, rand(-.5, .5), Math.sin(a) * r)); particle(pos, { color: Math.random() < .25 ? '#f4ddba' : '#c9a7ee', size: rand(.08, .24), life: rand(.65, 1.2), gravity: 0, velocity: new THREE.Vector3(), orbit: { center: c, radius: r, angle: a, speed: 5 + 3 * p, baseY: pos.y - c.y, rise: -.15, collapse: .95 } }); }
      });
    } else if (spell === 'tornado' || spell === 'wind') {
      const wind = spell === 'wind', duration = wind ? 1.15 : 3.1;
      effect(duration, null, (e, dt) => {
        e.budget += dt * (wind ? 115 : 180);
        while (e.budget >= 1) { e.budget--; const h = rand(0, wind ? 2.5 : 6.7), a = rand(0, TAU), r = (.45 + h * .3) * scale, pos = center.clone().add(new THREE.Vector3(Math.cos(a) * r, h, Math.sin(a) * r)); particle(pos, { color: Math.random() < .18 ? '#d6ddb6' : '#b0c8bc', kind: Math.random() < .25 ? 'leaf' : 'dust', size: rand(.18, .65), alpha: wind ? .4 : .58, life: rand(.5, 1.1), gravity: 0, velocity: new THREE.Vector3(), orbit: { center, radius: r, angle: a, speed: wind ? 9 : 12, baseY: h, rise: 2, collapse: -.15 }, spin: 6 }); }
      });
    } else if (spell === 'cleave') {
      const slash = new THREE.Mesh(new THREE.TorusGeometry(2.4 * scale, .055, 4, 50, Math.PI * 1.45), new THREE.MeshBasicMaterial({ color: '#e3f6e8', transparent: true, opacity: 1, blending: THREE.AdditiveBlending, depthWrite: false }));
      slash.position.copy(center); slash.position.y += .7; slash.rotation.set(-.3, .4, -.7);
      effect(.32, slash, e => { const p = e.age / e.duration; slash.scale.setScalar(.5 + p * 1.9); slash.rotation.z = -.7 - p * .4; slash.material.opacity = (1 - p) ** 1.5; });
      emit(center, { color: color || '#d2ebd7', kind: 'shard', count: 70, speed: 11, life: .5, size: .3, gravity: .4 });
    } else if (spell === 'gather') {
      const group = new THREE.Group(), geometry = new THREE.IcosahedronGeometry(.24, 0), material = new THREE.MeshStandardMaterial({ color: '#86836c', roughness: 1, flatShading: true });
      group.position.copy(center);
      for (let i = 0; i < 11; i++) { const m = new THREE.Mesh(geometry, material); m.userData.a = i / 11 * TAU; m.userData.r = rand(.8, 2.2) * scale; m.userData.s = rand(.7, 1.7); group.add(m); }
      let slammed = false;
      effect(2.0, group, (e, dt) => {
        const p = e.age / e.duration, height = p < .68 ? Math.sin(p / .68 * Math.PI * .5) * 6 : 6 * (1 - ((p - .68) / .32) ** 2);
        group.children.forEach((m, i) => { const a = m.userData.a + e.age * 3.3; m.position.set(Math.cos(a) * m.userData.r, height + Math.sin(a * 2) * .3, Math.sin(a) * m.userData.r); m.rotation.x += dt * 2; m.rotation.y += dt * 3; m.scale.setScalar(m.userData.s); });
        e.budget += dt * 55;
        while (e.budget >= 1) { e.budget--; const p = center.clone().add(new THREE.Vector3(rand(-2, 2), Math.max(0, height), rand(-2, 2))); particle(p, { color: '#cbb791', kind: 'dust', size: .4, velocity: new THREE.Vector3(0, -.5, 0), life: .65, gravity: 1 }); }
        if (!slammed && p > .94) { slammed = true; ring(center, '#d3c6a1', 8 * scale, .55, .35); smoke(center, '#9c927b', 55, 1.5); emit(center, { color: '#ddc78c', count: 65, speed: 9, life: .65, size: .16, gravity: 6 }); }
      });
    } else if (spell === 'time') {
      pulse(center, '#dfd3a2', 15 * scale);
      emit(center, { color: '#f1e8bd', count: 90, speed: 6, life: 1.5, size: .12, gravity: 0, drag: 3 });
    } else pulse(center, color, 3.5 * scale);
  }

  function trail(point, spell, color, velocity, scale = 1, dt = 1 / 60) {
    if (disposed || dt <= 0) return;
    dt = Math.min(dt, .08);
    const budgetKey = `trail:${spell}`, rate = spell === 'fire' ? 115 : spell === 'frost' ? 100 : 70;
    let budget = (trailBudgets.get(budgetKey) || 0) + rate * dt;
    const direction = velocity?.clone().normalize().multiplyScalar(-1) || new THREE.Vector3(0, 0, 1);
    while (budget >= 1) {
      budget--; const v = direction.clone().multiplyScalar(rand(.4, 1.8)).add(new THREE.Vector3(rand(-.45, .45), rand(-.35, .45), rand(-.45, .45)));
      if (spell === 'fire') {
        particle(point, { color: Math.random() < .4 ? '#ffe7a0' : '#ff9e43', velocity: v, size: rand(.2, .5) * scale, life: rand(.12, .4), growth: -.8, gravity: -.4 });
        if (Math.random() < .22) particle(point, { color: '#777469', kind: 'smoke', velocity: v.clone().multiplyScalar(.4).addScaledVector(UP, .6), size: .3 * scale, life: .65, alpha: .32, gravity: -.4, growth: 1.5 });
      } else if (spell === 'frost') {
        particle(point, { color: Math.random() < .3 ? '#eefbff' : '#9cdbec', kind: Math.random() < .35 ? 'shard' : 'spark', velocity: v, size: rand(.1, .32) * scale, life: rand(.2, .55), gravity: .4, spin: 6 });
      } else particle(point, { color: color || '#d9e5d0', velocity: v, kind: 'shard', size: .17 * scale, life: .25, gravity: 0 });
    }
    trailBudgets.set(budgetKey, budget);
  }

  function charge(point, spell, color, amount, dt) {
    if (disposed || dt <= 0) return;
    amount = clamp(amount, 0, 1);
    let budget = (trailBudgets.get('charge') || 0) + (35 + amount * 80) * Math.min(dt, .08);
    while (budget >= 1) {
      budget--; const a = rand(0, TAU), r = rand(.2, .5 + amount * .45), p = point.clone().add(new THREE.Vector3(Math.cos(a) * r, rand(-.4, .4), Math.sin(a) * r));
      particle(p, { color: spell === 'fire' ? (Math.random() < .4 ? '#ffe9a6' : '#fb9951') : color, size: rand(.08, .2) * (1 + amount), velocity: point.clone().sub(p).multiplyScalar(3), life: .25 + amount * .2, gravity: 0, growth: -.8, orbit: { center: point, radius: r, angle: a, speed: 8, rise: 0, baseY: p.y - point.y, collapse: .95 } });
    }
    trailBudgets.set('charge', budget);
  }

  function update(dt) {
    if (disposed || !(dt > 0)) return;
    dt = Math.min(dt, .08); time += dt;
    for (const batch of batches) {
      for (let i = 0; i < batch.capacity; i++) {
        const p = batch.particles[i]; if (!p.active) continue;
        p.age += dt;
        if (p.age >= p.life) { p.active = false; batch.data.opacity[i] = 0; batch.data.particleSize[i] = 0; continue; }
        const f = p.age / p.life, offset = i * 3;
        if (p.orbit) {
          const o = p.orbit, a = o.angle + p.age * o.speed, radius = Math.max(.01, o.radius * (1 - f * (o.collapse || 0)));
          p.pos.set(o.center.x + Math.cos(a) * radius, o.center.y + (o.baseY || 0) + p.age * (o.rise || 0), o.center.z + Math.sin(a) * radius);
        } else {
          p.velocity.y -= p.gravity * dt; p.velocity.multiplyScalar(Math.exp(-p.drag * dt)); p.pos.addScaledVector(p.velocity, dt);
        }
        batch.data.position[offset] = p.pos.x; batch.data.position[offset + 1] = p.pos.y; batch.data.position[offset + 2] = p.pos.z;
        const fadeIn = Math.min(1, p.age * 25), fadeOut = (1 - f) ** (batch === glow ? 1.2 : .8);
        batch.data.opacity[i] = p.alpha * fadeIn * fadeOut;
        batch.data.particleSize[i] = Math.max(.01, p.size * (1 + p.growth * f)); batch.data.angle[i] = p.rotation + p.spin * p.age;
      }
      for (const attribute of Object.values(batch.geometry.attributes)) attribute.needsUpdate = true;
    }
    for (let i = transients.length - 1; i >= 0; i--) {
      const e = transients[i]; e.age += dt; e.update(e, dt);
      if (e.age >= e.duration) {
        if (e.object) destroyObject(scene, e.object);
        const index = transients.indexOf(e); if (index !== -1) transients.splice(index, 1);
      }
    }
  }

  function clear() {
    for (const e of transients) if (e.object) destroyObject(scene, e.object);
    transients.length = 0; trailBudgets.clear();
    for (const b of batches) {
      b.cursor = 0; b.particles.forEach(p => { p.active = false; p.age = 0; p.orbit = null; });
      b.data.opacity.fill(0); b.data.particleSize.fill(0);
      b.geometry.attributes.opacity.needsUpdate = true; b.geometry.attributes.particleSize.needsUpdate = true;
    }
  }

  function dispose() {
    if (disposed) return; clear(); disposed = true;
    batches.forEach(b => { scene.remove(b.points); b.geometry.dispose(); b.material.dispose(); });
  }

  return { update, emit, impact, trail, charge, pulse, clear, dispose,
    get stats() { return { active: batches.reduce((sum, b) => sum + b.particles.reduce((n, p) => n + (p.active ? 1 : 0), 0), 0), capacity: 3300, transients: transients.length, time }; } };
}
