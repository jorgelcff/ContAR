import { describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { cappedSize, capTextures, textureCap } from './capTextures';

const image = (width, height) => ({ width, height, close: vi.fn() });
const resize = vi.fn(async (_img, o) => ({ width: o.resizeWidth, height: o.resizeHeight }));
const mesh = (maps) => new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshStandardMaterial(maps));

describe('capTextures', () => {
  it('keeps the shape, and says nothing to do when it fits', () => {
    expect(cappedSize(2048, 1024, 1024)).toEqual({ width: 1024, height: 512 });
    expect(cappedSize(1024, 1024, 1024)).toBeNull();
    expect(cappedSize(4096, 4096, 0)).toBeNull();
  });

  it('shrinks a shared image once and leaves small ones', async () => {
    resize.mockClear();
    const big = image(2048, 2048);
    const shared = new THREE.Texture(big);
    const clone = shared.clone();
    const small = new THREE.Texture(image(512, 512));
    const root = new THREE.Group();
    root.add(mesh({ map: shared, normalMap: small }), mesh({ map: clone }));
    expect(await capTextures(root, 1024, resize)).toBe(1);
    expect(resize).toHaveBeenCalledTimes(1);
    expect(shared.image.width).toBe(1024);
    expect(clone.image.width).toBe(1024);
    expect(small.image.width).toBe(512);
    expect(big.close).toHaveBeenCalled();
  });

  it('keeps the original when the browser refuses', async () => {
    const big = image(2048, 2048);
    const texture = new THREE.Texture(big);
    const root = mesh({ map: texture });
    expect(await capTextures(root, 1024, async () => { throw new Error('no'); })).toBe(0);
    expect(texture.image).toBe(big);
    expect(big.close).not.toHaveBeenCalled();
  });

  it('is for phones only', () => {
    const win = (coarse, width, height) => ({ matchMedia: () => ({ matches: coarse }), screen: { width, height } });
    expect(textureCap(win(true, 390, 844))).toBe(1024);
    expect(textureCap(win(true, 844, 390))).toBe(1024);
    expect(textureCap(win(true, 1024, 1366))).toBe(0);
    expect(textureCap(win(false, 390, 844))).toBe(0);
  });
});
