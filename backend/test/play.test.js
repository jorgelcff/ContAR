// Many accounts per file; read once, when the routes are built.
process.env.AUTH_RATE_LIMIT_MAX = '5000';
// Every test here claims codes from the same address.
process.env.PLAY_CLAIM_RATE_LIMIT_MAX = '100000';
process.env.BCRYPT_COST = '4';
const request = require('supertest');
const app = require('../app');
const Consent = require('../models/Consent');
const Group = require('../models/Group');
const PlayPass = require('../models/PlayPass');
const Session = require('../models/Session');
const User = require('../models/User');
const { GROUP_VERSION } = require('../consent/terms');
const { addMonths } = require('../utils/sessionRetention');
const { createAuthedUser } = require('./helpers');

/**
 * The mediated session through a QR code (docs/mediacao.md, section 6): what
 * the device may do with it, and for how long.
 */
const paper = {
  conductor: 'Ana, Escola X', contact: 'ana@example.com', guardianName: 'Maria Responsável', relationship: 'mother',
  acceptsRecording: true, acceptsHealthData: true, guardianChecked: true, termVersion: GROUP_VERSION, language: 'pt',
};

let owner;
let colleague;
let groupId;
let child;
let story;

const as = (user, method, path, body) => {
  const req = request(app)[method](path).set('Authorization', user ? user.authHeader : '');
  return body ? req.send(body) : req;
};
const mediator = async (name) => {
  const user = await createAuthedUser({ name });
  await User.updateOne({ _id: user.userId }, { $set: { role: 'mediator' } });
  return user;
};
const here = (path = '') => `/api/groups/${groupId}${path}`;
const of = (c, path = '') => here(`/participants/${c.participantId}${path}`);
const addChild = async () => {
  const added = (await as(owner, 'post', here('/participants'))).body;
  await as(owner, 'post', of(added, '/consent'), paper).expect(201);
  return added;
};
const makeStory = async (user, title = 'A praia') => {
  const { sceneId } = (await as(user, 'post', '/api/scene', { content: { narrative: { text: 'Oi' } } })).body;
  const { storyId } = (await as(user, 'post', '/api/story', { metadata: { title }, scenes: [{ sceneId, order: 0 }] })).body;
  return { storyId, sceneId };
};
const issue = (c = child, more = {}) => as(colleague, 'post', of(c, '/passes'), {
  storyId: story.storyId, mode: 'browser', childAssent: 'yes', ...more,
});
const claim = (code) => request(app).post('/api/play/claim').send({ code });
const device = (token) => ({
  get: (path) => request(app).get(`/api/play${path}`).set('Authorization', `Pass ${token}`),
  post: (path, body = {}) => request(app).post(`/api/play${path}`).set('Authorization', `Pass ${token}`).send(body),
});
/** A device that read the QR code. */
const open = async (c = child) => {
  const { code, passId } = (await issue(c).expect(201)).body;
  const { body } = await claim(code).expect(200);
  return { ...body, passId, code, play: device(body.token) };
};
const event = (type, t = 0, scene = 0, more = {}) => ({ type, scene, t, ...more });
const later = (ms) => vi.setSystemTime(Date.now() + ms);

beforeEach(async () => {
  process.env.CONSENT_SECRET = 'unit_test_consent_secret_0123456789abcdef';
  [owner, colleague] = [await mediator('Ana'), await mediator('Bia')];
  groupId = (await as(owner, 'post', '/api/groups', { name: 'Terça' })).body.groupId;
  await Group.updateOne({ groupId }, { $push: { mediators: { userId: colleague.userId } } });
  child = await addChild();
  story = await makeStory(owner);
  await as(owner, 'post', of(child, '/stories'), { storyId: story.storyId }).expect(201);
});

afterEach(() => vi.useRealTimers());

describe('the code in the QR code', () => {
  it('says nothing about the child, nor does what the device gets for it', async () => {
    await as(owner, 'put', of(child, '/settings'), { settings: { calm: true, speechRate: 0.7 } }).expect(200);
    const { body } = await issue().expect(201);
    expect(body.code).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(body.status).toBe('waiting');
    const got = (await claim(body.code).expect(200)).body;
    expect(Object.keys(got).sort()).toEqual(['endsAt', 'mode', 'settings', 'storyId', 'token']);
    expect(got.settings).toEqual({ calm: true, speechRate: 0.7 });
    const text = JSON.stringify(got);
    const { code } = (await as(owner, 'get', of(child))).body;
    expect(text).not.toContain(code);
    expect(text).not.toContain(child.participantId);
    expect(text).not.toContain(groupId);
    // Kept as hashes only: the database does not hold the code either.
    const pass = await PlayPass.findById(body.passId).lean();
    expect(JSON.stringify(pass)).not.toContain(body.code);
    expect(JSON.stringify(pass)).not.toContain(got.token);
  });

  it('works once', async () => {
    const { code } = (await issue()).body;
    await claim(code).expect(200);
    await claim(code).expect(404);
  });

  it('lasts ten minutes', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    const { code, passId } = (await issue()).body;
    later(10 * 60 * 1000 + 1);
    await claim(code).expect(404);
    expect((await as(colleague, 'get', of(child, `/passes/${passId}`))).body.status).toBe('expired');
  });

  it('is refused when malformed or unknown, the same way', async () => {
    await claim('').expect(404);
    await claim('x'.repeat(43)).expect(404);
    await claim({ $ne: null }).expect(404);
  });

  it('is gone when the mediator ends it before it is read, or makes a new one', async () => {
    const first = (await issue()).body;
    const second = (await issue()).body;
    await claim(first.code).expect(404);
    await as(colleague, 'post', of(child, `/passes/${second.passId}/end`)).expect(200);
    await claim(second.code).expect(404);
  });

  it('is not given while the recording is switched off', async () => {
    const { code } = (await issue()).body;
    delete process.env.CONSENT_SECRET;
    await claim(code).expect(404);
  });
});

describe('making a code', () => {
  it('is for the mediators of the group, about a story of the child, with the permission in force', async () => {
    const stranger = await mediator('Cris');
    await as(stranger, 'post', of(child, '/passes'), { storyId: story.storyId, mode: 'browser' }).expect(404);
    await as(null, 'post', of(child, '/passes'), { storyId: story.storyId, mode: 'browser' }).expect(401);
    await issue(child, { mode: 'vr' }).expect(400);
    const other = await makeStory(owner, 'Outra');
    await issue(child, { storyId: other.storyId }).expect(404);
    const waiting = (await as(owner, 'post', here('/participants'))).body;
    await issue(waiting).expect(409);
  });

  it('asks the child first, once', async () => {
    const { body } = await issue(child, { childAssent: undefined }).expect(409);
    expect(body.askChild).toBe(true);
    await issue(child, { childAssent: 'not_possible' }).expect(201);
    await issue(child, { childAssent: undefined }).expect(201);
  });

  it('shows on the child’s page, the last one, without its code', async () => {
    expect((await as(owner, 'get', of(child))).body.lastPass).toBeNull();
    const { code, passId } = (await issue()).body;
    const { body } = await as(owner, 'get', of(child));
    expect(body.lastPass).toMatchObject({ passId, status: 'waiting' });
    expect(JSON.stringify(body)).not.toContain(code);
    await as(owner, 'post', of(child, `/passes/${passId}/end`)).expect(200);
    expect((await as(owner, 'get', of(child))).body.lastPass).toMatchObject({ passId, status: 'ended' });
  });

  it('is watched and ended only from inside the group', async () => {
    const { passId } = (await issue()).body;
    const stranger = await mediator('Cris');
    await as(stranger, 'get', of(child, `/passes/${passId}`)).expect(404);
    await as(stranger, 'post', of(child, `/passes/${passId}/end`)).expect(404);
    const other = await addChild();
    await as(owner, 'get', of(other, `/passes/${passId}`)).expect(404);
    expect((await as(owner, 'get', of(child, `/passes/${passId}`))).body.status).toBe('waiting');
  });
});

describe('the device', () => {
  it('reads that story and its own scenes, nothing else', async () => {
    const { play } = await open();
    const { body } = await play.get('/story').expect(200);
    expect(body.storyId).toBe(story.storyId);
    expect(body.ownerId).toBeUndefined();
    await play.get(`/scene/${story.sceneId}`).expect(200);

    const other = await makeStory(owner, 'Outra');
    await play.get(`/scene/${other.sceneId}`).expect(404);
    // Its token is no account: the rest of the API does not know it.
    await request(app).get(`/api/story/${other.storyId}/public`).set('Authorization', `Pass ${(await open()).token}`).expect(404);
    await request(app).get(`/api/story/${story.storyId}`).set('Authorization', `Pass ${(await open()).token}`).expect(401);
    await request(app).get(of(child)).set('Authorization', `Pass ${(await open()).token}`).expect(401);
  });

  it('needs its token', async () => {
    await request(app).get('/api/play/story').expect(401);
    await device('a'.repeat(43)).get('/story').expect(401);
    const { token } = await open();
    await request(app).get('/api/play/story').set('Authorization', `Bearer ${token}`).expect(401);
  });

  it('sends events to its own session only', async () => {
    const mine = await open();
    await mine.play.post('/events', { from: 0, events: [event('scene_started')] }).expect(404);
    const { sessionId } = (await mine.play.post('/session', { appVersion: '1.0' }).expect(201)).body;
    await mine.play.post('/session').expect(409);
    await mine.play.post('/events', { from: 0, events: [event('scene_started')] }).expect(200);

    const other = await open(await addChild().then(async (c) => {
      await as(owner, 'post', of(c, '/stories'), { storyId: story.storyId }).expect(201);
      return c;
    }));
    await other.play.post('/session').expect(201);
    // A sessionId in the body is ignored: the session is the token's.
    await other.play.post('/events', { sessionId, from: 1, events: [event('scene_started', 1)] }).expect(409);
    const session = await Session.findById(sessionId).lean();
    expect(session.events).toHaveLength(1);
    expect(session.participantId).toBe(child.participantId);
    expect(session.groupId).toBe(groupId);
    expect(session.mode).toBe('browser');
  });

  it('ends with the story: nothing more goes in, nor is read', async () => {
    const { play, passId } = await open();
    await play.post('/session').expect(201);
    await play.post('/events', { from: 0, events: [event('scene_started'), event('story_completed', 30)] }).expect(200);
    await play.get('/story').expect(410);
    await play.post('/events', { from: 2, events: [event('scene_started', 31)] }).expect(410);
    const status = (await as(colleague, 'get', of(child, `/passes/${passId}`))).body;
    expect(status).toMatchObject({ status: 'ended', endReason: 'completed' });
  });

  it('ends when the page goes away: a reload does not get back in', async () => {
    const { play, code } = await open();
    const { sessionId } = (await play.post('/session').expect(201)).body;
    await play.post('/events', { from: 0, events: [event('scene_started', 4)] }).expect(200);
    await play.post('/leave').expect(200);
    await play.get('/story').expect(410);
    await claim(code).expect(404);
    // Its last event may never arrive: the session says it was left all the same.
    const { events } = await Session.findById(sessionId).lean();
    expect(events.map((e) => e.type)).toEqual(['scene_started', 'abandoned']);
    // And when it does arrive, after, it adds nothing.
    await play.post('/events', { from: 1, events: [event('abandoned', 5)] }).expect(410);
  });

  it('ends after four hours, with the session closed as stopped', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    const { play, passId } = await open();
    const { sessionId } = (await play.post('/session').expect(201)).body;
    await play.post('/events', { from: 0, events: [event('scene_started')] }).expect(200);
    later(4 * 60 * 60 * 1000 + 1);
    await play.get('/story').expect(410);
    await play.post('/events', { from: 1, events: [event('scene_started', 9)] }).expect(410);
    expect((await as(colleague, 'get', of(child, `/passes/${passId}`))).body.endReason).toBe('expired');
    const { events } = await Session.findById(sessionId).lean();
    expect(events.map((e) => e.type)).toEqual(['scene_started', 'recording_stopped']);
  });

  it('ends when the mediator ends it, and the session says it was stopped', async () => {
    const { play, passId } = await open();
    const { sessionId } = (await play.post('/session').expect(201)).body;
    await play.post('/events', { from: 0, events: [event('scene_started', 5)] }).expect(200);
    const { body } = await as(colleague, 'post', of(child, `/passes/${passId}/end`)).expect(200);
    expect(body).toMatchObject({ status: 'ended', endReason: 'mediator', sessionId });
    await play.post('/events', { from: 1, events: [event('scene_started', 9)] }).expect(410);
    const { events } = await Session.findById(sessionId).lean();
    expect(events.at(-1)).toMatchObject({ type: 'recording_stopped', t: expect.any(Number) });
    // Ending twice adds nothing.
    await as(colleague, 'post', of(child, `/passes/${passId}/end`)).expect(200);
    expect((await Session.findById(sessionId).lean()).events).toHaveLength(2);
  });

  // The mediator pressing "end" while the device opens its session: each looked
  // for the other's write before it was there, and an empty session stayed open.
  it('leaves no session behind when it ends while one is being opened', async () => {
    const { play, passId } = await open();
    const create = Session.create.bind(Session);
    const during = vi.spyOn(Session, 'create').mockImplementationOnce(async (doc) => {
      await as(colleague, 'post', of(child, `/passes/${passId}/end`)).expect(200);
      return create(doc);
    });
    await play.post('/session').expect(410);
    during.mockRestore();
    expect(await Session.countDocuments({ participantId: child.participantId })).toBe(0);
  });

  it('says it was stopped even when the device\'s last events go in at the same time', async () => {
    const { play, passId } = await open();
    const { sessionId } = (await play.post('/session').expect(201)).body;
    const findById = Session.findById.bind(Session);
    const during = vi.spyOn(Session, 'findById').mockImplementationOnce((id) => ({
      lean: async () => {
        const seen = await findById(id).lean();
        await Session.updateOne({ _id: id }, { $push: { events: event('scene_started', 5) } });
        return seen;
      },
    }));
    await as(colleague, 'post', of(child, `/passes/${passId}/end`)).expect(200);
    during.mockRestore();
    expect((await Session.findById(sessionId).lean()).events.map((e) => e.type)).toEqual(['scene_started', 'recording_stopped']);
  });

  it('stops being written when the permission is withdrawn', async () => {
    const { play } = await open();
    await play.post('/session').expect(201);
    await Consent.updateMany({ participantId: child.participantId }, { $set: { revokedAt: new Date() } });
    await play.post('/events', { from: 0, events: [event('scene_started')] }).expect(403);
  });

  it('opens no session without the permission', async () => {
    const { play } = await open();
    await Consent.updateMany({ participantId: child.participantId }, { $set: { revokedAt: new Date() } });
    await play.post('/session').expect(403);
  });

  it('records choices only under the terms that name them', async () => {
    const choice = event('option_chosen', 3, 0, { node: 'abcd1234', optionId: 'opt0001' });
    const now = await open();
    expect((await now.play.post('/session').expect(201)).body.recordsChoices).toBe(true);
    await now.play.post('/events', { from: 0, events: [choice] }).expect(200);

    await Consent.updateMany({ participantId: child.participantId }, { $set: { 'term.version': '2.0' } });
    const before = await open();
    expect((await before.play.post('/session').expect(201)).body.recordsChoices).toBe(false);
    await before.play.post('/events', { from: 0, events: [choice] }).expect(400);
  });

  it('keeps the hour, the length and the story’s version, and no exact moment anywhere', async () => {
    await as(owner, 'post', '/api/story', { storyId: story.storyId, metadata: { title: 'A praia' }, scenes: [{ sceneId: story.sceneId, order: 0 }] }).expect(200);
    const { play } = await open();
    const { sessionId } = (await play.post('/session', { appVersion: '2026.12.23' }).expect(201)).body;
    await play.post('/events', { from: 0, events: [event('scene_started'), event('paused', 95)] }).expect(200);
    const stored = await Session.findById(sessionId).lean();
    expect(stored.startedAt.getTime() % 3600000).toBe(0);
    expect(stored.endedAt - stored.startedAt).toBe(95000);
    expect(stored.expiresAt).toEqual(addMonths(stored.startedAt, 6));
    expect(stored.storyVersion).toBe(2);
    expect(Object.keys(stored).sort()).toEqual([
      '__v', '_id', 'appVersion', 'consentId', 'endedAt', 'events', 'expiresAt', 'groupId', 'mode', 'participantCode', 'participantId',
      'recordsChoices', 'startedAt', 'storyId', 'storyVersion',
    ]);
  });

  it('stores only the known fields of an event', async () => {
    const { play } = await open();
    const { sessionId } = (await play.post('/session').expect(201)).body;
    await play.post('/events', { from: 0, events: [event('settings', 1, 0, {
      name: 'Pedro', settings: { calm: true, speechRate: 0.8, volume: 0.3, captions: 'x', diagnosis: 'TEA' },
    })] }).expect(200);
    expect((await Session.findById(sessionId).lean()).events).toEqual([
      { type: 'settings', scene: 0, t: 1, settings: { calm: true, speechRate: 0.8 } },
    ]);
    for (const bad of [event('photo'), event('paused', -1), event('paused', 1.5), event('paused', 1, 'a'), null]) {
      await play.post('/events', { from: 1, events: [bad] }).expect(400);
    }
    await play.post('/events', { from: 1, events: [] }).expect(400);
  });

  it('counts a repeated send once', async () => {
    const { play } = await open();
    const { sessionId } = (await play.post('/session').expect(201)).body;
    const first = [event('scene_started'), event('paused', 4)];
    await play.post('/events', { from: 0, events: first }).expect(200);
    expect((await play.post('/events', { from: 0, events: [...first, event('resumed', 9)] })).body).toEqual({ count: 3 });
    expect((await play.post('/events', { from: 0, events: first })).body).toEqual({ count: 3 });
    await play.post('/events', { from: 7, events: [event('paused', 10)] }).expect(409);
    expect((await Session.findById(sessionId).lean()).events.map((e) => e.type)).toEqual(['scene_started', 'paused', 'resumed']);
  });

  it('refuses a batch with choices whole where they are not named, and takes the rest', async () => {
    await Consent.updateMany({ participantId: child.participantId }, { $set: { 'term.version': '2.0' } });
    const { play } = await open();
    const { sessionId } = (await play.post('/session').expect(201)).body;
    const batch = [event('scene_started', 0, 0, { node: 'aaaa01' }), event('option_chosen', 9, 0, { node: 'aaaa01', optionId: 'praia01' })];
    await play.post('/events', { from: 0, events: batch }).expect(400);
    expect((await Session.findById(sessionId).lean()).events).toEqual([]);
    expect((await play.post('/events', { from: 0, events: [batch[0]] })).body.count).toBe(1);
  });

  it('loses the story when it is taken from the child, or its mediator leaves', async () => {
    const first = await open();
    await as(owner, 'delete', of(child, `/stories/${story.storyId}`)).expect(200);
    await first.play.get('/story').expect(404);
    await first.play.post('/session').expect(404);

    await as(owner, 'post', of(child, '/stories'), { storyId: story.storyId }).expect(201);
    const second = await open();
    await Group.updateOne({ groupId }, { $pull: { mediators: { userId: colleague.userId } } });
    await second.play.get('/story').expect(404);
  });
});
