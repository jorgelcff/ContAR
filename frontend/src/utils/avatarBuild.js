import * as THREE from 'three';
import {
  ageFace, baseById, faceShare, hairPlan, isEar, isScalp, mixFaces, sameSpots, paintPartings, scalpShare, shadeScalp, swapScalp, tintAreas,
} from './avatarMaker';
import {
  boxBraids, boxParting, coilyHair, cornrows, drawBraid, drawCoils, headSurface, rowParting, scalpPatch, shouldersUnder,
} from './hairShapes';
import { isChanged, reshape } from './bodyShapes';

/** The 3D side of utils/avatarMaker.js: builds what a look describes. */

const isHair = (mesh) => /wig/i.test(mesh.name);
const isBody = (mesh) => /H_DDS/i.test(mesh.name);

function parts(model) {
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

/**
 * Works out where each vertex would be with all of the other's face (eyes and
 * teeth too) or, for `part` 'scalp', the top of its head. Both models must still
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
    const target = fromHead(twin, theirs.bones.Head);
    const match = sameSpots(at, spots(twin), { from: fromHead(mesh, head), to: target });
    const { skinIndex, skinWeight } = mesh.geometry.attributes;
    mesh.geometry.setAttribute('position', plain(mesh.geometry.attributes.position));
    const position = mesh.geometry.attributes.position;
    const rest = position.array.slice();
    const moves = [];
    const bone = new THREE.Matrix4();
    const blend = new THREE.Matrix4();
    const goal = new THREE.Vector3();
    for (let i = 0; i < position.count; i += 1) {
      const share = isBody(mesh) ? (part === 'face' ? faceShare : scalpShare)(at[i * 2], at[i * 2 + 1]) : 1;
      if (match[i] < 0 || share <= 0) continue;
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
      goal.fromArray(target, match[i] * 3).applyMatrix4(head.matrixWorld)
        .applyMatrix4(blend.invert()).applyMatrix4(bone.copy(mesh.bindMatrix).invert());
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
function headCloud(model) {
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
  return { body, head, points, mid };
}

/**
 * Grows one of ContAR's own hairs (utils/hairShapes.js) out of this scalp.
 * @returns {((px: Uint8ClampedArray, areas: Uint8Array) => void) | null}  draws
 *   the partings it needs on the skin
 */
export function growHair(model, kind) {
  const { body, head, points, mid } = headCloud(model);
  const centre = mid.clone().add(new THREE.Vector3(0, 0.025, -0.085));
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
  if (kind === 'coils' || kind === 'afro') {
    const patch = scalpPatch(points, at, index, isScalp);
    const { solid, loose } = coilyHair(patch, centre, kind === 'afro' ? { depth: 0.075, layers: 6 } : { depth: 0.014, layers: 3 });
    pieces.push([solid, new THREE.MeshStandardMaterial({ map: drawn(drawCoils(SIZE, false)), roughness: 0.95 })]);
    pieces.push([loose, new THREE.MeshStandardMaterial({ map: drawn(drawCoils(SIZE, true)), roughness: 0.95, alphaTest: 0.5, side: THREE.DoubleSide })]);
  } else {
    const rows = kind === 'cornrows';
    const surface = headSurface(points, index, centre, (i) => isEar(at[i * 2], at[i * 2 + 1])
      // The shoulders neither: they pushed the last braids outward.
      || points[i * 3 + 1] < centre.y - 0.15);
    const grows = growsAt(points, at, index, centre);
    const geometry = (rows ? cornrows : boxBraids)(surface, grows, { floor: shouldersUnder(points, centre) });
    const [p, q] = [new THREE.Vector3(), new THREE.Vector3()];
    const parting = rows ? rowParting : boxParting;
    partings = (px, areas) => paintPartings(px, areas, SIZE, at, index, (i, j, k, a, b, c) => {
      p.set(0, 0, 0);
      [[i, a], [j, b], [k, c]].forEach(([n, w]) => p.addScaledVector(q.fromArray(points, n * 3), w));
      return parting(p.sub(centre).normalize());
    });
    pieces.push([geometry, new THREE.MeshStandardMaterial({ map: drawn(drawBraid(256)), roughness: 0.75 })]);
  }
  pieces.forEach(([geometry, material], i) => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = `h_wig_made_${i}`;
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
  if (kind === 'glasses') {
    const frame = new THREE.MeshStandardMaterial({ color: '#1b1b1f', roughness: 0.45 });
    const lens = 0.024;
    const x = apart + 0.002;
    const temple = x + lens + 0.012;
    for (const side of [-1, 1]) {
      put(new THREE.TorusGeometry(lens, 0.0018, 8, 32), frame, side * x, 0, 0.032);
      put(new THREE.BoxGeometry(0.013, 0.004, 0.003), frame, side * (x + lens + 0.006), 0.004, 0.031);
      put(new THREE.BoxGeometry(0.0025, 0.004, 0.11), frame, side * temple, 0.004, -0.023);
    }
    put(new THREE.BoxGeometry(2 * (x - lens) + 0.003, 0.003, 0.003), frame, 0, 0.005, 0.033);
  } else if (kind === 'hearing') {
    // Behind each ear, found by where the ears are drawn in the picture.
    const { body, points } = headCloud(model);
    const at = spots(body);
    const shell = new THREE.MeshStandardMaterial({ color: '#2f6fb0', roughness: 0.4 });
    const clear = new THREE.MeshStandardMaterial({ color: '#d9dde3', roughness: 0.3 });
    const p = new THREE.Vector3();
    for (const side of [-1, 1]) {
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
      group.add(new THREE.Mesh(new THREE.TubeGeometry(along([[1.02, 0.3], [1.04, 0.62, 0.003], [0.8, 0.92, 0.008], [0.5, 0.78, 0.006]]), 20, 0.0014, 8), clear));
      group.add(new THREE.Mesh(new THREE.SphereGeometry(0.0042, 12, 10), clear));
      group.children.at(-1).position.set(x + side * 0.005, ear.min.y + high * 0.48, ear.min.z + deep * 0.74);
    }
  } else {
    // Over the hair, whatever the hair: as wide and as tall as this head is.
    const box = { side: 0, skin: 0, top: 0 };
    const v = new THREE.Vector3();
    for (const mesh of meshes.filter((m) => isHair(m) || isBody(m))) {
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

/**
 * The pictures of a built character, ready to be painted again and again from
 * the original.
 * @param {{areas: Uint8Array, face?: THREE.Object3D, scalp?: {model: THREE.Object3D, areas: Uint8Array}, shaded?: boolean, partings?: Function}} from
 * @returns {(colors: object) => void}
 */
export function preparePaint(model, { areas, face, scalp, shaded, partings }) {
  const { meshes, body } = parts(model);
  const sheets = [];
  const pictureOf = (other) => draw(parts(other).body.material.map.image).ctx.getImageData(0, 0, SIZE, SIZE).data;
  const theirs = face && pictureOf(face);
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
  if (scalp) swapScalp(skin, marks, pictureOf(scalp.model), scalp.areas, SIZE);
  if (shaded) shadeScalp(skin, marks, SIZE);
  partings?.(skin, marks);
  meshes.filter(isHair).forEach((m) => add([m], m.material.map, new Uint8Array(SIZE * SIZE).fill(4)));
  return ({ faceMix = 0, age, ...colors }) => {
    for (const { ctx, texture, original, marks: marked } of sheets) {
      const picture = new ImageData(new Uint8ClampedArray(original.data), SIZE, SIZE);
      if (theirs && marked === marks) mixFaces(picture.data, theirs, marked, SIZE, faceMix);
      if (marked === marks) ageFace(picture.data, marked, SIZE, age);
      tintAreas(picture.data, marked, SIZE, colors);
      ctx.putImageData(picture, 0, 0);
      texture.needsUpdate = true;
    }
  };
}

/**
 * Puts a whole look together. `load(url)` gives a model of its own each time.
 * @returns {Promise<{gltf: object, setMix: (n: number) => void, paint: (colors: object) => void}>}
 */
export async function buildLook(look, { load, loadImage }) {
  const plan = hairPlan(look);
  const model = (id) => (id ? load(baseById(id).model) : null);
  const areasOf = (id) => (id ? loadImage(baseById(id).areas).then(readAreas) : null);
  const [gltf, areas, face, wig, bare, bareAreas] = await Promise.all([
    model(look.base), areasOf(look.base), model(look.face), model(plan.wig), model(plan.scalp), areasOf(plan.scalp),
  ]);
  for (const g of [gltf, face, wig, bare]) g?.scene.updateMatrixWorld(true);
  const { scene } = gltf;
  if (bare) prepareHead(scene, bare.scene, 'scalp')(1);
  const mixFace = face ? prepareHead(scene, face.scene) : () => {};
  mixFace(look.faceMix);
  // Before the hair and the accessories, which are measured on the head they go on.
  const old = parts(scene).bones.Head.matrixWorld.clone();
  const shape = isChanged(look) ? reshape(scene, look) : null;
  const setMix = shape && face ? (mix) => { mixFace(mix); shape.again(); } : mixFace;
  if (!plan.keep) parts(scene).hair?.removeFromParent();
  if (wig) wearHair(scene, wig.scene, old, shape?.head);
  const partings = plan.made ? growHair(scene, plan.made) : null;
  const paint = preparePaint(scene, {
    areas, face: face?.scene, scalp: bare && { model: bare.scene, areas: bareAreas }, shaded: plan.made === 'afro' || plan.made === 'coils', partings,
  });
  paint(look);
  for (const kind of look.accessories) wearAccessory(scene, kind);
  return { gltf, setMix, paint };
}

/** The character as a file, like one that was picked from the computer. */
export async function lookToFile(look, tools, name) {
  const [{ GLTFExporter }, { gltf }] = await Promise.all([
    import('three/examples/jsm/exporters/GLTFExporter.js'),
    // Built again, not taken from the screen: there it is mid-pose, mouth open.
    buildLook(look, tools),
  ]);
  const data = await new GLTFExporter().parseAsync(gltf.scene, { binary: true, onlyVisible: false });
  return new File([data], `${name}.glb`, { type: 'model/gltf-binary' });
}
