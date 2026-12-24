import { describe, it, expect } from 'vitest';
import { pickMouthSource } from './lipsyncSources';

describe('whether loudness drives the mouth', () => {
  it('does when there is sound to measure and something to move', () => {
    expect(pickMouthSource({ hasAnalyser: true, hasMorphs: true })).toBe('analyser');
    expect(pickMouthSource({ hasAnalyser: true, hasJaw: true })).toBe('analyser');
  });

  it('does not otherwise', () => {
    expect(pickMouthSource({})).toBe('none');
    expect(pickMouthSource({ hasMorphs: true })).toBe('none');
    expect(pickMouthSource({ hasAnalyser: true })).toBe('none');
  });
});
