import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { seededNoise } from './avatarMaker';

/**
 * Hair made here, by rule, on whatever head it is given: short coils, an afro,
 * box braids and cornrows.
 *
 * The VALID library has none of these except painted on, and only three pieces
 * of long hair were on offer (2026-12-25). Made by code they belong to ContAR,
 * need no download, and fit each head because they grow out of its own scalp.
 *
 * Everything is in metres around `centre`, y up and the face toward +z.
 */

/** The same every time: a character saved twice must not come out different. */
export function seeded(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const smooth = (t) => { const x = Math.min(1, Math.max(0, t)); return x * x * (3 - 2 * x); };

/**
 * The scalp as one surface: vertices split along the texture's seams are joined
 * again, or each seam would count as a hairline and leave a parting.
 *
 * @param {Float32Array} points   x, y, z of every vertex of the body
 * @param {Float32Array} uv
 * @param {ArrayLike<number>} index
 * @param {(u: number, v: number) => boolean} isScalp
 * @param {ArrayLike<number>} [field]  how far each vertex is inside the hairline: triangles are cut along it
 */
export function scalpPatch(points, uv, index, isScalp, field = null) {
  const ids = new Map();
  const position = [];
  const spot = [];
  const faces = [];
  const weld = (i) => {
    const key = [0, 1, 2].map((c) => Math.round(points[i * 3 + c] * 5000)).join();
    if (!ids.has(key)) {
      ids.set(key, position.length);
      position.push(new THREE.Vector3().fromArray(points, i * 3));
      spot.push([uv[i * 2], uv[i * 2 + 1]]);
    }
    return ids.get(key);
  };
  const cuts = new Map();
  const cut = (i, j) => {
    const [a, b] = [weld(i), weld(j)];
    const key = a < b ? `${a},${b}` : `${b},${a}`;
    if (!cuts.has(key)) {
      cuts.set(key, position.length);
      position.push(position[a].clone().lerp(position[b], field[i] / (field[i] - field[j])));
      spot.push(spot[a]);
    }
    return cuts.get(key);
  };
  for (let f = 0; f < index.length; f += 3) {
    const abc = [index[f], index[f + 1], index[f + 2]];
    if (field) {
      const kept = [];
      abc.forEach((i, k) => {
        const j = abc[(k + 1) % 3];
        if (field[i] > 0) kept.push(weld(i));
        if ((field[i] > 0) !== (field[j] > 0)) kept.push(cut(i, j));
      });
      for (let k = 2; k < kept.length; k += 1) if (new Set([kept[0], kept[k - 1], kept[k]]).size === 3) faces.push([kept[0], kept[k - 1], kept[k]]);
      continue;
    }
    const u = abc.reduce((t, i) => t + uv[i * 2], 0) / 3;
    const v = abc.reduce((t, i) => t + uv[i * 2 + 1], 0) / 3;
    if (!isScalp(u, v)) continue;
    const face = abc.map(weld);
    if (new Set(face).size === 3) faces.push(face);
  }
  return withEdge({ position, spot, faces });
}

/** Adds how far each vertex is from the hairline, along the surface. */
function withEdge(patch) {
  const { position, faces } = patch;
  const uses = new Map();
  const near = position.map(() => []);
  for (const [a, b, c] of faces) {
    for (const [i, j] of [[a, b], [b, c], [c, a]]) {
      const key = i < j ? `${i},${j}` : `${j},${i}`;
      uses.set(key, (uses.get(key) || 0) + 1);
      const d = position[i].distanceTo(position[j]);
      near[i].push([j, d]);
      near[j].push([i, d]);
    }
  }
  const edge = new Float32Array(position.length).fill(Infinity);
  let front = [];
  for (const [key, n] of uses) {
    if (n !== 1) continue;
    for (const i of key.split(',').map(Number)) { if (edge[i]) front.push(i); edge[i] = 0; }
  }
  while (front.length) {
    const next = new Set();
    for (const i of front) for (const [j, d] of near[i]) if (edge[i] + d < edge[j] - 1e-6) { edge[j] = edge[i] + d; next.add(j); }
    front = [...next];
  }
  return { ...patch, edge };
}

/** Each triangle in four, for a rounder outline. */
export function finer({ position, spot, faces }) {
  const p = [...position];
  const s = [...spot];
  const made = new Map();
  const middle = (i, j) => {
    const key = i < j ? `${i},${j}` : `${j},${i}`;
    if (!made.has(key)) {
      made.set(key, p.length);
      p.push(position[i].clone().lerp(position[j], 0.5));
      // Across a seam of the texture the middle is nowhere sensible: keep one side.
      const far = Math.hypot(spot[i][0] - spot[j][0], spot[i][1] - spot[j][1]) > 0.08;
      s.push(far ? spot[i] : [(spot[i][0] + spot[j][0]) / 2, (spot[i][1] + spot[j][1]) / 2]);
    }
    return made.get(key);
  };
  const out = [];
  for (const [a, b, c] of faces) {
    const ab = middle(a, b);
    const bc = middle(b, c);
    const ca = middle(c, a);
    out.push([a, ab, ca], [ab, b, bc], [ca, bc, c], [ab, bc, ca]);
  }
  return withEdge({ position: p, spot: s, faces: out });
}

const TILES = 15; // copies of the drawing in a metre of hair

const lump = (p, k) => Math.sin(p.x * k + 1.3) * Math.sin(p.y * k * 1.13 + 0.7) * Math.sin(p.z * k * 0.91 + 2.1);

/**
 * Coils standing out from the scalp: one closed layer, and over it others full
 * of holes, so that the outline is soft and not a helmet's.
 * @returns {{solid: THREE.BufferGeometry, loose: THREE.BufferGeometry}}
 */
export function coilyHair(patch, centre, { depth, layers, all = false, flat = 0 }) {
  const top = Math.max(...patch.position.map((p) => p.y));
  const low = Math.min(...patch.position.map((p) => p.y));
  // Above the middle: at the hairline it then stands outward, not straight up.
  const heart = all ? centre : centre.clone().setY(low + (top - low) * 0.68);
  const layer = ({ position, edge }, part) => position.map((p, i) => {
    const out = p.clone().sub(heart).normalize();
    // Longer at the crown than by the ears and nape, and nothing at the hairline.
    const high = all ? 1 : 0.55 + 0.45 * smooth((p.y - low) / (top - low));
    const grown = Math.sin(Math.min(1, edge[i] / Math.min(0.05, 0.012 + depth * 0.6)) * Math.PI * 0.5);
    const uneven = 1 + 0.1 * lump(p, 70) + 0.05 * lump(p, 190);
    // Cut level: short at the sides, and up to one height on top.
    if (flat) {
      const up = smooth((p.y - low) / (top - low) / 0.8 - 0.5);
      const level = top + flat - p.y;
      return p.clone().addScaledVector(out, (0.0015 + 0.007 * grown * part * uneven) * (1 - up)).setY(p.y + up * grown * level * part * (1 + 0.03 * lump(p, 190)));
    }
    return p.clone().addScaledVector(out, 0.0015 + depth * high * grown * part * uneven);
  });
  const build = (surface, parts) => {
    const { faces } = surface;
    const xyz = [];
    const uv = [];
    const normal = [];
    const index = [];
    parts.forEach((part, k) => {
      const points = layer(surface, part);
      const lit = geometryOf(points.flatMap((p) => [p.x, p.y, p.z]), points.flatMap(() => [0, 0]), faces.flat()).attributes.normal;
      const made = new Map();
      for (const face of faces) {
        // Drawn from whichever side the hair faces there: wrapped around the
        // head instead, the coils would be pinched to a point at the crown.
        const [a, b, c] = face.map((i) => points[i]);
        const n = b.clone().sub(a).cross(c.clone().sub(a));
        const [ax, ay, az] = [Math.abs(n.x), Math.abs(n.y), Math.abs(n.z)];
        const [u, v] = { x: ['z', 'y'], y: ['x', 'z'], z: ['x', 'y'] }[ax > ay && ax > az ? 'x' : ay > az ? 'y' : 'z'];
        for (const i of face) {
          const key = `${i}${u}${v}`;
          if (!made.has(key)) {
            made.set(key, xyz.length / 3);
            const p = points[i];
            xyz.push(p.x, p.y, p.z);
            uv.push(p[u] * TILES + k * 0.37, p[v] * TILES + k * 0.61);
            normal.push(lit.getX(i), lit.getY(i), lit.getZ(i));
          }
          index.push(made.get(key));
        }
      }
    });
    const g = geometryOf(xyz, uv, index);
    g.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
    return g;
  };
  return {
    solid: build(finer(patch), [0.86]),
    // Six layers of it: at the finer grain an afro alone was 74 thousand triangles.
    loose: build(patch, Array.from({ length: layers }, (_, k) => 0.88 + (0.17 * (k + 1)) / layers)),
  };
}

function geometryOf(xyz, uv, index) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(xyz, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

const CELL = 0.1;
const cellOf = (d) => [d.x, d.y, d.z].map((c) => Math.floor(c / CELL)).join();

/**
 * The head itself, asked from its middle: how far the skin is in a direction,
 * and which way it faces there.
 *
 * Braids used to lie on an evened-out ball of 7.5-degree steps. Over a real
 * crown, temple or nape that floated in one place and sank in another, up to
 * hiding the braid. This crosses the ray with the head's own triangles.
 *
 * @param {(i: number) => boolean} [skip]  vertices that are no place for hair, the ears
 */
export function headSurface(points, index, centre, skip = () => false, filled = false) {
  const cells = new Map();
  const corners = [];
  const p = [0, 1, 2].map(() => new THREE.Vector3());
  for (let f = 0; f < index.length; f += 3) {
    const abc = [index[f], index[f + 1], index[f + 2]];
    if (abc.some(skip)) continue;
    abc.forEach((i, k) => p[k].fromArray(points, i * 3).sub(centre));
    if (p.some((q) => q.length() > 0.2 || q.length() < 0.02)) continue;
    const id = corners.push(p.map((q) => q.clone())) - 1;
    const d = p.map((q) => q.clone().normalize());
    const span = ['x', 'y', 'z'].map((c) => [Math.min(...d.map((q) => q[c])) - 0.004, Math.max(...d.map((q) => q[c])) + 0.02].map((x) => Math.floor(x / CELL)));
    for (let x = span[0][0]; x <= span[0][1]; x += 1) for (let y = span[1][0]; y <= span[1][1]; y += 1) for (let z = span[2][0]; z <= span[2][1]; z += 1) {
      const key = `${x},${y},${z}`;
      if (cells.has(key)) cells.get(key).push(id); else cells.set(key, [id]);
    }
  }
  const ray = new THREE.Ray();
  const at = new THREE.Vector3();
  let last = 0.1;
  const hit = (dir) => {
    ray.direction.copy(dir);
    let far = 0;
    for (const id of cells.get(cellOf(dir)) || []) {
      if (ray.intersectTriangle(...corners[id], false, at)) far = Math.max(far, at.length());
    }
    return far;
  };
  const reach = (dir) => {
    const far = hit(dir) || (filled ? around(dir) : 0);
    // Between an ear left out and the head there is a slit: as far as just before it.
    if (far) last = far;
    return far || last;
  };
  const spot = (dir, lift = 0) => centre.clone().addScaledVector(dir, reach(dir) + lift);
  // Over a couple of centimetres, not one triangle: braids do not follow facets.
  const facing = (dir) => {
    const side = new THREE.Vector3(0, 1, 0).cross(dir);
    if (side.lengthSq() < 1e-6) side.set(1, 0, 0);
    side.normalize();
    const up = dir.clone().cross(side);
    const near = (axis, k) => spot(dir.clone().addScaledVector(axis, k).normalize());
    const n = near(side, 0.09).sub(near(side, -0.09)).cross(near(up, 0.09).sub(near(up, -0.09))).normalize();
    return n.dot(dir) < 0 ? n.negate() : n;
  };
  /** The middle of what is found around a direction: beside an ear, or over a shoulder, one ray alone goes astray. */
  const evenly = (dir) => {
    const side = new THREE.Vector3(0, 1, 0).cross(dir);
    if (side.lengthSq() < 1e-6) side.set(1, 0, 0);
    side.normalize();
    const up = dir.clone().cross(side);
    const found = [];
    for (const [a, b] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1], [2, 0], [-2, 0], [0, 2], [0, -2]]) found.push(reach(dir.clone().addScaledVector(side, a * 0.07).addScaledVector(up, b * 0.07).normalize()));
    return found.sort((a, b) => a - b)[4];
  };
  /**
   * The same, but only from what is there: across the hole an ear leaves, what
   * the last ray met may be anywhere, and hair laid on it stood out as a plate.
   */
  const around = (dir) => {
    const side = new THREE.Vector3(0, 1, 0).cross(dir);
    if (side.lengthSq() < 1e-6) side.set(1, 0, 0);
    side.normalize();
    const up = dir.clone().cross(side);
    for (const wide of [0.07, 0.16, 0.28, 0.4]) {
      const found = [];
      for (const [a, b] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1], [2, 0], [-2, 0], [0, 2], [0, -2]]) {
        const far = hit(dir.clone().addScaledVector(side, a * wide).addScaledVector(up, b * wide).normalize());
        if (far) found.push(far);
      }
      if (found.length > (wide < 0.3 ? 3 : 0)) return found.sort((a, b) => a - b)[Math.floor((found.length - 1) / 2)];
    }
    return last;
  };
  return { centre, reach, evenly, around, spot, facing };
}

/**
 * One geometry of many braids. Each path is a list of { at, out, size }: where
 * the braid passes, which way is away from the head, and how thick it is there.
 * The V of the plait is drawn on the side that is seen.
 */
export function braided(paths, { width, height, sides, turn, detail, wavy, curl = 0 }) {
  const xyz = [];
  const uv = [];
  const index = [];
  const side = new THREE.Vector3();
  const out = new THREE.Vector3();
  for (const path of paths) {
    const curve = new THREE.CatmullRomCurve3(path.map((p) => p.at));
    const length = curve.getLength();
    const steps = Math.max(6, Math.round((length / turn) * detail));
    const start = xyz.length / 3;
    for (let i = 0; i <= steps; i += 1) {
      const t = curve.getUtoTmapping(i / steps);
      const p = curve.getPoint(t);
      const along = curve.getTangent(t);
      const k = Math.min(path.length - 1.0001, t * (path.length - 1));
      const [one, two] = [path[Math.floor(k)], path[Math.floor(k) + 1]];
      out.copy(one.out).lerp(two.out, k % 1);
      out.addScaledVector(along, -out.dot(along)).normalize();
      side.crossVectors(along, out).normalize();
      // A ringlet winds about the way it falls, wider once it is off the scalp.
      if (curl) { const w = i * 1.5 + start; const c = curl * Math.min(1, i / 6); p.addScaledVector(side, Math.cos(w) * c).addScaledVector(out, (1 + Math.sin(w)) * c); }
      const size = (one.size + (two.size - one.size) * (k % 1)) * (i % 2 || detail < 2 ? 1 : 0.84)
        // A loc is never the same width twice.
        * (wavy ? 0.9 + 0.2 * seededNoise(i * 0.9, start * 0.37, 2) : 1);
      for (let s = 0; s <= sides; s += 1) {
        const w = (s / sides) * Math.PI * 2 - Math.PI;
        const [x, y] = [Math.sin(w) * width * size, Math.cos(w) * height * size];
        xyz.push(p.x + side.x * x + out.x * y, p.y + side.y * x + out.y * y, p.z + side.z * x + out.z * y);
        uv.push(0.5 + w / Math.PI, (i / steps) * (length / turn / 2));
      }
    }
    const ring = sides + 1;
    for (let i = 0; i < steps; i += 1) {
      for (let s = 0; s < sides; s += 1) {
        const a = start + i * ring + s;
        index.push(a, a + 1, a + ring, a + 1, a + ring + 1, a + ring);
      }
    }
  }
  return geometryOf(xyz, uv, index);
}

/** Straight down from where a braid leaves the head, never into the neck or the shoulders. */
function hang(path, surface, length, { floor, size, stepsOf = 0.03, inward = 0 }) {
  const last = path[path.length - 1];
  const out = last.out.clone().setY(0).normalize();
  let p = last.at.clone();
  const steps = Math.max(1, Math.round(length / stepsOf));
  const step = Math.max(0, length) / steps;
  for (let i = 1; i <= steps; i += 1) {
    const next = p.clone().addScaledVector(out, -inward * step).setY(p.y - step);
    const d = next.clone().sub(surface.centre);
    const away = d.length();
    d.normalize();
    const skin = surface.reach(d) + size;
    if (away < skin && away > skin - 0.04) next.copy(surface.centre).addScaledVector(d, skin);
    const stop = floor(next.x, next.z) + size;
    if (next.y < stop) {
      // Down to the shoulder itself, or the ends came out as a staircase.
      if (p.y - stop > 0.004) path.push({ at: next.setY(stop), out, size: 0.6 });
      break;
    }
    path.push({ at: next, out, size: i === steps ? 0.6 : 1 });
    p = next;
  }
  return path;
}

/** The top of the shoulders and chest under each spot, for hair to stop at. */
export function shouldersUnder(points, centre) {
  const top = new Map();
  const key = (x, z) => `${Math.round(x / 0.02)},${Math.round(z / 0.02)}`;
  for (let i = 0; i < points.length; i += 3) {
    const y = points[i + 1];
    if (y > centre.y - 0.17 || y < centre.y - 0.5) continue;
    const k = key(points[i], points[i + 2]);
    if (!(top.get(k) > y)) top.set(k, y);
  }
  return (x, z) => top.get(key(x, z)) ?? -Infinity;
}

// Rows, as slices of the head from front to back. ROW_LEAN is how far to the
// side the outermost goes; toward the nape they close in, as the head does.
const ROWS = 15;
const ROW_LEAN = 1.4;
const closing = (a) => 1 - 0.25 * smooth((a - 2.7) / 1.2);
const rowPoint = (lean, a) => {
  const l = lean * closing(a);
  return new THREE.Vector3(Math.sin(l), Math.cos(l) * Math.sin(a), Math.cos(l) * Math.cos(a));
};

/**
 * Rows braided flat against the scalp, from the forehead to the nape: thin
 * where hair is first picked up, and with a little loose at the end.
 */
export function cornrows(surface, grows, { floor = () => -Infinity, tail = 0.06 } = {}) {
  const [width, height] = [0.0066, 0.0046];
  const paths = [];
  for (let r = 0; r < ROWS; r += 1) {
    const lean = ((r / (ROWS - 1)) * 2 - 1) * ROW_LEAN;
    let run = [];
    let best = [];
    for (let a = 0; a < 4.4; a += 0.03) {
      const d = rowPoint(lean, a);
      if (grows(surface.spot(d))) run.push(d); else run = [];
      if (run.length > best.length) best = run;
    }
    // A slip of a row beside the ear is no row: at least 2 cm.
    if (best.length * 0.03 * Math.cos(lean) * 0.09 < 0.02) continue;
    const kept = best.filter((_, i) => i % 4 === 0 || i === best.length - 1);
    const path = kept.map((d, i) => {
      const out = surface.facing(d);
      const size = 0.4 + 0.6 * smooth(i / 3);
      // A third of it below the skin line: it is made of the hair it lies on.
      return { at: surface.spot(d).addScaledVector(out, height * size * 0.35), out, size };
    });
    paths.push(hang(path, surface, tail, { floor, size: height, stepsOf: 0.015 }));
  }
  return braided(paths, { width, height, sides: 8, turn: 0.012, detail: 2 });
}

/** Between two rows, 0 on the parting itself, in metres. */
export function rowParting(d) {
  const a = Math.atan2(d.y, d.z);
  const lean = Math.asin(Math.min(1, Math.max(-1, d.x))) / closing(a < -1.5 ? a + Math.PI * 2 : a);
  const at = ((lean / ROW_LEAN + 1) / 2) * (ROWS - 1);
  if (at < -0.5 || at > ROWS - 0.5) return 1;
  return Math.abs(at - Math.floor(at) - 0.5) * ((2 * ROW_LEAN) / (ROWS - 1)) * 0.09;
}

// Box braids: rings of sections around a crown set a little back, as they are parted.
const CROWN = new THREE.Vector3(0, 1, -0.3).normalize();
const FRONT = new THREE.Vector3(0, 0.3, 1).normalize();
const RIGHT = new THREE.Vector3().crossVectors(CROWN, FRONT);
const RING = 0.2;
const inRing = (k) => Math.max(4, 2 * Math.round((Math.PI * Math.sin((k + 0.5) * RING)) / RING));
// Laid like bricks: in line, the partings joined into one bare strip down the back.
const brick = (k) => (k % 2) / 2;
const around = (d) => ({ down: Math.acos(Math.min(1, Math.max(-1, d.dot(CROWN)))), turn: Math.atan2(d.dot(RIGHT), d.dot(FRONT)) });
const fromCrown = (down, turn) => new THREE.Vector3()
  .addScaledVector(CROWN, Math.cos(down))
  .addScaledVector(FRONT, Math.sin(down) * Math.cos(turn))
  .addScaledVector(RIGHT, Math.sin(down) * Math.sin(turn));

/** Between two sections, 0 on the parting itself, in metres. */
export function boxParting(d) {
  const { down, turn } = around(d);
  const k = Math.floor(down / RING);
  const wide = (Math.PI * 2) / inRing(k);
  const t = (turn + Math.PI) / wide - brick(k);
  const across = Math.abs(t - Math.round(t)) * wide * Math.sin(down);
  return Math.min(Math.abs(down / RING - Math.round(down / RING)) * RING, across) * 0.09;
}

/**
 * One braid from the middle of every section, falling beside and behind the
 * face, all to about the same height. The lowest are laid first and each lies on those
 * already there, so that none floats and none goes through another.
 */
export function boxBraids(surface, grows, { floor = () => -Infinity, length = 0.2, radius = 0.0047, round = false, curl = 0 } = {}) {
  const random = seeded(7);
  const roots = [];
  for (let k = 0; k * RING < 2.6; k += 1) {
    const n = inRing(k);
    for (let i = 0; i < n; i += 1) {
      // At the hairline a section is cut short: the braid starts from what is left of it.
      const seen = [];
      for (const u of [0.2, 0.5, 0.8]) for (const v of [0.2, 0.5, 0.8]) {
        const d = fromCrown((k + u) * RING, ((i + v + brick(k)) / n) * Math.PI * 2 - Math.PI);
        if (grows(surface.spot(d))) seen.push(d);
      }
      if (seen.length > 2) roots.push(seen.reduce((t, d) => t.add(d), new THREE.Vector3()).normalize());
    }
  }
  roots.sort((a, b) => a.y - b.y);
  // Less heaped in front, where a pile stuck out over the forehead like a peak.
  const most = (d) => 0.018 - 0.012 * smooth(d.z / 0.5);
  const heaped = new Map();
  const bin = (d) => [d.x, d.y, d.z].map((c) => Math.round(c / 0.085)).join();
  const paths = roots.map((from) => {
    const { turn } = around(from);
    const side = Math.abs(turn) < 0.05 ? Math.sign(random() - 0.5) : Math.sign(turn);
    // Kept off the face: whatever starts in front lands by the ear.
    const lands = 1.5 + 1.62 * (Math.abs(turn) / Math.PI) ** 0.85 + (random() - 0.5) * 0.08;
    const to = new THREE.Vector3(Math.sin(side * lands), -0.06, Math.cos(lands)).normalize();
    const angle = from.angleTo(to);
    const steps = Math.max(3, Math.round(angle / 0.13));
    const ways = Array.from({ length: steps + 1 }, (_, i) => {
      const t = i / steps;
      return from.clone().multiplyScalar(Math.sin((1 - t) * angle)).addScaledVector(to, Math.sin(t * angle)).normalize();
    });
    const under = ways.map((d) => heaped.get(bin(d)) || 0);
    const lift = under.map((h, i) => {
      const near = under.slice(Math.max(0, i - 2), i + 3);
      const even = Math.max(h, near.reduce((x, y) => x + y, 0) / near.length);
      // Leaves the scalp from the root itself, and climbs no faster than it can bend.
      return Math.min(even, Math.max(0, i - 1) * 0.13 * 0.09 * 0.5, most(ways[i]));
    });
    ways.forEach((d, i) => heaped.set(bin(d), Math.max(under[i], lift[i] + radius * 1.5)));
    const path = ways.map((d, i) => {
      const out = surface.facing(d);
      // Out of the scalp little by little: full size at once, the roots along the
      // top stood up like a crest.
      const size = [0.4, 0.75][i] ?? 1;
      return { at: surface.spot(d).addScaledVector(out, lift[i] + radius * [-0.3, 0.5, 0.9][Math.min(i, 2)]), out, size };
    });
    const last = path[path.length - 1].at;
    // Longer behind, where no shoulder is in the way.
    const end = surface.centre.y - length - 0.035 * smooth((lands - 2.1) / 0.8) + random() * 0.012;
    return hang(path, surface, last.y - end, { floor, size: radius, inward: 0.08 });
  });
  return braided(paths, { width: radius, height: radius, sides: curl ? 4 : round ? 6 : 5, turn: 0.012, detail: curl ? 1.5 : 0.7, wavy: round, curl });
}

/**
 * Two puffs, or one on top: the hair brought up to a band and let out round.
 * @returns {{solid: THREE.BufferGeometry, loose: THREE.BufferGeometry, bands: THREE.BufferGeometry}}
 */
export function puffs(surface, { size = 0.047, one = false } = {}) {
  const balls = (one ? [0] : [-1, 1]).map((s) => {
    const d = new THREE.Vector3(s * 0.78, 0.66, one ? -0.12 : -0.28).normalize();
    const root = surface.spot(d);
    const ball = new THREE.IcosahedronGeometry(size, 3);
    ball.deleteAttribute('uv');
    ball.deleteAttribute('normal');
    const welded = mergeVertices(ball);
    const at = root.clone().addScaledVector(d, size * 0.72);
    const position = Array.from({ length: welded.attributes.position.count }, (_, i) => new THREE.Vector3().fromBufferAttribute(welded.attributes.position, i).multiplyScalar(0.82).add(at));
    const faces = Array.from({ length: welded.index.count / 3 }, (_, f) => [0, 1, 2].map((c) => welded.index.getX(f * 3 + c)));
    // No hairline on a ball: every spot of it is far from one.
    const puff = coilyHair({ position, faces, spot: position.map(() => [0, 0]), edge: new Float32Array(position.length).fill(1) }, at, { depth: size * 0.34, layers: 4, all: true });
    const band = new THREE.TorusGeometry(size * 0.5, size * 0.12, 8, 24).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), d)).translate(...root.addScaledVector(d, size * 0.1));
    return { ...puff, band };
  });
  const both = (part) => mergeGeometries(balls.map((b) => b[part]));
  return { solid: both('solid'), loose: both('loose'), bands: both('band') };
}

// These pictures are light and tinted with the colour of hair that is chosen
// (hairTint): drawn dark, that choice did nothing on coils, locs and braids.
const tone = (...rgb) => `rgb(${rgb.map((v) => Math.min(255, Math.round(50 + v * 1.9))).join()})`;

/** The colour to lay over them. Black hair keeps some light, or its coils could not be seen. */
export function hairTint(hex) {
  const c = new THREE.Color(hex);
  for (const k of ['r', 'g', 'b']) c[k] = (c[k] * 5) / (1 + 4 * c[k]);
  return c;
}

/** The picture for coils: little rings, light over dark, with gaps or without. */
export function drawCoils(size, gaps) {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!gaps) { ctx.fillStyle = tone(21, 20, 19); ctx.fillRect(0, 0, size, size); }
  const random = seeded(11);
  ctx.lineCap = 'round';
  const count = gaps ? 950 : 1700;
  for (let i = 0; i < count; i += 1) {
    const x = random() * size;
    const y = random() * size;
    const r = size * (0.008 + random() * 0.013);
    const l = 26 + Math.round((i / count) * 52 + random() * 22);
    const turn = random() * 6.3;
    const arc = 3.2 + random() * 2.6;
    ctx.strokeStyle = tone(l, l, l);
    ctx.lineWidth = size * (gaps ? 0.0085 : 0.0052);
    // Again past each border, so that the tile has none.
    for (const dx of [-size, 0, size]) for (const dy of [-size, 0, size]) {
      if (x + dx < -r * 2 || x + dx > size + r * 2 || y + dy < -r * 2 || y + dy > size + r * 2) continue;
      ctx.beginPath();
      ctx.arc(x + dx, y + dy, r, turn, turn + arc);
      ctx.stroke();
    }
  }
  return canvas;
}

/** The picture for a loc: matted hair, its strands wound around. */
export function drawLoc(size) {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = tone(23, 22, 21);
  ctx.fillRect(0, 0, size, size);
  const random = seeded(13);
  for (let i = 0; i < 620; i += 1) {
    const [x, y, l] = [random() * size, random() * size, 26 + random() * 50];
    const [dx, dy] = [size * (0.08 + random() * 0.14), size * (0.03 + random() * 0.1)];
    ctx.strokeStyle = tone(l, l, l);
    ctx.lineWidth = size * (0.004 + random() * 0.008);
    for (const ox of [-size, 0, size]) for (const oy of [-size, 0, size]) {
      ctx.beginPath();
      ctx.moveTo(x + ox, y + oy);
      ctx.quadraticCurveTo(x + ox + dx * 0.5, y + oy + dy * 0.1, x + ox + dx, y + oy + dy);
      ctx.stroke();
    }
  }
  // Dark where one loc meets the next, or many side by side were one curtain.
  const round = ctx.createLinearGradient(0, 0, size, 0);
  [[0, 0.85], [0.3, 0.12], [0.5, 0], [0.7, 0.12], [1, 0.85]].forEach(([at, dark]) => round.addColorStop(at, `rgba(8,6,5,${dark})`));
  ctx.fillStyle = round;
  ctx.fillRect(0, 0, size, size);
  return canvas;
}

/** The picture for a braid: strands crossing in a V, dark where they tuck under. */
export function drawBraid(size) {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = tone(12, 11, 11);
  ctx.fillRect(0, 0, size, size);
  const random = seeded(5);
  for (let row = -1; row <= 2; row += 1) {
    for (const side of [0, 1]) {
      for (let k = 0; k < 26; k += 1) {
        const at = k / 26;
        const l = 24 + 46 * Math.sin(at * Math.PI) + random() * 14;
        ctx.strokeStyle = tone(l, l, l);
        ctx.lineWidth = size * 0.018;
        const y = (row + side * 0.5 + at * 0.44) * size;
        ctx.beginPath();
        ctx.moveTo(side ? size : 0, y - size * 0.22);
        ctx.quadraticCurveTo(size * (side ? 0.72 : 0.28), y, size * 0.5, y + size * 0.16);
        ctx.stroke();
      }
    }
  }
  return canvas;
}
