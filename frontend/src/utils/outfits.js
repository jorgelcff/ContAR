import { AREA } from './avatarMaker';

/**
 * Clothes for the characters of /teste/avatar.
 *
 * The five VALID bodies share one layout of the picture, so what one of them
 * wears fits any other: a top is the top of another's picture, laid over this
 * one. What no picture has (skirts, a lab coat, a veil) is made in
 * utils/garments.js.
 */
const drawn = (list) => list.map((c) => ({ ...c, picture: `/characters/parts/${c.labelKey.slice(2).toLowerCase()}.webp` }));
export const TOPS = drawn([
  { id: 'gray-tshirt', labelKey: 'amTopTshirt' },
  { id: 'gray-polo', labelKey: 'amTopPolo' },
  { id: 'floral-shirt', labelKey: 'amTopPrinted' },
  { id: 'blue-shirt', labelKey: 'amTopShirt' },
  { id: 'red-sweater', labelKey: 'amTopSweater' },
]);
export const BOTTOMS = drawn([
  { id: 'gray-polo', labelKey: 'amBottomLong' },
  { id: 'gray-tshirt', labelKey: 'amBottomShort' },
  { id: 'skirt', labelKey: 'amBottomSkirt', made: true },
  { id: 'longskirt', labelKey: 'amBottomLongSkirt', made: true },
]);
export const OVERS = drawn([
  { id: 'coat', labelKey: 'amOverCoat' },
  { id: 'labcoat', labelKey: 'amOverLab' },
]);
export const HEADWEAR = drawn([
  { id: 'hijab', labelKey: 'amHeadHijab' },
  { id: 'turban', labelKey: 'amHeadTurban' },
  { id: 'scarf', labelKey: 'amHeadScarf' },
]);

/** The bottom a base comes with: the men wear long trousers, the others cropped ones. */
export const ownBottom = (base) => (['gray-polo', 'floral-shirt'].includes(base) ? 'gray-polo' : 'gray-tshirt');

/**
 * Whose picture each part of the clothes is taken from; '' is this one's own.
 * `calves` is whose legs lend only their shape.
 */
export function clothesPlan(look) {
  const top = look.top && look.top !== look.base ? look.top : '';
  const skirt = ['skirt', 'longskirt'].includes(look.bottom);
  // Long trousers would leave nothing of an artificial leg to see.
  const wanted = look.limb === 'leg' ? 'gray-tshirt' : look.bottom;
  const bottom = !skirt && wanted && wanted !== ownBottom(look.base) ? wanted : '';
  // Straight trouser legs, to be thinned into legs: a modelled cuff would show.
  const calves = skirt ? 'gray-polo' : '';
  return { top, bottom, skirt: skirt ? look.bottom : '', calves };
}

// Shoes and socks are not marked as an area: they are never tinted.
const SHOES = (u, v) => (u > 0.76 && v > 0.09 && v < 0.395 && u + v > 0.93) || (u > 0.276 && u < 0.31 && v > 0.57 && v < 0.885);
const BELT = (u, v) => u > 0.66 && u < 0.703 && v > 0.48 && v < 0.975;
const isHead = (u, v) => u > 0.09 && u < 0.6 && v < 0.55;

/** The legs, trousers or not, in the picture. */
export const isLeg = (u, v) => u > 0.27 && u < 0.67 && v > 0.45 && !(u < 0.53 && v > 0.935) && !(u < 0.35 && v > 0.875);

// How thick a leg is, from the hip (0) to the knee (1) and the ankle (2), in metres.
const LEG = [[0.15, 0.09], [0.45, 0.074], [0.86, 0.054], [1, 0.053], [1.28, 0.055], [1.62, 0.043], [1.86, 0.035], [2, 0.034], [2.6, 0.03]];

/** By how much to thin a trouser leg into a leg, `far` from the bone at `t`. */
export function thinLeg(t, far) {
  if (t <= LEG[0][0] || far <= 0) return 1;
  const i = Math.max(1, LEG.findIndex(([k]) => k >= t));
  const [[a, ra], [b, rb]] = [LEG[i - 1], LEG[i]];
  const most = ra + ((rb - ra) * (Math.min(t, b) - a)) / (b - a);
  const grown = Math.min(1, (t - LEG[0][0]) / 0.3);
  return far > most ? 1 + (most / far - 1) * grown : 1;
}

function bareSkin(px, areas, size) {
  const sum = [0, 0, 0];
  let n = 0;
  for (let i = 0; i < areas.length; i += 7) {
    if (areas[i] !== AREA.skin || isHead((i % size) / size, Math.floor(i / size) / size)) continue;
    for (let c = 0; c < 3; c += 1) sum[c] += px[i * 4 + c];
    n += 1;
  }
  return sum.map((s) => Math.max(1, s / Math.max(1, n)));
}

/**
 * Lets a piece of cloth run over its edge into what no area claims: the edges of
 * two pictures differ by a few dots, and the gap showed as a strip of skin.
 */
function bleed(px, areas, id, size, far = Math.round(size / 80)) {
  const out = { px: Uint8ClampedArray.from(px), areas: Uint8Array.from(areas) };
  for (const [step, line] of [[1, size], [-1, size], [size, 1], [-size, 1]]) {
    for (let row = 0; row < size; row += 1) {
      let last = -1;
      let gone = far + 1;
      for (let k = 0; k < size; k += 1) {
        const o = row * line + (step > 0 ? k : size - 1 - k) * Math.abs(step);
        if (areas[o] === id) { last = o; gone = 0; continue; }
        gone += 1;
        if (gone > far || areas[o] !== 0 || out.areas[o] === id) continue;
        out.areas[o] = id;
        for (let c = 0; c < 3; c += 1) out.px[o * 4 + c] = px[last * 4 + c];
      }
    }
  }
  return out;
}

/**
 * Lays another character's top or bottom over this one's picture, in place.
 * Where theirs leaves skin bare and ours did not, it is their arm in our tone.
 * @returns {Uint8Array}  1 where it was laid: the relief of the cloth goes there too
 */
export function wearPart(px, areas, from, part, size) {
  const id = part === 'top' ? AREA.shirt : AREA.trousers;
  const other = part === 'top' ? bleed(from.px, from.areas, id, size) : from;
  const worn = new Uint8Array(areas.length);
  const mine = bareSkin(px, areas, size);
  const theirs = bareSkin(other.px, other.areas, size);
  for (let i = 0; i < areas.length; i += 1) {
    const [u, v] = [(i % size) / size, Math.floor(i / size) / size];
    const cloth = areas[i] === id || other.areas[i] === id || (part === 'bottom' && !areas[i] && !other.areas[i] && (SHOES(u, v) || BELT(u, v)));
    if (!cloth) continue;
    worn[i] = 1;
    const skin = other.areas[i] === AREA.skin;
    for (let c = 0; c < 3; c += 1) px[i * 4 + c] = other.px[i * 4 + c] * (skin ? mine[c] / theirs[c] : 1);
    areas[i] = other.areas[i];
  }
  return worn;
}

/** Bare legs, for under a skirt. Returns where, as wearPart does. */
export function bareLegs(px, areas, size) {
  const worn = new Uint8Array(areas.length);
  const mine = bareSkin(px, areas, size);
  for (let i = 0; i < areas.length; i += 1) {
    const [u, v] = [(i % size) / size, Math.floor(i / size) / size];
    const calf = areas[i] === AREA.skin && u > 0.27 && u < 0.45 && v > 0.52 && v < 0.94;
    if (areas[i] !== AREA.trousers && !calf) continue;
    // One tone from thigh to ankle, or the old hem shows as a line.
    for (let c = 0; c < 3; c += 1) px[i * 4 + c] = mine[c];
    areas[i] = AREA.skin;
    worn[i] = 1;
  }
  return worn;
}
