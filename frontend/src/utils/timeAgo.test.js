import { describe, it, expect } from 'vitest';
import { timeAgo } from './timeAgo';

const NOW = new Date('2026-12-20T12:00:00Z').getTime();
const ago = (ms, lang) => timeAgo(new Date(NOW - ms).toISOString(), lang, NOW);

describe('timeAgo', () => {
  it('speaks the language of the interface', () => {
    expect(ago(2 * 3_600_000, 'pt')).toBe('há 2 horas');
    expect(ago(2 * 3_600_000, 'en')).toBe('2 hours ago');
    expect(ago(2 * 3_600_000, 'es')).toBe('hace 2 horas');
    expect(ago(2 * 3_600_000, 'fr')).toBe('il y a 2 heures');
  });

  it('picks the largest unit that fits', () => {
    expect(ago(20_000, 'pt')).toBe('agora');
    expect(ago(5 * 60_000, 'en')).toBe('5 minutes ago');
    expect(ago(86_400_000, 'pt')).toBe('ontem');
    expect(ago(65 * 86_400_000, 'en')).toBe('2 months ago');
  });

  it('is quiet about a missing or broken date, and never in the future', () => {
    expect(timeAgo('', 'pt')).toBe('');
    expect(timeAgo('nope', 'pt')).toBe('');
    expect(ago(-5000, 'en')).toBe('now');
  });
});
