import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { ACCESSORIES, FACES, HAIR_STYLES, NEW_LOOK, whoIs } from './avatarMaker';
import { BOTTOMS, HEADWEAR, OVERS, TOPS } from './outfits';
import { PRINTS } from './prints';
import { BEARDS, SIGNS } from './skinMarks';
import { PEOPLE, cleanLook, keepDraft, randomLook, readDraft, redo, startSteps, step, undo } from './makerLooks';

const seeded = (s) => () => { s = (s * 16807) % 2147483647; return s / 2147483647; };

describe('where to start from', () => {
  it('has ten people, all made of choices that exist', () => {
    expect(PEOPLE).toHaveLength(10);
    for (const { look } of PEOPLE) expect(cleanLook(look)).toEqual({ ...look, tune: cleanLook(look).tune });
  });

  it('are not alike: faces, skins, ages', () => {
    const kinds = (of) => new Set(PEOPLE.map(({ look }) => of(look))).size;
    expect(kinds(whoIs)).toBe(10);
    expect(kinds((l) => l.skin)).toBeGreaterThanOrEqual(6);
    expect(kinds((l) => l.age)).toBe(4);
    expect(kinds((l) => l.aid)).toBe(4);
  });

  it('has a picture for everything shown as one', () => {
    for (const { picture } of [...PEOPLE, ...FACES, ...TOPS, ...BOTTOMS, ...OVERS, ...HEADWEAR, ...PRINTS, ...HAIR_STYLES, ...SIGNS, ...BEARDS, ...ACCESSORIES.map((id) => ({ picture: `/characters/parts/${id}.webp` }))]) expect(existsSync(`public${picture}`), picture).toBe(true);
  });
});

describe('randomLook', () => {
  // One run of numbers for all: neighbouring seeds start almost alike.
  const chance = seeded(20261224);
  const many = Array.from({ length: 400 }, () => randomLook(chance));

  it('only picks what exists, and never prints a colour on itself', () => {
    for (const look of many) {
      expect(cleanLook(look)).toEqual(look);
      expect(look.printColor).not.toBe(look.shirt);
    }
  });

  it('gives every face every kind of skin, and shows aids without filling the place with them', () => {
    const pairs = new Set(many.map((l) => `${whoIs(l)} ${l.skin}`));
    expect(pairs.size).toBeGreaterThan(100);
    const aided = many.filter((l) => l.aid).length / many.length;
    expect(aided).toBeGreaterThan(0.12);
    expect(aided).toBeLessThan(0.3);
  });

  it('keeps faces away from the ends of what can be adjusted', () => {
    for (const { tune } of many) for (const v of Object.values(tune)) expect(Math.abs(v)).toBeLessThanOrEqual(0.5);
  });
});

describe('the draft', () => {
  const storage = () => { const kept = {}; return { getItem: (k) => kept[k] ?? null, setItem: (k, v) => { kept[k] = v; } }; };

  it('comes back as it was left', () => {
    const box = storage();
    keepDraft({ look: PEOPLE[3].look, name: 'Ana' }, box);
    expect(readDraft(box)).toMatchObject({ name: 'Ana', look: { ...PEOPLE[3].look, tune: expect.any(Object) } });
  });

  it('survives a broken, old or blocked storage', () => {
    const box = storage();
    expect(readDraft(box)).toBe(null);
    box.setItem('contar:avatar-draft', '{');
    expect(readDraft(box)).toBe(null);
    box.setItem('contar:avatar-draft', JSON.stringify({ look: { base: 'gone', build: 'wide', tune: { jaw: 9 }, skin: 'url(x)', accessories: 'glasses', signs: ['gone', 'moles'], beard: 'gone' } }));
    expect(readDraft(box).look).toMatchObject({ base: NEW_LOOK.base, build: 0, skin: '', accessories: [], signs: ['moles'], beard: '', gaze: '', tune: { jaw: 1 } });
    const shut = { getItem() { throw new Error('blocked'); }, setItem() { throw new Error('blocked'); } };
    expect(readDraft(shut)).toBe(null);
    expect(() => keepDraft({}, shut)).not.toThrow();
  });
});

describe('going back and forth', () => {
  it('undoes and redoes, and forgets what was undone after another choice', () => {
    let steps = step(step(startSteps('a'), 'b'), 'c');
    steps = undo(steps);
    expect(steps.look).toBe('b');
    expect(redo(steps).look).toBe('c');
    steps = step(steps, 'd');
    expect(redo(steps)).toBe(steps);
    expect(undo(undo(undo(steps))).look).toBe('a');
  });
});
