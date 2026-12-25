/**
 * The same as utils/makerLooks.js for the measured body: where to start from,
 * someone at random, a draft read back, and going from one body to the other.
 * The two are shown side by side until one is kept.
 */
import { ACCESSORIES, CLOTHES_COLORS, FACES, GAZES, HAIR_COLORS, HAIR_STYLES, NEW_LOOK, SKIN_TONES, outlineOf, toggleAccessory, whoIs, withAge, withPerson } from './avatarMaker';
import { AIDS } from './bodyAids';
import { HUMAN_BOTTOMS, HUMAN_FACES, HUMAN_PARTS, HUMAN_TOPS, YEARS, YEARS_OF, ageOf, isWhole } from './human';
import { BOTTOMS, HEADWEAR, OVERS, TOPS } from './outfits';
import { PRINTS } from './prints';
import { BEARDS, SIGNS } from './skinMarks';

const GREY = HAIR_COLORS[5];
const LIMBS = ['leg', 'arm'];
export const HUMAN_FACE_PARTS = Object.keys(HUMAN_PARTS);

const { base: _base, person: _person, ...COMMON } = NEW_LOOK;
export const NEW_HUMAN = { ...COMMON, body: 'measured', who: 'h1', years: YEARS_OF.adult, figure: -0.8, top: 'tshirt', bottom: 'trousers' };
export const isHuman = (look) => look?.body === 'measured';

/** Another age: hair greys, and comes back, as with the four ages. */
export function withYears(look, years) {
  const at = Math.round(Math.min(YEARS.most, Math.max(YEARS.least, years)));
  return { ...withAge(look, ageOf(at)), years: at };
}

const TOP_AS = { 'gray-tshirt': 'tshirt', 'gray-polo': 'shortshirt', 'floral-shirt': 'shortshirt', 'blue-shirt': 'shirt', 'red-sweater': 'longsleeve' };
const BOTTOM_AS = { 'gray-polo': 'trousers', 'gray-tshirt': 'cropped' };
const back = (as, id, instead) => Object.keys(as).find((k) => as[k] === id) || instead;

/** The same choices on the measured body. The faces are others: the nearest thing is the same place in the list. */
export function toHuman({ base, person, ...look }) {
  const at = Math.max(0, FACES.findIndex((f) => f.id === whoIs({ base, person })));
  return {
    ...NEW_HUMAN, ...look, body: 'measured', who: HUMAN_FACES[at % HUMAN_FACES.length].id, face: '', years: YEARS_OF[look.age], figure: outlineOf({ base }) === 'curved' ? -0.8 : 0.8,
    top: TOP_AS[look.top] || 'tshirt', bottom: BOTTOM_AS[look.bottom] || look.bottom,
  };
}

/** And back. What that body has not is left behind. */
export function fromHuman(from) {
  const { body: _body, who, years: _years, figure, tune, ...look } = from;
  const at = HUMAN_FACES.findIndex((f) => f.id === who);
  const { eyesTilt: _t, ears: _e, uneven: _u, ...kept } = tune;
  const skirt = look.top === 'dress' ? 'skirt' : '';
  return withPerson({
    ...NEW_LOOK, ...look, face: '', tune: kept, top: back(TOP_AS, look.top, skirt || look.top === 'overalls' ? 'gray-tshirt' : 'blue-shirt'), bottom: skirt || back(BOTTOM_AS, look.bottom, look.bottom),
  }, { who: FACES[Math.max(0, at)].id, outline: figure > 0 ? 'straight' : 'curved' });
}

const person = (who, years, figure, rest) => ({ ...withYears({ ...NEW_HUMAN, who, figure }, years), ...rest });
/** The same ten as on the other body, so that the two can be compared. */
export const HUMAN_PEOPLE = [
  { id: 'p1', labelKey: 'amPeople1', look: person('h9', 34, -0.8, { hairStyle: 'braids', skin: SKIN_TONES[7], shirt: CLOTHES_COLORS[4], bottom: 'longskirt', trousers: CLOTHES_COLORS[5] }) },
  { id: 'p2', labelKey: 'amPeople2', look: person('h3', 8, 0.6, { hairStyle: 'short', hair: HAIR_COLORS[0], skin: SKIN_TONES[4], print: 'cat', shirt: CLOTHES_COLORS[6], bottom: 'cropped', aid: 'wheelchair', aidColor: CLOTHES_COLORS[5] }) },
  { id: 'p3', labelKey: 'amPeople3', look: person('h2', 74, -0.8, { hairStyle: 'wavy', hair: GREY, skin: SKIN_TONES[1], top: 'longsleeve', shirt: CLOTHES_COLORS[7], aid: 'cane', accessories: ['glasses'] }) },
  { id: 'p4', labelKey: 'amPeople4', look: person('h4', 38, 0.8, { hairStyle: 'coils', skin: SKIN_TONES[8], top: 'shirt', over: 'labcoat', build: 0.7 }) },
  { id: 'p5', labelKey: 'amPeople5', look: person('h5', 27, -0.8, { headwear: 'hijab', headwearColor: CLOTHES_COLORS[6], skin: SKIN_TONES[4], top: 'shirt', shirt: CLOTHES_COLORS[0], bottom: 'longskirt', trousers: CLOTHES_COLORS[1] }) },
  { id: 'p6', labelKey: 'amPeople6', look: person('h6', 7, -0.5, { hairStyle: 'afro', skin: SKIN_TONES[6], print: 'rainbow', shirt: CLOTHES_COLORS[0], bottom: 'cropped', accessories: ['headphones'] }) },
  { id: 'p7', labelKey: 'amPeople7', look: person('h7', 15, 0.6, { hairStyle: 'fringe', hair: HAIR_COLORS[0], skin: SKIN_TONES[5], print: 'stripes', shirt: CLOTHES_COLORS[3], printColor: CLOTHES_COLORS[0], aid: 'whitecane' }) },
  { id: 'p8', labelKey: 'amPeople8', look: person('h10', 41, -0.8, { build: 0.8, hairStyle: 'fringe', hair: HAIR_COLORS[1], skin: SKIN_TONES[2], print: 'dots', shirt: CLOTHES_COLORS[3], printColor: CLOTHES_COLORS[0], bottom: 'skirt', trousers: CLOTHES_COLORS[2] }) },
  { id: 'p9', labelKey: 'amPeople9', look: person('h11', 29, 0.8, { hairStyle: 'quiff', beard: 'goatee', skin: SKIN_TONES[3], top: 'shortshirt', shirt: CLOTHES_COLORS[5], bottom: 'cropped', limb: 'leg', height: 0.6 }) },
  { id: 'p10', labelKey: 'amPeople10', look: person('h12', 71, 0.8, { headwear: 'turban', headwearColor: CLOTHES_COLORS[4], skin: SKIN_TONES[7], top: 'shortshirt', shirt: CLOTHES_COLORS[0], build: 0.4, accessories: ['hearing'] }) },
].map((p) => ({ ...p, picture: `/characters/human/people/${p.id}.webp` }));

/** Someone at random: each choice apart from the others, for the reason given in makerLooks. */
export function randomHuman(chance = Math.random) {
  const one = (list) => list[Math.min(list.length - 1, Math.floor(chance() * list.length))];
  const some = (odds, list) => (chance() < odds ? one(list) : '');
  const about = (most) => Math.round((chance() * 2 - 1) * most * 20) / 20;
  const ids = (list) => list.map((c) => c.id);
  const look = {
    ...NEW_HUMAN, who: one(HUMAN_FACES).id, figure: about(1), skin: one(SKIN_TONES), hairStyle: one(HAIR_STYLES).id, hair: one(HAIR_COLORS.slice(0, 5)),
    build: about(1), height: about(0.8), shoulders: about(0.6), tune: Object.fromEntries(HUMAN_FACE_PARTS.map((part) => [part, about(part === 'uneven' ? 0.3 : 0.5)])),
    top: one(HUMAN_TOPS).id, bottom: one(HUMAN_BOTTOMS).id, shirt: one(CLOTHES_COLORS), trousers: some(0.6, CLOTHES_COLORS),
    print: some(0.4, ids(PRINTS)), printColor: one(CLOTHES_COLORS), over: some(0.15, ids(OVERS)), overColor: one(CLOTHES_COLORS),
    headwear: some(0.15, ids(HEADWEAR)), headwearColor: one(CLOTHES_COLORS), aid: some(0.2, AIDS), aidColor: one(CLOTHES_COLORS), limb: some(0.08, LIMBS),
    signs: ids(SIGNS).filter(() => chance() < 0.07), beard: some(0.2, ids(BEARDS)), gaze: some(0.05, GAZES),
    accessories: ACCESSORIES.filter(() => chance() < 0.08).reduce(toggleAccessory, []),
  };
  if (look.printColor === look.shirt) look.printColor = look.shirt === CLOTHES_COLORS[0] ? CLOTHES_COLORS[2] : CLOTHES_COLORS[0];
  // As many children, teenagers, adults and older people, not as many of each year.
  const [least, most] = one([[5, 11], [12, 17], [18, 59], [60, 85]]);
  const aged = withYears(look, least + chance() * (most - least));
  return aged.age === 'elder' && chance() < 0.7 ? { ...aged, hair: GREY } : aged;
}

const oneOf = (list, value, instead = '') => (list.includes(value) ? value : instead);
const share = (value, least, instead) => (Number.isFinite(value) ? Math.min(1, Math.max(least, value)) : instead);

/** A look of this body read back: whatever is not a choice goes. `rest` has been through cleanLook. */
export function cleanHuman(raw, rest) {
  const { base: _b, person: _p, ...kept } = rest;
  const ids = (list) => list.map((c) => c.id);
  const years = Number.isFinite(raw.years) ? Math.round(Math.min(YEARS.most, Math.max(YEARS.least, raw.years))) : YEARS_OF.adult;
  const who = oneOf(ids(HUMAN_FACES), raw.who, NEW_HUMAN.who);
  return {
    ...kept, body: 'measured', who, years, age: ageOf(years), figure: share(raw.figure, -1, NEW_HUMAN.figure),
    face: raw.face === who ? '' : oneOf(ids(HUMAN_FACES), raw.face), tune: Object.fromEntries(HUMAN_FACE_PARTS.map((part) => [part, share(raw.tune?.[part], -1, 0)])),
    top: oneOf(ids(HUMAN_TOPS), raw.top, NEW_HUMAN.top), bottom: oneOf(ids(HUMAN_BOTTOMS), raw.bottom, NEW_HUMAN.bottom),
  };
}

/** What is on offer for each body, for the page to show one or the other. */
export const offerOf = (look) => (isHuman(look)
  ? { faces: HUMAN_FACES, tops: HUMAN_TOPS, bottoms: isWhole(look.top) ? [] : HUMAN_BOTTOMS, parts: HUMAN_FACE_PARTS, people: HUMAN_PEOPLE, random: randomHuman, who: look.who }
  : { faces: FACES, tops: TOPS, bottoms: BOTTOMS, random: null, who: whoIs(look) });
/** A sensor on the arm is there, but not seen, under these. */
export const armHidden = (look) => Boolean(look.over) || ['shirt', 'longsleeve', 'jacket', 'tunic'].includes(look.top);
