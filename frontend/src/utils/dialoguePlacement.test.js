import { describe, expect, it } from 'vitest';
import { FACING_DEG, GAP, placementPreset, presetFor } from './dialoguePlacement';

const apply = (name, first, second = {}) => {
  const p = placementPreset(name, first, second);
  return [{ ...first, ...p.first }, { ...second, ...p.second }];
};

describe('where the second character stands', () => {
  it('puts it beside the first, on either side, and says which preset that is', () => {
    const first = { positionX: -0.2, positionZ: 0.1, rotationY: 0 };
    const [f, s] = apply('right', first);
    expect(s).toMatchObject({ positionX: -0.2 + GAP, positionZ: 0.1, rotationY: 0 });
    expect(presetFor(f, s)).toBe('right');
    const [f2, s2] = apply('left', first);
    expect(s2.positionX).toBeCloseTo(-0.2 - GAP);
    expect(presetFor(f2, s2)).toBe('left');
  });

  it('turns both toward each other, keeping the side the second is on', () => {
    const [f, s] = apply('facing', { positionX: 0 }, { positionX: -GAP });
    expect(f.rotationY).toBe(-FACING_DEG);
    expect(s).toMatchObject({ positionX: -GAP, rotationY: FACING_DEG });
    expect(presetFor(f, s)).toBe('facing');
  });

  it('undoes the facing turn on the first, but not a turn the author gave it', () => {
    const [faced, second] = apply('facing', { positionX: 0 }, { positionX: GAP });
    expect(apply('right', faced, second)[0].rotationY).toBe(0);
    expect(apply('right', { positionX: 0, rotationY: 45 })[0].rotationY).toBe(45);
  });

  it('names no preset once the author has moved the second by hand', () => {
    expect(presetFor({ positionX: 0 }, { positionX: 0.55, rotationY: 0 })).toBeNull();
  });
});
