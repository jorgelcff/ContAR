import { describe, expect, it } from 'vitest';
import {
  AREA, BASES, NEW_LOOK, SKIN_TONES, faceShare, hairChoices, mixFaces, sameSpots, skinBase, tintAreas, withBase,
} from './avatarMaker';

const picture = (...colors) => Uint8ClampedArray.from(colors.flatMap((c) => [...c, 255]));
const at = (px, i) => [...px.slice(i * 4, i * 4 + 3)];

describe('choosing', () => {
  it('starts from the characters that share one body, each with its areas marked', () => {
    expect(BASES).toHaveLength(5);
    expect(BASES.every((b) => b.model.includes('valid-avatars-glb') && b.areas.endsWith(`${b.id}.png`))).toBe(true);
    expect(BASES.some((b) => b.id === NEW_LOOK.base)).toBe(true);
  });

  it('drops what makes no sense on another base, and keeps the rest', () => {
    const look = { ...NEW_LOOK, face: 'gray-polo', hairFrom: 'red-sweater', skin: SKIN_TONES[6] };
    expect(withBase(look, 'gray-polo')).toMatchObject({ base: 'gray-polo', face: '', hairFrom: '', skin: SKIN_TONES[6] });
    expect(withBase(look, 'blue-shirt')).toMatchObject({ face: 'gray-polo', hairFrom: 'red-sweater' });
  });

  it('offers other hair only to a head whose own comes off', () => {
    expect(hairChoices('gray-polo')).toEqual([]);
    expect(hairChoices('blue-shirt').map((b) => b.id)).toEqual(['gray-tshirt', 'red-sweater', 'blue-shirt']);
  });
});

describe('tintAreas', () => {
  it('paints the areas asked for, and never the eyes and teeth', () => {
    const px = picture([100, 100, 100], [100, 100, 100], [100, 100, 100], [100, 100, 100]);
    tintAreas(px, Uint8Array.from([AREA.shirt, AREA.trousers, 0, AREA.hair]), 2, { shirt: '#204060', trousers: '' });
    expect(at(px, 0)).toEqual([32, 64, 96]);
    for (const i of [1, 2, 3]) expect(at(px, i)).toEqual([100, 100, 100]);
  });

  it('keeps a fold darker than the cloth around it', () => {
    const px = picture([120, 120, 120], [60, 60, 60], [120, 120, 120], [120, 120, 120]);
    tintAreas(px, new Uint8Array(4).fill(AREA.shirt), 2, { shirt: '#3d6fb8' });
    expect(at(px, 1)[2]).toBeLessThan(at(px, 0)[2] * 0.7);
  });

  it('brings a face and hands of different photos to the same tone', () => {
    // 2 × 2: the first two are the head's half of the picture, by where they are.
    const size = 4;
    const areas = new Uint8Array(16).fill(AREA.skin);
    const px = picture(...Array.from({ length: 16 }, (_, i) => (i % 4 >= 1 && i % 4 <= 2 && i < 12 ? [140, 80, 60] : [230, 180, 160])));
    tintAreas(px, areas, size, { skin: SKIN_TONES[6] });
    expect(at(px, 1)).toEqual(at(px, 15));
    skinBase(SKIN_TONES[6]).forEach((c, i) => expect(Math.abs(at(px, 1)[i] - c)).toBeLessThanOrEqual(1));
  });

  it('gives every tone of the scale a warm skin, each darker one darker', () => {
    const tones = SKIN_TONES.map(skinBase);
    for (const [r, g, b] of tones) { expect(r).toBeGreaterThan(g); expect(g).toBeGreaterThan(b); expect(r).toBeLessThanOrEqual(255); }
    const sum = tones.map((t) => t[0] + t[1] + t[2]);
    for (let i = 4; i < sum.length; i += 1) expect(sum[i]).toBeLessThan(sum[i - 1]);
  });
});

describe('one body, two faces', () => {
  it('finds the vertex at the same spot, whatever the order', () => {
    expect([...sameSpots([0.1, 0.1, 0.5, 0.5, 0.9, 0.9], [0.5, 0.5, 0.1, 0.1])]).toEqual([1, 0, -1]);
  });

  it('tells apart two vertices drawn at one spot by where they are', () => {
    const uv = [0.3, 0.3, 0.3, 0.3];
    expect([...sameSpots(uv, uv, { from: [-1, 0, 0, 1, 0, 0], to: [1.1, 0, 0, -1.1, 0, 0] })]).toEqual([1, 0]);
  });

  it('takes the face whole, lets go before the hair and the neck, and brings the lining of the mouth', () => {
    expect(faceShare(0.327, 0.365)).toBe(1); // lips
    expect(faceShare(0.327, 0.05)).toBe(0); // crown
    expect(faceShare(0.05, 0.3)).toBe(0); // back of the head
    expect(faceShare(0.8, 0.7)).toBe(0); // shirt
    expect(faceShare(0.04, 0.04)).toBe(1);
    expect(faceShare(0.93, 0.42)).toBe(1);
  });

  it('mixes the pictures in the tone of the base', () => {
    const size = 8;
    const areas = new Uint8Array(64).fill(AREA.skin);
    const mine = picture(...Array.from({ length: 64 }, () => [100, 60, 40]));
    const light = picture(...Array.from({ length: 64 }, () => [230, 190, 170]));
    mixFaces(mine, light, areas, size, 1);
    for (let i = 0; i < 64; i += 1) expect(at(mine, i)).toEqual([100, 60, 40]);
  });
});
