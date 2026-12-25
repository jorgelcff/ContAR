import { cachedEnvelope, createNarrationMouth, ENVELOPE_RATE, GATE } from './narrationMouth';
import { cuesFromText, unpackCues } from './mouthCues';
import { soundAt, soundSince } from './mouthShapes';

// How much of the voice has been heard by each window of the recording.
const heardCache = new WeakMap();

function heardBy(env) {
  if (!heardCache.has(env)) {
    const heard = new Float32Array(env.length + 1);
    for (let i = 0; i < env.length; i++) heard[i + 1] = heard[i] + (env[i] >= GATE ? 1 : 0);
    heardCache.set(env, heard);
  }
  return heardCache.get(env);
}

/** What share of the speaking, pauses left out, is done at a moment; 0 to 1. */
export function spokenShare(env, time) {
  const heard = heardBy(env);
  const total = heard[heard.length - 1];
  if (!total) return 0;
  const at = Math.min(heard.length - 1, Math.max(0, time * ENVELOPE_RATE));
  const i = Math.floor(at);
  const next = heard[Math.min(i + 1, heard.length - 1)];
  return (heard[i] + (next - heard[i]) * (at - i)) / total;
}

/**
 * Says on the stage's element which sound is on and whose, as "0:B" or "1:A",
 * for the e2e: nothing else outside the canvas can tell what a mouth does.
 */
export function showSound(element, who, said) {
  if (!element) return;
  const now = said?.sound && said.sound !== 'X' ? `${who}:${said.sound}` : '';
  if ((element.dataset.mouth || '') !== now) element.dataset.mouth = now;
}

/** Nobody is speaking: the lips come together. */
export const SHUT = Object.freeze({ sound: 'X', level: 0 });

/**
 * What the 2D view's mouth says this frame, or null when no voice is on: a
 * recording through its <audio>, or the browser's own voice, which has none
 * and only a clock. A microphone being recorded is neither, and stays with the
 * analyser.
 * @param {boolean} bySound  false when the author asked for volume alone
 * @param {boolean} browserVoice  the browser's own voice is speaking. Not merely
 *   "something is": between two lines the last one's sounds are still here and
 *   its recording is gone, and the next speaker's lips moved to them.
 */
export function readMouth({ mouth, audio, analyser, cues, bySound, browserVoice, time }) {
  const words = bySound && cues?.length ? { cues } : null;
  if (audio && audio.src && !audio.paused && !audio.ended) return mouth.read(audio, analyser, words);
  // Keeps the loudness curve's own easing going down.
  mouth.read(null, null, words);
  if (browserVoice && words) return { sound: soundAt(cues, time), level: 1 };
  return null;
}

/** Estimated cues one after the other, without the silences between them. */
function joined(cues) {
  const out = [];
  let at = 0;
  for (const c of cues) {
    if (c.value === 'X') continue;
    out.push({ value: c.value, start: at, end: at += c.end - c.start });
  }
  return out;
}

/**
 * The mouth of whoever is speaking: which sound, and how loud, this frame. The
 * same for the 2D view and both AR modes; AvatarActor.say() puts it on a face.
 *
 * With measured cues the sound is the one at that moment. With estimated ones
 * the order is right and the moments are not, so they are spread over the time
 * the recording is really speaking (its loudness curve), pauses left out.
 * Without either, or while the browser has not said how loud it is, sound is
 * null and the mouth follows the volume alone, as it always did.
 */
export function createSpeechMouth() {
  const loudness = createNarrationMouth();
  let from = null;
  let cues = [];
  let estimate = [];
  // Where the recording was in the frame before, while it plays.
  let last = NaN;

  const learn = (words) => {
    const key = words?.cues || words?.track || words?.text || '';
    if (key === from) return;
    from = key;
    last = NaN;
    cues = words?.cues || unpackCues(words?.track);
    if (!cues.length && words?.text) cues = cuesFromText(words.text);
    estimate = cues[0]?.measured ? [] : joined(cues);
  };

  return {
    /**
     * @param {HTMLAudioElement|object} audio  or anything with its src, paused, ended, currentTime
     * @param {AnalyserNode|null} analyser
     * @param {{ cues?: Array, track?: string, text?: string }} [words]
     * @returns {{ sound: string|null, level: number }}
     */
    read(audio, analyser, words, now) {
      learn(words);
      const level = loudness.level(audio, analyser, now);
      // Told to play is not playing yet: with the file still on its way nobody
      // is heard, and the lips stay together (they also moved for a moment to
      // the previous line's sounds). The same while a slow network catches up.
      const playing = Boolean(audio && audio.src && !audio.paused && !audio.ended && !(audio.readyState < 3));
      if (!playing) return { sound: 'X', level };
      if (!cues.length) return { sound: null, level };
      const time = audio.currentTime;
      if (cues[0].measured) {
        const sound = soundSince(cues, last, time);
        last = time;
        return { sound, level };
      }
      if (level === 0) return { sound: 'X', level };
      const env = cachedEnvelope(audio.currentSrc || audio.src);
      const length = estimate[estimate.length - 1]?.end;
      if (!env || !length) return { sound: null, level };
      return { sound: soundAt(estimate, spokenShare(env, time) * length), level };
    },
  };
}
