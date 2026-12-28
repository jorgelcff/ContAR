import { READY_CHARACTERS, readyCharacter } from './readyCharacters';
import { ROCKETBOX } from './rocketbox';
import { defaultVoiceFor, voicesForLanguage } from './ttsVoices';

/**
 * The voice a ready character starts with, in a language. A child on stage spoke
 * as a grown woman, the first voice of the list, and so did every man.
 * Only a start: the author hears it and picks another in the Fala tab.
 */
const BOY = { pt: 'pt-BR-LeticiaNeural:boy' };
const CHILD = { pt: 'pt-BR-LeticiaNeural', en: 'en-US-AnaNeural', es: 'es-MX-MarinaNeural', fr: 'fr-FR-EloiseNeural' };
// The libraries' own file names say it; the names people read never do (readyCharacters.js).
const low = (c) => /_M_|_Male_|\bMale_/.test(`${c.model} ${ROCKETBOX[c.id] || ''}`);

export function voiceForCharacter(url, language) {
  const character = readyCharacter(url);
  // Only in Portuguese so far: the others were not listened to, and keep the girl's.
  if (character?.group === 'children') return (low(character) && BOY[language]) || CHILD[language] || defaultVoiceFor(language);
  if (character && low(character)) return voicesForLanguage(language).find((v) => v.gender === 'm')?.id || defaultVoiceFor(language);
  return defaultVoiceFor(language);
}

export const CHARACTERS_WITH_LOW_VOICE = READY_CHARACTERS.filter((c) => c.group !== 'children' && low(c)).map((c) => c.id);
