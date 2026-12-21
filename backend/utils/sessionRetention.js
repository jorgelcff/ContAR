const Consent = require('../models/Consent');
const Session = require('../models/Session');
const DataAccess = require('../models/DataAccess');

/** Both are written in the term the guardian accepts: changing one takes a new version of it. */
const SESSION_MONTHS = 6;
const PROOF_YEARS = 5;

const DAY_MS = 24 * 60 * 60 * 1000;

function addMonths(date, months) {
  const next = new Date(date);
  next.setUTCMonth(next.getUTCMonth() + months);
  return next;
}

/** Leaves only the proof that a term was accepted: no guardian, no code. */
const emptied = (now = new Date()) => ({
  participantCode: '', guardianName: '', relationship: '', guardianCodeHash: '', lastSessionAt: null,
  purgeAt: addMonths(now, PROOF_YEARS * 12),
});

const note = (ownerId, by, action, sessions) => DataAccess.create({ ownerId, by, action, sessions });

/** Stops the recording of one child, whichever of their consents is in hand. */
function revoke({ ownerId, participantCode }, by) {
  return Consent.updateMany(
    { ownerId, participantCode, revokedAt: null },
    { $set: { revokedAt: new Date(), revokedBy: by } },
  );
}

/**
 * Everything about one child. Revoked before anything is deleted, so a session
 * still being played cannot write itself back in between.
 */
async function eraseParticipant({ ownerId, participantCode }, by) {
  if (!participantCode) return 0;
  await revoke({ ownerId, participantCode }, by);
  const { deletedCount } = await Session.deleteMany({ ownerId, participantCode });
  await Consent.updateMany({ ownerId, participantCode }, { $set: emptied() });
  await note(ownerId, by, 'erase', deletedCount);
  return deletedCount;
}

/**
 * Empties the consents that no longer protect anything: withdrawn with no
 * session left, or half a year without one. The sessions themselves expire in
 * the database on their own.
 */
async function sweepConsents(now = new Date()) {
  const idleSince = addMonths(now, -SESSION_MONTHS);
  const candidates = await Consent.find({
    participantCode: { $ne: '' },
    $or: [
      // A day's grace: the guardian may still be looking at the page.
      { revokedAt: { $ne: null, $lt: new Date(now - DAY_MS) } },
      { revokedAt: null, acceptedAt: { $lt: idleSince }, lastSessionAt: null },
      { revokedAt: null, lastSessionAt: { $ne: null, $lt: idleSince } },
    ],
  }).select('consentId revokedAt').lean();
  let swept = 0;
  for (const { consentId, revokedAt } of candidates) {
    if (await Session.exists({ consentId })) continue;
    await Consent.updateOne({ consentId }, {
      $set: { ...emptied(now), ...(revokedAt ? {} : { revokedAt: now, revokedBy: 'expired' }) },
    });
    swept += 1;
  }
  return swept;
}

/** Once at boot and then daily. Never the reason the server stops. */
function scheduleSweep() {
  const run = () => sweepConsents()
    .then((n) => n && console.log(`[sessions] ${n} consent(s) past their retention emptied`))
    .catch((err) => console.error('[sessions] sweep failed:', err.message));
  run();
  setInterval(run, DAY_MS).unref();
}

module.exports = { SESSION_MONTHS, PROOF_YEARS, addMonths, note, revoke, eraseParticipant, sweepConsents, scheduleSweep };
