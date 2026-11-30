import * as THREE from './vendor/three.module.js';

const UP = new THREE.Vector3(0, 1, 0);
const READY = new THREE.Quaternion().setFromUnitVectors(UP, new THREE.Vector3(.08, .64, -.765).normalize());
const clamp = THREE.MathUtils.clamp;
const ease = value => { const t = clamp(value, 0, 1); return t * t * (3 - 2 * t); };

// These are local, post-animation rotations. Zorro's scanned coat/cape is kept
// close to its authored silhouette: a fencing cut, not a large arm abduction.
const STANCE = {
  'hips': [0, -.065, 0], 'spine': [-.025, -.085, 0],
  'chest': [.015, -.11, -.015], 'head': [0, .055, 0],
  'upper_arm.R': [-.18, .025, .025], 'forearm.R': [-.17, 0, .015],
  'hand.R': [.035, -.035, .025], 'upper_arm.L': [-.025, 0, -.025],
  'thigh.R': [.02, 0, .01], 'shin.R': [-.025, 0, 0],
};
const CHARGE = {
  'hips': [0, -.12, 0], 'spine': [-.04, -.12, 0],
  'chest': [.025, -.17, -.025], 'head': [.015, .12, 0],
  'upper_arm.R': [-.425, .065, .06], 'forearm.R': [-.355, -.015, .025],
  'hand.R': [.08, -.065, .045], 'upper_arm.L': [-.065, 0, -.045],
  'thigh.R': [.07, 0, .015], 'shin.R': [-.095, 0, 0],
  'thigh.L': [-.025, 0, -.01],
};
const DRAW = {
  ...CHARGE, 'chest': [.02, -.22, -.025], 'spine': [-.04, -.14, 0],
  'upper_arm.R': [-.39, .115, .065], 'forearm.R': [-.38, -.055, .02],
  'hand.R': [.11, -.13, .06],
};
const FOLLOW = {
  'hips': [0, .10, 0], 'spine': [-.035, .10, 0],
  'chest': [-.025, .23, .025], 'head': [.005, -.075, 0],
  'upper_arm.R': [-.27, -.13, -.025], 'forearm.R': [-.105, .015, -.02],
  'hand.R': [-.09, .10, -.06], 'upper_arm.L': [.055, 0, -.035],
  'thigh.R': [-.055, 0, .01], 'shin.R': [-.045, 0, 0],
  'thigh.L': [.055, 0, -.01],
};

function taperedBlade() {
  const positions = [], normals = [];
  const stations = [[.07, .035, .011], [1.43, .022, .008], [1.72, .001, .001]];
  const rings = stations.map(([y, width, depth]) => [
    new THREE.Vector3(-width, y, 0), new THREE.Vector3(0, y, depth),
    new THREE.Vector3(width, y, 0), new THREE.Vector3(0, y, -depth),
  ]);
  function triangle(a, b, c) {
    const normal = new THREE.Vector3().subVectors(b, a).cross(new THREE.Vector3().subVectors(c, a)).normalize();
    for (const point of [a, b, c]) { positions.push(point.x, point.y, point.z); normals.push(normal.x, normal.y, normal.z); }
  }
  for (let i = 0; i < rings.length - 1; i++) for (let side = 0; side < 4; side++) {
    const next = (side + 1) % 4;
    triangle(rings[i][side], rings[i + 1][side], rings[i][next]);
    triangle(rings[i][next], rings[i + 1][side], rings[i + 1][next]);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geometry.computeBoundingSphere(); return geometry;
}

function makeRapier() {
  const root = new THREE.Group(); root.name = 'Moonlight rapier';
  const resources = new Set(), glowMaterials = [];
  const steel = new THREE.MeshStandardMaterial({ color: '#d2dfeb', metalness: .86, roughness: .22 });
  const darkSteel = new THREE.MeshStandardMaterial({ color: '#566478', metalness: .78, roughness: .28 });
  const gold = new THREE.MeshStandardMaterial({ color: '#b7a57a', metalness: .84, roughness: .29 });
  const grip = new THREE.MeshStandardMaterial({ color: '#25343e', metalness: .15, roughness: .77 });
  for (const material of [steel, darkSteel, gold, grip]) resources.add(material);
  function mesh(geometry, material, position = [0, 0, 0], rotation) {
    const part = new THREE.Mesh(geometry, material); part.position.set(...position);
    if (rotation) part.rotation.set(...rotation);
    part.castShadow = true; part.receiveShadow = true; root.add(part); resources.add(geometry); return part;
  }
  function glow(color, opacity) {
    const base = new THREE.Color(color);
    const material = new THREE.MeshBasicMaterial({ color: base, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
    glowMaterials.push({ material, base, opacity }); resources.add(material); return material;
  }
  mesh(taperedBlade(), steel);
  // Twin narrow luminous edges preserve the silhouette of the metal blade.
  const edgeMaterial = glow('#91dfff', .62), innerMaterial = glow('#e7f7ff', .84);
  for (const side of [-1, 1]) {
    const edge = mesh(new THREE.CylinderGeometry(.004, .009, 1.57, 5), edgeMaterial, [side * .024, .835, 0]);
    edge.rotation.z = side * .011;
  }
  mesh(new THREE.CylinderGeometry(.003, .005, 1.64, 4), innerMaterial, [0, .875, .012]);
  mesh(new THREE.CylinderGeometry(.065, .052, .29, 8), grip, [0, -.155, 0]);
  mesh(new THREE.CylinderGeometry(.073, .067, .037, 10), gold, [0, -.31, 0]);
  mesh(new THREE.SphereGeometry(.064, 10, 7), darkSteel, [0, -.35, 0]);
  mesh(new THREE.CylinderGeometry(.155, .052, .09, 12, 1, true), darkSteel, [0, .01, 0]);
  mesh(new THREE.TorusGeometry(.151, .011, 5, 28), gold, [0, .055, 0], [Math.PI / 2, 0, 0]);
  mesh(new THREE.BoxGeometry(.41, .024, .034), steel, [0, -.022, 0]);
  // A curved knuckle bow and an open crescent guard, rather than a bulky hilt.
  mesh(new THREE.TorusGeometry(.17, .012, 5, 32, Math.PI * 1.28), gold, [.02, -.12, -.015], [0, .12, -1.55]);
  mesh(new THREE.TorusGeometry(.185, .009, 5, 30, Math.PI * 1.4), steel, [-.038, .045, 0], [.42, 0, -.6]);
  const gemMaterial = glow('#a9bdff', .85);
  const gem = mesh(new THREE.OctahedronGeometry(.044, 0), gemMaterial, [0, -.345, .041]); gem.castShadow = false;
  const origin = new THREE.Object3D(); origin.position.set(0, .075, 0); origin.name = 'Moon blade origin'; root.add(origin);
  const tip = new THREE.Object3D(); tip.position.set(0, 1.72, 0); tip.name = 'Moon blade tip'; root.add(tip);
  // The socket is the closed palm: place the grip centre at that socket.
  for (const part of root.children) part.position.y += .155;
  return { root, origin, tip,
    energy(level) {
      for (const entry of glowMaterials) {
        entry.material.color.copy(entry.base).multiplyScalar(.38 + level * 4.8);
        entry.material.opacity = entry.opacity * (.35 + Math.min(1, level * 1.5) * .65);
      }
      gem.scale.setScalar(1 + level * .4);
    },
    dispose() { root.removeFromParent(); for (const resource of resources) resource.dispose(); },
  };
}

// Call update after the avatar's AnimationMixer update. Every change to a bone
// is additive, and is removed if that bone was not freshly written by a mixer.
export function createCombatPose(player) {
  if (!player?.mesh?.isObject3D) throw new TypeError('createCombatPose needs the player actor.');
  const rapier = makeRapier(); player.mesh.add(rapier.root);
  const parentQuaternion = new THREE.Quaternion(), actorQuaternion = new THREE.Quaternion(), inverseActor = new THREE.Quaternion();
  const mount = new THREE.Quaternion(), offset = new THREE.Quaternion(), euler = new THREE.Euler();
  const socketPosition = new THREE.Vector3(), actorScale = new THREE.Vector3(), direction = new THREE.Vector3();
  const angular = new THREE.Vector3();
  let enabled = true, disposed = false, binding = null, phase = 'idle', energy = 0, hasPose = false;

  function restoreRecord(record) {
    // A running mixer has already restored its sampled quaternion. A frozen or
    // unrigged actor still has our last value, so explicitly restore that base.
    if (record.applied && 1 - Math.abs(record.node.quaternion.dot(record.last)) < 1e-10) record.node.quaternion.copy(record.fixedBase ? record.rest : record.before);
    record.applied = false;
  }
  function restorePose() {
    if (!binding) return;
    for (const record of binding.bones.values()) restoreRecord(record);
    hasPose = false;
  }
  function releaseBinding() {
    restorePose();
    if (binding?.legacyStaff) binding.legacyStaff.visible = binding.staffVisible;
    binding = null;
  }
  function syncBinding() {
    const avatar = player.avatar || null;
    if (binding && binding.avatar === avatar) return;
    releaseBinding();
    const model = avatar?.model;
    // GLTFLoader removes dots from Blender names, e.g. hand.R becomes handR.
    const find = name => model?.getObjectByName(name) || model?.getObjectByName(THREE.PropertyBinding.sanitizeNodeName(name));
    const hand = find('hand.R') || find('RightHand') || find('mixamorigRightHand');
    const anchor = hand ? (avatar?.socket?.parent === hand ? avatar.socket : hand) : avatar?.socket || player.arm || player.crystal || player.mesh;
    const bones = new Map();
    function track(name, node, fixedBase = false) {
      if (!node) return;
      bones.set(name, { node, before: node.quaternion.clone(), fixedBase, rest: node.quaternion.clone(), last: new THREE.Quaternion(), applied: false, angles: new THREE.Vector3() });
    }
    if (model) {
      for (const name of new Set([...Object.keys(STANCE), ...Object.keys(CHARGE), ...Object.keys(DRAW), ...Object.keys(FOLLOW)])) track(name, find(name));
      if (!bones.size) track('puppet', model.getObjectByName('Puppet arm R') || model.getObjectByName('Held spirit and hands'), true);
    } else track('legacy', player.arm, true);
    const legacyStaff = !avatar && player.crystal?.parent !== player.arm ? player.crystal?.parent : null;
    binding = { avatar, anchor, bones, legacyStaff, staffVisible: legacyStaff?.visible, anchorOffset: !avatar && anchor === player.arm ? new THREE.Vector3(.3, -.28, -.06) : new THREE.Vector3() };
    player.mesh.updateWorldMatrix(true, true);
    player.mesh.getWorldQuaternion(actorQuaternion);
    anchor.getWorldQuaternion(parentQuaternion);
    // Capture the authored hand orientation once; subsequent wrist/arm changes
    // genuinely move the weapon instead of cancelling the animation each frame.
    mount.copy(parentQuaternion).invert().multiply(actorQuaternion).multiply(READY);
    if (legacyStaff && enabled) legacyStaff.visible = false;
    placeWeapon();
  }
  function placeWeapon() {
    if (!binding) return;
    player.mesh.updateWorldMatrix(true, true);
    const { anchor, anchorOffset } = binding;
    anchor.localToWorld(socketPosition.copy(anchorOffset)); player.mesh.worldToLocal(socketPosition);
    rapier.root.position.copy(socketPosition);
    player.mesh.getWorldQuaternion(actorQuaternion); inverseActor.copy(actorQuaternion).invert();
    anchor.getWorldQuaternion(parentQuaternion);
    rapier.root.quaternion.copy(inverseActor).multiply(parentQuaternion).multiply(mount);
    // Actor-space following avoids inherited nonuniform palm scales on the
    // unrigged NPC avatars; a 1.7m blade remains 1.7m for every character.
    player.mesh.getWorldScale(actorScale);
    rapier.root.scale.set(1 / Math.max(.001, Math.abs(actorScale.x)), 1 / Math.max(.001, Math.abs(actorScale.y)), 1 / Math.max(.001, Math.abs(actorScale.z)));
    rapier.root.updateWorldMatrix(false, true);
  }
  function anglesFor(name, state) {
    const { phase: currentPhase, charge = 0, progress = 0 } = state;
    const c = clamp(charge, 0, 1), p = ease(progress);
    const a = STANCE[name] || [0, 0, 0], b = CHARGE[name] || [0, 0, 0], d = DRAW[name] || [0, 0, 0], f = FOLLOW[name] || [0, 0, 0];
    if (currentPhase === 'idle') return angular.fromArray(a);
    if (currentPhase === 'charge') return angular.fromArray(a).lerp(direction.fromArray(b), .25 + c * .75);
    if (currentPhase === 'windup') return angular.fromArray(b).lerp(direction.fromArray(d), p);
    if (currentPhase === 'slash') return angular.fromArray(d).lerp(direction.fromArray(f), p);
    if (currentPhase === 'recover') return angular.fromArray(f).lerp(direction.fromArray(a), p);
    return angular.set(0, 0, 0);
  }
  function applyPose(dt, state) {
    for (const [name, record] of binding.bones) {
      restoreRecord(record);
      record.before.copy(record.node.quaternion);
      let target;
      if (name === 'legacy') {
        const active = state.phase !== 'idle';
        target = angular.set(active ? -.42 - state.charge * .2 : -.18, state.phase === 'slash' ? -.18 + ease(state.progress) * .4 : -.04, 0);
      } else if (name === 'puppet') {
        target = angular.set(state.phase === 'idle' ? 0 : -.15 - state.charge * .10, 0, state.phase === 'slash' ? Math.sin(ease(state.progress) * Math.PI) * .14 : 0);
      } else target = anglesFor(name, state);
      const rate = state.phase === 'slash' ? 42 : state.phase === 'windup' ? 30 : 19;
      record.angles.lerp(target, 1 - Math.exp(-rate * dt));
      euler.set(record.angles.x, record.angles.y, record.angles.z, 'XYZ'); offset.setFromEuler(euler);
      record.node.quaternion.copy(record.fixedBase ? record.rest : record.before).multiply(offset).normalize();
      record.last.copy(record.node.quaternion); record.applied = true;
    }
    hasPose = true;
  }
  function update(dt, state = {}) {
    if (disposed) return;
    syncBinding(); rapier.root.visible = enabled;
    if (!enabled) return;
    if (!(dt > 0)) { placeWeapon(); return; }
    const safe = { phase: state.phase || 'idle', charge: clamp(state.charge || 0, 0, 1), progress: clamp(state.progress || 0, 0, 1) };
    phase = safe.phase; applyPose(Math.min(dt, .08), safe);
    const targetEnergy = phase === 'charge' ? .3 + safe.charge * .7 : phase === 'windup' ? 1 : phase === 'slash' ? 1.2 : phase === 'recover' ? .7 * (1 - safe.progress) : .06;
    energy += (targetEnergy - energy) * (1 - Math.exp(-dt * 16)); rapier.energy(energy); placeWeapon();
  }
  function reset() {
    restorePose();
    if (binding) for (const record of binding.bones.values()) record.angles.set(0, 0, 0);
    phase = 'idle'; energy = 0; rapier.energy(.06); placeWeapon();
  }
  function setEnabled(value) {
    if (disposed) return;
    const next = !!value; if (enabled === next) return;
    enabled = next; syncBinding(); rapier.root.visible = enabled;
    if (!enabled) reset();
    if (binding?.legacyStaff) binding.legacyStaff.visible = enabled ? false : binding.staffVisible;
  }
  function point(marker, target) {
    if (disposed) return marker.getWorldPosition(target || new THREE.Vector3());
    syncBinding(); placeWeapon(); return marker.getWorldPosition(target || new THREE.Vector3());
  }
  return { update, reset, setEnabled,
    getOrigin: target => point(rapier.origin, target), getTip: target => point(rapier.tip, target),
    dispose() { if (disposed) return; releaseBinding(); rapier.dispose(); disposed = true; },
    get weapon() { return rapier.root; },
    get stats() { return { enabled, phase, boundAvatar: binding?.avatar?.id || 'wizard', bones: binding?.bones.size || 0, hasPose }; },
  };
}
