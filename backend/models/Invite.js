const mongoose = require('mongoose');

/** Good once and for a week. Only a hash: the code itself exists where it was handed out. */
const InviteSchema = new mongoose.Schema({
  codeHash: { type: String, required: true, unique: true },
  kind: { type: String, enum: ['guardian', 'mediator'], required: true },
  groupId: { type: String, required: true, index: true },
  participantId: { type: String, default: '' },
  invitedBy: { type: String, required: true },
  // Who is asking, as the term will say it.
  conductor: { type: String, default: '' },
  contact: { type: String, default: '' },
  expiresAt: { type: Date, required: true },
});

InviteSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

module.exports = mongoose.model('Invite', InviteSchema);
