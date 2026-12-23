const crypto = require('crypto');
const mongoose = require('mongoose');

/**
 * One mediated session on a device without the mediator's account
 * (docs/mediacao.md, section 6). The QR code carries a one-time code; the
 * device trades it for a token that only reads this story and only sends this
 * session's events. Neither says who the child is: both are random, and only
 * their hashes are kept.
 */
const CLAIM_MS = 10 * 60 * 1000;
const LIFE_MS = 4 * 60 * 60 * 1000;
const END_REASONS = ['completed', 'left', 'mediator', 'expired', 'replaced', 'consent'];

const PlayPassSchema = new mongoose.Schema({
  _id: { type: String, default: () => crypto.randomUUID() },
  groupId: { type: String, required: true },
  participantId: { type: String, required: true, index: true },
  storyId: { type: String, required: true },
  mode: { type: String, enum: ['browser', 'ar'], required: true },
  createdBy: { type: String, required: true },
  codeHash: { type: String, required: true, unique: true },
  claimBy: { type: Date, required: true },
  claimedAt: { type: Date, default: null },
  tokenHash: { type: String, default: undefined, index: { unique: true, sparse: true } },
  endsAt: { type: Date, default: null },
  endedAt: { type: Date, default: null },
  endReason: { type: String, enum: END_REASONS, default: undefined },
  sessionId: { type: String, default: null },
  // Gone a day after it was made: it is a key, not a record of anything.
  expiresAt: { type: Date, required: true },
}, { timestamps: { createdAt: true, updatedAt: false } });

PlayPassSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

module.exports = mongoose.model('PlayPass', PlayPassSchema);
module.exports.CLAIM_MS = CLAIM_MS;
module.exports.LIFE_MS = LIFE_MS;
