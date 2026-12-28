import { READY_CHARACTERS, readyCharacter } from './readyCharacters';
import { ROCKETBOX } from './rocketbox';
import { defaultVoiceFor, voicesForLanguage } from './ttsVoices';

/**
 * The voice a ready character starts with, in a language. A child on stage spoke
 * as a grown woman, the first voice of the list, and so did every man.
 * Only a start: the author hears it and picks another in the Fala tab.
 */
const CHILD = { pt: 'pt-BR-LeticiaNeural', en: 'en-US-AnaNeural', es: 'es-MX-MarinaNeural', fr: 'fr-FR-EloiseNeural' };
// The libraries' own file names say it; the names people read never do (readyCharacters.js).
const low = (c) => /_M_|_Male_|\bMale_/.test(`${c.model} ${ROCKETBOX[c.id] || ''}`);

export function voiceForCharacter(url, language) {
  const character = readyCharacter(url);
  // The same girl's voice, lower: Azure has no boy's (ttsVoices.js).
  if (character?.group === 'children' && CHILD[language]) return `${CHILD[language]}${low(character) ? ':boy' : ''}`;
  if (character && low(character)) return voicesForLanguage(language).find((v) => v.gender === 'm')?.id || defaultVoiceFor(language);
  return defaultVoiceFor(language);
}

export const CHARACTERS_WITH_LOW_VOICE = READY_CHARACTERS.filter((c) => c.group !== 'children' && low(c)).map((c) => c.id);
