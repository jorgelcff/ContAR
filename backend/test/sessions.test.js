const request = require('supertest');
const app = require('../app');
const Consent = require('../models/Consent');
const Session = require('../models/Session');
const DataAccess = require('../models/DataAccess');
const { TERMS, LANGUAGES, CURRENT_VERSION, renderTerm, hashTerm } = require('../consent/terms');
const { sweepConsents, addMonths } = require('../utils/sessionRetention');
const { createAuthedUser } = require('./helpers');

const GUARDIAN = 'Maria Responsável';
let owner;
let storyId;

const as = (user, method, path, body) => {
  const call = request(app)[method](path).set('Authorization', user ? user.authHeader : '');
  return body ? call.send(body) : call;
};

const acceptance = (over = {}) => ({
  guardianName: GUARDIAN, relationship: 'mother', conductor: 'Ana, UFPE', contact: 'ana@example.com',
  method: 'screen', language: 'pt', termVersion: CURRENT_VERSION,
  acceptsRecording: true, acceptsHealthData: true, guardianChecked: true, childAssent: 'yes', ...over,
});
const consent = async (user = owner, over) => (await as(user, 'post', '/api/consents', acceptance(over))).body;
const open = (user, consentId, over = {}) => as(user, 'post', '/api/sessions', {
  storyId, consentId, mode: 'browser', appVersion: '2026.12.21', ...over,
});
const send = (user, id, from, events) => as(user, 'post', `/api/sessions/${id}/events`, { from, events });
const event = (type, t = 0, scene = 0, more = {}) => ({ type, scene, t, ...more });

const makeStory = async (user) => (await as(user, 'post', '/api/story', { metadata: { title: 'A praia' }, scenes: [] })).body.storyId;

beforeEach(async () => {
  process.env.CONSENT_SECRET = 'unit_test_consent_secret_0123456789abcdef';
  owner = await createAuthedUser();
  process.env.SESSION_RECORDING_EMAILS = owner.email;
  storyId = await makeStory(owner);
});

describe('who may record', () => {
  it('only the accounts named, and only once they are confirmed', async () => {
    const stranger = await createAuthedUser();
    expect((await as(stranger, 'post', '/api/consents', acceptance())).status).toBe(403);
    expect((await as(stranger, 'get', '/api/sessions/access')).body).toEqual({ enabled: false, hasData: false });
    expect((await as(owner, 'get', '/api/sessions/access')).body).toEqual({ enabled: true, hasData: false });

    const unconfirmed = await createAuthedUser({ emailVerified: false });
    process.env.SESSION_RECORDING_EMAILS = unconfirmed.email;
    expect((await as(unconfirmed, 'post', '/api/consents', acceptance())).status).toBe(403);
  });

  it('nobody without a key to protect the names with', async () => {
    process.env.CONSENT_SECRET = 'short';
    expect((await as(owner, 'post', '/api/consents', acceptance())).status).toBe(403);
  });

  it('"everyone" is a thing of the test backend, never of production', async () => {
    process.env.SESSION_RECORDING_EMAILS = '*';
    expect((await as(owner, 'get', '/api/sessions/access')).body.enabled).toBe(true);
    process.env.NODE_ENV = 'production';
    try {
      expect((await as(owner, 'get', '/api/sessions/access')).body.enabled).toBe(false);
    } finally {
      process.env.NODE_ENV = 'test';
    }
  });

  it('no route answers without an account', async () => {
    const calls = [
      ['get', '/api/sessions'], ['get', '/api/sessions/access'], ['get', '/api/sessions/export'], ['get', '/api/sessions/x'],
      ['post', '/api/sessions'], ['post', '/api/sessions/x/events'], ['delete', '/api/sessions'], ['delete', '/api/sessions/x'],
      ['get', '/api/consents'], ['get', '/api/consents/term'], ['get', '/api/consents/x'],
      ['post', '/api/consents'], ['post', '/api/consents/x/revoke'],
    ];
    for (const [method, path] of calls) {
      expect((await as(null, method, path)).status, `${method} ${path}`).toBe(401);
    }
  });
});

describe('consent', () => {
  it('is refused with anything missing, and leaves nothing behind', async () => {
    const gaps = [
      { acceptsRecording: false }, { acceptsHealthData: undefined }, { acceptsHealthData: 'true' }, { guardianChecked: false },
      { guardianName: '  ' }, { relationship: 'neighbour' }, { childAssent: 'no' }, { childAssent: undefined },
      { conductor: '' }, { contact: '' }, { method: 'phone' },
    ];
    for (const gap of gaps) {
      expect((await as(owner, 'post', '/api/consents', acceptance(gap))).status, JSON.stringify(gap)).toBe(400);
    }
    expect((await as(owner, 'post', '/api/consents', acceptance({ termVersion: '0.9' }))).status).toBe(409);
    expect(await Consent.countDocuments()).toBe(0);
  });

  it('draws the code, keeps the name encrypted and only a hash of the guardian code', async () => {
    const { participantCode, guardianCode } = await consent();
    expect(participantCode).toMatch(/^[2-9BCDFGHJKMNPQRSTVWXYZ]{4}$/);
    expect(guardianCode).toMatch(/^\w{4}-\w{4}-\w{4}$/);
    const stored = JSON.stringify(await Consent.findOne().lean());
    expect(stored).not.toContain('Maria');
    expect(stored).not.toContain(guardianCode);
    expect(stored).not.toContain(guardianCode.replace(/-/g, ''));
  });

  it('ignores whatever is not a field: there is nowhere to write a child’s name', async () => {
    await consent(owner, { childName: 'Pedro', birthDate: '2018-01-01', notes: 'TEA' });
    expect(JSON.stringify(await Consent.findOne().lean())).not.toMatch(/Pedro|2018|TEA/);
  });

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

  it('can be renewed for the same child', async () => {
    const first = await consent();
    await as(owner, 'post', `/api/consents/${first.consentId}/revoke`, { keepSessions: true });
    const second = await consent(owner, { participantCode: first.participantCode });
    expect(second.participantCode).toBe(first.participantCode);
    const { participants } = (await as(owner, 'get', '/api/consents')).body;
    expect(participants).toHaveLength(1);
    expect(participants[0]).toMatchObject({ consentId: second.consentId, active: true });

    const other = await createAuthedUser();
    process.env.SESSION_RECORDING_EMAILS += `,${other.email}`;
    expect((await as(other, 'post', '/api/consents', acceptance({ participantCode: first.participantCode }))).status).toBe(404);
  });
});

describe('recording', () => {
  it('writes nothing without an active consent', async () => {
    expect((await open(owner, undefined)).status).toBe(403);
    expect((await open(owner, { $ne: null })).status).toBe(403);
    const { consentId } = await consent();
    await as(owner, 'post', `/api/consents/${consentId}/revoke`, { keepSessions: true });
    expect((await open(owner, consentId)).status).toBe(403);
    expect(await Session.countDocuments()).toBe(0);
  });

  it('asks for a new consent when the term changes', async () => {
    const { consentId } = await consent();
    await Consent.updateOne({ consentId }, { $set: { 'term.version': '0.9' } });
    expect((await open(owner, consentId)).status).toBe(403);
  });

  it('keeps the hour and the length, and no exact moment anywhere', async () => {
    const { consentId } = await consent();
    const { sessionId } = (await open(owner, consentId)).body;
    await send(owner, sessionId, 0, [event('scene_started'), event('paused', 95)]);
    const stored = await Session.findOne().lean();
    expect(typeof stored._id).toBe('string');
    expect(stored.startedAt.getTime() % 3600000).toBe(0);
    expect(stored.endedAt - stored.startedAt).toBe(95000);
    expect(stored.expiresAt).toEqual(addMonths(stored.startedAt, 6));
    expect(Object.keys(stored).sort()).toEqual([
      '__v', '_id', 'appVersion', 'consentId', 'endedAt', 'events', 'expiresAt', 'mode', 'ownerId', 'participantCode', 'recordsChoices', 'startedAt', 'storyId', 'storyVersion',
    ]);
  });

  it('stores only the known fields of an event', async () => {
    const { consentId } = await consent();
    const { sessionId } = (await open(owner, consentId)).body;
    await send(owner, sessionId, 0, [event('settings', 1, 0, {
      name: 'Pedro', settings: { calm: true, speechRate: 0.8, volume: 0.3, captions: 'x', diagnosis: 'TEA' },
    })]);
    expect((await Session.findOne().lean()).events).toEqual([
      { type: 'settings', scene: 0, t: 1, settings: { calm: true, speechRate: 0.8 } },
    ]);
    for (const bad of [event('photo'), event('paused', -1), event('paused', 1.5), event('paused', 1, 'a'), null]) {
      expect((await send(owner, sessionId, 1, [bad])).status).toBe(400);
    }
    expect((await send(owner, sessionId, 1, [])).status).toBe(400);
  });

  it('counts a repeated send once', async () => {
    const { consentId } = await consent();
    const { sessionId } = (await open(owner, consentId)).body;
    const first = [event('scene_started'), event('paused', 4)];
    await send(owner, sessionId, 0, first);
    expect((await send(owner, sessionId, 0, [...first, event('resumed', 9)])).body).toEqual({ count: 3 });
    expect((await send(owner, sessionId, 0, first)).body).toEqual({ count: 3 });
    expect((await send(owner, sessionId, 7, [event('paused', 10)])).status).toBe(409);
    expect((await Session.findOne().lean()).events.map((e) => e.type)).toEqual(['scene_started', 'paused', 'resumed']);
  });

  it('takes nothing more once it ended', async () => {
    const { consentId } = await consent();
    const { sessionId } = (await open(owner, consentId)).body;
    await send(owner, sessionId, 0, [event('recording_stopped', 3)]);
    expect((await send(owner, sessionId, 1, [event('paused', 9)])).status).toBe(410);
  });

  it('stops in the middle when the guardian changes their mind', async () => {
    const { consentId, guardianCode } = await consent();
    const { sessionId } = (await open(owner, consentId)).body;
    await send(owner, sessionId, 0, [event('scene_started')]);
    await request(app).post('/api/guardian/revoke').send({ code: guardianCode, keepSessions: true });
    expect((await send(owner, sessionId, 1, [event('paused', 9)])).status).toBe(403);
    expect((await Session.findOne().lean()).events).toHaveLength(1);
  });
});

describe('who sees what', () => {
  it('another account finds none of it, and changes none of it', async () => {
    const { consentId } = await consent();
    const { sessionId } = (await open(owner, consentId)).body;
    const other = await createAuthedUser();
    process.env.SESSION_RECORDING_EMAILS += `,${other.email}`;

    expect((await as(other, 'get', `/api/sessions/${sessionId}`)).status).toBe(404);
    expect((await as(other, 'get', `/api/sessions?storyId=${storyId}`)).body).toEqual({ sessions: [], total: 0 });
    expect((await as(other, 'get', `/api/sessions/export?storyId=${storyId}`)).body.sessions).toEqual([]);
    expect((await as(other, 'get', '/api/consents')).body.participants).toEqual([]);
    expect((await as(other, 'get', `/api/consents/${consentId}`)).status).toBe(404);
    expect((await as(other, 'post', `/api/consents/${consentId}/revoke`, {})).status).toBe(404);
    expect((await as(other, 'delete', `/api/sessions/${sessionId}`)).status).toBe(404);
    expect((await as(other, 'delete', `/api/sessions?storyId=${storyId}`)).body).toEqual({ deleted: 0 });
    expect((await send(other, sessionId, 0, [event('paused')])).status).toBe(404);
    // Their own story with this consent, and this story with a consent of theirs.
    expect((await open(other, consentId, { storyId: await makeStory(other) })).status).toBe(403);
    expect((await open(other, (await consent(other)).consentId)).status).toBe(404);
    expect(await Session.countDocuments()).toBe(1);
  });

  it('the owner sees a summary, the timeline, and an export without the guardian', async () => {
    const { consentId, participantCode } = await consent();
    const { sessionId } = (await open(owner, consentId)).body;
    await send(owner, sessionId, 0, [event('scene_started'), event('scene_completed', 20), event('story_completed', 20)]);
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

  it('losing the permission to record does not lock the data in', async () => {
    const { consentId } = await consent();
    const { sessionId } = (await open(owner, consentId)).body;
    process.env.SESSION_RECORDING_EMAILS = '';
    expect((await as(owner, 'get', '/api/sessions/access')).body).toEqual({ enabled: false, hasData: true });
    expect((await send(owner, sessionId, 0, [event('paused')])).status).toBe(403);
    expect((await as(owner, 'get', `/api/sessions/${sessionId}`)).status).toBe(200);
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
    expect((await as(owner, 'post', '/api/consents', acceptance({ participantCode }))).status).toBe(404);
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
    const { sessionId } = (await open(owner, consentId)).body;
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
    const { sessionId } = (await open(owner, consentId)).body;
    const inMonths = (n) => sweepConsents(addMonths(new Date(), n));
    expect(await inMonths(5)).toBe(0);
    // Its session still there: the name is still what proves it.
    expect(await inMonths(7)).toBe(0);
    await Session.deleteOne({ _id: sessionId });
    expect(await inMonths(7)).toBe(1);
    expect(await Consent.findOne().lean()).toMatchObject({ guardianName: '', participantCode: '', revokedBy: 'expired' });
  });
});
