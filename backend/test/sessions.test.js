const request = require('supertest');
const app = require('../app');
const Consent = require('../models/Consent');
const Session = require('../models/Session');
const DataAccess = require('../models/DataAccess');
const { TERMS, LANGUAGES, CURRENT_VERSION, renderTerm, hashTerm } = require('../consent/terms');
const { encrypt, drawGuardianCode, hashGuardianCode } = require('../config/recording');
const { sweepConsents, addMonths } = require('../utils/sessionRetention');
const { createAuthedUser } = require('./helpers');

/**
 * The sessions of one account, from before the groups (docs/sessoes-lgpd.md).
 * Nothing adds to them any more (a child's session is a group's, through a
 * mediated session: test/play.test.js), so what is tested here is what was
 * kept: reading, exporting, erasing and withdrawing, by the owner and by the
 * guardian. The data is put in as those routes left it.
 */
const GUARDIAN = 'Maria Responsável';
const HOUR_MS = 60 * 60 * 1000;
let owner;
let storyId;
let codes = 0;

const as = (user, method, path, body) => {
  const call = request(app)[method](path).set('Authorization', user ? user.authHeader : '');
  return body ? call.send(body) : call;
};

/** A consent as POST /api/consents made it, with the code only the guardian kept. */
const consent = async (user = owner, over = {}) => {
  const conductor = 'Ana, UFPE';
  const contact = 'ana@example.com';
  const term = renderTerm({ language: 'pt', conductor, contact });
  const guardianCode = drawGuardianCode();
  codes += 1;
  const made = await Consent.create({
    ownerId: user.userId,
    participantCode: ['BCDF', 'GHJK', 'MNPQ', 'RSTV', 'WXYZ'][codes % 5],
    guardianName: encrypt(GUARDIAN),
    relationship: 'mother',
    guardianCodeHash: hashGuardianCode(guardianCode),
    term: { version: term.version, language: term.language, conductor, contact, hash: hashTerm(term) },
    method: 'screen',
    childAssent: 'yes',
    ...over,
  });
  return { consentId: made.consentId, participantCode: made.participantCode, guardianCode };
};
/** A session as POST /api/sessions and its events left it. */
const open = async (user, consentId, events = [], over = {}) => {
  const { participantCode } = await Consent.findOne({ consentId }).lean();
  const startedAt = new Date(Math.floor(Date.now() / HOUR_MS) * HOUR_MS);
  const last = Math.max(0, ...events.map((e) => e.t));
  const session = await Session.create({
    ownerId: user.userId, storyId, participantCode, consentId, mode: 'browser', appVersion: '2026.12.21',
    storyVersion: 1, recordsChoices: true, startedAt, endedAt: new Date(startedAt.getTime() + last * 1000),
    expiresAt: addMonths(startedAt, 6), events, ...over,
  });
  return session._id;
};
const event = (type, t = 0, scene = 0) => ({ type, scene, t });

const makeStory = async (user) => (await as(user, 'post', '/api/story', { metadata: { title: 'A praia' }, scenes: [] })).body.storyId;

beforeEach(async () => {
  process.env.CONSENT_SECRET = 'unit_test_consent_secret_0123456789abcdef';
  owner = await createAuthedUser();
  storyId = await makeStory(owner);
});

describe('the way in', () => {
  it('adds nothing any more: the routes that took consents and sessions are gone', async () => {
    const { consentId } = await consent();
    const sessionId = await open(owner, consentId);
    const calls = [
      ['post', '/api/consents', { termVersion: CURRENT_VERSION }], ['get', '/api/consents/term'],
      ['post', '/api/sessions', { storyId, consentId, mode: 'browser' }],
      ['post', `/api/sessions/${sessionId}/events`, { from: 0, events: [event('paused')] }],
    ];
    for (const [method, path, body] of calls) {
      expect((await as(owner, method, path, body)).status, `${method} ${path}`).toBe(404);
    }
    expect(await Consent.countDocuments()).toBe(1);
    expect((await Session.findById(sessionId).lean()).events).toEqual([]);
  });

  it('says whether there is anything to look at', async () => {
    expect((await as(owner, 'get', '/api/sessions/access')).body).toEqual({ hasData: false });
    await consent();
    expect((await as(owner, 'get', '/api/sessions/access')).body).toEqual({ hasData: true });
  });

  it('no route answers without an account', async () => {
    const calls = [
      ['get', '/api/sessions'], ['get', '/api/sessions/access'], ['get', '/api/sessions/export'], ['get', '/api/sessions/x'],
      ['delete', '/api/sessions'], ['delete', '/api/sessions/x'],
      ['get', '/api/consents'], ['get', '/api/consents/x'], ['post', '/api/consents/x/revoke'],
    ];
    for (const [method, path] of calls) {
      expect((await as(null, method, path)).status, `${method} ${path}`).toBe(401);
    }
  });
});

describe('consent', () => {
  it('shows the name only when one consent is opened, with the text that was accepted', async () => {
    const { consentId } = await consent();
    expect(JSON.stringify((await as(owner, 'get', '/api/consents')).body)).not.toContain('Maria');
    const { body } = await as(owner, 'get', `/api/consents/${consentId}`);
    expect(body).toMatchObject({ guardianName: GUARDIAN, relationship: 'mother', active: true });
    expect(hashTerm(body.term)).toBe((await Consent.findOne().lean()).term.hash);
  });

  it('has the same term in the four languages, with nothing left to fill in', () => {
    for (const language of LANGUAGES) {
      const term = renderTerm({ language, conductor: 'Ana $& UFPE', contact: 'ana@example.com' });
      expect(term.language).toBe(language);
      expect(term.sections).toHaveLength(TERMS[CURRENT_VERSION].pt.sections.length);
      expect(term.checks).toHaveLength(2);
      expect(JSON.stringify(term)).not.toContain('{{');
      expect(term.sections[0].body).toContain('Ana $& UFPE');
      expect(JSON.stringify(term)).toMatch(/\b6 m/);
    }
  });
});

describe('who sees what', () => {
  it('another account finds none of it, and changes none of it', async () => {
    const { consentId } = await consent();
    const sessionId = await open(owner, consentId);
    const other = await createAuthedUser();

    expect((await as(other, 'get', `/api/sessions/${sessionId}`)).status).toBe(404);
    expect((await as(other, 'get', `/api/sessions?storyId=${storyId}`)).body).toEqual({ sessions: [], total: 0 });
    expect((await as(other, 'get', `/api/sessions/export?storyId=${storyId}`)).body.sessions).toEqual([]);
    expect((await as(other, 'get', '/api/consents')).body.participants).toEqual([]);
    expect((await as(other, 'get', `/api/consents/${consentId}`)).status).toBe(404);
    expect((await as(other, 'post', `/api/consents/${consentId}/revoke`, {})).status).toBe(404);
    expect((await as(other, 'delete', `/api/sessions/${sessionId}`)).status).toBe(404);
    expect((await as(other, 'delete', `/api/sessions?storyId=${storyId}`)).body).toEqual({ deleted: 0 });
    expect(await Session.countDocuments()).toBe(1);
    expect(await Consent.countDocuments({ revokedAt: { $ne: null } })).toBe(0);
  });

  it('the owner sees a summary, the timeline, and an export without the guardian', async () => {
    const { consentId, participantCode } = await consent();
    const sessionId = await open(owner, consentId, [event('scene_started'), event('scene_completed', 20), event('story_completed', 20)]);
    const { body } = await as(owner, 'get', `/api/sessions?storyId=${storyId}`);
    expect(body.sessions[0]).toMatchObject({ sessionId, participantCode, durationSeconds: 20, scenesCompleted: 1, outcome: 'story_completed' });
    expect((await as(owner, 'get', `/api/sessions/${sessionId}`)).body.events).toHaveLength(3);

    const csv = await as(owner, 'get', `/api/sessions/export?format=csv&storyId=${storyId}`);
    expect(csv.text.split('\r\n')).toHaveLength(4);
    expect(csv.text).toContain(participantCode);
    const json = await as(owner, 'get', `/api/sessions/export?storyId=${storyId}`);
    expect(csv.text + JSON.stringify(json.body)).not.toMatch(/Maria|consentId/);
    expect(csv.headers['cache-control']).toBe('no-store');
    expect(await DataAccess.countDocuments({ by: 'owner', action: 'export' })).toBe(2);
  });

  it('recording switched off does not lock the data in', async () => {
    const { consentId } = await consent();
    const sessionId = await open(owner, consentId);
    delete process.env.CONSENT_SECRET;
    expect((await as(owner, 'get', '/api/sessions/access')).body).toEqual({ hasData: true });
    expect((await as(owner, 'get', `/api/sessions/${sessionId}`)).status).toBe(200);
    process.env.CONSENT_SECRET = 'unit_test_consent_secret_0123456789abcdef';
    expect((await as(owner, 'post', `/api/consents/${consentId}/revoke`, {})).body).toEqual({ revoked: true, erased: 1 });
  });
});

describe('the guardian, with the code', () => {
  const guardian = (path, body) => request(app).post(`/api/guardian/${path}`).send(body);

  it('sees and takes away only their child’s sessions', async () => {
    const mine = await consent();
    const others = await consent();
    await open(owner, mine.consentId);
    await open(owner, others.consentId);
    // However it was typed.
    const { body } = await guardian('view', { code: mine.guardianCode.toLowerCase().replace(/-/g, ' ') });
    expect(body).toMatchObject({ participantCode: mine.participantCode, guardianName: GUARDIAN, active: true });
    expect(body.sessions).toHaveLength(1);
    expect(body.sessions[0].storyTitle).toBe('A praia');
    expect(await DataAccess.countDocuments()).toBe(0);
    expect((await guardian('export', { code: mine.guardianCode })).body.sessions).toHaveLength(1);
    expect(await DataAccess.countDocuments({ by: 'guardian', action: 'export' })).toBe(1);
  });

  it('gets the same answer for any wrong code', async () => {
    await consent();
    for (const code of [undefined, '', 'BBBB-BBBB-BBBB', { $ne: '' }, 'x']) {
      expect((await guardian('view', { code })).status).toBe(404);
      expect((await guardian('revoke', { code })).status).toBe(404);
    }
  });

  it('erases everything, leaving a proof with nobody in it', async () => {
    const { consentId, guardianCode, participantCode } = await consent();
    await open(owner, consentId);
    expect((await guardian('revoke', { code: guardianCode })).body).toEqual({ revoked: true, erased: 1 });
    expect(await Session.countDocuments()).toBe(0);
    const proof = await Consent.findOne().lean();
    expect(proof).toMatchObject({ participantCode: '', guardianName: '', relationship: '', guardianCodeHash: '', revokedBy: 'guardian' });
    expect(proof.term.hash).toBeTruthy();
    expect(proof.purgeAt.getUTCFullYear()).toBe(new Date().getUTCFullYear() + 5);
    expect((await as(owner, 'get', '/api/consents')).body.participants).toEqual([]);
    expect((await guardian('view', { code: guardianCode })).status).toBe(404);
    expect(JSON.stringify(proof)).not.toContain(participantCode);
  });

  it('may only stop, and still erase later', async () => {
    const { consentId, guardianCode } = await consent();
    await open(owner, consentId);
    await guardian('revoke', { code: guardianCode, keepSessions: true });
    expect((await guardian('view', { code: guardianCode })).body).toMatchObject({ active: false, sessions: [expect.anything()] });
    expect((await guardian('revoke', { code: guardianCode })).body.erased).toBe(1);
  });

  it('cannot try codes for ever', async () => {
    process.env.GUARDIAN_RATE_LIMIT_MAX = '';
    let status = 0;
    for (let i = 0; i < 45 && status !== 429; i += 1) status = (await guardian('view', { code: 'BBBB-BBBB-BBBB' })).status;
    expect(status).toBe(429);
  });
});

describe('erasing and expiry', () => {
  it('goes with the session, the story and the account', async () => {
    const { consentId } = await consent();
    const sessionId = await open(owner, consentId);
    expect((await as(owner, 'delete', `/api/sessions/${sessionId}`)).body).toEqual({ deleted: 1 });
    await open(owner, consentId);
    expect((await as(owner, 'delete', '/api/sessions')).status).toBe(400);
    await as(owner, 'delete', `/api/story/${storyId}`);
    expect(await Session.countDocuments()).toBe(0);

    storyId = await makeStory(owner);
    await open(owner, consentId);
    await as(owner, 'delete', '/api/auth/account', { password: owner.password });
    expect(await Session.countDocuments() + await Consent.countDocuments() + await DataAccess.countDocuments()).toBe(0);
  });

  it('is done by the database itself', async () => {
    await Promise.all([Session.init(), Consent.init()]);
    const ttl = (indexes) => indexes.filter((i) => i.expireAfterSeconds === 0).map((i) => Object.keys(i.key)[0]);
    expect(ttl(await Session.collection.indexes())).toEqual(['expiresAt']);
    expect(ttl(await Consent.collection.indexes())).toEqual(['purgeAt']);
  });

  it('empties a consent half a year after its last session, and not before', async () => {
    const { consentId } = await consent();
    const sessionId = await open(owner, consentId);
    const inMonths = (n) => sweepConsents(addMonths(new Date(), n));
    expect(await inMonths(5)).toBe(0);
    // Its session still there: the name is still what proves it.
    expect(await inMonths(7)).toBe(0);
    await Session.deleteOne({ _id: sessionId });
    expect(await inMonths(7)).toBe(1);
    expect(await Consent.findOne().lean()).toMatchObject({ guardianName: '', participantCode: '', revokedBy: 'expired' });
  });
});
