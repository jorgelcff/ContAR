const { recordingConfigured } = require('./recording');

/** Who does what in docs/mediacao.md. Every one of these takes an account as it is in the database now. */

/** Listed on the server and nowhere else, so no screen or route can ever make one. */
function isAdmin(email) {
  const allowed = String(process.env.ADMIN_EMAILS || '')
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
  return allowed.length > 0 && allowed.includes(String(email || '').toLowerCase());
}

/** The address must be theirs: an unconfirmed account can carry anyone's. */
const confirmed = (user) => Boolean(user) && (user.emailVerified || process.env.AUTO_VERIFY_EMAIL === '1');

/** Off without CONSENT_SECRET, like recording: there would be nowhere safe to keep a guardian's name. */
const mayMediate = (user) => confirmed(user) && user.role === 'mediator' && recordingConfigured();

const mayAdminister = (user) => confirmed(user) && isAdmin(user.email);

module.exports = { isAdmin, mayMediate, mayAdminister };
