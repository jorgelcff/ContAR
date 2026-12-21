const Consent = require('../models/Consent');
const Session = require('../models/Session');
const Story = require('../models/Story');
const { encrypt, decrypt, drawParticipantCode, drawGuardianCode, hashGuardianCode } = require('../config/recording');
const { CURRENT_VERSION, renderTerm, hashTerm } = require('../consent/terms');
const { childOf, eraseParticipant, revoke, note, noteGroup } = require('../utils/sessionRetention');
const { isActive, isPending, describeMediators } = require('../utils/groupData');
const { text, acceptanceGaps, requesterGaps } = require('../utils/acceptance');
const Group = require('../models/Group');
const { storiesOf } = require('../utils/groupStories');
const Participant = require('../models/Participant');
const { progress, withEvents } = require('../utils/sessionData');

/** What a list may show: no guardian, not even that there is a name. */
const publicFields = (consent) => ({
  consentId: consent.consentId,
  participantCode: consent.participantCode,
  acceptedAt: consent.acceptedAt,
  revokedAt: consent.revokedAt,
  active: isActive(consent),
  method: consent.method,
  childAssent: consent.childAssent,
  termVersion: consent.term.version,
});

// GET /api/consents/term
function getTerm(req, res) {
  return res.json({ term: renderTerm({
    language: req.query.language,
    conductor: text(req.query.conductor, 120),
    contact: text(req.query.contact, 120),
  }) });
}

async function newParticipantCode(ownerId) {
  for (let tries = 0; tries < 20; tries += 1) {
    const code = drawParticipantCode();
    if (!await Consent.exists({ ownerId, participantCode: code })) return code;
  }
  throw new Error('no free participant code');
}

// POST /api/consents
async function createConsent(req, res) {
  const ownerId = req.user.userId;
  const body = req.body || {};
  const guardianName = text(body.guardianName, 120);
  const conductor = text(body.conductor, 120);
  const contact = text(body.contact, 120);
  const missing = [
    ...acceptanceGaps(body),
    ...requesterGaps(body),
    !['screen', 'paper'].includes(body.method) && 'method',
    // Reasonable effort to check it really is the guardian (art. 14, § 5º).
    body.guardianChecked !== true && 'guardianChecked',
    !['yes', 'not_possible'].includes(body.childAssent) && 'childAssent',
  ].filter(Boolean);
  if (missing.length) return res.status(400).json({ error: `Missing or invalid: ${missing.join(', ')}` });
  // The page was open on an older text: what was read is not what would be stored.
  if (body.termVersion !== CURRENT_VERSION) return res.status(409).json({ error: 'The term has changed. Read it again.' });

  let participantCode = text(body.participantCode, 8);
  if (participantCode) {
    if (!await Consent.exists({ ownerId, participantCode })) return res.status(404).json({ error: 'Participant not found' });
    await revoke({ ownerId, participantCode }, 'renewed');
  } else {
    participantCode = await newParticipantCode(ownerId);
  }

  const term = renderTerm({ language: body.language, conductor, contact });
  const guardianCode = drawGuardianCode();
  const consent = await Consent.create({
    ownerId,
    participantCode,
    guardianName: encrypt(guardianName),
    relationship: body.relationship,
    guardianCodeHash: hashGuardianCode(guardianCode),
    term: { version: term.version, language: term.language, conductor, contact, hash: hashTerm(term) },
    method: body.method,
    childAssent: body.childAssent,
  });
  // The only time the code exists outside the guardian's hands.
  return res.status(201).json({ ...publicFields(consent), guardianCode });
}

// GET /api/consents — one row per child: the latest consent.
async function listConsents(req, res) {
  const ownerId = req.user.userId;
  const [consents, counts] = await Promise.all([
    Consent.find({ ownerId, participantCode: { $ne: '' } }).sort({ acceptedAt: -1 }).lean(),
    Session.aggregate([{ $match: { ownerId } }, { $group: { _id: '$participantCode', n: { $sum: 1 } } }]),
  ]);
  const sessions = new Map(counts.map((c) => [c._id, c.n]));
  const latest = new Map();
  for (const consent of consents) {
    if (!latest.has(consent.participantCode)) latest.set(consent.participantCode, consent);
  }
  return res.json({
    participants: [...latest.values()].map((c) => ({ ...publicFields(c), sessionCount: sessions.get(c.participantCode) || 0 })),
  });
}

const ownConsent = (req) => Consent.findOne({
  consentId: String(req.params.id), ownerId: req.user.userId, participantCode: { $ne: '' },
}).lean();

/** With the guardian: only for one consent, opened on purpose. */
const fullFields = (consent) => ({
  ...publicFields(consent),
  guardianName: decrypt(consent.guardianName),
  relationship: consent.relationship,
  term: renderTerm(consent.term),
});

// GET /api/consents/:id
async function getConsent(req, res) {
  const consent = await ownConsent(req);
  if (!consent) return res.status(404).json({ error: 'Consent not found' });
  return res.json(fullFields(consent));
}

/** Erases, unless told in so many words to keep what is there. */
async function withdraw(consent, by, keepSessions) {
  if (keepSessions === true) {
    await revoke(consent, by);
    return { revoked: true, erased: 0 };
  }
  return { revoked: true, erased: await eraseParticipant(consent, by) };
}

// POST /api/consents/:id/revoke
async function revokeConsent(req, res) {
  const consent = await ownConsent(req);
  if (!consent) return res.status(404).json({ error: 'Consent not found' });
  return res.json(await withdraw(consent, 'owner', req.body?.keepSessions));
}

// ── The guardian, with the code and no account ────────────────────────────
// Always in the body of a POST: in an address it would stay in history and logs.

async function byGuardianCode(req) {
  const guardianCodeHash = hashGuardianCode(req.body?.code);
  return guardianCodeHash ? Consent.findOne({ guardianCodeHash, participantCode: { $ne: '' } }).lean() : null;
}

const NO_SUCH_CODE = { error: 'Code not found' };

/**
 * Who sees the child's records now. Marked when they came in after the
 * permission was given: the law wants a change like that pointed out (LGPD,
 * art. 8º, § 6º), and there is no address to write to.
 */
async function mediatorsFor(group, { confirmedAt }) {
  return (await describeMediators(group, { contacts: false })).map((m) => ({ ...m, isNew: m.joinedAt > confirmedAt }));
}

/** Everything kept about a child in a group, but not which group, nor that there are others. */
async function groupFields(consent, sessions, titles) {
  const { groupId, participantId } = consent;
  const [group, participant] = await Promise.all([
    Group.findOne({ groupId }).lean(), Participant.findOne({ participantId }).lean(),
  ]);
  if (!group || !participant) return {};
  const assigned = await storiesOf(group, [...new Set([...participant.stories || [], ...group.stories || []])]);
  return {
    mediators: await mediatorsFor(group, consent),
    settings: participant.settings || null,
    stories: consent.revokedAt ? [] : [...assigned.values()].filter((s) => s.available).map((s) => s.title),
    progress: progress(sessions, (storyId) => titles.get(storyId) || ''),
  };
}

// POST /api/guardian/view — and /export, the same thing to be taken away.
async function guardianView(req, res) {
  const consent = await byGuardianCode(req);
  if (!consent) return res.status(404).json(NO_SUCH_CODE);
  // Whoever has the link may not be the guardian, and until a mediator says so
  // this must not open what an earlier permission let be recorded.
  if (isPending(consent)) return res.json({ ...fullFields(consent), pending: true, sessions: [] });
  const { ownerId, groupId } = consent;
  const child = childOf(consent);
  const [sessions, latest] = await Promise.all([
    Session.find(child).sort({ startedAt: -1 }).lean(),
    // An older code still opens the page after a renewal; say what holds now.
    Consent.findOne({ ...child, ...(groupId ? { confirmedAt: { $ne: null } } : {}) }).sort({ acceptedAt: -1 }).lean(),
  ]);
  const stories = await Story.find({ ...(groupId ? {} : { ownerId }), storyId: { $in: [...new Set(sessions.map((s) => s.storyId))] } })
    .select('storyId metadata.title').lean();
  const titles = new Map(stories.map((s) => [s.storyId, s.metadata?.title || '']));
  if (req.path === '/export') {
    if (groupId) await noteGroup(groupId, 'guardian', 'export', { sessions: sessions.length });
    else await note(ownerId, 'guardian', 'export', sessions.length);
  }
  return res.json({
    ...fullFields(latest || consent),
    ...(groupId ? await groupFields(latest || consent, sessions, titles) : {}),
    sessions: sessions.map((s) => ({ ...withEvents(s), storyTitle: titles.get(s.storyId) || '' })),
  });
}

// POST /api/guardian/revoke
async function guardianRevoke(req, res) {
  const consent = await byGuardianCode(req);
  if (!consent) return res.status(404).json(NO_SUCH_CODE);
  // Not confirmed yet: it may take itself back, and nothing else.
  if (isPending(consent)) {
    await Consent.deleteOne({ consentId: consent.consentId });
    return res.json({ revoked: true, erased: 0 });
  }
  return res.json(await withdraw(consent, 'guardian', req.body?.keepSessions));
}

module.exports = {
  getTerm, createConsent, listConsents, getConsent, revokeConsent, guardianView, guardianRevoke,
};
