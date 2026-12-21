const Consent = require('../models/Consent');
const Session = require('../models/Session');
const Story = require('../models/Story');
const User = require('../models/User');
const { mayRecord } = require('../config/recording');
const { isActive } = require('../utils/groupData');
const { note } = require('../utils/sessionRetention');
const { summary, withEvents, toCsv } = require('../utils/sessionData');
const { NO_CONSENT, startSession, appendEvents } = require('../utils/recordingFlow');

const LIST_LIMIT = 200;

async function activeConsent(consentId, ownerId) {
  const consent = await Consent.findOne({ consentId: String(consentId || ''), ownerId, participantCode: { $ne: '' } }).lean();
  return isActive(consent) ? consent : null;
}

// GET /api/sessions/access — may this account record, and is there anything to look at?
async function getAccess(req, res) {
  const ownerId = req.user.userId;
  const [user, consent, session] = await Promise.all([
    User.findById(ownerId).select('email emailVerified').lean(),
    Consent.exists({ ownerId, participantCode: { $ne: '' } }),
    Session.exists({ ownerId }),
  ]);
  return res.json({ enabled: mayRecord(user), hasData: Boolean(consent || session) });
}

// POST /api/sessions
async function createSession(req, res) {
  const ownerId = req.user.userId;
  const { consentId } = req.body || {};
  const storyId = String(req.body?.storyId || '');
  const [story, consent] = await Promise.all([Story.exists({ storyId, ownerId }), activeConsent(consentId, ownerId)]);
  if (!story) return res.status(404).json({ error: 'Story not found' });
  if (!consent) return res.status(403).json(NO_CONSENT);

  return startSession(req, res, {
    storyId, consent, belongsTo: { ownerId }, activeConsent: () => activeConsent(consentId, ownerId),
  });
}

// POST /api/sessions/:id/events
function addEvents(req, res) {
  const ownerId = req.user.userId;
  return appendEvents(req, res, {
    filter: { _id: String(req.params.id), ownerId },
    activeConsent: (session) => activeConsent(session.consentId, ownerId),
  });
}

const ofStory = (req) => ({ ownerId: req.user.userId, storyId: String(req.query.storyId || '') });

// GET /api/sessions?storyId=
async function listSessions(req, res) {
  const filter = ofStory(req);
  const [sessions, total] = await Promise.all([
    Session.find(filter).sort({ startedAt: -1 }).limit(LIST_LIMIT).lean(),
    Session.countDocuments(filter),
  ]);
  return res.json({ sessions: sessions.map(summary), total });
}

// GET /api/sessions/:id
async function getSession(req, res) {
  const session = await Session.findOne({ _id: String(req.params.id), ownerId: req.user.userId }).lean();
  if (!session) return res.status(404).json({ error: 'Session not found' });
  return res.json(withEvents(session));
}

// GET /api/sessions/export?storyId=&format=csv|json
async function exportSessions(req, res) {
  const filter = ofStory(req);
  const sessions = await Session.find(filter).sort({ startedAt: 1 }).lean();
  await note(filter.ownerId, 'owner', 'export', sessions.length);
  if (req.query.format === 'csv') return res.type('text/csv').send(toCsv(sessions));
  return res.json({ storyId: filter.storyId, sessions: sessions.map(withEvents) });
}

async function erase(res, filter) {
  const { deletedCount } = await Session.deleteMany(filter);
  if (deletedCount) await note(filter.ownerId, 'owner', 'erase', deletedCount);
  return res.json({ deleted: deletedCount });
}

// DELETE /api/sessions/:id
async function deleteSession(req, res) {
  const filter = { _id: String(req.params.id), ownerId: req.user.userId };
  if (!await Session.exists(filter)) return res.status(404).json({ error: 'Session not found' });
  return erase(res, filter);
}

// DELETE /api/sessions?storyId=
async function deleteStorySessions(req, res) {
  if (!req.query.storyId) return res.status(400).json({ error: 'storyId is required' });
  return erase(res, ofStory(req));
}

module.exports = {
  getAccess, createSession, addEvents, listSessions, getSession, exportSessions, deleteSession, deleteStorySessions,
};
