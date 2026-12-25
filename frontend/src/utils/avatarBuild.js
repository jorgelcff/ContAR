import * as THREE from 'three';
import { baseById, faceShare, mixFaces, sameSpots, tintAreas } from './avatarMaker';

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
 * Works out, for the face, eyes and teeth, where each vertex would be with all
 * of the other's face. Both models must still be in the pose they came in.
 * @returns {(mix: number) => void}  sets how much, 0 to 1
 */
export function prepareFace(model, other) {
  const mine = parts(model);
  const theirs = parts(other);
  const head = mine.bones.Head;
  const jobs = [];
  for (const mesh of mine.meshes) {
    const twin = !isHair(mesh) && theirs.meshes.find((m) => m.name === mesh.name);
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
      const share = isBody(mesh) ? faceShare(at[i * 2], at[i * 2 + 1]) : 1;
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

/** Takes the hair off one head and fits another's, hung from the head bone. */
export function wearHair(model, other) {
  const mine = parts(model);
  const theirs = parts(other);
  if (!theirs.hair || !mine.bones.Head) return;
  mine.hair?.removeFromParent();
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(fromHead(theirs.hair, theirs.bones.Head), 3));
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

/** Glasses or ear defenders, measured on this head and moving with it. */
export function wearAccessory(model, kind) {
  const { meshes, bones } = parts(model);
  if (!bones.Head || !bones.LeftEye || !bones.RightEye || kind === 'none') return;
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
  } else {
    // Over the hair, whatever the hair: as wide and as tall as this head is.
    const box = { side: 0, top: 0 };
    const v = new THREE.Vector3();
    for (const mesh of meshes.filter((m) => isHair(m) || isBody(m))) {
      for (let i = 0; i < mesh.geometry.attributes.position.count; i += 1) {
        mesh.getVertexPosition(i, v).applyMatrix4(mesh.matrixWorld).sub(mid);
        if (v.z < -0.13 || v.z > -0.05) continue;
        if (Math.abs(v.y) < 0.03) box.side = Math.max(box.side, Math.abs(v.x));
        if (Math.abs(v.x) < 0.05) box.top = Math.max(box.top, v.y);
      }
    }
    const cup = new THREE.MeshStandardMaterial({ color: '#2f6fb0', roughness: 0.55 });
    const pad = new THREE.MeshStandardMaterial({ color: '#23262e', roughness: 0.9 });
    const z = -0.085;
    const half = box.side + 0.008;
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
 * @returns {(colors: object) => void}
 */
export function preparePaint(model, areas, otherFace) {
  const { meshes, body, hair } = parts(model);
  const sheets = [];
  const theirs = otherFace && draw(parts(otherFace).body.material.map.image).ctx.getImageData(0, 0, SIZE, SIZE).data;
  const add = (users, map, marks) => {
    const { canvas, ctx } = draw(map.image);
    const texture = map.clone();
    texture.source = new THREE.Source(canvas);
    for (const material of new Set(users.map((m) => m.material))) {
      const own = material.clone();
      own.map = texture;
      users.filter((m) => m.material === material).forEach((m) => { m.material = own; });
    }
    sheets.push({ ctx, texture, original: ctx.getImageData(0, 0, SIZE, SIZE), marks });
  };
  add(meshes.filter((m) => m.material.map === body.material.map || m.material.name === body.material.name), body.material.map, areas);
  if (hair) add([hair], hair.material.map, new Uint8Array(SIZE * SIZE).fill(4));
  return ({ faceMix = 0, ...colors }) => {
    for (const { ctx, texture, original, marks } of sheets) {
      const picture = new ImageData(new Uint8ClampedArray(original.data), SIZE, SIZE);
      if (theirs && marks === areas) mixFaces(picture.data, theirs, marks, SIZE, faceMix);
      tintAreas(picture.data, marks, SIZE, colors);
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
  const base = baseById(look.base);
  const [gltf, areas, face, hair] = await Promise.all([
    load(base.model),
    loadImage(base.areas).then(readAreas),
    look.face ? load(baseById(look.face).model) : null,
    look.hairFrom ? load(baseById(look.hairFrom).model) : null,
  ]);
  for (const g of [gltf, face, hair]) g?.scene.updateMatrixWorld(true);
  const setMix = face ? prepareFace(gltf.scene, face.scene) : () => {};
  if (hair) wearHair(gltf.scene, hair.scene);
  const paint = preparePaint(gltf.scene, areas, face?.scene);
  setMix(look.faceMix);
  paint(look);
  wearAccessory(gltf.scene, look.accessory);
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
