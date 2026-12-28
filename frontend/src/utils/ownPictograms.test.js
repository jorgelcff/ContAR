import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { YES_NO, ownFor, ownPictogram } from './ownPictograms';

const file = (ref) => `public${new URL(ownPictogram(ref).url).pathname}`;

describe('the pictures of yes and no', () => {
  it('exist, and differ only in the way the head goes', () => {
    expect(YES_NO.every((ref) => existsSync(file(ref)))).toBe(true);
    const [yes, no] = YES_NO.map((ref) => readFileSync(file(ref), 'utf8'));
    const face = (svg) => svg.slice(0, svg.lastIndexOf('<path'));
    expect(face(yes)).toBe(face(no));
    expect(yes).not.toBe(no);
    // Black on white, both: no green and no red.
    expect(new Set((yes + no).match(/#[0-9a-f]{3,6}/g))).toEqual(new Set(['#111', '#fff']));
  });
  it('come first in a search for them, in every language, and in no other', () => {
    for (const words of ['não', 'Nao', 'No', 'non', 'Dizer não', 'decir que no', 'say no']) expect(ownFor(words)[0]?.ref).toBe('contar:no');
    for (const words of ['Sim', 'yes', 'sí', 'oui']) expect(ownFor(words)[0]?.ref).toBe('contar:yes');
    for (const words of ['não quero', 'nota', 'praia', '', undefined]) expect(ownFor(words)).toEqual([]);
  });
});
