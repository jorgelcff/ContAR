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
  who: 'h1', face: '', faceMix: 0.5, tune: {}, hairStyle: 'curly', skin: '', shirt: '', trousers: '', hair: '', accessories: [], years: 32, age: 'adult', figure: -0.8, build: 0, height: 0, shoulders: 0,
  top: 'tshirt', bottom: 'trousers', print: '', printColor: '', over: '', overColor: '', headwear: '', headwearColor: '', aid: '', aidColor: '', limb: '', limbSide: '', limbFree: false, belly: 0, signs: [], beard: '', gaze: '',
};

/**
 * Hair for any head. `wig` was a VALID character's piece of hair, `painted` the
 * hair modelled on the head of one (both scripts/hairFromValid.mjs), `made` is
 * one of utils/hairShapes.js. `cap` is whose hair another style is made over
 * (utils/hairLocks.js).
 */
export const HAIR_STYLES = [
  { id: 'bald', labelKey: 'amHairBald' },
  { id: 'coils', labelKey: 'amHairCoils', made: 'coils' },
  { id: 'afro', labelKey: 'amHairAfro', made: 'afro' },
  { id: 'cornrows', labelKey: 'amHairCornrows', made: 'cornrows' },
  { id: 'braids', labelKey: 'amHairBraids', made: 'braids' },
  { id: 'locs', labelKey: 'amHairLocs', made: 'locs' },
  { id: 'puffs', labelKey: 'amHairPuffs', made: 'puffs' },
  { id: 'highpuff', labelKey: 'amHairHighPuff', made: 'highpuff' },
  { id: 'flattop', labelKey: 'amHairFlatTop', made: 'flattop' },
  { id: 'ringlets', labelKey: 'amHairRinglets', made: 'ringlets' },
  { id: 'curly', labelKey: 'amHairCurly', wig: true },
  { id: 'fringe', labelKey: 'amHairFringe', wig: true },
  { id: 'straight', labelKey: 'amHairStraight', wig: true },
  { id: 'bun', labelKey: 'amHairBun', painted: true },
  { id: 'ponytail', labelKey: 'amHairPonytail', painted: true, cap: 'bun', tied: 'tail' },
  { id: 'twobraids', labelKey: 'amHairTwoBraids', painted: true, cap: 'bun', tied: 'braids' },
  { id: 'pinned', labelKey: 'amHairPinned', painted: true },
  { id: 'bowl', labelKey: 'amHairBowl', painted: true },
  { id: 'fade', labelKey: 'amHairFade', painted: true },
  { id: 'slick', labelKey: 'amHairSlick', painted: true },
  { id: 'quiff', labelKey: 'amHairQuiff', painted: true },
  { id: 'peak', labelKey: 'amHairPeak', painted: true },
  { id: 'short', labelKey: 'amHairShort', painted: true },
  { id: 'wavy', labelKey: 'amHairWavy', painted: true },
  { id: 'curlytop', labelKey: 'amHairCurlyTop', painted: true, cap: 'fade' },
  { id: 'sidepart', labelKey: 'amHairSidePart', painted: true, cap: 'slick' },
  { id: 'spiky', labelKey: 'amHairSpiky', painted: true, cap: 'fade' },
  { id: 'mohawk', labelKey: 'amHairMohawk', painted: true, cap: 'fade' },
].map((h) => ({ ...h, picture: `/characters/hair/${h.id}.webp` }));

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
