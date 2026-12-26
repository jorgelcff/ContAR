/**
 * What can be chosen in the character maker (/teste/avatar), and what is known
 * of the picture its hair, beards and marks were first drawn for: that of the
 * VALID characters, which it was made with before (scripts/makehuman.py says
 * where each spot of this body is on that one).
 */

/** What each number in an areas picture stands for. 0 is eyes, teeth, shoes: never tinted. */
export const AREA = { skin: 1, shirt: 2, trousers: 3, hair: 4 };

// The ten tones of the Monk Skin Tone scale, made so that nobody has to pick
// the nearest of three. Shown by number: a tone has no name that suits everyone.
export const SKIN_TONES = ['#f6ede4', '#f3e7db', '#f7ead0', '#eadaba', '#d7bd96', '#a07e56', '#825c43', '#604134', '#3a312a', '#292420'];
export const HAIR_COLORS = ['#1f1b1a', '#4a2f22', '#7a4a2b', '#b5652f', '#d1a45c', '#a7a7a7', '#5a78c8', '#b4588f'];
export const CLOTHES_COLORS = ['#e8e6e1', '#5f6670', '#23262e', '#b83a3a', '#e09a2f', '#3f8f5f', '#3d6fb8', '#8a63b0'];
export const HEAD_ACCESSORIES = ['glasses', 'darkglasses', 'hearing', 'cochlear', 'headphones'];
export const BODY_ACCESSORIES = ['lanyard', 'glucose', 'pump'];
export const ACCESSORIES = [...HEAD_ACCESSORIES, ...BODY_ACCESSORIES];

// Two of these would be in the same place.
const INSTEAD = [['glasses', 'darkglasses'], ['hearing', 'cochlear']];

/** One more accessory or one less, taking off what is in its place. */
export function toggleAccessory(worn, id) {
  if (worn.includes(id)) return worn.filter((a) => a !== id);
  const out = INSTEAD.filter((pair) => pair.includes(id)).flat();
  return [...worn.filter((a) => !out.includes(a)), id];
}
export const GAZES = ['in', 'out'];

export const NEW_LOOK = {
  who: 'h1', face: '', faceMix: 0.5, tune: {}, hairStyle: 'curly', hairLength: 0, hairVolume: 0, skin: '', shirt: '', trousers: '', hair: '', accessories: [], years: 32, age: 'adult', figure: -0.8, build: 0, height: 0, shoulders: 0,
  top: 'tshirt', bottom: 'trousers', print: '', printColor: '', over: '', overColor: '', headwear: '', headwearColor: '', aid: '', aidColor: '', limb: '', limbSide: '', limbFree: false, belly: 0, signs: [], beard: '', gaze: '',
};

/**
 * Hair for any head. `wig` was a VALID character's piece of hair, `painted` the
 * hair modelled on the head of one (both scripts/hairFromValid.mjs), `made` is
 * one of utils/hairShapes.js, `laid` one made for this body by MakeHuman's artists, or made out of
 * one (utils/hairLaid.js). `cap` is whose
 * hair another style is made over (utils/hairLocks.js). `adjusts` is what of it
 * can be chosen: l its length, v its volume.
 */
export const HAIR_GROUPS = { short: 'amHairGroupShort', medium: 'amHairGroupMedium', long: 'amHairGroupLong', coily: 'amHairGroupCoily', tied: 'amHairGroupTied' };
const hairs = (group, list) => list.map((h) => ({ adjusts: '', ...h, group, picture: `/characters/hair/${h.id}.webp` }));
export const HAIR_STYLES = [
  ...hairs('short', [
    { id: 'bald', labelKey: 'amHairBald' },
    { id: 'balding', labelKey: 'amHairBalding', laid: true },
    { id: 'thinning', labelKey: 'amHairThinning', laid: true },
    { id: 'fade', labelKey: 'amHairFade', painted: true, adjusts: 'lv' },
    { id: 'slick', labelKey: 'amHairSlick', painted: true, adjusts: 'lv' },
    { id: 'quiff', labelKey: 'amHairQuiff', painted: true, adjusts: 'lv' },
    { id: 'peak', labelKey: 'amHairPeak', painted: true, adjusts: 'v' },
    { id: 'short', labelKey: 'amHairShort', painted: true, adjusts: 'lv' },
    { id: 'swept', labelKey: 'amHairSwept', laid: true },
    { id: 'combed', labelKey: 'amHairCombed', laid: true },
    { id: 'wavy', labelKey: 'amHairWavy', painted: true, adjusts: 'lv' },
    { id: 'curlytop', labelKey: 'amHairCurlyTop', painted: true, cap: 'fade', adjusts: 'lv' },
    { id: 'sidepart', labelKey: 'amHairSidePart', painted: true, cap: 'slick', adjusts: 'v' },
    { id: 'spiky', labelKey: 'amHairSpiky', painted: true, cap: 'fade', adjusts: 'l' },
    { id: 'mohawk', labelKey: 'amHairMohawk', painted: true, cap: 'fade', adjusts: 'l' },
    { id: 'bowl', labelKey: 'amHairBowl', painted: true, adjusts: 'v' },
  ]),
  ...hairs('medium', [
    { id: 'bob', labelKey: 'amHairBob', laid: true, adjusts: 'lv' },
    { id: 'lob', labelKey: 'amHairLob', laid: true, adjusts: 'lv' },
    { id: 'curledbob', labelKey: 'amHairCurledBob', laid: true, adjusts: 'lv' },
    { id: 'sidebob', labelKey: 'amHairSideBob', laid: true, adjusts: 'lv' },
    { id: 'layers', labelKey: 'amHairLayers', laid: true, adjusts: 'lv' },
    { id: 'flatfringe', labelKey: 'amHairFlatFringe', laid: true, adjusts: 'lv' },
    { id: 'straight', labelKey: 'amHairParted', wig: true, adjusts: 'l' },
    { id: 'fringe', labelKey: 'amHairFringe', wig: true, adjusts: 'l' },
    { id: 'curly', labelKey: 'amHairCurly', wig: true, adjusts: 'l' },
    { id: 'ringlets', labelKey: 'amHairRinglets', made: 'ringlets', adjusts: 'l' },
  ]),
  ...hairs('long', [
    { id: 'longstraight', labelKey: 'amHairStraight', laid: true, adjusts: 'lv' },
    { id: 'longsleek', labelKey: 'amHairLongSleek', laid: true, adjusts: 'lv' },
    { id: 'longwavy', labelKey: 'amHairLongWavy', laid: true, adjusts: 'lv' },
    { id: 'longcurly', labelKey: 'amHairLongCurly', laid: true, adjusts: 'lv' },
    { id: 'longcoily', labelKey: 'amHairLongCoily', laid: true, adjusts: 'lv' },
  ]),
  ...hairs('coily', [
    { id: 'coils', labelKey: 'amHairCoils', made: 'coils', adjusts: 'v' },
    { id: 'afro', labelKey: 'amHairAfro', made: 'afro', adjusts: 'v' },
    { id: 'flattop', labelKey: 'amHairFlatTop', made: 'flattop', adjusts: 'l' },
    { id: 'puffs', labelKey: 'amHairPuffs', made: 'puffs', adjusts: 'v' },
    { id: 'highpuff', labelKey: 'amHairHighPuff', made: 'highpuff', adjusts: 'v' },
    { id: 'cornrows', labelKey: 'amHairCornrows', made: 'cornrows', adjusts: 'l' },
    { id: 'braids', labelKey: 'amHairBraids', made: 'braids', adjusts: 'l' },
    { id: 'locs', labelKey: 'amHairLocs', made: 'locs', adjusts: 'l' },
  ]),
  ...hairs('tied', [
    { id: 'bun', labelKey: 'amHairBun', painted: true },
    { id: 'topknot', labelKey: 'amHairTopKnot', laid: true },
    { id: 'ponytail', labelKey: 'amHairPonytail', laid: true, adjusts: 'l' },
    { id: 'halfup', labelKey: 'amHairHalfUp', laid: true, adjusts: 'lv' },
    { id: 'onebraid', labelKey: 'amHairOneBraid', laid: true, adjusts: 'l' },
    { id: 'twobraids', labelKey: 'amHairTwoBraids', painted: true, cap: 'bun', tied: 'braids', adjusts: 'l' },
    { id: 'pinned', labelKey: 'amHairPinned', painted: true },
  ]),
];

/** How much longer and fuller than the style as it comes, from what the sliders say, -1 to 1. */
export function hairSizes({ hairLength = 0, hairVolume = 0 }, { adjusts = '' } = {}) {
  const size = (by, k) => (adjusts.includes(k) ? 1 + by * 0.55 : 1);
  return { long: size(hairLength, 'l'), full: size(hairVolume, 'v') };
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

export const light = (r, g, b) => 0.3 * r + 0.59 * g + 0.11 * b;

/** The ears, drawn apart from the head. */
export const isEar = (u, v) => u < 0.092 && v > 0.392 && v < 0.6;
const fromFace = (u, v) => Math.hypot((u - 0.327) / 0.2, (v - 0.32) / 0.19);

// The head's part of the picture; a hand is drawn right beside it.
const SIDE = [0.5, 0.5, 0.5, 0.611, 0.632, 0.65, 0.65, 0.649, 0.649, 0.645, 0.633, 0.622, 0.609, 0.6]; // every 0.03 down
const HEAD_SIDE = (v) => {
  const at = Math.min(SIDE.length - 1.001, Math.max(0, (v - 0.01) / 0.03));
  const k = Math.floor(at);
  return v < 0.095 ? 0.5 : SIDE[k] + (SIDE[k + 1] - SIDE[k]) * (at - k);
};

/** Where hair can be: all of the head that is not face, ears or neck. */
export const isScalp = (u, v) => !isEar(u, v) && u < HEAD_SIDE(v) && v < 0.42 && fromFace(u, v) > 1.02 && !(u < 0.09 && v < 0.09);

const GREY = '#a7a7a7';

/** Another age. Hair goes grey with it, unless a colour was chosen. */
export function withAge(look, age) {
  let { hair } = look;
  if (age === 'elder' && !hair) hair = GREY;
  if (age !== 'elder' && look.age === 'elder' && hair === GREY) hair = '';
  return { ...look, age, hair };
}

export const MIDDLE = 0.325;

const at3 = (x, y, z) => { const n = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453; return n - Math.floor(n); };
/** Smooth noise from 0 to 1, the same every time, one lump for each whole step. */
export function seededNoise(x, y, z) {
  const [i, j, k] = [x, y, z].map(Math.floor);
  const [a, b, c] = [x - i, y - j, z - k].map((t) => t * t * (3 - 2 * t));
  let sum = 0;
  for (let n = 0; n < 8; n += 1) {
    const [p, q, r] = [n & 1, (n >> 1) & 1, n >> 2];
    sum += (p ? a : 1 - a) * (q ? b : 1 - b) * (r ? c : 1 - c) * at3(i + p, j + q, k + r);
  }
  return sum;
}
