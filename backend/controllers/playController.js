const Consent = require('../models/Consent');
const Group = require('../models/Group');
const Participant = require('../models/Participant');
const PlayPass = require('../models/PlayPass');
const Scene = require('../models/Scene');
const Session = require('../models/Session');
const Story = require('../models/Story');
const { recordingConfigured } = require('../config/recording');
const { isActive } = require('../utils/groupData');
const { reaches } = require('../utils/groupStories');
const { cleanProfile, isFinal } = require('../utils/sessionData');
const { startSession, appendEvents } = require('../utils/recordingFlow');
const { drawSecret, hashSecret, SECRET_RE, passStatus } = require('../utils/playPass');
const { viewerCopy } = require('./storyController');

/**
 * The mediated session (docs/mediacao.md, section 6): the mediator starts it
 * from the panel; a device, the mediator's own or another one through a QR
 * code, plays it without the mediator's account. That device may read one
 * story and send one session's events, nothing else, and only while the
 * access lasts: until the story ends, four hours, a reload, or the mediator
 * ending it.
 */

const DAY_MS = 24 * 60 * 60 * 1000;
const GONE = { error: 'This access has ended' };

async function activeConsentOf(participantId) {
  const consent = await Consent.findOne({ participantId, confirmedAt: { $ne: null } }).sort({ acceptedAt: -1 }).lean();
  return isActive(consent) ? consent : null;
}

/** Ends it, once: the first reason is the one kept. */
const endPass = (passId, reason) => PlayPass.updateOne(
  { _id: passId, endedAt: null }, { $set: { endedAt: new Date(), endReason: reason } },
);

/** The story, still assigned and still reaching the group. */
async function storyFor(pass) {
  const [group, participant, story] = await Promise.all([
    Group.findOne({ groupId: pass.groupId }).lean(),
    Participant.findOne({ participantId: pass.participantId, groupId: pass.groupId }).lean(),
    Story.findOne({ storyId: pass.storyId }).lean(),
  ]);
  // Whoever made it must still be one of the mediators: taking someone out
  // of the group takes the codes they handed out with them.
  if (!group || group.frozenAt || !participant) return null;
  if (!group.mediators.some((m) => m.userId === pass.createdBy)) return null;
  const assigned = [...(group.stories || []), ...(participant.stories || [])].includes(pass.storyId);
  return assigned && reaches(group, story) ? { group, participant, story } : null;
}

// ── For the mediator, under /api/groups/:groupId/participants/:participantId ──

// POST …/passes — { storyId, mode, childAssent }
async function createPass(req, res) {
  const { group, participant, consent } = req;
  const storyId = String(req.body?.storyId || '');
  const mode = req.body?.mode;
  if (!['browser', 'ar'].includes(mode)) return res.status(400).json({ error: 'Invalid mode' });
  const assigned = [...(group.stories || []), ...(participant.stories || [])].includes(storyId);
  const story = await Story.findOne({ storyId }).select('ownerId isPublic').lean();
  if (!assigned || !reaches(group, story)) return res.status(404).json({ error: 'Story not found' });

  // Asked once, before anything is recorded, as for any session of this child.
  if (!consent.childAssent) {
    const { childAssent } = req.body;
    if (!['yes', 'not_possible'].includes(childAssent)) {
      return res.status(409).json({ error: 'The child has not been asked yet', askChild: true });
    }
    await Consent.updateOne({ consentId: consent.consentId }, { $set: { childAssent } });
  }

  // One at a time for a child: a new one replaces any still open.
  await PlayPass.updateMany(
    { participantId: participant.participantId, endedAt: null },
    { $set: { endedAt: new Date(), endReason: 'replaced' } },
  );
  const code = drawSecret();
  const now = Date.now();
  const pass = await PlayPass.create({
    groupId: group.groupId,
    participantId: participant.participantId,
    storyId,
    mode,
    createdBy: req.user.userId,
    codeHash: hashSecret(code),
    claimBy: new Date(now + PlayPass.CLAIM_MS),
    expiresAt: new Date(now + DAY_MS),
  });
  return res.status(201).json({ ...passStatus(pass), code });
}

const passOf = (req) => PlayPass.findOne({
  _id: String(req.params.passId), groupId: req.group.groupId, participantId: req.participant.participantId,
}).lean();

// GET …/passes/:passId
async function getPass(req, res) {
  const pass = await passOf(req);
  return pass ? res.json(passStatus(pass)) : res.status(404).json({ error: 'Not found' });
}

/** The last word in a session the device can no longer send: stopped, or left. */
async function stopSession(sessionId, type = 'recording_stopped') {
  // Again if the device's last events went in meanwhile: after the access ended
  // nothing new comes, so there is little to try for.
  for (let tries = 0; tries < 5; tries += 1) {
    const session = await Session.findById(sessionId).lean();
    if (!session || isFinal(session.events[session.events.length - 1])) return;
    const last = session.events[session.events.length - 1];
    const t = Math.max(last?.t || 0, Math.round((Date.now() - session.startedAt.getTime()) / 1000));
    const event = { type, scene: last?.scene || 0, t: Math.min(t, 12 * 60 * 60) };
    const { modifiedCount } = await Session.updateOne(
      { _id: sessionId, events: { $size: session.events.length } },
      { $push: { events: event }, $max: { endedAt: new Date(session.startedAt.getTime() + event.t * 1000) } },
    );
    if (modifiedCount) return;
  }
}

// POST …/passes/:passId/end
async function endByMediator(req, res) {
  const pass = await passOf(req);
  if (!pass) return res.status(404).json({ error: 'Not found' });
  await endPass(pass._id, 'mediator');
  // Read after ending it: the device may have opened its session in between.
  const ended = await PlayPass.findById(pass._id).lean();
  if (ended.sessionId) await stopSession(ended.sessionId);
  return res.json(passStatus(ended));
}

// ── For the device, under /api/play, with no account ───────────────────────

// POST /api/play/claim — { code }: once, within ten minutes.
async function claim(req, res) {
  const code = String(req.body?.code || '');
  if (!recordingConfigured() || !SECRET_RE.test(code)) return res.status(404).json({ error: 'Not found' });
  const token = drawSecret();
  const now = new Date();
  // In one step, so two devices reading the same code cannot both get in.
  const pass = await PlayPass.findOneAndUpdate(
    { codeHash: hashSecret(code), claimedAt: null, endedAt: null, claimBy: { $gt: now } },
    { $set: { claimedAt: now, tokenHash: hashSecret(token), endsAt: new Date(now.getTime() + PlayPass.LIFE_MS) } },
    { returnDocument: 'after' },
  ).lean();
  if (!pass) return res.status(404).json({ error: 'Not found' });
  const found = await storyFor(pass);
  if (!found || !await activeConsentOf(pass.participantId)) {
    await endPass(pass._id, found ? 'consent' : 'replaced');
    return res.status(404).json({ error: 'Not found' });
  }
  // The child's settings, and nothing else about them: no code, no name.
  return res.json({
    token,
    storyId: pass.storyId,
    mode: pass.mode,
    endsAt: pass.endsAt,
    settings: found.participant.settings ? cleanProfile(found.participant.settings) : null,
  });
}

/** Authorization: Pass <token>. Ends the access when its four hours are over. */
async function requirePass(req, res, next) {
  const [scheme, token] = String(req.get('Authorization') || '').split(' ');
  if (scheme !== 'Pass' || !SECRET_RE.test(token || '')) return res.status(401).json({ error: 'No access' });
  const pass = await PlayPass.findOne({ tokenHash: hashSecret(token) }).lean();
  if (!pass) return res.status(401).json({ error: 'No access' });
  if (pass.endedAt) return res.status(410).json(GONE);
  if (pass.endsAt.getTime() <= Date.now()) {
    await endPass(pass._id, 'expired');
    if (pass.sessionId) await stopSession(pass.sessionId);
    return res.status(410).json(GONE);
  }
  req.pass = pass;
  return next();
}

// GET /api/play/story
async function getStory(req, res) {
  const found = await storyFor(req.pass);
  if (!found) return res.status(404).json({ error: 'Story not found' });
  return res.json(await viewerCopy(found.story));
}

// GET /api/play/scene/:sceneId — only one of this story's own scenes.
async function getScene(req, res) {
  const found = await storyFor(req.pass);
  const sceneId = String(req.params.sceneId);
  if (!found || !found.story.scenes.some((s) => s.sceneId === sceneId)) return res.status(404).json({ error: 'Scene not found' });
  // The author's scenes only, as for a published story: a story may list any id.
  const scene = await Scene.findOne({ sceneId, ownerId: found.story.ownerId }).select('-thumbnail').lean();
  return scene ? res.json(scene) : res.status(404).json({ error: 'Scene not found' });
}

// POST /api/play/session — { appVersion }: the one session of this access.
async function openSession(req, res) {
  const { pass } = req;
  if (pass.sessionId) return res.status(409).json({ error: 'Already open', sessionId: pass.sessionId });
  const consent = await activeConsentOf(pass.participantId);
  if (!consent) return res.status(403).json({ error: 'There is no active consent for this participant' });
  if (!await storyFor(pass)) return res.status(404).json({ error: 'Story not found' });
  return startSession(req, res, {
    storyId: pass.storyId,
    consent,
    mode: pass.mode,
    belongsTo: { groupId: pass.groupId, participantId: pass.participantId },
    activeConsent: () => activeConsentOf(pass.participantId),
    // Only while the access is open: it may have ended since this request came in.
    onStarted: async (session) => (await PlayPass.updateOne(
      { _id: pass._id, sessionId: null, endedAt: null }, { $set: { sessionId: session._id } },
    )).modifiedCount === 1,
  });
}

// POST /api/play/events — { from, events }, to this access's session only.
async function addEvents(req, res) {
  const { pass } = req;
  if (!pass.sessionId) return res.status(404).json({ error: 'Session not found' });
  // Stops being written when the mediator leaves the group, the group is
  // suspended or the story is taken from the child, as it stops being read.
  if (!await storyFor(pass)) return res.status(404).json({ error: 'Session not found' });
  return appendEvents(req, res, {
    filter: { _id: pass.sessionId, participantId: pass.participantId, groupId: pass.groupId },
    activeConsent: () => activeConsentOf(pass.participantId),
    // The story is over, or the page was left: the access goes with it.
    onStored: async (fresh) => {
      const done = fresh.find(isFinal);
      if (done) await endPass(pass._id, done.type === 'story_completed' ? 'completed' : 'left');
    },
  });
}

// POST /api/play/leave — the page is going away (a reload included): nothing comes back to it.
async function leave(req, res) {
  await endPass(req.pass._id, 'left');
  // The device's own last event may be on its way, or lost with the page.
  const { sessionId } = await PlayPass.findById(req.pass._id).lean();
  if (sessionId) await stopSession(sessionId, 'abandoned');
  return res.json({ ended: true });
}

module.exports = {
  createPass, getPass, endByMediator, claim, requirePass, getStory, getScene, openSession, addEvents, leave,
};
