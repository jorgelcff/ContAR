const crypto = require('crypto');
const mongoose = require('mongoose');

/**
 * One child in one group: a drawn code, how stories should be played to them and
 * which ones. No name, age or note, and none should be added. Where the permission stands is not kept here but read from the
 * consents (utils/groupData.js), so the two can never disagree.
 */
const ParticipantSchema = new mongoose.Schema({
  participantId: { type: String, required: true, unique: true, default: () => crypto.randomUUID() },
  groupId: { type: String, required: true },
  code: { type: String, required: true },
  // Only while there is a permission: utils/sessionRetention.js empties both.
  settings: { type: mongoose.Schema.Types.Mixed, default: null },
  stories: { type: [String], default: [] },
  // Since when nobody has authorised it: an empty code does not stay for ever.
  waitingSince: { type: Date, default: Date.now },
});

ParticipantSchema.index({ groupId: 1, code: 1 }, { unique: true });

module.exports = mongoose.model('Participant', ParticipantSchema);
