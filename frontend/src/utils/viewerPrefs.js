import { ANIMATED_PRESETS } from './posePresets';
import { isSpeakerPreset } from './speakerStyles';
import { RULES } from './interactionRules';

/**
 * How whoever is watching wants a story shown to them, whatever the author
 * chose: pace, text, sound, stimulation, and who decides when to go on.
 *
 * Kept on the device and never sent anywhere: "wants the calm mode" can say
 * something about a child, and nobody asked for that to be collected.
 */
export const PREFS_KEY = 'contar:viewer-prefs';

/** 'author' keeps what the scene was made with. */
export const CAPTION_MODES = ['author', 'subtitle', 'bubble', 'none'];

export const RATE_MIN = 0.5;
export const RATE_MAX = 1.5;
export const RATE_STEP = 0.1;

export const DEFAULT_PREFS = {
  speechRate: 1,
  motionRate: 1,
  captions: 'author',
  volume: 1,
  muted: false,
  // null follows the device's own "reduce motion" setting; a choice made here
  // is more specific than that and wins, either way.
  calm: null,
  manualAdvance: false,
  // The characters and the things, without the place behind them: a full
  // background draws attention away (utils/stageSet.js). Of the device only,
  // not yet of a child's profile, which the consent terms describe.
  plainStage: false,
  // Nobody turns, nears or drags the stage: a finger resting on it moved the
  // character away. Of the device only, for the same reason as the one above.
  lockView: false,
  // Interactive stories (utils/interactionRules.js). null follows calm mode,
  // until someone chooses: a second tap to confirm, and when to ask again.
  confirmChoice: null,
  remindSeconds: null,
};

function within(value, min, max, fallback) {
  const number = typeof value === 'number' ? value : NaN;
  if (!Number.isFinite(number)) return fallback;
  return Math.round(Math.min(max, Math.max(min, number)) * 100) / 100;
}

/** Whatever was stored — an older version, half of it, or nonsense — made whole. */
export function cleanPrefs(stored) {
  const from = stored && typeof stored === 'object' ? stored : {};
  return {
    speechRate: within(from.speechRate, RATE_MIN, RATE_MAX, DEFAULT_PREFS.speechRate),
    motionRate: within(from.motionRate, RATE_MIN, RATE_MAX, DEFAULT_PREFS.motionRate),
    captions: CAPTION_MODES.includes(from.captions) ? from.captions : DEFAULT_PREFS.captions,
    volume: within(from.volume, 0, 1, DEFAULT_PREFS.volume),
    muted: from.muted === true,
    calm: typeof from.calm === 'boolean' ? from.calm : null,
    manualAdvance: from.manualAdvance === true,
    plainStage: from.plainStage === true,
    lockView: from.lockView === true,
    confirmChoice: typeof from.confirmChoice === 'boolean' ? from.confirmChoice : null,
    remindSeconds: RULES.remindChoices.includes(from.remindSeconds) ? from.remindSeconds : null,
  };
}

/** The author's display mode, unless the visitor asked for another. */
export function captionMode(captions, authored) {
  return captions && captions !== 'author' ? captions : authored;
}

// Exported as animations, but each is a single held pose (see holdPoseClip).
const STILL_CLIPS = ['sneak'];

/**
 * The quietest version of a pose. A presenter still presents, with barely any
 * gesture; whatever walks, dances or nods stands instead. A model's own clip
 * could be anything, so it stands too.
 */
export function calmPreset(preset) {
  const name = String(preset || 'idle').toLowerCase();
  if (name.startsWith('clip:')) return 'idle';
  if (isSpeakerPreset(name)) return 'speaker_calm';
  if (ANIMATED_PRESETS.includes(name) && !STILL_CLIPS.includes(name)) return 'idle';
  return preset;
}
