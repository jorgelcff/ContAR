import { describe, expect, it } from 'vitest';
import { fitAcross, frameAsking, frameClose, framePlaying, wordsFit } from './stageFraming';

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

describe('fitAcross', () => {
  // Where each one's edges fall, in half-widths of the picture: in it from -1 to 1.
  const edges = (people, half) => {
    const { back, slide } = fitAcross(people, half, 3.5);
    return people.map(({ x, z = 0, scale = 1 }) => {
      const h = half * ((3.5 - z) / 3.5);
      return [((x - 0.42 * scale) / h - slide) / back, ((x + 0.42 * scale) / h - slide) / back];
    });
  };

  it('changes nothing for one character, or two that fit', () => {
    expect(fitAcross([{ x: 0.8 }], 0.8, 3.5)).toEqual({ back: 1, slide: 0 });
    expect(fitAcross([{ x: 0 }, { x: 0.8 }], 3, 3.5)).toEqual({ back: 1, slide: 0 });
  });

  it('slides before stepping back, when sliding is enough', () => {
    const { back, slide } = fitAcross([{ x: 0 }, { x: 0.8 }], 1, 3.5);
    expect(back).toBe(1);
    expect(slide).toBeCloseTo(0.22);
  });

  it.each([
    ['to the right, on a 360 px phone', [{ x: 0 }, { x: 0.8 }], 0.75],
    ['to the left', [{ x: 0 }, { x: -0.8 }], 0.75],
    ['far, near the camera and larger', [{ x: 0 }, { x: 2, z: 1, scale: 1.5 }], 0.75],
    ['with a very narrow picture', [{ x: 0 }, { x: 0.8 }], 0.3],
  ])('keeps both inside: %s', (_name, people, half) => {
    for (const [l, r] of edges(people, half)) {
      expect(l).toBeGreaterThanOrEqual(-1.0001);
      expect(r).toBeLessThanOrEqual(1.0001);
    }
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

describe('frameClose', () => {
  // An adult's and a child's head as the camera sees them on a stage 650 px tall.
  const adult = { x: 640, top: 200, metre: 224, scale: 1, tall: 1.62 };
  const child = { x: 840, top: 320, metre: 224, scale: 1, tall: 1.1 };
  // Where a point of the plain picture lands on the screen.
  const on = (v, width, height) => (x, y) => [((x - v.x) / v.width) * width, ((y - v.y) / v.height) * height];

  it('leaves whole bodies alone, and an empty stage', () => {
    expect(frameClose('', [adult], { width: 1280, height: 650 })).toBe(null);
    expect(frameClose('face', [], { width: 1280, height: 650 })).toBe(null);
  });

  it.each([['face', adult], ['face', child], ['waist', adult], ['waist', child]])('%s: the head clear of the marks and of the bubble, and nothing squeezed', (shot, who) => {
    const v = frameClose(shot, [who], { width: 1280, height: 650, covered: 60, words: 'bubble' });
    const [x, y] = on(v, 1280, 650)(who.x, who.top);
    expect(x).toBeCloseTo(640);
    expect(y).toBeGreaterThan(60 + 100);
    expect(y).toBeLessThan(650 / 2);
    expect(v.width / v.height).toBeCloseTo(1280 / 650);
  });

  it('a face is closer than a waist', () => {
    const [face, waist] = ['face', 'waist'].map((s) => frameClose(s, [adult], { width: 390, height: 640, covered: 100 }).width);
    expect(face).toBeLessThan(waist);
    expect(waist).toBeLessThan(390);
  });

  it('keeps two in the picture, whoever speaks, and gives up where that is not closer', () => {
    const v = frameClose('face', [adult, child], { width: 1280, height: 650 });
    for (const p of [adult, child]) {
      const [x, y] = on(v, 1280, 650)(p.x, p.top);
      expect(x).toBeGreaterThan(0);
      expect(x).toBeLessThan(1280);
      expect(y).toBeGreaterThanOrEqual(0);
    }
    expect(frameClose('waist', [{ ...adult, x: 0 }, { ...child, x: 390 }], { width: 390, height: 640 })).toBe(null);
  });

  it('stays above the answers of a question', () => {
    // What a question shows without a closer shot is wider than the stage.
    const v = frameClose('face', [adult], { width: 360, height: 465, covered: 85, foot: 265, plainWidth: 549 });
    const chin = on(v, 360, 465)(adult.x, adult.top + 0.3 * adult.metre)[1];
    expect(chin).toBeLessThan(465 - 265);
  });
});
