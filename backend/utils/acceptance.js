const text = (value, max) => (typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, max) : '');

/**
 * What a guardian accepting a term must have filled in, wherever it is done.
 * Only the names of the gaps go back, never what was typed.
 */
function acceptanceGaps(body) {
  return [
    !text(body.guardianName, 120) && 'guardianName',
    !['mother', 'father', 'guardian'].includes(body.relationship) && 'relationship',
    // Each on its own, and strictly true: a generic "I agree" is void (LGPD, art. 8º, § 4º).
    body.acceptsRecording !== true && 'acceptsRecording',
    body.acceptsHealthData !== true && 'acceptsHealthData',
  ].filter(Boolean);
}

/** Who is asking for the permission: it goes into the text that is accepted. */
const requesterGaps = (body) => ['conductor', 'contact'].filter((field) => !text(body[field], 120));

module.exports = { text, acceptanceGaps, requesterGaps };
