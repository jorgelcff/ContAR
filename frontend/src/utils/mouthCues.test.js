import { describe, expect, it } from 'vitest';
import { cuesFromText, fitCues, MAX_TRACK, measuredCues, packCues, unpackCues } from './mouthCues';

const cues = [
  { start: 0.05, end: 0.124, value: 'B' },
  { start: 0.124, end: 0.26, value: 'A' },
  { start: 0.4, end: 0.5, value: 'E' },
];

describe('the sounds of a recording as a text', () => {
  it('comes back at the same moments, to a hundredth of a second', () => {
    expect(packCues(cues)).toBe('X5B7A14X14E10');
    const back = unpackCues('X5B7A14X14E10');
    expect(back.filter((c) => c.value !== 'X').map((c) => [c.value, c.start, c.end]))
      .toEqual([['B', 0.05, 0.12], ['A', 0.12, 0.26], ['E', 0.4, 0.5]]);
  });

  it('does not drift over a long recording', () => {
    const long = Array.from({ length: 900 }, (_, i) => ({ start: i * 0.0833, end: (i + 1) * 0.0833, value: i % 2 ? 'A' : 'B' }));
    const last = unpackCues(packCues(long)).at(-1);
    expect(Math.abs(last.end - long.at(-1).end)).toBeLessThan(0.006);
  });

  it('is empty for nothing, for what is not a track and for one too long to store', () => {
    expect(packCues(undefined)).toBe('');
    for (const bad of [undefined, null, '', 'Z9', 'A', '9A', 'A12,B3', {}]) expect(unpackCues(bad)).toEqual([]);
    const endless = Array.from({ length: MAX_TRACK }, (_, i) => ({ start: i, end: i + 1, value: i % 2 ? 'A' : 'B' }));
    expect(packCues(endless)).toBe('');
  });
});

describe('fitting the cues to the recording', () => {
  it('stretches a guess, and leaves what was measured where it is', () => {
    expect(fitCues(cues, 1).at(-1).end).toBeCloseTo(1);
    // Azure ends its recordings in silence: 0.5 s of sounds in 1.3 s of file.
    expect(fitCues(measuredCues(cues), 1.3).at(-1).end).toBe(0.5);
  });
});

describe('the sounds of some words', () => {
  it('shuts the lips for m and p, accents or not', () => {
    expect(cuesFromText('mãe pó').map((c) => c.value).join('')).toBe('BAXBE');
  });
});
