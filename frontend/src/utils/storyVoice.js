import { missingAudio } from './interactionDraft';
import { canonicalModelUrl } from './modelUrl';
import { baseLanguage } from './narration';

/**
 * One voice for a character in a whole story: each scene had to be opened, its
 * voice picked and its speech made again, and the question kept the old voice
 * unless its words changed. What is worked out here is what has to be said again.
 */

/** Where in a scene this character stands: 0, 1, or -1. `speaker` wins when both are the same. */
export function placeOf(content, model, speaker = 0) {
  const wanted = canonicalModelUrl(model);
  const here = [content?.avatar?.modelUrl, content?.avatar2?.modelUrl].map(canonicalModelUrl);
  if (!wanted) return -1;
  return here[speaker] === wanted ? speaker : here.indexOf(wanted);
}

// The voice service gives the time of each sound with a recording; an author's own
// voice, or a file they sent, comes without. Theirs is never replaced.
const isTheirs = (words) => Boolean(words?.audioUrl) && !words.mouth;
const authored = (content) => baseLanguage(content?.narrative?.language) || 'pt';
const narrationIn = (content, language) => (authored(content) === language ? content?.narrative : content?.narrative?.translations?.[language]);
const isTalk = (content) => Array.isArray(content?.dialogue) && content.dialogue.length > 0;

/** What the character says in a scene, in a language: { say: [{ at, text }], theirs: how many are left as they are }. */
export function sayings(content, place, language) {
  const words = isTalk(content)
    ? content.dialogue.map((l, at) => (l.speaker === place ? { at, ...l.line?.[language] } : null))
    // One narrator, who is always the first.
    : [place === 0 ? { at: 'narration', ...narrationIn(content, language) } : null];
  const mine = words.filter((w) => w?.text?.trim());
  return { say: mine.filter((w) => !isTheirs(w)).map(({ at, text }) => ({ at, text: text.trim() })), theirs: mine.filter(isTheirs).length };
}

/** The scene with that voice and those recordings ({ at, audioUrl, mouth, sentenceTimeline }). */
export function revoiced(content, { place, language, voice, made }) {
  const next = structuredClone(content);
  const who = place === 1 ? next.avatar2 : next.avatar;
  who.voices = { ...who.voices, [language]: voice };
  for (const { at, audioUrl, mouth, sentenceTimeline } of made) {
    if (at === 'narration') {
      Object.assign(narrationIn(next, language), { audioUrl, mouth }, authored(next) === language ? { sentenceTimeline } : {});
    } else Object.assign(next.dialogue[at].line[language], { audioUrl, mouth, voice });
  }
  return next;
}

/** The words of the questions of these scenes, in a language, whoever said them before. */
export function cuesOf(entries, sceneIds, language) {
  const silent = entries.map((e) => {
    if (!sceneIds.includes(e.sceneId) || !e.interaction) return { ...e, interaction: null };
    const hush = (words) => (words?.[language] ? { [language]: { ...words[language], audioUrl: '' } } : {});
    return { ...e, interaction: { ...e.interaction, prompt: hush(e.interaction.prompt), options: (e.interaction.options || []).map((o) => ({ ...o, label: hush(o.label) })) } };
  });
  return missingAudio(silent);
}
