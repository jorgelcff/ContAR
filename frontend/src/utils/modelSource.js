import { isDefaultModel } from './defaultModel';
import { readyCharacter } from './readyCharacters';

/** Where a character's model came from, in words. */
export function modelSource(url, avatarUrl, t) {
  if (!url) return '';
  if (url === avatarUrl) return t('dlgSameAsFirst');
  const ready = readyCharacter(url);
  if (ready) return t(ready.labelKey);
  if (isDefaultModel(url)) return t('dlgDefaultModel');
  if (url.startsWith('blob:') || /cloudinary|\/uploads\//.test(url)) return t('dlgSourceUploaded');
  return t('dlgSourceAddress');
}
