const mongoose = require('mongoose');

const UserSchema = new mongoose.Schema({
  name:                    { type: String,  default: '' },
  email:                   { type: String,  required: true, unique: true, lowercase: true, trim: true },
  passwordHash:            { type: String,  required: true },
  emailVerified:           { type: Boolean, default: false },
  emailVerificationToken:  { type: String,  default: null },
  resetToken:              { type: String,  default: null },
  resetTokenExpiry:        { type: Date,    default: null },
  // Links this account to its Avaturn SDK user id, so "load my avatars"
  // works from any device/browser instead of only the one that created them
  // (the SDK itself only ever hands back an id — it has no per-account concept).
  avaturnUserId:           { type: String,  default: '' },
  // What the account may do with children's groups. There is no 'admin' here on
  // purpose: that is ADMIN_EMAILS, out of reach of any bug in a route.
  role:                    { type: String,  enum: ['author', 'mediator'], default: 'author' },
  roleChangedAt:           { type: Date,    default: null },
  roleChangedBy:           { type: String,  default: '' },
  createdAt:               { type: Date,    default: Date.now },
});

module.exports = mongoose.model('User', UserSchema);
