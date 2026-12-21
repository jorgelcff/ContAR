const Consent = require('../models/Consent');
const Group = require('../models/Group');
const Invite = require('../models/Invite');
const Participant = require('../models/Participant');
const { hashGuardianCode } = require('../config/recording');
const { GROUP_VERSION, renderTerm } = require('../consent/terms');
const { acceptanceGaps } = require('../utils/acceptance');
const { storeConsent, waitAgain } = require('./groupController');

/**
 * What a guardian does with the link: read, accept, refuse. No account, only the
 * code, always in the body. Used, expired, cancelled and never existed are one
 * and the same answer.
 */
const NO_INVITE = { error: 'Invite not found' };

async function liveInvite(req) {
  const codeHash = hashGuardianCode(req.body?.code);
  if (!codeHash) return null;
  const invite = await Invite.findOne({ codeHash, kind: 'guardian', expiresAt: { $gt: new Date() } }).lean();
  if (!invite || !await Group.exists({ groupId: invite.groupId, frozenAt: null })) return null;
  const participant = await Participant.findOne({ participantId: invite.participantId }).lean();
  return participant && { invite, participant, requester: { conductor: invite.conductor, contact: invite.contact } };
}

// POST /api/invites/view
async function viewInvite(req, res) {
  const found = await liveInvite(req);
  if (!found) return res.status(404).json(NO_INVITE);
  return res.json({
    participantCode: found.participant.code,
    expiresAt: found.invite.expiresAt,
    term: renderTerm({ version: GROUP_VERSION, language: req.body.language, ...found.requester }),
  });
}

// POST /api/invites/accept
async function acceptInvite(req, res) {
  const found = await liveInvite(req);
  if (!found) return res.status(404).json(NO_INVITE);
  const gaps = acceptanceGaps(req.body);
  if (gaps.length) return res.status(400).json({ error: `Missing or invalid: ${gaps.join(', ')}` });
  if (req.body.termVersion !== GROUP_VERSION) return res.status(409).json({ error: 'The term has changed. Read it again.' });
  const { invite, participant, requester } = found;
  // Whoever deletes it is the one it was for: pressed twice, it is accepted once.
  if (!await Invite.findOneAndDelete({ _id: invite._id })) return res.status(404).json(NO_INVITE);
  // An earlier one that nobody confirmed gives way.
  await Consent.deleteMany({ participantId: participant.participantId, confirmedAt: null, revokedAt: null });
  const stored = await storeConsent({ participant, body: req.body, requester, invitedBy: invite.invitedBy, method: 'screen' });
  if (!stored) return res.status(404).json(NO_INVITE);
  return res.status(201).json({ participantCode: participant.code, guardianCode: stored.guardianCode });
}

// POST /api/invites/decline
async function declineInvite(req, res) {
  const found = await liveInvite(req);
  if (!found) return res.status(404).json(NO_INVITE);
  await Invite.deleteOne({ _id: found.invite._id });
  await waitAgain(found.participant.participantId);
  return res.json({ declined: true });
}

module.exports = { viewInvite, acceptInvite, declineInvite };
