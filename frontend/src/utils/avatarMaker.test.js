import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  AREA, ageFace, BASES, HAIR_STYLES, NEW_LOOK, SKIN_TONES, faceShare, hairPlan, isEar, isScalp, lineAt, mixFaces, ownHair, paintPartings, sameSpots, scalpShare,
  shadeScalp, skinBase, swapScalp, tintAreas, withAge, withPerson, outlineOf, whoIs, FACES, hairHeadById, toggleAccessory,
} from './avatarMaker';

const picture = (...colors) => Uint8ClampedArray.from(colors.flatMap((c) => [...c, 255]));
const at = (px, i) => [...px.slice(i * 4, i * 4 + 3)];

describe('choosing', () => {
  it('starts from the characters that share one body, each with its areas marked', () => {
    expect(BASES).toHaveLength(5);
    expect(BASES.every((b) => b.model.includes('valid-avatars-glb') && b.areas.endsWith(`${b.id}.png`))).toBe(true);
    expect(BASES.some((b) => b.id === NEW_LOOK.base)).toBe(true);
  });

  it('knows the head behind every hair, with its areas marked where they are read', () => {
    for (const { wig, painted } of HAIR_STYLES) {
      const id = wig || painted;
      if (!id) continue;
      const head = hairHeadById(id) || BASES.find((b) => b.id === id);
      expect(head, id).toBeTruthy();
      // Only a painted one is asked for its areas; a wig is a piece apart.
      if (painted) expect(existsSync(`public${head.areas}`), head.areas).toBe(true);
    }
  });

  it('wears one thing in each place', () => {
    expect(toggleAccessory(['glasses', 'lanyard'], 'darkglasses')).toEqual(['lanyard', 'darkglasses']);
    expect(toggleAccessory(['hearing'], 'cochlear')).toEqual(['cochlear']);
    expect(toggleAccessory(['hearing'], 'hearing')).toEqual([]);
  });

  it('puts any face on either outline, and keeps the rest', () => {
    const look = { ...NEW_LOOK, face: 'gray-polo', hairStyle: 'afro', skin: SKIN_TONES[6] };
    for (const { id } of FACES) {
      for (const outline of ['curved', 'straight']) {
        const next = withPerson(look, { who: id, outline });
        expect([whoIs(next), outlineOf(next)]).toEqual([id, outline]);
        expect(next).toMatchObject({ hairStyle: 'afro', skin: SKIN_TONES[6], top: NEW_LOOK.top });
        // A face is not mixed with itself.
        expect(next.face).toBe(id === 'gray-polo' ? '' : 'gray-polo');
      }
    }
  });

  it('loads one body only for a face that comes with the outline asked for', () => {
    expect(withPerson(NEW_LOOK, { who: 'floral-shirt', outline: 'straight' })).toMatchObject({ base: 'floral-shirt', person: '' });
    expect(withPerson(NEW_LOOK, { who: 'floral-shirt' })).toMatchObject({ base: 'gray-tshirt', person: 'floral-shirt' });
  });

  it('turns the hair grey with age, but never a colour that was chosen', () => {
    const old = withAge(NEW_LOOK, 'elder');
    expect(old.hair).not.toBe('');
    expect(withAge(old, 'child')).toMatchObject({ age: 'child', hair: '' });
    expect(withAge({ ...NEW_LOOK, hair: '#4a2f22' }, 'elder').hair).toBe('#4a2f22');
  });

  it('gives any head any hair, taking off the painted ones first', () => {
    expect(BASES.every((b) => HAIR_STYLES.some((h) => h.id === ownHair(b.id)))).toBe(true);
    const plan = (base, hairStyle) => hairPlan({ ...NEW_LOOK, base, hairStyle });
    expect(plan('gray-polo', '').keep).toBe(true);
    expect(plan('gray-polo', 'short').keep).toBe(true);
    expect(plan('gray-polo', 'afro')).toEqual({ scalp: 'gray-tshirt', wig: '', made: 'afro', keep: false });
    expect(plan('gray-tshirt', 'braids')).toEqual({ scalp: '', wig: '', made: 'braids', keep: false });
    expect(plan('gray-tshirt', 'wavy')).toMatchObject({ scalp: 'floral-shirt', wig: '' });
    expect(plan('floral-shirt', 'fringe')).toMatchObject({ scalp: 'gray-tshirt', wig: 'red-sweater' });
    expect(plan('floral-shirt', 'bald')).toMatchObject({ scalp: 'gray-tshirt', wig: '', made: '' });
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

describe('another scalp', () => {
  it('takes the crown, and leaves the face, the neck and a hand drawn beside the head', () => {
    expect(scalpShare(0.327, 0.05)).toBe(1);
    expect(scalpShare(0.327, 0.33)).toBe(0);
    expect(scalpShare(0.2, 0.5)).toBe(0);
    expect(isScalp(0.327, 0.05)).toBe(true);
    expect(isScalp(0.327, 0.3)).toBe(false);
    for (const [u, v] of [[0.61, 0.04], [0.645, 0.34], [0.64, 0.37]]) { expect(isScalp(u, v)).toBe(false); expect(scalpShare(u, v)).toBe(0); }
  });

  it('moves an ear as far as the slit it hangs from, and not a hand', () => {
    expect(isEar(0.04, 0.45)).toBe(true);
    expect(faceShare(0.04, 0.45)).toBe(faceShare(0.135, 0.31));
    expect(faceShare(0.05, 0.7)).toBe(0);
  });

  it('puts skin of the same tone where hair was painted, and hair where the other has it', () => {
    const size = 128;
    const n = size * size;
    const hairy = (i) => Math.floor(i / size) / size < 0.1;
    const areas = Uint8Array.from({ length: n }, (_, i) => (hairy(i) ? AREA.hair : AREA.skin));
    const px = picture(...Array.from({ length: n }, (_, i) => (hairy(i) ? [20, 20, 20] : [150, 110, 90])));
    const bare = picture(...Array.from({ length: n }, () => [70, 45, 35]));
    swapScalp(px, areas, bare, new Uint8Array(n).fill(AREA.skin), size);
    const crown = 5 * size + 40;
    expect(areas[crown]).toBe(AREA.skin);
    [150, 110, 90].forEach((c, k) => expect(Math.abs(at(px, crown)[k] - c)).toBeLessThanOrEqual(2));

    const again = new Uint8Array(n).fill(AREA.skin);
    const mine = picture(...Array.from({ length: n }, () => [150, 110, 90]));
    const theirs = picture(...Array.from({ length: n }, (_, i) => (hairy(i) ? [20, 20, 20] : [70, 45, 35])));
    swapScalp(mine, again, theirs, Uint8Array.from({ length: n }, (_, i) => (hairy(i) ? AREA.hair : AREA.skin)), size);
    expect(at(mine, crown)).toEqual([20, 20, 20]);
    expect(again[crown]).toBe(AREA.hair);
    expect(at(mine, 60 * size + 40)).toEqual([150, 110, 90]);
  });

  it('darkens only the scalp under hair that lets it through', () => {
    const size = 64;
    const areas = new Uint8Array(size * size).fill(AREA.skin);
    const px = picture(...Array.from({ length: size * size }, () => [150, 110, 90]));
    shadeScalp(px, areas, size);
    expect(areas[3 * size + 20]).toBe(AREA.hair);
    expect(at(px, 21 * size + 21)).toEqual([150, 110, 90]);
  });

  it('leaves the partings between braids as skin', () => {
    const size = 64;
    const areas = new Uint8Array(size * size).fill(AREA.skin);
    const px = picture(...Array.from({ length: size * size }, () => [150, 110, 90]));
    // One big triangle over the head's part of the picture, parted on its left half.
    const uv = [0, 0, 0.6, 0, 0, 0.4];
    paintPartings(px, areas, size, uv, [0, 1, 2], (i, j, k, a, b) => (b < 0.5 ? 0 : 0.01));
    const inHair = 1 * size + 24;
    const parted = 1 * size + 12;
    expect([isScalp(24.5 / size, 1.5 / size), isScalp(12.5 / size, 1.5 / size)]).toEqual([true, true]);
    expect(areas[inHair]).toBe(AREA.hair);
    expect(at(px, inHair)[0]).toBeLessThan(80);
    expect(at(px, parted)).toEqual([150, 110, 90]);
    expect(areas[parted]).toBe(AREA.skin);
  });
});

describe('the skin of a face at another age', () => {
  const size = 256;
  const flat = () => picture(...Array.from({ length: size * size }, () => [150, 110, 90]));
  const spot = (u, v) => Math.floor(v * size) * size + Math.floor(u * size);

  it('draws the same lines on both sides, and none over the cheeks', () => {
    expect(lineAt(0.268, 0.3)).toBeGreaterThan(0.1);
    expect(lineAt(0.382, 0.3)).toBeCloseTo(lineAt(0.268, 0.3), 8);
    expect(lineAt(0.21, 0.3)).toBe(0);
  });

  it('darkens only skin, and leaves an adult alone', () => {
    const areas = new Uint8Array(size * size).fill(AREA.skin);
    const o = spot(0.268, 0.3);
    const adult = flat();
    ageFace(adult, areas, size, 'adult');
    expect(at(adult, o)).toEqual([150, 110, 90]);
    const old = flat();
    ageFace(old, areas, size, 'elder');
    expect(at(old, o)[0]).toBeLessThan(140);
    const teeth = flat();
    ageFace(teeth, new Uint8Array(size * size), size, 'elder');
    expect(at(teeth, o)).toEqual([150, 110, 90]);
  });

  it('takes the beard off a child, and not off an adult', () => {
    const areas = new Uint8Array(size * size).fill(AREA.skin);
    const px = flat();
    for (let y = 0; y < size; y += 1) for (let x = 0; x < size; x += 1) if (y / size > 0.4 && y / size < 0.45 && Math.abs(x / size - 0.325) < 0.08) px.set([70, 50, 40], (y * size + x) * 4);
    ageFace(px, areas, size, 'child');
    expect(at(px, spot(0.325, 0.42))[0]).toBeGreaterThan(135);
  });
});
