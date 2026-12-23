import { describe, expect, it } from 'vitest';
import { marginFor, rectOf, withinReach } from './avatarHit';

describe('a tap on the character', () => {
  const rect = rectOf([{ x: 100, y: 50 }, { x: 160, y: 300 }, { x: NaN, y: 0 }]);

  it('covers the projected box, ignoring points behind the camera', () => {
    expect(rect).toEqual({ left: 100, right: 160, top: 50, bottom: 300 });
    expect(rectOf([])).toBeNull();
  });

  it('counts a finger that lands just beside the character, not one across the stage', () => {
    const margin = marginFor(400, 700);
    expect(margin).toBe(32);
    expect(withinReach({ x: 190, y: 200 }, rect, margin)).toBe(true);
    expect(withinReach({ x: 300, y: 200 }, rect, margin)).toBe(false);
    expect(withinReach({ x: 130, y: 10 }, null, margin)).toBe(false);
  });

  it('never makes the margin smaller than a fingertip on a small stage', () => {
    expect(marginFor(200, 150)).toBe(24);
  });
});
