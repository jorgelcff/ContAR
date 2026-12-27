import { describe, it, expect } from 'vitest';
import { changedParts, entriesOf, isWhole, sceneToSave, scenesOf } from './storyScript';
import { exitsOf, spillsOf, toNodes, validate, END } from './storyGraph';

const scene = (text) => ({ title: text, text });
const script = {
  opening: scene('Recreio'), question: 'O que fazer?', ending: scene('Fim'),
  answers: ['Perguntar', 'Olhar', 'Chamar'].map((label) => ({ label, picture: label, scene: scene(`${label}…`) })),
};

describe('a script made into a story', () => {
  const pictograms = script.answers.map((a) => ({ url: `https://x/${a.label}.png` }));
  const nodes = toNodes(entriesOf(script, ['s0', 's1', 's2', 's3', 's4'], { language: 'pt', pictograms }).map((e, order) => ({ ...e, order })));

  it('has a way for each answer, and one ending they all meet at', () => {
    expect(exitsOf(nodes, 0)).toEqual([1, 2, 3]);
    expect([1, 2, 3].map((i) => exitsOf(nodes, i)[0])).toEqual([4, 4, 4]);
    expect(exitsOf(nodes, 4)).toEqual([END]);
    expect(validate(nodes)).toEqual([]);
    expect(spillsOf(nodes, 0)).toEqual([]);
  });
  it('says so when a picture is missing, as for any question', () => {
    const bare = toNodes(entriesOf(script, ['s0', 's1', 's2', 's3', 's4'], { language: 'pt' }).map((e, order) => ({ ...e, order })));
    expect(validate(bare).map((p) => p.code)).toEqual(['option_pictogram']);
  });
  it('is not whole with an emptied text', () => {
    expect(isWhole(script)).toBe(true);
    expect(isWhole({ ...script, ending: scene(' ') })).toBe(false);
    expect(isWhole({ ...script, answers: script.answers.slice(0, 1) })).toBe(false);
  });
  it('knows what a change touched, also with an answer taken out', () => {
    expect(changedParts(script, script)).toEqual([]);
    expect(changedParts(script, { ...script, question: 'E agora?', ending: scene('Acabou') })).toEqual(['ending', 'question']);
    expect(changedParts(script, { ...script, answers: script.answers.slice(1) })).toEqual([]);
    const [first, second, third] = script.answers;
    expect(changedParts(script, { ...script, answers: [first, { ...second, scene: scene('Curto') }, { ...third, label: 'Outra', scene: scene('Nova') }] })).toEqual(['scene1', 'label2', 'scene2']);
  });
  it('keeps the author’s words, in their language', () => {
    expect(scenesOf(script)).toHaveLength(5);
    expect(sceneToSave(script.opening, { modelUrl: 'm', language: 'es' }).content.narrative).toMatchObject({ text: 'Recreio', language: 'es', audioUrl: '' });
  });
});
