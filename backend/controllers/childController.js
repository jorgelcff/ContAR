const Consent = require('../models/Consent');
const Group = require('../models/Group');
const Participant = require('../models/Participant');
const PlayPass = require('../models/PlayPass');
const Session = require('../models/Session');
const Story = require('../models/Story');
const { isActive, describeParticipants } = require('../utils/groupData');
const { reaches, storiesOf } = require('../utils/groupStories');
const { noteGroup } = require('../utils/sessionRetention');
const { cleanProfile, progress, summary, withEvents, toCsv } = require('../utils/sessionData');
const { startSession, appendEvents } = require('../utils/recordingFlow');
const { choicesOf } = require('../utils/choiceSummary');
const { passStatus } = require('../utils/playPass');
const { INTERACTION_EVENTS } = require('../models/Session');

/** What a mediator does with a child whose guardian said yes. */

const LIST_LIMIT = 200;
const MAX_STORIES = 100;
const NOT_FOUND = { error: 'Not found' };
const NO_CONSENT = { error: 'There is no active consent for this participant' };

async function activeConsentOf(participantId) {
  const consent = await Consent.findOne({ participantId, confirmedAt: { $ne: null } }).sort({ acceptedAt: -1 }).lean();
  return isActive(consent) ? consent : null;
}

/** For whatever keeps something about the child. */
async function requireActive(req, res, next) {
  req.consent = await activeConsentOf(req.participant.participantId);
  if (!req.consent) return res.status(409).json(NO_CONSENT);
  return next();
}

const sessionsOf = (req) => ({ groupId: req.group.groupId, participantId: req.participant.participantId });

// GET /api/groups/:groupId/participants/:participantId
async function getChild(req, res) {
  const { participant, group } = req;
  const [[described], sessions, pass] = await Promise.all([
    describeParticipants([participant]),
    Session.find(sessionsOf(req)).sort({ startedAt: -1 }).lean(),
    // The last one, open or not: a reloaded panel can watch and end it, and ask
    // about the settings once it is over. Its code is not kept, so it cannot be
    // shown again. Passes are gone a day after they were made.
    PlayPass.findOne({ participantId: participant.participantId }).sort({ createdAt: -1 }).lean(),
  ]);
  const own = participant.stories || [];
  const shared = group.stories || [];
  const stories = await storiesOf(group, [...new Set([...own, ...shared, ...sessions.map((s) => s.storyId)])]);
  const titled = (session) => ({ ...summary(session), storyTitle: stories.get(session.storyId).title });
  // Only the stories where something was chosen or tapped, with what their
  // options were, so a changed or removed option is told as it was.
  const answered = [...new Set(sessions.filter((s) => s.events.some((e) => INTERACTION_EVENTS.includes(e.type))).map((s) => s.storyId))];
  const graphs = new Map((answered.length
    ? await Story.find({ storyId: { $in: answered } }).select('storyId scenes.nodeId scenes.interaction retiredOptions version').lean()
    : []).map((s) => [s.storyId, s]));
  return res.json({
    ...described,
    groupId: group.groupId,
    groupName: group.name,
    isOwner: req.isOwner,
    suspended: Boolean(group.frozenAt),
    settings: participant.settings || null,
    stories: own.map((id) => stories.get(id)),
    groupStories: shared.map((id) => stories.get(id)),
    progress: progress(sessions, (id) => stories.get(id).title),
    choices: choicesOf(sessions, graphs, (id) => stories.get(id).title),
    sessions: sessions.slice(0, LIST_LIMIT).map(titled),
    lastPass: pass ? passStatus(pass) : null,
  });
}

// PUT …/settings — { settings }, or null to go back to the player's own.
async function setSettings(req, res) {
  const settings = req.body?.settings ? cleanProfile(req.body.settings) : null;
  await Participant.updateOne({ participantId: req.participant.participantId }, { $set: { settings } });
  // Withdrawn while this was being written.
  if (!await activeConsentOf(req.participant.participantId)) {
    await Participant.updateOne({ participantId: req.participant.participantId }, { $set: { settings: null } });
    return res.status(409).json(NO_CONSENT);
  }
  return res.json({ settings });
}

// ── Stories, for the whole group or for one child ─────────────────────────

/** Whoever assigns must be able to open it, or an id would be enough to learn a draft's title. */
async function assign(req, res, model, filter, current, stillAllowed = async () => true) {
  const storyId = String(req.body?.storyId || '');
  const story = await Story.findOne({ storyId }).select('storyId ownerId isPublic').lean();
  const known = story?.isPublic || story?.ownerId === req.user.userId;
  if (!known || !reaches(req.group, story)) return res.status(404).json({ error: 'Story not found' });
  if (current.length >= MAX_STORIES) return res.status(409).json({ error: 'Too many stories' });
  await model.updateOne(filter, { $addToSet: { stories: storyId } });
  if (!await stillAllowed()) {
    await model.updateOne(filter, { $pull: { stories: storyId } });
    return res.status(409).json(NO_CONSENT);
  }
  return res.status(201).json((await storiesOf(req.group, [storyId])).get(storyId));
}
async function unassign(req, res, model, filter) {
  await model.updateOne(filter, { $pull: { stories: String(req.params.storyId) } });
  return res.json({ removed: true });
}
const theGroup = (req) => ({ groupId: req.group.groupId });
const theChild = (req) => ({ participantId: req.participant.participantId });

// POST and DELETE /api/groups/:groupId/stories
const assignToGroup = (req, res) => assign(req, res, Group, theGroup(req), req.group.stories || []);
const unassignFromGroup = (req, res) => unassign(req, res, Group, theGroup(req));
// POST and DELETE …/participants/:participantId/stories
// Asked again once written: withdrawing empties these, and may have just done so.
const assignToChild = (req, res) => assign(
  req, res, Participant, theChild(req), req.participant.stories || [], () => activeConsentOf(req.participant.participantId),
);
const unassignFromChild = (req, res) => unassign(req, res, Participant, theChild(req));

// ── Sessions ──────────────────────────────────────────────────────────────

// POST …/sessions — { storyId, mode, appVersion, childAssent }
async function createSession(req, res) {
  const { consent, group, participant } = req;
  const storyId = String(req.body?.storyId || '');
  const story = await Story.findOne({ storyId }).select('ownerId isPublic').lean();
  const assigned = [...(group.stories || []), ...(participant.stories || [])].includes(storyId);
  if (!assigned || !reaches(group, story)) return res.status(404).json({ error: 'Story not found' });

  // Asked once, before anything is recorded. There is no way to send a "no":
  // the player then simply does not record.
  if (!consent.childAssent) {
    const { childAssent } = req.body;
    if (!['yes', 'not_possible'].includes(childAssent)) {
      return res.status(409).json({ error: 'The child has not been asked yet', askChild: true });
    }
    await Consent.updateOne({ consentId: consent.consentId }, { $set: { childAssent } });
  }
  return startSession(req, res, {
    storyId,
    consent,
    belongsTo: { groupId: group.groupId, participantId: participant.participantId },
    activeConsent: () => activeConsentOf(participant.participantId),
  });
}

// POST …/sessions/:sessionId/events
function addEvents(req, res) {
  return appendEvents(req, res, {
    filter: { ...sessionsOf(req), _id: String(req.params.sessionId) },
    activeConsent: () => activeConsentOf(req.participant.participantId),
  });
}

const oneSession = (req) => Session.findOne({ ...sessionsOf(req), _id: String(req.params.sessionId) }).lean();

// GET …/sessions/:sessionId
async function getSession(req, res) {
  const session = await oneSession(req);
  return session ? res.json(withEvents(session)) : res.status(404).json(NOT_FOUND);
}

// DELETE …/sessions/:sessionId
async function deleteSession(req, res) {
  const { deletedCount } = await Session.deleteOne({ ...sessionsOf(req), _id: String(req.params.sessionId) });
  if (!deletedCount) return res.status(404).json(NOT_FOUND);
  await noteGroup(req.group.groupId, 'owner', 'erase', { sessions: 1, actorId: req.user.userId });
  return res.json({ deleted: 1 });
}

// GET …/export?format=csv|json — codes only: no guardian, no group name.
async function exportChild(req, res) {
  const sessions = await Session.find(sessionsOf(req)).sort({ startedAt: 1 }).lean();
  await noteGroup(req.group.groupId, 'owner', 'export', { sessions: sessions.length, actorId: req.user.userId });
  if (req.query.format === 'csv') return res.type('text/csv').send(toCsv(sessions));
  return res.json({ participantCode: req.participant.code, sessions: sessions.map(withEvents) });
}

module.exports = {
  requireActive, getChild, setSettings,
  assignToGroup, unassignFromGroup, assignToChild, unassignFromChild,
  createSession, addEvents, getSession, deleteSession, exportChild,
};
