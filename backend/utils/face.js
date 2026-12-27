/**
 * The feeling an author put on a character's face, apart from the pose: the
 * ids of frontend/src/utils/faceMood.js (FACES): change both. Left out when it
 * is the pose's own.
 */
const FACES = ['neutral', 'joy', 'warmth', 'sadness', 'worry', 'anger', 'surprise'];

const cleanFace = (face) => (FACES.includes(face) ? face : undefined);

module.exports = { FACES, cleanFace };
