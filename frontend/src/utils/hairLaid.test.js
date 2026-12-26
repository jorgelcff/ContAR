import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { BARE, LAID, filesOf, finerSheet, isStrip, take, waved } from './hairLaid';
import { HAIR_STYLES } from './avatarMaker';

const laid = HAIR_STYLES.filter((h) => h.laid).map((h) => h.id);
// A square of two triangles hanging behind the head, a metre a side.
const sheet = { from: Float32Array.from([-0.5, 1, -0.1, 0.5, 1, -0.1, -0.5, 0, -0.1, 0.5, 0, -0.1]), uv: Float32Array.from([0, 0, 1, 0, 0, 1, 1, 1]), index: [0, 2, 1, 1, 2, 3] };

describe('hair made for this body', () => {
  it('has every file it is read from', () => {
    for (const id of laid) {
      const { packs, pictures } = filesOf(id);
      for (const n of packs) expect(existsSync(`public/characters/human/hair-${n}.bin`), `${id}: ${n}`).toBe(true);
      for (const n of pictures.filter(Boolean)) expect(existsSync(`public/characters/human/hair-${n}.webp`), `${id}: ${n}`).toBe(true);
    }
    for (const id of [...Object.keys(LAID), ...Object.keys(BARE)]) expect(laid).toContain(id);
  });

  it('lets length and volume be chosen only where they show', () => {
    // On hair this short they did nothing, or sank it under the scalp.
    for (const id of ['balding', 'thinning', 'swept', 'combed', 'topknot']) expect(HAIR_STYLES.find((h) => h.id === id).adjusts, id).toBe('');
  });

  it('goes bald from the front and the top, never at the nape or over the ears', () => {
    for (const [id, bare] of Object.entries(BARE)) {
      expect(bare({ x: 0, y: -0.3, z: -0.95 }), id).toBeLessThan(0.2);
      expect(bare({ x: 0.98, y: 0, z: -0.2 }), id).toBeLessThan(0.2);
      expect(bare({ x: 0.4, y: 0.6, z: 0.7 }), id).toBeGreaterThan(0.8);
    }
    expect(BARE.balding({ x: 0, y: 1, z: 0 })).toBe(1);
    expect(isStrip(0.5, 0.8)).toBe(true);
    expect(isStrip(0.1, 0.4)).toBe(false);
  });
});

describe('a sheet of hair', () => {
  it('is cut to some of its faces, without the points left over', () => {
    const half = take(sheet, (i) => i !== 3);
    expect(half.index).toHaveLength(3);
    expect(half.from).toHaveLength(9);
  });

  it('gets four faces for each, sharing the points between', () => {
    const fine = finerSheet(sheet);
    expect(fine.index).toHaveLength(24);
    expect(fine.from).toHaveLength(27);
    expect(fine.uv).toHaveLength(18);
  });

  it('waves more the further down, by no more than it was told', () => {
    const fine = finerSheet(finerSheet(sheet));
    const out = Float32Array.from(fine.from, (_, i) => (i % 3 === 2 ? -1 : 0));
    const moved = waved(fine.from, out, { deep: 0.01, every: 0.3 }, { top: 1, size: 1 });
    let most = 0;
    for (let i = 0; i < moved.length; i += 3) {
      const by = Math.abs(moved[i + 2] - fine.from[i + 2]);
      if (fine.from[i + 1] === 1) expect(by).toBeCloseTo(0, 6);
      most = Math.max(most, by);
    }
    expect(most).toBeGreaterThan(0.003);
    expect(most).toBeLessThan(0.0161);
  });
});
