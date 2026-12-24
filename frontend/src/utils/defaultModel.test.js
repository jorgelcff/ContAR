import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { DEFAULT_MODEL, isDefaultModel } from './defaultModel';
import { mouthKind } from './mouthShapes';

const file = (url) => resolve(globalThis.process.cwd(), 'public', url.slice(1));

describe('the character a new scene starts with', () => {
  it('has a shape for each sound, and is light enough for a slow network', () => {
    const glb = readFileSync(file(DEFAULT_MODEL));
    const json = JSON.parse(glb.subarray(20, 20 + glb.readUInt32LE(12)).toString());
    expect(mouthKind(json.meshes.flatMap((m) => m.extras?.targetNames || []))).toBe('visemes');
    expect(glb.length).toBeLessThan(1.3e6);
  });

  it('leaves the old one in place for the scenes that use it', () => {
    expect(existsSync(file('/default_model.glb'))).toBe(true);
    for (const url of ['/default_model.glb', DEFAULT_MODEL, `https://site.example${DEFAULT_MODEL}`]) expect(isDefaultModel(url)).toBe(true);
    expect(isDefaultModel('https://x/my_default_model.glb')).toBe(false);
    expect(isDefaultModel(undefined)).toBe(false);
  });
});
