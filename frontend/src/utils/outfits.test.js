import { describe, expect, it } from 'vitest';
import { AREA } from './avatarMaker';
import { bareLegs, clothesPlan, ownBottom, thinLeg, wearPart } from './outfits';

const picture = (n, rgb) => Uint8ClampedArray.from({ length: n * n * 4 }, (_, i) => (i % 4 === 3 ? 255 : rgb[i % 4]));

describe('clothesPlan', () => {
  it('asks for nothing when the clothes are the ones the body came with', () => {
    expect(clothesPlan({ base: 'gray-polo', top: 'gray-polo', bottom: 'gray-polo' })).toEqual({ top: '', bottom: '', skirt: '', calves: '' });
    expect(clothesPlan({ base: 'gray-polo' })).toEqual({ top: '', bottom: '', skirt: '', calves: '' });
  });

  it('bares the legs under a skirt instead of changing the trousers', () => {
    expect(clothesPlan({ base: 'gray-tshirt', bottom: 'longskirt' })).toMatchObject({ bottom: '', skirt: 'longskirt', calves: 'gray-polo' });
  });

  it('crops long trousers so that an artificial leg is seen, and leaves a skirt', () => {
    expect(clothesPlan({ base: 'gray-polo', limb: 'leg' }).bottom).toBe('gray-tshirt');
    expect(clothesPlan({ base: ownBottom('red-sweater'), bottom: 'gray-polo', limb: 'leg' }).bottom).toBe('');
    expect(clothesPlan({ base: 'gray-polo', bottom: 'skirt', limb: 'leg' })).toMatchObject({ bottom: '', skirt: 'skirt' });
  });
});

describe('thinLeg', () => {
  it('thins a trouser leg to a leg and never widens one', () => {
    expect(thinLeg(1, 0.09)).toBeLessThan(0.7);
    expect(thinLeg(1, 0.03)).toBe(1);
    expect(thinLeg(0.1, 0.2)).toBe(1);
  });
});

describe('the picture', () => {
  const size = 16;
  it('wears another shirt, and takes its skin in this one\'s tone', () => {
    const px = picture(size, [100, 60, 40]);
    const areas = new Uint8Array(size * size).fill(AREA.skin);
    const theirs = { px: picture(size, [200, 150, 120]), areas: new Uint8Array(size * size).fill(AREA.skin) };
    const [shirt, bared] = [5 * size + 12, 6 * size + 12];
    theirs.areas[shirt] = AREA.shirt;
    theirs.px.set([10, 20, 200], shirt * 4);
    areas[bared] = AREA.shirt;
    const worn = wearPart(px, areas, theirs, 'top', size);
    expect([worn[shirt], areas[shirt], areas[bared]]).toEqual([1, AREA.shirt, AREA.skin]);
    expect([...px.slice(shirt * 4, shirt * 4 + 3)]).toEqual([10, 20, 200]);
    // Under the shorter sleeve is this one's skin, not the other's.
    expect(Math.abs(px[bared * 4] - 100)).toBeLessThan(6);
    expect(worn[0]).toBe(0);
  });

  it('turns trousers into bare legs', () => {
    const px = picture(size, [100, 60, 40]);
    const areas = new Uint8Array(size * size).fill(AREA.skin);
    const i = 12 * size + 9;
    areas[i] = AREA.trousers;
    px.set([20, 30, 90], i * 4);
    bareLegs(px, areas, size);
    expect(areas[i]).toBe(AREA.skin);
    expect(px[i * 4]).toBeGreaterThan(px[i * 4 + 2]);
  });
});
