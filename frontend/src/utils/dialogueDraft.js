import { newId } from './newId';
import { faceOf } from './faceMood';
import { LANGUAGES } from './dialogue';

// The editor's working copy of a dialogue (docs/historias-interativas.md,
// section 5), and the shape the server stores (backend/utils/dialogue.js).
//
//   second: { modelUrl, posePreset, transform: { positionX, …, rotationY (degrees), scale } } | null
//   lines:  [{ id, speaker: 0 | 1, face?, line: { [language]: { text, audioUrl, mouth } } }]
//   voices: [{ [language]: voiceId }, { [language]: voiceId }]  (one per character)

export const MAX_LINES = 40;

/** Where a new second character stands: to the first one's right, facing out. */
export const SECOND_DEFAULT_TRANSFORM = Object.freeze({
  positionX: 0.6, positionY: 0, positionZ: 0, rotationX: 0, rotationY: 0, rotationZ: 0, scale: 1,
});

const toRad = (deg) => ((Number(deg) || 0) * Math.PI) / 180;
const toDeg = (rad) => ((Number(rad) || 0) * 180) / Math.PI;
const str = (v) => (typeof v === 'string' ? v : '');

export function newSecond(modelUrl = '') {
  return { modelUrl, posePreset: 'idle', transform: { ...SECOND_DEFAULT_TRANSFORM } };
}

export function emptyLine(speaker = 0) {
  return { id: newId(), speaker: speaker === 1 ? 1 : 0, line: {} };
}

/**
 * Text or audio of a line in a language changes. New words make the old
 * recording wrong — it would say something else — so it goes with them.
 */
export function editLine(lines, id, language, patch) {
  return lines.map((l) => {
    if (l.id !== id) return l;
    const was = l.line[language] || { text: '', audioUrl: '' };
    const next = { ...was, ...patch };
    if ('text' in patch && patch.text !== was.text && !('audioUrl' in patch)) next.audioUrl = '';
    // When each sound is said belongs to one recording: it leaves with it.
    if (next.audioUrl !== was.audioUrl && !('mouth' in patch)) next.mouth = '';
    return { ...l, line: { ...l.line, [language]: next } };
  });
}

export function moveLine(lines, id, by) {
  const from = lines.findIndex((l) => l.id === id);
  const to = from + by;
  if (from < 0 || to < 0 || to >= lines.length) return lines;
  const next = [...lines];
  const [moved] = next.splice(from, 1);
  next.splice(to, 0, moved);
  return next;
}

/**
 * The second character as the 3D views and the server take it; null without a
 * model. A blob URL is kept here, for the editor's own preview of a model still
 * uploading.
 */
export function storedSecond(second) {
  const url = str(second?.modelUrl).trim();
  if (!url) return null;
  const t = second.transform || {};
  return {
    modelUrl: url,
    posePreset: second.posePreset || 'idle',
    ...(second.face ? { face: second.face } : {}),
    transform: {
      position: [t.positionX ?? 0.6, t.positionY ?? 0, t.positionZ ?? 0],
      rotation: [toRad(t.rotationX), toRad(t.rotationY), toRad(t.rotationZ)],
      scale: Array(3).fill(Number(t.scale) || 1),
    },
  };
}

/** What the server stores: content.avatar2, content.dialogue and each character's voices. */
export function dialogueForSave({ second, lines, voices }) {
  const staged = storedSecond(second);
  // A blob URL dies with the page, and the server only takes http(s).
  const avatar2 = staged && /^https?:\/\//i.test(staged.modelUrl)
    ? { ...staged, voices: cleanVoices(voices?.[1]) }
    : null;
  const dialogue = [];
  for (const l of lines || []) {
    const line = {};
    for (const language of LANGUAGES) {
      const words = l.line?.[language];
      const text = str(words?.text);
      const audioUrl = str(words?.audioUrl);
      if (!text.trim() && !audioUrl.trim()) continue;
      const voice = voices?.[avatar2 ? l.speaker : 0]?.[language];
      const mouth = audioUrl ? str(words?.mouth) : '';
      line[language] = { text, audioUrl, ...(mouth ? { mouth } : {}), ...(voice ? { voice } : {}) };
    }
    if (!Object.keys(line).length) continue;
    // Without a second character every line is the first one's: the server
    // refuses speaker 1 then, and a save must not fail over it.
    dialogue.push({ speaker: avatar2 ? l.speaker : 0, ...(faceOf(l) ? { face: l.face } : {}), line });
  }
  return { avatar2, dialogue: dialogue.slice(0, MAX_LINES), firstVoices: cleanVoices(voices?.[0]) };
}

function cleanVoices(raw) {
  const out = {};
  for (const language of LANGUAGES) {
    if (typeof raw?.[language] === 'string' && raw[language]) out[language] = raw[language];
  }
  return out;
}

/** The working copy, from a scene as the server sends it. */
export function dialogueFromContent(content) {
  const raw = content?.avatar2;
  const t = raw?.transform || {};
  const second = raw?.modelUrl
    ? {
      modelUrl: raw.modelUrl,
      posePreset: raw.posePreset || 'idle',
      ...(faceOf(raw) ? { face: faceOf(raw) } : {}),
      transform: {
        positionX: t.position?.[0] ?? 0.6,
        positionY: t.position?.[1] ?? 0,
        positionZ: t.position?.[2] ?? 0,
        rotationX: toDeg(t.rotation?.[0]),
        rotationY: toDeg(t.rotation?.[1]),
        rotationZ: toDeg(t.rotation?.[2]),
        scale: t.scale?.[0] ?? 1,
      },
    }
    : null;
  const lines = (Array.isArray(content?.dialogue) ? content.dialogue : []).map((l) => {
    const line = {};
    for (const language of LANGUAGES) {
      const words = l?.line?.[language];
      if (words) line[language] = { text: str(words.text), audioUrl: str(words.audioUrl), mouth: str(words.mouth) };
    }
    return { id: newId(), speaker: l?.speaker === 1 ? 1 : 0, ...(faceOf(l) ? { face: l.face } : {}), line };
  });
  return { second, lines, voices: [cleanVoices(content?.avatar?.voices), cleanVoices(raw?.voices)] };
}

/** Lines in a language with words and no recording yet, with the voice to say them. */
export function missingLineAudio(lines, language, voices, fallbackVoice) {
  return (lines || []).flatMap((l) => {
    const words = l.line?.[language];
    const text = str(words?.text).trim();
    if (!text || words?.audioUrl) return [];
    return [{ id: l.id, language, text, voice: voices?.[l.speaker]?.[language] || fallbackVoice }];
  });
}

/** The recordings made, put on their lines, if the words are still the ones they say. */
export function withLineAudio(lines, made) {
  return lines.map((l) => {
    const mine = made.filter((m) => m.id === l.id && m.url);
    if (!mine.length) return l;
    const line = { ...l.line };
    for (const m of mine) {
      if (str(line[m.language]?.text).trim() === m.text) line[m.language] = { ...line[m.language], audioUrl: m.url, mouth: str(m.mouth) };
    }
    return { ...l, line };
  });
}
