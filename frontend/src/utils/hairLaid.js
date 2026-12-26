/**
 * Hairstyles made by MakeHuman's artists for this very body (CC0), and what is
 * made out of them here.
 *
 * Before them eleven styles were built lock by lock in code. They were counted
 * and measured but looked strange (Jorge, 2026-12-26). What real-time hair is
 * made of, in the guides read since: broad sheets that carry the volume, their
 * strands in the picture and not in the mesh, and a few loose locks at the edge.
 */

const smooth = (t) => { const x = Math.min(1, Math.max(0, t)); return x * x * (3 - 2 * x); };

/**
 * For a style that is not simply its own file. `mesh` is whose sheets it takes,
 * `picture` whose strands; `long` and `full` how it differs from it, 1 being the
 * same. `shells` lays that many over one another, with a drawing full of gaps.
 */
export const LAID = {
  longwavy: { mesh: 'longstraight', long: 0.72, full: 1.35, waves: { deep: 0.007, every: 0.075 } },
  longcurly: { mesh: 'longstraight', drawn: 'curls', long: 0.56, full: 1.6, waves: { deep: 0.006, every: 0.06 }, shells: 3, apart: 0.007 },
  longcoily: { mesh: 'lob', drawn: 'coils', long: 1.25, full: 2.1, waves: { deep: 0.003, every: 0.06 }, shells: 4, apart: 0.0055 },
  halfup: { mesh: 'longstraight', picture: 'longstraight', long: 0.72, full: 1, knot: 'topknot' },
  // Longer than this it lies on the chest, where its few points cannot follow the shape.
  longsleek: { longest: 1.15 },
  balding: { mesh: 'combed' },
  thinning: { mesh: 'combed' },
};

/** Which files a style is read from. */
export const filesOf = (id) => {
  const { mesh = id, picture = id, drawn, knot } = LAID[id] || {};
  return { packs: [mesh, knot].filter(Boolean), pictures: [drawn ? null : picture, knot].filter((n) => n !== undefined) };
};

/**
 * How bare the head is at a direction from its middle, 0 to 1, for the roots
 * painted on the skin. The hair itself was cut by the same rule in
 * scripts/makehuman.py: change both. After the Norwood scale: a band at the
 * sides and back (7), and temples and crown thinning (3 vertex).
 */
export const BARE = {
  balding: ({ y, z }) => smooth((y - 0.3 - 0.1 * smooth(-z) + 0.14 * smooth((z - 0.15) / 0.35)) / 0.2),
  thinning: ({ x, y, z }) => Math.max(smooth((z - 0.56 + 0.3 * smooth(Math.abs(x) / 0.5)) / 0.2) * smooth((y - 0.22 - 0.1 * smooth(Math.abs(x) / 0.5)) / 0.2), 0.12 + 0.6 * smooth(1.3 - Math.hypot(x, y - 0.93, z + 0.36) / 0.4)),
};

/** Whether a spot of the picture of `combed` is one of its loose strips, and not of the sheet over the head. */
export const isStrip = (u, v) => Math.abs(u - 0.5) < 0.1 + (v - 0.49) * 1.64;

/** Only some faces of a mesh, and only the points they use. */
export function take({ from, uv, index }, keep) {
  const now = new Map();
  const out = { from: [], uv: [], index: [] };
  for (let f = 0; f < index.length; f += 3) {
    if (![0, 1, 2].every((k) => keep(index[f + k]))) continue;
    for (let k = 0; k < 3; k += 1) {
      const i = index[f + k];
      if (!now.has(i)) { now.set(i, now.size); out.from.push(from[i * 3], from[i * 3 + 1], from[i * 3 + 2]); out.uv.push(uv[i * 2], uv[i * 2 + 1]); }
      out.index.push(now.get(i));
    }
  }
  return { from: Float32Array.from(out.from), uv: Float32Array.from(out.uv), index: out.index };
}

/** Each triangle in four, so that a sheet can wave. */
export function finerSheet({ from, uv, index }) {
  const p = [...from];
  const t = [...uv];
  const made = new Map();
  const middle = (i, j) => {
    const key = i < j ? i * 1e6 + j : j * 1e6 + i;
    if (!made.has(key)) {
      made.set(key, p.length / 3);
      for (let c = 0; c < 3; c += 1) p.push((p[i * 3 + c] + p[j * 3 + c]) / 2);
      for (let c = 0; c < 2; c += 1) t.push((t[i * 2 + c] + t[j * 2 + c]) / 2);
    }
    return made.get(key);
  };
  const out = [];
  for (let f = 0; f < index.length; f += 3) {
    const [a, b, c] = [index[f], index[f + 1], index[f + 2]];
    const [ab, bc, ca] = [middle(a, b), middle(b, c), middle(c, a)];
    out.push(a, ab, ca, ab, b, bc, ca, bc, c, ab, bc, ca);
  }
  return { from: Float32Array.from(p), uv: Float32Array.from(t), index: out };
}

/** Out along `normals` by `apart`, in rolls going down: nothing at the crown, all of it at the ends. */
export function waved(from, normals, { deep, every }, { top, size, apart = 0, beat = 0 }) {
  const out = Float32Array.from(from);
  for (let i = 0; i < out.length; i += 3) {
    const [x, y, z] = [from[i], from[i + 1], from[i + 2]];
    const down = (top - y) / size;
    const free = smooth((down - 0.04) / 0.1);
    // By where around the head it is, so that one lock rolls out where the next rolls in.
    const lock = Math.atan2(x, z + 0.02) * 9;
    const roll = Math.sin((down / every) * Math.PI * 2 + 2.6 * Math.sin(lock) + 1.7 * Math.sin(lock * 2.3 + 1) + beat) + 0.6 * Math.sin(lock * 1.9 + down * 21 + beat);
    const by = (apart * (0.35 + 0.65 * free) + deep * free * roll) * size;
    for (let c = 0; c < 3; c += 1) out[i + c] += normals[i + c] * by;
    // And a little to its side.
    out[i] += Math.cos(lock + down / every) * deep * 0.5 * free * size;
  }
  return out;
}
