import { describe, expect, it } from 'vitest';
import { arScale, standBack } from './arFraming';

const phone = { aspect: 390 / 844, fov: 70, near: 1.8 };
const seen = (items, { middle, distance }, { aspect, fov }) => items.every((i) => (
  Math.abs(i.x - middle) + i.half <= (distance - i.z) * Math.tan((fov * Math.PI) / 360) * aspect + 1e-9));

describe('quick AR stands a scene where all of it shows', () => {
  it('leaves one character where it always was', () => {
    expect(standBack([{ x: 0, z: 0, half: 0.4 }], phone)).toEqual({ middle: 0, distance: 1.8 });
  });

  it('centres two on an upright phone and steps back until both fit', () => {
    const two = [{ x: 0, z: 0, half: 0.4 }, { x: 1, z: 0, half: 0.4 }];
    const at = standBack(two, phone);
    expect(at.middle).toBeCloseTo(0.5);
    expect(at.distance).toBeGreaterThan(2.5);
    expect(seen(two, at, phone)).toBe(true);
    expect(seen(two, { middle: 0, distance: 1.8 }, phone)).toBe(false); // as it was
  });

  it('stays near on a wide screen, and never goes further than a room', () => {
    const two = [{ x: 0, z: 0, half: 0.4 }, { x: 1, z: 0, half: 0.4 }];
    expect(standBack(two, { ...phone, aspect: 16 / 9 }).distance).toBe(1.8);
    expect(standBack([...two, { x: -3, z: 1, half: 0.4 }], phone).distance).toBe(4);
  });
});

describe('the size of a character in AR', () => {
  it('keeps a child smaller than an adult, and the default as it was', () => {
    expect(1.82 * arScale({ x: 1.81, y: 1.82, z: 0.38 })).toBeCloseTo(2.2, 1);
    expect(1.43 * arScale({ x: 1.07, y: 1.43, z: 0.26 })).toBeCloseTo(1.72, 1);
  });

  it('still fits a file whose size is no person’s', () => {
    expect(arScale({ x: 90, y: 180, z: 40 }) * 180).toBeCloseTo(2.2);
    expect(arScale({ x: 0.1, y: 0.2, z: 0.1 }) * 0.2).toBeCloseTo(2.2);
    expect(arScale({ x: 0, y: 0, z: 0 })).toBe(1);
  });
});
