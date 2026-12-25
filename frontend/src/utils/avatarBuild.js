import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { isEar, isScalp } from './avatarMaker';
import {
  boxBraids, boxParting, coilyHair, cornrows, drawBraid, drawCoils, drawLoc, headSurface, puffs, rowParting, scalpPatch, shouldersUnder,
} from './hairShapes';
import { artificialLeg, cane, sit, wheelchair } from './aidShapes';
import { cloudAt, drawSunflowers, lanyard, pump, sensor, sensorSpot } from './wearables';
import { coatOf } from './coat';
import { cloudOf, drawCloth, skirtOf } from './garments';
import { aroundNeck, drawVeil, faceEdge, hijab, knotOf, wrap } from './headwear';

/** What a character of /teste/avatar wears and holds, put on the body that utils/humanBuild.js makes. */


const isHair = (mesh) => /wig/i.test(mesh.name);
const isBody = (mesh) => mesh.name === 'human_body';

export function parts(model) {
  const meshes = [];
  const bones = {};
  model.traverse((o) => {
    if (o.isMesh) meshes.push(o);
    if (o.isBone && !bones[o.name]) bones[o.name] = o;
  });
  return { meshes, bones, body: meshes.find(isBody) };
}

/** Where each vertex falls in the picture hair, headwear and marks were first drawn for, which is another head's (scripts/makehuman.py). */
const spots = (mesh) => mesh.geometry.userData.face;

const plain = (attribute) => {
  const out = new Float32Array(attribute.count * 3);
  const v = new THREE.Vector3();
  for (let i = 0; i < attribute.count; i += 1) v.fromBufferAttribute(attribute, i).toArray(out, i * 3);
  return new THREE.BufferAttribute(out, 3);
};

/** Which bone holds each vertex most. */
function mainBones(mesh) {
  const { skinIndex, skinWeight } = mesh.geometry.attributes;
  return Array.from({ length: skinIndex.count }, (_, i) => {
    let k = 0;
    for (let c = 1; c < 4; c += 1) if (skinWeight.getComponent(i, c) > skinWeight.getComponent(i, k)) k = c;
    return mesh.skeleton.bones[skinIndex.getComponent(i, k)].name;
  });
}

/** What this head has on it, as a point cloud around the eyes' height and centre. */
export function headCloud(model) {
  const { body, bones } = parts(model);
  model.updateMatrixWorld(true);
  const toBase = body.matrixWorld;
  const head = bones.Head;
  const count = body.geometry.attributes.position.count;
  const points = new Float32Array(count * 3);
  const v = new THREE.Vector3();
  for (let i = 0; i < count; i += 1) body.getVertexPosition(i, v).applyMatrix4(toBase).toArray(points, i * 3);
  const eyes = [bones.LeftEye, bones.RightEye].map((b) => b.getWorldPosition(new THREE.Vector3()));
  const mid = eyes[0].clone().add(eyes[1]).multiplyScalar(0.5);
  let crown = -Infinity;
  for (let i = 1; i < points.length; i += 3) crown = Math.max(crown, points[i]);
  // How large the head is against the one all hair and headwear was tuned on.
  return { body, head, points, mid, size: (crown - mid.y) / 0.1155 };
}

/** The body with what it wears, as one mesh to be measured, where clothes are pieces of their own. */
function outsideOf(model) {
  const { meshes, body } = parts(model);
  const worn = meshes.filter((m) => /^human_wear_/.test(m.name));
  // As they stand now: these are kept in the pose they were modelled in, arms half down.
  const plainOf = (mesh) => {
    const { geometry } = mesh;
    const out = new THREE.BufferGeometry();
    out.setAttribute('position', new THREE.BufferAttribute(cloudOf(mesh), 3));
    for (const name of ['skinIndex', 'skinWeight']) out.setAttribute(name, geometry.attributes[name]);
    out.setIndex(geometry.index);
    out.computeVertexNormals();
    return out;
  };
  const mesh = new THREE.SkinnedMesh(mergeGeometries([body, ...worn].map(plainOf)), body.material);
  mesh.bind(new THREE.Skeleton(body.skeleton.bones), new THREE.Matrix4());
  // Vertices no triangle uses are skin under the clothes: not the outside.
  const seen = new Uint8Array(mesh.geometry.attributes.position.count);
  for (const i of mesh.geometry.index.array) seen[i] = 1;
  mesh.userData.seen = seen;
  return mesh;
}

/** All of the skin as one closed surface, a shirt's thickness larger, to cut a coat from. */
function underCoat(model) {
  const { body } = parts(model);
  const { whole } = body.geometry.userData;
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(cloudOf(body), 3));
  for (const name of ['skinIndex', 'skinWeight']) geometry.setAttribute(name, body.geometry.attributes[name]);
  geometry.setIndex(Array.from(whole));
  const same = new Map();
  const { position } = geometry.attributes;
  geometry.computeVertexNormals();
  const { normal } = geometry.attributes;
  const [n, p] = [new THREE.Vector3(), new THREE.Vector3()];
  const joint = jointsOf(body).at.LeftArm;
  const key = (i) => [position.getX(i), position.getY(i), position.getZ(i)].map((v) => Math.round(v * 2e4)).join();
  const keys = Array.from({ length: position.count }, (_, i) => key(i));
  keys.forEach((at, i) => { n.fromBufferAttribute(normal, i); if (same.has(at)) same.get(at).add(n); else same.set(at, n.clone()); });
  for (const sum of same.values()) sum.normalize();
  keys.forEach((at, i) => { const out = same.get(at);
    // Thicker over the shoulder, where the sleeve of a shirt stands off the arm.
    const lift = 0.011 + 0.009 * Math.max(0, 1 - Math.hypot(Math.abs(position.getX(i)) - joint.x, position.getY(i) - joint.y - 0.03) / 0.11);
    normal.setXYZ(i, ...out); p.fromBufferAttribute(position, i).addScaledVector(out, lift).toArray(position.array, i * 3); });
  const mesh = new THREE.SkinnedMesh(geometry, body.material);
  mesh.name = 'human_under';
  mesh.bind(new THREE.Skeleton(body.skeleton.bones), new THREE.Matrix4());
  return mesh;
}

/**
 * Grows one of ContAR's own hairs (utils/hairShapes.js) out of this scalp.
 * @returns {{at: (spot: THREE.Vector3) => number, spot: THREE.Vector3} | null}
 *   how far a spot of the skin is from a parting, for utils/humanPaint.js to draw them
 */
export function growHair(model, kind) {
  const { body, head, points, mid, size } = headCloud(model);
  const centre = mid.clone().add(new THREE.Vector3(0, 0.025, -0.085).multiplyScalar(size));
  const at = spots(body);
  const index = body.geometry.index.array;
  let partings = null;
  const pieces = [];
  const drawn = (canvas) => {
    const map = new THREE.CanvasTexture(canvas);
    map.wrapS = THREE.RepeatWrapping;
    map.wrapT = THREE.RepeatWrapping;
    map.colorSpace = THREE.SRGBColorSpace;
    map.flipY = false;
    return map;
  };
  const noEar = (i) => isEar(at[i * 2], at[i * 2 + 1])
    // The shoulders neither: they pushed the last braids outward.
    || points[i * 3 + 1] < centre.y - 0.15 * size;
  if (kind === 'coils' || kind === 'afro' || kind === 'puffs') {
    const patch = scalpPatch(points, at, index, isScalp, body.geometry.userData.scalp);
    const full = new THREE.MeshStandardMaterial({ map: drawn(drawCoils(SIZE, false)), roughness: 0.95 });
    const holed = new THREE.MeshStandardMaterial({ map: drawn(drawCoils(SIZE, true)), roughness: 0.95, alphaTest: 0.5, side: THREE.DoubleSide });
    const { solid, loose } = coilyHair(patch, centre, { afro: { depth: 0.075, layers: 6 }, coils: { depth: 0.014, layers: 3 }, puffs: { depth: 0.005, layers: 1 } }[kind]);
    pieces.push([solid, full], [loose, holed]);
    if (kind === 'puffs') {
      const two = puffs(headSurface(points, index, centre, noEar, true), { size: 0.047 * size });
      pieces.push([two.solid, full], [two.loose, holed], [two.bands, new THREE.MeshStandardMaterial({ color: '#c0476b', roughness: 0.7 }), 'h_hair_bands']);
    }
  } else {
    const rows = kind === 'cornrows';
    const surface = headSurface(points, index, centre, noEar, true);
    const grows = growsWithin(points, body.geometry.userData.scalp, centre);
    const geometry = (rows ? cornrows : boxBraids)(surface, grows, { floor: shouldersUnder(points, centre), ...(kind === 'locs' ? { radius: 0.0056, length: 0.15, round: true } : {}) });
    const parting = rows ? rowParting : boxParting;
    partings = { at: (spot) => parting(spot.sub(centre).normalize()), spot: new THREE.Vector3() };
    pieces.push([geometry, new THREE.MeshStandardMaterial({ map: drawn(kind === 'locs' ? drawLoc(256) : drawBraid(256)), roughness: kind === 'locs' ? 0.92 : 0.75 })]);
  }
  pieces.forEach(([geometry, material, name], i) => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = name || `h_wig_made_${i}`;
    model.add(mesh);
    model.updateMatrixWorld(true);
    // The cloud is in the world: undo where the model stands, then hang from the head.
    mesh.applyMatrix4(model.matrixWorld.clone().invert());
    mesh.updateMatrixWorld(true);
    head.attach(mesh);
  });
  return partings;
}

/** Whether hair grows at a spot of the head, on a body that says how far inside the hairline each vertex is. */
function growsWithin(points, scalp, centre) {
  const near = [];
  const p = new THREE.Vector3();
  for (let i = 0; i < scalp.length; i += 1) if (scalp[i] > -0.03 && p.fromArray(points, i * 3).distanceTo(centre) < 0.2) near.push([p.clone(), scalp[i]]);
  return (spot) => {
    let sum = 0;
    for (const [q, inside] of near) {
      const d = q.distanceToSquared(spot);
      if (d < 0.0009) sum += inside / (d + 1e-6);
    }
    return sum > 0;
  };
}

/** The round piece an implant's cable goes to, held on the head above and behind the ear. */
function coilOf(meshes, body, points, mid, side, ear, from, shell, clear) {
  const heart = new THREE.Vector3(0, 0.025, -0.085);
  const spot = new THREE.Vector3(side * 0.075, ear.max.y + 0.022, ear.min.z - 0.034);
  const d = spot.clone().sub(heart).normalize();
  const v = new THREE.Vector3();
  const farthest = (see) => {
    let far = 0;
    see((q) => { const l = q.sub(heart).length(); if (q.dot(d) / l > 0.996) far = Math.max(far, l); });
    return far;
  };
  const skin = farthest((take) => { for (let i = 0; i < points.length; i += 3) take(v.fromArray(points, i).sub(mid)); });
  const hair = farthest((take) => { for (const m of meshes.filter(isHair)) for (let i = 0; i < m.geometry.attributes.position.count; i += 1) take(m.getVertexPosition(i, v).applyMatrix4(m.matrixWorld).sub(mid)); });
  // On short hair, pressed into a big one: it is a magnet under the skin that holds it.
  const at = heart.clone().addScaledVector(d, Math.max(skin, Math.min(hair, skin + 0.022)) + 0.002);
  const up = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d);
  const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.0135, 0.015, 0.005, 28).applyQuaternion(up).translate(...at), shell);
  const dot = new THREE.Mesh(new THREE.CylinderGeometry(0.0055, 0.0055, 0.0056, 20).applyQuaternion(up).translate(...at), clear);
  const middle = from.clone().lerp(at, 0.5).addScaledVector(d, 0.016).setX(side * (Math.max(Math.abs(from.x), Math.abs(at.x)) + 0.009));
  const cable = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([from, middle, at.clone().addScaledVector(d, 0.001)]), 20, 0.0014, 8), clear);
  return [disc, dot, cable];
}

/** Turns one eye in or out, as in strabismus. Nothing moves the eyes later, so it stays. */
export function turnEye(model, gaze) {
  if (!gaze) return;
  model.updateMatrixWorld(true);
  const { meshes, bones } = parts(model);
  const eye = meshes.find((m) => /_L_eye/i.test(m.name));
  if (!eye?.isSkinnedMesh || !bones.LeftEye) return;
  const at = eye.skeleton.bones.indexOf(bones.LeftEye);
  const toWorld = bones.LeftEye.matrixWorld.clone().multiply(eye.skeleton.boneInverses[at]).multiply(eye.bindMatrix);
  const position = plain(eye.geometry.attributes.position);
  const box = new THREE.Box3().setFromBufferAttribute(position).applyMatrix4(toWorld);
  // Its own middle: the front half alone is modelled, so the back of the box is where it turns.
  const mid = box.getCenter(new THREE.Vector3()).setZ(box.min.z);
  // The left eye is at x > 0: toward the nose is toward less x.
  const turn = new THREE.Matrix4().makeTranslation(mid).multiply(new THREE.Matrix4().makeRotationY(gaze === 'in' ? -0.42 : 0.42)).multiply(new THREE.Matrix4().makeTranslation(mid.clone().negate()));
  position.applyMatrix4(toWorld.clone().invert().multiply(turn).multiply(toWorld));
  eye.geometry.setAttribute('position', position);
}

/** What is worn on the body and not on the head (utils/wearables.js). */
export function wearOnBody(model, kind, { over, aid }) {
  model.updateMatrixWorld(true);
  const { meshes, bones } = parts(model);
  const body = kind === 'glucose' ? parts(model).body : outsideOf(model);
  const { seen } = body.userData;
  const points = cloudOf(body);
  const main = mainBones(body);
  const { at } = jointsOf(body);
  const attach = (pieces, bone) => pieces.forEach(([name, geometry, color, roughness]) => {
    const mesh = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ color, roughness }));
    mesh.name = `h_${kind}_${name}`;
    model.add(mesh);
    mesh.updateMatrixWorld(true);
    bone.attach(mesh);
  });
  if (kind === 'glucose') {
    const inSight = new Set(body.geometry.index.array);
    const arm = [];
    for (let i = 0; i < main.length; i += 1) {
      if (main[i] !== 'LeftArm' && main[i] !== 'LeftForeArm') continue;
      const bare = inSight.has(i);
      arm.push({ x: points[i * 3], y: points[i * 3 + 1], z: points[i * 3 + 2], bare });
    }
    const spot = over ? null : sensorSpot(arm, at.LeftArm, at.LeftForeArm);
    if (spot) attach(sensor(spot), bones.LeftArm);
    return;
  }
  // The trunk, and any coat or skirt over it.
  const trunk = [];
  const holds = [];
  for (let i = 0; i < main.length; i += 1) if ((!seen || seen[i]) && /^(Hips|Spine\d?|Neck|(Left|Right)(Shoulder|UpLeg))$/.test(main[i])) { trunk.push(points[i * 3], points[i * 3 + 1], points[i * 3 + 2]); holds.push(i); }
  const worn = meshes.filter((m) => /h_cloth_(?!head)/.test(m.name)).map((m) => cloudOf(m).filter((_, i, all) => Math.abs(all[i - (i % 3)]) < at.LeftArm.x));
  const front = cloudAt([trunk, ...worn]);
  if (kind === 'pump') {
    let half = 0;
    for (let i = 0; i < trunk.length; i += 3) if (Math.abs(trunk[i + 1] - at.Spine.y) < 0.03) half = Math.max(half, trunk[i]);
    // Seated, the thighs would hide it at the belt.
    attach(pump(front, at.Spine.y + (aid === 'wheelchair' ? 0.06 : 0.01), half), bones.Hips);
    return;
  }
  const size = (at.Neck.y - at.Hips.y) / 0.5;
  const { band, card, plate } = lanyard(front, { neck: at.Neck, low: at.Neck.y - 0.27 * size, size });
  const picture = (onCard) => {
    const map = new THREE.CanvasTexture(drawSunflowers(onCard ? 192 : 64, onCard));
    map.colorSpace = THREE.SRGBColorSpace;
    map.wrapT = THREE.RepeatWrapping;
    return map;
  };
  const { skinIndex, skinWeight } = body.geometry.attributes;
  // Each spot moves as the nearest of the body does, so that it bends with the chest.
  const follow = (geometry) => {
    const { position } = geometry.attributes;
    const bone = [];
    const weight = [];
    for (let i = 0; i < position.count; i += 1) {
      let best = Infinity;
      let who = 0;
      for (let k = 0; k < holds.length; k += 1) {
        const d = (trunk[k * 3] - position.getX(i)) ** 2 + (trunk[k * 3 + 1] - position.getY(i)) ** 2 + (trunk[k * 3 + 2] - position.getZ(i)) ** 2;
        if (d < best) { best = d; who = holds[k]; }
      }
      for (let c = 0; c < 4; c += 1) { bone.push(skinIndex.getComponent(who, c)); weight.push(skinWeight.getComponent(who, c)); }
    }
    geometry.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(bone, 4));
    geometry.setAttribute('skinWeight', new THREE.Float32BufferAttribute(weight, 4));
    return geometry;
  };
  putOn(model, body, follow(band), new THREE.MeshStandardMaterial({ map: picture(false), roughness: 0.8, side: THREE.DoubleSide }), 'h_lanyard_band');
  attach([['plate', plate, '#dfe3e8', 0.5]], bones.Spine2);
  const face = new THREE.Mesh(card, new THREE.MeshStandardMaterial({ map: picture(true), roughness: 0.5 }));
  face.name = 'h_lanyard_card';
  model.add(face);
  face.updateMatrixWorld(true);
  bones.Spine2.attach(face);
}

/** Glasses, hearing aids or ear defenders, measured on this head and moving with it. */
export function wearAccessory(model, kind) {
  const { meshes, bones } = parts(model);
  if (!bones.Head || !bones.LeftEye || !bones.RightEye ) return;
  model.updateMatrixWorld(true);
  const eyes = [bones.LeftEye, bones.RightEye].map((b) => b.getWorldPosition(new THREE.Vector3()));
  const mid = eyes[0].clone().add(eyes[1]).multiplyScalar(0.5);
  const apart = Math.abs(eyes[0].x - mid.x);
  const group = new THREE.Group();
  group.name = kind;
  const put = (geometry, material, x, y, z, turn) => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(x, y, z);
    if (turn) mesh.rotation.set(...turn);
    group.add(mesh);
  };
  if (kind === 'glasses' || kind === 'darkglasses') {
    const dark = kind === 'darkglasses';
    const frame = new THREE.MeshStandardMaterial({ color: '#1b1b1f', roughness: 0.45 });
    const lens = dark ? 0.027 : 0.024;
    const tinted = new THREE.MeshStandardMaterial({ color: '#0d0e11', roughness: 0.12, metalness: 0.2 });
    const x = apart + 0.002;
    const temple = x + lens + 0.012;
    for (const side of [-1, 1]) {
      put(new THREE.TorusGeometry(lens, 0.0018, 8, 32), frame, side * x, 0, 0.032);
      if (dark) put(new THREE.CylinderGeometry(lens, lens, 0.0016, 36), tinted, side * x, 0, 0.032, [Math.PI / 2, 0, 0]);
      put(new THREE.BoxGeometry(0.013, 0.004, 0.003), frame, side * (x + lens + 0.006), 0.004, 0.031);
      put(new THREE.BoxGeometry(0.0025, 0.004, 0.11), frame, side * temple, 0.004, -0.023);
    }
    put(new THREE.BoxGeometry(2 * (x - lens) + 0.003, 0.003, 0.003), frame, 0, 0.005, 0.033);
  } else if (kind === 'hearing' || kind === 'cochlear') {
    // Behind each ear, found by where the ears are drawn in the picture.
    const { body, points } = headCloud(model);
    const at = spots(body);
    const shell = new THREE.MeshStandardMaterial({ color: '#2f6fb0', roughness: 0.4 });
    const clear = new THREE.MeshStandardMaterial({ color: '#d9dde3', roughness: 0.3 });
    const p = new THREE.Vector3();
    // An implant is on one ear here; many people have just the one.
    for (const side of kind === 'cochlear' ? [1] : [-1, 1]) {
      const ear = new THREE.Box3();
      for (let i = 0; i < at.length / 2; i += 1) {
        if (!isEar(at[i * 2], at[i * 2 + 1])) continue;
        p.fromArray(points, i * 3).sub(mid);
        // A few spots of the neck are drawn within an ear's corner.
        if (p.x * side > 0.05 && Math.abs(p.y) < 0.09 && p.z > -0.15) ear.expandByPoint(p);
      }
      if (ear.isEmpty()) continue;
      const high = ear.max.y - ear.min.y;
      const deep = ear.max.z - ear.min.z;
      const x = side * (Math.min(Math.abs(ear.min.x), Math.abs(ear.max.x)) + 0.008);
      const along = (points3) => new THREE.CatmullRomCurve3(points3.map(([y, z, out = 0]) => new THREE.Vector3(x + side * out, ear.min.y + high * y, ear.min.z + deep * z)));
      group.add(new THREE.Mesh(new THREE.TubeGeometry(along([[0.3, -0.02], [0.6, -0.1], [0.88, 0.02], [1.02, 0.3]]), 20, 0.0048, 10), shell));
      if (kind === 'cochlear') { group.add(...coilOf(meshes, body, points, mid, side, ear, along([[0.3, -0.02], [0.99, 0.19]]).getPoint(1), shell, clear)); continue; }
      group.add(new THREE.Mesh(new THREE.TubeGeometry(along([[1.02, 0.3], [1.04, 0.62, 0.003], [0.8, 0.92, 0.008], [0.5, 0.78, 0.006]]), 20, 0.0014, 8), clear));
      group.add(new THREE.Mesh(new THREE.SphereGeometry(0.0042, 12, 10), clear));
      group.children.at(-1).position.set(x + side * 0.005, ear.min.y + high * 0.48, ear.min.z + deep * 0.74);
    }
  } else {
    // Over the hair, whatever the hair: as wide and as tall as this head is.
    const box = { side: 0, skin: 0, top: 0 };
    const v = new THREE.Vector3();
    for (const mesh of meshes.filter((m) => isHair(m) || isBody(m) || /cloth_head/.test(m.name))) {
      for (let i = 0; i < mesh.geometry.attributes.position.count; i += 1) {
        mesh.getVertexPosition(i, v).applyMatrix4(mesh.matrixWorld).sub(mid);
        if (v.z < -0.13 || v.z > -0.05) continue;
        if (Math.abs(v.y) < 0.03) {
          box.side = Math.max(box.side, Math.abs(v.x));
          if (isBody(mesh)) box.skin = Math.max(box.skin, Math.abs(v.x));
        }
        if (Math.abs(v.x) < 0.05) box.top = Math.max(box.top, v.y);
      }
    }
    const cup = new THREE.MeshStandardMaterial({ color: '#2f6fb0', roughness: 0.55 });
    const pad = new THREE.MeshStandardMaterial({ color: '#23262e', roughness: 0.9 });
    const z = -0.085;
    // Pressed into a big hair, not standing off it.
    const half = Math.min(box.side, box.skin + 0.02) + 0.008;
    for (const side of [-1, 1]) {
      put(new THREE.CylinderGeometry(0.036, 0.036, 0.016, 28), pad, side * half, -0.012, z, [0, 0, Math.PI / 2]);
      put(new THREE.CylinderGeometry(0.028, 0.036, 0.018, 28), cup, side * (half + 0.017), -0.012, z, [0, 0, side * -Math.PI / 2]);
    }
    const band = new THREE.TorusGeometry(1, 0.05, 8, 40, Math.PI);
    band.scale(half + 0.012, box.top + 0.002, 0.16);
    put(band, pad, 0, 0, z);
  }
  group.position.copy(mid);
  model.add(group);
  model.updateMatrixWorld(true);
  bones.Head.attach(group);
}

const SIZE = 1024; // what an upload is reduced to anyway (utils/optimizeModel.js)

const FABRIC = { trousers: '#39455e', over: '#e09a2f', lab: '#f4f5f6', button: '#6f757e', head: '#3f8f5f' };

/** The bones of a body by name: their number in its skeleton, and where they are. */
function jointsOf(body) {
  const joints = { index: {}, at: {} };
  body.skeleton.bones.forEach((b, i) => { joints.index[b.name] = i; joints.at[b.name] = b.getWorldPosition(new THREE.Vector3()); });
  // This rig's last joint of the spine is by the armpits; clothes were cut for
  // one a hand's width lower.
  const { at } = joints;
  const k = (at.LeftHand.x - at.LeftArm.x) / 0.49;
  at.Spine2.y = at.LeftArm.y - 0.205 * k;
  at.Spine1.y = Math.min(at.Spine1.y, (at.Spine.y + at.Spine2.y) / 2);
  return joints;
}

function putOn(model, body, geometry, material, name) {
  const mesh = new THREE.SkinnedMesh(geometry, material);
  mesh.name = name;
  model.add(mesh);
  mesh.updateMatrixWorld(true);
  const { bones } = body.skeleton;
  mesh.bind(new THREE.Skeleton(bones, bones.map((b) => b.matrixWorld.clone().invert())), new THREE.Matrix4());
}

/**
 * A veil, a turban or a scarf (utils/headwear.js).
 * @returns {(colors: object) => void}  colours it as chosen
 */
export function wearOnHead(model, kind) {
  if (!kind) return () => {};
  const { body, head, points, mid, size } = headCloud(model);
  const main = mainBones(body);
  const joints = jointsOf(body);
  const index = body.geometry.index.array;
  const at = spots(body);
  // An adult's eyes are 6 cm above the joint of the head.
  const k = body.geometry.userData.face ? size : (mid.y - joints.at.Head.y) / 0.054;
  const centre = mid.clone().add(new THREE.Vector3(0, 0.025, -0.085).multiplyScalar(k));
  const onHead = (i) => main[i] === 'Head';
  const material = new THREE.MeshStandardMaterial({ roughness: 0.88, side: THREE.DoubleSide });
  const rigid = (geometry) => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = `h_cloth_head_${kind}`;
    model.add(mesh);
    mesh.applyMatrix4(model.matrixWorld.clone().invert());
    mesh.updateMatrixWorld(true);
    head.attach(mesh);
  };
  if (kind === 'hijab') {
    slim(model, joints.at, 0.018);
    const surface = headSurface(points, index, centre, (i) => (!onHead(i) && main[i] !== 'Neck') || isEar(at[i * 2], at[i * 2 + 1]));
    // The ears are under it, and their tips came through.
    const kept = [];
    for (let f = 0; f < index.length; f += 3) if (![0, 1, 2].some((c) => isEar(at[index[f + c] * 2], at[index[f + c] * 2 + 1]))) kept.push(index[f], index[f + 1], index[f + 2]);
    body.geometry.setIndex(kept);
    let chin = Infinity;
    for (let i = 0; i < main.length; i += 1) if (onHead(i) && Math.abs(points[i * 3]) < 0.01 && points[i * 3 + 2] > mid.z - 0.035 * k) chin = Math.min(chin, points[i * 3 + 1]);
    const face = new THREE.Vector3(0, (mid.y + 0.055 * k + chin) / 2, mid.z);
    const half = { x: 0.061, y: (mid.y + 0.055 * k - chin) / 2 / k + 0.001 };
    const neck = aroundNeck(points, (i) => !/Arm|Hand/.test(main[i]), centre);
    const map = new THREE.CanvasTexture(drawVeil(512, half));
    map.colorSpace = THREE.SRGBColorSpace;
    map.flipY = false;
    const veil = new THREE.MeshStandardMaterial({ map, roughness: 0.88, side: THREE.DoubleSide, alphaTest: 0.5 });
    const cloth = hijab(surface, neck, { chin, face, neck: joints.at.Neck.y, size: k }, joints);
    putOn(model, body, cloth, veil, 'h_cloth_head_hijab');
    rigid(faceEdge(cloth, face, { x: half.x * k, y: half.y * k }, k));
    return ({ headwearColor }) => { for (const m of [veil, material]) m.color.set(headwearColor || FABRIC.head); };
  }
  const surface = headSurface(points, index, centre, (i) => !onHead(i) || isEar(at[i * 2], at[i * 2 + 1]));
  const { geometry, nape } = wrap(surface, mid, k, kind === 'turban');
  rigid(geometry);
  if (kind === 'scarf') knotOf(nape, k).forEach(rigid);
  return ({ headwearColor }) => { material.color.set(headwearColor || FABRIC.head); };
}

/** A shirt under a coat or a veil lies flat: as it was modelled, its collar and shoulders came through. */
function slim(model, at, by = 0.009) {
  for (const top of parts(model).meshes.filter((m) => /^human_wear_(?!sneakers|trousers|cropped)/.test(m.name))) {
    const spots3 = cloudOf(top);
    const { position, normal } = top.geometry.attributes;
    if (top.userData.slim) continue;
    top.userData.slim = true;
    for (let i = 0; i < position.count; i += 1) {
      const [x, y, z] = [Math.abs(spots3[i * 3]), spots3[i * 3 + 1], spots3[i * 3 + 2]];
      // Not at the opening in front, where it is seen.
      const k = Math.min(1, Math.max(0, (x - 0.045) / 0.03, (at.Neck.z - 0.01 - z) / 0.03)) * Math.min(1, Math.max(0, (y - at.Spine.y) / 0.1)) * (by > 0.01 ? Math.min(1, Math.max(0, (at.LeftArm.x + 0.1 - x) / 0.06)) : 1);
      position.setXYZ(i, position.getX(i) - normal.getX(i) * by * k, position.getY(i) - normal.getY(i) * by * k, position.getZ(i) - normal.getZ(i) * by * k);
    }
  }
}

/** The same surface with more points on it, between two heights. */
function betweenVertices(points, index, take, [least, most]) {
  const out = Array.from(points);
  const from = points.length / 3;
  for (let f = 0; f < index.length; f += 3) {
    const abc = [index[f], index[f + 1], index[f + 2]];
    if (!abc.every(take) || abc.every((i) => points[i * 3 + 1] < least) || abc.every((i) => points[i * 3 + 1] > most)) continue;
    for (let a = 0; a <= 5; a += 1) for (let b = 0; b <= 5 - a; b += 1) for (let c = 0; c < 3; c += 1) out.push((points[abc[0] * 3 + c] * a + points[abc[1] * 3 + c] * b + points[abc[2] * 3 + c] * (5 - a - b)) / 5);
  }
  return { points: Float32Array.from(out), take: (i) => i >= from || take(i) };
}

/**
 * Puts on what is made here (utils/garments.js).
 * @returns {(colors: object) => void}  colours it as chosen
 */
export function wearGarments(model, { skirt, over, seated }) {
  if (!skirt && !over) return () => {};
  model.updateMatrixWorld(true);
  const body = outsideOf(model);
  const points = cloudOf(body);
  const joints = jointsOf(body);
  const main = mainBones(body);
  const { at } = joints;
  const pieces = [];
  const dress = (geometry, name) => {
    const map = new THREE.CanvasTexture(drawCloth(64));
    map.colorSpace = THREE.SRGBColorSpace;
    map.flipY = false;
    map.wrapS = THREE.RepeatWrapping;
    map.wrapT = THREE.RepeatWrapping;
    map.repeat.set(24, 24);
    const material = new THREE.MeshStandardMaterial({ map, roughness: 0.9, side: THREE.DoubleSide });
    putOn(model, body, geometry, material, `h_cloth_${name}`);
    pieces.push([material, name]);
  };
  const { seen } = body.userData;
  const lower = (i) => seen[i] && /^(Hips|Spine|LeftUpLeg|RightUpLeg|LeftLeg|RightLeg)$/.test(main[i]);
  const waist = at.Spine.y + 0.02;
  if (skirt) {
    // Tucked in: a shirt modelled to hang over trousers came through the skirt.
    for (const top of parts(model).meshes.filter((m) => /^human_wear_(?!sneakers)/.test(m.name))) {
      const spots3 = cloudOf(top);
      const list = top.geometry.index.array;
      const stay = [];
      for (let f = 0; f < list.length; f += 3) if ([0, 1, 2].some((c) => { const i = list[f + c]; return spots3[i * 3 + 1] > waist - 0.05 || Math.abs(spots3[i * 3]) > at.LeftArm.x + 0.02; })) stay.push(list[f], list[f + 1], list[f + 2]);
      top.geometry.setIndex(stay);
      // What is left of it under the band is drawn in, or it came through when the back bent.
      const { position } = top.geometry.attributes;
      for (let i = 0; i < position.count; i += 1) {
        const under = Math.min(1, Math.max(0, (waist + 0.03 - spots3[i * 3 + 1]) / 0.024));
        if (!under || Math.abs(spots3[i * 3]) > at.LeftArm.x + 0.02) continue;
        const k = 1 - 0.2 * under;
        position.setXYZ(i, position.getX(i) * k, position.getY(i), at.Spine.z + (position.getZ(i) - at.Spine.z) * k);
      }
    }
    const knee = at.LeftLeg.y;
    // Seated, a short one opens and rides up: it is cut to cover the knees.
    const short = seated ? knee - 0.14 * (knee - at.LeftFoot.y) / 0.42 : knee + 0.02;
    // This body has few vertices at the waist: measured by them alone, the band was a chord across the belly.
    const dense = betweenVertices(points, body.geometry.index.array, lower, [at.LeftUpLeg.y - 0.1, waist + 0.03]);
    dress(skirtOf(dense.points, dense.take, joints, { from: waist, to: skirt === 'skirt' ? short : at.LeftFoot.y + 0.02, flare: skirt === 'skirt' && !seated ? 0.2 : 0.1 }), 'skirt');
  }
  if (over) {
    slim(model, at);
    // Seated, a long tail would go through the seat.
    const end = over === 'labcoat' && !seated ? at.LeftLeg.y + 0.1 : at.LeftUpLeg.y - 0.02;
    const under = underCoat(model);
    const { cloth, buttons } = coatOf(under, cloudOf(under), mainBones(under), joints, { kind: over, end, room: skirt ? 0.03 : 0, below: 0.12 });
    dress(cloth, over);
    putOn(model, body, buttons, new THREE.MeshStandardMaterial({ color: FABRIC.button, roughness: 0.45, side: THREE.DoubleSide }), 'h_cloth_buttons');
  }
  return ({ trousers, overColor }) => {
    for (const [material, name] of pieces) material.color.set(name === 'skirt' ? trousers || FABRIC.trousers : overColor || (name === 'labcoat' ? FABRIC.lab : FABRIC.over));
  };
}

/**
 * An artificial leg below the right knee, or an artificial left hand and
 * forearm (just the hand, where a sleeve covers the arm).
 */
export function replaceLimb(model, limb) {
  if (!limb) return;
  model.updateMatrixWorld(true);
  const { body, bones } = parts(model);
  const index = body.geometry.index.array;
  const points = cloudOf(body);
  const y = (f) => (points[index[f] * 3 + 1] + points[index[f + 1] * 3 + 1] + points[index[f + 2] * 3 + 1]) / 3;
  const main = mainBones(body);
  const keep = [];
  if (limb === 'leg') {
    const { RightLeg: knee, RightFoot: foot } = jointsOf(body).at;
    const from = knee.y - 0.13 * (knee.y - foot.y);
    let r = 0;
    for (let i = 0; i < main.length; i += 1) if (main[i] === 'RightLeg' && Math.abs(points[i * 3 + 1] - from) < 0.012) r = Math.max(r, Math.hypot(points[i * 3] - knee.x, points[i * 3 + 2] - knee.z));
    for (let f = 0; f < index.length; f += 3) {
      const calf = /^Right(Leg|Foot)$/.test(main[index[f]]) && y(f) < from;
      if (!calf) keep.push(index[f], index[f + 1], index[f + 2]);
    }
    body.geometry.setIndex(keep);
    const shoes = parts(model).meshes.find((m) => /^human_wear_sneakers/.test(m.name));
    if (shoes) {
      // No sock on it: the shoe goes on the foot of the leg itself.
      const spots3 = cloudOf(shoes);
      const list = shoes.geometry.index.array;
      const stay = [];
      for (let f = 0; f < list.length; f += 3) if (!(spots3[list[f] * 3] < 0 && Math.max(...[0, 1, 2].map((c) => spots3[list[f + c] * 3 + 1])) > foot.y + 0.035)) stay.push(list[f], list[f + 1], list[f + 2]);
      shoes.geometry.setIndex(stay);
    }
    const leg = artificialLeg(knee, foot, r || 0.055);
    model.add(leg);
    leg.updateMatrixWorld(true);
    bones.RightLeg.attach(leg);
    return;
  }
  const { LeftForeArm: elbow, LeftHand: wrist } = jointsOf(body).at;
  const from = elbow.x + 0.2 * (wrist.x - elbow.x);
  const made = [];
  for (let f = 0; f < index.length; f += 3) {
    const i = index[f];
    (/^Left(ForeArm|Hand|Finger)/.test(main[i]) && points[i * 3] > from ? made : keep).push(i, index[f + 1], index[f + 2]);
  }
  body.geometry.setIndex(keep);
  const whole = new THREE.BufferGeometry();
  for (const name of ['position', 'normal', 'skinIndex', 'skinWeight']) whole.setAttribute(name, body.geometry.attributes[name]);
  whole.setIndex(made);
  const hand = new THREE.SkinnedMesh(mergeVertices(whole.toNonIndexed()), new THREE.MeshStandardMaterial({ color: '#34373e', roughness: 0.42, metalness: 0.15 }));
  hand.name = 'h_hand';
  body.parent.add(hand);
  hand.position.copy(body.position); hand.quaternion.copy(body.quaternion); hand.scale.copy(body.scale);
  hand.updateMatrixWorld(true);
  hand.bind(body.skeleton, body.bindMatrix);
  // A short sleeve leaves the start of it in sight.
  if (!made.some((i) => points[i * 3] < from + 0.02)) return;
  const slice = new THREE.Box3();
  for (let i = 0; i < main.length; i += 1) if (main[i] === 'LeftForeArm' && Math.abs(points[i * 3] - from) < 0.012) slice.expandByPoint(new THREE.Vector3().fromArray(points, i * 3));
  const [mid, size] = [slice.getCenter(new THREE.Vector3()), slice.getSize(new THREE.Vector3()).multiplyScalar(0.5)];
  const cuff = new THREE.Mesh(new THREE.CylinderGeometry(1.07, 1.03, 0.022, 28, 1, true).rotateZ(Math.PI / 2).scale(1, size.y, size.z).translate(from, mid.y, mid.z), new THREE.MeshStandardMaterial({ color: '#b9bec6', roughness: 0.3, metalness: 0.6, side: THREE.DoubleSide }));
  cuff.name = 'h_cuff';
  model.add(cuff);
  cuff.updateMatrixWorld(true);
  bones.LeftForeArm.attach(cuff);
}

/** Puts the body on its chair or beside its cane (utils/bodyAids.js keeps it there). */
export function giveAid(model, look) {
  const { aid } = look;
  if (!aid) return () => {};
  model.updateMatrixWorld(true);
  const { body, bones } = parts(model);
  let node;
  if (aid === 'wheelchair') {
    const { at } = jointsOf(body);
    const outside = outsideOf(model);
    const wide = cloudOf(outside);
    const mainWide = mainBones(outside);
    const points = cloudOf(body);
    const main = mainBones(body);
    let half = 0; let back = 0; let thigh = 0;
    const middle = (at.LeftUpLeg.y + at.LeftLeg.y) / 2;
    for (let i = 0; i < mainWide.length; i += 1) {
      const [x, y, z] = [wide[i * 3], wide[i * 3 + 1], wide[i * 3 + 2]];
      if (/^(Hips|LeftUpLeg)$/.test(mainWide[i])) { half = Math.max(half, x); back = Math.max(back, at.LeftUpLeg.z - z); }
      if (mainWide[i] === 'LeftUpLeg' && Math.abs(y - middle) < 0.03) thigh = Math.max(thigh, at.LeftUpLeg.z - z);
    }
    // Under a skirt the knees come through the cloth once they bend.
    const hem = look.bottom === 'skirt' ? at.LeftLeg.y - 0.07 : look.bottom === 'longskirt' ? at.LeftFoot.y + 0.12 : Infinity;
    const { index } = body.geometry;
    const seen = [];
    for (let f = 0; f < index.count; f += 3) {
      const face = [0, 1, 2].map((c) => index.getX(f + c));
      if (!face.every((i) => /^(Left|Right)(UpLeg|Leg)$/.test(main[i]) && points[i * 3 + 1] > hem && points[i * 3 + 1] < at.LeftUpLeg.y + 0.02)) seen.push(...face);
    }
    body.geometry.setIndex(seen);
    sit(model, bones);
    node = wheelchair(jointsOf(body).at, { half, back, thigh });
  } else node = cane(aid, jointsOf(body).at);
  model.add(node);
  node.updateMatrixWorld(true);
  const own = {};
  node.traverse((m) => { if (/_colour$/.test(m.name)) own[m.uuid] = [m.material, m.material.color.clone()]; });
  return ({ aidColor }) => { for (const [material, color] of Object.values(own)) if (aidColor) material.color.set(aidColor); else material.color.copy(color); };
}
