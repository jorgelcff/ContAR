/**
 * A scene with two characters who speak in turns
 * (docs/historias-interativas.md, section 5):
 *
 *   content.avatar    the first character, as always
 *   content.avatar2   optional, the second: { modelUrl, posePreset, transform, voices }
 *   content.dialogue  optional, the lines in order:
 *                     [{ speaker: 0 | 1, face, line: { pt: { text, audioUrl, mouth, voice }, … } }]
 *                     face is optional: the speaker's, from this line on (./face.js)
 *
 * Like narrative.translations these are free-form in the schema, so this is
 * where they are checked. A scene with neither plays exactly as before: both
 * are left out of the document rather than stored empty.
 */

const { cleanFace } = require('./face');
const { mouthTrack } = require('./mouthTrack');

// Must match NARRATION_LANGUAGES in controllers/sceneController.js.
const LANGUAGES = ['pt', 'en', 'es', 'fr'];
// Two characters on stage at most: the player measured one at ~14 fps on a
// machine with no GPU, and a phone has to draw both at once.
const MAX_CHARACTERS = 2;
const MAX_LINES = 40;
const MAX_LINE_CHARS = 1000;
const MAX_URL = 2000;
const VOICE_RE = /^[A-Za-z0-9:_-]{1,80}$/;

class DialogueError extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}

const isObject = (v) => Boolean(v) && typeof v === 'object' && !Array.isArray(v);
const str = (v, max) => (typeof v === 'string' ? v.slice(0, max) : '');
const url = (v) => {
  const s = str(v, MAX_URL).trim();
  return /^https?:\/\//i.test(s) ? s : '';
};
const voice = (v) => (typeof v === 'string' && VOICE_RE.test(v) ? v : '');
const numbers = (raw, fallback) => {
  const list = Array.isArray(raw) ? raw.slice(0, 3).map(Number) : [];
  return fallback.map((d, i) => (Number.isFinite(list[i]) ? list[i] : d));
};

/** Which voice says this character's lines, per language: { pt: 'pt-BR-…' }. */
function voices(raw) {
  if (!isObject(raw)) return {};
  const out = {};
  for (const lang of LANGUAGES) {
    const v = voice(raw[lang]);
    if (v) out[lang] = v;
  }
  return out;
}

/** The second character, or null when there is none (no model, no character). */
function secondCharacter(raw) {
  if (!isObject(raw)) return null;
  const modelUrl = url(raw.modelUrl);
  if (!modelUrl) return null;
  const t = isObject(raw.transform) ? raw.transform : {};
  const speed = Number(raw.animSpeed);
  return {
    modelUrl,
    posePreset: str(raw.posePreset, 80) || 'idle',
    ...(cleanFace(raw.face) ? { face: raw.face } : {}),
    animSpeed: Number.isFinite(speed) ? Math.min(4, Math.max(0.1, speed)) : 1,
    transform: {
      position: numbers(t.position, [0.6, 0, 0]),
      rotation: numbers(t.rotation, [0, 0, 0]),
      scale: numbers(t.scale, [1, 1, 1]),
    },
    voices: voices(raw.voices),
  };
}

/** One line's words in each language it has; a language with neither text nor audio is not there. */
function lineWords(raw) {
  if (!isObject(raw)) return {};
  const out = {};
  for (const key of Object.keys(raw)) {
    const lang = String(key).split('-')[0].toLowerCase();
    if (!LANGUAGES.includes(lang) || !isObject(raw[key])) continue;
    const text = str(raw[key].text, MAX_LINE_CHARS);
    const audioUrl = url(raw[key].audioUrl);
    if (!text.trim() && !audioUrl) continue;
    const mouth = audioUrl ? mouthTrack(raw[key].mouth) : '';
    out[lang] = { text, audioUrl, ...(mouth ? { mouth } : {}), voice: voice(raw[key].voice) };
  }
  return out;
}

/**
 * @returns {{ avatar2: object|null, dialogue: Array }} what to store
 * @throws {DialogueError} for a scene the player could not play as sent:
 *   a third character, a line for a character who is not there, too many lines.
 */
function sanitizeDialogue(content) {
  if (!isObject(content)) return { avatar2: null, dialogue: [] };
  if (content.avatar3 !== undefined || (Array.isArray(content.characters) && content.characters.length > MAX_CHARACTERS)) {
    throw new DialogueError('tooManyCharacters', `A scene has at most ${MAX_CHARACTERS} characters`);
  }
  const avatar2 = secondCharacter(content.avatar2);
  const raw = content.dialogue;
  if (raw === undefined || raw === null) return { avatar2, dialogue: [] };
  if (!Array.isArray(raw)) throw new DialogueError('badDialogue', 'dialogue must be a list of lines');
  if (raw.length > MAX_LINES) throw new DialogueError('tooManyLines', `A scene has at most ${MAX_LINES} lines`);

  const dialogue = [];
  for (const entry of raw) {
    if (!isObject(entry)) continue;
    const speaker = entry.speaker;
    if (speaker !== 0 && speaker !== 1) {
      throw new DialogueError('badSpeaker', `A line is said by character 0 or 1, not ${JSON.stringify(speaker)}`);
    }
    if (speaker === 1 && !avatar2) {
      throw new DialogueError('noSecondCharacter', 'A line for the second character needs a second character');
    }
    const line = lineWords(entry.line);
    // A line in no language says nothing: an empty row the editor opened.
    if (Object.keys(line).length) dialogue.push({ speaker, ...(cleanFace(entry.face) ? { face: entry.face } : {}), line });
  }
  return { avatar2, dialogue };
}

/** Every audio URL the lines use, for the narration-file housekeeping. */
function dialogueAudio(content) {
  const out = [];
  for (const entry of Array.isArray(content?.dialogue) ? content.dialogue : []) {
    for (const words of Object.values(isObject(entry?.line) ? entry.line : {})) {
      if (words?.audioUrl) out.push(words.audioUrl);
    }
  }
  return out;
}

/** Whether this server plays dialogue; DIALOGUE_ENABLED=false turns it off. */
const dialogueEnabled = () => process.env.DIALOGUE_ENABLED !== 'false';

module.exports = {
  LANGUAGES, MAX_CHARACTERS, MAX_LINES, DialogueError, sanitizeDialogue, dialogueAudio, dialogueEnabled,
  sanitizeVoices: voices,
};
