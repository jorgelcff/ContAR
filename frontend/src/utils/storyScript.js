import { blankOption, freshNodeId } from './interactionDraft';
import { dialogueForSave, newSecond } from './dialogueDraft';
import { FACING_DEG, GAP } from './dialoguePlacement';
import { stageForSave } from './stageSet';

/**
 * A script the author accepted, as scenes and links of an ordinary story
 * (backend/utils/storyScript.js proposes it). From here on nothing knows it
 * came from a model: every scene and link is changed in the editor as any other.
 */

/** The scenes in story order: the opening, one per answer, the ending. */
export const scenesOf = (script) => [script.opening, ...script.answers.map((a) => a.scene), script.ending];

/**
 * What is said in a scene, in order, and by whom: its lines where two are on
 * stage, its one text otherwise. A line the author emptied is not said.
 */
export const linesOf = (scene) => (scene.lines || [{ speaker: 0, text: scene.text }])
  .map((l) => ({ ...l, text: l.text.trim() })).filter((l) => l.text);

/** Ready to become a story: nothing the player needs is blank. */
export const isWhole = (script) => Boolean(script.question.trim())
  && script.answers.length >= 2 && script.answers.every((a) => a.label.trim())
  && scenesOf(script).every((s) => linesOf(s).length > 0);

/**
 * What a change asked of the AI touched, field by field, so the author rereads
 * only that: the model is told to leave the rest alone, and may not.
 * An answer is known by its words or its scene, for one may have been taken out.
 */
export function changedParts(before, after) {
  const changed = ['opening', 'ending'].filter((key) => before[key].text !== after[key].text);
  if (before.question !== after.question) changed.push('question');
  after.answers.forEach((a, k) => {
    const old = before.answers.find((b) => b.label === a.label || b.scene.text === a.scene.text);
    if (old?.label !== a.label) changed.push(`label${k}`);
    if (old?.scene.text !== a.scene.text) changed.push(`scene${k}`);
  });
  return changed;
}

/**
 * What one scene saves: the character standing still, saying its words. A
 * template's scene brings how it looks too (`stage`, utils/storyTemplates.js).
 * One with lines has a second character, turned to the first (`other`), and a
 * recording for each line (`recordings`, in the order of linesOf).
 */
export const sceneToSave = (scene, { modelUrl, language, voice, other, recordings = [] }) => {
  const said = linesOf(scene);
  const two = scene.lines && other ? talk(scene, said, { language, voice, other, recordings }) : null;
  const recording = (!two && recordings[0]) || {};
  return {
    metadata: { title: scene.title.trim() || (said[0]?.text || '').slice(0, 40), theme: '' },
    content: {
      avatar: {
        modelUrl, posePreset: scene.stage?.posePreset || 'idle', animSpeed: 1, animLoopOnce: false, vrmaUrl: '',
        ...(scene.stage?.face ? { face: scene.stage.face } : {}),
        // Kept, so that a text changed later is said again by the same voice.
        ...(voice ? { voices: { [language]: voice } } : {}),
        transform: { position: [two ? -GAP / 2 : 0, 0, 0], rotation: [0, two ? (FACING_DEG * Math.PI) / 180 : 0, 0], scale: [1, 1, 1] },
      },
      narrative: {
        text: two ? '' : said.map((l) => l.text).join(' '), language, translations: {}, displayMode: 'bubble', bubbleStyle: { color: '#ffffff', fontSize: 14 },
        audioUrl: recording.audioUrl || '', mouth: recording.mouth || '', sentenceTimeline: recording.sentenceTimeline || [],
      },
      timeline: { duration: 10, blocks: [] },
      ...stageForSave({ place: '', props: [], shot: '', ...scene.stage }),
      ...two,
    },
  };
};

/** The second character and the lines, through what the editor itself saves with. */
function talk(scene, said, { language, voice, other, recordings }) {
  const { avatar2, dialogue } = dialogueForSave({
    second: {
      ...newSecond(other.modelUrl), ...(scene.stage?.otherFace ? { face: scene.stage.otherFace } : {}),
      transform: { ...newSecond().transform, positionX: GAP / 2, rotationY: -FACING_DEG },
    },
    lines: said.map(({ speaker, text, face }, i) => ({ speaker, ...(face ? { face } : {}), line: { [language]: { text, audioUrl: recordings[i]?.audioUrl || '', mouth: recordings[i]?.mouth || '' } } })),
    voices: [{ [language]: voice }, { [language]: other.voice }],
  });
  return { avatar2, dialogue };
}

/**
 * The story's entries: the question after the opening, each answer to its own
 * scene, and all of them on to the ending, never into one another's.
 */
export function entriesOf(script, sceneIds, { language, pictograms = [] }) {
  const nodes = sceneIds.map(() => freshNodeId());
  const ending = nodes.at(-1);
  const words = (text) => ({ [language]: { text: text.trim(), audioUrl: '' } });
  return sceneIds.map((sceneId, i) => ({
    sceneId, nodeId: nodes[i], transitionText: '', durationSeconds: 8, advanceOn: 'narration', markerUrl: '',
    interaction: i === 0
      ? {
        kind: 'choice', prompt: words(script.question), next: '', defaultOption: '',
        options: script.answers.map((a, k) => ({ ...blankOption(words(a.label)), pictogram: pictograms[k] || null, next: nodes[k + 1] })),
      }
      : i < sceneIds.length - 1 ? { kind: 'none', next: ending } : null,
  }));
}
