const crypto = require('crypto');

/**
 * What recorded sessions need from the deployment (docs/sessoes-lgpd.md).
 *
 * Off unless configured: without CONSENT_SECRET there is nowhere safe to keep a
 * guardian's name, and without SESSION_RECORDING_EMAILS nobody was let in.
 */
const MIN_SECRET = 32;

function secret() {
  const value = String(process.env.CONSENT_SECRET || '').trim();
  return value.length >= MIN_SECRET ? value : '';
}

const recordingConfigured = () => Boolean(secret());

/** Two uses, two keys: whoever learns one learns nothing about the other. */
const key = (use) => Buffer.from(crypto.hkdfSync('sha256', secret(), 'contar', use, 32));

function encrypt(text) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key('guardian-name'), iv);
  const body = Buffer.concat([cipher.update(String(text), 'utf8'), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), body]).toString('base64');
}

/** '' when it cannot be read — a changed secret must not take the page down with it. */
function decrypt(stored) {
  if (!stored || !secret()) return '';
  try {
    const raw = Buffer.from(stored, 'base64');
    const decipher = crypto.createDecipheriv('aes-256-gcm', key('guardian-name'), raw.subarray(0, 12));
    decipher.setAuthTag(raw.subarray(12, 28));
    return Buffer.concat([decipher.update(raw.subarray(28)), decipher.final()]).toString('utf8');
  } catch {
    return '';
  }
}

// No vowels, so a drawn code never spells anything; no 0/O or 1/I/L to misread.
const ALPHABET = '23456789BCDFGHJKMNPQRSTVWXYZ';
const draw = (length) => Array.from({ length }, () => ALPHABET[crypto.randomInt(ALPHABET.length)]).join('');

const drawParticipantCode = () => draw(4);
/** Twelve letters, ~57 bits: read off a sheet of paper, not guessed over the network. */
const drawGuardianCode = () => draw(12).match(/.{4}/g).join('-');

/** Keyed, so a leaked database cannot be tried against every possible code. */
function hashGuardianCode(code) {
  const clean = String(code || '').toUpperCase().replace(/[^0-9A-Z]/g, '');
  if (clean.length !== 12 || !secret()) return '';
  return crypto.createHmac('sha256', key('guardian-code')).update(clean).digest('hex');
}

/** Only accounts the deployment names: anyone else would be collecting children's data through ContAR. */
function mayRecord(user) {
  if (!user || !recordingConfigured()) return false;
  if (!user.emailVerified && process.env.AUTO_VERIFY_EMAIL !== '1') return false;
  const allowed = String(process.env.SESSION_RECORDING_EMAILS || '')
    .split(',').map((e) => e.trim().toLowerCase()).filter(Boolean);
  // Every account, for the disposable test backend only.
  if (allowed.includes('*')) return process.env.NODE_ENV !== 'production';
  return allowed.includes(String(user.email || '').toLowerCase());
}

module.exports = {
  recordingConfigured, encrypt, decrypt, drawParticipantCode, drawGuardianCode, hashGuardianCode, mayRecord,
};
