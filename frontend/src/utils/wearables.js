// Small things worn on the body, made by code to its measure (/teste/avatar): a
// glucose sensor, an insulin pump and the lanyard of a disability that does not
// show. All around a body that stands with its arms out, in metres.

import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { sunflowerAt } from './prints';

const V = (x, y, z) => new THREE.Vector3(x, y, z);

/** The vertices as a cloud to be asked where its outside is. */
export const cloudAt = (clouds) => {
  const step = 0.02;
  const cells = new Map();
  for (const points of clouds) {
    for (let i = 0; i < points.length; i += 3) {
      const key = `${Math.round(points[i] / step)},${Math.round(points[i + 1] / step)}`;
      if (!cells.has(key)) cells.set(key, []);
      cells.get(key).push(points[i], points[i + 1], points[i + 2]);
    }
  }
  /** How far forward it goes at a height and a distance from the middle; side 1 front, -1 back. */
  return (x, y, side = 1) => {
    const [a, b] = [Math.round(x / step), Math.round(y / step)];
    let best = null;
    for (let i = -1; i <= 1; i += 1) for (let j = -1; j <= 1; j += 1) {
      const list = cells.get(`${a + i},${b + j}`) || [];
      for (let k = 0; k < list.length; k += 3) {
        if (Math.hypot(list[k] - x, list[k + 1] - y) < step && (best === null || list[k + 2] * side > best * side)) best = list[k + 2];
      }
    }
    return best;
  };
};

/**
 * Where a sensor goes on the back of the upper arm, or null where a sleeve
 * covers all of it.
 * @param {{x: number, y: number, z: number, bare: boolean}[]} skin  the vertices of that arm
 */
export function sensorSpot(skin, shoulder, elbow, r = 0.0135) {
  const long = elbow.x - shoulder.x;
  const out = V(0, 0.55, -0.83).normalize();
  for (const t of [0.5, 0.58, 0.66, 0.74, 0.8]) {
    const x = shoulder.x + long * t;
    const ring = skin.filter((p) => Math.abs(p.x - x) < r * 1.15);
    if (!ring.length || ring.some((p) => !p.bare)) continue;
    const mid = ring.reduce((s, p) => s.add(p), V(0, 0, 0)).divideScalar(ring.length);
    const near = ring.filter((p) => V(0, p.y - mid.y, p.z - mid.z).normalize().dot(out) > 0.93);
    if (!near.length) continue;
    const away = Math.max(...near.map((p) => (p.y - mid.y) * out.y + (p.z - mid.z) * out.z));
    return { at: V(x, mid.y, mid.z).addScaledVector(out, away + 0.001), out };
  }
  return null;
}

const upright = (g, out) => g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), out));

/** [name, geometry, colour, roughness] of each piece. */
export function sensor({ at, out }) {
  return [
    ['case', upright(new THREE.CylinderGeometry(0.0118, 0.0135, 0.005, 28), out).translate(...at.clone().addScaledVector(out, 0.0025)), '#f2f3f5', 0.45],
    ['hole', upright(new THREE.CylinderGeometry(0.0016, 0.0016, 0.0054, 10), out).translate(...at.clone().addScaledVector(out, 0.0026)), '#8b9099', 0.6],
  ];
}

/** A pump clipped at the waist, with its thin tube going in under the shirt. */
export function pump(front, waist, half) {
  const x = half * 0.62;
  const z = Math.max(...[-0.03, 0, 0.03].map((y) => front(x, waist + y) ?? 0), front(x - 0.02, waist) ?? 0);
  // It follows the turn of the hip.
  const turn = Math.atan2(z - (front(x + 0.025, waist) ?? z - 0.02), 0.04);
  const place = (g) => g.applyMatrix4(new THREE.Matrix4().makeRotationY(turn)).translate(x, waist, z + 0.01);
  const box = (w, h, d, r = 0.006) => {
    const s = new THREE.Shape();
    const [a, b] = [w / 2 - r, h / 2 - r];
    s.absarc(a, b, r, 0, Math.PI / 2).absarc(-a, b, r, Math.PI / 2, Math.PI).absarc(-a, -b, r, Math.PI, Math.PI * 1.5).absarc(a, -b, r, Math.PI * 1.5, Math.PI * 2);
    return new THREE.ExtrudeGeometry(s, { depth: d, bevelEnabled: true, bevelThickness: 0.0015, bevelSize: 0.0015, bevelSegments: 2, curveSegments: 5 });
  };
  const tube = new THREE.TubeGeometry(new THREE.CatmullRomCurve3([V(0.016, 0.034, 0.008), V(0.02, 0.055, 0.012), V(0.034, 0.062, 0.006), V(0.042, 0.045, -0.006), V(0.04, 0.03, -0.022)]), 20, 0.0013, 6);
  return [
    ['case', place(box(0.05, 0.074, 0.013)), '#2c3a4d', 0.45],
    ['screen', place(box(0.036, 0.028, 0.0006, 0.002).translate(0, 0.014, 0.0145)), '#9fd4d6', 0.3],
    ['keys', place(mergeGeometries([-0.011, 0, 0.011].map((k) => box(0.0085, 0.0085, 0.001, 0.003).translate(k, -0.016, 0.0145)))), '#c9ced6', 0.5],
    ['tube', place(tube), '#e9edf2', 0.35],
  ];
}

/**
 * The band around the neck and its card. `band` and `card` lie on what is worn.
 * @param {(x: number, y: number, side?: number) => number|null} front
 * @param {{neck: THREE.Vector3, low: number, size: number}} body  the joint of the neck, how far down it goes
 */
export function lanyard(front, { neck, low, size }) {
  const wide = 0.013 * size;
  const lift = 0.0035;
  const half = [];
  const over = neck.y + 0.012 * size;
  const back = front(0, over, -1) ?? neck.z - 0.06 * size;
  half.push(V(0, over + 0.012 * size, back - lift), V(0.045 * size, over + 0.01 * size, back + 0.014 * size));
  half.push(V(0.068 * size, over + 0.004 * size, neck.z));
  // From the side of the neck it falls straight to the card, on what is there.
  const start = [0.066 * size, over - 0.018 * size];
  const steps = 14;
  const falls = Array.from({ length: steps + 1 }, (_, i) => {
    const t = i / steps;
    const [x, y] = [start[0] + (0.006 * size - start[0]) * t, start[1] + (low - start[1]) * t];
    return V(x, y, (front(x, y) ?? neck.z) + lift);
  });
  // Cloth under tension does not go into a hollow: as far out as a straight line would be.
  for (let round = 0; round < 6; round += 1) for (let i = 1; i < steps; i += 1) falls[i].z = Math.max(falls[i].z, (falls[i - 1].z + falls[i + 1].z) / 2);
  half.push(...falls);
  const path = [...half.slice(1).reverse().map((p) => V(-p.x, p.y, p.z)), ...half];
  const curve = new THREE.CatmullRomCurve3(path, false, 'centripetal');
  const n = 120;
  const long = curve.getLength();
  const [xyz, uv, index] = [[], [], []];
  for (let i = 0; i <= n; i += 1) {
    const p = curve.getPointAt(i / n);
    const along = curve.getTangentAt(i / n);
    // Away from the spine, a little up on the shoulders.
    const out = V(p.x * 0.35, 0.1, p.z - neck.z);
    if (p.y > start[1]) out.set(p.x, 0.02, p.z - neck.z);
    const side = along.clone().cross(out.normalize()).normalize();
    for (const s of [-1, 1]) { const q = p.clone().addScaledVector(side, (s * wide) / 2); xyz.push(q.x, q.y, q.z); uv.push((s + 1) / 2, (i / n) * (long / (wide * 3))); }
    if (i < n) { const k = i * 2; index.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); }
  }
  const band = new THREE.BufferGeometry();
  band.setAttribute('position', new THREE.Float32BufferAttribute(xyz, 3));
  band.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  band.setIndex(index);
  band.computeVertexNormals();
  const [w, h] = [0.056 * size, 0.082 * size];
  const y = low - h / 2 + 0.003;
  const z = Math.max(...[-0.5, 0, 0.5].flatMap((a) => [-0.5, 0, 0.5].map((b) => front(a * w, y + b * h) ?? -1))) + 0.004;
  const lean = Math.atan2(((front(0, y - h / 2) ?? z) - (front(0, y + h / 2) ?? z)) * 0.7, h);
  const card = new THREE.PlaneGeometry(w, h).rotateX(-lean).translate(0, y, z);
  const plate = mergeVertices(new THREE.BoxGeometry(w, h, 0.0016)).rotateX(-lean).translate(0, y, z - 0.0012);
  return { band, card, plate };
}

/** The picture of the band (sunflowers on green) or, `card`, of what hangs from it. */
export function drawSunflowers(size, card) {
  const canvas = document.createElement('canvas');
  canvas.width = card ? Math.round(size * 0.68) : size;
  canvas.height = card ? size : size * 3;
  const ctx = canvas.getContext('2d');
  const { width: w, height: h } = canvas;
  const picture = ctx.createImageData(w, h);
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      const [u, v] = card ? [(x / w - 0.5) * 2.7, (0.38 - y / h) * 2.7 * (h / w)] : [(x / w - 0.5) * 2.15, (((y / h) * 2) % 1 - 0.5) * 2.15 * 1.5];
      let ink = Math.hypot(u, v) < 1 ? sunflowerAt(u, v) : null;
      if (!ink) ink = card && y / h > 0.76 && y / h < 0.94 && x / w > 0.14 && x / w < 0.86 && ((y / h - 0.76) / 0.06) % 1 < 0.5 ? [120, 130, 140] : card ? [246, 247, 248] : [36, 122, 74];
      picture.data.set([...ink, 255], (y * w + x) * 4);
    }
  }
  ctx.putImageData(picture, 0, 0);
  return canvas;
}

