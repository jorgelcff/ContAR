import { isDefaultModel } from './defaultModel';
import { readyCharacter } from './readyCharacters';

/** Whether the file is one that was sent to us. */
export const isOurCopy = (url) => /^https?:/i.test(url || '') && /cloudinary|\/uploads\//.test(url);

/** Where a character's model came from, in words. */
export function modelSource(url, avatarUrl, t) {
  if (!url) return '';
  if (url === avatarUrl) return t('dlgSameAsFirst');
  const ready = readyCharacter(url);
  if (ready) return t(ready.labelKey);
  if (isDefaultModel(url)) return t('dlgDefaultModel');
  if (url.startsWith('blob:') || isOurCopy(url)) return t('dlgSourceUploaded');
  return t('dlgSourceAddress');
}
