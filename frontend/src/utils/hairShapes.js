import * as THREE from 'three';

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
 */
export function scalpPatch(points, uv, index, isScalp) {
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
  for (let f = 0; f < index.length; f += 3) {
    const abc = [index[f], index[f + 1], index[f + 2]];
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
export function coilyHair(patch, centre, { depth, layers }) {
  const top = Math.max(...patch.position.map((p) => p.y));
  const low = Math.min(...patch.position.map((p) => p.y));
  // Above the middle: at the hairline it then stands outward, not straight up.
  const heart = centre.clone().setY(low + (top - low) * 0.68);
  const layer = ({ position, edge }, part) => position.map((p, i) => {
    const out = p.clone().sub(heart).normalize();
    // Longer at the crown than by the ears and nape, and nothing at the hairline.
    const high = 0.55 + 0.45 * smooth((p.y - low) / (top - low));
    const grown = Math.sin(Math.min(1, edge[i] / Math.min(0.05, 0.012 + depth * 0.6)) * Math.PI * 0.5);
    const uneven = 1 + 0.1 * lump(p, 70) + 0.05 * lump(p, 190);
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

const AZ = 48;
const EL = 24;

/** How far the head reaches in every direction, so that a braid lies on it. */
export function headReach(points, centre) {
  const grid = new Float32Array(AZ * EL);
  const p = new THREE.Vector3();
  for (let i = 0; i < points.length; i += 3) {
    p.fromArray(points, i).sub(centre);
    const r = p.length();
    if (r > 0.2 || r < 0.02) continue;
    const a = Math.floor(((Math.atan2(p.x, p.z) / Math.PI + 1) / 2) * AZ) % AZ;
    const e = Math.min(EL - 1, Math.floor((Math.asin(p.y / r) / Math.PI + 0.5) * EL));
    grid[e * AZ + a] = Math.max(grid[e * AZ + a], r);
  }
  const seen = (a, e) => {
    // The nearest cell that saw something: near the poles some have no vertex.
    for (let r = 0; r < 6; r += 1) {
      let best = 0;
      for (let de = -r; de <= r; de += 1) for (let da = -r; da <= r; da += 1) best = Math.max(best, grid[Math.min(EL - 1, Math.max(0, e + de)) * AZ + ((a + da + AZ * 2) % AZ)]);
      if (best) return best;
    }
    return 0.1;
  };
  let even = Float32Array.from({ length: AZ * EL }, (_, i) => seen(i % AZ, Math.floor(i / AZ)));
  // Evened out, and near a pole more so: there the cells are slivers, and one
  // bump sent a braid up like an antenna.
  for (let pass = 0; pass < 2; pass += 1) {
    even = even.map((_, i) => {
      const [a, e] = [i % AZ, Math.floor(i / AZ)];
      const wide = Math.min(AZ / 2, Math.round(1 / Math.cos(((e + 0.5) / EL - 0.5) * Math.PI)));
      let sum = 0;
      let n = 0;
      for (let de = -1; de <= 1; de += 1) for (let da = -wide; da <= wide; da += 1) { sum += even[Math.min(EL - 1, Math.max(0, e + de)) * AZ + ((a + da + AZ) % AZ)]; n += 1; }
      return sum / n;
    });
  }
  // But never under what is there: a braid that sinks in leaves a bald patch.
  even = even.map((r, i) => (Math.abs(Math.floor(i / AZ) - EL / 2) < EL / 2 - 2 ? Math.max(r, seen(i % AZ, Math.floor(i / AZ)) - 0.001) : r + 0.002));
  const at = (a, e) => even[Math.min(EL - 1, Math.max(0, e)) * AZ + ((a + AZ) % AZ)];
  return (dir) => {
    const x = ((Math.atan2(dir.x, dir.z) / Math.PI + 1) / 2) * AZ - 0.5;
    const y = (Math.asin(Math.min(1, Math.max(-1, dir.y))) / Math.PI + 0.5) * EL - 0.5;
    const [a, e] = [Math.floor(x), Math.floor(y)];
    const [fa, fe] = [x - a, y - e];
    return (at(a, e) * (1 - fa) + at(a + 1, e) * fa) * (1 - fe) + (at(a, e + 1) * (1 - fa) + at(a + 1, e + 1) * fa) * fe;
  };
}

/** One geometry of many braids, each a tube along its path that swells at every turn. */
function braided(paths, { radius, sides, turn, detail }) {
  const xyz = [];
  const uv = [];
  const index = [];
  for (const path of paths) {
    const curve = new THREE.CatmullRomCurve3(path);
    const length = curve.getLength();
    const steps = Math.max(6, Math.round((length / turn) * detail));
    const frames = curve.computeFrenetFrames(steps, false);
    const start = xyz.length / 3;
    for (let i = 0; i <= steps; i += 1) {
      const at = i / steps;
      const p = curve.getPointAt(at);
      const swell = i % 2 || detail < 2 ? 1 : 0.8;
      const r = radius * swell * (at > 0.96 ? 0.55 : 1);
      for (let s = 0; s <= sides; s += 1) {
        const w = (s / sides) * Math.PI * 2;
        const n = frames.normals[i].clone().multiplyScalar(Math.cos(w)).addScaledVector(frames.binormals[i], Math.sin(w));
        xyz.push(p.x + n.x * r, p.y + n.y * r, p.z + n.z * r);
        uv.push((s / sides) * 2, (at * length) / turn / 2);
      }
    }
    const ring = sides + 1;
    for (let i = 0; i < steps; i += 1) {
      for (let s = 0; s < sides; s += 1) {
        const a = start + i * ring + s;
        index.push(a, a + ring, a + 1, a + 1, a + ring, a + ring + 1);
      }
    }
  }
  return geometryOf(xyz, uv, index);
}

const toward = (az, el) => new THREE.Vector3(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el));

/** Many thin braids from all over the scalp, falling beside and behind the face. */
export function boxBraids(patch, centre, reach, { length = 0.2, apart = 0.018, radius = 0.0056 } = {}) {
  const random = seeded(7);
  const roots = [];
  // The crown has few vertices of its own, and was left bald.
  const dense = finer(patch);
  const order = dense.position.map((p, i) => [random(), i]).sort((a, b) => a[0] - b[0]);
  for (const [, i] of order) {
    if (dense.edge[i] < 0.004) continue;
    const p = dense.position[i];
    if (roots.every((q) => q.distanceTo(p) > apart)) roots.push(p);
  }
  const paths = roots.map((root) => {
    const from = root.clone().sub(centre).normalize();
    const side = from.x === 0 ? 1 : Math.sign(from.x);
    const az = Math.abs(Math.atan2(from.x, from.z));
    // Kept off the face: whatever starts in front lands by the ear or behind it.
    // Half of those on top go over to the back, or the crown would show through.
    const back = from.y > 0.3 && random() < (az < 1 ? 0.75 : 0.45);
    const lands = back ? 2.2 + random() * 0.75 : Math.min(Math.PI * 0.98, 1.5 + (az / Math.PI) * 1.55 + random() * 0.12);
    const to = toward(side * lands, -0.12);
    const over = 0.003 + 0.007 * Math.max(0, from.y) + random() * 0.007;
    const angle = from.angleTo(to);
    const path = [root.clone().addScaledVector(from, 0.001)];
    const steps = Math.max(2, Math.round(angle / 0.28));
    for (let i = 1; i <= steps; i += 1) {
      const t = i / steps;
      const d = from.clone().multiplyScalar(Math.sin((1 - t) * angle)).addScaledVector(to, Math.sin(t * angle)).normalize();
      path.push(centre.clone().addScaledVector(d, reach(d) + radius + over * smooth(t * 3)));
    }
    const last = path[path.length - 1];
    const drop = length * (0.86 + random() * 0.2);
    for (let i = 1; i <= 4; i += 1) {
      path.push(new THREE.Vector3(last.x * (1 - 0.015 * i), last.y - (drop * i) / 4, last.z * (1 - 0.015 * i)));
    }
    return path;
  });
  return braided(paths, { radius, sides: 5, turn: 0.012, detail: 0.7 });
}

/** Rows braided flat against the scalp, from the forehead to the nape. */
export function cornrows(patch, centre, reach, { rows = 15, radius = 0.0066, tail = 0.05 } = {}) {
  // Only where hair grows: near a vertex of the scalp.
  const grows = patch.position.map((p) => p.clone().sub(centre).normalize());
  const onScalp = (d) => grows.some((g) => g.dot(d) > 0.9965);
  const paths = [];
  for (let r = 0; r < rows; r += 1) {
    const lean = ((r / (rows - 1)) * 2 - 1) * 1.25;
    const path = [];
    for (let a = 0.1; a < 4.1; a += 0.13) {
      const d = new THREE.Vector3(Math.sin(lean), Math.cos(lean) * Math.sin(a), Math.cos(lean) * Math.cos(a));
      if (onScalp(d)) path.push(centre.clone().addScaledVector(d, reach(d) + radius * 0.8));
      else if (path.length > 2) break;
      else path.length = 0;
    }
    if (path.length < 3) continue;
    const last = path[path.length - 1];
    for (let i = 1; i <= 2; i += 1) path.push(new THREE.Vector3(last.x, last.y - (tail * i) / 2, last.z - 0.004 * i));
    paths.push(path);
  }
  return braided(paths, { radius, sides: 7, turn: 0.012, detail: 2 });
}

/** The picture for coils: little rings, light over dark, with gaps or without. */
export function drawCoils(size, gaps) {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!gaps) { ctx.fillStyle = '#17130f'; ctx.fillRect(0, 0, size, size); }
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
    ctx.strokeStyle = `rgb(${l + 5},${l},${l - 5})`;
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

/** The picture for a braid: strands crossing in a V, dark where they tuck under. */
export function drawBraid(size) {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#0e0b09';
  ctx.fillRect(0, 0, size, size);
  const random = seeded(5);
  for (let row = -1; row <= 2; row += 1) {
    for (const side of [0, 1]) {
      for (let k = 0; k < 26; k += 1) {
        const at = k / 26;
        const l = 24 + 46 * Math.sin(at * Math.PI) + random() * 14;
        ctx.strokeStyle = `rgb(${l + 5},${l},${l - 5})`;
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
