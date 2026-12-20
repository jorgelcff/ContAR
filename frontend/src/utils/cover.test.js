import { describe, it, expect } from 'vitest';
import { coverVariant } from './cover';

describe('coverVariant', () => {
  it('gives the same cover to the same id', () => {
    expect(coverVariant('a73cbe59')).toEqual(coverVariant('a73cbe59'));
  });

  it('tells different ids apart', () => {
    const seen = new Set(['a', 'b', 'c', 'd', 'e', 'f'].map((id) => JSON.stringify(coverVariant(id))));
    expect(seen.size).toBeGreaterThan(3);
  });

  it('always leaves part of the disc on the card', () => {
    for (let i = 0; i < 200; i += 1) {
      const { x, size } = coverVariant(`id-${i}`);
      expect(x).toBeLessThan(100);
      expect(x + size).toBeGreaterThan(0);
    }
  });

  it('does not break without an id', () => {
    expect(coverVariant(undefined)).toHaveProperty('size');
  });
});
