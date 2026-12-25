import { isDefaultModel } from './defaultModel';
/** Where a character's model came from, in words. */
export function modelSource(url, avatarUrl, t) {
  if (!url) return '';
  if (url === avatarUrl) return t('dlgSameAsFirst');
  if (isDefaultModel(url)) return t('dlgDefaultModel');
  if (url.startsWith('blob:') || /cloudinary|\/uploads\//.test(url)) return t('dlgSourceUploaded');
  return t('dlgSourceAddress');
}
