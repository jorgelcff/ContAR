// A coat worn open, in one piece from the shoulders to the hem, with what makes
// it read as one: a turned collar, lapels, pockets, buttons and cuffs.
//
// The one before was two pieces, the body blown up a little and a skirt: there
// was a step at the waist, every fold of the T-shirt showed through, and the
// edges followed the triangles of the body like a saw.

import * as THREE from 'three';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const smooth = (x) => { const k = Math.min(1, Math.max(0, x)); return k * k * (3 - 2 * k); };
const mix = (a, b, t) => a + (b - a) * t;

/** Two lists of [bone, weight] as one, the four that weigh most, adding up to one. */
export function blendHolds(a, b, t) {
  const sum = new Map();
  for (const [list, k] of [[a, 1 - t], [b, t]]) for (const [bone, w] of list) if (w * k > 1e-4) sum.set(bone, (sum.get(bone) || 0) + w * k);
  const top = [...sum].sort((p, q) => q[1] - p[1]).slice(0, 4);
  const all = top.reduce((s, [, w]) => s + w, 0) || 1;
  return top.map(([bone, w]) => [bone, w / all]);
}

/** Cloth being cut: spots ({ p, n, hold }) and the triangles between them. */
export class Cloth {
  constructor(spots = [], faces = []) { this.spots = spots; this.faces = faces; }

  /** The part of a body that `take` says, one spot where the picture has several. */
  static from(mesh, points, take) {
    const { skinIndex, skinWeight, normal } = mesh.geometry.attributes;
    const index = mesh.geometry.index.array;
    const turn = new THREE.Matrix3().getNormalMatrix(mesh.matrixWorld);
    const shared = new Map();
    const cloth = new Cloth();
    const n = V(0, 0, 0);
    const of = (i) => {
      const key = [0, 1, 2].map((k) => Math.round(points[i * 3 + k] * 2e4)).join();
      if (!shared.has(key)) {
        shared.set(key, cloth.spots.length);
        cloth.spots.push({ p: V(0, 0, 0).fromArray(points, i * 3), n: V(0, 0, 0), hold: [0, 1, 2, 3].map((c) => [skinIndex.getComponent(i, c), skinWeight.getComponent(i, c)]).filter(([, w]) => w > 0) });
      }
      const at = shared.get(key);
      cloth.spots[at].n.add(n.fromBufferAttribute(normal, i).applyMatrix3(turn));
      return at;
    };
    for (let f = 0; f < index.length; f += 3) {
      const abc = [index[f], index[f + 1], index[f + 2]];
      if (!abc.every(take)) continue;
      const face = abc.map(of);
      if (new Set(face).size === 3) cloth.faces.push(face);
    }
    for (const s of cloth.spots) s.n.normalize();
    return cloth;
  }

  /** Lifted `off` from the body and drawn tight over its folds, never nearer than `least`. */
  loosen(off, least, passes = 3, strokes = 9) {
    const near = this.spots.map(() => new Set());
    for (const [a, b, c] of this.faces) { near[a].add(b).add(c); near[b].add(a).add(c); near[c].add(a).add(b); }
    const lists = near.map((s) => [...s]);
    const body = this.spots.map((s) => s.p.clone());
    for (const s of this.spots) s.p.addScaledVector(s.n, off(s));
    for (let pass = 0; pass < passes; pass += 1) {
      for (let k = 0; k < strokes; k += 1) {
        const next = this.spots.map((s, i) => {
          const mean = V(0, 0, 0);
          for (const j of lists[i]) mean.add(this.spots[j].p);
          return lists[i].length ? mean.divideScalar(lists[i].length).lerp(s.p, 0.4) : s.p.clone();
        });
        this.spots.forEach((s, i) => s.p.copy(next[i]));
      }
      this.spots.forEach((s, i) => {
        const lack = least(s) - s.p.clone().sub(body[i]).dot(s.n);
        if (lack > 0) s.p.addScaledVector(s.n, lack);
      });
    }
    // Cloth is stiffer than skin: at the armpit it follows the bones around, not one spot's.
    for (let pass = 0; pass < 3; pass += 1) {
      const next = this.spots.map((s, i) => { const sum = new Map(); for (const j of [i, ...lists[i]]) for (const [b, w] of this.spots[j].hold) sum.set(b, (sum.get(b) || 0) + w); return blendHolds([...sum], [], 0); });
      this.spots.forEach((s, i) => { s.hold = next[i]; });
    }
    return this;
  }

  /** Keeps what `field(p)` says is positive, cutting triangles through. Spots on the cut are marked. */
  cut(field, mark) {
    const value = this.spots.map((s) => field(s.p));
    const made = new Map();
    const between = (a, b) => {
      const key = a < b ? `${a},${b}` : `${b},${a}`;
      if (!made.has(key)) {
        const t = value[a] / (value[a] - value[b]);
        const [s, q] = [this.spots[a], this.spots[b]];
        made.set(key, this.spots.length);
        // On two cuts at once, it keeps the mark of the one before.
        const marks = [...s.marks || []].filter((m) => q.marks?.includes(m));
        this.spots.push({ p: s.p.clone().lerp(q.p, t), n: s.n.clone().lerp(q.n, t).normalize(), hold: blendHolds(s.hold, q.hold, t), marks: [...marks, mark] });
      }
      return made.get(key);
    };
    const faces = [];
    for (const face of this.faces) {
      const kept = [];
      for (let k = 0; k < 3; k += 1) {
        const [a, b] = [face[k], face[(k + 1) % 3]];
        if (value[a] > 0) kept.push(a);
        if ((value[a] > 0) !== (value[b] > 0)) kept.push(between(a, b));
      }
      for (let k = 2; k < kept.length; k += 1) faces.push([kept[0], kept[k - 1], kept[k]]);
    }
    this.faces = faces;
    return this;
  }

  marked(mark) {
    const used = new Set(this.faces.flat());
    return [...used].filter((i) => this.spots[i].marks?.includes(mark));
  }

  /** Adds a grid of spots; `round` when the last column meets the first. */
  addGrid(rows, round = false) {
    const ids = rows.map((row) => row.map((s) => this.spots.push(s) - 1));
    if (round) for (const row of ids) row.push(row[0]);
    for (let r = 0; r + 1 < ids.length; r += 1) {
      for (let c = 0; c + 1 < ids[r].length; c += 1) {
        const [a, b, d, e] = [ids[r][c], ids[r][c + 1], ids[r + 1][c], ids[r + 1][c + 1]];
        this.faces.push([a, d, b], [b, d, e]);
      }
    }
    return ids;
  }

  /** Joins two rows of spots that do not match one to one, by where `at` says each is. */
  zip(above, below, at) {
    let [i, j] = [0, 0];
    while (i + 1 < above.length || j + 1 < below.length) {
      const down = i + 1 >= above.length || (j + 1 < below.length && at(this.spots[below[j + 1]].p) < at(this.spots[above[i + 1]].p));
      this.faces.push(down ? [above[i], below[j], below[j + 1]] : [above[i], below[j], above[i + 1]]);
      if (down) j += 1; else i += 1;
    }
  }

  /** Normals from the triangles. */
  settle() {
    for (const s of this.spots) s.n.set(0, 0, 0);
    const [u, w] = [V(0, 0, 0), V(0, 0, 0)];
    for (const [a, b, c] of this.faces) {
      const [p, q, r] = [this.spots[a], this.spots[b], this.spots[c]];
      u.subVectors(q.p, p.p).cross(w.subVectors(r.p, p.p));
      p.n.add(u); q.n.add(u); r.n.add(u);
    }
    for (const s of this.spots) s.n.normalize();
    return this;
  }

  /** The edges get the thickness of a hem: without it, cloth looks like paper. */
  hem(thick) {
    const count = new Map();
    for (const f of this.faces) for (let k = 0; k < 3; k += 1) { const [a, b] = [f[k], f[(k + 1) % 3]]; count.set(`${a},${b}`, [a, b]); }
    const rim = [];
    for (const [a, b] of count.values()) if (!count.has(`${b},${a}`)) rim.push([a, b]);
    const [front, back] = [new Map(), new Map()];
    const put = (map, i, off) => {
      if (!map.has(i)) { const s = this.spots[i]; map.set(i, this.spots.push({ p: s.p.clone().addScaledVector(s.n, off), n: V(0, 0, 0), hold: s.hold }) - 1); }
      return map.get(i);
    };
    const fresh = [];
    for (const [a, b] of rim) {
      const [p, q, r, s] = [put(front, a, 0), put(front, b, 0), put(back, a, -thick), put(back, b, -thick)];
      fresh.push([q, p, r], [q, r, s]);
    }
    const [u, w] = [V(0, 0, 0), V(0, 0, 0)];
    for (const [a, b, c] of fresh) {
      const [p, q, r] = [this.spots[a], this.spots[b], this.spots[c]];
      u.subVectors(q.p, p.p).cross(w.subVectors(r.p, p.p));
      for (const s of [p, q, r]) s.n.add(u);
    }
    for (const map of [front, back]) for (const i of map.values()) this.spots[i].n.normalize();
    this.faces.push(...fresh);
    return this;
  }

  geometry() {
    const place = new Map();
    const [xyz, facing, uv, joints, weights, index] = [[], [], [], [], [], []];
    for (const face of this.faces) {
      for (const i of face) {
        if (!place.has(i)) {
          const { p, n, hold } = this.spots[i];
          place.set(i, place.size);
          xyz.push(p.x, p.y, p.z);
          facing.push(n.x, n.y, n.z);
          uv.push(Math.atan2(p.x, p.z) / Math.PI, p.y * 2);
          const by = blendHolds(hold, [], 0);
          for (let k = 0; k < 4; k += 1) { joints.push(by[k]?.[0] || 0); weights.push(by[k]?.[1] || 0); }
        }
        index.push(place.get(i));
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(xyz, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(facing, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(joints, 4));
    g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(weights, 4));
    g.setIndex(index);
    return g;
  }
}

const COLUMNS = 72;
/** How far the body goes at a height, all around: as it is, and evened out. */
function outline(points, take, y, axis) {
  const out = new Float32Array(COLUMNS);
  for (let i = 0; i < points.length / 3; i += 1) {
    if (Math.abs(points[i * 3 + 1] - y) > 0.013 || !take(i)) continue;
    const [x, z] = [points[i * 3], points[i * 3 + 2] - axis];
    const c = Math.round((Math.atan2(x, z) / (Math.PI * 2) + 1) * COLUMNS) % COLUMNS;
    out[c] = Math.max(out[c], Math.hypot(x, z));
  }
  const near = (c, reach) => { let m = 0; for (let k = -reach; k <= reach; k += 1) m = Math.max(m, out[(c + k + COLUMNS) % COLUMNS]); return m; };
  const most = out.map((_, c) => near(c, 3));
  const close = out.map((_, c) => near(c, 2));
  return [close.map((v, c) => (close[(c + COLUMNS - 1) % COLUMNS] + 2 * v + close[(c + 1) % COLUMNS]) / 4), most.map((_, c) => [-3, -2, -1, 0, 1, 2, 3].reduce((s, k) => s + most[(c + k + COLUMNS) % COLUMNS], 0) / 7)];
}
const read = (list, a) => {
  const at = ((a / (Math.PI * 2) + 1) % 1) * COLUMNS;
  const c = Math.floor(at) % COLUMNS;
  return mix(list[c], list[(c + 1) % COLUMNS], at - Math.floor(at));
};

/**
 * @param {THREE.SkinnedMesh} body
 * @param {Float32Array} points  its vertices in the world (cloudOf)
 * @param {string[]} main        the bone that weighs most on each
 * @param {{index: object, at: object}} joints
 * @param {{kind: 'coat'|'labcoat', end: number, room?: number}} cut  `end`: height
 *   of the hem; `room`: what is worn under it, in metres;
 *   `below`: how far past the armpits to look for triangles to cut, more where they are large
 * @returns {{cloth: THREE.BufferGeometry, buttons: THREE.BufferGeometry}}
 */
export function coatOf(body, points, main, joints, { kind, end, room = 0, below = 0.05 }) {
  const { at, index } = joints;
  const lab = kind === 'labcoat';
  // Everything in proportion to an adult's arm: there are children's sizes.
  const k = (at.LeftHand.x - at.LeftArm.x) / 0.49;
  const axis = at.Spine2.z + 0.01 * k;
  const under = at.LeftArm.y - 0.64 * (at.LeftArm.y - at.Spine2.y);
  const wrist = at.LeftHand.x - 0.012 * k;
  const throat = at.Neck.y;
  // Open in front: a hand's width, a little more at the neck and at the hem.
  const open = (y) => k * (0.034 + 0.02 * smooth((y - under) / (throat - under)) + 0.012 * smooth((under - y) / (under - end)));

  const upper = (i) => /^(Spine\d?|Neck|(Left|Right)(Shoulder|Arm|ForeArm|Hand))$/.test(main[i]) && points[i * 3 + 1] > under - below * k && Math.abs(points[i * 3]) < wrist + 0.03 * k;
  const cloth = Cloth.from(body, points, upper);
  const arm = (s) => smooth((Math.abs(s.p.x) - at.LeftArm.x) / (0.12 * k));
  cloth.loosen((s) => k * mix(0.017, 0.02, arm(s)), (s) => k * mix(0.011, 0.013, arm(s)));
  cloth.cut((p) => wrist - Math.abs(p.x), 'wrist')
    .cut((p) => Math.max(throat + 0.004 * k - 0.5 * (p.z - at.Neck.z) - p.y, Math.hypot(p.x, p.z - at.Neck.z + 0.012 * k) - 0.084 * k), 'neck')
    .cut((p) => (p.z > axis ? Math.abs(p.x) - open(p.y) : 1), 'front')
    .cut((p) => p.y - under, 'under');

  // From under the arms it hangs: all the way down, from the spots of the cut.
  const angle = (p) => (Math.atan2(p.x, p.z - axis) + Math.PI * 2) % (Math.PI * 2);
  let ring = cloth.marked('under').sort((a, b) => angle(cloth.spots[a].p) - angle(cloth.spots[b].p));
  const first = ring.map((i) => cloth.spots[i]);
  const cutAt = first.map((s) => angle(s.p));
  // Even columns: on those of the cut, two that nearly met showed as a line down to the hem.
  const angles = Array.from({ length: 97 }, (_, c) => mix(cutAt[0], cutAt[cutAt.length - 1], c / 96));
  const from = angles.map((a) => first[cutAt.reduce((m, b, c) => (Math.abs(b - a) < Math.abs(cutAt[m] - a) ? c : m), 0)]);
  const ROWS = Math.max(12, Math.round((under - end) / (0.017 * k)));
  const trunk = (i) => /^(Hips|Spine\d?|(Left|Right)(UpLeg|Leg))$/.test(main[i]);
  const heights = Array.from({ length: ROWS + 1 }, (_, r) => mix(under, end, r / ROWS));
  const reach = first.map((s) => Math.hypot(s.p.x, s.p.z - axis));
  const far = [angles.map((a) => { let [sum, all] = [0, 0]; cutAt.forEach((b, c) => { const w = Math.exp(-(((a - b) / 0.09) ** 2)); sum += w * reach[c]; all += w; }); return sum / all; })];
  for (let r = 1; r <= ROWS; r += 1) {
    const y = heights[r];
    const [skin, wall] = outline(points, trunk, y, axis);
    const drop = heights[r - 1] - y;
    const low = smooth((at.Hips.y + 0.08 * k - y) / (0.12 * k));
    far.push(angles.map((a, c) => {
      const lean = mix(lab ? 0.16 : 0.3, -0.1, low); // in at the waist, a little; out below the hips
      const hung = Math.max(read(wall, a) + (0.014 * k + room), far[r - 1][c] - lean * drop);
      // It leaves the spots it starts from little by little, or there is a step.
      return Math.max(read(skin, a) + 0.009 * k, mix(far[r - 1][c], hung, smooth((under - y) / (0.16 * k))));
    }));
  }
  // Eased up and down and around: a hip and a pocket of the trousers each left a dent.
  for (let pass = 0; pass < 4; pass += 1) {
    for (let r = ROWS - 1; r > 0; r -= 1) for (let c = 0; c < angles.length; c += 1) far[r][c] = Math.max(far[r][c], (far[r - 1][c] + far[Math.min(ROWS, r + 1)][c]) / 2);
    for (let r = 1; r <= ROWS; r += 1) far[r] = far[r].map((v, c) => { const [a, b] = [far[r][Math.max(0, c - 1)], far[r][Math.min(angles.length - 1, c + 1)]]; return (a + b + 2 * v) / 4; });
  }
  const holdAt = (p) => {
    const rise = (a, b) => smooth((p.y - a) / (b - a));
    const leg = 0.8 * smooth((at.LeftUpLeg.y + 0.02 - p.y) / (0.45 * (at.LeftUpLeg.y - at.LeftLeg.y)));
    const left = smooth(0.5 + p.x / 0.2);
    const low = smooth((at.LeftLeg.y + 0.06 - p.y) / 0.16) * 0.8;
    const [s, s1, s2] = [rise(at.Hips.y, at.Spine1.y), rise(at.Spine.y + 0.02, at.Spine2.y), rise(at.Spine1.y, at.Spine2.y + 0.06 * k)];
    return [[index.Hips, 1 - s - leg], [index.Spine, s * (1 - s1)], [index.Spine1, s1 * (1 - s2)], [index.Spine2, s1 * s2],
      [index.LeftUpLeg, leg * left * (1 - low)], [index.RightUpLeg, leg * (1 - left) * (1 - low)], [index.LeftLeg, leg * left * low], [index.RightLeg, leg * (1 - left) * low]].filter(([, w]) => w > 0);
  };
  const edge0 = angles[0];
  const spotAt = (r, a, reach) => {
    const y = heights[r];
    // The front edges keep to the opening, and the rest follows evenly.
    const edge = Math.asin(Math.min(0.9, open(y) / reach));
    const to = edge + ((a - edge0) / (Math.PI * 2 - 2 * edge0)) * (Math.PI * 2 - 2 * edge);
    const t = r / ROWS;
    const free = smooth(Math.min(a - edge0, Math.PI * 2 - edge0 - a) / 0.5);
    const wave = 1 + 0.03 * smooth(t * 1.4 - 0.4) * free * Math.sin(a * 8 + Math.sin(a * 3));
    return V(Math.sin(to) * reach * wave, y, axis + Math.cos(to) * reach * wave);
  };
  const rows = heights.map((y, r) => angles.map((a, c) => {
    const p = spotAt(r, a, far[r][c]);
    return { p, n: V(0, 0, 0), hold: blendHolds(from[c].hold, holdAt(p), smooth((under - y) / (0.1 * k))) };
  }));
  const [top] = cloth.addGrid(rows.slice(1));
  cloth.zip(ring, top, angle);
  // Under the chest the body goes in and the cloth does not: evened across the cut.
  const band = 0.085 * k;
  const near = new Map();
  for (const f of cloth.faces) for (const i of f) if (Math.abs(cloth.spots[i].p.y - under) < band && Math.abs(cloth.spots[i].p.x) < at.LeftArm.x + 0.03 * k) { if (!near.has(i)) near.set(i, new Set()); for (const j of f) if (j !== i) near.get(i).add(j); }
  const skins = Array.from({ length: 24 }, (_, r) => outline(points, trunk, under - band + (2 * band * r) / 23, axis)[0]);
  const evened = (share) => {
    const next = [...near].map(([i, by]) => {
      const { p } = cloth.spots[i];
      let [x, z] = [0, 0];
      for (const j of by) { x += cloth.spots[j].p.x; z += cloth.spots[j].p.z; }
      const pull = share * smooth((1 - Math.abs(p.y - under) / band) * 1.6) * smooth((at.LeftArm.x + 0.03 * k - Math.abs(p.x)) / (0.05 * k));
      return [i, mix(p.x, x / by.size, pull), mix(p.z, z / by.size, pull)];
    });
    for (const [i, x, z] of next) { cloth.spots[i].p.x = x; cloth.spots[i].p.z = z; }
  };
  for (let round = 0; round < 4; round += 1) {
    for (let pass = 0; pass < (round ? 6 : 50); pass += 1) evened(0.7);
    if (round === 3) break;
    for (const i of near.keys()) {
      const { p } = cloth.spots[i];
      const row = THREE.MathUtils.clamp((p.y - under + band) / (2 * band), 0, 1) * 22.999;
      const [a, r] = [angle(p), Math.hypot(p.x, p.z - axis)];
      const least = mix(read(skins[Math.floor(row)], a), read(skins[Math.floor(row) + 1], a), row % 1) + 0.011 * k;
      if (r < least && Math.abs(p.x) < at.LeftArm.x - 0.02 * k) { p.x *= least / r; p.z = axis + ((p.z - axis) * least) / r; }
    }
  }
  for (const i of [...cloth.marked('front'), ...rows.flatMap((row, r) => (r ? [cloth.spots.indexOf(row[0]), cloth.spots.indexOf(row[row.length - 1])] : []))]) { const { p } = cloth.spots[i]; p.x = Math.sign(p.x) * open(p.y); }
  cloth.settle();
  ring = null;

  // Pieces sewn on: laid on the cloth, and held by the bones that hold it there.
  const base = [...new Set(cloth.faces.flat())].map((i) => cloth.spots[i]);
  const lay = (x, y, off) => {
    // From the front, on whichever spot is nearest and in front.
    let best = null;
    let least = Infinity;
    for (const s of base) {
      if (s.n.z < 0.12 || s.p.z < axis) continue;
      const d = (s.p.x - x) ** 2 + (s.p.y - y) ** 2;
      if (d < least) { least = d; best = s; }
    }
    const z = best.p.z - (best.n.x * (x - best.p.x) + best.n.y * (y - best.p.y)) / best.n.z;
    return { p: V(x, y, z).addScaledVector(best.n, off), n: V(0, 0, 0), hold: best.hold };
  };
  const sewn = new Cloth();
  const patch = (grid, round) => sewn.addGrid(grid, round);
  const pocket = (cx, top, w, h, turned = 0) => patch(Array.from({ length: 9 }, (_, r) => Array.from({ length: 9 }, (__, c) => {
    const [u, v] = [c / 8, r / 8];
    const rim = Math.min(u, 1 - u, 1 - v) < 0.01;
    // Rounded at the bottom.
    const round = v > 0.8 ? 1 - 0.12 * ((v - 0.8) / 0.2) ** 2 : 1;
    const [dx, dy] = [(u - 0.5) * w * round, -v * h];
    return lay(cx + dx + dy * turned, top + dy + dx * turned, rim ? 0.0005 : (v < 0.01 ? 0.007 : 0.0045) * k);
  })));
  const hips = at.Hips.y;
  const side = far[Math.round(ROWS * Math.min(1, (under - hips) / (under - end)))].reduce((m, v, c) => Math.max(m, v * Math.sin(angles[c])), 0);
  const deep = Math.min(0.15 * k, hips + 0.05 * k - end - 0.025 * k);
  for (const s of [1, -1]) pocket(s * (open(hips) + side) * 0.52, hips + 0.05 * k, 0.115 * k, deep);
  if (lab) pocket(0.098 * k, under - 0.012 * k, 0.082 * k, 0.09 * k);

  const turnedEdge = [];
  if (lab) {
    // Lapels: from nothing where it would button to a point beside the collar.
    const [from, to] = [mix(at.Spine1.y, under, 0.35), throat - 0.055 * k];
    for (const s of [1, -1]) {
      const lapel = Array.from({ length: 19 }, (_, r) => {
        const t = r / 18;
        const wide = k * (0.012 + 0.066 * t ** 0.85) * (t < 0.04 ? t / 0.04 : 1);
        return Array.from({ length: 8 }, (__, c) => {
          const u = c / 7;
          const y = mix(from, to, t) + u * 0.012 * k * t;
          return lay(s * (open(y) + 0.001 + u * wide), y, k * (u < 0.01 ? 0.002 : 0.0045 + 0.004 * Math.sin(Math.PI * Math.min(1, u * 1.4))));
        });
      });
      patch(s > 0 ? lapel.map((row) => row.reverse()) : lapel);
    }
  }
  // Around the neck: the collar of a lab coat stands and falls; a coat has a band.
  const mid = V(0, throat, at.Neck.z - 0.01 * k);
  const turnOf = (p) => (Math.atan2(p.x - mid.x, p.z - mid.z) + Math.PI * 2) % (Math.PI * 2);
  const neck = cloth.marked('neck').map((i) => cloth.spots[i]).sort((a, b) => turnOf(a.p) - turnOf(b.p));
  if (neck.length > 8) {
    const N = 44;
    const [a0, a1] = [turnOf(neck[0].p), turnOf(neck[neck.length - 1].p)];
    const around = Array.from({ length: N + 1 }, (_, c) => {
      const a = mix(a0, a1, c / N);
      let i = neck.findIndex((s) => turnOf(s.p) >= a);
      if (i < 1) i = i < 0 ? neck.length - 1 : 1;
      const [p, q] = [neck[i - 1], neck[i]];
      const t = THREE.MathUtils.clamp((a - turnOf(p.p)) / Math.max(1e-6, turnOf(q.p) - turnOf(p.p)), 0, 1);
      return { a, p: p.p.clone().lerp(q.p, t), hold: blendHolds(p.hold, q.hold, t) };
    });
    for (let pass = 0; pass < 6; pass += 1) for (let c = 1; c < N; c += 1) around[c].p.lerp(around[c - 1].p.clone().add(around[c + 1].p).multiplyScalar(0.5), 0.5);
    const nearest = (p) => { let [best, least] = [null, Infinity]; for (const s of base) { const d = s.p.distanceToSquared(p); if (d < least) { least = d; best = s; } } return best; };
    const columns = around.map(({ a, p, hold }, c) => {
      const out = V(Math.sin(a), 0, Math.cos(a));
      const ends = smooth(Math.min(c, N - c) / 5);
      const stand = (lab ? 0.03 : 0.012) * k * mix(0.55, 1, ends);
      const list = [{ p: p.clone(), hold }, { p: p.clone().addScaledVector(out, -0.002 * k).setY(p.y + stand * 0.6), hold }, { p: p.clone().addScaledVector(out, 0.002 * k).setY(p.y + stand), hold }];
      // Then over and down, along whatever is under it: shoulder, back or chest.
      let here = p.clone().addScaledVector(out, 0.012 * k).setY(p.y + stand * 0.75);
      list.push({ p: here.clone(), hold });
      const width = (lab ? 0.062 : 0.02) * k;
      const STEPS = 6;
      for (let s = 1; s <= STEPS; s += 1) {
        const by = nearest(here);
        const way = out.clone().multiplyScalar(0.7).add(V(0, -0.7, 0));
        way.addScaledVector(by.n, -way.dot(by.n)).normalize();
        here = here.clone().addScaledVector(way, width / STEPS);
        const on = nearest(here);
        const lift = here.clone().sub(on.p).dot(on.n);
        const want = k * mix(0.011, s === STEPS ? 0.003 : 0.006, s / STEPS);
        here.addScaledVector(on.n, want - lift);
        list.push({ p: here.clone(), hold: on.hold });
      }
      return list;
    });
    for (let pass = 0; pass < 3; pass += 1) {
      const was = columns.map((l) => l.map((s) => s.p.clone()));
      for (let c = 1; c < N; c += 1) for (let r = 3; r < columns[c].length; r += 1) columns[c][r].p.lerp(was[c - 1][r].clone().add(was[c + 1][r]).multiplyScalar(0.5), 0.5);
    }
    turnedEdge.push(...columns[0].map((_, r) => columns.map((l) => ({ p: l[r].p, n: V(0, 0, 0), hold: l[r].hold }))));
    patch(turnedEdge);
  }
  // A band along the opening of a coat, from the neck to the hem.
  const bandRows = Array.from({ length: 40 }, (_, r) => mix(throat - 0.045 * k, end + 0.001, r / 39));
  if (!lab) {
    for (const s of [1, -1]) {
      const band = bandRows.map((y) => [0, 0.08, 0.5, 0.92, 1].map((u) => lay(s * (open(y) + 0.0005 + u * 0.024 * k), y, u === 0 || u === 1 ? 0.0005 : 0.0045 * k)));
      patch(s > 0 ? band : band.map((row) => row.reverse()));
    }
  }
  // Cuffs.
  for (const s of [1, -1]) {
    const cuff = cloth.marked('wrist').map((i) => cloth.spots[i]).filter((q) => q.p.x * s > 0);
    if (!cuff.length) continue;
    const c0 = cuff.reduce((m, q) => m.add(q.p), V(0, 0, 0)).divideScalar(cuff.length);
    const turn = (q) => Math.atan2(q.p.y - c0.y, q.p.z - c0.z);
    cuff.sort((a, b) => turn(a) - turn(b));
    // One hold all around, or the forearm's twist left the edge in waves.
    const whole = blendHolds(cuff.flatMap((q) => q.hold).reduce((m, [b, w]) => { const e = m.find((o) => o[0] === b); if (e) e[1] += w; else m.push([b, w]); return m; }, []), [], 0);
    for (const q of cloth.spots) { const t = smooth(1 - (wrist - q.p.x * s) / (0.07 * k)); if (t > 0 && q.p.x * s > 0) q.hold = blendHolds(q.hold, whole, t); }
    const rowsOf = [[0, 0], [0.0005, 0.004], [0.02, 0.0045], [0.033, 0.004], [0.034, -0.001]].map(([in_, off]) => cuff.map((q) => {
      const out = q.p.clone().sub(c0).setX(0);
      const wide = 1 + in_ * 0.35 / Math.max(0.02, out.length());
      return { p: V(q.p.x - s * in_ * k, c0.y + out.y * wide, c0.z + out.z * wide).addScaledVector(out.normalize(), off * k), n: V(0, 0, 0), hold: whole };
    }));
    patch(s > 0 ? rowsOf : rowsOf.map((row) => row.reverse()), true);
  }
  sewn.settle();
  cloth.hem(0.004 * k);
  sewn.hem(0.0025 * k);

  const offset = cloth.spots.length;
  cloth.spots.push(...sewn.spots);
  cloth.faces.push(...sewn.faces.map((f) => f.map((i) => i + offset)));

  const buttons = new Cloth();
  const [high, low] = [mix(at.Spine1.y, under, lab ? 0.25 : 1.1), Math.max(end + 0.1 * k, hips - 0.12 * k)];
  const COUNT = 4;
  for (let b = 0; b < COUNT; b += 1) {
    const y = mix(high, low, b / (COUNT - 1));
    const x = open(y) + (lab ? 0.016 : 0.0125) * k;
    const centre = lay(x, y, (lab ? 0.0025 : 0.0065) * k);
    const face = V(0, 0, 0).copy(lay(x + 0.004, y, 0).p).sub(lay(x, y, 0).p).cross(V(0, 1, 0)).normalize();
    const [e1, e2] = [V(0, 1, 0).cross(face).normalize(), V(0, 1, 0)];
    const disc = [[0.0085, -0.002], [0.0085, 0.0015], [0.007, 0.0028], [0.0045, 0.0016], [0.0001, 0.0016]].map(([r, up]) => Array.from({ length: 17 }, (_, c) => {
      const w = -(c / 16) * Math.PI * 2;
      return { p: centre.p.clone().addScaledVector(e1, Math.cos(w) * r * k).addScaledVector(e2, Math.sin(w) * r * k).addScaledVector(face, up * k), n: V(0, 0, 0), hold: centre.hold };
    }));
    buttons.addGrid(disc);
  }
  buttons.settle();
  return { cloth: cloth.geometry(), buttons: buttons.geometry() };
}
