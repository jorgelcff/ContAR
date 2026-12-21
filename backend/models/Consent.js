const crypto = require('crypto');
const mongoose = require('mongoose');

/**
 * A guardian's permission to record one child's sessions. The child exists here
 * only as a drawn code: there is no field for a name, a birth date or a note,
 * and none should be added (docs/sessoes-lgpd.md).
 *
 * Once withdrawn and emptied, what is left is the proof that a term was
 * accepted and when — without the guardian and without the code.
 */
const ConsentSchema = new mongoose.Schema({
  consentId: { type: String, required: true, unique: true, default: () => crypto.randomUUID() },
  // Given to one account, for its own stories — or to a group, and then the
  // four fields below take its place (docs/mediacao.md).
  ownerId: { type: String, default: undefined },
  groupId: { type: String, default: undefined },
  participantId: { type: String, default: undefined, index: true },
  invitedBy: { type: String, default: undefined },
  // In a group, nothing counts until a mediator says it was the guardian: a
  // link can be forwarded.
  confirmedAt: { type: Date, default: undefined },
  participantCode: { type: String, default: '' },
  // Encrypted (config/recording.js) and never sent in a list or an export.
  guardianName: { type: String, default: '' },
  relationship: { type: String, enum: ['', 'mother', 'father', 'guardian'], default: '' },
  guardianCodeHash: { type: String, default: '', index: true },
  // Everything the accepted text is made of, so it can be shown again word for
  // word; the hash proves that it was not changed since.
  term: {
    version: { type: String, required: true },
    language: { type: String, required: true },
    conductor: { type: String, required: true },
    contact: { type: String, required: true },
    hash: { type: String, required: true },
  },
  method: { type: String, enum: ['screen', 'paper'], required: true },
  // There is no 'no': a child who says no is not registered at all. Missing in
  // a group, where the child is asked at the first session.
  childAssent: { type: String, enum: ['yes', 'not_possible'], default: undefined },
  acceptedAt: { type: Date, required: true, default: Date.now },
  lastSessionAt: { type: Date, default: null },
  revokedAt: { type: Date, default: null },
  revokedBy: { type: String, enum: ['', 'guardian', 'owner', 'mediator', 'renewed', 'expired'], default: '' },
  // Set once emptied; Mongo removes the row when it arrives.
  purgeAt: { type: Date, default: null },
});

ConsentSchema.index({ ownerId: 1, participantCode: 1 });
ConsentSchema.index({ purgeAt: 1 }, { expireAfterSeconds: 0 });

module.exports = mongoose.model('Consent', ConsentSchema);
