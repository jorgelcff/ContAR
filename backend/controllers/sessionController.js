const Consent = require('../models/Consent');
const Session = require('../models/Session');
const Story = require('../models/Story');
const User = require('../models/User');
const { mayRecord } = require('../config/recording');
const { isActive } = require('./consentController');
const { SESSION_MONTHS, addMonths, note } = require('../utils/sessionRetention');
const { MAX_EVENTS, cleanEvent, isFinal, summary, withEvents, toCsv } = require('../utils/sessionData');

const LIST_LIMIT = 200;
const HOUR_MS = 60 * 60 * 1000;

async function activeConsent(consentId, ownerId) {
  const consent = await Consent.findOne({ consentId: String(consentId || ''), ownerId, participantCode: { $ne: '' } }).lean();
  return isActive(consent) ? consent : null;
}
const NO_CONSENT = { error: 'There is no active consent for this participant' };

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
  const { mode, consentId, appVersion } = req.body || {};
  const storyId = String(req.body?.storyId || '');
  if (!['browser', 'ar'].includes(mode)) return res.status(400).json({ error: 'Invalid mode' });
  const [story, consent] = await Promise.all([Story.exists({ storyId, ownerId }), activeConsent(consentId, ownerId)]);
  if (!story) return res.status(404).json({ error: 'Story not found' });
  if (!consent) return res.status(403).json(NO_CONSENT);

  // The hour, not the minute: the exact time could be matched to a timetable.
  const startedAt = new Date(Math.floor(Date.now() / HOUR_MS) * HOUR_MS);
  const session = await Session.create({
    ownerId,
    storyId,
    participantCode: consent.participantCode,
    consentId: consent.consentId,
    mode,
    appVersion: typeof appVersion === 'string' && /^[\w.]{1,40}$/.test(appVersion) ? appVersion : '',
    startedAt,
    endedAt: startedAt,
    expiresAt: addMonths(startedAt, SESSION_MONTHS),
  });
  // Withdrawn while this was being written: the erasing had nothing to find yet.
  if (!await activeConsent(consentId, ownerId)) {
    await Session.deleteOne({ _id: session._id });
    return res.status(403).json(NO_CONSENT);
  }
  await Consent.updateOne({ consentId: consent.consentId }, { $set: { lastSessionAt: startedAt } });
  return res.status(201).json({ sessionId: session._id });
}

/**
 * POST /api/sessions/:id/events — { from, events }.
 *
 * `from` is how many events the player already knows are stored. A send whose
 * answer got lost is repeated, and without it the same pause would count twice.
 */
async function addEvents(req, res) {
  const ownerId = req.user.userId;
  const { from, events: sent } = req.body || {};
  if (!Number.isInteger(from) || from < 0 || !Array.isArray(sent) || !sent.length || sent.length > 500) {
    return res.status(400).json({ error: 'Invalid events' });
  }
  const events = sent.map(cleanEvent);
  if (events.includes(null)) return res.status(400).json({ error: 'Invalid events' });

  const session = await Session.findOne({ _id: String(req.params.id), ownerId }).lean();
  if (!session) return res.status(404).json({ error: 'Session not found' });
  // Asked every time, so withdrawing stops a session that is still open.
  if (!await activeConsent(session.consentId, ownerId)) return res.status(403).json(NO_CONSENT);

  const stored = session.events.length;
  if (from > stored) return res.status(409).json({ error: 'Events missing in between', count: stored });
  const fresh = events.slice(stored - from);
  if (!fresh.length) return res.json({ count: stored });
  if (isFinal(session.events[stored - 1])) return res.status(410).json({ error: 'Session already ended' });
  if (stored + fresh.length > MAX_EVENTS) return res.status(413).json({ error: 'Too many events' });

  const last = Math.max(...fresh.map((e) => e.t)) * 1000;
  const { modifiedCount } = await Session.updateOne(
    // Its size again: two sends at once must not both go in.
    { _id: session._id, ownerId, events: { $size: stored } },
    { $push: { events: { $each: fresh } }, $max: { endedAt: new Date(session.startedAt.getTime() + last) } },
  );
  if (!modifiedCount) return res.status(409).json({ error: 'Session changed meanwhile' });
  return res.json({ count: stored + fresh.length });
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
