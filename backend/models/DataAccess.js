const mongoose = require('mongoose');

/** Who exported or erased sessions, and when — never what was in them. */
const DataAccessSchema = new mongoose.Schema({
  ownerId: { type: String, required: true, index: true },
  by: { type: String, enum: ['owner', 'guardian'], required: true },
  action: { type: String, enum: ['export', 'erase'], required: true },
  sessions: { type: Number, default: 0 },
  at: { type: Date, default: Date.now, expires: 5 * 365 * 24 * 60 * 60 },
});

module.exports = mongoose.model('DataAccess', DataAccessSchema);
