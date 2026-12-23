import { describe, expect, it } from 'vitest';
import { changeKind, forSave, missingAudio, setWords, withAudio, withNodeIds } from './interactionDraft';

describe('building a question in the editor', () => {
  it('gives every entry its own id, and keeps the ones it has', () => {
    const entries = [{ sceneId: 'a', nodeId: 'abcd1234' }, { sceneId: 'b' }, { sceneId: 'c', nodeId: 'abcd1234' }];
    const out = withNodeIds(entries);
    expect(out[0]).toBe(entries[0]);
    expect(new Set(out.map((e) => e.nodeId)).size).toBe(3);
    expect(out.every((e) => /^[a-z0-9]{4,12}$/.test(e.nodeId))).toBe(true);
    expect(withNodeIds(out)).toBe(out);
  });

  it('changes kind keeping the question, the options and their links', () => {
    const choice = changeKind({ kind: 'tap', prompt: { pt: { text: 'E agora?' } }, next: 'zzzz' }, 'choice');
    expect(choice).toMatchObject({ kind: 'choice', prompt: { pt: { text: 'E agora?' } }, next: '' });
    expect(choice.options).toHaveLength(2);
    choice.options[0].next = 'bbbb';
    const yesno = changeKind(choice, 'yesno');
    expect(yesno.options.map((o) => o.label.pt.text)).toEqual(['Sim', 'Não']);
    expect(yesno.options[0].next).toBe('bbbb');
    expect(yesno.options[1].label.fr.text).toBe('Non');
    expect(changeKind(yesno, 'none')).toMatchObject({ kind: 'none', options: [] });
  });

  it('forgets a recording when its words change, and only then', () => {
    const words = { pt: { text: 'Praia', audioUrl: 'https://x/a.mp3' } };
    expect(setWords(words, 'pt', 'Praia')).toBe(words);
    expect(setWords(words, 'pt', 'Praias')).toEqual({ pt: { text: 'Praias', audioUrl: '' } });
  });

  it('sends nothing for a scene that just goes on', () => {
    expect(forSave({ kind: 'none', next: '' })).toBeNull();
    expect(forSave({ kind: 'none', next: 'end' })).toMatchObject({ next: 'end' });
  });

  it('asks the voice only for words without a recording, and files each where it belongs', () => {
    const entries = [
      { sceneId: 'a' },
      { sceneId: 'b', interaction: { kind: 'choice', prompt: { pt: { text: 'Onde?' } }, options: [
        { label: { pt: { text: 'Praia', audioUrl: 'https://x/p.mp3' }, en: { text: 'Beach' } } },
        { label: { pt: { text: 'Parque' } } },
      ] } },
    ];
    const missing = missingAudio(entries);
    expect(missing.map((m) => `${m.entry}:${m.option}:${m.language}:${m.text}`)).toEqual(['1:-1:pt:Onde?', '1:0:en:Beach', '1:1:pt:Parque']);
    // The author changed "Parque" while the voice was working: that recording no longer fits.
    const changed = structuredClone(entries);
    changed[1].interaction.options[1].label.pt.text = 'Praça';
    const out = withAudio(changed, missing.map((m, k) => ({ ...m, url: `https://x/${k}.mp3` })));
    expect(out[1].interaction.prompt.pt.audioUrl).toBe('https://x/0.mp3');
    expect(out[1].interaction.options[0].label.en.audioUrl).toBe('https://x/1.mp3');
    expect(out[1].interaction.options[1].label.pt.audioUrl).toBeUndefined();
    expect(out[0]).toBe(changed[0]);
  });
});
