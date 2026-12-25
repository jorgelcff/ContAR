import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {
  AREA, BODY_ACCESSORIES, ageFace, baseById, faceById, hairHeadById, hexToRgb, faceShare, hairPlan, isEar, isScalp, mixFaces, sameSpots, paintPartings, scalpShare, shadeScalp, swapScalp, tintAreas,
} from './avatarMaker';
import {
  boxBraids, boxParting, coilyHair, cornrows, drawBraid, drawCoils, drawLoc, headSurface, puffs, rowParting, scalpPatch, shouldersUnder,
} from './hairShapes';
import { artificialLeg, cane, sit, wheelchair } from './aidShapes';
import { clothSpots, layPrint } from './prints';
import { canHaveBeard, layBeard, layMarks } from './skinMarks';
import { cloudAt, drawSunflowers, lanyard, pump, sensor, sensorSpot } from './wearables';
import { isChanged, reshape } from './bodyShapes';
import { bareLegs, clothesPlan, isLeg, thinLeg, wearPart } from './outfits';
import { coatOf } from './coat';
import { cloudOf, drawCloth, skirtOf } from './garments';
import { aroundNeck, drawVeil, faceEdge, hijab, knotOf, wrap } from './headwear';

/** The 3D side of utils/avatarMaker.js: builds what a look describes. */

const isHair = (mesh) => /wig/i.test(mesh.name);
const isBody = (mesh) => /H_DDS|^human_body/i.test(mesh.name);

export function parts(model) {
  const meshes = [];
  const bones = {};
  model.traverse((o) => {
    if (o.isMesh) meshes.push(o);
    if (o.isBone && !bones[o.name]) bones[o.name] = o;
  });
  return { meshes, bones, body: meshes.find(isBody), hair: meshes.find(isHair) };
}

/** Where each vertex falls in the picture; the compressed files keep that scaled. */
function spots(mesh) {
  // The measured body has another picture; it carries where each vertex is in this one.
  if (mesh.geometry.userData.face) return mesh.geometry.userData.face;
  const uv = mesh.geometry.attributes.uv;
  const map = mesh.material.map;
  map.updateMatrix();
  const v = new THREE.Vector2();
  const out = new Float32Array(uv.count * 2);
  for (let i = 0; i < uv.count; i += 1) v.fromBufferAttribute(uv, i).applyMatrix3(map.matrix).toArray(out, i * 2);
  return out;
}

const plain = (attribute) => {
  const out = new Float32Array(attribute.count * 3);
  const v = new THREE.Vector3();
  for (let i = 0; i < attribute.count; i += 1) v.fromBufferAttribute(attribute, i).toArray(out, i * 3);
  return new THREE.BufferAttribute(out, 3);
};

/** Vertices as the head sees them, so that two people of different heights line up. */
function fromHead(mesh, head) {
  const toHead = head.matrixWorld.clone().invert().multiply(mesh.matrixWorld);
  const count = mesh.geometry.attributes.position.count;
  const out = new Float32Array(count * 3);
  const v = new THREE.Vector3();
  for (let i = 0; i < count; i += 1) mesh.getVertexPosition(i, v).applyMatrix4(toHead).toArray(out, i * 3);
  return out;
}

/** Which bone holds each vertex most. */
function mainBones(mesh) {
  const { skinIndex, skinWeight } = mesh.geometry.attributes;
  return Array.from({ length: skinIndex.count }, (_, i) => {
    let k = 0;
    for (let c = 1; c < 4; c += 1) if (skinWeight.getComponent(i, c) > skinWeight.getComponent(i, k)) k = c;
    return mesh.skeleton.bones[skinIndex.getComponent(i, k)].name;
  });
}

/** Where on a leg a vertex is, 0 at the hip, 1 at the knee, 2 at the ankle, and how far from the bone. */
function alongLeg(bones, side) {
  const [hip, knee, foot] = ['UpLeg', 'Leg', 'Foot'].map((n) => bones[side + n].getWorldPosition(new THREE.Vector3()));
  const line = (t) => (t < 1 ? hip.clone().lerp(knee, t) : knee.clone().lerp(foot, t - 1));
  return {
    of: (p) => { const t = p.y > knee.y ? (hip.y - p.y) / (hip.y - knee.y) : 1 + (knee.y - p.y) / (knee.y - foot.y); return [t, p.clone().sub(line(t))]; },
    at: (t, away) => line(t).add(away),
  };
}

/**
 * Works out where each vertex would be with all of the other's face (eyes and
 * teeth too) or, for `part` 'scalp', the top of its head, or for 'legs' its hems
 * and shoes, which are modelled on the body ('calves': no shoes, and thinned
 * from trousers to bare legs). Both models must still
 * be in the pose they came in.
 * @returns {(mix: number) => void}  sets how much, 0 to 1
 */
export function prepareHead(model, other, part = 'face') {
  const mine = parts(model);
  const theirs = parts(other);
  const head = mine.bones.Head;
  const jobs = [];
  for (const mesh of mine.meshes) {
    const twin = !isHair(mesh) && (part === 'face' || isBody(mesh)) && theirs.meshes.find((m) => m.name === mesh.name);
    if (!twin || !mesh.isSkinnedMesh) continue;
    const at = spots(mesh);
    const low = part === 'legs' || part === 'calves';
    const target = low ? cloudOf(twin) : fromHead(twin, theirs.bones.Head);
    const from = low ? cloudOf(mesh) : fromHead(mesh, head);
    const match = sameSpots(at, spots(twin), { from, to: target });
    const main = mainBones(mesh);
    // Long trousers have a turned hem drawn apart from the leg; left out, it stood behind the heel.
    const hem = !mine.hair;
    const leg = low && ['Left', 'Right'].map((s) => [alongLeg(mine.bones, s), alongLeg(theirs.bones, s)]);
    const { skinIndex, skinWeight } = mesh.geometry.attributes;
    mesh.geometry.setAttribute('position', plain(mesh.geometry.attributes.position));
    const position = mesh.geometry.attributes.position;
    if (leg) mesh.geometry.setAttribute('normal', plain(mesh.geometry.attributes.normal));
    const facing = mesh.geometry.attributes.normal;
    const theirFacing = twin.geometry.attributes.normal;
    const rest = position.array.slice();
    const moves = [];
    const bone = new THREE.Matrix4();
    const blend = new THREE.Matrix4();
    const goal = new THREE.Vector3();
    for (let i = 0; i < position.count; i += 1) {
      let share = 1;
      if (leg) {
        if (!/(Leg|Foot|Toe)/.test(main[i]) || (part === 'calves' && !isLeg(at[i * 2], at[i * 2 + 1]) && !(hem && /Leg/.test(main[i])))) continue;
        const [own, other] = leg[main[i].startsWith('Left') ? 0 : 1];
        const matched = match[i] >= 0;
        const [t, away] = matched ? other.of(goal.fromArray(target, match[i] * 3)) : own.of(goal.fromArray(from, i * 3));
        // From above the knee down, where the two begin to differ.
        share = Math.min(1, Math.max(0, (t - 0.35) / 0.35));
        if (part === 'calves') { const k = thinLeg(t, Math.hypot(away.x, away.z)); away.x *= k; away.z *= k; }
        goal.copy(own.at(t, away));
        if (matched && share > 0) facing.setXYZ(i, ...[0, 1, 2].map((c) => facing.getComponent(i, c) * (1 - share) + theirFacing.getComponent(match[i], c) * share));
        // The lining of the mouth is drawn beside the heel of a shoe: by the picture alone, a man's face pulled spikes out of the soles.
      } else if (isBody(mesh) && /Leg|Foot|Toe|Arm|Hand|Finger/.test(main[i])) share = 0;
      else if (isBody(mesh)) share = (part === 'face' ? faceShare : scalpShare)(at[i * 2], at[i * 2 + 1]);
      if ((match[i] < 0 && !leg) || share <= 0) continue;
      // The skeleton moves a vertex by a blend of its bones; undone here to
      // know where the vertex has to start from to end up at the goal.
      const e = blend.elements.fill(0);
      for (let k = 0; k < 4; k += 1) {
        const w = skinWeight.getComponent(i, k);
        if (!w) continue;
        const j = skinIndex.getComponent(i, k);
        bone.multiplyMatrices(mesh.skeleton.bones[j].matrixWorld, mesh.skeleton.boneInverses[j]);
        for (let c = 0; c < 16; c += 1) e[c] += bone.elements[c] * w;
      }
      if (!leg) goal.fromArray(target, match[i] * 3).applyMatrix4(head.matrixWorld);
      goal.applyMatrix4(blend.invert()).applyMatrix4(bone.copy(mesh.bindMatrix).invert());
      moves.push([i * 3, (goal.x - rest[i * 3]) * share, (goal.y - rest[i * 3 + 1]) * share, (goal.z - rest[i * 3 + 2]) * share]);
    }
    jobs.push({ position, rest, moves });
  }
  return (mix) => {
    for (const { position, rest, moves } of jobs) {
      for (const [o, x, y, z] of moves) {
        position.array[o] = rest[o] + x * mix;
        position.array[o + 1] = rest[o + 1] + y * mix;
        position.array[o + 2] = rest[o + 2] + z * mix;
      }
      position.needsUpdate = true;
    }
  };
}

/**
 * Takes the hair off one head and fits another's, hung from the head bone.
 * `old` is where that bone stood before the body changed age, and `onto` takes
 * a spot of the head it had to the one it has.
 */
export function wearHair(model, other, old, onto) {
  const mine = parts(model);
  const theirs = parts(other);
  if (!theirs.hair || !mine.bones.Head) return;
  const geometry = new THREE.BufferGeometry();
  const place = fromHead(theirs.hair, theirs.bones.Head);
  if (onto) {
    const back = mine.bones.Head.matrixWorld.clone().invert();
    const v = new THREE.Vector3();
    for (let i = 0; i < place.length; i += 3) onto(v.fromArray(place, i).applyMatrix4(old)).applyMatrix4(back).toArray(place, i);
  }
  geometry.setAttribute('position', new THREE.BufferAttribute(place, 3));
  geometry.setAttribute('uv', new THREE.BufferAttribute(spots(theirs.hair), 2));
  geometry.setIndex(theirs.hair.geometry.index.clone());
  geometry.computeVertexNormals();
  const material = theirs.hair.material.clone();
  material.normalMap = null; // it follows the other file's own scaling of the picture
  material.map = material.map.clone();
  material.map.offset.set(0, 0);
  material.map.repeat.set(1, 1);
  const hair = new THREE.Mesh(geometry, material);
  hair.name = 'h_wig';
  mine.bones.Head.add(hair);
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
  if (body.geometry.userData.face) for (let i = 1; i < points.length; i += 3) crown = Math.max(crown, points[i]);
  // How large the head is against the one all hair and headwear was tuned on.
  return { body, head, points, mid, size: crown > 0 ? (crown - mid.y) / 0.1155 : 1 };
}

/** The body with what it wears, as one mesh to be measured, where clothes are pieces of their own. */
function outsideOf(model) {
  const { meshes, body } = parts(model);
  const worn = meshes.filter((m) => /^human_wear_/.test(m.name));
  if (!worn.length) return body;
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
  if (!whole) return body;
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
 * @returns {((px: Uint8ClampedArray, areas: Uint8Array) => void) | null}  draws
 *   the partings it needs on the skin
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
      const two = puffs(headSurface(points, index, centre, noEar, Boolean(body.geometry.userData.face)), { size: 0.047 * size });
      pieces.push([two.solid, full], [two.loose, holed], [two.bands, new THREE.MeshStandardMaterial({ color: '#c0476b', roughness: 0.7 }), 'h_hair_bands']);
    }
  } else {
    const rows = kind === 'cornrows';
    const surface = headSurface(points, index, centre, noEar, Boolean(body.geometry.userData.face));
    const grows = body.geometry.userData.scalp ? growsWithin(points, body.geometry.userData.scalp, centre) : growsAt(points, at, index, centre);
    const geometry = (rows ? cornrows : boxBraids)(surface, grows, { floor: shouldersUnder(points, centre), ...(kind === 'locs' ? { radius: 0.0056, length: 0.15, round: true } : {}) });
    const [p, q] = [new THREE.Vector3(), new THREE.Vector3()];
    const parting = rows ? rowParting : boxParting;
    partings = (px, areas) => paintPartings(px, areas, SIZE, at, index, (i, j, k, a, b, c) => {
      p.set(0, 0, 0);
      [[i, a], [j, b], [k, c]].forEach(([n, w]) => p.addScaledVector(q.fromArray(points, n * 3), w));
      return parting(p.sub(centre).normalize());
    });
    partings.at = (spot) => parting(spot.sub(centre).normalize());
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

/** Whether hair grows at a spot of the head: whether the vertex nearest to it does. */
function growsAt(points, at, index, centre) {
  const near = new Map();
  const key = (x, y, z) => `${x},${y},${z}`;
  const cell = (p) => [p.x, p.y, p.z].map((c) => Math.floor(c / 0.012));
  const p = new THREE.Vector3();
  for (const i of new Set(index)) {
    p.fromArray(points, i * 3);
    if (p.distanceTo(centre) > 0.2 || at[i * 2] > 0.66 || at[i * 2 + 1] > 0.55) continue;
    const k = key(...cell(p));
    if (!near.has(k)) near.set(k, []);
    near.get(k).push(i);
  }
  return (spot) => {
    const [x, y, z] = cell(spot);
    let best = Infinity;
    let hair = false;
    for (let a = -1; a <= 1; a += 1) for (let b = -1; b <= 1; b += 1) for (let c = -1; c <= 1; c += 1) {
      for (const i of near.get(key(x + a, y + b, z + c)) || []) {
        const d = p.fromArray(points, i * 3).distanceToSquared(spot);
        if (d < best) { best = d; hair = isScalp(at[i * 2], at[i * 2 + 1]); }
      }
    }
    return hair;
  };
}

/** The same, on a body that says how far inside the hairline each vertex is. */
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
export function wearOnBody(model, kind, areas, { over, aid }) {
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
    const uv = spots(body);
    const inSight = areas ? null : new Set(body.geometry.index.array);
    const arm = [];
    for (let i = 0; i < main.length; i += 1) {
      if (main[i] !== 'LeftArm' && main[i] !== 'LeftForeArm') continue;
      const bare = areas ? areas[Math.floor(uv[i * 2 + 1] * SIZE) * SIZE + Math.floor(uv[i * 2] * SIZE)] === AREA.skin : inSight.has(i);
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

function draw(image, size = SIZE, smooth = true) {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.imageSmoothingEnabled = smooth;
  ctx.drawImage(image, 0, 0, size, size);
  return { canvas, ctx };
}

// By the colours of its palette: a browser hands back pixels, not numbers.
const AREA_OF = { 0x3c3c3c: 0, 0xf0b48c: 1, 0x3c8cff: 2, 0x3cc85a: 3, 0xfa3cc8: 4 };
export function readAreas(image) {
  const { ctx } = draw(image, SIZE, false);
  const { data } = ctx.getImageData(0, 0, SIZE, SIZE);
  return Uint8Array.from({ length: SIZE * SIZE }, (_, i) => AREA_OF[(data[i * 4] << 16) | (data[i * 4 + 1] << 8) | data[i * 4 + 2]] || 0);
}

/** The folds of cropped trousers were left showing through long ones: they are in this picture. */
function layRelief(meshes, body, layers) {
  const { canvas, ctx } = draw(body.material.normalMap.image);
  const picture = ctx.getImageData(0, 0, SIZE, SIZE);
  for (const [worn, map] of layers) {
    const theirs = map && draw(map.image).ctx.getImageData(0, 0, SIZE, SIZE).data;
    for (let i = 0; i < worn.length; i += 1) {
      if (!worn[i]) continue;
      for (let c = 0; c < 3; c += 1) picture.data[i * 4 + c] = theirs ? theirs[i * 4 + c] : [128, 128, 255][c];
    }
  }
  ctx.putImageData(picture, 0, 0);
  const texture = body.material.normalMap.clone();
  texture.source = new THREE.Source(canvas);
  texture.needsUpdate = true;
  const { material } = body;
  for (const mesh of meshes) if (mesh.material === material) mesh.material.normalMap = texture;
}

/**
 * The pictures of a built character, ready to be painted again and again from
 * the original.
 * @param {{areas: Uint8Array, face?: THREE.Object3D, scalp?: {model: THREE.Object3D, areas: Uint8Array}, shaded?: boolean, partings?: Function, clothes?: {part: string, model: THREE.Object3D, areas: Uint8Array}[], legs?: boolean}} from
 * @returns {(colors: object) => void}
 */
export function preparePaint(model, { areas, person, face, scalp, shaded, partings, clothes = [], legs }) {
  const { meshes, body } = parts(model);
  const sheets = [];
  const pictureOf = (other) => draw(parts(other).body.material.map.image).ctx.getImageData(0, 0, SIZE, SIZE).data;
  const theirs = face && pictureOf(face);
  const whole = person && pictureOf(person);
  const marks = Uint8Array.from(areas);
  const add = (users, map, marked) => {
    const { canvas, ctx } = draw(map.image);
    const texture = map.clone();
    texture.source = new THREE.Source(canvas);
    for (const material of new Set(users.map((m) => m.material))) {
      const own = material.clone();
      own.map = texture;
      // Skin this glossy lit up the scalp between braids like a bald spot.
      if (partings && marked === marks) own.roughness = Math.max(own.roughness, 0.72);
      users.filter((m) => m.material === material).forEach((m) => { m.material = own; });
    }
    sheets.push({ ctx, texture, original: ctx.getImageData(0, 0, SIZE, SIZE), marks: marked });
  };
  add(meshes.filter((m) => !isHair(m) && m.material.map && (m.material.map === body.material.map || m.material.name === body.material.name)), body.material.map, marks);
  const skin = sheets[0].original.data;
  if (whole) mixFaces(skin, whole, marks, SIZE, 1);
  const relief = [];
  for (const { part, model: other, areas: theirAreas } of clothes) {
    relief.push([wearPart(skin, marks, { px: pictureOf(other), areas: theirAreas }, part, SIZE), parts(other).body.material.normalMap]);
  }
  if (legs) relief.push([bareLegs(skin, marks, SIZE), null]);
  if (relief.length && body.material.normalMap) layRelief(meshes, body, relief);
  if (scalp) swapScalp(skin, marks, pictureOf(scalp.model), scalp.areas, SIZE);
  if (shaded) shadeScalp(skin, marks, SIZE);
  partings?.(skin, marks);
  meshes.filter(isHair).forEach((m) => add([m], m.material.map, new Uint8Array(SIZE * SIZE).fill(4)));
  // The toe of a shoe is drawn against the shirt and the skin, and took their colour.
  const main = mainBones(body);
  const drawn = (bone) => clothSpots({ index: body.geometry.index.array, uv: spots(body), takes: (i) => bone.test(main[i]), spot: () => [0, 0, 0, 0, 0], around: 1 }, SIZE).at;
  for (const k of drawn(/Foot/)) if (marks[k] === AREA.shirt) marks[k] = 0;
  for (const k of drawn(/Toe/)) marks[k] = 0;
  const findCloth = shirtSpots(model);
  let cloth = null;
  const findSkin = skinSpots(model);
  let bare = null;
  return ({ faceMix = 0, age, print, printColor, signs, beard, ...colors }) => {
    for (const { ctx, texture, original, marks: marked } of sheets) {
      const picture = new ImageData(new Uint8ClampedArray(original.data), SIZE, SIZE);
      if (theirs && marked === marks) mixFaces(picture.data, theirs, marked, SIZE, faceMix);
      if (marked === marks) ageFace(picture.data, marked, SIZE, age);
      tintAreas(picture.data, marked, SIZE, colors);
      if (marked === marks) {
        layMarks(picture.data, marked, SIZE, signs, () => { bare ||= findSkin(); return bare; });
        if (beard && canHaveBeard(age)) layBeard(picture.data, marked, SIZE, beard, colors.hair ? hexToRgb(colors.hair) : undefined);
      }
      if (print && marked === marks) layPrint(picture.data, marked, AREA.shirt, cloth ||= findCloth(), print, printColor ? hexToRgb(printColor) : undefined);
      ctx.putImageData(picture, 0, 0);
      texture.needsUpdate = true;
    }
  };
}

/** Where on the body each spot of the picture is, for a mark to cross its seams unbroken. Measured before any pose. */
function skinSpots(model) {
  const { body } = parts(model);
  const points = cloudOf(body);
  const main = mainBones(body);
  const index = body.geometry.index.array;
  const uv = spots(body);
  return () => clothSpots({
    index, uv, around: Infinity, takes: () => true,
    spot: (i) => [points[i * 3], points[i * 3 + 1], points[i * 3 + 2], /Hand|Finger|Foot|Toe/.test(main[i]) ? 1 : 0, 0],
  }, SIZE);
}

/** Where the shirt of this body is, for a print to be laid on it. Measured now, before any pose; worked out when first needed. */
function shirtSpots(model) {
  const { body } = parts(model);
  const points = cloudOf(body);
  const main = mainBones(body);
  const { LeftArm: arm, Spine2: chest, Neck: neck } = jointsOf(body).at;
  const index = body.geometry.index.array;
  const span = arm.x * 0.52;
  const high = chest.y + (neck.y - chest.y) * 0.32;
  const round = 0.15;
  return () => clothSpots({
    index, uv: spots(body), around: Math.PI * 2 * round,
    takes: (i) => /^(Hips|Spine|Neck|Left(Shoulder|Arm|ForeArm)|Right(Shoulder|Arm|ForeArm))/.test(main[i]),
    // Along a sleeve the stripes go around the arm.
    sleeve: (a, b, c) => Math.abs(points[a * 3] + points[b * 3] + points[c * 3]) / 3 > arm.x * 1.04,
    spot: (i, sleeve) => {
      const [x, y, z] = [points[i * 3], points[i * 3 + 1], points[i * 3 + 2]];
      const on = sleeve ? [Math.atan2(y - arm.y, z - arm.z) * 0.06, Math.abs(x)] : [Math.atan2(x, z - chest.z) * round, y];
      return [...on, x / span, (y - high) / span, !sleeve && z > chest.z ? 1 : 0];
    },
  }, SIZE);
}

/**
 * Puts a whole look together. `load(url)` gives a model of its own each time.
 * @returns {Promise<{gltf: object, setMix: (n: number) => void, paint: (colors: object) => void}>}
 */
export async function buildLook(look, { load, loadImage }) {
  if (look.body === 'measured') return (await import('./humanBuild')).buildHuman(look, { load, loadImage });
  // Under a veil or a turban there is no room for another hair.
  const plan = hairPlan(look.headwear ? { ...look, hairStyle: 'bald' } : look);
  const model = (id) => (id ? load((faceById(id) || hairHeadById(id) || baseById(id)).model) : null);
  const areasOf = (id) => (id ? loadImage((hairHeadById(id) || baseById(id)).areas).then(readAreas) : null);
  const { top, bottom, skirt, calves } = clothesPlan(look);
  const [gltf, areas, face, wig, bare, bareAreas, topOf, topAreas, bottomOf, bottomAreas, calvesOf, who] = await Promise.all([
    model(look.base), areasOf(look.base), model(look.face), model(plan.wig), model(plan.scalp), areasOf(plan.scalp),
    model(top), areasOf(top), model(bottom), areasOf(bottom), model(calves), model(look.person),
  ]);
  for (const g of [gltf, face, wig, bare, bottomOf, calvesOf, who]) g?.scene.updateMatrixWorld(true);
  const { scene } = gltf;
  if (bare) prepareHead(scene, bare.scene, 'scalp')(1);
  if (bottomOf) prepareHead(scene, bottomOf.scene, 'legs')(1);
  if (calvesOf) prepareHead(scene, calvesOf.scene, 'calves')(1);
  if (who) prepareHead(scene, who.scene)(1);
  const mixFace = face ? prepareHead(scene, face.scene) : () => {};
  mixFace(look.faceMix);
  // Before the hair and the accessories, which are measured on the head they go on.
  const old = parts(scene).bones.Head.matrixWorld.clone();
  const shape = isChanged(look) ? reshape(scene, look) : null;
  const setMix = shape && face ? (mix) => { mixFace(mix); shape.again(); } : mixFace;
  if (!plan.keep) parts(scene).hair?.removeFromParent();
  if (wig) wearHair(scene, wig.scene, old, shape?.head);
  const partings = plan.made ? growHair(scene, plan.made) : null;
  const dye = wearGarments(scene, { skirt, over: look.over, seated: look.aid === 'wheelchair' });
  const paintSkin = preparePaint(scene, {
    areas, person: who?.scene, face: face?.scene, scalp: bare && { model: bare.scene, areas: bareAreas }, shaded: ['afro', 'coils', 'puffs'].includes(plan.made), partings,
    clothes: [topOf && { part: 'top', model: topOf.scene, areas: topAreas }, bottomOf && { part: 'bottom', model: bottomOf.scene, areas: bottomAreas }].filter(Boolean),
    legs: Boolean(skirt),
  });
  const dyeHead = wearOnHead(scene, look.headwear);
  const paint = (colors) => { paintSkin(colors); dye(colors); dyeHead(colors); };
  paint(look);
  turnEye(scene, look.gaze);
  for (const kind of look.accessories) if (BODY_ACCESSORIES.includes(kind)) wearOnBody(scene, kind, topAreas || areas, look); else wearAccessory(scene, kind);
  replaceLimb(scene, look.limb, look.limb === 'leg' ? bottomAreas || areas : topAreas || areas);
  const dyeAid = giveAid(scene, look);
  dyeAid(look);
  return { gltf, setMix, paint: (colors) => { paint(colors); dyeAid(colors); } };
}

const FABRIC = { trousers: '#39455e', over: '#e09a2f', lab: '#f4f5f6', button: '#6f757e', head: '#3f8f5f' };

/** The bones of a body by name: their number in its skeleton, and where they are. */
function jointsOf(body) {
  const joints = { index: {}, at: {} };
  body.skeleton.bones.forEach((b, i) => { joints.index[b.name] = i; joints.at[b.name] = b.getWorldPosition(new THREE.Vector3()); });
  if (body.name.startsWith('human_') || body.userData.seen) {
    // This rig's last joint of the spine is by the armpits; clothes were cut for
    // one a hand's width lower.
    const { at } = joints;
    const k = (at.LeftHand.x - at.LeftArm.x) / 0.49;
    at.Spine2.y = at.LeftArm.y - 0.205 * k;
    at.Spine1.y = Math.min(at.Spine1.y, (at.Spine.y + at.Spine2.y) / 2);
  }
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
    const surface = headSurface(points, index, centre, (i) => (!onHead(i) && main[i] !== 'Neck') || isEar(at[i * 2], at[i * 2 + 1]), Boolean(body.geometry.userData.face));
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
  const surface = headSurface(points, index, centre, (i) => !onHead(i) || isEar(at[i * 2], at[i * 2 + 1]), Boolean(body.geometry.userData.face));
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
  const lower = (i) => (!seen || seen[i]) && /^(Hips|Spine|LeftUpLeg|RightUpLeg|LeftLeg|RightLeg)$/.test(main[i]);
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
    const dense = seen ? betweenVertices(points, body.geometry.index.array, lower, [at.LeftUpLeg.y - 0.1, waist + 0.03]) : null;
    dress(skirtOf(dense ? dense.points : points, dense ? dense.take : lower, joints, { from: waist, to: skirt === 'skirt' ? short : at.LeftFoot.y + 0.02, flare: skirt === 'skirt' && !seated ? 0.2 : 0.1 }), 'skirt');
  }
  if (over) {
    slim(model, at);
    // Seated, a long tail would go through the seat.
    const end = over === 'labcoat' && !seated ? at.LeftLeg.y + 0.1 : at.LeftUpLeg.y - 0.02;
    const under = underCoat(model);
    const { cloth, buttons } = coatOf(under, under === body ? points : cloudOf(under), under === body ? main : mainBones(under), joints, { kind: over, end, room: skirt ? 0.03 : 0, below: under === body ? 0.05 : 0.12 });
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
export function replaceLimb(model, limb, areas) {
  if (!limb) return;
  model.updateMatrixWorld(true);
  const { body, bones } = parts(model);
  const index = body.geometry.index.array;
  const points = cloudOf(body);
  const y = (f) => (points[index[f] * 3 + 1] + points[index[f + 1] * 3 + 1] + points[index[f + 2] * 3 + 1]) / 3;
  const main = mainBones(body);
  const at = spots(body);
  // Where clothes are pieces of their own, all that is left of the body is skin.
  const areaOf = (i) => (areas ? areas[Math.floor(at[i * 2 + 1] * SIZE) * SIZE + Math.floor(at[i * 2] * SIZE)] : AREA.skin);
  const keep = [];
  if (limb === 'leg') {
    const { RightLeg: knee, RightFoot: foot } = jointsOf(body).at;
    const from = knee.y - 0.13 * (knee.y - foot.y);
    let r = 0;
    for (let i = 0; i < main.length; i += 1) if (main[i] === 'RightLeg' && Math.abs(points[i * 3 + 1] - from) < 0.012) r = Math.max(r, Math.hypot(points[i * 3] - knee.x, points[i * 3 + 2] - knee.z));
    for (let f = 0; f < index.length; f += 3) {
      const calf = /^Right(Leg|Foot)$/.test(main[index[f]]) && y(f) < from && (y(f) > foot.y + 0.06 || areaOf(index[f]) !== 0);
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
    const bare = areaOf(i) === AREA.skin;
    (/^Left(ForeArm|Hand|Finger)/.test(main[i]) && points[i * 3] > from && bare ? made : keep).push(i, index[f + 1], index[f + 2]);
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

/** The character as a file, like one that was picked from the computer. */
export async function lookToFile(look, tools, name) {
  const [{ GLTFExporter }, { gltf }] = await Promise.all([
    import('three/examples/jsm/exporters/GLTFExporter.js'),
    // Built again, not taken from the screen: there it is mid-pose, mouth open.
    buildLook(look, tools),
  ]);
  // Lists this file works by, such as where each spot of the face is on another
  // head: written out as text, they were two thirds of the file.
  gltf.scene.traverse((node) => { if (node.isMesh) { node.userData = {}; node.geometry.userData = {}; } });
  const data = await new GLTFExporter().parseAsync(gltf.scene, { binary: true, onlyVisible: false });
  return new File([data], `${name}.glb`, { type: 'model/gltf-binary' });
}
