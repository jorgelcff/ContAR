import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/**
 * The places and things of utils/stageSet.js, made here and not downloaded: a
 * visitor on a bad network waits for no more than the character, and there is
 * no author to credit. Colours are soft and flat, and nothing is drawn on
 * them, so that the character is what stands out.
 *
 * Everything of one place is one mesh with its colours in the vertices: a
 * phone draws a room in two calls. In metres, the character at the origin,
 * looking to +z.
 */
const WALL_AT = -2.6;
const WIDE = 26;

class Pieces {
  constructor() { this.list = []; }

  put(geometry, color, x = 0, y = 0, z = 0, turn = [0, 0, 0]) {
    const g = geometry.index ? geometry.toNonIndexed() : geometry;
    g.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(...turn)), new THREE.Vector3(1, 1, 1)));
    const c = new THREE.Color(color);
    const count = g.attributes.position.count;
    const colors = new Float32Array(count * 3);
    for (let i = 0; i < count; i += 1) c.toArray(colors, i * 3);
    g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    g.deleteAttribute('uv');
    this.list.push({ g, x });
    return this;
  }

  /** `y` is where it stands, not its middle. */
  box(w, h, d, color, x = 0, y = 0, z = 0, turn) {
    const round = Math.min(0.02, w / 4, h / 4, d / 4);
    return this.put(new RoundedBoxGeometry(w, h, d, 1, round), color, x, y + h / 2, z, turn);
  }

  tube(r, h, color, x = 0, y = 0, z = 0, turn, top = r) {
    return this.put(new THREE.CylinderGeometry(top, r, h, 16), color, x, y + h / 2, z, turn);
  }

  ball(r, color, x = 0, y = 0, z = 0) { return this.put(new THREE.SphereGeometry(r, 20, 14), color, x, y, z); }

  flat(w, h, color, x, y, z, turn) { return this.put(new THREE.PlaneGeometry(w, h), color, x, y, z, turn); }

  /** What stands to the left, then to the right. */
  halves() {
    const [left, right] = [new Pieces(), new Pieces()];
    for (const { g, x } of this.list) (x < 0 ? left : right).list.push({ g, x });
    return [left, right];
  }

  mesh(material, casts) {
    const mesh = new THREE.Mesh(mergeGeometries(this.list.map(({ g }) => g)), material);
    this.list.forEach(({ g }) => g.dispose());
    mesh.castShadow = casts;
    mesh.receiveShadow = true;
    return mesh;
  }
}

const WOOD = '#b08a64';
const LEG = '#6f7680';

function table(p, x, z, { w = 1, d = 0.64, h = 0.66, color = WOOD } = {}) {
  p.box(w, 0.04, d, color, x, h - 0.04, z);
  for (const [sx, sz] of [[-1, -1], [-1, 1], [1, -1], [1, 1]]) p.tube(0.02, h - 0.04, LEG, x + sx * (w / 2 - 0.06), 0, z + sz * (d / 2 - 0.06));
}
function chair(p, x, z, turn = 0, color = '#7d93a8') {
  const at = (dx, dz) => [x + dx * Math.cos(turn) + dz * Math.sin(turn), z - dx * Math.sin(turn) + dz * Math.cos(turn)];
  const [bx, bz] = at(0, -0.18);
  p.box(0.4, 0.04, 0.4, color, x, 0.38, z, [0, turn, 0]);
  p.box(0.38, 0.26, 0.03, color, bx, 0.56, bz, [0, turn, 0]);
  for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
    const [lx, lz] = at(sx * 0.17, sz * 0.17);
    p.tube(0.015, sz < 0 ? 0.6 : 0.38, LEG, lx, 0, lz);
  }
}
function plant(p, x, z, size = 1) {
  p.tube(0.11 * size, 0.24 * size, '#a8765a', x, 0, z, undefined, 0.15 * size);
  for (let i = 0; i < 9; i += 1) {
    const a = (i / 9) * Math.PI * 2 + (i % 2) * 0.3;
    const lean = 0.25 + (i % 3) * 0.17;
    const leaf = new THREE.SphereGeometry(1, 10, 8).scale(0.055 * size, 0.24 * size, 0.018 * size).translate(0, 0.24 * size, 0);
    p.put(leaf, i % 2 ? '#5f8a68' : '#6f9a75', x, 0.24 * size, z, [Math.cos(a) * lean, a, Math.sin(a) * lean]);
  }
}
function windowOn(p, x, y = 1.65, w = 1.3, h = 1.1) {
  const z = WALL_AT + 0.03;
  p.box(w + 0.12, h + 0.12, 0.05, '#e6e3dc', x, y - h / 2 - 0.06, z);
  p.flat(w, h, '#b9d3e2', x, y, z + 0.032);
  p.box(0.04, h, 0.03, '#e6e3dc', x, y - h / 2, z + 0.03);
}
function room(shell, wall, floor, skirting) {
  shell.flat(WIDE, 9, wall, 0, 4.5, WALL_AT);
  shell.flat(WIDE, 14, floor, 0, 0, WALL_AT + 7, [-Math.PI / 2, 0, 0]);
  shell.box(WIDE, 0.1, 0.03, skirting, 0, 0, WALL_AT + 0.015);
}
function tree(p, x, z, size = 1) {
  p.tube(0.12 * size, 1.5 * size, '#8a6a50', x, 0, z, undefined, 0.09 * size);
  for (const [dx, dy, dz, r] of [[0, 2, 0, 0.75], [-0.5, 1.7, 0.1, 0.5], [0.5, 1.75, -0.1, 0.52]]) p.ball(r * size, '#7fa67f', x + dx * size, dy * size, z + dz * size);
}

const PLACE = {
  classroom(shell, p) {
    room(shell, '#a9b8b4', '#a58f79', '#8b9a96');
    // To one side: right behind a dark head, a dark board took its outline away.
    p.box(1.9, 1.2, 0.05, '#c2a27e', -1.95, 1.05, WALL_AT + 0.03);
    p.flat(1.78, 1.08, '#53776a', -1.95, 1.65, WALL_AT + 0.062);
    windowOn(p, 2.1);
    for (const x of [-2.2, 2.2]) { table(p, x, -1.35, { w: 0.9, d: 0.5 }); chair(p, x, -0.95, Math.PI); }
  },
  playground(shell, p) {
    shell.flat(WIDE, 12, '#b8d2df', 0, 6, -7);
    shell.flat(WIDE, 16, '#a9b790', 0, 0, 1, [-Math.PI / 2, 0, 0]);
    // The yard they stand on.
    shell.put(new THREE.CircleGeometry(2.6, 48), '#cbbd9e', 0, 0.006, 0, [-Math.PI / 2, 0, 0]);
    p.box(WIDE, 0.7, 0.5, '#8aa886', 0, 0, -6.4);
    tree(p, 3.9, -4.8, 1.15);
    tree(p, -5, -5.2, 1);
    // Swings.
    const [sx, sz] = [-2.3, -3];
    for (const x of [-0.95, 0.95]) for (const s of [-1, 1]) p.tube(0.035, 2.05, '#b98d62', sx + x, -0.02, sz + s * 0.35, [-s * 0.35, 0, 0]);
    p.tube(0.035, 2.1, '#b98d62', sx, 0.88, sz, [0, 0, Math.PI / 2]);
    for (const x of [-0.42, 0.42]) {
      p.box(0.4, 0.04, 0.18, '#7d93a8', sx + x, 0.42, sz);
      for (const r of [-0.17, 0.17]) p.tube(0.008, 1.48, LEG, sx + x + r, 0.45, sz);
    }
    // A slide.
    const [lx, lz] = [2.1, -3];
    p.box(0.5, 0.05, 0.5, '#c99a7e', lx + 0.75, 1.15, lz);
    for (const [dx, dz] of [[-0.2, -0.2], [0.2, -0.2], [-0.2, 0.2], [0.2, 0.2]]) p.tube(0.03, 1.6, '#b98d62', lx + 0.75 + dx, 0, lz + dz);
    p.box(1.75, 0.04, 0.44, '#d5b98f', lx - 0.12, 0.62, lz, [0, 0, 0.7]);
  },
  cafeteria(shell, p) {
    room(shell, '#c3b9a4', '#9d9a92', '#a39a87');
    windowOn(p, -2.1, 1.75, 1.5, 0.9);
    // A counter, and long tables with benches.
    p.box(2.4, 0.9, 0.5, '#8fa3a5', 2.2, 0, WALL_AT + 0.3);
    p.box(2.5, 0.05, 0.6, '#d9d4c8', 2.2, 0.9, WALL_AT + 0.3);
    for (const x of [-2.2, 2.3]) {
      table(p, x, -1.15, { w: 1.9, d: 0.6, color: '#c9b591' });
      for (const z of [-1.65, -0.65]) { p.box(1.8, 0.04, 0.24, '#8fa3a5', x, 0.38, z); for (const s of [-0.75, 0.75]) p.box(0.04, 0.38, 0.2, LEG, x + s, 0, z); }
    }
  },
  home(shell, p) {
    room(shell, '#bfae9f', '#a18467', '#a3917f');
    shell.put(new THREE.CircleGeometry(1.5, 48), '#8f9fa6', 0, 0.006, 0, [-Math.PI / 2, 0, 0]);
    windowOn(p, -2.1);
    // A sofa.
    const [x, z] = [1.75, -1.75];
    p.box(1.8, 0.36, 0.75, '#738a97', x, 0.08, z);
    p.box(1.8, 0.5, 0.2, '#738a97', x, 0.38, z - 0.3);
    for (const s of [-0.88, 0.88]) p.box(0.18, 0.5, 0.78, '#6a808d', x + s, 0.08, z);
    for (const s of [-0.4, 0.4]) p.box(0.74, 0.12, 0.55, '#8199a6', x + s, 0.42, z + 0.07);
    // A lamp, off.
    p.tube(0.14, 0.03, LEG, -1.1, 0, -2.05); p.tube(0.012, 1.4, LEG, -1.1, 0, -2.05); p.tube(0.2, 0.26, '#e2d8c2', -1.1, 1.36, -2.05, undefined, 0.13);
    plant(p, -2.6, -1.9, 1.4);
  },
  clinic(shell, p) {
    room(shell, '#b3c1c6', '#a8a39a', '#94a3a8');
    windowOn(p, -1.8, 1.8);
    table(p, -1.95, -1.6, { w: 1.4, d: 0.65, h: 0.74 });
    chair(p, -1.95, -2.15);
    chair(p, -1.6, -0.95, Math.PI);
    // Shelves with closed boxes.
    p.box(1.1, 1.05, 0.34, '#d8d3c6', 2.1, 0, WALL_AT + 0.2);
    for (const [dx, dy, c] of [[-0.27, 0.07, '#8fa3a5'], [0.27, 0.07, '#b9a27f'], [-0.27, 0.56, '#b9a27f'], [0.27, 0.56, '#8fa3a5']]) p.box(0.48, 0.42, 0.04, c, 2.1 + dx, dy, WALL_AT + 0.38);
    plant(p, 3.2, -1.9, 1.3);
  },
};

const PROP = {
  ball(p) { p.ball(0.12, '#c8654b', 0, 0.12, 0); p.put(new THREE.TorusGeometry(0.119, 0.006, 6, 40), '#efe6d8', 0, 0.12, 0, [0.4, 0.5, 0]); },
  blocks(p) { p.box(0.13, 0.13, 0.13, '#6f93b0', -0.08, 0, 0, [0, 0.2, 0]); p.box(0.13, 0.13, 0.13, '#d0a052', 0.09, 0, 0.02, [0, -0.3, 0]); p.box(0.13, 0.13, 0.13, '#c8654b', 0, 0.13, 0.01, [0, 0.5, 0]); },
  books(p) { p.box(0.24, 0.04, 0.17, '#6f93b0'); p.box(0.22, 0.035, 0.16, '#c8654b', 0.005, 0.04, 0, [0, 0.18, 0]); p.box(0.2, 0.03, 0.15, '#7fa67f', -0.01, 0.075, 0, [0, -0.12, 0]); },
  backpack(p) { p.put(new RoundedBoxGeometry(0.3, 0.4, 0.18, 4, 0.07), '#5f86a3', 0, 0.2, 0); p.put(new RoundedBoxGeometry(0.22, 0.17, 0.08, 4, 0.035), '#4f7390', 0, 0.13, 0.1); p.put(new THREE.TorusGeometry(0.04, 0.009, 6, 20, Math.PI), '#3f5f78', 0, 0.395, 0); },
  lunch(p) {
    p.box(0.36, 0.018, 0.25, '#d9d4c8');
    p.box(0.13, 0.035, 0.11, '#d3a566', -0.08, 0.018, 0); p.box(0.135, 0.012, 0.115, '#7fa67f', -0.08, 0.05, 0); p.box(0.13, 0.03, 0.11, '#d3a566', -0.08, 0.06, 0);
    p.tube(0.03, 0.1, '#6f93b0', 0.09, 0.018, -0.03, undefined, 0.036); p.ball(0.036, '#b9503f', 0.1, 0.053, 0.06);
  },
  table(p) { table(p, 0, 0); },
  chair(p) { chair(p, 0, 0, 0.35); },
  plant(p) { plant(p, 0, 0); },
};

/**
 * The stage is lit for a face, and a wall that far in the light came out nearly
 * white: a white shirt was lost on it, and so was the name of the scene.
 */
const matte = (tone) => new THREE.MeshLambertMaterial({ vertexColors: true, color: new THREE.Color().setScalar(tone) });

export function buildPlace(id) {
  const shell = new Pieces();
  const furniture = new Pieces();
  PLACE[id](shell, furniture);
  const material = matte(0.42);
  const group = new THREE.Group();
  group.name = `place_${id}`;
  // The room itself casts nothing: a wall between the light and the stage would darken it.
  group.add(shell.mesh(material, false), ...furniture.halves().map((half) => half.mesh(material, true)));
  return group;
}

export function buildProp(id) {
  const p = new Pieces();
  PROP[id](p);
  const mesh = p.mesh(matte(0.6), true);
  mesh.name = `prop_${id}`;
  return mesh;
}
