/**
 * Which sound is being said at each moment of a recording.
 *
 * A cue is { start, end, value }, seconds and one of the letters of
 * utils/mouthShapes.js ('X' is silence). They come from two places:
 *
 *   measured   Azure says when each sound is said. Stored beside the audio as
 *              a short text (packCues), or the player would only have the words.
 *   estimated  from the words alone, for a recording made before that, a file
 *              someone uploaded or the browser's own voice. The order of the
 *              sounds is right; the moment of each is a guess.
 */

/** Longest text the server takes (backend/utils/mouthTrack.js, which must match). */
export const MAX_TRACK = 20000;
const TRACK_RE = /^(?:[A-HX]\d{1,4})*$/;

/**
 * Cues as a text: each sound and how long it lasts, in hundredths of a second
 * ("X12B7A14"). About 3 characters a sound, against 45 as JSON: a dialogue has
 * up to 40 lines in 4 languages, all of them in the scene a phone downloads.
 */
export function packCues(cues) {
  let out = '';
  let at = 0;
  const put = (value, until) => {
    // Rounded from the start of the recording, so the error never adds up.
    let length = Math.round(until * 100) - at;
    if (length <= 0) return;
    at += length;
    for (; length > 9999; length -= 9999) out += `${value}9999`;
    out += `${value}${length}`;
  };
  for (const cue of cues || []) {
    const value = String(cue.value).toUpperCase();
    put('X', cue.start);
    put(/^[A-H]$/.test(value) ? value : 'X', cue.end);
  }
  return out.length <= MAX_TRACK ? out : '';
}

/** The cues of a stored text; empty for none, or for one that is not a track. */
export function unpackCues(track) {
  if (typeof track !== 'string' || !track || !TRACK_RE.test(track)) return [];
  const cues = [];
  let at = 0;
  for (const [, value, length] of track.matchAll(/([A-HX])(\d+)/g)) {
    const end = at + Number(length);
    cues.push({ start: at / 100, end: end / 100, value, measured: true });
    at = end;
  }
  return cues;
}

/** Marks cues that say when each sound really is, so nothing stretches them. */
export const measuredCues = (cues) => (Array.isArray(cues) ? cues.map((c) => ({ ...c, measured: true })) : []);

/**
 * Stretches estimated cues over the recording's length. Measured ones stay:
 * Azure's recordings end in a silence after the last sound, and stretching the
 * cues over it left every sound later than the voice.
 */
export function fitCues(cues, durationSec) {
  if (!Array.isArray(cues) || cues.length === 0) return [];
  const duration = Number(durationSec);
  if (cues[0].measured || !Number.isFinite(duration) || duration <= 0) return cues;
  const lastEnd = Number(cues[cues.length - 1]?.end || 0);
  if (!Number.isFinite(lastEnd) || lastEnd <= 0) return cues;
  // Skip tiny differences to avoid pointless state churn.
  if (Math.abs(lastEnd - duration) <= 0.03) return cues;
  const scale = duration / lastEnd;
  return cues.map((cue) => {
    const start = Math.max(0, cue.start * scale);
    return { ...cue, start, end: Math.max(start + 0.01, cue.end * scale) };
  });
}

/** The sounds of some words, in order, at a talking pace. */
export function cuesFromText(input) {
  const text = String(input || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
  const cues = [];
  let cursor = 0;
  for (let i = 0; i < text.length; i++) {
    const value = soundOf(text[i], text[i + 1] || '');
    const end = cursor + lengthOf(value, text[i]);
    const last = cues[cues.length - 1];
    if (last?.value === value) last.end = end;
    else cues.push({ start: cursor, end, value });
    cursor = end;
  }
  return cues;
}

function soundOf(ch, next) {
  if (/\s|[,.!?;:]/.test(ch)) return 'X';
  if (/[ae]/.test(ch)) return 'A';
  if (/[i]/.test(ch)) return 'C';
  if (/[o]/.test(ch)) return 'E';
  if (/[u]/.test(ch)) return 'F';
  if (/[bmp]/.test(ch)) return 'B';
  if (/[fv]/.test(ch)) return 'G';
  if (/[tdnlr]/.test(ch)) return 'D';
  if (/[szxj]/.test(ch)) return 'H';
  if (ch === 'c' && /[eiy]/.test(next)) return 'H';
  if (/[kgq]/.test(ch)) return 'A';
  if (ch === 'h') return 'X';
  return 'D';
}

function lengthOf(value, ch) {
  if (value === 'X') return /\s/.test(ch) ? 0.08 : 0.06;
  if (value === 'B') return 0.075;
  if (value === 'G' || value === 'H') return 0.09;
  if (value === 'C') return 0.11;
  if (value === 'E' || value === 'F') return 0.12;
  if (value === 'A') return 0.13;
  return 0.1;
}
