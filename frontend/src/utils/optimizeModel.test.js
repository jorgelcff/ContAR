import { describe, expect, it } from 'vitest';
import { glbJson, optimizeModel, whyNotOptimize } from './optimizeModel';

function glb(json) {
  const text = new TextEncoder().encode(JSON.stringify(json));
  const buffer = new ArrayBuffer(20 + text.length);
  const view = new DataView(buffer);
  [0x46546c67, 2, buffer.byteLength, text.length, 0x4e4f534a].forEach((n, i) => view.setUint32(i * 4, n, true));
  new Uint8Array(buffer, 20).set(text);
  return buffer;
}
const KNOWN = ['KHR_materials_unlit', 'KHR_draco_mesh_compression'];

describe('optimizeModel', () => {
  it('reads the description inside a .glb, and only of a .glb', () => {
    expect(glbJson(glb({ asset: { version: '2.0' } }))).toEqual({ asset: { version: '2.0' } });
    expect(glbJson(new ArrayBuffer(4))).toBeNull();
    expect(glbJson(new ArrayBuffer(64))).toBeNull();
  });

  it('refuses what a rewrite would damage', () => {
    expect(whyNotOptimize({ extensionsUsed: ['VRMC_vrm'] }, KNOWN)).toBe('vrm');
    expect(whyNotOptimize({ extensionsUsed: ['VRM'] }, KNOWN)).toBe('vrm');
    expect(whyNotOptimize({ extensionsUsed: ['ACME_magic'] }, KNOWN)).toBe('unknown-extension');
    expect(whyNotOptimize({ extensionsUsed: ['KHR_draco_mesh_compression'] }, KNOWN)).toBe('draco');
    expect(whyNotOptimize({ extensionsUsed: ['KHR_materials_unlit'] }, KNOWN)).toBe('');
    expect(whyNotOptimize({}, KNOWN)).toBe('');
  });

  it('hands back the very same file for a VRM, even one named .glb, and for a broken one', async () => {
    const vrm = new File([glb({ extensionsUsed: ['VRMC_vrm'] })], 'a.glb');
    expect(await optimizeModel(vrm)).toBe(vrm);
    const broken = new File(['nope'], 'b.glb');
    expect(await optimizeModel(broken)).toBe(broken);
  });
});
