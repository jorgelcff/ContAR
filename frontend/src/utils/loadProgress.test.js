import { describe, expect, it } from 'vitest';
import { loadPercent } from './loadProgress';

const a = 'https://x/a.glb';
const b = 'https://x/b.glb';

describe('loadPercent', () => {
  it('counts both characters by their size', () => {
    expect(loadPercent([{ url: a }, { url: b }], { [a]: { loaded: 50, total: 100 }, [b]: { loaded: 100, total: 300 } })).toBe(37);
    expect(loadPercent([{ url: a, done: true }, { url: b }], { [a]: { loaded: 100, total: 100 }, [b]: { loaded: 0, total: 100 } })).toBe(50);
  });

  it('says nothing rather than guess when a size is unknown or a file has not begun', () => {
    expect(loadPercent([{ url: a }], { [a]: { loaded: 50, total: 0 } })).toBeNull();
    expect(loadPercent([{ url: a }, { url: b }], { [a]: { loaded: 50, total: 100 } })).toBeNull();
    expect(loadPercent([], {})).toBeNull();
  });

  it('counts one download for the same character twice, and never claims 100', () => {
    expect(loadPercent([{ url: a }, { url: a }], { [a]: { loaded: 50, total: 100 } })).toBe(50);
    expect(loadPercent([{ url: a }], { [a]: { loaded: 140, total: 100 } })).toBe(99);
  });
});
