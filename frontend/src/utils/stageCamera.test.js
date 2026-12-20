import { describe, it, expect } from 'vitest';
import { SHOTS, shotAt, shotPosition, stageOffset } from './stageCamera';

describe('shotPosition', () => {
  it('starts on the first shot and ends on the last', () => {
    expect(shotPosition(0)).toBe(0);
    expect(shotPosition(1)).toBe(SHOTS.length - 1);
  });
  it('holds each shot so its text can be read, and never goes backwards', () => {
    const step = 1 / (SHOTS.length - 1);
    expect(shotPosition(step * 1.1)).toBe(1);
    expect(shotPosition(step * 0.9)).toBe(1);
    let last = -1;
    for (let p = 0; p <= 1; p += 0.01) {
      const v = shotPosition(p);
      expect(v).toBeGreaterThanOrEqual(last);
      last = v;
    }
  });
  it('cuts between whole shots with reduced motion', () => {
    for (let p = 0; p <= 1; p += 0.07) expect(Number.isInteger(shotPosition(p, 4, true))).toBe(true);
  });
  it('survives a scroll fraction that is out of range or not a number', () => {
    expect(shotPosition(-3)).toBe(0);
    expect(shotPosition(9)).toBe(SHOTS.length - 1);
    expect(shotPosition(NaN)).toBe(0);
  });
});

describe('shotAt', () => {
  it('returns each shot exactly at its own position', () => {
    SHOTS.forEach((s, i) => expect(shotAt(i)).toEqual(s));
  });
  it('lands the disc flat on the floor in the AR shot', () => {
    expect(shotAt(3).disc.tilt).toBe(1);
    expect(shotAt(3).disc.y).toBeLessThan(0.01);
  });
});

describe('stageOffset', () => {
  it('moves the avatar aside on desktop and up on a phone', () => {
    expect(stageOffset(1280, 800).x).not.toBe(0);
    expect(stageOffset(390, 844)).toMatchObject({ x: 0 });
    expect(stageOffset(390, 844).y).toBeGreaterThan(0);
  });
});
