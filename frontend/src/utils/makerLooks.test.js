import { describe, expect, it } from 'vitest';
import { NEW_LOOK } from './avatarMaker';
import { HUMAN_PEOPLE } from './humanLooks';
import { dropDraft, keepDraft, readDraft, redo, startSteps, step, undo } from './makerLooks';

describe('the draft', () => {
  const storage = () => { const kept = {}; return { getItem: (k) => kept[k] ?? null, setItem: (k, v) => { kept[k] = v; }, removeItem: (k) => { delete kept[k]; } }; };

  it('comes back as it was left', () => {
    const box = storage();
    keepDraft({ look: HUMAN_PEOPLE[3].look, name: 'Ana' }, box);
    expect(readDraft(box)).toMatchObject({ name: 'Ana', look: { ...HUMAN_PEOPLE[3].look, tune: expect.any(Object) } });
  });

  it('of a saved character stands apart from the new one, and is only for that character', () => {
    const box = storage();
    keepDraft({ look: HUMAN_PEOPLE[3].look, name: 'Nova' }, box);
    keepDraft({ look: HUMAN_PEOPLE[1].look, name: 'Lia' }, box, 'id1');
    expect(readDraft(box).name).toBe('Nova');
    expect(readDraft(box, 'id1').name).toBe('Lia');
    expect(readDraft(box, 'id2')).toBe(null);
    dropDraft(box, 'id1');
    expect(readDraft(box, 'id1')).toBe(null);
    expect(readDraft(box).name).toBe('Nova');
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
