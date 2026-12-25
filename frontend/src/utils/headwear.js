import * as THREE from 'three';
import { clothOf } from './garments';

/**
 * What is worn on the head for faith, culture, health or taste: a hijab, a
 * turban, a scarf. Made on the head it goes on, like the hair.
 */
const COLUMNS = 96;
const smooth = (x) => { const k = Math.min(1, Math.max(0, x)); return k * k * (3 - 2 * k); };
const toward = (az, el) => new THREE.Vector3(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el));
const angle = (c) => (c / COLUMNS) * Math.PI * 2;

/** Evens out rows of numbers, around and from row to row, never going under them. */
function ease(rows, passes) {
  let now = rows;
  for (let pass = 0; pass < passes; pass += 1) {
    now = now.map((row, r) => row.map((v, c) => {
      const [up, down] = [now[Math.max(0, r - 1)], now[Math.min(now.length - 1, r + 1)]];
      const n = row.length;
      return Math.max(rows[r][c], (row[(c + 1) % n] + row[(c + n - 1) % n] + up[c] + down[c] + 2 * v) / 6);
    }));
  }
  return now;
}

/** The same, for what is lumpy: first out to the highest near by, then evened out freely. */
function drape(rows, reach, passes) {
  const n = rows[0].length;
  let now = rows.map((row, r) => row.map((_, c) => {
    let most = -Infinity;
    for (let dr = -1; dr <= 1; dr += 1) for (let dc = -reach; dc <= reach; dc += 1) most = Math.max(most, rows[Math.min(rows.length - 1, Math.max(0, r + dr))][(c + dc + n) % n]);
    return most;
  }));
  for (let pass = 0; pass < passes; pass += 1) {
    now = now.map((row, r) => row.map((v, c) => (row[(c + 1) % n] + row[(c + n - 1) % n] + row[(c + 2) % n] + row[(c + n - 2) % n]
      + now[Math.max(0, r - 1)][c] + now[Math.min(now.length - 1, r + 1)][c] + 2 * v) / 8));
  }
  return now;
}

/** The body around the axis of the head: how far it goes at a height and an angle, and how high at a spot. */
export function aroundNeck(points, take, centre) {
  const HIGH = 0.012;
  const out = new Map();
  const top = new Map();
  for (let i = 0; i < points.length / 3; i += 1) {
    if (!take(i)) continue;
    const [x, y, z] = [points[i * 3], points[i * 3 + 1], points[i * 3 + 2] - centre.z];
    const far = Math.hypot(x, z);
    if (far < 0.24) {
      const cell = `${Math.round(x / 0.016)},${Math.round(z / 0.016)}`;
      if (y < centre.y - 0.13 && !(top.get(cell) > y)) top.set(cell, y);
    }
    const key = Math.round(y / HIGH) * 64 + (Math.round((Math.atan2(x, z) / (Math.PI * 2) + 1) * 48) % 48);
    if (far < 0.17 && !(out.get(key) > far)) out.set(key, far);
  }
  return {
    out: (y, az) => {
      let best = 0;
      const [h, a] = [Math.round(y / HIGH), Math.round((az / (Math.PI * 2) + 1) * 48)];
      for (let dh = -1; dh <= 1; dh += 1) for (let da = -1; da <= 1; da += 1) best = Math.max(best, out.get((h + dh) * 64 + ((a + da + 96) % 48)) || 0);
      return best;
    },
    top: (x, z) => {
      let best = -Infinity;
      const [a, b] = [Math.round(x / 0.016), Math.round((z - centre.z) / 0.016)];
      for (let da = -1; da <= 1; da += 1) for (let db = -1; db <= 1; db += 1) best = Math.max(best, top.get(`${a + da},${b + db}`) ?? -Infinity);
      return best;
    },
  };
}

/**
 * A veil that covers hair, ears and neck and lies on the shoulders. The opening
 * for the face is cut in its picture (`uv` is x and y seen from the front).
 *
 * @param surface  utils/hairShapes.js headSurface, ears included
 * @param {{chin: number, neck: number, size: number}} head  heights of the chin
 *   and of the base of the neck, and how big the head is next to an adult's
 */
export function hijab(surface, neck, head, joints) {
  const { centre } = surface;
  const k = head.size;
  const CROWN = 20;
  const DOWN = 16;
  const OUT = 9;
  const low = -0.15;
  // In front the cloth goes from cheek to cheek: over the nose it stood off the face.
  const flat = (far, az, much = 1) => {
    const side = Math.min(az, Math.PI * 2 - az);
    return side < 0.62 && much > 0 ? far(az) + much * Math.min(0, Math.max(far(0.62), far(Math.PI * 2 - 0.62)) + 0.004 * (1 - side / 0.62) - far(az)) : far(az);
  };
  let off = Array.from({ length: CROWN }, (_, r) => Array.from({ length: COLUMNS }, (__, c) => flat((az) => surface.reach(toward(az, Math.PI / 2 - 0.002 - (Math.PI / 2 - low) * (r / (CROWN - 1)))), angle(c), 1 - smooth((Math.PI / 2 - (Math.PI / 2 - low) * (r / (CROWN - 1)) - 0.05) / 0.25)) + 0.007 * k));
  off = drape(off, 1, 14);
  const grid = off.map((row, r) => row.map((far, c) => centre.clone().addScaledVector(toward(angle(c), Math.PI / 2 - 0.002 - (Math.PI / 2 - low) * (r / (CROWN - 1))), far)));
  const from = grid.at(-1);
  // Down the cheeks and the neck: close under the chin, loose at the back.
  const base = head.neck + 0.012;
  let wide = Array.from({ length: DOWN }, (_, r) => from.map((p, c) => {
    const y = p.y + ((base - p.y) * (r + 1)) / DOWN;
    const t = (r + 1) / DOWN;
    const start = Math.hypot(p.x, p.z - centre.z);
    const slack = start * (1 - 0.36 * smooth(t * 1.3)) * (0.72 + 0.24 * (1 - Math.cos(angle(c))) / 2);
    return Math.max(flat((az) => neck.out(y, az), angle(c)) + 0.009 * k, slack);
  }));
  // Starts from where the head ends, not a step outside it.
  wide = drape([from.map((p) => Math.hypot(p.x, p.z - centre.z)), ...wide], 2, 16).slice(1);
  wide = wide.map((row, r) => row.map((v, c) => { const t = smooth((r + 1) / 5); return Math.hypot(from[c].x, from[c].z - centre.z) * (1 - t) + v * t; }));
  wide.forEach((row, r) => grid.push(row.map((far, c) => new THREE.Vector3(Math.sin(angle(c)) * far, from[c].y + ((base - from[c].y) * (r + 1)) / DOWN, centre.z + Math.cos(angle(c)) * far))));
  // Then out over the shoulders, the chest and the back, a little wavy at the hem.
  const start = grid.at(-1);
  // Shorter over the shoulders: the arms come down from the T pose, the cloth does not.
  const reaches = start.map((_, c) => (0.142 + 0.055 * Math.abs(Math.cos(angle(c)))) * (0.45 + 0.55 * k));
  let high = Array.from({ length: OUT }, (_, r) => start.map((p, c) => {
    const r0 = Math.hypot(p.x, p.z - centre.z);
    const far = r0 + ((reaches[c] - r0) * (r + 1)) / OUT;
    const top = neck.top(Math.sin(angle(c)) * far, centre.z + Math.cos(angle(c)) * far);
    return Math.max(top + 0.011, base - 0.02 - 0.17 * k * ((r + 1) / OUT) ** 1.5);
  }));
  high = drape(high, 3, 14);
  high = high.map((row, r) => row.map((y) => { const t = smooth((r + 1) / 3); return Math.min(base, base * (1 - t) + y * t); }));
  high.forEach((row, r) => grid.push(row.map((y, c) => {
    const r0 = Math.hypot(start[c].x, start[c].z - centre.z);
    const far = r0 + ((reaches[c] - r0) * (r + 1)) / OUT;
    const wave = 0.004 * ((r + 1) / OUT) * Math.sin(angle(c) * 9);
    return new THREE.Vector3(Math.sin(angle(c)) * far, y + wave, centre.z + Math.cos(angle(c)) * far);
  })));
  const { index } = joints;
  const geometry = clothOf(grid, (_, __, p) => {
    const down = smooth((head.chin + 0.01 - p.y) / Math.max(0.03, head.chin - head.neck));
    const body = smooth((head.chin - 0.03 * k - p.y) / Math.max(0.03, head.chin - head.neck));
    return [[index.Head, 1 - down], [index.Neck, down * (1 - body)], [index.Spine2, down * body]];
  });
  // Seen from the front, so that the face can be cut out; behind, a plain corner.
  const { position, uv } = geometry.attributes;
  for (let i = 0; i < position.count; i += 1) {
    // Behind, moved over to an edge little by little: a jump cut a slit from ear to ear.
    const behind = smooth((centre.z - position.getZ(i)) / (0.05 * k));
    const side = position.getX(i) / (0.32 * k);
    const v = 0.5 - (position.getY(i) - head.face.y) / (0.32 * k);
    const u = position.getZ(i) > centre.z ? side : Math.sign(side) * Math.max(0.26, Math.abs(side));
    uv.setXY(i, 0.5 + u, Math.min(0.99, Math.max(0.01, v)) * (1 - behind) + 0.01 * behind);
  }
  return geometry;
}

/** The edge of a veil around the face, as a soft roll. `half` is half its width and height. */
export function faceEdge(veil, face, half, k) {
  // On the cloth itself, looked at from the front, which is how it is cut.
  const cloth = new THREE.Mesh(veil, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
  const ray = new THREE.Raycaster();
  const path = [];
  for (let i = 0; i < 64; i += 1) {
    const w = (i / 64) * Math.PI * 2;
    ray.set(new THREE.Vector3(Math.sin(w) * half.x, face.y + Math.cos(w) * half.y, face.z + 0.5), new THREE.Vector3(0, 0, -1));
    const [hit] = ray.intersectObject(cloth);
    if (hit) path.push(hit.point);
  }
  return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(path, true), 96, 0.0032 * k, 8, true);
}

/** Cloth with the face cut out of it, for `hijab`. */
export function drawVeil(size, half) {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#f0f0f0';
  ctx.fillRect(0, 0, size, size);
  ctx.globalCompositeOperation = 'destination-out';
  ctx.beginPath();
  ctx.ellipse(size / 2, size / 2, (half.x / 0.32) * size, (half.y / 0.32) * size, 0, 0, Math.PI * 2);
  ctx.fill();
  return canvas;
}

/**
 * Cloth wound around the top of the head, from a line that runs over the
 * forehead, above the ears and down to the nape.
 *
 * @param {{y: number}} brow  where the eyes are
 * @param {boolean} big  a turban, with body and folds; or a scarf, close to the head
 */
export function wrap(surface, eyes, k, big) {
  const { centre } = surface;
  const ROWS = 26;
  const edge = Array.from({ length: COLUMNS }, (_, c) => {
    const az = angle(c);
    const back = (1 - Math.cos(az)) / 2;
    const y = eyes.y + (big ? 0.037 - 0.066 * smooth(back * 1.15) : 0.058 - 0.092 * smooth(back * 1.15)) * k;
    let el = 0;
    for (let pass = 0; pass < 8; pass += 1) el = Math.asin(Math.max(-0.9, Math.min(0.9, (y - centre.y) / surface.reach(toward(az, el)))));
    return el;
  });
  let far = Array.from({ length: ROWS }, (_, r) => edge.map((el, c) => surface.reach(toward(angle(c), el + (Math.PI / 2 - 0.002 - el) * (r / (ROWS - 1))))));
  far = ease(far, 8);
  const grid = far.map((row, r) => row.map((d, c) => {
    const t = r / (ROWS - 1);
    const az = angle(c);
    const el = edge[c] + (Math.PI / 2 - 0.002 - edge[c]) * t;
    const side = Math.min(az, Math.PI * 2 - az); // 0 in front, pi behind
    let more;
    if (big) {
      // Layers that cross over the forehead and climb toward the back.
      const fold = Math.abs(Math.sin((t * 5.2 - side * 0.75) * Math.PI));
      more = 0.008 + 0.034 * Math.sin(Math.min(1, t * 1.5 + 0.1) * Math.PI * 0.5) + 0.007 * fold ** 0.6 * (1 - t ** 4) + 0.012 * smooth(t * 1.4);
    } else more = 0.006 + 0.0022 * Math.abs(Math.sin((t * 3 + side * 1.1) * Math.PI)) * smooth(side - 0.6);
    return centre.clone().addScaledVector(toward(az, el), d + more * k);
  }));
  const geometry = clothOf([...grid].reverse(), () => [[0, 1]]);
  geometry.deleteAttribute('skinIndex');
  geometry.deleteAttribute('skinWeight');
  return { geometry, nape: grid[1][COLUMNS / 2], front: grid[Math.round(ROWS * 0.3)][0] };
}

/** The knot and the two ends of a scarf, at the nape. */
export function knotOf(at, k) {
  const pieces = [];
  const knot = new THREE.SphereGeometry(0.014 * k, 14, 10);
  knot.scale(1.25, 0.9, 0.8);
  knot.translate(at.x, at.y, at.z - 0.008 * k);
  pieces.push(knot);
  for (const side of [-1, 1]) {
    const path = [[0, 0, -0.01], [0.014, -0.02, -0.018], [0.02, -0.055, -0.016], [0.026, -0.09, -0.012]].map(([x, y, z]) => new THREE.Vector3(at.x + side * x * k, at.y + y * k, at.z + z * k));
    const tail = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(path), 16, 0.011 * k, 8);
    const p = tail.attributes.position;
    for (let i = 0; i < p.count; i += 1) p.setZ(i, at.z - 0.013 * k + (p.getZ(i) - at.z + 0.013 * k) * 0.45);
    pieces.push(tail);
  }
  return pieces;
}
