import { faceOf } from './faceMood';
import { baseLanguage } from './narration';

/**
 * Two characters who speak in turns (docs/historias-interativas.md, section 5).
 *
 * A scene's `dialogue`, when it has one, takes the place of its narration: the
 * lines play one at a time, each in its speaker's voice, and the next begins a
 * short pause after the last one ends. The rule of utils/narration.js holds
 * per line: a language is never half-applied, and a line never borrows the
 * words or the recording of another language.
 */

export const LANGUAGES = ['pt', 'en', 'es', 'fr'];

/** The pause between one line and the next, longer in calm mode. */
export const turnGapMs = (calm) => (calm ? 1000 : 400);

const usable = (words) => Boolean(String(words?.text || '').trim() || String(words?.audioUrl || '').trim());

const rawLines = (content) => (Array.isArray(content?.dialogue) ? content.dialogue : [])
  .filter((entry) => entry && (entry.speaker === 0 || entry.speaker === 1) && entry.line && typeof entry.line === 'object');

/** Whether the scene speaks in lines rather than one narration. */
export const hasDialogue = (content) => rawLines(content).length > 0;

/**
 * Every language the whole conversation can be heard or read in: one where
 * every line has words or a recording of its own. A language some lines lack
 * would leave holes in the middle of it, so it is not offered.
 */
export function dialogueLanguages(content) {
  const lines = rawLines(content);
  if (!lines.length) return [];
  const original = baseLanguage(content?.narrative?.language);
  const all = LANGUAGES.filter((lang) => lines.every((entry) => usable(entry.line[lang])));
  return original && all.includes(original) ? [original, ...all.filter((l) => l !== original)] : all;
}

/**
 * The lines in one language, in order: [{ speaker, face, text, audioUrl, mouth, voice }],
 * and which language that turned out to be. A visitor whose language the
 * conversation lacks hears the first one it has, and is told (isFallback).
 *
 * @param {boolean} [twoOnStage]  false when this server plays dialogue off
 *   (DIALOGUE_ENABLED=false) or the scene has no second character: the first
 *   character then says every line.
 */
export function dialogueLines(content, language, { twoOnStage = true } = {}) {
  const lines = rawLines(content);
  const offered = dialogueLanguages(content);
  if (!lines.length || !offered.length) return { lines: [], language: '', isFallback: false };
  const wanted = baseLanguage(language);
  const chosen = offered.includes(wanted) ? wanted : offered[0];
  const second = twoOnStage && Boolean(content?.avatar2?.modelUrl);
  return {
    language: chosen,
    isFallback: Boolean(wanted) && chosen !== wanted,
    lines: lines.map((entry) => {
      const words = entry.line[chosen];
      return {
        speaker: second ? entry.speaker : 0,
        face: faceOf(entry),
        text: String(words?.text || ''),
        audioUrl: String(words?.audioUrl || ''),
        mouth: String(words?.mouth || ''),
        voice: String(words?.voice || ''),
      };
    }),
  };
}

/**
 * The faces the lines have put on the two characters by this turn, each '' for
 * the one the scene gives it. A line's face stays on whoever said it until
 * their next line: a character who has just said they are sad would otherwise
 * go blank the moment the other one answers.
 */
export function facesAt(lines, turn) {
  return [0, 1].map((who) => lines.slice(0, turn + 1).filter((l) => l.speaker === who).pop()?.face || '');
}

/** The second character to put on stage, or null. */
export function secondCharacter(content, { enabled = true } = {}) {
  const raw = content?.avatar2;
  return enabled && raw?.modelUrl && hasDialogue(content) ? raw : null;
}

/** Position, rotation in degrees and scale, as the 3D views take a transform. */
export function stagedTransform(raw, fallbackX = 0.6) {
  const t = raw?.transform || {};
  const pos = Array.isArray(t.position) ? t.position : [fallbackX, 0, 0];
  const rot = Array.isArray(t.rotation) ? t.rotation : [0, 0, 0];
  const scale = Array.isArray(t.scale) ? t.scale : [1, 1, 1];
  return {
    positionX: Number(pos[0]) || 0,
    positionY: Number(pos[1]) || 0,
    positionZ: Number(pos[2]) || 0,
    rotationX: ((Number(rot[0]) || 0) * 180) / Math.PI,
    rotationY: ((Number(rot[1]) || 0) * 180) / Math.PI,
    rotationZ: ((Number(rot[2]) || 0) * 180) / Math.PI,
    scale: Number(scale[0]) || 1,
  };
}

/**
 * Yaw, in radians, that turns a head at `from` toward `to`, relative to where
 * the body faces (`facing`, radians; 0 is +Z, toward the default camera),
 * kept within ±limit so a listener turns its head and not its whole body.
 */
export function headTurnToward(from, to, facing = 0, limit = (35 * Math.PI) / 180) {
  const dx = (to?.x ?? 0) - (from?.x ?? 0);
  const dz = (to?.z ?? 0) - (from?.z ?? 0);
  if (Math.hypot(dx, dz) < 1e-6) return 0;
  let delta = Math.atan2(dx, dz) - facing;
  while (delta > Math.PI) delta -= 2 * Math.PI;
  while (delta < -Math.PI) delta += 2 * Math.PI;
  return Math.max(-limit, Math.min(limit, delta));
}
