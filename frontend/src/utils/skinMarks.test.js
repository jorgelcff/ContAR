import { describe, expect, it } from 'vitest';
import { AREA } from './avatarMaker';
import { BEARDS, SIGNS, beardAt, canHaveBeard, dotsOf, layBeard, layMarks, vitiligoAt } from './skinMarks';

const size = 256;
const skin = [150, 105, 80];
const flat = (rgb = skin) => Uint8ClampedArray.from({ length: size * size * 4 }, (_, i) => (i % 4 === 3 ? 255 : rgb[i % 4]));
const all = () => new Uint8Array(size * size).fill(AREA.skin);
const body = () => ({
  // Each spot twice, as where two triangles meet.
  at: Uint32Array.from({ length: size * size * 2 }, (_, i) => i >> 1),
  spots: Float32Array.from({ length: size * size * 10 }, (_, i) => { const o = Math.floor(i / 10); return [(o % size) / size, Math.floor(o / size) / size, 0, 0, 0][i % 5]; }),
});
const changed = (px, rgb = skin) => Array.from({ length: size * size }, (_, o) => o).filter((o) => [0, 1, 2].some((c) => Math.abs(px[o * 4 + c] - rgb[c]) > 3));

describe('marks on the skin', () => {
  it.each(SIGNS.map((s) => s.id))('%s shows on a light and on a dark skin, on the skin only, and the same every time', (id) => {
    for (const rgb of [[235, 200, 178], [62, 42, 34]]) {
      const [a, b] = [flat(rgb), flat(rgb)];
      layMarks(a, all(), size, [id], body);
      layMarks(b, all(), size, [id], body);
      expect(changed(a, rgb).length).toBeGreaterThan(3);
      expect(a).toEqual(b);
      const shirt = flat(rgb);
      layMarks(shirt, all().fill(AREA.shirt), size, [id], body);
      expect(changed(shirt, rgb)).toEqual([]);
    }
  });

  it('leaves the picture alone when none is chosen, and does not ask where the body is', () => {
    const px = flat();
    layMarks(px, all(), size, [], () => { throw new Error('asked'); });
    layMarks(px, all(), size, undefined, () => { throw new Error('asked'); });
    layMarks(flat(), all(), size, ['freckles', 'burn'], () => { throw new Error('asked'); });
    expect(changed(px)).toEqual([]);
  });

  it('paints a spot listed twice once, or the triangles showed in the patches', () => {
    const [once, twice] = [flat(), flat()];
    const { at, spots } = body();
    const single = { at: at.filter((_, i) => i % 2 === 0), spots: spots.filter((_, i) => i % 10 < 5) };
    layMarks(once, all(), size, ['vitiligo'], () => single);
    layMarks(twice, all(), size, ['vitiligo'], () => ({ at, spots }));
    expect(twice).toEqual(once);
  });

  it('gathers vitiligo by the eyes, the mouth and the hands', () => {
    const mean = (u, v, near) => { let t = 0; for (let i = 0; i < 400; i += 1) t += vitiligoAt(u, v, [i * 0.013, i * 0.007, i * 0.011], near); return t / 400; };
    const plain = mean(0.8, 0.8, 0);
    for (const more of [mean(0.262, 0.212, 0), mean(0.325, 0.39, 0), mean(0.8, 0.8, 1)]) expect(more).toBeGreaterThan(plain * 1.5);
    expect(plain).toBeGreaterThan(0);
  });

  it('keeps freckles and pimples off the eyes and the lips', () => {
    for (const kind of ['freckles', 'acne']) {
      for (const [u, v] of dotsOf(kind)) {
        expect(Math.hypot((0.325 - Math.abs(u - 0.325) - 0.262) / 0.05, (v - 0.212) / 0.02)).toBeGreaterThan(1.2);
        expect(Math.hypot((u - 0.325) / 0.07, (v - 0.358) / 0.026)).toBeGreaterThan(1.1);
      }
    }
  });
});

describe('beards', () => {
  it('grow where they should: not on the lips, the nose or the forehead', () => {
    for (const { id } of BEARDS) for (const [u, v] of [[0.325, 0.358], [0.325, 0.28], [0.325, 0.12], [0.24, 0.25]]) expect(beardAt(id, u, v), id).toBeLessThan(0.05);
    expect(beardAt('moustache', 0.325, 0.325)).toBeGreaterThan(0.6);
    expect(beardAt('moustache', 0.325, 0.42)).toBe(0);
    expect(beardAt('goatee', 0.325, 0.42)).toBeGreaterThan(0.6);
    expect(beardAt('goatee', 0.18, 0.36)).toBe(0);
    expect(beardAt('full', 0.18, 0.36)).toBeGreaterThan(0.6);
  });

  it('darken with the colour of the hair, only skin, and none on a child', () => {
    const px = flat();
    const areas = all();
    areas.fill(AREA.shirt, 0, Math.floor(size * 0.4) * size);
    layBeard(px, areas, size, 'full', [20, 15, 12]);
    const seen = changed(px);
    expect(seen.length).toBeGreaterThan(100);
    expect(seen.every((o) => o >= Math.floor(size * 0.4) * size)).toBe(true);
    expect(layBeard(flat(), all(), size, '')).toEqual(flat());
    expect(['child', 'teen', 'adult', 'elder'].filter(canHaveBeard)).toEqual(['teen', 'adult', 'elder']);
  });
});
