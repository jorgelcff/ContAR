import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { isEar, isScalp } from './avatarMaker';
import {
  boxBraids, boxParting, coilyHair, cornrows, drawBraid, drawCoils, drawLoc, headSurface, puffs, rowParting, scalpPatch, shouldersUnder,
} from './hairShapes';
import { artificialLeg, cane, crutch, sit, walker, wheelchair } from './aidShapes';
import { cloudAt, drawSunflowers, lanyard, pump, sensor, sensorSpot } from './wearables';
import { coatOf } from './coat';
import { drawLock } from './hairLocks';
import { FALLS, knotBand, looseHair } from './hairLong';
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

/** The body's points and its clothes': hair kept off the skin alone went into the shirt. */
export function dressedCloud(model, points) {
  const all = [points, ...parts(model).meshes.filter((m) => /^human_wear_/.test(m.name)).map(cloudOf)];
  const out = new Float32Array(all.reduce((n, a) => n + a.length, 0));
  all.reduce((n, a) => { out.set(a, n); return n + a.length; }, 0);
  return out;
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
 * @returns {{partings: {at: (spot: THREE.Vector3) => number, spot: THREE.Vector3} | null, dyed: THREE.Material[]}}
 *   how far a spot of the skin is from a parting, for utils/humanPaint.js to
 *   draw them, and what takes the colour of hair
 */
export function growHair(model, kind, { long = 1, full = 1, over = false } = {}) {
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
  if (FALLS[kind]) {
    const { length, lift, ...style } = FALLS[kind];
    const surface = headSurface(points, index, centre, noEar, true);
    // A coat is made after the hair, and hair lies on it too.
    const shoulders = shouldersUnder(dressedCloud(model, points), centre);
    const material = new THREE.MeshStandardMaterial({ map: drawn(drawLock(256)), alphaTest: 0.4, side: THREE.DoubleSide, roughness: 0.68, vertexColors: true });
    // Its picture is that of the locks of hairLocks.js, drawn for the colour as it is.
    material.userData.plain = true;
    pieces.push([looseHair(surface, growsWithin(points, body.geometry.userData.scalp, centre), { ...style, length: length * long, lift: lift * full }, { floor: (x, z) => shoulders(x, z) + (over ? 0.014 : 0), size }), material]);
    if (style.tied) pieces.push([knotBand(surface, size), new THREE.MeshStandardMaterial({ color: '#c0476b', roughness: 0.7 }), 'h_hair_bands']);
  } else if (['coils', 'afro', 'puffs', 'highpuff', 'flattop'].includes(kind)) {
    const patch = scalpPatch(points, at, index, isScalp, body.geometry.userData.scalp);
    const packed = new THREE.MeshStandardMaterial({ map: drawn(drawCoils(SIZE, false)), roughness: 0.95 });
    const holed = new THREE.MeshStandardMaterial({ map: drawn(drawCoils(SIZE, true)), roughness: 0.95, alphaTest: 0.5, side: THREE.DoubleSide });
    const { solid, loose } = coilyHair(patch, centre, { afro: { depth: 0.075 * full, layers: 6 }, coils: { depth: 0.014 * full, layers: 3 }, puffs: { depth: 0.005, layers: 1 }, highpuff: { depth: 0.005, layers: 1 }, flattop: { depth: 0.03, layers: 4, flat: 0.034 * size * long } }[kind]);
    pieces.push([solid, packed], [loose, holed]);
    if (kind === 'puffs' || kind === 'highpuff') {
      const two = puffs(headSurface(points, index, centre, noEar, true), kind === 'puffs' ? { size: 0.047 * size * full } : { size: 0.06 * size * full, one: true });
      pieces.push([two.solid, packed], [two.loose, holed], [two.bands, new THREE.MeshStandardMaterial({ color: '#c0476b', roughness: 0.7 }), 'h_hair_bands']);
    }
  } else {
    const rows = kind === 'cornrows';
    const surface = headSurface(points, index, centre, noEar, true);
    const grows = growsWithin(points, body.geometry.userData.scalp, centre);
    const geometry = (rows ? cornrows : boxBraids)(surface, grows, { floor: shouldersUnder(dressedCloud(model, points), centre), ...({ cornrows: { tail: 0.06 * long }, braids: { length: 0.2 * long }, locs: { radius: 0.0056, length: 0.15 * long, round: true }, ringlets: { radius: 0.0062, length: 0.13 * long, round: true, curl: 0.006 } }[kind]) });
    const parting = rows ? rowParting : boxParting;
    if (kind !== 'ringlets') partings = { at: (spot) => parting(spot.sub(centre).normalize()), spot: new THREE.Vector3() };
    pieces.push([geometry, new THREE.MeshStandardMaterial({ map: drawn(['locs', 'ringlets'].includes(kind) ? drawLoc(256) : drawBraid(256)), roughness: kind === 'locs' ? 0.92 : 0.75 })]);
  }
  onHead(model, head, pieces, 'h_wig_made_');
  return { partings, dyed: [...new Set(pieces.filter(([, , name]) => !name).map(([, material]) => material))] };
}

/** Pieces made in the world, each `[geometry, material, name]`, held by the head from now on. */
export function onHead(model, head, pieces, prefix) {
  pieces.forEach(([geometry, material, name], i) => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = name || `${prefix}${i}`;
    model.add(mesh);
    model.updateMatrixWorld(true);
    // The cloud is in the world: undo where the model stands, then hang from the head.
    mesh.applyMatrix4(model.matrixWorld.clone().invert());
    mesh.updateMatrixWorld(true);
    head.attach(mesh);
  });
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
function coilOf(meshes, body, points, { mid, size, side, ear }, from, shell, clear) {
  const heart = new THREE.Vector3(0, 0.025, -0.085).multiplyScalar(size);
  const spot = new THREE.Vector3(side * 0.075 * size, ear.max.y + 0.022 * size, ear.min.z - 0.03 * size);
  const d = spot.clone().sub(heart).normalize();
  const v = new THREE.Vector3();
  const farthest = (see) => {
    let far = 0;
    see((q) => { const l = q.sub(heart).length(); if (q.dot(d) / l > 0.996) far = Math.max(far, l); });
    return far;
  };
  const skin = headSurface(points, body.geometry.index.array, heart.clone().add(mid), (i) => isEar(spots(body)[i * 2], spots(body)[i * 2 + 1])).around(d);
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

/** Each ear, as a box about the middle of the eyes: { 1: left, -1: right }. */
function earsOf(at, points, mid) {
  const ears = { 1: new THREE.Box3(), [-1]: new THREE.Box3() };
  const p = new THREE.Vector3();
  for (let i = 0; i < at.length / 2; i += 1) {
    if (!isEar(at[i * 2], at[i * 2 + 1])) continue;
    p.fromArray(points, i * 3).sub(mid);
    ears[p.x > 0 ? 1 : -1].expandByPoint(p);
  }
  return ears;
}

/** Glasses, hearing aids or ear defenders, measured on this head and its ears, and moving with it. */
export function wearAccessory(model, kind) {
  const { meshes, bones } = parts(model);
  if (!bones.Head || !bones.LeftEye || !bones.RightEye ) return;
  const { body, points, mid, size } = headCloud(model);
  const ears = earsOf(spots(body), points, mid);
  if (ears[1].isEmpty() || ears[-1].isEmpty()) return;
  const apart = Math.abs(bones.LeftEye.getWorldPosition(new THREE.Vector3()).x - mid.x);
  const group = new THREE.Group();
  group.name = kind;
  const V = (x, y, z) => new THREE.Vector3(x, y, z);
  const tube = (list, r, sides = 8) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(list), 28, r, sides);
  const put = (geometry, material, x = 0, y = 0, z = 0, turn) => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(x, y, z);
    if (turn) mesh.rotation.set(...turn);
    group.add(mesh);
  };
  // Of an ear: where its fold meets the head, and how far out it stands.
  const inner = (ear) => Math.min(Math.abs(ear.min.x), Math.abs(ear.max.x));
  const outer = (ear) => Math.max(Math.abs(ear.min.x), Math.abs(ear.max.x));
  if (kind === 'glasses' || kind === 'darkglasses') {
    const dark = kind === 'darkglasses';
    const frame = new THREE.MeshStandardMaterial({ color: '#1b1b1f', roughness: 0.45 });
    const lens = Math.min((dark ? 0.027 : 0.024) * size, apart - 0.003);
    const tinted = new THREE.MeshStandardMaterial({ color: '#0d0e11', roughness: 0.12, metalness: 0.2 });
    const [x, z] = [apart + 0.0015, 0.032 * size];
    for (const side of [-1, 1]) {
      put(new THREE.TorusGeometry(lens, 0.0018 * size, 8, 32), frame, side * x, 0, z);
      if (dark) put(new THREE.CylinderGeometry(lens, lens, 0.0016, 36), tinted, side * x, 0, z, [Math.PI / 2, 0, 0]);
      // From the lens over the ear and down behind it, along the side of this
      // head: straight arms ended in the air on a child, and went through a wide one.
      const ear = ears[side];
      const over = ear.max.y - 0.1 * (ear.max.y - ear.min.y);
      const from = V(0, 0.006 * size, z - 0.001);
      const wide = (at) => {
        let far = 0;
        for (let i = 0; i < points.length; i += 3) {
          if (Math.abs(points[i + 2] - mid.z - at.z) < 0.012 * size && Math.abs(points[i + 1] - mid.y - at.y) < 0.012 * size) far = Math.max(far, side * (points[i] - mid.x));
        }
        return far + 0.0025;
      };
      const arm = [0.25, 0.5, 0.75].map((t) => V(0, from.y + (over - from.y) * t, from.z + (ear.max.z - from.z) * t));
      arm.forEach((p) => p.setX(side * Math.max(x + lens + 0.002, wide(p))));
      const fold = inner(ear) + 0.0035;
      const deep = ear.max.z - ear.min.z;
      put(tube([V(side * (x + lens - 0.001), from.y, from.z), V(side * (x + lens + 0.004), from.y, from.z - 0.006), ...arm,
        V(side * fold, over + 0.002, ear.max.z - 0.3 * deep), V(side * fold, over - 0.002, ear.min.z + 0.3 * deep), V(side * (fold - 0.001), over - 0.02 * size, ear.min.z - 0.001)], 0.0017 * size), frame);
    }
    put(tube([V(-(x - lens), 0.004, z), V(0, 0.0075 * size, z + 0.002), V(x - lens, 0.004, z)], 0.0016 * size), frame);
  } else if (kind === 'hearing' || kind === 'cochlear') {
    const shell = new THREE.MeshStandardMaterial({ color: '#2f6fb0', roughness: 0.4 });
    const clear = new THREE.MeshStandardMaterial({ color: '#d9dde3', roughness: 0.3 });
    // An implant is on one ear here; many people have just the one.
    for (const side of kind === 'cochlear' ? [1] : [-1, 1]) {
      const ear = ears[side];
      const high = ear.max.y - ear.min.y;
      const deep = ear.max.z - ear.min.z;
      const along = (list) => list.map(([y, z, out = 0]) => V(side * (inner(ear) + 0.004 + out), ear.min.y + high * y, ear.min.z + deep * z));
      put(tube(along([[0.38, -0.1], [0.62, -0.13], [0.86, 0.02], [1.02, 0.34]]), 0.0045 * size, 10), shell);
      if (kind === 'cochlear') { group.add(...coilOf(meshes, body, points, { mid, size, side, ear }, along([[0.96, 0.17]])[0], shell, clear)); continue; }
      // Over the fold and down in front of it, into the hollow of the ear.
      const hollow = outer(ear) - inner(ear);
      const line = along([[1.02, 0.34], [1.03, 0.62, 0.002], [0.88, 0.9, 0.004], [0.66, 0.92, 0.005], [0.52, 0.72, hollow * 0.45]]);
      put(tube(line, 0.0013 * size), clear);
      put(new THREE.SphereGeometry(0.0042 * size, 12, 10), clear, ...line.at(-1));
    }
  } else {
    const cup = new THREE.MeshStandardMaterial({ color: '#2f6fb0', roughness: 0.55 });
    const pad = new THREE.MeshStandardMaterial({ color: '#23262e', roughness: 0.9 });
    const skins = [];
    const hairs = [];
    const v = new THREE.Vector3();
    const [cy, cz] = [(ears[1].min.y + ears[1].max.y) / 2 + 0.002, (ears[1].min.z + ears[1].max.z) / 2];
    for (const mesh of meshes.filter((m) => isHair(m) || isBody(m) || /cloth_head/.test(m.name))) {
      for (let i = 0; i < mesh.geometry.attributes.position.count; i += 1) {
        mesh.getVertexPosition(i, v).applyMatrix4(mesh.matrixWorld).sub(mid);
        if (Math.abs(v.z - cz) < 0.022 && v.y > cy - 0.03) (isBody(mesh) ? skins : hairs).push(v.clone());
      }
    }
    // A cup goes around the ear and rests on the head beside it. What hair is
    // there is pressed: standing on it, the cups were beside the head, not on it.
    const r = Math.max((ears[1].max.y - ears[1].min.y) / 2, (ears[1].max.z - ears[1].min.z) / 2) + 0.007 * size;
    const ends = {};
    for (const side of [-1, 1]) {
      const near = (list) => Math.max(0, ...list.filter((p) => p.x * side > 0 && Math.hypot(p.y - cy, p.z - cz) < r).map((p) => p.x * side));
      const from = Math.max(inner(ears[side]) - 0.002, Math.min(near(hairs), inner(ears[side]) + 0.008));
      const to = Math.max(outer(ears[side]) + 0.001, from + 0.012 * size);
      put(new THREE.CylinderGeometry(r, r, to - from, 32), pad, (side * (from + to)) / 2, cy, cz, [0, 0, Math.PI / 2]);
      put(new THREE.CylinderGeometry(r * 0.74, r * 0.98, 0.013 * size, 32), cup, side * (to + 0.0065 * size), cy, cz, [0, 0, side * -Math.PI / 2]);
      ends[side] = to + 0.004 * size;
    }
    // The band lies along the top of this head and its hair, pressed into a big one.
    const heart = cy + 0.03 * size;
    const reach = (list, a) => Math.max(0, ...list.map((p) => { const l = Math.hypot(p.x, p.y - heart); return p.x * Math.cos(a) + (p.y - heart) * Math.sin(a) > l * 0.985 ? l : 0; }));
    const steps = Array.from({ length: 13 }, (_, i) => (Math.PI * i) / 12);
    const far = steps.map((a) => { const skin = reach(skins, a); return Math.max(skin + 0.004, Math.min(reach(hairs, a), skin + 0.028)) + 0.003; });
    const even = far.map((d, i) => Math.max(d, ((far[i - 1] || d) + d + (far[i + 1] || d)) / 3));
    const path = steps.slice(1, -1).map((a, i) => V(even[i + 1] * Math.cos(a), heart + even[i + 1] * Math.sin(a), 0));
    const band = new THREE.TubeGeometry(new THREE.CatmullRomCurve3([V(ends[1], cy + r * 0.3, 0), V(Math.max(ends[1] + 0.002, path[0].x + 0.002), cy + r * 1.05, 0), ...path, V(-Math.max(ends[-1] + 0.002, 0.002 - path.at(-1).x), cy + r * 1.05, 0), V(-ends[-1], cy + r * 0.3, 0)]), 64, 0.0042 * size, 8);
    band.scale(1, 1, 2.4);
    put(band, pad, 0, 0, cz);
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
  const ofHead = (i) => main[i] === 'Head';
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
    const surface = headSurface(points, index, centre, (i) => (!ofHead(i) && main[i] !== 'Neck') || isEar(at[i * 2], at[i * 2 + 1]));
    // The ears are under it, and their tips came through.
    const kept = [];
    for (let f = 0; f < index.length; f += 3) if (![0, 1, 2].some((c) => isEar(at[index[f + c] * 2], at[index[f + c] * 2 + 1]))) kept.push(index[f], index[f + 1], index[f + 2]);
    body.geometry.setIndex(kept);
    let chin = Infinity;
    for (let i = 0; i < main.length; i += 1) if (ofHead(i) && Math.abs(points[i * 3]) < 0.01 && points[i * 3 + 2] > mid.z - 0.035 * k) chin = Math.min(chin, points[i * 3 + 1]);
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
  const surface = headSurface(points, index, centre, (i) => !ofHead(i) || isEar(at[i * 2], at[i * 2 + 1]));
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
export function wearGarments(model, { skirt, over, seated, belly = 0 }) {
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
  const lower = (i) => seen[i] && /^(Hips|Spine1?|LeftUpLeg|RightUpLeg|LeftLeg|RightLeg)$/.test(main[i]);
  // Over a pregnant belly a skirt starts above it, under the chest.
  const waist = THREE.MathUtils.lerp(at.Spine.y + 0.02, at.Spine2.y, THREE.MathUtils.smoothstep(belly, 0.05, 0.4));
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
    dress(skirtOf(dense.points, dense.take, joints, { from: waist, to: skirt === 'skirt' ? short : at.LeftFoot.y + 0.02, flare: skirt === 'skirt' && !seated ? 0.2 - 0.12 * belly : 0.1 - 0.05 * belly }), 'skirt');
  }
  if (over) {
    slim(model, at);
    // Seated, a long tail would go through the seat.
    const end = over === 'labcoat' && !seated ? at.LeftLeg.y + 0.1 : at.LeftUpLeg.y - 0.02;
    const under = underCoat(model);
    const { cloth, buttons } = coatOf(under, cloudOf(under), mainBones(under), joints, { kind: over, end, room: skirt ? 0.03 + 0.05 * belly : 0, below: 0.12 });
    dress(cloth, over);
    putOn(model, body, buttons, new THREE.MeshStandardMaterial({ color: FABRIC.button, roughness: 0.45, side: THREE.DoubleSide }), 'h_cloth_buttons');
  }
  return ({ trousers, overColor }) => {
    for (const [material, name] of pieces) material.color.set(name === 'skirt' ? trousers || FABRIC.trousers : overColor || (name === 'labcoat' ? FABRIC.lab : FABRIC.over));
  };
}

const SIDES = { left: ['Left'], right: ['Right'], both: ['Left', 'Right'] };

/**
 * A leg or an arm of its own kind, on the side chosen or on both: ending below
 * the knee or the elbow (`limbFree`), or with an artificial one from there.
 */
export function replaceLimb(model, { limb, limbSide, limbFree }) {
  if (!limb) return;
  for (const side of SIDES[limbSide] || SIDES[limb === 'leg' ? 'right' : 'left']) {
    model.updateMatrixWorld(true);
    if (limbFree) endLimb(model, limb, side);
    else if (limb === 'leg') artificialLegOn(model, side);
    else artificialArmOn(model, side);
  }
}

const isShoe = (mesh) => /^human_wear_sneakers/.test(mesh.name);

/** Rounds off a limb and what covers it, a third of the way from the joint. A sleeve or a trouser leg closes over it. */
function endLimb(model, limb, side) {
  const [upper, lower] = limb === 'leg' ? [`${side}Leg`, `${side}Foot`] : [`${side}ForeArm`, `${side}Hand`];
  const mine = new RegExp(limb === 'leg' ? `^${side}(Leg|Foot|Toe)` : `^${side}(ForeArm|Hand)`);
  for (const mesh of parts(model).meshes) {
    if (!mesh.isSkinnedMesh) continue;
    const { geometry, skeleton } = mesh;
    const main = mainBones(mesh);
    if (!main.some((n) => mine.test(n))) continue;
    // In the pose the piece was modelled in: that is where its vertices are.
    const jointAt = (name) => new THREE.Vector3().setFromMatrixPosition(skeleton.boneInverses[skeleton.bones.findIndex((b) => b.name === name)].clone().invert());
    const from = jointAt(upper);
    const way = jointAt(lower).sub(from);
    const cut = way.length() * (limb === 'leg' ? 0.3 : 0.42);
    way.normalize();
    const position = plain(geometry.attributes.position);
    const p = new THREE.Vector3();
    const along = main.map((n, i) => (mine.test(n) ? p.fromBufferAttribute(position, i).sub(from).dot(way) : -1));
    const middle = new THREE.Vector3();
    const ring = along.flatMap((s, i) => (Math.abs(s - cut) < 0.02 ? [i] : []));
    const keep = [];
    if (ring.length) {
      ring.forEach((i) => middle.add(p.fromBufferAttribute(position, i)));
      middle.divideScalar(ring.length);
      middle.addScaledVector(way, cut - middle.clone().sub(from).dot(way));
      const wide = ring.reduce((t, i) => t + p.fromBufferAttribute(position, i).distanceTo(middle), 0) / ring.length;
      const high = Math.max(0.012, wide * 0.85);
      const normal = plain(geometry.attributes.normal);
      const [skinIndex, skinWeight] = [geometry.attributes.skinIndex, geometry.attributes.skinWeight].map((a) => a.clone());
      const bone = skeleton.bones.findIndex((b) => b.name === upper);
      along.forEach((s, i) => {
        if (s <= cut) return;
        const x = Math.min(1, (s - cut) / high);
        const out = p.fromBufferAttribute(position, i).sub(middle).addScaledVector(way, -(s - cut));
        const round = out.clone().normalize().multiplyScalar(Math.sqrt(1 - x * x)).addScaledVector(way, x).normalize();
        normal.setXYZ(i, ...round);
        position.setXYZ(i, ...out.multiplyScalar(Math.sqrt(1 - x * x)).add(middle).addScaledVector(way, x * high));
        skinIndex.setXYZW(i, bone, 0, 0, 0);
        skinWeight.setXYZW(i, 1, 0, 0, 0);
      });
      const beyond = (i) => along[i] > cut + high;
      const list = geometry.index.array;
      for (let f = 0; f < list.length; f += 3) if (![list[f], list[f + 1], list[f + 2]].every(beyond)) keep.push(list[f], list[f + 1], list[f + 2]);
      for (const [name, a] of Object.entries({ position, normal, skinIndex, skinWeight })) geometry.setAttribute(name, a);
    } else {
      // A shoe: all of it is past the end.
      const list = geometry.index.array;
      for (let f = 0; f < list.length; f += 3) if (!(along[list[f]] > cut)) keep.push(list[f], list[f + 1], list[f + 2]);
    }
    geometry.setIndex(keep);
  }
}

function artificialLegOn(model, side) {
  const { body, bones, meshes } = parts(model);
  const s = side === 'Left' ? 1 : -1;
  const index = body.geometry.index.array;
  const points = cloudOf(body);
  const y = (f) => (points[index[f] * 3 + 1] + points[index[f + 1] * 3 + 1] + points[index[f + 2] * 3 + 1]) / 3;
  const main = mainBones(body);
  const joints = jointsOf(body).at;
  const [knee, foot] = [joints[`${side}Leg`], joints[`${side}Foot`]];
  const from = knee.y - 0.13 * (knee.y - foot.y);
  let r = 0;
  for (let i = 0; i < main.length; i += 1) if (main[i] === `${side}Leg` && Math.abs(points[i * 3 + 1] - from) < 0.012) r = Math.max(r, Math.hypot(points[i * 3] - knee.x, points[i * 3 + 2] - knee.z));
  const keep = [];
  for (let f = 0; f < index.length; f += 3) {
    const calf = (main[index[f]] === `${side}Leg` || main[index[f]] === `${side}Foot`) && y(f) < from;
    if (!calf) keep.push(index[f], index[f + 1], index[f + 2]);
  }
  body.geometry.setIndex(keep);
  const shoes = meshes.find(isShoe);
  if (shoes) {
    // No sock on it: the shoe goes on the foot of the leg itself.
    const spots3 = cloudOf(shoes);
    const list = shoes.geometry.index.array;
    const stay = [];
    for (let f = 0; f < list.length; f += 3) if (!(spots3[list[f] * 3] * s > 0 && Math.max(...[0, 1, 2].map((c) => spots3[list[f + c] * 3 + 1])) > foot.y + 0.035)) stay.push(list[f], list[f + 1], list[f + 2]);
    shoes.geometry.setIndex(stay);
  }
  const leg = artificialLeg(knee, foot, r || 0.055);
  model.add(leg);
  leg.updateMatrixWorld(true);
  bones[`${side}Leg`].attach(leg);
}

/** Hand and forearm; just the hand, where a sleeve covers the arm. */
function artificialArmOn(model, side) {
  const { body, bones } = parts(model);
  const s = side === 'Left' ? 1 : -1;
  const index = body.geometry.index.array;
  const points = cloudOf(body);
  const main = mainBones(body);
  const joints = jointsOf(body).at;
  const [elbow, wrist] = [joints[`${side}ForeArm`], joints[`${side}Hand`]];
  const from = elbow.x + 0.2 * (wrist.x - elbow.x);
  const mine = new RegExp(`^${side}(ForeArm|Hand|Finger)`);
  const keep = [];
  const made = [];
  for (let f = 0; f < index.length; f += 3) {
    const i = index[f];
    (mine.test(main[i]) && points[i * 3] * s > from * s ? made : keep).push(i, index[f + 1], index[f + 2]);
  }
  body.geometry.setIndex(keep);
  const whole = new THREE.BufferGeometry();
  for (const name of ['position', 'normal', 'skinIndex', 'skinWeight']) whole.setAttribute(name, body.geometry.attributes[name]);
  whole.setIndex(made);
  const hand = new THREE.SkinnedMesh(mergeVertices(whole.toNonIndexed()), new THREE.MeshStandardMaterial({ color: '#34373e', roughness: 0.42, metalness: 0.15 }));
  hand.name = `h_hand_${side}`;
  body.parent.add(hand);
  hand.position.copy(body.position); hand.quaternion.copy(body.quaternion); hand.scale.copy(body.scale);
  hand.updateMatrixWorld(true);
  hand.bind(body.skeleton, body.bindMatrix);
  // A short sleeve leaves the start of it in sight.
  if (!made.some((i) => points[i * 3] * s < from * s + 0.02)) return;
  const slice = new THREE.Box3();
  for (let i = 0; i < main.length; i += 1) if (main[i] === `${side}ForeArm` && Math.abs(points[i * 3] - from) < 0.012) slice.expandByPoint(new THREE.Vector3().fromArray(points, i * 3));
  const [mid, size] = [slice.getCenter(new THREE.Vector3()), slice.getSize(new THREE.Vector3()).multiplyScalar(0.5)];
  const cuff = new THREE.Mesh(new THREE.CylinderGeometry(1.07, 1.03, 0.022, 28, 1, true).rotateZ(Math.PI / 2).scale(1, size.y, size.z).translate(from, mid.y, mid.z), new THREE.MeshStandardMaterial({ color: '#b9bec6', roughness: 0.3, metalness: 0.6, side: THREE.DoubleSide }));
  cuff.name = `h_cuff_${side}`;
  model.add(cuff);
  cuff.updateMatrixWorld(true);
  bones[`${side}ForeArm`].attach(cuff);
}

/** Puts the body on its chair or beside its cane, crutches or walker (utils/bodyAids.js keeps it there). */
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
  } else {
    // By the hands there are to hold it: the left one, unless that is the arm that is missing.
    const gone = look.limb === 'arm' && look.limbFree ? SIDES[look.limbSide] || SIDES.left : [];
    const hands = ['Left', 'Right'].filter((side) => !gone.includes(side));
    if (!hands.length) return () => {};
    const { at } = jointsOf(body);
    node = new THREE.Group();
    if (aid === 'walker') node = walker(at);
    else if (aid === 'crutches') for (const side of hands) node.add(crutch(at, side));
    else node.add(cane(aid, at, hands[0]));
  }
  const nodes = node.name ? [node] : [...node.children];
  nodes.forEach((n) => { model.add(n); n.updateMatrixWorld(true); });
  const own = {};
  for (const n of nodes) n.traverse((m) => { if (/_colour$/.test(m.name)) own[m.uuid] = [m.material, m.material.color.clone()]; });
  return ({ aidColor }) => { for (const [material, color] of Object.values(own)) if (aidColor) material.color.set(aidColor); else material.color.copy(color); };
}
