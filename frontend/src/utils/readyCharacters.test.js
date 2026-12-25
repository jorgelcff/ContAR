import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import i18n from '../i18n';
import { READY_CHARACTERS, READY_GROUPS, readyCharacter, readyModelUrl } from './readyCharacters';

describe('the characters to start with', () => {
  it('have a picture that is really there', () => {
    for (const c of READY_CHARACTERS) expect(existsSync(`public${c.picture}`), c.picture).toBe(true);
  });

  it('are really there when we serve them ourselves', () => {
    for (const c of READY_CHARACTERS.filter((r) => r.model.startsWith('/'))) expect(existsSync(`public${c.model}`), c.model).toBe(true);
  });

  it('are each shown under a heading, with a name', () => {
    for (const c of READY_CHARACTERS) {
      expect(READY_GROUPS.some((g) => g.id === c.group), c.id).toBe(true);
      expect(i18n.exists(c.labelKey), c.labelKey).toBe(true);
    }
  });

  it('are kept under a whole address, and known again by it', () => {
    for (const c of READY_CHARACTERS) {
      const url = readyModelUrl(c, 'https://contar.app.br');
      expect(url).toMatch(/^https:\/\/[^/]+\/.+\.glb$/);
      expect(readyCharacter(url)?.id).toBe(c.id);
    }
    // The guest's demo writes the short form.
    expect(readyCharacter('/default_avatar.glb')?.id).toBe('white-tshirt');
  });

  it('do not claim somebody else’s model', () => {
    expect(readyCharacter('')).toBe(null);
    expect(readyCharacter('https://x.com/me.glb')).toBe(null);
    expect(readyCharacter('/default_model.glb')).toBe(null);
  });
});
