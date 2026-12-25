import { describe, expect, it } from 'vitest';
import { PRINTS, clothSpots, layPrint, printAt } from './prints';

describe('printAt', () => {
  it.each(PRINTS.map((p) => p.id))('%s leaves some cloth and covers some', (id) => {
    let [ink, all] = [0, 0];
    for (let u = -0.98; u < 1; u += 0.04) for (let v = -0.98; v < 1; v += 0.04) { all += 1; if (printAt(id, u, v, [1, 2, 3])) ink += 1; }
    expect(ink / all).toBeGreaterThan(0.05);
    expect(ink / all).toBeLessThan(0.75);
  });

  it('takes the colour asked for, and stays on the chest', () => {
    expect(printAt('star', 0, 0, [1, 2, 3])).toEqual([1, 2, 3]);
    expect(printAt('star', 0, 1.2, [1, 2, 3])).toBe(null);
    expect(printAt('rainbow', 0, 0.45, [1, 2, 3])).not.toEqual([1, 2, 3]);
  });

  it('draws the same on the left and on the right', () => {
    for (const id of ['star', 'heart', 'cat', 'rainbow']) {
      for (const [u, v] of [[0.3, 0.1], [0.5, 0.6], [0.2, -0.5]]) expect(Boolean(printAt(id, u, v))).toBe(Boolean(printAt(id, -u, v)));
    }
  });
});

describe('a print on the cloth', () => {
  // A square of cloth over the whole picture, and a third triangle that is not cloth.
  const size = 32;
  const uv = [0, 0, 1, 0, 1, 1, 0, 1];
  const spots = (more = {}) => clothSpots({
    index: [0, 1, 2, 0, 2, 3], uv, around: 100, takes: () => true, spot: (i) => { const [x, y] = [uv[i * 2] * 2 - 1, uv[i * 2 + 1] * 2 - 1]; return [x, y, x, y, 1]; }, ...more,
  }, size);
  const cloth = () => Uint8ClampedArray.from({ length: size * size * 4 }, (_, i) => (i % 4 === 3 ? 255 : 100));
  const shirt = new Uint8Array(size * size).fill(2);

  it('finds every spot of the picture that is cloth', () => {
    expect(new Set(spots().at).size).toBe(size * size);
    expect(spots({ takes: () => false }).at).toHaveLength(0);
  });

  it('prints only on the shirt, and in front', () => {
    const middle = (16 * size + 16) * 4;
    const inked = layPrint(cloth(), shirt, 2, spots(), 'star', [200, 10, 10]);
    expect(inked[middle]).toBeGreaterThan(150);
    expect(inked[0]).toBe(100);
    expect(layPrint(cloth(), new Uint8Array(size * size).fill(1), 2, spots(), 'star', [200, 10, 10])).toEqual(cloth());
    const back = spots({ spot: (i) => [uv[i * 2], uv[i * 2 + 1], uv[i * 2] * 2 - 1, uv[i * 2 + 1] * 2 - 1, 0] });
    expect(layPrint(cloth(), shirt, 2, back, 'star', [200, 10, 10])).toEqual(cloth());
    expect(layPrint(cloth(), shirt, 2, spots(), '', [200, 10, 10])).toEqual(cloth());
  });
});
