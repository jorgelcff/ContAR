import { TEXTS } from './storyTemplateTexts';

/**
 * Stories ready to be used as a model: an author opens one, changes what it
 * says and who tells it, and it becomes an ordinary story. Written by us and
 * read by no specialist yet, which the screen says (docs/registro-de-pesquisa.md).
 *
 * Told by the one who lives it, unlike the AI's scripts: the face and the voice
 * on stage are then that person's, not a narrator looking worried for someone.
 *
 * What the scenes of the answers look like is the same for all of them. A smile
 * after one answer and a frown after another would say which one was right.
 */
const STAGE = {
  opening: { shot: '' },
  answer: { face: 'neutral', shot: 'waist' },
  ending: { face: 'warmth', shot: '' },
};
const at = (id, x, z) => ({ id, x, z });

export const TEMPLATES = [
  { id: 'join', character: 'child-pink-top', place: 'playground', face: 'warmth', props: [at('ball', -0.75, 0.15)] },
  { id: 'noise', character: 'child-blue-sweater', place: 'classroom', face: 'worry', props: [at('backpack', 0.75, 0.15)] },
  { id: 'return', character: 'child-green-dress', place: 'classroom', face: 'neutral', props: [at('table', 0.75, 0.15), at('books', 0.75, 0.15)] },
  { id: 'decline', character: 'child-orange-tshirt', place: 'home', face: 'neutral', props: [at('blocks', -0.75, 0.15)] },
  // Two adults: autism does not end with childhood, and neither do these moments.
  { id: 'help', character: 'gray-polo', place: 'cafeteria', face: 'neutral', props: [at('table', 0.75, 0.15), at('lunch', 0.75, 0.15)] },
  // The one answer that is a gesture shows it; every other scene stands and talks.
  { id: 'greet', character: 'gray-tshirt', place: 'clinic', face: 'neutral', props: [], poses: { 1: 'wave' } },
];

/** What the list shows of a template. */
export const about = (id, language) => {
  const { name, practises } = (TEXTS[language] || TEXTS.pt)[id];
  return { name, practises };
};

/** A template as the script the review edits, each scene with how it looks (utils/storyScript.js). */
export function templateScript(id, language) {
  const { character: _who, place, props, face, poses = {} } = TEMPLATES.find((m) => m.id === id);
  const words = (TEXTS[language] || TEXTS.pt)[id];
  const scene = ([title, text], look) => ({ title, text, stage: { place, props, posePreset: 'idle', ...look } });
  return {
    opening: scene(words.opening, { ...STAGE.opening, face }),
    question: words.question,
    answers: words.answers.map(([label, picture, title, text], k) => ({
      label, picture, scene: scene([title, text], { ...STAGE.answer, ...(poses[k] ? { posePreset: poses[k] } : {}) }),
    })),
    ending: scene(words.ending, STAGE.ending),
  };
}
