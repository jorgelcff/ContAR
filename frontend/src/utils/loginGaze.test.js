import { describe, expect, it } from 'vitest';
import { blink, caretX, gazeAt, reaction, refusal } from './loginGaze';

const head = { x: 400, y: 300 };

describe('loginGaze', () => {
  it('turns towards the point, on either side and below', () => {
    expect(gazeAt(head, { x: 1000, y: 300 }, 900).yaw).toBeGreaterThan(0.3);
    expect(gazeAt(head, { x: 100, y: 300 }, 900).yaw).toBeLessThan(-0.3);
    expect(gazeAt(head, { x: 400, y: 600 }, 900).pitch).toBeGreaterThan(0.2);
  });

  it('never turns further than a neck can', () => {
    const g = gazeAt(head, { x: 1e6, y: 1e6 }, 900);
    expect(g.yaw).toBeLessThanOrEqual(0.95);
    expect(g.pitch).toBeLessThanOrEqual(0.5);
  });

  it('follows the text but stays inside the input', () => {
    const box = { left: 100, width: 200, padding: 16 };
    expect(caretX(box, 0)).toBe(116);
    expect(caretX(box, 50)).toBe(166);
    expect(caretX(box, 5000)).toBe(284);
  });

  it('looks away from a password with both eyes closed', () => {
    const r = reaction({ field: 'password', shown: false, gaze: { yaw: 0.5, pitch: 0 } });
    expect(r).toMatchObject({ left: 1, right: 1 });
    expect(r.yaw).toBeLessThan(0);
    expect(reaction({ field: 'password', shown: false, gaze: { yaw: -0.5, pitch: 0 } }).yaw).toBeGreaterThan(0);
  });

  it('peeks with exactly one eye once the password is shown', () => {
    const r = reaction({ field: 'password', shown: true, gaze: { yaw: 0.5, pitch: 0 } });
    expect(r.left + r.right).toBe(1);
  });

  it('keeps its eyes open for anything else', () => {
    expect(reaction({ field: 'text', shown: false, gaze: { yaw: 0.5, pitch: 0.1 } })).toEqual({ yaw: 0.5, pitch: 0.1, left: 0, right: 0 });
  });

  it('refuses and blinks for a moment, then rests', () => {
    expect(Math.abs(refusal(0.1))).toBeGreaterThan(0.1);
    expect(refusal(2)).toBe(0);
    expect(refusal(NaN)).toBe(0);
    expect(blink(0.09)).toBeCloseTo(1);
    expect(blink(1)).toBe(0);
  });
});
