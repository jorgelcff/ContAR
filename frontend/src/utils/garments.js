import * as THREE from 'three';

/**
 * Clothes that are made here, measured on the body they go on and held by its
 * bones: they follow whatever age and build it was given.
 */
const smooth = (x) => { const k = Math.min(1, Math.max(0, x)); return k * k * (3 - 2 * k); };

/** Vertices of a skinned mesh where they are in the world, in its rest pose. */
export function cloudOf(mesh) {
  const out = new Float32Array(mesh.geometry.attributes.position.count * 3);
  const v = new THREE.Vector3();
  for (let i = 0; i < out.length / 3; i += 1) mesh.getVertexPosition(i, v).applyMatrix4(mesh.matrixWorld).toArray(out, i * 3);
  return out;
}

/**
 * A grid of spots, `rows` by `columns`, closed around, as a geometry held by
 * bones. `hold(row, column, p)` says by which: [[bone index, weight], …].
 */
export function clothOf(grid, hold, { closed = true, uv } = {}) {
  const rows = grid.length;
  const columns = grid[0].length;
  const wide = closed ? columns + 1 : columns;
  const [xyz, spots, joints, weights, index] = [[], [], [], [], []];
  for (let r = 0; r < rows; r += 1) {
    for (let c = 0; c < wide; c += 1) {
      const p = grid[r][c % columns];
      xyz.push(p.x, p.y, p.z);
      spots.push(...(uv ? uv(r / (rows - 1), c / (wide - 1)) : [c / (wide - 1), r / (rows - 1)]));
      const by = hold(r / (rows - 1), c % columns, p).filter(([, w]) => w > 0.001).slice(0, 4);
      const total = by.reduce((t, [, w]) => t + w, 0) || 1;
      for (let k = 0; k < 4; k += 1) { joints.push(by[k]?.[0] || 0); weights.push((by[k]?.[1] || 0) / total); }
    }
  }
  for (let r = 0; r + 1 < rows; r += 1) {
    for (let c = 0; c + 1 < wide; c += 1) {
      const a = r * wide + c;
      index.push(a, a + wide, a + 1, a + 1, a + wide, a + wide + 1);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(xyz, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(spots, 2));
  geometry.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(joints, 4));
  geometry.setAttribute('skinWeight', new THREE.Float32BufferAttribute(weights, 4));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  if (closed) {
    // One normal on both sides of the seam, or it shows as a line.
    const n = geometry.attributes.normal;
    const [a, b] = [new THREE.Vector3(), new THREE.Vector3()];
    for (let r = 0; r < rows; r += 1) {
      a.fromBufferAttribute(n, r * wide).add(b.fromBufferAttribute(n, r * wide + wide - 1)).normalize();
      n.setXYZ(r * wide, a.x, a.y, a.z);
      n.setXYZ(r * wide + wide - 1, a.x, a.y, a.z);
    }
  }
  return geometry;
}

/** How far a slice of the body goes to the side, to the front and to the back. */
function sliceOf(points, take, y, half, axis) {
  const s = { side: 0, front: 0, back: 0 };
  for (let i = 0; i < points.length / 3; i += 1) {
    if (Math.abs(points[i * 3 + 1] - y) > half || !take(i)) continue;
    s.side = Math.max(s.side, Math.abs(points[i * 3]));
    s.front = Math.max(s.front, points[i * 3 + 2] - axis);
    s.back = Math.max(s.back, axis - points[i * 3 + 2]);
  }
  return s;
}

/** How far the body goes at a height, all around: `columns` angles, evened out. */
function outlineOf(points, take, y, axis, columns) {
  const out = new Float32Array(columns);
  for (let i = 0; i < points.length / 3; i += 1) {
    if (Math.abs(points[i * 3 + 1] - y) > 0.012 || !take(i)) continue;
    const [x, z] = [points[i * 3], points[i * 3 + 2] - axis];
    const c = Math.round((Math.atan2(x, z) / (Math.PI * 2) + 1) * columns) % columns;
    out[c] = Math.max(out[c], Math.hypot(x, z));
  }
  const around = (list, c, reach, how) => { let r = how === 'most' ? 0 : [0, 0]; for (let k = -reach; k <= reach; k += 1) { const v = list[(c + k + columns) % columns]; if (how === 'most') r = Math.max(r, v); else r = [r[0] + v, r[1] + 1]; } return how === 'most' ? r : r[0] / r[1]; };
  const full = out.map((_, c) => around(out, c, 2, 'most'));
  return full.map((_, c) => around(full, c, 2, 'mean'));
}

/**
 * A skirt, or the tail of a coat, from the waist down to `hem`: an oval around
 * both legs that only widens on its way down.
 *
 * @param {(i: number) => boolean} take  vertices of the trunk and the legs
 * @param {{from: number, to: number, flare?: number, off?: number, tight?: number, gap?: (y: number) => number}} cut
 *   heights in the world; `gap` is half of the opening in front, in metres
 */
export function skirtOf(points, take, joints, { from, to, flare = 0.16, off = 0.012, tight = 0.006, gap = null, folds = 0.05 }) {
  const ROWS = 22;
  const COLUMNS = 72;
  const axis = joints.at.Hips.z;
  const cuts = [];
  for (let r = 0; r < ROWS; r += 1) {
    const y = from + ((to - from) * r) / (ROWS - 1);
    const s = sliceOf(points, take, y, r ? 0.02 : 0.009, axis);
    const last = cuts[r - 1];
    if (last) for (const k of ['side', 'front', 'back']) s[k] = Math.max(s[k], last[k]);
    cuts.push(s);
  }
  // Eased, or a hip bone and a belt loop each left a step.
  for (let pass = 0; pass < 3; pass += 1) for (let r = 1; r + 1 < ROWS; r += 1) for (const k of ['side', 'front', 'back']) cuts[r][k] = Math.max(cuts[r][k], (cuts[r - 1][k] + cuts[r + 1][k]) / 2);
  const grid = cuts.map((s, r) => {
    const t = r / (ROWS - 1);
    const y = from + (to - from) * t;
    const more = tight + (off - tight) * smooth(t * 5) + flare * (from - y) * smooth(t * 1.5);
    // Close to the body at the waist, whatever its outline there, and its own shape below.
    const free = smooth(t / 0.35);
    const outline = free < 1 && outlineOf(points, take, y, axis, COLUMNS);
    return Array.from({ length: COLUMNS + (gap ? 1 : 0) }, (_, c) => {
      const slit = gap ? Math.asin(Math.min(0.9, gap(y) / (s.front + more))) : 0;
      const a = gap ? slit + ((Math.PI * 2 - 2 * slit) * c) / COLUMNS : (Math.PI * 2 * c) / COLUMNS;
      const wave = 1 + folds * smooth(t * 1.3) * Math.sin(a * 11 + Math.sin(a * 3));
      const deep = Math.cos(a) > 0 ? s.front : s.back;
      // Squarer than an ellipse: two legs side by side do not fit in one.
      const round = (x) => Math.sign(x) * Math.abs(x) ** 0.82;
      const p = new THREE.Vector3(round(Math.sin(a)) * (s.side + more) * wave, y, axis + round(Math.cos(a)) * (deep + more) * wave);
      if (!outline) return p;
      const [x, z] = [p.x, p.z - axis];
      const far = Math.hypot(x, z);
      const to = outline[Math.round((Math.atan2(x, z) / (Math.PI * 2) + 1) * COLUMNS) % COLUMNS] + tight;
      const k = (to + (Math.max(to, far) - to) * free) / far;
      return p.set(x * k, y, axis + z * k);
    });
  });
  const { index, at } = joints;
  return clothOf(grid, (t, c, p) => {
    // Hips at the waist, then with each leg, half and half in the middle.
    const leg = 0.8 * smooth((at.LeftUpLeg.y + 0.02 - p.y) / (0.45 * (at.LeftUpLeg.y - at.LeftLeg.y)));
    const left = smooth(0.5 + p.x / 0.2);
    const low = smooth((at.LeftLeg.y + 0.06 - p.y) / 0.16) * 0.8;
    const up = smooth((p.y - at.Spine.y) / 0.08);
    const by = [[index.Spine, up], [index.Hips, 1 - leg - up], [index.LeftUpLeg, leg * left * (1 - low)], [index.RightUpLeg, leg * (1 - left) * (1 - low)], [index.LeftLeg, leg * left * low], [index.RightLeg, leg * (1 - left) * low]];
    return by.sort((a, b) => b[1] - a[1]);
  }, { closed: !gap });
}

/**
 * The part of the body a garment covers, lifted off it: `take` says which
 * vertices, `off` how far in metres, and `trim` may move a spot, to give the
 * cut a straight edge: along the triangles it came out as a saw.
 */
export function shellOf(mesh, points, take, off, trim = () => {}) {
  const { skinIndex, skinWeight, normal } = mesh.geometry.attributes;
  const index = mesh.geometry.index.array;
  // Vertices that share a spot (seams of the picture) move together, or it splits.
  const key = (i) => [0, 1, 2].map((k) => Math.round(points[i * 3 + k] * 2e4)).join();
  const shared = new Map();
  const n = new THREE.Vector3();
  const normalMatrix = new THREE.Matrix3().getNormalMatrix(mesh.matrixWorld);
  const count = points.length / 3;
  for (let i = 0; i < count; i += 1) {
    const k = key(i);
    n.fromBufferAttribute(normal, i).applyMatrix3(normalMatrix).normalize();
    if (shared.has(k)) shared.get(k).add(n); else shared.set(k, n.clone());
  }
  const place = new Map();
  const [xyz, facing, uv, joints, weights, faces] = [[], [], [], [], [], []];
  const p = new THREE.Vector3();
  const put = (i) => {
    const k = key(i);
    if (place.has(k)) return place.get(k);
    const id = place.size;
    place.set(k, id);
    n.copy(shared.get(k)).normalize();
    p.fromArray(points, i * 3);
    trim(p);
    p.addScaledVector(n, off);
    xyz.push(p.x, p.y, p.z);
    facing.push(n.x, n.y, n.z);
    uv.push(Math.atan2(p.x, p.z) / Math.PI, p.y * 2);
    for (let c = 0; c < 4; c += 1) { joints.push(skinIndex.getComponent(i, c)); weights.push(skinWeight.getComponent(i, c)); }
    return id;
  };
  for (let f = 0; f < index.length; f += 3) {
    const abc = [index[f], index[f + 1], index[f + 2]];
    if (abc.every(take)) faces.push(...abc.map(put));
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(xyz, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(facing, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geometry.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(joints, 4));
  geometry.setAttribute('skinWeight', new THREE.Float32BufferAttribute(weights, 4));
  geometry.setIndex(faces);
  return geometry;
}

/** Woven cloth, light, to be coloured by its material. */
export function drawCloth(size) {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const picture = ctx.createImageData(size, size);
  for (let i = 0; i < size * size; i += 1) {
    const [x, y] = [i % size, Math.floor(i / size)];
    const weave = ((x + y) % 4 < 2 ? 6 : 0) + ((x * 7 + y * 13) % 5);
    const l = 240 - weave * 2.2;
    picture.data.set([l, l, l, 255], i * 4);
  }
  ctx.putImageData(picture, 0, 0);
  return canvas;
}
