/**
 * Whether loudness should be moving the first character's mouth this frame.
 *
 * Only where utils/speechMouth.js does not: a microphone being recorded, the
 * "by volume" setting, or a jaw the author picked by hand. It used to be a
 * third source too, the viseme timeline, whose last sound stayed on the face
 * after the browser's voice ended; that voice now goes through speechMouth,
 * which closes the lips when it stops.
 *
 * The analyser reports silence on its own once playback stops, so its branch
 * closes the mouth without being told.
 */
export const pickMouthSource = ({ hasAnalyser = false, hasMorphs = false, hasJaw = false } = {}) => (
  hasAnalyser && (hasMorphs || hasJaw) ? 'analyser' : 'none'
);
