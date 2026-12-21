const crypto = require('crypto');
const mongoose = require('mongoose');

const MemberSchema = new mongoose.Schema({
  userId: { type: String, required: true },
  joinedAt: { type: Date, required: true, default: Date.now },
}, { _id: false });

/** A class or a caseload. Its owner is one of its mediators. */
const GroupSchema = new mongoose.Schema({
  groupId: { type: String, required: true, unique: true, default: () => crypto.randomUUID() },
  // The only free text around the children: never in an export, never shown to a guardian.
  name: { type: String, required: true },
  ownerId: { type: String, required: true, index: true },
  mediators: { type: [MemberSchema], default: [] },
  // For every child in it, those who come later included.
  stories: { type: [String], default: [] },
  // Offered to this mediator, who still has to accept.
  transferTo: { type: String, default: '' },
  // Its owner lost the role: readable, and nothing new goes in.
  frozenAt: { type: Date, default: null },
  createdAt: { type: Date, default: Date.now },
});

GroupSchema.index({ 'mediators.userId': 1 });

module.exports = mongoose.model('Group', GroupSchema);
