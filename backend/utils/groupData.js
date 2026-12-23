const User = require('../models/User');
const Consent = require('../models/Consent');
const Invite = require('../models/Invite');
const Session = require('../models/Session');
const { INDIVIDUAL_VERSIONS, GROUP_VERSIONS } = require('../consent/terms');

/**
 * In force: not withdrawn, for today's text and, in a group, confirmed by the
 * mediator. The one place that says so.
 */
function isActive(consent) {
  if (!consent || consent.revokedAt) return false;
  return consent.participantId
    ? Boolean(consent.confirmedAt) && GROUP_VERSIONS.has(consent.term.version)
    : INDIVIDUAL_VERSIONS.has(consent.term.version);
}

/** Accepted through a link, and nobody has yet said it was really the guardian. */
const isPending = (consent) => Boolean(consent?.participantId) && !consent.confirmedAt && !consent.revokedAt;

/** @param consents one child's, newest first */
function statusOf(consents) {
  const confirmed = consents.find((c) => c.confirmedAt);
  if (!confirmed) return consents.some(isPending) ? 'to_confirm' : 'waiting';
  if (confirmed.revokedAt) return 'withdrawn';
  return isActive(confirmed) ? 'active' : 'outdated';
}

/** Children as a mediator sees them: codes and where each permission stands. */
async function describeParticipants(participants, now = new Date()) {
  const ids = participants.map((p) => p.participantId);
  const [consents, invites, counts] = await Promise.all([
    Consent.find({ participantId: { $in: ids } }).sort({ acceptedAt: -1 })
      .select('participantId acceptedAt confirmedAt revokedAt term.version').lean(),
    Invite.find({ participantId: { $in: ids }, expiresAt: { $gt: now } }).select('participantId expiresAt').lean(),
    Session.aggregate([{ $match: { participantId: { $in: ids } } }, { $group: { _id: '$participantId', n: { $sum: 1 } } }]),
  ]);
  return participants.map((p) => {
    const own = consents.filter((c) => c.participantId === p.participantId);
    return {
      participantId: p.participantId,
      code: p.code,
      sessionCount: counts.find((c) => c._id === p.participantId)?.n || 0,
      status: statusOf(own),
      // A new acceptance can be waiting while the previous one still holds.
      toConfirm: own.some(isPending),
      inviteExpiresAt: invites.find((i) => i.participantId === p.participantId)?.expiresAt || null,
    };
  });
}

async function describeMediators(group, { contacts = true } = {}) {
  const users = await User.find({ _id: { $in: group.mediators.map((m) => m.userId) } }).select('name email').lean();
  const byId = new Map(users.map((u) => [String(u._id), u]));
  return group.mediators.filter((m) => byId.has(m.userId)).map((m) => {
    const user = byId.get(m.userId);
    return {
      // Somebody has to be named, and an account may have no name.
      name: user.name || user.email,
      joinedAt: m.joinedAt,
      ...(contacts ? { userId: m.userId, email: user.email, isOwner: m.userId === group.ownerId } : {}),
    };
  });
}

module.exports = { isActive, isPending, statusOf, describeParticipants, describeMediators };
