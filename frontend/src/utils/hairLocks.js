import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { braided, seeded } from './hairShapes';

/**
 * Locks of hair laid over a cap of it, and what can be tied from them.
 *
 * The short styles were a cap alone, the hair drawn on it: from any side the
 * outline was a smooth ball, a helmet (Jorge, 2026-12-25). A few hundred flat
 * locks, combed the way each style goes, break the outline and catch the light.
 */

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const smooth = (t) => { const x = Math.min(1, Math.max(0, t)); return x * x * (3 - 2 * x); };

/**
 * How each style is combed. `way` is where a lock goes from a spot of the head
 * (x to the left, y up, z to the face), `stand` how much of it leaves the head.
 */
const back = (d) => V(d.x * 0.15, 0.3, -1);
const forward = (d) => V(d.x * 0.2, -0.25, 0.9);
const down = (d) => V(d.x * 0.1, -1, d.z > 0 ? 0.1 : -0.25);
// From the hairline up, between the temples: what a barber leaves longer.
const crown = (d) => smooth((d.y - 0.12) / 0.3) * (1 - smooth((Math.abs(d.x) - 0.6) / 0.22));
const onTop = (top, side) => (d) => { const t = crown(d); return top(d).multiplyScalar(t).addScaledVector(side(d), 1 - t); };
export const COMBS = {
  fade: { count: 1100, length: 0.019, lift: 0.0018, width: 0.0055, way: onTop((d) => V(d.x * 1.2, 1, -0.1), down), stand: (d) => 0.22 * crown(d), loose: 0.45 },
  slick: { count: 900, length: 0.05, lift: 0.004, width: 0.008, way: onTop(back, down), stand: (d) => 0.1 * crown(d), loose: 0.16 },
  quiff: { count: 950, length: 0.042, lift: 0.004, width: 0.0075, way: onTop(() => V(-0.2, 0.8, -0.7), down), stand: (d) => 0.55 * crown(d) * smooth((d.z + 0.1) / 0.7), loose: 0.24 },
  peak: { count: 900, length: 0.042, lift: 0.0025, width: 0.007, way: back, stand: () => 0.02, loose: 0.12 },
  short: { count: 1100, length: 0.032, lift: 0.005, width: 0.0075, way: onTop(forward, down), stand: (d) => 0.16 * crown(d), loose: 0.5 },
  wavy: { count: 1000, length: 0.042, lift: 0.01, width: 0.008, way: onTop(() => V(-0.6, 0.3, -0.5), down), stand: (d) => 0.22 * crown(d), loose: 0.7, wave: 0.004 },
  bowl: { count: 800, length: 0.04, lift: 0.0025, width: 0.008, way: (d) => V(d.x, -0.7, d.z), stand: () => 0.02, loose: 0.16, over: 0.004 },
  // Of their own, over the cap of another.
  spiky: { count: 850, length: 0.034, lift: 0.002, width: 0.0085, way: onTop((d) => V(d.x * 0.6, 1, 0.35), down), stand: (d) => 0.12 + 0.8 * crown(d), loose: 0.5 },
  mohawk: { count: 4200, length: 0.058, lift: 0, width: 0.013, way: (d) => V(0, 1, -0.45 + d.z * 0.3), stand: () => 1, loose: 0.22, keep: (d) => Math.abs(d.x) < 0.17 && d.y > -0.05 },
  sidepart: { count: 1050, length: 0.06, lift: 0.009, width: 0.0085, way: onTop((d) => (d.x > 0.34 ? V(0.8, -0.6, -0.35) : V(-1, 0.25, -0.55 + 0.2 * d.z)), down), stand: (d) => (d.x > 0.34 ? 0 : 0.16 * crown(d)), loose: 0.16, wave: 0.0015 },
  // Up to the knot, from all around.
  topknot: { count: 1500, length: 0.055, lift: 0.0025, width: 0.0085, way: (d) => V(0, 0.93, -0.36).sub(d), stand: () => 0.02, loose: 0.07, keep: (d) => d.dot(V(0, 0.93, -0.36)) < 0.93 },
  onebraid: { count: 1500, length: 0.05, lift: 0.0025, width: 0.0085, way: (d) => V(0, -0.36, -0.93).sub(d), stand: () => 0.01, loose: 0.08 },
  // What is left at the sides and back; and some of it all over, with the temples bare.
  balding: { count: 1500, length: 0.022, lift: 0.002, width: 0.0055, way: (d) => V(d.x * 0.1, -1, d.z > 0 ? -0.1 : -0.3), stand: () => 0.01, loose: 0.4, bare: (d) => smooth((d.y - 0.27 - 0.1 * smooth(-d.z) + 0.16 * smooth((d.z - 0.15) / 0.35)) / 0.13) },
  thinning: { count: 1700, length: 0.034, lift: 0.0015, width: 0.0042, way: onTop(back, down), stand: () => 0.01, loose: 0.35, thin: 0.5, bare: (d) => Math.max(smooth((Math.abs(d.x) - 0.2) / 0.16) * smooth((d.z - 0.42) / 0.14) * smooth((d.y - 0.2) / 0.1), 0.75 * smooth(1.25 - d.distanceTo(V(0, 0.93, -0.36)) / 0.4)) },
  curlytop: { count: 1250, length: 0.032, lift: 0.008, width: 0.0095, way: (d) => V(d.x, 0.1, d.z), stand: (d) => 0.15 + 0.4 * crown(d), loose: 1.3, curl: 0.0055, keep: (d) => crown(d) > 0.15 || (d.z < -0.35 && d.y > -0.3) },
};

/**
 * @param {{points: ArrayLike<number>, index: ArrayLike<number>, above?: ArrayLike<number>}} cap  the hair they start from, in the world
 *   `above`: how far each of its vertices is over the line where that hair ends
 * @param {object} surface  the head under it (headSurface of hairShapes.js)
 * @param {number} size     of this head against an adult's
 */
export function hairLocks({ points, index, above = null }, surface, { count, length, lift, width, way, stand, loose = 0.3, wave = 0, curl = 0, keep = () => true, over = -0.009, bare = null, thin = 0 }, size = 1) {
  const random = seeded(29);
  const { centre } = surface;
  const [a, b, c] = [V(), V(), V()];
  const sums = [];
  let total = 0;
  for (let f = 0; f < index.length; f += 3) {
    [a, b, c].forEach((p, k) => p.fromArray(points, index[f + k] * 3));
    total += b.clone().sub(a).cross(c.clone().sub(a)).length();
    sums.push(total);
  }
  // Where the cap is, by which way it is from the middle of the head.
  const BIN = 0.07;
  const covered = new Set();
  const over3 = (f, p, q, r) => (above ? above[index[f]] * p + above[index[f + 1]] * q + above[index[f + 2]] * r : 1);
  const bin = (d) => [d.x, d.y, d.z].map((x) => Math.round(x / BIN)).join();
  for (let f = 0; f < index.length; f += 3) {
    [a, b, c].forEach((p, k) => p.fromArray(points, index[f + k] * 3).sub(centre));
    for (let i = 0; i <= 4; i += 1) for (let k = 0; k <= 4 - i; k += 1) if (over3(f, i / 4, k / 4, 1 - (i + k) / 4) > -0.002) covered.add(bin(V().addScaledVector(a, i / 4).addScaledVector(b, k / 4).addScaledVector(c, 1 - (i + k) / 4).normalize()));
  }
  const STEPS = curl ? 12 : 4;
  const out = { position: [], normal: [], uv: [], color: [], index: [] };
  for (let n = 0; n < count; n += 1) {
    const at = random() * total;
    let [low, high] = [0, sums.length - 1];
    while (low < high) { const m = (low + high) >> 1; if (sums[m] < at) low = m + 1; else high = m; }
    let [u, v] = [random(), random()];
    if (u + v > 1) [u, v] = [1 - u, 1 - v];
    // The cap goes on past where its picture ends: from there, locks grew out of the forehead.
    if (over3(low * 3, 1 - u - v, u, v) < 0.001) continue;
    [a, b, c].forEach((p, k) => p.fromArray(points, index[low * 3 + k] * 3));
    const root = a.multiplyScalar(1 - u - v).addScaledVector(b, u).addScaledVector(c, v).sub(centre);
    const d = root.clone().normalize();
    const [turn, longer, shade, phase] = [random() - 0.5, 0.75 + random() * 0.5, 0.7 + random() * 0.3, random() * 6.3];
    if (!keep(d) || (bare && bare(d) > shade * 3.33 - 2.33)) continue;
    const own = thin ? 0 : Math.max(0, root.length() - surface.around(d));
    const along = way(d).addScaledVector(d, -way(d).dot(d)).normalize().applyAxisAngle(d, turn * loose * 2);
    const side = along.clone().cross(d).normalize();
    const up = stand(d);
    const long = length * longer * size;
    // One that would end past the hairline hung on the cheek or over the eyes.
    if ((up < 0.5 || curl) && !covered.has(bin(root.clone().addScaledVector(along, Math.max(0, long - over)).normalize()))) continue;
    const start = out.position.length / 3;
    let far = root.length();
    for (let i = 0; i <= STEPS; i += 1) {
      const t = i / STEPS;
      const flat = Math.sqrt(Math.max(0, 1 - up * up));
      const swing = wave * Math.sin(t * 7 + phase) + curl * Math.sin(t * 13 + phase);
      const p = root.clone().addScaledVector(along, long * t * flat).addScaledVector(side, swing * size);
      const e = p.clone().normalize();
      // It keeps to the head it goes over, and bows out in the middle.
      far = surface.around(e) + own + (0.0008 + lift * Math.sin(Math.PI * t ** 0.8) * longer + (curl ? curl * (1 + Math.cos(t * 13 + phase)) * t : 0)) * size + long * t * up;
      p.copy(e).multiplyScalar(far).add(centre);
      const w = (width * size * (curl ? 0.85 : [0.75, 1, 0.9, 0.62, 0.2][i])) / 2;
      for (const s of [-1, 1]) {
        out.position.push(p.x + side.x * w * s, p.y + side.y * w * s, p.z + side.z * w * s);
        const lit = e.clone().addScaledVector(side, 0.45 * s).addScaledVector(along, up * 0.4).normalize();
        out.normal.push(lit.x, lit.y, lit.z);
        out.uv.push(s < 0 ? 0 : 1, t);
        out.color.push(shade, shade, shade);
      }
      if (i) { const k = start + i * 2; out.index.push(k - 2, k - 1, k, k - 1, k + 1, k); }
    }
  }
  const g = new THREE.BufferGeometry();
  for (const name of ['position', 'normal', 'color']) g.setAttribute(name, new THREE.Float32BufferAttribute(out[name], 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(out.uv, 2));
  g.setIndex(out.index);
  return g;
}

/** The picture of a lock: strands from the root to a ragged tip. */
export function drawLock(size) {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const random = seeded(17);
  ctx.lineCap = 'round';
  for (let i = 0; i < 90; i += 1) {
    const x = (0.06 + 0.88 * random()) * size;
    const l = 130 + random() * 110;
    ctx.strokeStyle = `rgb(${l},${l},${l})`;
    ctx.lineWidth = size * (0.012 + random() * 0.03);
    ctx.beginPath();
    ctx.moveTo(x, -size * 0.05);
    ctx.quadraticCurveTo(x + (random() - 0.5) * size * 0.1, size * 0.5, x + (size / 2 - x) * 0.3 + (random() - 0.5) * size * 0.1, size * (0.72 + random() * 0.32));
    ctx.stroke();
  }
  return canvas;
}

const tie = (at, way, r) => new THREE.TorusGeometry(r, r * 0.36, 8, 24)
  .applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V(0, 0, 1), way)).translate(...at);

/** A tail from the back of the head: out from its band, then down behind the neck. */
export function ponytail(surface, size = 1, { long = 1, full = 1 } = {}) {
  const d = V(0, 0.42, -0.9).normalize();
  const root = surface.spot(d);
  const random = seeded(31);
  const middle = new THREE.CatmullRomCurve3([[0, 0, 0], [0, 0.012, -0.03], [0, -0.004, -0.055], [0, -0.07, -0.068], [0, -0.15, -0.058], [0, -0.225, -0.05]].map(([x, y, z]) => V(x, Math.min(y, y * long), z).multiplyScalar(size).add(root)));
  const parts = [];
  const STEPS = 9;
  for (let n = 0; n < 90; n += 1) {
    const turn = (n / 90) * Math.PI * 2 * 7.3;
    const deep = Math.sqrt((n + 1) / 90);
    const [ends, shade] = [0.82 + random() * 0.18, 0.7 + 0.3 * random() * deep + 0.1 * deep];
    const g = { position: [], normal: [], uv: [], color: [], index: [] };
    for (let i = 0; i <= STEPS; i += 1) {
      const t = (i / STEPS) * ends;
      const p = middle.getPoint(t);
      const along = middle.getTangent(t);
      const side = V(1, 0, 0);
      const out = side.clone().cross(along).normalize();
      const wide = (0.004 + 0.024 * Math.sin(Math.PI * Math.min(1, t * 0.95 + 0.08) ** 0.75) * full) * size * deep;
      const lay = side.clone().multiplyScalar(Math.cos(turn)).addScaledVector(out, Math.sin(turn));
      p.addScaledVector(lay, wide);
      const across = along.clone().cross(lay).normalize();
      const w = 0.0085 * size * (i === STEPS ? 0.3 : 1);
      for (const s of [-1, 1]) {
        g.position.push(...p.clone().addScaledVector(across, w * s));
        g.normal.push(...lay.clone().addScaledVector(across, 0.4 * s).normalize());
        g.uv.push(s < 0 ? 0 : 1, i / STEPS);
        g.color.push(shade, shade, shade);
      }
      if (i) { const k = i * 2; g.index.push(k - 2, k - 1, k, k - 1, k + 1, k); }
    }
    const geometry = new THREE.BufferGeometry();
    for (const name of ['position', 'normal', 'color']) geometry.setAttribute(name, new THREE.Float32BufferAttribute(g[name].map((x) => (name === 'color' ? Math.min(1, x) : x)), 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(g.uv, 2));
    geometry.setIndex(g.index);
    parts.push(geometry);
  }
  return { locks: mergeGeometries(parts), bands: tie(root.clone().addScaledVector(d, 0.008 * size), d, 0.0125 * size) };
}

/** Two plaits from behind the ears, down to the front of the shoulders. */
export function twoBraids(surface, floor, size = 1, long = 1) {
  const paths = [];
  const bands = [];
  for (const s of [-1, 1]) {
    const d = V(s * 0.78, -0.42, -0.5).normalize();
    const root = surface.centre.clone().addScaledVector(d, surface.around(d));
    const path = [{ at: root.clone().addScaledVector(d, -0.006), out: d, size: 0.75 }];
    const r = 0.0125 * size;
    for (let i = 1; i <= 9; i += 1) {
      const t = i / 9;
      const at = root.clone().add(V(s * (0.012 + 0.012 * smooth(t * 2)), -0.17 * long * t, 0.012 * t).multiplyScalar(size));
      const stop = floor(at.x, at.z) + r;
      if (at.y < stop) { path.push({ at: at.setY(stop), out: V(s, 0, 0.4).normalize(), size: 0.7 }); break; }
      path.push({ at, out: V(s, 0, 0.4).normalize(), size: 1 - 0.3 * t });
    }
    const [last, before] = [path.at(-1).at, path.at(-2).at];
    bands.push(tie(before.clone().lerp(last, 0.6), last.clone().sub(before).normalize(), 0.0085 * size));
    paths.push(path);
  }
  return { braids: braided(paths, { width: 0.0125 * size, height: 0.0105 * size, sides: 10, turn: 0.02 * size, detail: 3 }), bands: mergeGeometries(bands) };
}
