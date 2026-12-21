const mongoose = require('mongoose');

/** Who exported or erased sessions, who came into a group or left it, and when — never what was in them. */
const DataAccessSchema = new mongoose.Schema({
  ownerId: { type: String, default: undefined, index: true },
  groupId: { type: String, default: undefined, index: true },
  // The account that did it and the account it was done to. Neither is ever a
  // child or a guardian.
  actorId: { type: String, default: undefined },
  subjectId: { type: String, default: undefined },
  by: { type: String, enum: ['owner', 'guardian', 'mediator', 'admin', 'expired'], required: true },
  action: {
    type: String,
    required: true,
    enum: [
      'export', 'erase', 'member_joined', 'member_left', 'role_changed', 'group_transferred', 'group_closed',
      'guardian_viewed', 'consent_confirmed',
    ],
  },
  sessions: { type: Number, default: 0 },
  at: { type: Date, default: Date.now, expires: 5 * 365 * 24 * 60 * 60 },
});

module.exports = mongoose.model('DataAccess', DataAccessSchema);
