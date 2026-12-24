import { describe, expect, it } from 'vitest';
import { holdsTarget, summarizeFrames } from './fpsMeter';

const run = (seconds, fps, start = 0) => Array.from({ length: Math.round(seconds * fps) + 1 }, (_, i) => start + (i * 1000) / fps);

describe('frames per second', () => {
  it('counts a steady 60', () => {
    const s = summarizeFrames(run(5, 60));
    expect(s.fps).toBeCloseTo(60, 0);
    expect(s.worst).toBeGreaterThanOrEqual(59);
    expect(s.longestMs).toBeCloseTo(1000 / 60, 1);
    expect(holdsTarget(s)).toBe(true);
  });

  it('sees one bad second an average hides', () => {
    // 4 s at 60, then 1 s at 12, then 4 s at 60: the average is still above 30.
    const a = run(4, 60);
    const b = run(1, 12, a[a.length - 1]).slice(1);
    const c = run(4, 60, b[b.length - 1]).slice(1);
    const s = summarizeFrames([...a, ...b, ...c]);
    expect(s.fps).toBeGreaterThan(30);
    expect(s.worst).toBeLessThan(20);
    expect(holdsTarget(s)).toBe(false);
  });

  it('says nothing about a run too short to measure', () => {
    expect(summarizeFrames([5])).toMatchObject({ fps: 0, worst: 0 });
    expect(holdsTarget(summarizeFrames(run(5, 24)))).toBe(false);
  });
});
