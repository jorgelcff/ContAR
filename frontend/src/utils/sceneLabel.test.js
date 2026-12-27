import { describe, expect, it } from 'vitest';
import { numberedLabel, sceneLabel } from './sceneLabel';

const t = (key, { number }) => `Cena ${number}`;
describe('what a scene is called', () => {
  it('is its title, or how its speech begins', () => {
    expect(sceneLabel(' O recreio ', 'Oi')).toBe('O recreio');
    expect(sceneLabel('Untitled Scene', 'Este é o Leo. É hora do recreio.')).toBe('Este é o Leo. É hora…');
    expect(sceneLabel('', 'Oi,  Leo!')).toBe('Oi, Leo!');
    expect(sceneLabel(undefined, undefined)).toBe('');
  });
  it('is its number when there is nothing else, never its id', () => {
    expect(numberedLabel('O recreio', 1, t)).toBe('2. O recreio');
    expect(numberedLabel('', 1, t)).toBe('Cena 2');
    expect(numberedLabel(undefined, 0, t)).toBe('Cena 1');
  });
});
