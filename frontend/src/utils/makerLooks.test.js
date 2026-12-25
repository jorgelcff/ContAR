import { describe, expect, it } from 'vitest';
import { NEW_LOOK } from './avatarMaker';
import { HUMAN_PEOPLE } from './humanLooks';
import { keepDraft, readDraft, redo, startSteps, step, undo } from './makerLooks';

describe('the draft', () => {
  const storage = () => { const kept = {}; return { getItem: (k) => kept[k] ?? null, setItem: (k, v) => { kept[k] = v; } }; };

  it('comes back as it was left', () => {
    const box = storage();
    keepDraft({ look: HUMAN_PEOPLE[3].look, name: 'Ana' }, box);
    expect(readDraft(box)).toMatchObject({ name: 'Ana', look: { ...HUMAN_PEOPLE[3].look, tune: expect.any(Object) } });
  });

  it('survives a broken, old or blocked storage', () => {
    const box = storage();
    expect(readDraft(box)).toBe(null);
    box.setItem('contar:avatar-draft', '{');
    expect(readDraft(box)).toBe(null);
    box.setItem('contar:avatar-draft', JSON.stringify({ look: { who: 'gone', build: 'wide', tune: { jaw: 9 }, skin: 'url(x)', accessories: 'glasses', signs: ['gone', 'moles'], beard: 'gone' } }));
    expect(readDraft(box).look).toMatchObject({ who: NEW_LOOK.who, build: 0, skin: '', accessories: [], signs: ['moles'], beard: '', gaze: '', tune: { jaw: 1 } });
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
