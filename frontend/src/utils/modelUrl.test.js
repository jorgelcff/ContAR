import { describe, expect, it } from 'vitest';
import { canonicalModelUrl, VALID_BASE, validCharacter, withCanonicalModel } from './modelUrl';

describe('canonicalModelUrl', () => {
  it('drops the time stamp, wherever it sits, and nothing else', () => {
    expect(canonicalModelUrl('https://a.com/x.glb?_t=1766000000000')).toBe('https://a.com/x.glb');
    expect(canonicalModelUrl('https://a.com/x.glb?sig=a%2Bb&_t=17')).toBe('https://a.com/x.glb?sig=a%2Bb');
    expect(canonicalModelUrl('https://a.com/x.glb?_t=17&sig=a%2Bb')).toBe('https://a.com/x.glb?sig=a%2Bb');
    expect(canonicalModelUrl('https://a.com/x.glb?_t=17#v')).toBe('https://a.com/x.glb#v');
    expect(canonicalModelUrl('https://a.com/x.glb?my_t=17')).toBe('https://a.com/x.glb?my_t=17');
  });

  it('gives two picks of the same VALID character one address', () => {
    const old = 'https://cdn.jsdelivr.net/gh/c-frame/valid-avatars-glb/avatars/Asian/Asian_F_1_Casual.glb';
    const pinned = `${VALID_BASE}/avatars/Asian/Asian_F_1_Casual.glb`;
    expect(canonicalModelUrl(`${old}?_t=1`)).toBe(pinned);
    expect(canonicalModelUrl(`${old}?_t=2`)).toBe(pinned);
    expect(canonicalModelUrl(pinned)).toBe(pinned);
  });

  it('keeps the stamp on Avaturn, whose address may outlive an edit', () => {
    const url = 'https://api.avaturn.me/avatars/exports/1/model?_t=17';
    expect(canonicalModelUrl(url)).toBe(url);
    expect(canonicalModelUrl('https://notavaturn.me/x.glb?_t=17')).toBe('https://notavaturn.me/x.glb');
  });

  it('leaves blobs, local files and nonsense alone', () => {
    expect(canonicalModelUrl('blob:http://a/1')).toBe('blob:http://a/1');
    expect(canonicalModelUrl('/default_model.glb')).toBe('/default_model.glb');
    expect(canonicalModelUrl(null)).toBe('');
  });
});

describe('validCharacter', () => {
  it('reads who it is from an address saved in an old scene', () => {
    expect(validCharacter('https://cdn.jsdelivr.net/gh/c-frame/valid-avatars-glb/avatars/MENA/MENA_M_3_Casual.glb?_t=1'))
      .toEqual({ name: 'MENA M 3 Casual', thumbUrl: `${VALID_BASE}/images/MENA_M_3_Casual.jpg` });
    expect(validCharacter('https://a.com/x.glb')).toBeNull();
  });
});

describe('withCanonicalModel', () => {
  it('fixes a scene saved with the stamp and keeps the rest of it', () => {
    const scene = { sceneId: 's', content: { avatar: { modelUrl: 'https://a.com/x.glb?_t=1', posePreset: 'idle' }, narrative: { text: 'oi' } } };
    expect(withCanonicalModel(scene)).toEqual({
      sceneId: 's', content: { avatar: { modelUrl: 'https://a.com/x.glb', posePreset: 'idle' }, narrative: { text: 'oi' } },
    });
  });

  it('fixes the second character of a dialogue too', () => {
    const scene = { content: { avatar: { modelUrl: 'https://a.com/x.glb' }, avatar2: { modelUrl: 'https://a.com/x.glb?_t=2', posePreset: 'wave' } } };
    expect(withCanonicalModel(scene).content.avatar2).toEqual({ modelUrl: 'https://a.com/x.glb', posePreset: 'wave' });
  });

  it('hands back the same object when there is nothing to fix', () => {
    const scene = { content: { avatar: { modelUrl: '/default_model.glb' } } };
    expect(withCanonicalModel(scene)).toBe(scene);
    expect(withCanonicalModel(undefined)).toBe(undefined);
  });
});
