const Consent = require('../models/Consent');
const Session = require('../models/Session');
const Story = require('../models/Story');
const { CHOICE_VERSIONS } = require('../consent/terms');
const { SESSION_MONTHS, addMonths } = require('./sessionRetention');
const { MAX_EVENTS, cleanEvent, isFinal, isInteraction } = require('./sessionData');

/**
 * Writing a session, whoever it belongs to. Both functions answer the request,
 * and both take a way to ask whether the consent still holds rather than an
 * answer: it is asked again after writing, because it can end in between.
 */
const HOUR_MS = 60 * 60 * 1000;
const NO_CONSENT = { error: 'There is no active consent for this participant' };

async function startSession(req, res, {
  storyId, consent, belongsTo, activeConsent, mode = req.body?.mode, onStarted,
}) {
  const { appVersion } = req.body || {};
  if (!['browser', 'ar'].includes(mode)) return res.status(400).json({ error: 'Invalid mode' });
  // The hour, not the minute: the exact time could be matched to a timetable.
  const startedAt = new Date(Math.floor(Date.now() / HOUR_MS) * HOUR_MS);
  const story = await Story.findOne({ storyId }).select('version').lean();
  const recordsChoices = CHOICE_VERSIONS.has(consent.term?.version);
  const session = await Session.create({
    ...belongsTo,
    storyId,
    participantCode: consent.participantCode,
    consentId: consent.consentId,
    mode,
    appVersion: typeof appVersion === 'string' && /^[\w.]{1,40}$/.test(appVersion) ? appVersion : '',
    storyVersion: story?.version || 0,
    recordsChoices,
    startedAt,
    endedAt: startedAt,
    expiresAt: addMonths(startedAt, SESSION_MONTHS),
  });
  // Withdrawn while this was being written: the erasing had nothing to find yet.
  if (!await activeConsent()) {
    await Session.deleteOne({ _id: session._id });
    return res.status(403).json(NO_CONSENT);
  }
  // Ended while this was being written: whoever ended it found no session to
  // close, and an empty one would stay open for good.
  if (onStarted && !await onStarted(session)) {
    await Session.deleteOne({ _id: session._id });
    return res.status(410).json({ error: 'This access has ended' });
  }
  await Consent.updateOne({ consentId: consent.consentId }, { $set: { lastSessionAt: startedAt } });
  // The player sends no choice at all to a session that may not keep them.
  return res.status(201).json({ sessionId: session._id, recordsChoices });
}

/**
 * { from, events } — `from` is how many events the player already knows are
 * stored. A send whose answer got lost is repeated, and without it the same
 * pause would count twice.
 */
async function appendEvents(req, res, { filter, activeConsent, onStored }) {
  const { from, events: sent } = req.body || {};
  if (!Number.isInteger(from) || from < 0 || !Array.isArray(sent) || !sent.length || sent.length > 500) {
    return res.status(400).json({ error: 'Invalid events' });
  }
  const events = sent.map(cleanEvent);
  if (events.includes(null)) return res.status(400).json({ error: 'Invalid events' });

  const session = await Session.findOne(filter).lean();
  if (!session) return res.status(404).json({ error: 'Session not found' });
  // Asked every time, so withdrawing stops a session that is still open.
  if (!await activeConsent(session)) return res.status(403).json(NO_CONSENT);
  // Refused rather than dropped: a player that sends these where the consent
  // does not name them is wrong, and dropping would put `from` out of step.
  if (!session.recordsChoices && events.some(isInteraction)) {
    return res.status(400).json({ error: 'This session does not record choices' });
  }

  const stored = session.events.length;
  if (from > stored) return res.status(409).json({ error: 'Events missing in between', count: stored });
  const fresh = events.slice(stored - from);
  if (!fresh.length) return res.json({ count: stored });
  if (isFinal(session.events[stored - 1])) return res.status(410).json({ error: 'Session already ended' });
  if (stored + fresh.length > MAX_EVENTS) return res.status(413).json({ error: 'Too many events' });

  const last = Math.max(...fresh.map((e) => e.t)) * 1000;
  const { modifiedCount } = await Session.updateOne(
    // Its size again: two sends at once must not both go in.
    { ...filter, events: { $size: stored } },
    { $push: { events: { $each: fresh } }, $max: { endedAt: new Date(session.startedAt.getTime() + last) } },
  );
  if (!modifiedCount) return res.status(409).json({ error: 'Session changed meanwhile' });
  if (onStored) await onStored(fresh);
  return res.json({ count: stored + fresh.length });
}

module.exports = { NO_CONSENT, startSession, appendEvents };
