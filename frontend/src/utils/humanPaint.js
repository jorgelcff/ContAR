import { AREA, hexToRgb, isEar, skinBase } from './avatarMaker';
import { canHaveBeard, layBeard, layMarks, vitiligoAt } from './skinMarks';
import { Vector3 } from 'three';
import { ageOf } from './human';

/**
 * The skin of the measured body. Lines, beards, scars and marks were drawn for
 * another head's picture (utils/skinMarks.js), so they are drawn there first, on
 * a sheet of one tone, and carried here by where each spot of this face is on
 * that one ('body.face', worked out in scripts/makehuman.py).
 */
export const SIZE = 1024;
/** The one tone every picture of skin was brought to. */
const TONE = [176, 140, 118];
const AS_IS = '#c79a78';
export const HAIR = '#2a1d16';

/** Which triangle each spot of the picture is in, and where in it. The same for everyone. */
export function spotsOf(uv, index, size = SIZE) {
  const triangle = new Int32Array(size * size).fill(-1);
  const inside = new Float32Array(size * size * 2);
  for (let f = 0; f < index.length; f += 3) {
    const [a, b, c] = [index[f], index[f + 1], index[f + 2]];
    const [ax, ay, bx, by, cx, cy] = [uv[a * 2], uv[a * 2 + 1], uv[b * 2], uv[b * 2 + 1], uv[c * 2], uv[c * 2 + 1]].map((v) => v * size - 0.5);
    const whole = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay);
    if (Math.abs(whole) < 1e-9) continue;
    for (let y = Math.max(0, Math.floor(Math.min(ay, by, cy))); y <= Math.min(size - 1, Math.ceil(Math.max(ay, by, cy))); y += 1) {
      for (let x = Math.max(0, Math.floor(Math.min(ax, bx, cx))); x <= Math.min(size - 1, Math.ceil(Math.max(ax, bx, cx))); x += 1) {
        const u = ((x - ax) * (cy - ay) - (cx - ax) * (y - ay)) / whole;
        const v = ((bx - ax) * (y - ay) - (x - ax) * (by - ay)) / whole;
        const k = y * size + x;
        // A little over the edge, or a seam shows between two pieces.
        const over = u < 0 || v < 0 || u + v > 1;
        if (over && (triangle[k] >= 0 || u < -0.2 || v < -0.2 || u + v > 1.2)) continue;
        triangle[k] = f;
        inside[k * 2] = u;
        inside[k * 2 + 1] = v;
      }
    }
  }
  return { triangle, inside };
}

let still = null;
/** What never changes from one person to another: worked out once. */
function stillOf(body) {
  if (still) return still;
  const index = body.get('body.index');
  const face = body.get('body.face');
  const place = body.get('body.place');
  const { triangle, inside } = spotsOf(body.get('body.uv'), index);
  const scalp = body.get('body.scalp');
  const at = [];
  const uv = [];
  const crown = [];
  const mouth = [];
  for (let k = 0; k < triangle.length; k += 1) {
    const f = triangle[k];
    if (f < 0) continue;
    const abc = [index[f], index[f + 1], index[f + 2]];
    const us = abc.map((i) => face[i * 2]);
    // The lining of the mouth, marked apart: skin-coloured, it read as a tongue out of place.
    if (us.every((u) => u > 0.94 && u < 0.96)) mouth.push(k);
    if (Math.min(...us) > 0.9 && Math.max(...abc.map((i) => scalp[i])) < 0) continue;
    const [p, q] = [inside[k * 2], inside[k * 2 + 1]];
    const split = Math.max(...us) - Math.min(...us) > 0.2;
    const mix = (c) => (split ? face[abc[0] * 2 + c] : face[abc[0] * 2 + c] * (1 - p - q) + face[abc[1] * 2 + c] * p + face[abc[2] * 2 + c] * q);
    at.push(k);
    uv.push(mix(0), mix(1));
    crown.push(scalp[abc[0]] * (1 - p - q) + scalp[abc[1]] * p + scalp[abc[2]] * q);
  }
  still = { mouth, triangle, inside, index, place, at: Uint32Array.from(at), uv: Float32Array.from(uv), crown: Float32Array.from(crown) };
  return still;
}

const between = (x, xs, ys) => {
  let k = 1;
  while (k < xs.length - 1 && x > xs[k]) k += 1;
  return ys[k - 1] + (ys[k] - ys[k - 1]) * Math.min(1, Math.max(0, (x - xs[k - 1]) / (xs[k] - xs[k - 1])));
};

/**
 * How much of each spot of the head is under the hair, 0 to 1. `line` is where
 * that hair ends, every 5 degrees around the head it came from, and
 * scripts/makehuman.py cut the hair itself along it.
 */
export function rootsOf(body, { at, triangle, inside, index, place, uv }, line, bare = null, thin = 1) {
  const { mid, rise } = body.more;
  const [here, there] = [rise.map((r) => r[0]), rise.map((r) => r[1])];
  const turns = line.map((_, i) => i * 5);
  const over = new Float32Array(place.length / 3);
  for (let i = 0; i < over.length; i += 1) {
    const [x, y, z] = [0, 1, 2].map((c) => place[i * 3 + c] - mid[c]);
    const turn = (Math.atan2(Math.abs(x) * 1.05, z + 0.082) * 180) / Math.PI;
    over[i] = between(y, here, there) - between(turn, turns, line);
  }
  // Of a head going bald, no roots where its hair is gone.
  const gone = bare && Float32Array.from(over, (_, i) => {
    const [x, y, z] = [0, 1, 2].map((c) => place[i * 3 + c] - mid[c] - [0, 0.025, -0.085][c]);
    const l = Math.hypot(x, y, z) || 1;
    return bare(new Vector3(x / l, y / l, z / l));
  });
  return Float32Array.from(at, (k, n) => {
    if (uv[n * 2] > 0.9 || isEar(uv[n * 2], uv[n * 2 + 1])) return 0;
    const [f, a, b] = [triangle[k], inside[k * 2], inside[k * 2 + 1]];
    const up = over[index[f]] * (1 - a - b) + over[index[f + 1]] * a + over[index[f + 2]] * b;
    const grain = Math.abs(Math.sin(n * 12.9898) * 43758.5453) % 1;
    const left = gone ? Math.max(0, 1 - 1.15 * (gone[index[f]] * (1 - a - b) + gone[index[f + 1]] * a + gone[index[f + 2]] * b)) : 1;
    // What is left of it ends little by little, on every side.
    const edge = gone ? (up + 0.007 + (grain - 0.5) * 0.008) / 0.016 : (up + 0.0025 + (grain - 0.5) * 0.003) / 0.006;
    return Math.min(1, Math.max(0, edge)) * 0.94 * left ** 0.7 * (thin < 1 ? thin * (0.6 + 0.8 * grain) : 1);
  });
}

/** One spot of a sheet between its four nearest. */
function sample(sheet, size, u, v, c) {
  const [x, y] = [Math.min(size - 1.001, Math.max(0, u * size - 0.5)), Math.min(size - 1.001, Math.max(0, v * size - 0.5))];
  const [i, j] = [Math.floor(x), Math.floor(y)];
  const [p, q] = [x - i, y - j];
  const at = (a, b) => sheet[(b * size + a) * 4 + c];
  return (at(i, j) * (1 - p) + at(i + 1, j) * p) * (1 - q) + (at(i, j + 1) * (1 - p) + at(i + 1, j + 1) * p) * q;
}

/**
 * @param {{young: Uint8ClampedArray, old: Uint8ClampedArray|null, share: number}} skins
 * @param {{shaded: boolean, partings: Function|null, points: Float32Array}} head  `points`: where each vertex is now
 * @returns {(px: Uint8ClampedArray, look: object) => void}  paints a whole picture
 */
export function skinPainter(body, { young, old, share }, { shaded, partings, points, line, bare: bald = null, thin = 1 }) {
  const { mouth, triangle, inside, index, place, at, uv, crown } = stillOf(body);
  const roots = line && rootsOf(body, stillOf(body), line, bald, thin);
  const bare = new Uint8ClampedArray(young);
  if (old) for (let i = 0; i < bare.length; i += 1) bare[i] = young[i] * (1 - share) + old[i] * share;
  // How far each spot of the scalp is from a parting, for braids.
  const apart = partings && new Float32Array(at.length).fill(-1);
  if (partings) {
    const p = partings.spot;
    for (let n = 0; n < at.length; n += 1) {
      if (crown[n] <= 0) continue;
      const [f, a, b] = [triangle[at[n]], inside[at[n] * 2], inside[at[n] * 2 + 1]];
      p.set(...[0, 1, 2].map((c) => points[index[f] * 3 + c] * (1 - a - b) + points[index[f + 1] * 3 + c] * a + points[index[f + 2] * 3 + c] * b));
      apart[n] = partings.at(p);
    }
  }
  return (px, look) => {
    const tone = skinBase(look.skin || AS_IS);
    const gain = tone.map((t, c) => Float32Array.from({ length: 256 }, (_, v) => (v * t) / TONE[c]));
    for (let i = 0; i < px.length; i += 4) { px[i] = gain[0][bare[i]]; px[i + 1] = gain[1][bare[i + 1]]; px[i + 2] = gain[2][bare[i + 2]]; px[i + 3] = 255; }
    for (const k of mouth) { px[k * 4] = 116; px[k * 4 + 1] = 42; px[k * 4 + 2] = 42; }
    const age = ageOf(look.years);
    const signs = look.signs || [];
    const beard = look.beard && canHaveBeard(age) ? look.beard : '';
    const onFace = signs.filter((s) => s !== 'vitiligo');
    if (onFace.length || beard) {
      const flat = tone.map((c) => Math.min(255, c));
      const sheet = new Uint8ClampedArray(SIZE * SIZE * 4);
      for (let i = 0; i < sheet.length; i += 4) { [sheet[i], sheet[i + 1], sheet[i + 2]] = flat; sheet[i + 3] = 255; }
      const areas = new Uint8Array(SIZE * SIZE).fill(AREA.skin);
      layMarks(sheet, areas, SIZE, onFace);
      if (beard) layBeard(sheet, areas, SIZE, beard, look.hair ? hexToRgb(look.hair) : undefined);
      const base = flat.map(Math.round);
      for (let n = 0; n < at.length; n += 1) {
        const [u, v] = [uv[n * 2], uv[n * 2 + 1]];
        if (u < 0.1 || u > 0.56 || v > 0.52) continue;
        for (let c = 0; c < 3; c += 1) {
          const now = sample(sheet, SIZE, u, v, c);
          if (Math.abs(now - base[c]) > 1) px[at[n] * 4 + c] *= now / base[c];
        }
      }
    }
    if (signs.includes('vitiligo')) {
      const light = skinBase('#f3e7db');
      const known = new Float32Array(SIZE * SIZE * 2).fill(0.99);
      for (let n = 0; n < at.length; n += 1) { known[at[n] * 2] = uv[n * 2]; known[at[n] * 2 + 1] = uv[n * 2 + 1]; }
      for (let k = 0; k < triangle.length; k += 1) {
        const f = triangle[k];
        if (f < 0) continue;
        const [a, b] = [inside[k * 2], inside[k * 2 + 1]];
        const p = [0, 1, 2].map((c) => place[index[f] * 3 + c] * (1 - a - b) + place[index[f + 1] * 3 + c] * a + place[index[f + 2] * 3 + c] * b);
        // Hands and feet are at the foot of the picture, a strip of their own.
        const much = vitiligoAt(known[k * 2], known[k * 2 + 1], p, k > SIZE * SIZE * 0.78 && p[1] < 1 ? 1 : 0);
        if (much) for (let c = 0; c < 3; c += 1) { const shade = bare[k * 4 + c] / TONE[c]; px[k * 4 + c] += (light[c] * Math.min(1.1, shade ** 0.7) - px[k * 4 + c]) * much * 0.93; }
      }
    }
    if (roots) {
      // Under hair cut short, its roots: between two points of the hair the head
      // bulges through, and there it must be hair that shows.
      const ink = hexToRgb(look.hair || HAIR).map((c) => c * 0.62);
      for (let n = 0; n < at.length; n += 1) if (roots[n] > 0) for (let c = 0; c < 3; c += 1) px[at[n] * 4 + c] += (ink[c] - px[at[n] * 4 + c]) * roots[n];
    }
    if (shaded || partings) {
      const ink = shaded ? hexToRgb(look.hair || HAIR).map((c) => c * 0.5) : [40, 34, 29];
      for (let n = 0; n < at.length; n += 1) {
        if (crown[n] <= 0) continue;
        // Thinner toward the hairline, where hair is short and fine.
        const thick = Math.min(1, crown[n] / 0.009);
        const grain = 0.8 + 0.4 * ((Math.sin(n * 12.9898) * 43758.5453) % 1 + 1) % 1;
        const hair = (shaded ? 1 : Math.min(1, Math.max(0, (apart[n] - 0.0007) / 0.0011)) * grain ** 0.2) * thick * 0.92;
        for (let c = 0; c < 3; c += 1) px[at[n] * 4 + c] += (ink[c] * (shaded ? 1 : grain) - px[at[n] * 4 + c]) * hair;
      }
    }
  };
}
