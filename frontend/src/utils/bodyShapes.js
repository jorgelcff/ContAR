import * as THREE from 'three';

/**
 * Other ages and builds for the VALID characters, which are all one adult body.
 *
 * Each bone gets a new length and girth, and the skin follows by the same
 * weights that make it follow the bones in a pose. The result is written into
 * the rest position of the skeleton, not left as a scale on the bones: every
 * animation of ours drops or fights scales, and a scaled hand would scale what
 * hangs from it.
 *
 * Mouth shapes go through the same change, so a child's mouth opens a child's
 * distance.
 */

export const AGES = ['child', 'teen', 'adult', 'elder'];
export const BUILDS = ['slim', 'medium', 'wide'];

/**
 * Against the adult: `tall` along the bone, `thick` around it. What a growth
 * reference says is stature (WHO, 5 to 19 years) and sitting height; the rest
 * is tuned by eye and is for specialists to correct.
 *
 * `face` is how far toward a child's face, 0 to 1; `lined`, toward an old one.
 */
const AGE = {
  child: { legs: [0.7, 0.71], hips: 0.89, arms: [0.71, 0.72], trunk: [0.73, 0.75], neck: [0.68, 0.7], shoulders: 0.76, head: 0.94, hands: 0.77, feet: 0.78, face: 1 },
  teen: { legs: [0.93, 0.87], arms: [0.92, 0.85], trunk: [0.9, 0.88], neck: [0.92, 0.86], shoulders: 0.9, head: 0.98, hands: 0.94, feet: 0.95, face: 0.4 },
  adult: { legs: [1, 1], arms: [1, 1], trunk: [1, 1], neck: [1, 1], shoulders: 1, head: 1, hands: 1, feet: 1, face: 0 },
  elder: { legs: [0.985, 0.95], arms: [0.99, 0.93], trunk: [0.955, 1.04], neck: [0.93, 0.96], shoulders: 0.97, head: 1, hands: 1, feet: 1, face: 0, lined: 1 },
};
const BUILD = {
  slim: { limbs: 0.87, wide: 0.92, deep: 0.88, neck: 0.93, shoulders: 0.97, belly: -0.15, cheeks: -0.6 },
  medium: { limbs: 1, wide: 1, deep: 1, neck: 1, shoulders: 1, belly: 0, cheeks: 0 },
  wide: { limbs: 1.27, wide: 1.24, deep: 1.26, neck: 1.17, shoulders: 1.07, belly: 1, cheeks: 1 },
};

/** A build by name, or anywhere between them: -1 is slim, 1 is wide. */
function buildOf(build) {
  if (typeof build !== 'number') return BUILD[build] || BUILD.medium;
  const t = Math.min(1, Math.max(-1, build));
  const to = t < 0 ? BUILD.slim : BUILD.wide;
  return Object.fromEntries(Object.entries(BUILD.medium).map(([k, v]) => [k, v + (to[k] - v) * Math.abs(t)]));
}

/** What can be adjusted on a face, each from -1 to 1. */
export const FACE_PARTS = ['eyes', 'eyesApart', 'noseWide', 'noseLong', 'mouthWide', 'lips', 'cheeks', 'jaw', 'chin'];

export const isChanged = ({ age = 'adult', build = 'medium', height = 0, shoulders = 0, tune = {} } = {}) => (
  age !== 'adult' || !['medium', 0].includes(build) || Boolean(height || shoulders) || Object.values(tune).some(Boolean)
);

/** How much a bone and what hangs on it grows along x (side), y (up) and z (front), in the T pose. */
export function growthOf(name, { age = 'adult', build = 'medium', height = 0, shoulders = 0 } = {}) {
  // Taller people are mostly longer in the leg; the head hardly changes.
  const up = (part, k) => [part[0] * (1 + k * height), part[1] * (1 + 0.02 * height)];
  const base = AGE[age] || AGE.adult;
  const a = { ...base, legs: up(base.legs, 0.1), arms: up(base.arms, 0.075), trunk: up(base.trunk, 0.06), neck: up(base.neck, 0.05), shoulders: base.shoulders * (1 + 0.1 * shoulders) };
  const b = buildOf(build);
  if (/^(Head|LeftEye|RightEye)/.test(name)) return [a.head, a.head, a.head];
  if (/^Neck/.test(name)) return [a.neck[1] * b.neck, a.neck[0], a.neck[1] * b.neck];
  if (/Shoulder/.test(name)) return [a.shoulders * b.shoulders, a.trunk[1] * b.neck, a.trunk[1] * b.neck];
  if (/(Left|Right)(Hand|Finger)/.test(name)) { const k = a.hands * (1 + (b.limbs - 1) * 0.2); return [a.hands, k, k]; }
  if (/ForeArm/.test(name)) { const k = a.arms[1] * (1 + (b.limbs - 1) * 0.75); return [a.arms[0], k, k]; }
  if (/Arm/.test(name)) return [a.arms[0], a.arms[1] * b.limbs, a.arms[1] * b.limbs];
  if (/Foot|Toe/.test(name)) return [a.feet * (1 + (b.limbs - 1) * 0.25), a.feet, a.feet];
  if (/UpLeg/.test(name)) return [a.legs[1] * b.limbs, a.legs[0], a.legs[1] * b.limbs];
  if (/Leg/.test(name)) { const k = a.legs[1] * (1 + (b.limbs - 1) * 0.8); return [k, a.legs[0], k]; }
  // Hips and spine. A child's hips are no wider than the waist.
  const hips = name === 'Hips' ? a.hips || 1 : 1;
  const broad = /^Spine[12]/.test(name) ? 1 + 0.06 * shoulders : 1;
  return [a.trunk[1] * b.wide * hips * broad, a.trunk[0], a.trunk[1] * b.deep * hips];
}

const smooth = (x) => { const k = Math.min(1, Math.max(0, x)); return k * k * (3 - 2 * k); };
// Which side, without a jump at the middle: a jump there is a tear down the nose.
const aside = (x) => Math.max(-1, Math.min(1, x / 0.02));
const near = (x, y, z, r) => Math.exp(-(x * x + y * y + z * z) / (r * r));

/** The fine adjustments of a face, on the same terms as faceOf. */
function adjust(px, py, pz, front, { eyesApart = 0, noseWide = 0, noseLong = 0, mouthWide = 0, lips = 0, jaw = 0, chin = 0 }, eye) {
  let [x, y, z] = [px, py, pz];
  if (eyesApart) {
    const side = Math.sign(x) || 1;
    x += side * 0.0058 * eyesApart * near(x - side * eye.x, y, (z - eye.z) * 0.6, 0.027) * smooth(Math.abs(x) / 0.02);
  }
  if (noseWide) x += x * 0.36 * noseWide * near(x, y + 0.041, z - 0.045, 0.021);
  if (noseLong) {
    const tip = near(x * 1.3, y + 0.041, z - 0.058, 0.02);
    z += 0.0075 * noseLong * tip;
    y -= 0.005 * noseLong * tip;
  }
  // Teeth and tongue are in reach of these two, so they go along with the lips.
  if (mouthWide) x += x * 0.3 * mouthWide * near(x * 0.55, y + 0.07, (z - 0.04) * 0.5, 0.022);
  if (lips) {
    const on = near(x * 0.6, y + 0.07, z - 0.055, 0.017);
    y += (y + 0.07) * 0.33 * lips * on;
    z += 0.004 * lips * on;
  }
  if (jaw) x += x * 0.15 * jaw * smooth((-y - 0.035) / 0.05);
  if (chin) {
    const on = near(x * 0.7, y + 0.112, (z - 0.03) * 0.7, 0.03);
    y -= 0.012 * chin * on;
    z += 0.004 * chin * on * front;
  }
  return { x, y, z };
}

/**
 * Changes a spot of the head, given from the middle of the eyes in metres of
 * the adult: x to the side, y up, z to the front.
 *
 * A child's face is not a small adult's: the forehead is most of it, the jaw
 * and the nose have yet to grow, and the eyes are nearly full size already.
 */
export function faceOf(p, { child = 0, cheeks = 0, old = 0, tune = null }, eye) {
  let { x, y, z } = p;
  const front = smooth((z + 0.06) / 0.08);
  const wideEyes = 0.34 * child + 0.27 * (tune?.eyes || 0);
  if (wideEyes) {
    // Around each eye, so that eyeball, lids and lashes stay together.
    const side = Math.sign(x) || 1;
    const big = wideEyes * near(x - side * eye.x, y, (z - eye.z) * 0.6, 0.027) * smooth(Math.abs(x) / 0.02);
    x += (x - side * eye.x) * big;
    y += y * big;
    z += (z - eye.z) * big;
  }
  if (tune) {
    ({ x, y, z } = adjust(x, y, z, front, tune, eye));
  }
  if (child) {
    const nose = child * near(x * 1.3, y + 0.036, z - 0.045, 0.024);
    z -= 0.009 * nose;
    x -= x * 0.16 * nose;
    // The ridge of the brow is an adult's.
    z -= 0.003 * child * front * near(x * 0.6, y - 0.022, 0, 0.018);
    x -= x * 0.14 * child * front * near(x * 0.8, y + 0.068, 0, 0.022);
    y += 0.004 * nose;
    const low = smooth((-y - 0.012) / 0.07) * child;
    y -= y * 0.16 * low;
    x -= x * 0.1 * smooth((-y - 0.05) / 0.05) * child;
    z -= 0.007 * low * front;
    if (y > 0) y += y * 0.05 * child * smooth(y / 0.05);
    if (y > 0) z += 0.006 * child * front * near(x * 0.7, y - 0.06, 0, 0.04);
  }
  const round = 0.75 * child + cheeks;
  if (round) {
    const side = Math.sign(x) || 1;
    const puff = near(x - side * 0.048, y + 0.05, (z - 0.02) * 0.6, 0.032) * front;
    x += aside(x) * 0.0085 * round * puff;
    z += 0.003 * round * puff;
    // Under the chin and along the jaw.
    if (cheeks) {
      const jaw = smooth((-y - 0.055) / 0.04);
      x += x * 0.15 * cheeks * jaw;
      y -= 0.007 * Math.max(0, cheeks) * jaw * (1 - front * 0.4);
    }
  }
  if (old) {
    const side = Math.sign(x) || 1;
    const jowl = near(x - side * 0.05, y + 0.09, z * 0.6, 0.019) * old;
    // Beside the chin, not at the corners of the mouth: those made it look sad.
    y -= 0.007 * jowl;
    x += aside(x) * 0.004 * jowl;
    y += 0.0025 * old * near(x - side * 0.026, y + 0.068, 0, 0.011);
    // Hollower under the cheekbone, and a nose that has gone on growing.
    const hollow = near(x - side * 0.05, y + 0.048, (z - 0.02) * 0.6, 0.02) * old;
    x -= aside(x) * 0.005 * hollow;
    const nose = near(x * 1.3, y + 0.04, z - 0.05, 0.018) * old;
    y -= 0.004 * nose;
    z += 0.002 * nose;
  }
  return p.set(x, y, z);
}

/** How far the chest stands out over the ribs right below it, in metres. */
function chestOf(meshes, waist, chest) {
  const v = new THREE.Vector3();
  const front = [-Infinity, -Infinity];
  for (const mesh of meshes) {
    for (let i = 0; i < mesh.geometry.attributes.position.count; i += 1) {
      mesh.getVertexPosition(i, v).applyMatrix4(mesh.matrixWorld);
      if (Math.abs(Math.abs(v.x) - 0.07) > 0.025) continue;
      if (Math.abs(v.y - chest.y - 0.035) < 0.03) front[0] = Math.max(front[0], v.z);
      if (Math.abs(v.y - waist.y - 0.06) < 0.03) front[1] = Math.max(front[1], v.z);
    }
  }
  const out = front[0] - front[1];
  return Number.isFinite(out) ? Math.min(0.07, Math.max(0, out + 0.008)) : 0;
}

/**
 * Gives a character, still in the pose it came in, another age and build.
 *
 * @returns {{again: () => void, head: (p: THREE.Vector3) => THREE.Vector3}}
 *   `again` works the skin out anew after the face was mixed; `head` takes a
 *   spot of the old head, in the world, to where it is on the new one
 */
export function reshape(model, look) {
  model.updateMatrixWorld(true);
  const meshes = [];
  const bones = new Set();
  model.traverse((o) => { if (o.isSkinnedMesh) { meshes.push(o); o.skeleton.bones.forEach((b) => bones.add(b)); } });
  const named = (name) => [...bones].find((b) => b.name === name);
  const age = AGE[look.age] || AGE.adult;
  const build = buildOf(look.build);

  const moves = new Map();
  const follow = (bone, parent) => {
    const from = bone.getWorldPosition(new THREE.Vector3());
    const to = parent ? parent.to.clone().add(from.clone().sub(parent.from).multiply(parent.by)) : from.clone();
    const move = { from, to, by: new THREE.Vector3(...growthOf(bone.name, look)), trunk: /^(Hips|Spine)/.test(bone.name), head: false };
    moves.set(bone, move);
    bone.children.filter((c) => c.isBone).forEach((c) => follow(c, move));
  };
  [...bones].filter((b) => !b.parent?.isBone).forEach((b) => follow(b, null));

  const eyes = ['LeftEye', 'RightEye'].map((n) => moves.get(named(n)).from);
  const mid = eyes[0].clone().add(eyes[1]).multiplyScalar(0.5);
  const eye = { x: Math.abs(eyes[0].x - mid.x), z: 0 };
  const skull = moves.get(named('Head'));
  const tune = look.tune && Object.values(look.tune).some(Boolean) ? look.tune : null;
  const kind = { child: age.face, cheeks: build.cheeks + 0.8 * (tune?.cheeks || 0), old: age.lined || 0, tune };
  const onHead = (p) => {
    faceOf(p.sub(mid), kind, eye).add(mid);
    return p.sub(skull.from).multiply(skull.by).add(skull.to);
  };
  for (const [bone, move] of moves) {
    if (!/^(Head|LeftEye|RightEye)/.test(bone.name)) continue;
    move.head = true;
    if (move !== skull) move.to = onHead(move.from.clone());
  }

  // Where the belly is: between the navel and the front of the hips.
  const waist = moves.get(named('Spine')).from;
  const chest = moves.get(named('Spine2')).from;
  const belly = build.belly + 0.2 * age.face;
  // A chest that has not grown: what stands out over the ribs goes back in line.
  const bust = age === AGE.child ? chestOf(meshes, waist, chest) : 0;
  const round = (p) => {
    if (bust) p.z -= bust * near(Math.abs(p.x) - 0.075, (p.y - chest.y - 0.035) * 0.8, 0, 0.095) * smooth((p.z - waist.z) / 0.06);
    if (!belly) return p;
    const high = (p.y - waist.y - 0.035) / (chest.y - waist.y);
    const bulge = Math.exp(-(high * high) / 0.75) * Math.exp(-(p.x * p.x) / 0.022);
    const ahead = smooth((p.z - waist.z) / 0.07);
    p.z += 0.048 * belly * bulge * ahead;
    p.x += p.x * 0.1 * belly * Math.exp(-(high * high) / 0.75);
    return p;
  };

  // The feet stay on the floor.
  let floor = 0;
  const q = new THREE.Vector3();
  const part = new THREE.Vector3();
  const moved = (p, links, out) => {
    out.set(0, 0, 0);
    for (const [move, w] of links) {
      part.copy(p);
      if (move.head) onHead(part);
      else {
        if (move.trunk) round(part);
        part.sub(move.from).multiply(move.by).add(move.to);
      }
      out.addScaledVector(part, w);
    }
    out.y += floor;
    return out;
  };

  const jobs = meshes.map((mesh) => {
    const { geometry, skeleton } = mesh;
    const { skinIndex, skinWeight, position, normal } = geometry.attributes;
    const count = position.count;
    const links = [];
    const turns = [];
    const one = new THREE.Matrix4();
    for (let i = 0; i < count; i += 1) {
      const list = [];
      const sum = new THREE.Matrix4();
      const e = sum.elements.fill(0);
      let total = 0;
      for (let k = 0; k < 4; k += 1) total += skinWeight.getComponent(i, k);
      for (let k = 0; k < 4; k += 1) {
        const w = skinWeight.getComponent(i, k) / (total || 1);
        if (!w) continue;
        const j = skinIndex.getComponent(i, k);
        const move = moves.get(skeleton.bones[j]);
        const same = list.find((l) => l[0] === move || (l[0].head && move.head));
        if (same) same[1] += w; else list.push([move, w]);
        one.multiplyMatrices(skeleton.bones[j].matrixWorld, skeleton.boneInverses[j]);
        for (let c = 0; c < 16; c += 1) e[c] += one.elements[c] * w;
      }
      links.push(list);
      turns.push(sum.multiply(mesh.bindMatrix));
    }
    const shaped = new THREE.BufferAttribute(new Float32Array(count * 3), 3);
    const facing = new THREE.BufferAttribute(new Float32Array(count * 3), 3);
    const targets = (geometry.morphAttributes.position || []).map((from) => ({ from, to: new THREE.BufferAttribute(new Float32Array(count * 3), 3) }));
    return { mesh, links, turns, position, normal, shaped, facing, targets };
  });

  const skin = ({ links, turns, position, normal, shaped, facing, targets }) => {
    const p = new THREE.Vector3();
    const n = new THREE.Vector3();
    const [a, b, a2, b2] = [0, 0, 0, 0].map(() => new THREE.Vector3());
    const at = new THREE.Vector3();
    for (let i = 0; i < position.count; i += 1) {
      p.fromBufferAttribute(position, i).applyMatrix4(turns[i]);
      moved(p, links[i], at).toArray(shaped.array, i * 3);
      // The surface leans as its two directions do.
      n.fromBufferAttribute(normal, i).transformDirection(turns[i]);
      a.set(Math.abs(n.y) < 0.9 ? 0 : 1, Math.abs(n.y) < 0.9 ? 1 : 0, 0).cross(n).normalize();
      b.crossVectors(n, a);
      moved(q.copy(p).addScaledVector(a, 1e-3), links[i], a2).sub(at);
      moved(q.copy(p).addScaledVector(b, 1e-3), links[i], b2).sub(at);
      a2.cross(b2).normalize().toArray(facing.array, i * 3);
      for (const { from, to } of targets) {
        a.fromBufferAttribute(from, i);
        if (a.lengthSq() === 0) continue;
        q.fromBufferAttribute(position, i).add(a).applyMatrix4(turns[i]);
        moved(q, links[i], b).sub(at).toArray(to.array, i * 3);
      }
    }
    for (const out of [shaped, facing, ...targets.map((t) => t.to)]) out.needsUpdate = true;
  };
  jobs.forEach(skin);
  let lowest = Infinity;
  for (const { shaped } of jobs) for (let i = 1; i < shaped.array.length; i += 3) lowest = Math.min(lowest, shaped.array[i]);
  floor = -lowest;
  for (const { shaped } of jobs) for (let i = 1; i < shaped.array.length; i += 3) shaped.array[i] += floor;

  // Bones: same turns, new places.
  const settle = (bone) => {
    const { to } = moves.get(bone);
    bone.parent.updateWorldMatrix(true, false);
    bone.position.copy(bone.parent.worldToLocal(q.copy(to).setY(to.y + floor)));
    bone.updateMatrixWorld(true);
    bone.children.filter((c) => c.isBone).forEach(settle);
  };
  [...bones].filter((b) => !b.parent?.isBone).forEach(settle);
  for (const { mesh, shaped, facing, targets } of jobs) {
    mesh.geometry.setAttribute('position', shaped);
    mesh.geometry.setAttribute('normal', facing);
    if (targets.length) mesh.geometry.morphAttributes.position = targets.map((t) => t.to);
    mesh.geometry.boundingBox = null;
    mesh.geometry.boundingSphere = null;
    mesh.position.set(0, 0, 0);
    mesh.quaternion.identity();
    mesh.scale.set(1, 1, 1);
    mesh.updateMatrixWorld(true);
    mesh.bind(new THREE.Skeleton(mesh.skeleton.bones, mesh.skeleton.bones.map((b) => b.matrixWorld.clone().invert())), new THREE.Matrix4());
  }
  return {
    again: () => jobs.filter((j) => j.targets.length || j.mesh.name !== 'H_DDS_HighRes').forEach(skin),
    head: (p) => { onHead(p).y += floor; return p; },
  };
}
