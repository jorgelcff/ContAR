import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { ACCESSORIES, HAIR_STYLES, NEW_LOOK, SKIN_TONES } from './avatarMaker';
import { HUMAN_BOTTOMS, HUMAN_FACES, HUMAN_TOPS, YEARS, YEARS_OF, ageOf, agesOf, dyeOf, measuresOf, mixOf, movePiece, placePiece, shapeOf, skinsOf, statureAt, wardrobe } from './human';
import { HUMAN_FACE_PARTS, HUMAN_PEOPLE, armHidden, cleanLook, randomHuman, takeOff, withLimb, withYears, wornBy } from './humanLooks';
import { readPack } from './humanPack';
import { HEADWEAR, OVERS } from './outfits';
import { PRINTS } from './prints';
import { BEARDS, SIGNS } from './skinMarks';

const seeded = (s) => () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
const open = (name) => readPack(new Uint8Array(readFileSync(`public/characters/human/${name}.bin`)));
const body = open('body');
const ages = Object.fromEntries(['baby', 'child', 'young', 'old'].map((a) => [a, open(`age-${a}`)]));
const made = (look) => shapeOf({ ...NEW_LOOK, ...look }, body, ages);
const tall = (points) => { const own = new Set(body.get('body.of')); let top = 0; for (const i of own) top = Math.max(top, points[i * 3 + 1]); return top; };

describe('ages', () => {
  it('adds up to one person at every age, and names it', () => {
    for (let y = YEARS.least; y <= YEARS.most; y += 1) expect(Object.values(agesOf(y)).reduce((t, v) => t + v, 0)).toBeCloseTo(1, 6);
    expect(Object.entries(YEARS_OF).map(([age, y]) => ageOf(y) === age)).toEqual([true, true, true, true]);
  });
  it('makes children as tall as children are (WHO medians, within 4 cm)', () => {
    for (const years of [5, 8, 11, 14]) {
      const both = [-1, 1].map((figure) => tall(made({ years, figure })));
      expect(Math.abs((both[0] + both[1]) / 2 - statureAt(years)), `${years}`).toBeLessThan(0.04);
    }
  });
});

describe('a body by its measures', () => {
  it('stands on the floor, and each choice changes it', () => {
    const plain = made({});
    expect(Math.min(...plain.filter((_, i) => i % 3 === 1 && i < body.get('body.of').length))).toBeGreaterThan(-0.05);
    const far = (look) => made(look).reduce((most, v, i) => Math.max(most, Math.abs(v - plain[i])), 0);
    for (const look of [{ build: 1 }, { build: -1 }, { height: 1 }, { shoulders: 1 }, { figure: 1 }, { who: 'h4' }, { face: 'h7', faceMix: 1 }]) expect(far(look), JSON.stringify(look)).toBeGreaterThan(0.004);
    for (const part of HUMAN_FACE_PARTS) for (const v of [-1, 1]) expect(far({ tune: { [part]: v } }), `${part} ${v}`).toBeGreaterThan(0.001);
  });
  it('has a pregnant belly on adults only, whatever the outline', () => {
    const front = (look) => { const p = made(look); return Math.max(...Array.from({ length: p.length / 3 }, (_, i) => (Math.abs(p[i * 3]) < 0.05 && p[i * 3 + 1] > 0.95 && p[i * 3 + 1] < 1.1 ? p[i * 3 + 2] : -1))); };
    for (const figure of [-1, 1]) expect(front({ figure, belly: 1 }) - front({ figure }), `${figure}`).toBeGreaterThan(0.05);
    expect(measuresOf({ who: 'h1', belly: 1, years: 17 }).measures.belly).toBeUndefined();
  });
  it('mixes two faces: none at 0, the other at 1', () => {
    expect(measuresOf({ who: 'h1', face: 'h7', faceMix: 0 }).origin).toEqual(HUMAN_FACES[0].origin);
    expect(measuresOf({ who: 'h1', face: 'h7', faceMix: 1 }).measures.long).toBeGreaterThan(0);
  });
  it('only asks for lists that the files have', () => {
    for (const who of HUMAN_FACES) for (const years of [6, 14, 40, 80]) for (const s of [-1, 1]) for (const [age, list] of Object.entries(mixOf({ who: who.id, years, figure: s, build: s, height: s }))) for (const [name] of list) expect(ages[age].has(name), `${age} ${name}`).toBe(true);
  });
});

describe('clothes', () => {
  it('has files and a skin for every choice', () => {
    for (const { id: top } of HUMAN_TOPS) for (const { id: bottom } of HUMAN_BOTTOMS) for (const f of wardrobe({ top, bottom }).files) expect(existsSync(`public/characters/human/wear-${f}.bin`), f).toBe(true);
    for (const { id: who } of HUMAN_FACES) for (const years of [8, 80]) for (const figure of [-1, 1]) { const { young, old } = skinsOf({ who, years, figure }); for (const s of [young, old].filter(Boolean)) expect(existsSync(`public/characters/human/skin-${s}.webp`), s).toBe(true); }
    for (const h of HAIR_STYLES.filter((s) => s.wig || s.painted)) expect(existsSync(`public/characters/human/hair-${h.cap || h.id}.bin`), h.id).toBe(true);
  });
  it('crops the trousers over an artificial leg, and dresses in one colour', () => {
    expect(wardrobe({ top: 'tshirt', bottom: 'trousers', limb: 'leg' }).files).toContain('cropped');
    expect(wardrobe({ top: 'dress', bottom: 'trousers' })).toEqual({ files: ['tshirt', 'sneakers'], skirt: 'skirt' });
    expect(dyeOf('skirt', { top: 'dress', shirt: '#123456', trousers: '#ffffff' })).toBe('#123456');
  });
  it('keeps a T-shirt close to whoever wears it', () => {
    const wear = open('wear-tshirt');
    for (const look of [{ years: 6 }, { build: 1, figure: 1 }, { build: -1, height: 1 }]) {
      const points = made(look);
      const { scale } = wear.more.pieces[0];
      const spots = placePiece(wear, 'p0', scale, points);
      const refs = wear.get('p0.refs');
      for (let i = 0; i < spots.length; i += 3) expect(Math.hypot(...[0, 1, 2].map((c) => spots[i + c] - points[refs[i] * 3 + c]))).toBeLessThan(0.15);
    }
    expect(movePiece(wear, 'p0', new Map())).toBeNull();
  });
});

describe('looks', () => {
  it('has twelve people, not alike, all of choices that exist', () => {
    const kinds = (of) => new Set(HUMAN_PEOPLE.map(({ look }) => of(look))).size;
    expect([kinds((l) => l.who), HUMAN_PEOPLE.length]).toEqual([12, 12]);
    expect(kinds((l) => l.skin)).toBeGreaterThanOrEqual(6);
    expect([kinds((l) => l.age), kinds((l) => l.aid)]).toEqual([4, 5]);
    for (const { look } of HUMAN_PEOPLE) expect(cleanLook(look)).toEqual({ ...look, tune: cleanLook(look).tune });
  });
  it('lists what is on, and takes each off by itself', () => {
    const look = { ...NEW_LOOK, headwear: 'hijab', accessories: ['glasses', 'lanyard'], aid: 'cane', limb: 'arm', limbSide: 'left', belly: 0.5, signs: ['freckles'], print: 'cat' };
    const on = wornBy(look);
    expect(on.map(([, id]) => id)).toEqual(['hijab', 'glasses', 'lanyard', 'cane', 'arm', 'belly', 'cat', 'freckles']);
    for (const [part, id] of on) expect(wornBy(takeOff(look, part, id)), id).toEqual(on.filter(([, other]) => other !== id));
    expect(wornBy(NEW_LOOK)).toEqual([]);
  });
  it('gives a body without a foot something to stand on', () => {
    const one = withLimb(NEW_LOOK, { limb: 'leg', limbFree: true });
    expect([one.limbSide, one.aid]).toEqual(['right', 'crutches']);
    // Taken off, they stay off, also when the page is opened again.
    expect(cleanLook(takeOff(one, 'aid', 'crutches')).aid).toBe('');
    expect(withLimb({ ...one, aid: 'cane' }, { limbSide: 'both' }).aid).toBe('wheelchair');
    expect(withLimb(one, { limb: '' })).toMatchObject({ limbSide: '', limbFree: false });
    // From before there was a side to choose.
    expect(cleanLook({ ...NEW_LOOK, limb: 'arm', limbSide: undefined }).limbSide).toBe('left');
  });
  it('has a picture for everything shown as one', () => {
    for (const { picture } of [...HUMAN_PEOPLE, ...HUMAN_FACES, ...HUMAN_TOPS, ...HUMAN_BOTTOMS, ...OVERS, ...HEADWEAR, ...PRINTS, ...HAIR_STYLES, ...SIGNS, ...BEARDS, ...ACCESSORIES.map((id) => ({ picture: `/characters/parts/${id}.webp` }))]) expect(existsSync(`public${picture}`), picture).toBe(true);
  });
  it('draws only what exists, of every age, and any skin on any face', () => {
    const chance = seeded(20261225);
    const many = Array.from({ length: 400 }, () => randomHuman(chance));
    for (const look of many) {
      expect(cleanLook(look)).toEqual(look);
      expect(look.printColor).not.toBe(look.shirt);
      for (const v of Object.values(look.tune)) expect(Math.abs(v)).toBeLessThanOrEqual(0.5);
    }
    // Aids are seen, without filling the place with them.
    const aided = many.filter((l) => l.aid).length / many.length;
    expect(aided).toBeGreaterThan(0.12);
    expect(aided).toBeLessThan(0.3);
    for (const age of Object.keys(YEARS_OF)) expect(many.filter((l) => l.age === age).length).toBeGreaterThan(60);
    expect(new Set(many.map((l) => `${l.who} ${l.skin}`)).size).toBeGreaterThan(100);
  });
  it('greys the hair with the years, and only then', () => {
    expect(withYears(NEW_LOOK, 74).hair).not.toBe('');
    expect(withYears(withYears(NEW_LOOK, 74), 30).hair).toBe('');
    expect(withYears(NEW_LOOK, 300).years).toBe(YEARS.most);
  });
  it('a broken draft becomes someone whole', () => {
    const look = cleanLook({ who: 'x', years: 'old', top: 'gray-tshirt', skin: SKIN_TONES[3], tune: { ears: 9 } });
    expect(look).toMatchObject({ who: 'h1', years: 32, top: 'tshirt', skin: SKIN_TONES[3] });
    expect(look.tune.ears).toBe(1);
    // One from the body there was before keeps what both have.
    expect(cleanLook({ base: 'gray-polo', person: 'face-9', age: 'child', top: 'gray-polo', aid: 'cane' })).toMatchObject({ who: 'h1', years: 8, top: 'tshirt', aid: 'cane' });
    expect(armHidden({ ...look, top: 'shirt' })).toBe(true);
  });
});
