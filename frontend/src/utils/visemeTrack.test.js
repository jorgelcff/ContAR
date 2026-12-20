import { describe, it, expect } from 'vitest';
import { visemeFrameAt } from './visemeTrack';
import { SPEECH } from '../components/landing/speech';

const total = (frame) => Object.values(frame).reduce((a, b) => a + b, 0);

describe('visemeFrameAt', () => {
  const cues = [[0, 0], [0.5, 21], [0.7, 2], [0.9, 0]];

  it('closes the lips on p/b/m and opens them on the vowel', () => {
    expect(visemeFrameAt(cues, 0.6).viseme_PP).toBe(1);
    expect(visemeFrameAt(cues, 0.6).viseme_aa).toBe(0);
    expect(visemeFrameAt(cues, 0.8).viseme_PP).toBe(0);
    expect(visemeFrameAt(cues, 0.8).viseme_aa).toBeGreaterThan(0.8);
  });
  it('blends between neighbours instead of jumping', () => {
    const { viseme_PP: lips, viseme_aa: open } = visemeFrameAt(cues, 0.7);
    expect(lips).toBeCloseTo(0.5);
    expect(open).toBeGreaterThan(0.3);
  });
  it('is at rest in silence, before, after, and without data', () => {
    for (const t of [-1, 0.2, 1.2, 99, NaN]) expect(total(visemeFrameAt(cues, t))).toBe(0);
    expect(total(visemeFrameAt(undefined, 1))).toBe(0);
  });
  it('survives an id Azure has not documented', () => {
    expect(total(visemeFrameAt([[0, 77]], 1))).toBe(0);
  });
});

describe('the landing recordings', () => {
  it.each(Object.keys(SPEECH))('%s moves the mouth in every sentence and never overdrives it', (lang) => {
    const { sentences, visemes } = SPEECH[lang];
    for (const { start, end } of sentences) {
      let peak = 0;
      for (let t = start; t < end; t += 0.01) {
        const sum = total(visemeFrameAt(visemes, t));
        expect(sum).toBeLessThanOrEqual(1.0001);
        peak = Math.max(peak, sum);
      }
      expect(peak).toBeGreaterThan(0.5);
    }
    expect(total(visemeFrameAt(visemes, sentences.at(-1).end + 0.5))).toBe(0);
  });
});
