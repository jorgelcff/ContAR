import { describe, expect, it } from 'vitest';
import {
  dialogueForSave, dialogueFromContent, editLine, emptyLine, missingLineAudio, moveLine, newSecond, withLineAudio,
} from './dialogueDraft';

const line = (speaker, pt, audioUrl = '') => ({ ...emptyLine(speaker), line: { pt: { text: pt, audioUrl } } });

describe('the dialogue in the editor', () => {
  it('drops a line’s recording when its words change, and keeps it otherwise', () => {
    const lines = [line(0, 'Oi', 'https://a/1.mp3')];
    const same = editLine(lines, lines[0].id, 'pt', { text: 'Oi' });
    expect(same[0].line.pt.audioUrl).toBe('https://a/1.mp3');
    const changed = editLine(lines, lines[0].id, 'pt', { text: 'Olá' });
    expect(changed[0].line.pt).toEqual({ text: 'Olá', audioUrl: '', mouth: '' });
    const recorded = editLine(changed, lines[0].id, 'pt', { audioUrl: 'https://a/2.mp3' });
    expect(recorded[0].line.pt.audioUrl).toBe('https://a/2.mp3');
  });

  it('takes each line’s face to the server and back, through edits and recordings', () => {
    const [sad, plain] = [{ ...line(0, 'Perdi o lápis.'), face: 'sadness' }, line(1, 'Eu ajudo.')];
    const recorded = withLineAudio([sad, plain], [{ id: sad.id, language: 'pt', text: 'Perdi o lápis.', url: 'https://a/1.mp3' }]);
    const { avatar2, dialogue } = dialogueForSave({ second: newSecond('https://x/b.glb'), lines: editLine(recorded, plain.id, 'pt', { text: 'Ajudo sim.' }), voices: [{}, {}] });
    expect(dialogue.map((l) => l.face)).toEqual(['sadness', undefined]);
    expect('face' in dialogue[1]).toBe(false);
    expect(dialogueFromContent({ avatar2, dialogue }).lines.map((l) => l.face)).toEqual(['sadness', undefined]);
  });

  it('moves a line within bounds only', () => {
    const lines = [line(0, 'a'), line(1, 'b')];
    expect(moveLine(lines, lines[0].id, 1).map((l) => l.line.pt.text)).toEqual(['b', 'a']);
    expect(moveLine(lines, lines[0].id, -1)).toBe(lines);
  });

  it('saves the second character in the server’s shape and each line with its speaker’s voice', () => {
    const second = { ...newSecond('https://x/b.glb'), posePreset: 'wave' };
    second.transform.rotationY = 90;
    const voices = [{ pt: 'pt-BR-FranciscaNeural' }, { pt: 'pt-BR-AntonioNeural' }];
    const out = dialogueForSave({ second, lines: [line(0, 'Oi'), line(1, 'Olá'), line(1, '  ')], voices });
    expect(out.avatar2.modelUrl).toBe('https://x/b.glb');
    expect(out.avatar2.transform.position).toEqual([0.6, 0, 0]);
    expect(out.avatar2.transform.rotation[1]).toBeCloseTo(Math.PI / 2);
    expect(out.avatar2.voices).toEqual({ pt: 'pt-BR-AntonioNeural' });
    expect(out.firstVoices).toEqual({ pt: 'pt-BR-FranciscaNeural' });
    // The blank line is left out.
    expect(out.dialogue).toEqual([
      { speaker: 0, line: { pt: { text: 'Oi', audioUrl: '', voice: 'pt-BR-FranciscaNeural' } } },
      { speaker: 1, line: { pt: { text: 'Olá', audioUrl: '', voice: 'pt-BR-AntonioNeural' } } },
    ]);
  });

  it('gives every line to the first character when there is no saved second one', () => {
    const out = dialogueForSave({ second: newSecond('blob:http://x/1'), lines: [line(1, 'Olá')], voices: [] });
    expect(out.avatar2).toBeNull();
    expect(out.dialogue[0].speaker).toBe(0);
  });

  it('keeps each recording’s mouth with it, and drops it with the recording', () => {
    const lines = [line(0, 'Oi')];
    const [spoken] = withLineAudio(lines, [{ id: lines[0].id, language: 'pt', text: 'Oi', url: 'https://a/1.mp3', mouth: 'X5E10' }]);
    const { dialogue } = dialogueForSave({ second: null, lines: [spoken], voices: [] });
    expect(dialogue[0].line.pt.mouth).toBe('X5E10');
    expect(dialogueFromContent({ dialogue }).lines[0].line.pt.mouth).toBe('X5E10');
    expect(editLine([spoken], spoken.id, 'pt', { text: 'Olá' })[0].line.pt.mouth).toBe('');
    expect(editLine([spoken], spoken.id, 'pt', { audioUrl: 'https://a/2.mp3' })[0].line.pt.mouth).toBe('');
  });

  it('reads back what it saved', () => {
    const second = { ...newSecond('https://x/b.glb'), posePreset: 'think' };
    second.transform.rotationY = -30;
    const saved = dialogueForSave({ second, lines: [line(1, 'Olá', 'https://a/1.mp3')], voices: [{}, { pt: 'v1' }] });
    const back = dialogueFromContent({ avatar: { voices: {} }, avatar2: saved.avatar2, dialogue: saved.dialogue });
    expect(back.second.posePreset).toBe('think');
    expect(back.second.transform.rotationY).toBeCloseTo(-30);
    expect(back.lines[0]).toMatchObject({ speaker: 1, line: { pt: { text: 'Olá', audioUrl: 'https://a/1.mp3' } } });
    expect(back.voices).toEqual([{}, { pt: 'v1' }]);
  });

  it('lists the lines a language still needs a voice for, and records only unchanged words', () => {
    const lines = [line(0, 'Oi'), line(1, 'Olá', 'https://a/1.mp3'), line(1, 'Tchau')];
    const missing = missingLineAudio(lines, 'pt', [{}, { pt: 'v1' }], 'fallback');
    expect(missing.map((m) => [m.text, m.voice])).toEqual([['Oi', 'fallback'], ['Tchau', 'v1']]);
    const edited = editLine(lines, lines[2].id, 'pt', { text: 'Até logo' });
    const done = withLineAudio(edited, missing.map((m) => ({ ...m, url: `https://a/${m.text}.mp3` })));
    expect(done[0].line.pt.audioUrl).toBe('https://a/Oi.mp3');
    expect(done[2].line.pt.audioUrl).toBe('');
  });
});
