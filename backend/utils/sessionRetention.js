const Consent = require('../models/Consent');
const Session = require('../models/Session');
const DataAccess = require('../models/DataAccess');
const Invite = require('../models/Invite');
const Participant = require('../models/Participant');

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
  participantCode: '', participantId: '', invitedBy: '', guardianName: '', relationship: '', guardianCodeHash: '', lastSessionAt: null,
  purgeAt: addMonths(now, PROOF_YEARS * 12),
});

const note = (ownerId, by, action, sessions) => DataAccess.create({ ownerId, by, action, sessions });
const noteGroup = (groupId, by, action, more = {}) => DataAccess.create({ groupId, by, action, ...more });

/**
 * Everything that belongs to one child. Codes are only unique within a group or
 * an account, so a code alone must never be what is searched for.
 */
const childOf = ({ participantId, ownerId, participantCode }) => (
  participantId ? { participantId } : { ownerId: String(ownerId), participantCode }
);

/** Stops the recording of one child, whichever of their consents is in hand. */
async function revoke(child, by) {
  await Consent.updateMany(
    { ...childOf(child), revokedAt: null },
    { $set: { revokedAt: new Date(), revokedBy: by } },
  );
  // Nothing left to use them for.
  if (child.participantId) {
    await Participant.updateOne({ participantId: child.participantId }, { $set: { settings: null, stories: [] } });
  }
}

/**
 * Everything about one child. Revoked before anything is deleted, so a session
 * still being played cannot write itself back in between.
 */
async function eraseParticipant(child, by) {
  const { participantId, groupId, ownerId, participantCode } = child;
  if (!participantId && !participantCode) return 0;
  await revoke(child, by);
  const { deletedCount } = await Session.deleteMany(childOf(child));
  if (participantId) {
    await Invite.deleteMany({ participantId });
    await Participant.deleteOne({ participantId });
    // Never confirmed, so never a permission: no proof to keep.
    await Consent.deleteMany({ participantId, confirmedAt: null });
  }
  await Consent.updateMany(childOf(child), { $set: emptied() });
  if (participantId) await noteGroup(groupId, by, 'erase', { sessions: deletedCount });
  else await note(ownerId, by, 'erase', deletedCount);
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
  }).select('consentId revokedAt participantId').lean();
  let swept = 0;
  for (const { consentId, revokedAt, participantId } of candidates) {
    if (await Session.exists({ consentId })) continue;
    await Consent.updateOne({ consentId }, {
      $set: { ...emptied(now), ...(revokedAt ? {} : { revokedAt: now, revokedBy: 'expired' }) },
    });
    // The last permission of a child in a group: the code goes too, unless
    // someone was just invited again.
    if (participantId && !await Consent.exists({ participantId })
      && !await Invite.exists({ participantId, expiresAt: { $gt: now } })) {
      await Participant.deleteOne({ participantId });
    }
    swept += 1;
  }
  return swept;
}

/** Once at boot and then daily. Never the reason the server stops. */
function scheduleSweep(alsoSweep = async () => 0) {
  const run = () => sweepConsents()
    .then(async (n) => n + await alsoSweep())
    .then((n) => n && console.log(`[sessions] ${n} consent(s) or code(s) past their retention cleared`))
    .catch((err) => console.error('[sessions] sweep failed:', err.message));
  run();
  setInterval(run, DAY_MS).unref();
}

module.exports = {
  DAY_MS, SESSION_MONTHS, PROOF_YEARS, addMonths, note, noteGroup, childOf, revoke, eraseParticipant, sweepConsents, scheduleSweep,
};
