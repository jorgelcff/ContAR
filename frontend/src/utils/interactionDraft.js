import { newId } from './newId';
import { END } from './storyGraph';
import { RULES } from './interactionRules';

/**
 * The author's side of a question (docs/historias-interativas.md, section 5):
 * what the editor builds and sends, and the server checks again.
 */

export const LANGUAGES = ['pt', 'en', 'es', 'fr'];

/** In the server's shape (/^[a-z0-9]{4,12}$/): links can point at a scene before it is ever saved. */
export const freshNodeId = () => newId().replace(/-/g, '').slice(0, 8);

/** Every entry with its own id, so a link made now still points at it after a save or a move. */
export function withNodeIds(entries) {
  const seen = new Set();
  let changed = false;
  const out = entries.map((entry) => {
    let nodeId = /^[a-z0-9]{4,12}$/.test(entry?.nodeId || '') ? entry.nodeId : '';
    if (!nodeId || seen.has(nodeId)) {
      do nodeId = freshNodeId(); while (seen.has(nodeId));
      changed = true;
    }
    seen.add(nodeId);
    return nodeId === entry.nodeId ? entry : { ...entry, nodeId };
  });
  return changed ? out : entries;
}

const YES_NO = {
  yes: { pt: 'Sim', en: 'Yes', es: 'Sí', fr: 'Oui' },
  no: { pt: 'Não', en: 'No', es: 'No', fr: 'Non' },
};
/**
 * ARASAAC's own "yes" (a green tick) and "no" (a red cross), the first answer
 * its search gives for sim/não, yes/no, sí/no and oui/non (checked on
 * 2026-12-23). The same picture in every language, so yes or no needs no
 * search: the author only says where each answer leads.
 */
export const YES_NO_PICTOGRAMS = ['5584', '5526'];

const labelOf = (words) => Object.fromEntries(LANGUAGES.map((l) => [l, { text: words[l], audioUrl: '' }]));

export const blankOption = (label = {}) => ({ optionId: freshNodeId(), label, pictogram: null, next: '' });

/** The interaction of another kind, keeping what still fits: the question, the options, their links. */
export function changeKind(interaction, kind) {
  const was = interaction || {};
  const base = { kind, prompt: was.prompt || {}, next: '', options: [], defaultOption: '' };
  if (kind === 'none' || kind === 'tap') return { ...base, next: was.next || '' };
  if (kind === 'yesno') {
    const kept = was.options || [];
    return {
      ...base,
      options: [
        { ...(kept[0] || blankOption()), label: labelOf(YES_NO.yes) },
        { ...(kept[1] || blankOption()), label: labelOf(YES_NO.no) },
      ],
    };
  }
  const options = (was.options || []).slice(0, RULES.maxOptions);
  while (options.length < RULES.minOptions) options.push(blankOption());
  return { ...base, options, defaultOption: options.some((o) => o.optionId === was.defaultOption) ? was.defaultOption : '' };
}

/** New words in one language. Changed words lose their recording, which said the old ones. */
export function setWords(words, language, text) {
  const was = words?.[language] || { text: '', audioUrl: '' };
  if (was.text === text) return words || {};
  return { ...(words || {}), [language]: { text, audioUrl: '' } };
}

/** What is sent: nothing at all for a scene that just goes on to the next. */
export function forSave(interaction) {
  if (!interaction) return null;
  if (interaction.kind === 'none' && !interaction.next) return null;
  return interaction;
}

/** Where a link points, for a select: '' next in order, 'end', or a node id. */
export const TARGET_NEXT = '';
export const TARGET_END = END;

/**
 * Words that have no recording yet, for the save to ask the voice for:
 * [{ entry, option (index or -1 for the question), language, text }].
 */
export function missingAudio(entries) {
  const out = [];
  entries.forEach((entry, i) => {
    const it = entry?.interaction;
    if (!it || it.kind === 'none') return;
    const add = (words, option) => LANGUAGES.forEach((language) => {
      const w = words?.[language];
      if (w?.text?.trim() && !w.audioUrl) out.push({ entry: i, option, language, text: w.text.trim() });
    });
    add(it.prompt, -1);
    (it.options || []).forEach((o, k) => add(o.label, k));
  });
  return out;
}

/** The recordings made, put where they belong; the text they said must still be there. */
export function withAudio(entries, made) {
  return entries.map((entry, i) => {
    const mine = made.filter((m) => m.entry === i && m.url);
    if (!mine.length) return entry;
    const it = structuredClone(entry.interaction);
    for (const m of mine) {
      const words = m.option < 0 ? it.prompt : it.options[m.option]?.label;
      if (words?.[m.language]?.text?.trim() === m.text) words[m.language].audioUrl = m.url;
    }
    return { ...entry, interaction: it };
  });
}

/** A scene's name in the editor: its number and title. */
export function sceneName(entries, titles, i) {
  const raw = String(titles?.[entries[i]?.sceneId] || '').trim();
  return `${i + 1}. ${raw || entries[i]?.sceneId?.slice(0, 8) || ''}`;
}

/** One line on a scene's card: what happens at its end. */
export function questionSummary(interaction) {
  const kind = interaction?.kind || 'none';
  if (kind === 'choice') return { key: 'qSummaryChoice', count: interaction.options?.length || 0 };
  if (kind === 'yesno') return { key: 'qSummaryYesNo' };
  if (kind === 'tap') return { key: 'qSummaryTap' };
  if (interaction?.next === END) return { key: 'qSummaryEnds' };
  if (interaction?.next) return { key: 'qSummaryJumps' };
  return { key: 'qSummaryNone' };
}
