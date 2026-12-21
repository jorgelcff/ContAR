const Consent = require('../models/Consent');
const Group = require('../models/Group');
const Invite = require('../models/Invite');
const Participant = require('../models/Participant');
const Session = require('../models/Session');
const { decrypt, encrypt, drawParticipantCode, drawGuardianCode, hashGuardianCode } = require('../config/recording');
const { GROUP_VERSION, renderTerm, hashTerm } = require('../consent/terms');
const { eraseParticipant, revoke, noteGroup, DAY_MS } = require('../utils/sessionRetention');
const { INVITE_DAYS, eraseGroup } = require('../utils/groupRetention');
const { describeParticipants, describeMediators } = require('../utils/groupData');
const { storiesOf } = require('../utils/groupStories');
const { outcome } = require('../utils/sessionData');
const { text, acceptanceGaps, requesterGaps } = require('../utils/acceptance');

const MAX_GROUPS = 50;
const MAX_PARTICIPANTS = 100;
const MAX_MEDIATORS = 20;
const NAME_MAX = 40;

const NOT_FOUND = { error: 'Not found' };
const member = (group, userId) => group.mediators.some((m) => m.userId === userId);
const roleHere = (req) => (req.isOwner ? 'owner' : 'mediator');

/** A way in that is shown once: only its hash stays. */
async function drawInvite(fields) {
  const code = drawGuardianCode();
  const expiresAt = new Date(Date.now() + INVITE_DAYS * DAY_MS);
  await Invite.create({ ...fields, codeHash: hashGuardianCode(code), expiresAt });
  return { code, expiresAt };
}

// GET /api/groups
async function listGroups(req, res) {
  const { userId } = req.user;
  const groups = await Group.find({ 'mediators.userId': userId }).sort({ createdAt: 1 }).lean();
  const counts = await Participant.aggregate([
    { $match: { groupId: { $in: groups.map((g) => g.groupId) } } },
    { $group: { _id: '$groupId', n: { $sum: 1 } } },
  ]);
  const count = new Map(counts.map((c) => [c._id, c.n]));
  return res.json({
    groups: groups.map((g) => ({
      groupId: g.groupId,
      name: g.name,
      isOwner: g.ownerId === userId,
      participants: count.get(g.groupId) || 0,
      mediators: g.mediators.length,
      offeredToMe: g.transferTo === userId,
      suspended: Boolean(g.frozenAt),
    })),
  });
}

// POST /api/groups
async function createGroup(req, res) {
  const { userId } = req.user;
  const name = text(req.body?.name, NAME_MAX);
  if (!name) return res.status(400).json({ error: 'name is required' });
  if (await Group.countDocuments({ ownerId: userId }) >= MAX_GROUPS) return res.status(409).json({ error: 'Too many groups' });
  const group = await Group.create({ name, ownerId: userId, mediators: [{ userId }] });
  return res.status(201).json({ groupId: group.groupId, name: group.name });
}

/** Below five children a total points at one of them (docs/sessoes-lgpd.md, section 3). */
const MIN_CHILDREN = 5;
async function totals(groupId) {
  const sessions = await Session.find({ groupId }).select('participantId events.type').lean();
  if (new Set(sessions.map((s) => s.participantId)).size < MIN_CHILDREN) return null;
  return { sessions: sessions.length, completed: sessions.filter((s) => outcome(s.events) === 'story_completed').length };
}

// GET /api/groups/term — to be printed and signed.
function getTerm(req, res) {
  return res.json({ term: renderTerm({
    version: GROUP_VERSION, language: req.query.language, conductor: text(req.query.conductor, 120), contact: text(req.query.contact, 120),
  }) });
}

// GET /api/groups/:groupId
async function getGroup(req, res) {
  const { group } = req;
  const [participants, mediators, stories, summary] = await Promise.all([
    Participant.find({ groupId: group.groupId }).sort({ code: 1 }).lean().then((all) => describeParticipants(all)),
    describeMediators(group),
    storiesOf(group, group.stories || []).then((found) => [...found.values()]),
    totals(group.groupId),
  ]);
  return res.json({
    groupId: group.groupId,
    name: group.name,
    isOwner: req.isOwner,
    offeredToMe: group.transferTo === req.user.userId,
    offeredTo: req.isOwner ? group.transferTo : '',
    suspended: Boolean(group.frozenAt),
    mediators,
    participants,
    stories,
    summary,
  });
}

// PATCH /api/groups/:groupId
async function renameGroup(req, res) {
  const name = text(req.body?.name, NAME_MAX);
  if (!name) return res.status(400).json({ error: 'name is required' });
  await Group.updateOne({ groupId: req.group.groupId }, { $set: { name } });
  return res.json({ groupId: req.group.groupId, name });
}

// DELETE /api/groups/:groupId
async function closeGroup(req, res) {
  return res.json({ closed: true, participants: await eraseGroup(req.group, 'owner', req.user.userId) });
}

// ── Mediators ─────────────────────────────────────────────────────────────

// POST /api/groups/:groupId/mediators/invite
async function inviteMediator(req, res) {
  const { groupId, mediators } = req.group;
  if (mediators.length >= MAX_MEDIATORS) return res.status(409).json({ error: 'Too many mediators' });
  return res.status(201).json(await drawInvite({ kind: 'mediator', groupId, invitedBy: req.user.userId }));
}

// POST /api/groups/join
async function joinGroup(req, res) {
  const { userId } = req.user;
  const codeHash = hashGuardianCode(req.body?.code);
  const live = { codeHash, kind: 'mediator', expiresAt: { $gt: new Date() } };
  const invite = codeHash ? await Invite.findOne(live).lean() : null;
  const group = invite && await Group.findOne({ groupId: invite.groupId, frozenAt: null }).lean();
  if (!group) return res.status(404).json({ error: 'Invite not found' });
  // Someone already in must not use up what was meant for a colleague.
  if (member(group, userId)) return res.json({ groupId: group.groupId });
  // Deleting it is what makes it theirs: two at once cannot both do it.
  if (!await Invite.findOneAndDelete(live)) return res.status(404).json({ error: 'Invite not found' });
  await Group.updateOne(
    { groupId: group.groupId, 'mediators.userId': { $ne: userId } },
    { $push: { mediators: { userId, joinedAt: new Date() } } },
  );
  await noteGroup(group.groupId, 'mediator', 'member_joined', { actorId: userId, subjectId: userId });
  return res.status(201).json({ groupId: group.groupId });
}

// DELETE /api/groups/:groupId/mediators/:userId — the owner anyone, everyone themselves.
async function removeMediator(req, res) {
  const { group } = req;
  const { groupId } = group;
  const target = String(req.params.userId);
  if (target !== req.user.userId && !req.isOwner) return res.status(403).json({ error: 'Only the owner of the group can do this' });
  if (!member(group, target)) return res.status(404).json(NOT_FOUND);
  if (target === group.ownerId) return res.status(409).json({ error: 'Pass the group on or close it first' });
  // The owner is asked for again: they may have just accepted the group.
  const { modifiedCount } = await Group.updateOne({ groupId, ownerId: { $ne: target } }, {
    $pull: { mediators: { userId: target } },
    ...(group.transferTo === target ? { $set: { transferTo: '' } } : {}),
  });
  if (!modifiedCount) return res.status(409).json({ error: 'Pass the group on or close it first' });
  // What they handed out and nobody used yet goes with them.
  await Invite.deleteMany({ groupId, invitedBy: target });
  await noteGroup(groupId, roleHere(req), 'member_left', { actorId: req.user.userId, subjectId: target });
  return res.json({ removed: true });
}

// POST /api/groups/:groupId/transfer — { userId }, or '' to take the offer back.
async function offerGroup(req, res) {
  const { group } = req;
  const target = text(req.body?.userId, 64);
  if (target && (target === group.ownerId || !member(group, target))) {
    return res.status(400).json({ error: 'Not another mediator of this group' });
  }
  await Group.updateOne({ groupId: group.groupId }, { $set: { transferTo: target } });
  return res.json({ offeredTo: target });
}

// POST /api/groups/:groupId/transfer/accept
async function acceptGroup(req, res) {
  const { userId } = req.user;
  const { groupId, ownerId } = req.group;
  const { modifiedCount } = await Group.updateOne(
    { groupId, ownerId, transferTo: userId, 'mediators.userId': userId },
    { $set: { ownerId: userId, transferTo: '' } },
  );
  if (!modifiedCount) return res.status(409).json({ error: 'This group was not offered to you' });
  await noteGroup(groupId, 'mediator', 'group_transferred', { actorId: userId, subjectId: userId });
  return res.json({ groupId });
}

// ── Children ──────────────────────────────────────────────────────────────

// POST /api/groups/:groupId/participants — nothing to fill in: the code is drawn.
async function addParticipant(req, res) {
  const { groupId } = req.group;
  if (await Participant.countDocuments({ groupId }) >= MAX_PARTICIPANTS) return res.status(409).json({ error: 'Too many participants' });
  for (let tries = 0; tries < 20; tries += 1) {
    try {
      const participant = await Participant.create({ groupId, code: drawParticipantCode() });
      return res.status(201).json((await describeParticipants([participant]))[0]);
    } catch (err) {
      // That code is taken in this group: draw another.
      if (err.code !== 11000) throw err;
    }
  }
  throw new Error('no free participant code');
}

// DELETE …/participants/:participantId
async function removeParticipant(req, res) {
  return res.json({ erased: await eraseParticipant(req.participant, 'owner') });
}

// POST …/participants/:participantId/invite — replaces the one before.
async function inviteGuardian(req, res) {
  const gaps = requesterGaps(req.body || {});
  if (gaps.length) return res.status(400).json({ error: `Missing or invalid: ${gaps.join(', ')}` });
  const { groupId, participantId } = req.participant;
  await Invite.deleteMany({ participantId });
  return res.status(201).json(await drawInvite({
    kind: 'guardian',
    groupId,
    participantId,
    invitedBy: req.user.userId,
    conductor: text(req.body.conductor, 120),
    contact: text(req.body.contact, 120),
  }));
}

/** From here on it waits for a guardian again: the week starts over. */
const waitAgain = (participantId) => Participant.updateOne({ participantId }, { $set: { waitingSince: new Date() } });

// DELETE …/participants/:participantId/invite
async function cancelInvite(req, res) {
  const { participantId } = req.participant;
  await Invite.deleteMany({ participantId });
  await waitAgain(participantId);
  return res.json({ cancelled: true });
}

/**
 * Stores what a guardian accepted. From the link it waits for a mediator to say
 * who it was; on paper the mediator was there. The code is returned and forgotten.
 */
async function storeConsent({ participant, body, requester, invitedBy, method }) {
  const { participantId, groupId, code } = participant;
  const term = renderTerm({ version: GROUP_VERSION, language: body.language, ...requester });
  const guardianCode = drawGuardianCode();
  const now = new Date();
  const { consentId } = await Consent.create({
    groupId,
    participantId,
    participantCode: code,
    invitedBy,
    guardianName: encrypt(text(body.guardianName, 120)),
    relationship: body.relationship,
    guardianCodeHash: hashGuardianCode(guardianCode),
    term: { version: term.version, language: term.language, ...requester, hash: hashTerm(term) },
    method,
    acceptedAt: now,
    ...(method === 'paper' ? { confirmedAt: now } : {}),
  });
  // Erased while this was being written: nothing may point at a child who is gone.
  if (!await Participant.exists({ participantId })) {
    await Consent.deleteOne({ consentId });
    return null;
  }
  return { consentId, guardianCode };
}

/** One permission at a time. The codes of those before stop working with them. */
async function replaceOlder({ consentId, participantId }) {
  const older = { participantId, consentId: { $ne: consentId } };
  await Consent.updateMany({ ...older, revokedAt: null }, { $set: { revokedAt: new Date(), revokedBy: 'renewed' } });
  await Consent.updateMany(older, { $set: { guardianCodeHash: '' } });
}

// POST …/participants/:participantId/consent — signed on paper, in front of the mediator.
async function registerPaper(req, res) {
  const body = req.body || {};
  const gaps = [...acceptanceGaps(body), ...requesterGaps(body), body.guardianChecked !== true && 'guardianChecked'].filter(Boolean);
  if (gaps.length) return res.status(400).json({ error: `Missing or invalid: ${gaps.join(', ')}` });
  if (body.termVersion !== GROUP_VERSION) return res.status(409).json({ error: 'The term has changed. Read it again.' });
  const { participantId } = req.participant;
  const stored = await storeConsent({
    participant: req.participant,
    body,
    requester: { conductor: text(body.conductor, 120), contact: text(body.contact, 120) },
    invitedBy: req.user.userId,
    method: 'paper',
  });
  if (!stored) return res.status(404).json(NOT_FOUND);
  await replaceOlder({ consentId: stored.consentId, participantId });
  await Invite.deleteMany({ participantId });
  return res.status(201).json({ guardianCode: stored.guardianCode });
}

const latest = (participantId, extra = {}) => Consent.findOne({ participantId, ...extra }).sort({ acceptedAt: -1 }).lean();
const pendingOf = (participantId) => latest(participantId, { confirmedAt: null, revokedAt: null });

/** The name is for whoever asked for the permission, and for the owner. */
const maySeeGuardian = (req, consent) => req.isOwner || consent.invitedBy === req.user.userId;
const NOT_YOURS = { error: 'Only the owner of the group or whoever invited can do this' };

// GET …/participants/:participantId/guardian
async function getGuardian(req, res) {
  const { participantId, groupId } = req.participant;
  const consent = await pendingOf(participantId) || await latest(participantId);
  if (!consent) return res.status(404).json(NOT_FOUND);
  if (!maySeeGuardian(req, consent)) return res.status(403).json(NOT_YOURS);
  await noteGroup(groupId, roleHere(req), 'guardian_viewed', { actorId: req.user.userId });
  return res.json({
    consentId: consent.consentId,
    guardianName: decrypt(consent.guardianName),
    relationship: consent.relationship,
    acceptedAt: consent.acceptedAt,
    confirmed: Boolean(consent.confirmedAt),
    revokedAt: consent.revokedAt,
    method: consent.method,
    term: renderTerm(consent.term),
  });
}

// POST …/participants/:participantId/confirm — { consentId, isGuardian }
async function confirmGuardian(req, res) {
  const { participantId, groupId } = req.participant;
  const { consentId, isGuardian } = req.body || {};
  if (typeof isGuardian !== 'boolean') return res.status(400).json({ error: 'isGuardian is required' });
  const consent = await pendingOf(participantId);
  // The one that was read, not another that arrived since.
  if (!consent || consent.consentId !== consentId) return res.status(409).json({ error: 'Nothing to confirm' });
  if (!maySeeGuardian(req, consent)) return res.status(403).json(NOT_YOURS);
  const waiting = { consentId: consent.consentId, confirmedAt: null, revokedAt: null };
  if (!isGuardian) {
    // Never was a permission, so there is nothing to keep a proof of.
    await Consent.deleteOne(waiting);
    await waitAgain(participantId);
    return res.json({ confirmed: false });
  }
  const { modifiedCount } = await Consent.updateOne(waiting, { $set: { confirmedAt: new Date() } });
  if (!modifiedCount) return res.status(409).json({ error: 'Nothing to confirm' });
  await replaceOlder(consent);
  await noteGroup(groupId, roleHere(req), 'consent_confirmed', { actorId: req.user.userId });
  return res.json({ confirmed: true });
}

// POST …/participants/:participantId/revoke — the guardian asked in person. Any
// mediator may stop it; erasing is the DELETE above, for the owner.
async function stopParticipant(req, res) {
  const { participantId } = req.participant;
  await revoke(req.participant, 'mediator');
  await Invite.deleteMany({ participantId });
  return res.json({ revoked: true });
}

module.exports = {
  listGroups, createGroup, getTerm, getGroup, renameGroup, closeGroup,
  inviteMediator, joinGroup, removeMediator, offerGroup, acceptGroup,
  addParticipant, removeParticipant, inviteGuardian, cancelInvite, registerPaper, getGuardian, confirmGuardian, stopParticipant,
  storeConsent, waitAgain,
};
