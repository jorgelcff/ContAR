import { describe, expect, it } from 'vitest';
import { frameAsking, framePlaying, wordsFit } from './stageFraming';

const head = (f) => f.top + 0.18 * f.height;
const waist = (f) => f.top + 0.53 * f.height;

describe('framePlaying', () => {
  it('leaves the picture alone with nothing over it, and starts it lower under the scene marks', () => {
    expect(framePlaying(600)).toEqual({ top: 0, height: 600 });
    const f = framePlaying(465, 85);
    expect(f.top).toBeGreaterThan(85);
    expect(f.top + f.height).toBe(465);
  });
});

describe('frameAsking', () => {
  // Stage, scene marks and answers as measured on a 360 px phone, a short
  // phone, and a computer.
  it.each([[465, 85, 265], [380, 85, 230], [650, 60, 250]])('shows head to waist between the marks and the answers (%i px)', (h, top, foot) => {
    const f = frameAsking(h, top, foot);
    expect(head(f)).toBeGreaterThanOrEqual(top);
    expect(waist(f)).toBeLessThanOrEqual(h - foot + 1);
    // Never larger than while the scene plays.
    expect(f.height).toBeLessThanOrEqual(h - top);
  });

  it('keeps the last words only where they fit', () => {
    expect(wordsFit(465, 85, 265)).toBe(false);
    expect(wordsFit(650, 60, 250)).toBe(true);
    expect(wordsFit(465, 85, 0)).toBe(true);
  });
});
