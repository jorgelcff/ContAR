/**
 * What to call a scene its author did not name. The list used to show a piece
 * of its id ("87b5162a") or the English text the server fills in, and with
 * five scenes nobody could tell which was which. Its first words can.
 */
const DEFAULT_TITLES = new Set(['untitled scene', 'untitled', 'sem título', 'sem titulo']);
const WORDS = 6;

/** The title the author gave, or ''. */
export const givenTitle = (title) => {
  const raw = String(title || '').trim();
  return DEFAULT_TITLES.has(raw.toLowerCase()) ? '' : raw;
};

/** The title, or how the speech begins, or '' for a scene with neither. */
export function sceneLabel(title, speech = '') {
  const given = givenTitle(title);
  if (given) return given;
  const words = String(speech || '').trim().split(/\s+/).filter(Boolean);
  return words.length > WORDS ? `${words.slice(0, WORDS).join(' ')}…` : words.join(' ');
}

/** With its place in the story: "2. O recreio", or "Cena 2" when nothing is known. */
export const numberedLabel = (label, i, t) => (givenTitle(label) ? `${i + 1}. ${label}` : t('choicesScene', { number: i + 1 }));
