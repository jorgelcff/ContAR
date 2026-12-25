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
  wig: !['floral-shirt', 'gray-polo'].includes(c.id),
}));

export const baseById = (id) => BASES.find((b) => b.id === id) || BASES[0];

/** What each number in an areas picture stands for. 0 is eyes, teeth, shoes: never tinted. */
export const AREA = { skin: 1, shirt: 2, trousers: 3, hair: 4 };

// The ten tones of the Monk Skin Tone scale, made so that nobody has to pick
// the nearest of three. Shown by number: a tone has no name that suits everyone.
export const SKIN_TONES = ['#f6ede4', '#f3e7db', '#f7ead0', '#eadaba', '#d7bd96', '#a07e56', '#825c43', '#604134', '#3a312a', '#292420'];
export const HAIR_COLORS = ['#1f1b1a', '#4a2f22', '#7a4a2b', '#b5652f', '#d1a45c', '#a7a7a7', '#5a78c8', '#b4588f'];
export const CLOTHES_COLORS = ['#e8e6e1', '#5f6670', '#23262e', '#b83a3a', '#e09a2f', '#3f8f5f', '#3d6fb8', '#8a63b0'];
export const ACCESSORIES = ['glasses', 'hearing', 'headphones'];

export const NEW_LOOK = {
  base: 'gray-tshirt', face: '', faceMix: 0.5, hairStyle: '', skin: '', shirt: '', trousers: '', hair: '', accessories: [],
};

/**
 * Hair for any head. `wig` is another character's piece of hair, `painted` the
 * scalp of one whose hair is drawn on it, `made` one of utils/hairShapes.js.
 */
export const HAIR_STYLES = [
  { id: 'bald', labelKey: 'amHairBald' },
  { id: 'coils', labelKey: 'amHairCoils', made: 'coils' },
  { id: 'afro', labelKey: 'amHairAfro', made: 'afro' },
  { id: 'cornrows', labelKey: 'amHairCornrows', made: 'cornrows' },
  { id: 'braids', labelKey: 'amHairBraids', made: 'braids' },
  { id: 'curly', labelKey: 'amHairCurly', wig: 'gray-tshirt' },
  { id: 'fringe', labelKey: 'amHairFringe', wig: 'red-sweater', alsoOn: 'blue-shirt' },
  { id: 'short', labelKey: 'amHairShort', painted: 'gray-polo' },
  { id: 'wavy', labelKey: 'amHairWavy', painted: 'floral-shirt' },
].map((h) => ({ ...h, picture: `/characters/hair/${h.id}.webp` }));

/** The style a base comes with. */
export const ownHair = (base) => HAIR_STYLES.find((h) => [h.wig, h.painted, h.alsoOn].includes(base)).id;

/** What to do to this head: whose scalp it takes, whose hair it wears, what is made for it. */
export function hairPlan(look) {
  const style = HAIR_STYLES.find((h) => h.id === look.hairStyle);
  if (!style || style.id === ownHair(look.base)) return { scalp: '', wig: '', made: '', keep: true };
  // Under a wig those heads are bare, which is what everything but painted hair needs.
  const scalp = style.painted || (baseById(look.base).wig ? '' : 'gray-tshirt');
  return { scalp, wig: style.wig || '', made: style.made || '', keep: false };
}

/** Another base changes who the character is, and keeps what was chosen for it. */
export function withBase(look, base) {
  return {
    ...look, base,
    face: look.face === base ? '' : look.face,
  };
}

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
export const isEar = (u, v) => u < 0.092 && v > 0.392 && v < 0.6;
const fromFace = (u, v) => Math.hypot((u - 0.327) / 0.2, (v - 0.32) / 0.19);

export function faceShare(u, v) {
  // Each ear is drawn apart but meets the head at a slit: it goes as far as the
  // slit does, whole, or it would come off.
  if (isEar(u, v)) return faceShare(0.135, 0.31);
  // The lining of the mouth, drawn in two corners of its own: it goes with the
  // lips, or it stays behind and comes out through them.
  if ((u < 0.087 && v < 0.087) || (u > 0.885 && u < 0.975 && v > 0.382 && v < 0.455)) return 1;
  const d = fromFace(u, v);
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

// The head's part of the picture; a hand is drawn right beside it.
const SIDE = [0.5, 0.5, 0.5, 0.611, 0.632, 0.65, 0.65, 0.649, 0.649, 0.645, 0.633, 0.622, 0.609, 0.6]; // every 0.03 down
const HEAD_SIDE = (v) => {
  const at = Math.min(SIDE.length - 1.001, Math.max(0, (v - 0.01) / 0.03));
  const k = Math.floor(at);
  return v < 0.095 ? 0.5 : SIDE[k] + (SIDE[k + 1] - SIDE[k]) * (at - k);
};

/** Where hair can be: all of the head that is not face, ears or neck. */
export const isScalp = (u, v) => u < HEAD_SIDE(v) && v < 0.42 && fromFace(u, v) > 1.02 && !(u < 0.09 && v < 0.09);

/**
 * How much of another head's scalp a spot takes: whole over the crown, none by
 * the face and at the neck, so that a head with hair modelled on can go bald.
 */
export function scalpShare(u, v) {
  if (isEar(u, v) || u > HEAD_SIDE(v) || v > 0.55 || (u < 0.087 && v < 0.087)) return 0;
  // The slits where the ears meet the head do not move, because the ears do not.
  const slit = Math.min(Math.hypot((u - 0.135) / 0.03, (v - 0.31) / 0.06), Math.hypot((u - 0.515) / 0.03, (v - 0.31) / 0.06));
  const ramp = (x) => { const t = Math.min(1, Math.max(0, x)); return t * t * (3 - 2 * t); };
  return ramp((fromFace(u, v) - 0.72) / 0.35) * ramp((0.46 - v) / 0.08) * ramp(slit - 1);
}

/**
 * Draws another's scalp over this one: hair where that one has hair, and skin
 * in this one's tone where only this one had. `areas` is changed to match.
 */
export function swapScalp(px, areas, other, otherAreas, size) {
  // New skin is grown inward from the skin around it, cell by cell, with only
  // the shade of the other's: one colour for all of it left a visible cap, and a
  // dark scalp lightened channel by channel came out purple.
  const cells = 64;
  const step = size / cells;
  const cell = new Float32Array(cells * cells * 4);
  const swap = [];
  let shade = 0;
  // A little past the hair as well: its edge is painted on the skin as stubble.
  const reach = Math.round(size * 0.012);
  let around = Uint8Array.from(areas, (a) => (a === AREA.hair ? 1 : 0));
  for (const stride of around.includes(1) ? [1, size] : []) {
    const wide = around.slice();
    for (let i = 0; i < around.length; i += 1) if (around[i] && (!around[i - stride] || !around[i + stride])) for (let k = -reach; k <= reach; k += 1) wide[i + k * stride] = 1;
    around = wide;
  }
  for (let i = 0; i < areas.length; i += 1) {
    const x = i % size;
    const y = Math.floor(i / size);
    if (x / size > HEAD_SIDE(y / size) || y / size > 0.53) continue;
    if (areas[i] === AREA.hair || otherAreas[i] === AREA.hair || (around[i] && areas[i] === AREA.skin)) { swap.push(i); shade += light(other[i * 4], other[i * 4 + 1], other[i * 4 + 2]); continue; }
    if (areas[i] !== AREA.skin) continue;
    const c = (Math.floor(y / step) * cells + Math.floor(x / step)) * 4;
    for (let k = 0; k < 3; k += 1) cell[c + k] += px[i * 4 + k];
    cell[c + 3] += 1;
  }
  shade /= Math.max(1, swap.length);
  let known = new Uint8Array(cells * cells);
  for (let c = 0; c < known.length; c += 1) {
    const n = cell[c * 4 + 3];
    if (n < step * step * 0.6) continue; // at the hairline half of it is stubble
    known[c] = 1;
    for (let k = 0; k < 3; k += 1) cell[c * 4 + k] /= n;
  }
  for (let round = 0; round < cells && known.includes(0) && known.includes(1); round += 1) {
    const next = known.slice();
    for (let c = 0; c < known.length; c += 1) {
      if (known[c]) continue;
      const near = [c % cells ? c - 1 : -1, (c + 1) % cells ? c + 1 : -1, c - cells, c + cells].filter((n) => known[n]);
      if (!near.length) continue;
      for (let k = 0; k < 3; k += 1) cell[c * 4 + k] = near.reduce((t, n) => t + cell[n * 4 + k], 0) / near.length;
      next[c] = 1;
    }
    known = next;
  }
  // The back of the head is where left and right edges of the picture meet:
  // grown from different sides, they met in a line down the middle.
  const middle = 0.327 * cells * 2;
  const both = cell.slice();
  for (let c = 0; c < known.length; c += 1) {
    if (cell[c * 4 + 3] >= step * step * 0.6) continue;
    const twin = Math.round(middle - (c % cells) - 1);
    if (twin < 0 || twin >= cells) continue;
    for (let k = 0; k < 3; k += 1) both[c * 4 + k] = (cell[c * 4 + k] + cell[(c - (c % cells) + twin) * 4 + k]) / 2;
  }
  const grown = (x, y, k) => {
    const [cx, cy] = [Math.min(cells - 1.001, Math.max(0, x / step - 0.5)), Math.min(cells - 1.001, Math.max(0, y / step - 0.5))];
    const [a, b] = [Math.floor(cx), Math.floor(cy)];
    const at = (p, q) => both[(q * cells + p) * 4 + k];
    return (at(a, b) * (a + 1 - cx) + at(a + 1, b) * (cx - a)) * (b + 1 - cy) + (at(a, b + 1) * (a + 1 - cx) + at(a + 1, b + 1) * (cx - a)) * (cy - b);
  };
  for (const i of swap) {
    const hair = otherAreas[i] === AREA.hair;
    const k = Math.min(1.04, Math.max(0.94, Math.sqrt(light(other[i * 4], other[i * 4 + 1], other[i * 4 + 2]) / shade)));
    for (let c = 0; c < 3; c += 1) px[i * 4 + c] = hair ? other[i * 4 + c] : grown(i % size, Math.floor(i / size), c) * k;
    areas[i] = hair ? AREA.hair : AREA.skin;
  }
}

/** Darkens the scalp under hair that lets it through. */
export function shadeScalp(px, areas, size) {
  for (let i = 0; i < areas.length; i += 1) {
    if (areas[i] !== AREA.skin || !isScalp((i % size) / size, Math.floor(i / size) / size)) continue;
    px[i * 4] = 44; px[i * 4 + 1] = 38; px[i * 4 + 2] = 33;
    areas[i] = AREA.hair;
  }
}

/**
 * Hair drawn on the scalp under braids, with the partings left as skin: the
 * partings come first and the braids follow them, as when it is done by hand.
 * A plain dark scalp read as a cap.
 *
 * @param {Float32Array} uv             where each vertex falls in the picture
 * @param {ArrayLike<number>} index
 * @param {(i: number, j: number, k: number, a: number, b: number, c: number) => number} parting
 *   metres to the nearest parting, for a spot of a triangle given by its three weights
 */
export function paintPartings(px, areas, size, uv, index, parting) {
  for (let f = 0; f < index.length; f += 3) {
    const [i, j, k] = [index[f], index[f + 1], index[f + 2]];
    const x = [i, j, k].map((n) => uv[n * 2] * size);
    const y = [i, j, k].map((n) => uv[n * 2 + 1] * size);
    if (Math.max(...y) > size * 0.45 || Math.min(...x) > size * 0.66) continue;
    const whole = (x[1] - x[0]) * (y[2] - y[0]) - (x[2] - x[0]) * (y[1] - y[0]);
    if (!whole) continue;
    for (let row = Math.floor(Math.min(...y)); row <= Math.max(...y); row += 1) {
      for (let col = Math.floor(Math.min(...x)); col <= Math.max(...x); col += 1) {
        const [u, v] = [(col + 0.5) / size, (row + 0.5) / size];
        if (!isScalp(u, v) || isEar(u, v)) continue;
        const b = ((col + 0.5 - x[0]) * (y[2] - y[0]) - (x[2] - x[0]) * (row + 0.5 - y[0])) / whole;
        const c = ((x[1] - x[0]) * (row + 0.5 - y[0]) - (col + 0.5 - x[0]) * (y[1] - y[0])) / whole;
        if (b < -0.05 || c < -0.05 || b + c > 1.05) continue;
        const o = row * size + col;
        if (areas[o] !== AREA.skin) continue;
        // Thinner toward the hairline, where hair is short and fine.
        const thick = Math.min(1, (fromFace(u, v) - 1.02) / 0.07);
        const hair = Math.min(1, Math.max(0, (parting(i, j, k, 1 - b - c, b, c) - 0.0007) / 0.0011)) * thick;
        const grain = 0.8 + 0.4 * ((Math.sin(col * 12.9898 + row * 78.233) * 43758.5453) % 1 + 1) % 1;
        [40, 34, 29].forEach((ink, n) => { px[o * 4 + n] = px[o * 4 + n] * (1 - hair * 0.92) + ink * grain * hair * 0.92; });
        if (hair > 0.6) areas[o] = AREA.hair;
      }
    }
  }
}
