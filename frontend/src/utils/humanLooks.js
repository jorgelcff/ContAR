/**
 * Where to start from in the character maker (/teste/avatar): people already
 * made, one put together by chance, and a look read back.
 *
 * All of them are made of the same choices as any other, so everything about
 * them can be changed. Children who make avatars find the ones they are given
 * first too plain (Fu et al., CHI 2025); that is what these are for.
 */
import { ACCESSORIES, CLOTHES_COLORS, GAZES, HAIR_COLORS, HAIR_STYLES, NEW_LOOK, SKIN_TONES, toggleAccessory, withAge } from './avatarMaker';
import { AIDS } from './bodyAids';
import { HUMAN_BOTTOMS, HUMAN_FACES, HUMAN_PARTS, HUMAN_TOPS, YEARS, YEARS_OF, ageOf, canBePregnant, takesCoat } from './human';
import { HEADWEAR, OVERS } from './outfits';
import { PRINTS } from './prints';
import { BEARDS, SIGNS, canHaveBeard } from './skinMarks';

const GREY = HAIR_COLORS[5];
const LIMBS = ['leg', 'arm'];
const LIMB_SIDES = ['left', 'right', 'both'];

/** The leg or arm chosen, as one: a side to start from, and what a body without a foot stands on. */
export function withLimb(look, change) {
  const next = { ...look, ...change };
  if (!next.limb) return { ...next, limbSide: '', limbFree: false };
  if (!next.limbSide || (change.limb && change.limb !== look.limb)) next.limbSide = next.limb === 'leg' ? 'right' : 'left';
  if (next.limb === 'leg' && next.limbFree) {
    if (next.limbSide === 'both') next.aid = 'wheelchair';
    else if (!next.aid && (change.limb || change.limbFree)) next.aid = 'crutches';
  }
  return next;
}

/** Everything the character has on or holds that can be taken off, in the order it is chosen: [part, id]. */
export function wornBy(look) {
  const one = (part) => (look[part] ? [[part, look[part]]] : []);
  return [
    ...one('headwear'), ...one('over'), ...look.accessories.map((id) => ['accessories', id]), ...one('aid'), ...one('limb'),
    ...(look.belly && canBePregnant(look.years) ? [['belly', 'belly']] : []), ...one('print'), ...(canHaveBeard(look.age) ? one('beard') : []), ...look.signs.map((id) => ['signs', id]), ...one('gaze'),
  ].filter(([part]) => part !== 'over' || takesCoat(look.top));
}

/** The same look without one of those. */
export function takeOff(look, part, id) {
  if (Array.isArray(look[part])) return { ...look, [part]: look[part].filter((x) => x !== id) };
  if (part === 'limb') return withLimb(look, { limb: '' });
  if (part === 'belly') return { ...look, belly: 0 };
  return withLimb({ ...look, [part]: '' }, {});
}
export const HUMAN_FACE_PARTS = Object.keys(HUMAN_PARTS);

/** Another age: hair greys, and comes back, as with the four ages. */
export function withYears(look, years) {
  const at = Math.round(Math.min(YEARS.most, Math.max(YEARS.least, years)));
  return { ...withAge(look, ageOf(at)), years: at };
}

const person = (who, years, figure, rest) => ({ ...withYears({ ...NEW_LOOK, who, figure }, years), ...rest });
export const HUMAN_PEOPLE = [
  { id: 'p1', labelKey: 'amPeople1', look: person('h9', 34, -0.8, { hairStyle: 'braids', skin: SKIN_TONES[7], shirt: CLOTHES_COLORS[4], bottom: 'longskirt', trousers: CLOTHES_COLORS[5] }) },
  { id: 'p2', labelKey: 'amPeople2', look: person('h3', 8, 0.6, { hairStyle: 'short', hair: HAIR_COLORS[0], skin: SKIN_TONES[4], print: 'cat', shirt: CLOTHES_COLORS[6], bottom: 'cropped', aid: 'wheelchair', aidColor: CLOTHES_COLORS[5] }) },
  { id: 'p3', labelKey: 'amPeople3', look: person('h2', 74, -0.8, { hairStyle: 'wavy', hair: GREY, skin: SKIN_TONES[1], top: 'longsleeve', shirt: CLOTHES_COLORS[7], aid: 'cane', accessories: ['glasses'] }) },
  { id: 'p4', labelKey: 'amPeople4', look: person('h4', 38, 0.8, { hairStyle: 'coils', skin: SKIN_TONES[8], top: 'shirt', over: 'labcoat', build: 0.7 }) },
  { id: 'p5', labelKey: 'amPeople5', look: person('h5', 27, -0.8, { headwear: 'hijab', headwearColor: CLOTHES_COLORS[6], skin: SKIN_TONES[4], top: 'shirt', shirt: CLOTHES_COLORS[0], bottom: 'longskirt', trousers: CLOTHES_COLORS[1] }) },
  { id: 'p6', labelKey: 'amPeople6', look: person('h6', 7, -0.5, { hairStyle: 'afro', skin: SKIN_TONES[6], print: 'rainbow', shirt: CLOTHES_COLORS[0], bottom: 'cropped', accessories: ['headphones'] }) },
  { id: 'p7', labelKey: 'amPeople7', look: person('h7', 15, 0.6, { hairStyle: 'fringe', hair: HAIR_COLORS[0], skin: SKIN_TONES[5], print: 'stripes', shirt: CLOTHES_COLORS[3], printColor: CLOTHES_COLORS[0], aid: 'whitecane' }) },
  { id: 'p8', labelKey: 'amPeople8', look: person('h10', 41, -0.8, { build: 0.8, hairStyle: 'fringe', hair: HAIR_COLORS[1], skin: SKIN_TONES[2], print: 'dots', shirt: CLOTHES_COLORS[3], printColor: CLOTHES_COLORS[0], bottom: 'skirt', trousers: CLOTHES_COLORS[2] }) },
  { id: 'p9', labelKey: 'amPeople9', look: person('h11', 29, 0.8, { hairStyle: 'quiff', beard: 'goatee', skin: SKIN_TONES[3], top: 'shortshirt', shirt: CLOTHES_COLORS[5], bottom: 'cropped', limb: 'leg', limbSide: 'right', height: 0.6 }) },
  { id: 'p10', labelKey: 'amPeople10', look: person('h12', 71, 0.8, { headwear: 'turban', headwearColor: CLOTHES_COLORS[4], skin: SKIN_TONES[7], top: 'shortshirt', shirt: CLOTHES_COLORS[0], build: 0.4, accessories: ['hearing'] }) },
  { id: 'p11', labelKey: 'amPeople11', look: person('h1', 31, -0.9, { belly: 0.9, hairStyle: 'ringlets', hair: HAIR_COLORS[1], skin: SKIN_TONES[5], shirt: CLOTHES_COLORS[5], trousers: CLOTHES_COLORS[2] }) },
  { id: 'p12', labelKey: 'amPeople12', look: person('h8', 22, 0.5, { hairStyle: 'flattop', skin: SKIN_TONES[7], print: 'star', shirt: CLOTHES_COLORS[4], printColor: CLOTHES_COLORS[2], limb: 'leg', limbSide: 'left', limbFree: true, aid: 'crutches', aidColor: CLOTHES_COLORS[6] }) },
].map((p) => ({ ...p, picture: `/characters/human/people/${p.id}.webp` }));

/**
 * Someone at random. Each choice is drawn apart from the others, on purpose:
 * tied together (this skin with that hair, a veil only on that face) they would
 * repeat a stereotype. What few people use is drawn less often, not never.
 */
export function randomHuman(chance = Math.random) {
  const one = (list) => list[Math.min(list.length - 1, Math.floor(chance() * list.length))];
  const some = (odds, list) => (chance() < odds ? one(list) : '');
  const about = (most) => Math.round((chance() * 2 - 1) * most * 20) / 20;
  const ids = (list) => list.map((c) => c.id);
  const look = {
    ...NEW_LOOK, who: one(HUMAN_FACES).id, figure: about(1), skin: one(SKIN_TONES), hairStyle: one(HAIR_STYLES).id, hairLength: about(0.6), hairVolume: about(0.6), hair: one(HAIR_COLORS.slice(0, 5)),
    build: about(1), height: about(0.8), shoulders: about(0.6), tune: Object.fromEntries(HUMAN_FACE_PARTS.map((part) => [part, about(part === 'uneven' ? 0.3 : 0.5)])),
    top: one(HUMAN_TOPS).id, bottom: one(HUMAN_BOTTOMS).id, shirt: one(CLOTHES_COLORS), trousers: some(0.6, CLOTHES_COLORS),
    print: some(0.4, ids(PRINTS)), printColor: one(CLOTHES_COLORS), over: some(0.15, ids(OVERS)), overColor: one(CLOTHES_COLORS),
    headwear: some(0.15, ids(HEADWEAR)), headwearColor: one(CLOTHES_COLORS), aid: some(0.2, AIDS), aidColor: one(CLOTHES_COLORS), limb: some(0.08, LIMBS), belly: chance() < 0.05 ? 0.5 + chance() / 2 : 0,
    signs: ids(SIGNS).filter(() => chance() < 0.07), beard: some(0.2, ids(BEARDS)), gaze: some(0.05, GAZES),
    accessories: ACCESSORIES.filter(() => chance() < 0.08).reduce(toggleAccessory, []),
  };
  if (look.printColor === look.shirt) look.printColor = look.shirt === CLOTHES_COLORS[0] ? CLOTHES_COLORS[2] : CLOTHES_COLORS[0];
  // As many children, teenagers, adults and older people, not as many of each year.
  const [least, most] = one([[5, 11], [12, 17], [18, 59], [60, 85]]);
  const limbed = withLimb(look, look.limb ? { limbSide: one(LIMB_SIDES), limbFree: chance() < 0.5 } : {});
  const aged = withYears(limbed, least + chance() * (most - least));
  return aged.age === 'elder' && chance() < 0.7 ? { ...aged, hair: GREY } : aged;
}

const oneOf = (list, value, instead = '') => (list.includes(value) ? value : instead);
const share = (value, least, instead) => (Number.isFinite(value) ? Math.min(1, Math.max(least, value)) : instead);

/** A look read back from the browser: whatever is not a choice any more goes. */
export function cleanLook(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const ids = (list) => list.map((c) => c.id);
  const color = (value, list = CLOTHES_COLORS) => oneOf(list, value);
  // A draft from before age was in years has only its name.
  const years = Number.isFinite(raw.years) ? Math.round(Math.min(YEARS.most, Math.max(YEARS.least, raw.years))) : YEARS_OF[raw.age] || YEARS_OF.adult;
  const who = oneOf(ids(HUMAN_FACES), raw.who, NEW_LOOK.who);
  const limb = oneOf(LIMBS, raw.limb);
  return withLimb({
    who, years, age: ageOf(years), figure: share(raw.figure, -1, NEW_LOOK.figure),
    face: raw.face === who ? '' : oneOf(ids(HUMAN_FACES), raw.face), faceMix: share(raw.faceMix, 0, NEW_LOOK.faceMix),
    tune: Object.fromEntries(HUMAN_FACE_PARTS.map((part) => [part, share(raw.tune?.[part], -1, 0)])),
    hairStyle: oneOf(ids(HAIR_STYLES), raw.hairStyle, NEW_LOOK.hairStyle), hairLength: share(raw.hairLength, -1, 0), hairVolume: share(raw.hairVolume, -1, 0), hair: color(raw.hair, HAIR_COLORS), skin: color(raw.skin, SKIN_TONES),
    build: share(raw.build, -1, 0), height: share(raw.height, -1, 0), shoulders: share(raw.shoulders, -1, 0),
    top: oneOf(ids(HUMAN_TOPS), raw.top, NEW_LOOK.top), bottom: oneOf(ids(HUMAN_BOTTOMS), raw.bottom, NEW_LOOK.bottom), shirt: color(raw.shirt), trousers: color(raw.trousers),
    print: oneOf(ids(PRINTS), raw.print), printColor: color(raw.printColor), over: oneOf(ids(OVERS), raw.over), overColor: color(raw.overColor),
    headwear: oneOf(ids(HEADWEAR), raw.headwear), headwearColor: color(raw.headwearColor),
    aid: oneOf(AIDS, raw.aid), aidColor: color(raw.aidColor), limb, limbSide: limb && oneOf(LIMB_SIDES, raw.limbSide), limbFree: Boolean(limb && raw.limbFree), belly: share(raw.belly, 0, 0),
    signs: ids(SIGNS).filter((s) => Array.isArray(raw.signs) && raw.signs.includes(s)), beard: oneOf(ids(BEARDS), raw.beard), gaze: oneOf(GAZES, raw.gaze),
    accessories: ACCESSORIES.filter((a) => Array.isArray(raw.accessories) && raw.accessories.includes(a)).reduce(toggleAccessory, []),
  }, {});
}

/** A sensor on the arm is there, but not seen, under these. */
export const armHidden = (look) => Boolean(look.over) || ['shirt', 'longsleeve', 'jacket', 'tunic'].includes(look.top);
