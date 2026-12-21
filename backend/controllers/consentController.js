const Consent = require('../models/Consent');
const Session = require('../models/Session');
const Story = require('../models/Story');
const { encrypt, decrypt, drawParticipantCode, drawGuardianCode, hashGuardianCode } = require('../config/recording');
const { CURRENT_VERSION, renderTerm, hashTerm } = require('../consent/terms');
const { eraseParticipant, revoke, note } = require('../utils/sessionRetention');
const { withEvents } = require('../utils/sessionData');

const text = (value, max) => (typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, max) : '');

/** Active: not withdrawn, and for the text in force today. */
const isActive = (consent) => Boolean(consent) && !consent.revokedAt && consent.term.version === CURRENT_VERSION;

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
    !guardianName && 'guardianName',
    !conductor && 'conductor',
    !contact && 'contact',
    !['mother', 'father', 'guardian'].includes(body.relationship) && 'relationship',
    !['screen', 'paper'].includes(body.method) && 'method',
    // Each on its own, and strictly true: a generic "I agree" is void (LGPD, art. 8º, § 4º).
    body.acceptsRecording !== true && 'acceptsRecording',
    body.acceptsHealthData !== true && 'acceptsHealthData',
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

// POST /api/guardian/view — and /export, the same thing to be taken away.
async function guardianView(req, res) {
  const consent = await byGuardianCode(req);
  if (!consent) return res.status(404).json(NO_SUCH_CODE);
  const { ownerId, participantCode } = consent;
  const [sessions, latest] = await Promise.all([
    Session.find({ ownerId, participantCode }).sort({ startedAt: -1 }).lean(),
    // An older code still opens the page after a renewal; say what holds now.
    Consent.findOne({ ownerId, participantCode }).sort({ acceptedAt: -1 }).lean(),
  ]);
  const stories = await Story.find({ ownerId, storyId: { $in: [...new Set(sessions.map((s) => s.storyId))] } })
    .select('storyId metadata.title').lean();
  const titles = new Map(stories.map((s) => [s.storyId, s.metadata?.title || '']));
  if (req.path === '/export') await note(ownerId, 'guardian', 'export', sessions.length);
  return res.json({
    ...fullFields(latest || consent),
    sessions: sessions.map((s) => ({ ...withEvents(s), storyTitle: titles.get(s.storyId) || '' })),
  });
}

// POST /api/guardian/revoke
async function guardianRevoke(req, res) {
  const consent = await byGuardianCode(req);
  if (!consent) return res.status(404).json(NO_SUCH_CODE);
  return res.json(await withdraw(consent, 'guardian', req.body?.keepSessions));
}

module.exports = {
  isActive, getTerm, createConsent, listConsents, getConsent, revokeConsent, guardianView, guardianRevoke,
};
