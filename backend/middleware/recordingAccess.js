const User = require('../models/User');
const { mayRecord } = require('../config/recording');

/**
 * For whatever adds data. Reading, withdrawing and erasing ask only for the
 * account: taking the permission away from someone must not lock what they
 * already collected in.
 *
 * MUST come after requireAuth. Looks the account up, rather than trusting the
 * address in a week-old token.
 */
async function requireRecorder(req, res, next) {
  const user = await User.findById(req.user.userId).select('email emailVerified').lean();
  if (!mayRecord(user)) return res.status(403).json({ error: 'Session recording is not enabled for this account' });
  return next();
}

/** None of this belongs in a cache, the browser's included. */
function noStore(_req, res, next) {
  res.set('Cache-Control', 'no-store');
  next();
}

module.exports = { requireRecorder, noStore };
