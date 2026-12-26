import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { braided, seeded } from './hairShapes';

/**
 * Hair that falls: straight, wavy or curly, from a parting down to any length.
 *
 * Of 28 styles only two were long and none was both long and wavy or curly
 * (2026-12-26). The two came whole from another head; these are made lock by
 * lock on whatever head it is, so their length and body can be chosen.
 */

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const smooth = (t) => { const x = Math.min(1, Math.max(0, t)); return x * x * (3 - 2 * x); };
const CROWN = V(0, 1, -0.3).normalize();
const STEP = 0.02;

/** How each is made. `length` is from the middle of the head down, about 0.14 to the chin. */
export const FALLS = {
  bob: { length: 0.125, lift: 0.017, tuck: 0.35, fringe: true },
  lob: { length: 0.185, lift: 0.014, tuck: 0.12, part: 0.25 },
  longwavy: { length: 0.33, lift: 0.018, wave: 0.009, part: 0.2 },
  longcurly: { length: 0.29, lift: 0.024, curl: 0.0085, width: 0.0175, spread: 0.25 },
  longcoily: { length: 0.22, lift: 0.046, curl: 0.0068, width: 0.0185, spread: 1.1, tight: 1.3 },
  longstraight: { length: 0.35, lift: 0.012 },
  halfup: { length: 0.3, lift: 0.012, wave: 0.004, tied: true },
};

/** Where what is gathered at the back of the head is tied. */
const KNOT = V(0, 0.38, -0.92).normalize();

const between = (from, to, t) => {
  const angle = from.angleTo(to);
  if (angle < 0.01) return to.clone();
  return from.clone().multiplyScalar(Math.sin((1 - t) * angle)).addScaledVector(to, Math.sin(t * angle)).normalize();
};

/** Down from the head to `end`, over the shoulders and not through them: in front or behind, as `way` says. */
function fall(path, surface, floor, end, { way, tuck, spread, size }) {
  const out = path.at(-1).out.clone().setY(0).normalize();
  let p = path.at(-1).at.clone();
  const high = p.y;
  const total = Math.max(0.001, high - end);
  // The highest near it: between two points of the shoulder it went through the cloth.
  const under = ({ x, z }) => Math.max(floor(x, z), floor(x + 0.013, z), floor(x - 0.013, z), floor(x, z + 0.013), floor(x, z - 0.013));
  for (let n = 1; p.y > end + 0.002; n += 1) {
    const next = p.clone().setY(Math.max(end, p.y - STEP * size));
    const t = (high - next.y) / total;
    next.addScaledVector(out, (spread * 0.35 - tuck * t * t) * (p.y - next.y));
    const d = next.clone().sub(surface.centre);
    const away = d.length();
    d.normalize();
    const skin = surface.around(d) + 0.006 * size;
    if (d.y > -0.8 && away < skin) next.copy(surface.centre).addScaledVector(d, skin);
    // A little at a time, so that it lies on a shoulder and does not jump off it.
    let moved = 0;
    while (under(next) + 0.011 > next.y && moved < 0.085 * size) { next.z += way * 0.004 * size; moved += 0.004 * size; }
    if (under(next) + 0.006 > next.y && moved >= 0.085 * size) break;
    path.push({ at: next, out });
    p = next;
  }
  return path;
}

/** Flat locks along paths of { at, out }, lit as the mass of hair they are part of. */
function ribbons(paths, { width, wave, curl, size, tight = 1 }) {
  const out = { position: [], normal: [], uv: [], color: [], index: [] };
  const side = V();
  const lit = V();
  for (const { path, shade, phase, wide, turns = 1 } of paths) {
    const curve = new THREE.CatmullRomCurve3(path.map((q) => q.at));
    const long = curve.getLength();
    const steps = Math.max(5, Math.min(64, Math.round(long / ((curl ? 0.0062 / tight : wave ? 0.014 : 0.028) * size))));
    const start = out.position.length / 3;
    for (let i = 0; i <= steps; i += 1) {
      const t = curve.getUtoTmapping(i / steps);
      const p = curve.getPoint(t);
      const along = curve.getTangent(t);
      const k = Math.min(path.length - 1.0001, t * (path.length - 1));
      const away = path[Math.floor(k)].out.clone().lerp(path[Math.floor(k) + 1].out, k % 1);
      away.addScaledVector(along, -away.dot(along)).normalize();
      side.crossVectors(along, away).normalize();
      const down = (i / steps) * long;
      const free = smooth((down - 0.03 * size) / (0.09 * size));
      if (wave) {
        const w = down / (0.0155 * size) + phase;
        p.addScaledVector(side, Math.sin(w) * wave * size * free).addScaledVector(away, (1 + Math.cos(w)) * wave * 0.5 * size * free);
      }
      if (curl) {
        // Each its own way round and its own tightness: alike, they made one woven cloth.
        const w = (down / (0.0062 * size)) * turns + phase;
        const r = curl * size * (0.25 + 0.75 * free);
        p.addScaledVector(side, Math.cos(w) * r).addScaledVector(away, (1 + Math.sin(w)) * r);
      }
      const w = (width * wide * size * (i === steps ? 0.35 : i === 0 ? 0.7 : 1)) / 2;
      for (const s of [-1, 1]) {
        out.position.push(p.x + side.x * w * s, p.y + side.y * w * s, p.z + side.z * w * s);
        lit.copy(away).addScaledVector(side, 0.4 * s).normalize();
        out.normal.push(lit.x, lit.y, lit.z);
        // The picture frays at its end only: the rest of a long lock is its upper part, stretched.
        out.uv.push(s < 0 ? 0 : 1, i / steps < 0.75 ? (i / steps) * 0.7 : 0.525 + (i / steps - 0.75) * 1.9);
        out.color.push(shade, shade, shade);
      }
      if (i) { const at = start + i * 2; out.index.push(at - 2, at - 1, at, at - 1, at + 1, at); }
    }
  }
  const g = new THREE.BufferGeometry();
  for (const name of ['position', 'normal', 'color']) g.setAttribute(name, new THREE.Float32BufferAttribute(out[name], 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(out.uv, 2));
  g.setIndex(out.index);
  return g;
}

/**
 * @param {object} surface  the head (headSurface of hairShapes.js)
 * @param {(spot: THREE.Vector3) => boolean} grows
 * @param {object} style    one of FALLS, its length and lift as chosen
 */
export function looseHair(surface, grows, { length, lift, wave = 0, curl = 0, width = 0.019, tuck = 0, spread = 0, part = 0, fringe = false, tied = false, tight = 1 }, { floor = () => -Infinity, size = 1 } = {}) {
  const random = seeded(41);
  const paths = [];
  // Fewer and wider where each winds: a phone draws all of them.
  const COUNT = curl ? 570 : 880;
  // Evenly over the whole ball, and what falls where hair grows is kept.
  const roots = Array.from({ length: COUNT }, (_, n) => {
    const y = 1 - (2 * (n + 0.5)) / COUNT;
    const turn = n * 2.399963 + random() * 0.1;
    return V(Math.sqrt(1 - y * y) * Math.sin(turn), y, Math.sqrt(1 - y * y) * Math.cos(turn));
  });
  // And along the parting, on both sides: with none right there it was a bare patch.
  if (!tied) for (let a = 0.35; a < 1.7; a += 0.045) for (const s of [-1, 1]) roots.push(V(part * smooth(Math.cos(a) + 0.3) + s * 0.035, Math.sin(a), Math.cos(a)).normalize());
  for (const [n, from] of roots.entries()) {
    if (!grows(surface.spot(from))) continue;
    const [shade, tall, phase, ends] = [0.68 + random() * 0.32, random(), random(), random()];
    // Around the crown, 0 in front and PI behind, the parting being where the sides change.
    const flat = from.clone().addScaledVector(CROWN, -from.dot(CROWN));
    const about = Math.atan2(from.x - part * smooth(from.z + 0.3), flat.dot(V(0, 0.3, 1).normalize()));
    const s = Math.abs(about) < 0.03 ? Math.sign(random() - 0.5) : Math.sign(about);
    const top = smooth((from.y + 0.25) / 1.1);
    const gathered = tied && from.y > 0.22 && from.z > KNOT.z * 0.75;
    const lands = 1.42 + 1.7 * (Math.abs(about) / Math.PI) ** 0.9 + (random() - 0.5) * 0.12;
    const front = fringe && from.z > 0.42 && Math.abs(from.x) < 0.52 && from.y > 0.3;
    const to = gathered ? KNOT : front ? V(from.x * 0.95, 0.03, Math.sqrt(1 - from.x ** 2)).normalize() : V(Math.sin(s * lands), Math.min(spread > 0.5 ? 0.12 : -0.04, from.y - 0.05), Math.cos(lands)).normalize();
    const angle = from.angleTo(to);
    const steps = Math.max(2, Math.round(angle / 0.16));
    const own = front || gathered ? 0.45 : 1;
    const path = [];
    for (let i = 0; i <= steps; i += 1) {
      const t = i / steps;
      const d = between(from, to, t);
      const out = d.clone();
      // Off the scalp soon where hair is full, or the parting was a deep valley; what starts higher lies over what starts lower.
      const off = (0.0015 + lift * own * (0.15 + 0.85 * top) * (0.35 + 0.65 * tall) * (i ? smooth((t * angle + 0.08 + lift * 9) / 0.7) : 0)) * size;
      path.push({ at: surface.centre.clone().addScaledVector(d, surface.around(d) + off + (gathered ? lift * 1.1 * size * smooth(t * 1.6 - 0.6) : 0)), out });
    }
    // Past the band it opens over the hair that falls.
    if (gathered) for (const k of [1, 2]) { const d = V((tall - 0.5) * 0.36 * k, KNOT.y - 0.22 * k, KNOT.z).normalize(); path.push({ at: surface.centre.clone().addScaledVector(d, surface.around(d) + (lift * 1.25 + 0.005 * phase) * size), out: d }); }
    // Neighbours wave together, or it is frizz and not waves.
    const beat = wave ? Math.sin(from.x * 5) * 1.6 + Math.cos(from.z * 4) * 1.3 + phase * 1.1 : phase * 6.3;
    const end = surface.centre.y - (length - 0.028 * smooth((2.2 - lands) / 0.8) * (length > 0.2 ? 1 : 0) + (ends - 0.5) * (curl ? 0.085 : length > 0.2 ? 0.05 : 0.012)) * size;
    if (!front) fall(path, surface, floor, end, { way: lands < 2.25 ? 1 : -1, tuck, spread, size });
    paths.push({ path, shade: Math.min(1, shade * (0.75 + 0.25 * top) + 0.05), phase: beat, wide: 0.8 + ends * 0.5, turns: (n % 2 ? 1 : -1) * (0.75 + 0.5 * phase) * tight });
  }
  return ribbons(paths, { width, wave, curl, size, tight });
}

/** What holds the hair gathered at the back. */
export function knotBand(surface, size = 1) {
  const at = surface.centre.clone().addScaledVector(KNOT, surface.around(KNOT) + 0.021 * size);
  return new THREE.TorusGeometry(0.011 * size, 0.0042 * size, 8, 24).scale(1.25, 1, 1).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V(0, 0, 1), KNOT)).translate(...at);
}

/** Hair wound round into a knot on top, over what is combed up to it. */
export function topKnot(surface, size = 1) {
  const d = V(0, 0.93, -0.36).normalize();
  const root = surface.spot(d);
  const r = 0.03 * size;
  const heart = root.clone().addScaledVector(d, r * 0.72);
  const turned = new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), d);
  const random = seeded(23);
  const paths = [];
  for (let n = 0; n < 70; n += 1) {
    const [start, rise, tilt, over] = [random() * 6.3, random() * 2 - 1, (random() - 0.5) * 0.7, 0.9 + random() * 0.16];
    const path = [];
    for (let i = 0; i <= 7; i += 1) {
      const w = start + i * 0.42;
      const up = Math.max(-0.95, Math.min(0.95, rise + tilt * Math.sin(w - start)));
      const e = V(Math.sqrt(1 - up * up) * Math.cos(w), up * 0.82, Math.sqrt(1 - up * up) * Math.sin(w)).applyQuaternion(turned);
      path.push({ at: heart.clone().addScaledVector(e, r * over), out: e.clone().normalize() });
    }
    paths.push({ path, shade: 0.66 + random() * 0.34, phase: 0, wide: 0.8 + random() * 0.4 });
  }
  const ball = new THREE.SphereGeometry(r * 0.88, 20, 14).scale(1, 0.82, 1).applyQuaternion(turned).translate(...heart);
  ball.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(ball.attributes.position.count * 3).fill(0.55), 3));
  // On the part of the picture with no gaps.
  for (let i = 0; i < ball.attributes.uv.count; i += 1) ball.attributes.uv.setXY(i, 0.3 + 0.4 * ball.attributes.uv.getX(i), 0.2 * ball.attributes.uv.getY(i));
  const band = new THREE.TorusGeometry(r * 0.52, r * 0.15, 8, 24).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V(0, 0, 1), d)).translate(...root.clone().addScaledVector(d, r * 0.1));
  return { locks: mergeGeometries([ribbons(paths, { width: 0.012, wave: 0, curl: 0, size }), ball]), bands: band };
}

/** One plait from the nape, down the middle of the back. */
export function oneBraid(surface, floor, size = 1, long = 1) {
  const d = V(0, -0.36, -0.93).normalize();
  const root = surface.centre.clone().addScaledVector(d, surface.around(d));
  const out = V(0, 0, -1);
  const path = [{ at: root.clone().addScaledVector(d, -0.004 * size), out, size: 0.8 }];
  const r = 0.0165 * size;
  let z = root.z - r * 0.7;
  const total = 0.27 * size * long;
  const steps = Math.max(4, Math.round(total / (0.022 * size)));
  for (let i = 1; i <= steps; i += 1) {
    const y = root.y - (total * i) / steps;
    // On the back, which goes out as the neck ends.
    for (let k = 0; k < 6 && floor(0, z) + r > y; k += 1) z -= 0.004 * size;
    path.push({ at: V(root.x, y, z), out, size: 1 - 0.35 * (i / steps) });
  }
  const [last, before] = [path.at(-1).at, path.at(-2).at];
  const band = new THREE.TorusGeometry(0.0105 * size, 0.0038 * size, 8, 20)
    .applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V(0, 0, 1), last.clone().sub(before).normalize())).translate(...before.clone().lerp(last, 0.4));
  return { braids: braided([path], { width: r, height: r * 0.78, sides: 12, turn: 0.027 * size, detail: 3 }), bands: band };
}
