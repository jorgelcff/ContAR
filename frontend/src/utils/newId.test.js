import { afterEach, describe, expect, it, vi } from 'vitest';
import { newId } from './newId';

const V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

describe('newId', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('is a v4 UUID even where the browser withholds randomUUID', () => {
    const real = globalThis.crypto;
    vi.stubGlobal('crypto', { getRandomValues: (a) => real.getRandomValues(a) });
    expect(crypto.randomUUID).toBeUndefined();
    const ids = Array.from({ length: 200 }, newId);
    expect(ids.every((id) => V4.test(id))).toBe(true);
    expect(new Set(ids).size).toBe(200);
  });

  it('uses randomUUID when there is one', () => {
    expect(newId()).toMatch(V4);
  });
});
