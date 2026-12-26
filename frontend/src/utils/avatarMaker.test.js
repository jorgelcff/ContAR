import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { HAIR_STYLES, NEW_LOOK, SKIN_TONES, isEar, isScalp, skinBase, toggleAccessory, withAge } from './avatarMaker';

describe('choosing', () => {
  it('has what the generator needs to take each hair again', () => {
    for (const { id, cap = id, painted } of HAIR_STYLES) if (painted) expect(existsSync(`scripts/hair-areas/${cap}.png`), id).toBe(true);
  });

  it('wears one thing in each place', () => {
    expect(toggleAccessory(['glasses', 'lanyard'], 'darkglasses')).toEqual(['lanyard', 'darkglasses']);
    expect(toggleAccessory(['hearing'], 'cochlear')).toEqual(['cochlear']);
    expect(toggleAccessory(['hearing'], 'hearing')).toEqual([]);
  });

  it('turns the hair grey with age, but never a colour that was chosen', () => {
    const old = withAge(NEW_LOOK, 'elder');
    expect(old.hair).not.toBe('');
    expect(withAge(old, 'child')).toMatchObject({ age: 'child', hair: '' });
    expect(withAge({ ...NEW_LOOK, hair: '#4a2f22' }, 'elder').hair).toBe('#4a2f22');
  });

  it('gives every tone of the scale a warm skin, each darker one darker', () => {
    const tones = SKIN_TONES.map(skinBase);
    for (const [r, g, b] of tones) { expect(r).toBeGreaterThan(g); expect(g).toBeGreaterThan(b); expect(r).toBeLessThanOrEqual(255); }
    const sum = tones.map((t) => t[0] + t[1] + t[2]);
    for (let i = 4; i < sum.length; i += 1) expect(sum[i]).toBeLessThan(sum[i - 1]);
  });

  it('knows the scalp from the face, the ears and a hand drawn beside the head', () => {
    expect(isScalp(0.327, 0.05)).toBe(true);
    expect(isScalp(0.327, 0.3)).toBe(false);
    for (const [u, v] of [[0.61, 0.04], [0.645, 0.34], [0.64, 0.37]]) expect(isScalp(u, v)).toBe(false);
    expect(isEar(0.04, 0.45)).toBe(true);
  });
});
