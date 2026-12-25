/**
 * When each sound of a recording is said, as the editor stores it beside the
 * audio: a letter per sound and its length in hundredths of a second
 * ("X12B7A14"). Read by frontend/src/utils/mouthCues.js, whose limit must match.
 *
 * All or nothing: half a track would leave the mouth still for the rest of the
 * line, while with none the player works the sounds out from the words.
 */
const MAX_TRACK = 20000;
const TRACK_RE = /^(?:[A-HX]\d{1,4})*$/;

const mouthTrack = (raw) => (typeof raw === 'string' && raw.length <= MAX_TRACK && TRACK_RE.test(raw) ? raw : '');

module.exports = { MAX_TRACK, mouthTrack };
