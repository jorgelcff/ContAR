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
/**
 * Who the story happens with, where it happens between two people: said by one
 * voice alone, "my cousin asks me" was a report of a conversation, not one.
 * Its face is the same in every scene, for the same reason as above.
 */
const withOther = (character) => ({ other: character, otherFace: 'neutral' });
/**
 * The face of who tells a conversation, by line of the opening: glad to say
 * hello, and worried where something is needed and not there. Only before the
 * question. Turning an invitation down and being spoken to are no trouble, so
 * nothing on the face says they are.
 */
const HELLO = { 0: 'warmth', 2: 'neutral' };
const IN_NEED = { 0: 'warmth', 2: 'worry' };
const at = (id, x, z) => ({ id, x, z });

/**
 * `pictures`: the ARASAAC pictogram of each answer, by number, each one looked at
 * (2026-12-28). The first a search finds was often wrong, and another in each
 * language: a sea wave for "wave", riding for "blocos de montar".
 */
export const TEMPLATES = [
  { id: 'join', character: 'child-pink-top', place: 'playground', face: 'warmth', props: [at('ball', -0.75, 0.15)], pictures: [9840, 6564, 23392] },
  { id: 'noise', character: 'child-blue-sweater', place: 'classroom', face: 'worry', props: [at('backpack', 0.75, 0.15)], pictures: [6517, 37857, 16643] },
  { id: 'return', character: 'child-green-dress', place: 'classroom', face: 'neutral', props: [at('table', 1.2, -0.3), at('books', 1.2, -0.3)], ...withOther('child-blue-sweater'), felt: IN_NEED, pictures: [40022, 36914, 6555] },
  // For "no" there is a red cross or a sad face: either would call this answer the wrong one.
  { id: 'decline', character: 'child-orange-tshirt', place: 'home', face: 'neutral', props: [at('blocks', -1.1, 0.15)], ...withOther('child-pink-top'), felt: HELLO, pictures: [6517, 4935, 32488] },
  // Two adults: autism does not end with childhood, and neither do these moments.
  { id: 'help', character: 'gray-polo', place: 'cafeteria', face: 'neutral', props: [at('table', 1.2, -0.3), at('lunch', 1.2, -0.3)], ...withOther('blue-shirt'), felt: IN_NEED, pictures: [32648, 7020, 4610] },
  // The one answer that is a gesture shows it; every other scene stands and talks.
  { id: 'greet', character: 'gray-tshirt', place: 'clinic', face: 'neutral', props: [], ...withOther('white-coat-tie'), felt: HELLO, pictures: [38568, 6522, 6071], poses: { 1: 'wave' } },
  { id: 'turn', character: 'child-blue-sweater', place: 'playground', face: 'neutral', props: [at('ball', 1.1, 0.15)], ...withOther('child-green-dress'), felt: HELLO, pictures: [7217, 31892, 25083] },
  { id: 'change', character: 'child-pink-top', place: 'home', face: 'neutral', props: [], ...withOther('blue-shirt'), felt: IN_NEED, pictures: [7217, 6517, 5988] },
  { id: 'unclear', character: 'red-sweater', place: 'cafeteria', face: 'neutral', props: [at('table', 1.2, -0.3)], ...withOther('floral-shirt'), felt: IN_NEED, pictures: [36398, 16823, 2380] },
];

/** What the list shows of a template. */
export const about = (id, language) => {
  const { name, practises } = (TEXTS[language] || TEXTS.pt)[id];
  return { name, practises };
};

/** A template as the script the review edits, each scene with how it looks (utils/storyScript.js). */
export function templateScript(id, language) {
  const { place, props, face, pictures, otherFace, felt = {}, poses = {} } = TEMPLATES.find((m) => m.id === id);
  const words = (TEXTS[language] || TEXTS.pt)[id];
  const scene = ([title, said], look, faces = {}) => {
    const stage = { place, props, posePreset: 'idle', ...look };
    if (typeof said === 'string') return { title, text: said, stage };
    return { title, lines: said.map((l, i) => (l.other ? { speaker: 1, text: l.other } : { speaker: 0, text: l, ...(faces[i] ? { face: faces[i] } : {}) })), stage: { ...stage, otherFace } };
  };
  return {
    opening: scene(words.opening, { ...STAGE.opening, face }, felt),
    question: words.question,
    answers: words.answers.map(([label, picture, title, text], k) => ({
      label, picture, ref: String(pictures[k]), scene: scene([title, text], { ...STAGE.answer, ...(poses[k] ? { posePreset: poses[k] } : {}) }),
    })),
    ending: scene(words.ending, STAGE.ending),
  };
}
