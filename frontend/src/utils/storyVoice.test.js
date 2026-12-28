import { describe, expect, it } from 'vitest';
import { cuesOf, placeOf, revoiced, sayings } from './storyVoice';

const A = 'https://x/a.glb';
const B = 'https://x/b.glb';
const told = { avatar: { modelUrl: A, voices: { en: 'e' } }, narrative: { language: 'pt', text: 'Oi', audioUrl: 'u1', mouth: 'm', sentenceTimeline: [1], translations: { en: { text: 'Hi', audioUrl: 'u2', mouth: 'm' } } } };
const talk = {
  avatar: { modelUrl: A }, avatar2: { modelUrl: B, voices: { pt: 'old' } }, narrative: { language: 'pt', text: 'Velho' },
  dialogue: [
    { speaker: 0, line: { pt: { text: 'Um', audioUrl: 'u', mouth: 'm', voice: 'v' } } },
    { speaker: 1, line: { pt: { text: 'Dois', audioUrl: 'gravado' } } },
    { speaker: 1, line: { pt: { text: ' Três ', audioUrl: '' }, en: { text: 'Three', audioUrl: 'k', mouth: 'm' } } },
  ],
};

describe('one voice for a character in a whole story', () => {
  it('finds the character wherever it stands', () => {
    expect(placeOf(talk, B)).toBe(1);
    expect(placeOf(told, B)).toBe(-1);
    expect(placeOf(told, '')).toBe(-1);
    expect(placeOf({ avatar: { modelUrl: A }, avatar2: { modelUrl: A } }, A, 1)).toBe(1);
  });
  it('says again what the service said, and leaves an author’s own recording', () => {
    expect(sayings(told, 0, 'pt')).toEqual({ say: [{ at: 'narration', text: 'Oi' }], theirs: 0 });
    expect(sayings(told, 0, 'fr')).toEqual({ say: [], theirs: 0 });
    // Lines take the narration's place, so its old text is not said.
    expect(sayings(talk, 0, 'pt').say).toEqual([{ at: 0, text: 'Um' }]);
    expect(sayings(talk, 1, 'pt')).toEqual({ say: [{ at: 2, text: 'Três' }], theirs: 1 });
  });
  it('changes that voice and those recordings, and nothing else', () => {
    const made = [{ at: 2, audioUrl: 'n', mouth: 'mm', sentenceTimeline: [] }];
    const after = revoiced(talk, { place: 1, language: 'pt', voice: 'new', made });
    const wanted = structuredClone(talk);
    wanted.avatar2.voices.pt = 'new';
    wanted.dialogue[2].line.pt = { text: ' Três ', audioUrl: 'n', mouth: 'mm', voice: 'new' };
    expect(after).toEqual(wanted);
    const inEnglish = revoiced(told, { place: 0, language: 'en', voice: 'z', made: [{ at: 'narration', audioUrl: 'n', mouth: 'mm', sentenceTimeline: [2] }] });
    expect(inEnglish.narrative).toEqual({ ...told.narrative, translations: { en: { text: 'Hi', audioUrl: 'n', mouth: 'mm' } } });
    expect(inEnglish.avatar.voices).toEqual({ en: 'z' });
  });
  it('asks for the questions of its scenes only, in that language only', () => {
    const words = (pt, en) => ({ pt: { text: pt, audioUrl: 'old' }, en: { text: en, audioUrl: 'old' } });
    const interaction = { kind: 'choice', prompt: words('E agora?', 'Now?'), options: [{ label: words('Ir', 'Go') }] };
    const entries = [{ sceneId: 's1', interaction }, { sceneId: 's2', interaction }, { sceneId: 's3', interaction: null }];
    expect(cuesOf(entries, ['s2', 's3'], 'pt')).toEqual([
      { entry: 1, option: -1, language: 'pt', text: 'E agora?' }, { entry: 1, option: 0, language: 'pt', text: 'Ir' },
    ]);
  });
});
