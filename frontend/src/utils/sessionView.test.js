import { describe, expect, it } from 'vitest';
import { EVENT_LABELS, OUTCOME_LABELS, approximateTime, clock, describeSettings } from './sessionView';
import { resources } from '../i18n';

const t = (key) => resources.pt.translation[key];

describe('how a session is shown', () => {
  it('writes durations the way people read them', () => {
    expect([0, 9, 95, 3700, undefined].map(clock)).toEqual(['0:00', '0:09', '1:35', '1:01:40', '0:00']);
  });

  it('never shows minutes: the server does not have them', () => {
    const at = new Date(2026, 11, 21, 14, 0);
    for (const language of ['pt', 'en', 'es', 'fr']) {
      expect(approximateTime(at, language)).toMatch(/~(14|2)\s?(h|PM)$/);
    }
  });

  it('tells only the settings that differ', () => {
    const usual = { calm: false, manualAdvance: false, muted: false, speechRate: 1, motionRate: 1, captions: 'author' };
    expect(describeSettings(usual, undefined, t, 'pt')).toEqual([]);
    const calm = { ...usual, calm: true, speechRate: 0.8 };
    expect(describeSettings(calm, undefined, t, 'pt')).toEqual(['Modo calmo: ligado', 'Velocidade da fala: 0,8×']);
    expect(describeSettings({ ...calm, muted: true, captions: 'none' }, calm, t, 'pt')).toHaveLength(2);
    expect(describeSettings({ calm: true }, undefined, t, 'pt')).toEqual(['Modo calmo: ligado']);
  });

  it('has a name for everything the server can answer', () => {
    for (const key of [...Object.values(EVENT_LABELS), ...Object.values(OUTCOME_LABELS)]) expect(t(key), key).toBeTruthy();
  });
});
