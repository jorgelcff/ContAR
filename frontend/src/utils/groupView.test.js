import { describe, expect, it } from 'vitest';
import { codeFromHash, storyIdFrom } from './groupView';

const ID = '6bec4484-4430-4985-9a7d-c3632e881619';

describe('storyIdFrom', () => {
  it('finds the story however the link was copied', () => {
    for (const pasted of [
      `https://contar.app.br/story/${ID}`, ` https://contar.app.br/story/${ID}?from=poster `,
      `https://contar.app.br/ar?mode=pseudo&storyId=${ID}`, ID.toUpperCase(),
    ]) expect(storyIdFrom(pasted)).toBe(ID);
  });
  it('says nothing about what is not one', () => {
    for (const pasted of ['', null, 'A praia', 'https://contar.app.br/stories']) expect(storyIdFrom(pasted)).toBe('');
  });
});

describe('codeFromHash', () => {
  it('reads the code, and survives a broken one', () => {
    expect(codeFromHash('#ABCD-EFGH-JKLM')).toBe('ABCD-EFGH-JKLM');
    expect(codeFromHash('')).toBe('');
    expect(codeFromHash('#%E0%A4%A')).toBe('');
  });
});
