// Brows, smile and wide eyes for a face that came with only the sounds and a
// blink, as Avaturn's do, the default character among them.
//
// Nothing here knows the face beforehand: the blink says where the eyes are,
// the "oo" where the corners of the mouth are, since they are what it draws in
// most. The rest is measured from the distance between the eyes.
import * as THREE from 'three';
import { faceFrame } from './syntheticJaw';

const NAMES = ['mouthSmile', 'mouthFrown', 'browInnerUp', 'browOuterUp', 'browDown', 'eyeWide', 'eyeSquint'];
const SIDES = ['Left', 'Right'];
const V = () => new THREE.Vector3();
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const bell = (x, y, sx, sy) => Math.exp(-0.5 * ((x / sx) ** 2 + (y / sy) ** 2));

function addShapes(mesh, shapes) {
  const { geometry } = mesh;
  // Two characters from the same file share the geometry, not the mesh.
  if (!geometry.userData.moods) {
    geometry.userData = { ...geometry.userData, moods: Object.keys(shapes) };
    for (const [name, values] of Object.entries(shapes)) {
      const attribute = new THREE.BufferAttribute(values, 3);
      attribute.name = name;
      geometry.morphAttributes.position.push(attribute);
      for (const other of ['normal', 'color']) {
        geometry.morphAttributes[other]?.push(new THREE.BufferAttribute(new Float32Array(values.length), 3));
      }
    }
  }
  for (const name of geometry.userData.moods) {
    mesh.morphTargetDictionary[name] = mesh.morphTargetInfluences.length;
    mesh.morphTargetInfluences.push(0);
  }
}

/** Middle of what a shape moves, each point by how far `size` says it went. */
function centreOf(moves, points, size, keep = () => true) {
  let most = 0;
  moves.forEach((m, i) => { if (keep(points[i])) most = Math.max(most, size(m)); });
  if (!(most > 0)) return null;
  const sum = V();
  let whole = 0;
  moves.forEach((m, i) => {
    const w = keep(points[i]) ? size(m) : 0;
    if (w < most * 0.6) return;
    sum.addScaledVector(points[i], w);
    whole += w;
  });
  return sum.divideScalar(whole);
}

/** Adds the shapes, once per face; does nothing to a face that has its own or lacks what to measure by. */
export function injectMood(model, boneMapper) {
  const speaking = [];
  model.traverse((mesh) => {
    const names = mesh.isSkinnedMesh && mesh.morphTargetDictionary;
    if (names && 'eyeBlinkLeft' in names && 'eyeBlinkRight' in names) speaking.push(mesh);
  });
  const face = speaking.find((m) => 'viseme_U' in m.morphTargetDictionary);
  if (!face || speaking.some((m) => 'mouthSmileLeft' in m.morphTargetDictionary || !m.geometry.morphTargetsRelative)) return false;
  model.updateMatrixWorld(true);
  const frame = faceFrame(model, boneMapper);

  // The skin of a head follows one bone, so one linear step takes any of its
  // moves from the file's own space to the character's and back.
  const read = (mesh) => {
    const { position } = mesh.geometry.attributes;
    const world = (i, extra) => {
      const p = V().fromBufferAttribute(position, i).add(extra);
      return mesh.applyBoneTransform(i, p).applyMatrix4(mesh.matrixWorld);
    };
    const head = mesh.geometry.morphAttributes.position[mesh.morphTargetDictionary.eyeBlinkLeft];
    let moved = 0;
    let most = 0;
    for (let i = 0; i < position.count; i += 1) { const d = V().fromBufferAttribute(head, i).lengthSq(); if (d > most) { most = d; moved = i; } }
    const o = world(moved, V());
    const unit = Math.sqrt(most) || 1;
    const axes = [0, 1, 2].map((c) => world(moved, V().setComponent(c, unit)).sub(o).divideScalar(unit));
    const out = new THREE.Matrix3().set(...[0, 1, 2].flatMap((r) => axes.map((a) => a.getComponent(r))));
    const toFace = new THREE.Matrix3().set(...frame.left.toArray(), ...frame.up.toArray(), ...frame.forward.toArray()).multiply(out);
    const points = Array.from({ length: position.count }, (_, i) => {
      const p = world(i, V());
      return new THREE.Vector3(p.dot(frame.left), p.dot(frame.up), p.dot(frame.forward));
    });
    const shape = (name) => {
      const a = mesh.geometry.morphAttributes.position[mesh.morphTargetDictionary[name]];
      return Array.from({ length: a.count }, (_, i) => V().fromBufferAttribute(a, i));
    };
    return { points, shape, toFace, back: toFace.clone().invert() };
  };

  const main = read(face);
  const length = (m) => m.length();
  const eyes = SIDES.map((s) => centreOf(main.shape(`eyeBlink${s}`), main.points, length));
  if (!eyes[0] || !eyes[1]) return false;
  const middle = (eyes[0].x + eyes[1].x) / 2;
  const D = Math.abs(eyes[0].x - eyes[1].x);
  if (!(D > 0)) return false;
  const pucker = main.shape('viseme_U').map((m) => m.applyMatrix3(main.toFace));
  const corners = [1, -1].map((s) => centreOf(pucker, main.points, (m) => Math.max(0, -s * m.x), (p) => s * (p.x - middle) > 0.12 * D && p.y < eyes[0].y - 0.5 * D));
  if (!corners[0] || !corners[1]) return false;

  for (const mesh of speaking) {
    const { points, shape, back } = mesh === face ? main : read(mesh);
    const shapes = {};
    SIDES.forEach((side, n) => {
      const s = n ? -1 : 1;
      const eye = eyes[n];
      const corner = corners[n];
      const blink = shape(`eyeBlink${side}`);
      const fields = {
        // The whole mouth widens and curves, a little more the further from its
        // middle. Lifted by the corners alone it was a "V", a grin of malice.
        mouthSmile: (x, y) => {
          const out = Math.max(0, x) / (s * (corner.x - middle));
          const past = Math.exp(-(Math.max(0, out - 1) ** 2) / 0.18);
          const near = bell(0, y - corner.y, 1, 0.26 * D);
          const cheek = bell(x - s * (corner.x - middle) - 0.14 * D, y - corner.y - 0.42 * D, 0.28 * D, 0.2 * D);
          const lift = Math.min(1, out) ** 2 * past * near;
          return [0.18 * Math.min(1, out) * past * near, 0.19 * lift + 0.09 * cheek, -0.08 * lift + 0.07 * cheek];
        },
        mouthFrown: (x, y) => {
          const pull = bell(x - s * (corner.x - middle), y - corner.y, 0.2 * D, 0.16 * D) * smooth(0.02 * D, 0.3 * D, x);
          return [0.01 * pull, -0.14 * pull, 0];
        },
        browInnerUp: (x, y) => [0, 0.17 * bell(x - 0.2 * D, y - eye.y - 0.42 * D, 0.2 * D, 0.2 * D), 0],
        browOuterUp: (x, y) => [0, 0.15 * bell(x - 0.68 * D, y - eye.y - 0.42 * D, 0.3 * D, 0.2 * D), 0],
        browDown: (x, y) => { const w = bell(x - 0.24 * D, y - eye.y - 0.4 * D, 0.24 * D, 0.16 * D); return [-0.05 * w, -0.13 * w, 0.02 * w]; },
      };
      for (const name of NAMES) {
        const out = new Float32Array(points.length * 3);
        const share = { eyeWide: -0.3, eyeSquint: 0.3 }[name];
        points.forEach((p, i) => {
          if (share) { blink[i].multiplyScalar(share).toArray(out, i * 3); blink[i].multiplyScalar(1 / share); return; }
          if (mesh !== face || p.z < eye.z - 0.55 * D) return;
          const x = s * (p.x - middle);
          if (x < -0.15 * D) return;
          const [a, b, c] = fields[name](x, p.y);
          // Above the lid only: a brow does not take the eye with it. And half
          // from each side on the line where they meet.
          const w = D * smooth(-0.15 * D, 0.15 * D, x) * (name.startsWith('brow') ? smooth(eye.y + 0.12 * D, eye.y + 0.32 * D, p.y) : 1);
          V().set(s * a * w, b * w, c * w).applyMatrix3(back).toArray(out, i * 3);
        });
        shapes[name + side] = out;
      }
    });
    addShapes(mesh, shapes);
  }
  return true;
}
