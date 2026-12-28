import { describe, expect, it } from 'vitest';
import { dialogueLanguages, dialogueLines, facesAt, hasDialogue, headTurnToward, secondCharacter, stagedTransform, turnGapMs } from './dialogue';

const two = {
  narrative: { language: 'pt' },
  avatar2: { modelUrl: 'https://example.com/b.glb' },
  dialogue: [
    { speaker: 0, line: { pt: { text: 'Oi, Lia!', audioUrl: 'https://a/1.mp3' }, en: { text: 'Hi, Lia!' } } },
    { speaker: 1, line: { pt: { text: 'Oi, Téo!' }, en: { text: '', audioUrl: 'https://a/2en.mp3' }, es: { text: '¡Hola!' } } },
  ],
};

describe('dialogue', () => {
  it('offers only the languages every line has, the original first', () => {
    expect(dialogueLanguages(two)).toEqual(['pt', 'en']);
    expect(dialogueLanguages({ narrative: { language: 'en' }, dialogue: two.dialogue })).toEqual(['en', 'pt']);
    expect(dialogueLanguages({})).toEqual([]);
  });

  it('gives the lines in one language, never borrowing another’s words or recording', () => {
    const { lines, language, isFallback } = dialogueLines(two, 'en-US');
    expect(language).toBe('en');
    expect(isFallback).toBe(false);
    expect(lines).toEqual([
      { speaker: 0, face: '', text: 'Hi, Lia!', audioUrl: '', mouth: '', voice: '' },
      { speaker: 1, face: '', text: '', audioUrl: 'https://a/2en.mp3', mouth: '', voice: '' },
    ]);
  });

  it('keeps a line’s face on whoever said it until their next line', () => {
    const lines = [{ speaker: 0, face: 'sadness' }, { speaker: 1, face: '' }, { speaker: 1, face: 'warmth' }, { speaker: 0, face: '' }];
    expect(lines.map((_, turn) => facesAt(lines, turn).join())).toEqual(['sadness,', 'sadness,', 'sadness,warmth', ',warmth']);
    expect(facesAt([], 0)).toEqual(['', '']);
    expect(facesAt(lines, -1)).toEqual(['', '']);
  });

  it('falls back to a language the whole conversation has, and says so', () => {
    const { language, isFallback } = dialogueLines(two, 'es');
    expect(language).toBe('pt');
    expect(isFallback).toBe(true);
  });

  it('has the first character say every line when only one is on stage', () => {
    expect(dialogueLines(two, 'pt', { twoOnStage: false }).lines.map((l) => l.speaker)).toEqual([0, 0]);
    const alone = { ...two, avatar2: undefined };
    expect(dialogueLines(alone, 'pt').lines.map((l) => l.speaker)).toEqual([0, 0]);
    expect(secondCharacter(two)).toBe(two.avatar2);
    expect(secondCharacter(two, { enabled: false })).toBeNull();
    expect(secondCharacter({ avatar2: two.avatar2 })).toBeNull();
  });

  it('leaves a scene without lines alone', () => {
    expect(hasDialogue({ narrative: { text: 'Olá' } })).toBe(false);
    expect(dialogueLines({ narrative: { text: 'Olá' } }, 'pt').lines).toEqual([]);
    expect(hasDialogue({ dialogue: [{ speaker: 2, line: {} }] })).toBe(false);
  });

  it('pauses longer between lines in calm mode', () => {
    expect(turnGapMs(true)).toBeGreaterThan(turnGapMs(false));
  });

  it('turns a listener’s head toward the speaker, within a limit', () => {
    // Facing the camera (+Z), the speaker on its right-hand side of the screen (+X).
    expect(headTurnToward({ x: 0, z: 0 }, { x: 1, z: 0 })).toBeCloseTo((35 * Math.PI) / 180);
    expect(headTurnToward({ x: 0, z: 0 }, { x: -0.2, z: 1 })).toBeCloseTo(Math.atan2(-0.2, 1));
    expect(headTurnToward({ x: 0, z: 0 }, { x: 0, z: 0 })).toBe(0);
  });

  it('reads a stored transform back as the views take it', () => {
    expect(stagedTransform({ transform: { position: [0.7, 0, 0.1], rotation: [0, Math.PI / 2, 0], scale: [1.2, 1.2, 1.2] } }))
      .toEqual({ positionX: 0.7, positionY: 0, positionZ: 0.1, rotationX: 0, rotationY: 90, rotationZ: 0, scale: 1.2 });
    expect(stagedTransform({}).positionX).toBe(0.6);
  });
});
