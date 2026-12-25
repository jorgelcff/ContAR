// Where to start from in the character maker (/teste/avatar): people already
// made, one put together by chance, and the one left unfinished.
//
// All of them are made of the same choices as any other, so everything about
// them can be changed. Children who make avatars find the ones they are given
// first too plain (Fu et al., CHI 2025); that is what these are for.

import {
  ACCESSORIES, BASES, CLOTHES_COLORS, FACES, GAZES, HAIR_COLORS, HAIR_STYLES, NEW_LOOK, OUTLINES, SKIN_TONES, toggleAccessory, withAge, withPerson,
} from './avatarMaker';
import { AGES, FACE_PARTS } from './bodyShapes';
import { AIDS } from './bodyAids';
import { cleanHuman, isHuman } from './humanLooks';
import { BOTTOMS, HEADWEAR, OVERS, TOPS } from './outfits';
import { PRINTS } from './prints';
import { BEARDS, SIGNS } from './skinMarks';

const LIMBS = ['leg', 'arm'];
const person = (who, outline, rest) => ({ ...withPerson(NEW_LOOK, { who, outline }), ...rest });

export const PEOPLE = [
  { id: 'p1', labelKey: 'amPeople1', look: person('gray-tshirt', 'curved', { hairStyle: 'braids', skin: SKIN_TONES[7], shirt: CLOTHES_COLORS[4], bottom: 'longskirt', trousers: CLOTHES_COLORS[5] }) },
  { id: 'p2', labelKey: 'amPeople2', look: person('face-9', 'straight', { age: 'child', hairStyle: 'short', hair: HAIR_COLORS[0], skin: SKIN_TONES[4], print: 'cat', shirt: CLOTHES_COLORS[6], bottom: 'gray-tshirt', aid: 'wheelchair', aidColor: CLOTHES_COLORS[5] }) },
  { id: 'p3', labelKey: 'amPeople3', look: person('face-12', 'curved', { age: 'elder', hairStyle: 'wavy', hair: HAIR_COLORS[5], skin: SKIN_TONES[1], top: 'red-sweater', shirt: CLOTHES_COLORS[7], bottom: 'gray-polo', aid: 'cane', accessories: ['glasses'] }) },
  { id: 'p4', labelKey: 'amPeople4', look: person('face-7', 'straight', { hairStyle: 'coils', skin: SKIN_TONES[8], top: 'gray-polo', bottom: 'gray-polo', over: 'labcoat', build: 0.7 }) },
  { id: 'p5', labelKey: 'amPeople5', look: person('face-10', 'curved', { headwear: 'hijab', headwearColor: CLOTHES_COLORS[6], skin: SKIN_TONES[4], top: 'blue-shirt', shirt: CLOTHES_COLORS[0], bottom: 'longskirt', trousers: CLOTHES_COLORS[1] }) },
  { id: 'p6', labelKey: 'amPeople6', look: person('face-6', 'curved', { age: 'child', hairStyle: 'afro', skin: SKIN_TONES[6], print: 'rainbow', shirt: CLOTHES_COLORS[0], bottom: 'gray-tshirt', accessories: ['headphones'] }) },
  { id: 'p7', labelKey: 'amPeople7', look: person('face-13', 'straight', { age: 'teen', hairStyle: 'fringe', hair: HAIR_COLORS[0], skin: SKIN_TONES[5], print: 'stripes', shirt: CLOTHES_COLORS[3], printColor: CLOTHES_COLORS[0], bottom: 'gray-polo', aid: 'whitecane' }) },
  { id: 'p8', labelKey: 'amPeople8', look: person('red-sweater', 'curved', { build: 0.8, hairStyle: 'fringe', hair: HAIR_COLORS[1], skin: SKIN_TONES[2], print: 'dots', shirt: CLOTHES_COLORS[3], printColor: CLOTHES_COLORS[0], bottom: 'skirt', trousers: CLOTHES_COLORS[2] }) },
  { id: 'p9', labelKey: 'amPeople9', look: person('floral-shirt', 'straight', { hairStyle: 'wavy', skin: SKIN_TONES[3], top: 'floral-shirt', shirt: CLOTHES_COLORS[5], bottom: 'gray-tshirt', limb: 'leg', height: 0.6 }) },
  { id: 'p10', labelKey: 'amPeople10', look: person('face-11', 'straight', { age: 'elder', headwear: 'turban', headwearColor: CLOTHES_COLORS[4], skin: SKIN_TONES[7], top: 'gray-polo', shirt: CLOTHES_COLORS[0], bottom: 'gray-polo', build: 0.4, accessories: ['hearing'] }) },
].map((p) => ({ ...p, picture: `/characters/people/${p.id}.webp` }));

/**
 * Someone at random. Each choice is drawn apart from the others, on purpose:
 * tied together (this skin with that hair, a veil only on that face) they would
 * repeat a stereotype. What few people use is drawn less often, not never.
 */
export function randomLook(chance = Math.random) {
  const one = (list) => list[Math.min(list.length - 1, Math.floor(chance() * list.length))];
  const some = (odds, list) => (chance() < odds ? one(list) : '');
  const about = (most) => Math.round((chance() * 2 - 1) * most * 20) / 20;
  const ids = (list) => list.map((c) => c.id);
  const look = {
    ...withPerson(NEW_LOOK, { who: one(FACES).id, outline: one(OUTLINES) }),
    skin: one(SKIN_TONES), hairStyle: one(HAIR_STYLES).id, hair: one(HAIR_COLORS.slice(0, 5)),
    build: about(1), height: about(0.8), shoulders: about(0.6),
    // Half of the way at most: all of them at the end at once make a caricature.
    tune: Object.fromEntries(FACE_PARTS.map((part) => [part, about(0.5)])),
    top: one(TOPS).id, bottom: one(BOTTOMS).id, shirt: one(CLOTHES_COLORS), trousers: some(0.6, CLOTHES_COLORS),
    print: some(0.4, ids(PRINTS)), printColor: one(CLOTHES_COLORS), over: some(0.15, ids(OVERS)), overColor: one(CLOTHES_COLORS),
    headwear: some(0.15, ids(HEADWEAR)), headwearColor: one(CLOTHES_COLORS),
    aid: some(0.2, AIDS), aidColor: one(CLOTHES_COLORS), limb: some(0.08, LIMBS),
    signs: ids(SIGNS).filter(() => chance() < 0.07), beard: some(0.2, ids(BEARDS)), gaze: some(0.05, GAZES),
    accessories: ACCESSORIES.filter(() => chance() < 0.08).reduce(toggleAccessory, []),
  };
  if (look.printColor === look.shirt) look.printColor = look.shirt === CLOTHES_COLORS[0] ? CLOTHES_COLORS[2] : CLOTHES_COLORS[0];
  const age = one(AGES);
  return { ...withAge(look, age), hair: age === 'elder' && chance() < 0.7 ? HAIR_COLORS[5] : look.hair };
}

const oneOf = (list, value, instead = '') => (list.includes(value) ? value : instead);
const share = (value, least, instead) => (Number.isFinite(value) ? Math.min(1, Math.max(least, value)) : instead);

/** A look read back from the browser: whatever is not a choice any more goes. */
export function cleanLook(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const ids = (list) => list.map((c) => c.id);
  const color = (value, list = CLOTHES_COLORS) => oneOf(list, value);
  const look = {
    base: oneOf(ids(BASES), raw.base, NEW_LOOK.base),
    person: oneOf(ids(FACES), raw.person), face: oneOf(ids(FACES), raw.face), faceMix: share(raw.faceMix, 0, NEW_LOOK.faceMix),
    tune: Object.fromEntries(FACE_PARTS.map((part) => [part, share(raw.tune?.[part], -1, 0)])),
    hairStyle: oneOf(ids(HAIR_STYLES), raw.hairStyle, NEW_LOOK.hairStyle), hair: color(raw.hair, HAIR_COLORS), skin: color(raw.skin, SKIN_TONES),
    age: oneOf(AGES, raw.age, 'adult'), build: share(raw.build, -1, 0), height: share(raw.height, -1, 0), shoulders: share(raw.shoulders, -1, 0),
    top: oneOf(ids(TOPS), raw.top, NEW_LOOK.top), bottom: oneOf(ids(BOTTOMS), raw.bottom, NEW_LOOK.bottom), shirt: color(raw.shirt), trousers: color(raw.trousers),
    print: oneOf(ids(PRINTS), raw.print), printColor: color(raw.printColor), over: oneOf(ids(OVERS), raw.over), overColor: color(raw.overColor),
    headwear: oneOf(ids(HEADWEAR), raw.headwear), headwearColor: color(raw.headwearColor),
    aid: oneOf(AIDS, raw.aid), aidColor: color(raw.aidColor), limb: oneOf(LIMBS, raw.limb),
    signs: ids(SIGNS).filter((s) => Array.isArray(raw.signs) && raw.signs.includes(s)), beard: oneOf(ids(BEARDS), raw.beard), gaze: oneOf(GAZES, raw.gaze),
    accessories: ACCESSORIES.filter((a) => Array.isArray(raw.accessories) && raw.accessories.includes(a)).reduce(toggleAccessory, []),
  };
  return isHuman(raw) ? cleanHuman(raw, look) : look;
}

const DRAFT = 'contar:avatar-draft';

/** Kept in this browser only, so that closing the page does not lose it. */
export function readDraft(storage = globalThis.localStorage) {
  try {
    const kept = JSON.parse(storage.getItem(DRAFT));
    const look = cleanLook(kept?.look);
    return look && { look, name: String(kept.name || '').slice(0, 60) };
  } catch { return null; }
}
export function keepDraft(draft, storage = globalThis.localStorage) {
  try { storage.setItem(DRAFT, JSON.stringify(draft)); } catch { /* A full or blocked storage loses the draft, not the page. */ }
}

/** What was chosen, one step at a time, to go back and forth. */
export const startSteps = (look) => ({ past: [], look, next: [] });
export const step = (steps, look) => ({ past: [...steps.past, steps.look].slice(-60), look, next: [] });
export const undo = (steps) => (steps.past.length ? { past: steps.past.slice(0, -1), look: steps.past.at(-1), next: [steps.look, ...steps.next] } : steps);
export const redo = (steps) => (steps.next.length ? { past: [...steps.past, steps.look], look: steps.next[0], next: steps.next.slice(1) } : steps);
