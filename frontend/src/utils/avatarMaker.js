import { READY_CHARACTERS } from './readyCharacters';
import { DEFAULT_MODEL } from './defaultModel';

/**
 * Making a character out of the ones we have (/teste/avatar).
 *
 * The VALID characters look unrelated, but they are one body: every vertex of
 * one is at the same spot of the texture as a vertex of any other (compared for
 * the five below, two by two, on 2026-12-25: all 22,102 of them, no distance).
 * So a face can be part one and part another, and the areas of the picture
 * (skin, shirt, trousers, hair) only had to be marked once for each.
 *
 * Mouth shapes and bones stay the base's own, which is what keeps it speaking
 * and taking every pose.
 */
export const BASES = READY_CHARACTERS.filter((c) => c.model !== DEFAULT_MODEL).map((c) => ({
  ...c,
  areas: `/characters/areas/${c.id}.png`,
  // The men's hair is painted on the head; the others wear theirs as a separate piece.
  loseHair: !['floral-shirt', 'gray-polo'].includes(c.id),
}));

export const baseById = (id) => BASES.find((b) => b.id === id) || BASES[0];

/** What each number in an areas picture stands for. 0 is eyes, teeth, shoes: never tinted. */
export const AREA = { skin: 1, shirt: 2, trousers: 3, hair: 4 };

// The ten tones of the Monk Skin Tone scale, made so that nobody has to pick
// the nearest of three. Shown by number: a tone has no name that suits everyone.
export const SKIN_TONES = ['#f6ede4', '#f3e7db', '#f7ead0', '#eadaba', '#d7bd96', '#a07e56', '#825c43', '#604134', '#3a312a', '#292420'];
export const HAIR_COLORS = ['#1f1b1a', '#4a2f22', '#7a4a2b', '#b5652f', '#d1a45c', '#a7a7a7', '#5a78c8', '#b4588f'];
export const CLOTHES_COLORS = ['#e8e6e1', '#5f6670', '#23262e', '#b83a3a', '#e09a2f', '#3f8f5f', '#3d6fb8', '#8a63b0'];
export const ACCESSORIES = ['none', 'glasses', 'headphones'];

export const NEW_LOOK = {
  base: 'gray-tshirt', face: '', faceMix: 0.5, hairFrom: '', skin: '', shirt: '', trousers: '', hair: '', accessory: 'none',
};

/**
 * Another base changes who the character is, and keeps what was chosen for it.
 * Mixing a face with itself, or hair on a head that has its own painted on,
 * would do nothing or show both.
 */
export function withBase(look, base) {
  return {
    ...look, base,
    face: look.face === base ? '' : look.face,
    hairFrom: look.hairFrom === base || !baseById(base).loseHair ? '' : look.hairFrom,
  };
}

/** Heads whose hair this one can wear. */
export const hairChoices = (base) => (baseById(base).loseHair ? BASES.filter((b) => b.loseHair) : []);

export function hexToRgb(hex) {
  const n = Number.parseInt(String(hex).replace('#', ''), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/**
 * The scale's swatches are what a skin looks like; a texture is what it is
 * before any light falls on it. Used as they are, the first four tones came out
 * blue-white like plaster and the last two grey.
 */
export function skinBase(hex) {
  const [r, g, b] = hexToRgb(hex);
  const strength = 1.22 - 0.36 * (light(r, g, b) / 255);
  return [r * strength, g * strength * 0.86, b * strength * 0.74];
}

const light = (r, g, b) => 0.3 * r + 0.59 * g + 0.11 * b;

// Hands, ears and legs were painted from other photos than the face, some much
// lighter. Each is brought to the chosen tone from its own average, so they match.
const HEAD = (u, v) => (u > 0.09 && u < 0.6 && v < 0.55 ? 0 : 1);

// How much of the picture's light and shade stays. Hair is painted nearly black
// with bright streaks: at full strength, blond came out striped.
const DEPTH = { skin: 0.85, shirt: 0.9, trousers: 0.9, hair: 0.55 };

/**
 * Paints an RGBA picture in place. The picture's own light and shade is kept:
 * a fold stays a fold and a freckle a freckle, relative to the new colour.
 *
 * @param {Uint8ClampedArray} px     the picture
 * @param {Uint8Array} areas         same size, an AREA number for each pixel
 * @param {number} size              width, also the height
 * @param {{skin?: string, shirt?: string, trousers?: string, hair?: string}} colors  '' leaves an area alone
 */
export function tintAreas(px, areas, size, colors) {
  const wanted = Object.entries(AREA).filter(([name]) => colors[name]).map(([name, id]) => ({ id, skin: name === 'skin', rgb: name === 'skin' ? skinBase(colors[name]) : hexToRgb(colors[name]), depth: DEPTH[name] }));
  if (!wanted.length) return px;
  const zones = {};
  const zoneOf = (id, i) => (id === AREA.skin ? 10 + HEAD((i % size) / size, Math.floor(i / size) / size) : id);
  const chosen = new Map(wanted.map((w) => [w.id, w]));
  for (let i = 0; i < areas.length; i += 1) {
    if (!chosen.has(areas[i])) continue;
    const z = zoneOf(areas[i], i);
    const sum = zones[z] || (zones[z] = [0, 0, 0, 0]);
    sum[0] += px[i * 4]; sum[1] += px[i * 4 + 1]; sum[2] += px[i * 4 + 2]; sum[3] += 1;
  }
  const mean = Object.fromEntries(Object.entries(zones).map(([z, [r, g, b, n]]) => [z, [r / n, g / n, b / n].map((x) => Math.max(1, x))]));
  for (let i = 0; i < areas.length; i += 1) {
    const want = chosen.get(areas[i]);
    if (!want) continue;
    const m = mean[zoneOf(areas[i], i)];
    const o = i * 4;
    if (want.skin) {
      // Part channel by channel: lips stay redder than the cheek. Not all of
      // it, or lightening a dark skin blew its faint blues up into stains.
      const l = light(px[o], px[o + 1], px[o + 2]) / light(...m);
      for (let c = 0; c < 3; c += 1) px[o + c] = want.rgb[c] * Math.min(1.35, (0.6 * l + 0.4 * (px[o + c] / m[c])) ** want.depth);
    } else {
      const k = Math.min(1.8, Math.max(0.3, (light(px[o], px[o + 1], px[o + 2]) / light(...m)) ** want.depth));
      for (let c = 0; c < 3; c += 1) px[o + c] = want.rgb[c] * k;
    }
  }
  return px;
}

/**
 * For each vertex of one body, the vertex of the other at the same spot of the
 * texture; -1 where there is none. Coordinates are flat [u, v, u, v…], 0 to 1.
 *
 * Left and right gums share one drawing, so a spot can belong to two vertices:
 * `places` ({ from, to }, flat x, y, z) then tells them apart.
 */
export function sameSpots(from, to, places = null) {
  const near = 0.0006;
  const tie = 1e-5;
  const apart = (i, j) => (places
    ? Math.hypot(...[0, 1, 2].map((c) => places.from[i * 3 + c] - places.to[j * 3 + c]))
    : 0);
  const cells = 512;
  const grid = new Map();
  const cell = (u, v) => Math.floor(v * cells) * 4096 + Math.floor(u * cells);
  for (let j = 0; j < to.length / 2; j += 1) {
    const key = cell(to[j * 2], to[j * 2 + 1]);
    if (grid.has(key)) grid.get(key).push(j); else grid.set(key, [j]);
  }
  const found = new Int32Array(from.length / 2).fill(-1);
  for (let i = 0; i < found.length; i += 1) {
    const u = from[i * 2];
    const v = from[i * 2 + 1];
    let best = near;
    let gap = Infinity;
    for (let dv = -1; dv <= 1; dv += 1) {
      for (let du = -1; du <= 1; du += 1) {
        for (const j of grid.get(cell(u + du / cells, v + dv / cells)) || []) {
          const d = Math.hypot(to[j * 2] - u, to[j * 2 + 1] - v);
          if (d > best + tie) continue;
          const g = apart(i, j);
          if (d < best - tie || g < gap) { gap = g; found[i] = j; }
          best = Math.min(best, d);
        }
      }
    }
  }
  return found;
}

/**
 * How much of the other face a spot takes, 0 to 1. Whole from brow to chin,
 * none by the hairline: some heads have hair modelled on, which would come out
 * through a wig, and the neck has to meet the base's own shoulders.
 */
export function faceShare(u, v) {
  // The lining of the mouth, drawn in two corners of its own: it goes with the
  // lips, or it stays behind and comes out through them.
  if ((u < 0.087 && v < 0.087) || (u > 0.885 && u < 0.975 && v > 0.382 && v < 0.455)) return 1;
  const d = Math.hypot((u - 0.327) / 0.2, (v - 0.32) / 0.19);
  const t = Math.min(1, Math.max(0, (1.12 - d) / 0.4));
  return t * t * (3 - 2 * t);
}

/**
 * Brings the other face's picture along with its shape, in the base's own
 * tone. With the shape alone, the lips had the other's form and the base's paint,
 * which does not reach as far.
 */
export function mixFaces(px, other, areas, size, mix) {
  const sums = [new Float64Array(3), new Float64Array(3)];
  const spotsInFace = [];
  for (let i = 0; i < areas.length; i += 1) {
    if (areas[i] !== AREA.skin) continue;
    const share = faceShare((i % size) / size, Math.floor(i / size) / size);
    if (share <= 0) continue;
    spotsInFace.push([i * 4, share * mix]);
    for (let c = 0; c < 3; c += 1) { sums[0][c] += px[i * 4 + c]; sums[1][c] += other[i * 4 + c]; }
  }
  const tone = [0, 1, 2].map((c) => sums[0][c] / Math.max(1, sums[1][c]));
  for (const [o, k] of spotsInFace) {
    for (let c = 0; c < 3; c += 1) px[o + c] = px[o + c] * (1 - k) + Math.min(255, other[o + c] * tone[c]) * k;
  }
  return px;
}
