const Consent = require('../models/Consent');
const Group = require('../models/Group');
const Invite = require('../models/Invite');
const Participant = require('../models/Participant');
const { eraseParticipant, noteGroup, DAY_MS } = require('./sessionRetention');

const INVITE_DAYS = 7;
/** To say it was the guardian, and for someone to take a suspended group over. */
const GRACE_DAYS = 30;

/** The group and everything about its children. What is left is the proof of each consent, with nobody in it. */
async function eraseGroup(group, by, actorId = '') {
  const { groupId } = group;
  // The way in first, so nothing new arrives behind what is being erased.
  await Group.deleteOne({ groupId });
  await Invite.deleteMany({ groupId });
  const participants = await Participant.find({ groupId }).lean();
  for (const participant of participants) await eraseParticipant(participant, by);
  await noteGroup(groupId, by, 'group_closed', { actorId });
  return participants.length;
}

/** What nobody finished: codes never authorised, acceptances never confirmed, groups nobody took over. */
async function sweepGroups(now = new Date()) {
  const ago = (days) => new Date(now - days * DAY_MS);
  for (const group of await Group.find({ frozenAt: { $ne: null, $lt: ago(GRACE_DAYS) } }).lean()) {
    await eraseGroup(group, 'expired');
  }
  await Consent.deleteMany({
    participantId: { $nin: ['', null] }, confirmedAt: null, revokedAt: null, acceptedAt: { $lt: ago(GRACE_DAYS) },
  });
  let swept = 0;
  for (const { participantId } of await Participant.find({ waitingSince: { $lt: ago(INVITE_DAYS) } }).select('participantId').lean()) {
    if (await Consent.exists({ participantId }) || await Invite.exists({ participantId, expiresAt: { $gt: now } })) continue;
    await Participant.deleteOne({ participantId });
    swept += 1;
  }
  return swept;
}

module.exports = { INVITE_DAYS, eraseGroup, sweepGroups };
