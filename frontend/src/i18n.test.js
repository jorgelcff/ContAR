import { describe, expect, it } from 'vitest';
import './i18nMaker'; // adds its own to them
import './i18nScript'; // and so does this
import './i18nStage'; // and this
import i18n, { resources } from './i18n';

const languages = Object.keys(resources);
const texts = (language) => i18n.getResourceBundle(language, 'translation');
const holes = (text) => (String(text).match(/\{\{\s*\w+\s*\}\}/g) || []).map((h) => h.replace(/\s/g, '')).sort();
// "_one"/"_other": a language may have more plural forms than another.
const base = (key) => key.replace(/_(zero|one|two|few|many|other)$/, '');

// A key missing from one language is not an error anywhere: i18next shows the
// Portuguese text instead, to exactly the visitor who cannot read it.
describe('the four languages', () => {
  it('are the four', () => expect([...languages].sort()).toEqual(['en', 'es', 'fr', 'pt']));

  const known = new Set(languages.flatMap((language) => Object.keys(texts(language)).map(base)));

  it.each(languages)('%s has every text', (language) => {
    const own = new Set(Object.keys(texts(language)).map(base));
    expect([...known].filter((key) => !own.has(key))).toEqual([]);
  });

  it.each(languages)('%s fills in the same values, in composed accents, and is never empty', (language) => {
    for (const [key, text] of Object.entries(texts(language))) {
      const original = texts('pt')[key];
      if (original !== undefined) expect(holes(text), key).toEqual(holes(original));
      expect(String(text).trim(), key).not.toBe('');
      expect(String(text).normalize('NFC'), key).toBe(text);
    }
  });
});
