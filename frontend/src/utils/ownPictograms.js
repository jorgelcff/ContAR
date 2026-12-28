/**
 * "Yes" and "no" drawn for ContAR (public/pictograms): one same calm face, that
 * nods or shakes. ARASAAC's are a green tick and a red cross, which read as
 * right and wrong, or a smiling head and a sad one; and "no" is an answer as
 * good as "yes" (docs/historias-interativas.md, 3.3).
 */
const PREFIX = 'contar:';
const NAMES = { yes: ['sim', 'yes', 'si', 'oui'], no: ['nao', 'no', 'non'] };

const urlOf = (id) => `${window.location.origin}/pictograms/${id}.svg`;
const bare = (words) => words.toLowerCase().normalize('NFD').replace(/[^a-z ]/g, '').trim().replace(/^(dizer|say|decir|dire) (que )?/, '');

export const isOwn = (ref) => String(ref).startsWith(PREFIX);

/** What an option keeps of one: a picture that asks for no credit. */
export const ownPictogram = (ref) => ({ source: 'upload', ref: '', url: urlOf(ref.replace(PREFIX, '')), license: '', credit: '' });

/** In the order of the options of a yes-or-no question. */
export const YES_NO = [`${PREFIX}yes`, `${PREFIX}no`];

/** The one that says these words, as a search result; none for any others. */
export function ownFor(words) {
  const id = Object.keys(NAMES).find((k) => NAMES[k].includes(bare(String(words || ''))));
  return id ? [{ ref: `${PREFIX}${id}`, keyword: words.trim(), preview: urlOf(id) }] : [];
}
