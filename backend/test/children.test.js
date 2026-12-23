// Many accounts per file; read once, when the routes are built.
process.env.AUTH_RATE_LIMIT_MAX = '5000';
// Every test here claims codes from the same address.
process.env.PLAY_CLAIM_RATE_LIMIT_MAX = '100000';
process.env.BCRYPT_COST = '4';
const crypto = require('crypto');
const request = require('supertest');
const app = require('../app');
const Consent = require('../models/Consent');
const DataAccess = require('../models/DataAccess');
const Group = require('../models/Group');
const Participant = require('../models/Participant');
const Session = require('../models/Session');
const User = require('../models/User');
const { GROUP_VERSION } = require('../consent/terms');
const { progress } = require('../utils/sessionData');
const { createAuthedUser } = require('./helpers');
const { throughQr } = require('./playHelpers');

const paper = {
  conductor: 'Ana, Escola X', contact: 'ana@example.com', guardianName: 'Maria Responsável', relationship: 'mother',
  acceptsRecording: true, acceptsHealthData: true, guardianChecked: true, termVersion: GROUP_VERSION, language: 'pt',
};

let owner;
let colleague;
let groupId;
let child;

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
const guardian = (path, more) => request(app).post(`/api/guardian/${path}`).send({ code: child.guardianCode, ...more });

const addChild = async () => {
  const added = (await as(owner, 'post', here('/participants'))).body;
  const { guardianCode } = (await as(owner, 'post', of(added, '/consent'), paper)).body;
  return { ...added, guardianCode };
};
/** A story with one scene, both this account's. */
const makeStory = async (user, title = 'A praia', isPublic = false) => {
  const { sceneId } = (await as(user, 'post', '/api/scene', { content: { narrative: { text: 'Oi, Pedro' } } })).body;
  const { storyId } = (await as(user, 'post', '/api/story', { metadata: { title }, scenes: [{ sceneId, order: 0 }] })).body;
  if (isPublic) await as(user, 'put', `/api/story/${storyId}/publish`, { isPublic: true });
  return { storyId, sceneId };
};
/** Starting a mediated session: the code for the QR code (test/play.test.js has the rest of it). */
const begin = (c, storyId, more = {}) => as(owner, 'post', of(c, '/passes'), { storyId, mode: 'browser', childAssent: 'yes', ...more });
const event = (type, t = 0, scene = 0) => ({ type, scene, t });
/** One sitting, start to end, through a QR code. */
const sit = async (c, storyId, events) => {
  const { sessionId, send } = await throughQr(as, owner, of(c), storyId);
  await send(0, events).expect(200);
  return sessionId;
};

beforeEach(async () => {
  process.env.CONSENT_SECRET = 'unit_test_consent_secret_0123456789abcdef';
  [owner, colleague] = [await mediator('Ana'), await mediator('Bia')];
  groupId = (await as(owner, 'post', '/api/groups', { name: 'Terça' })).body.groupId;
  await Group.updateOne({ groupId }, { $push: { mediators: { userId: colleague.userId } } });
  child = await addChild();
});

describe('the settings of a child', () => {
  const put = (settings, c = child) => as(colleague, 'put', of(c, '/settings'), { settings });

  it('keep only what the player has, and can be cleared', async () => {
    const { body } = await put({
      calm: true, speechRate: 0.7, volume: 0.4, captions: 'subtitle', motionRate: 9, muted: 'sim', diagnosis: 'TEA', name: 'Pedro',
    });
    expect(body.settings).toEqual({ calm: true, speechRate: 0.7, volume: 0.4, captions: 'subtitle' });
    expect((await as(owner, 'get', of(child))).body.settings).toEqual(body.settings);
    expect((await put(null)).body).toEqual({ settings: null });
  });

  it('wait for the permission and go with it, even when the sessions stay', async () => {
    const waiting = (await as(owner, 'post', here('/participants'))).body;
    expect((await put({ calm: true }, waiting)).status).toBe(409);
    expect((await Participant.findOne({ participantId: waiting.participantId }).lean()).settings).toBeNull();

    const { storyId } = await makeStory(owner);
    await put({ calm: true });
    await as(owner, 'post', of(child, '/stories'), { storyId }).expect(201);
    await sit(child, storyId, [event('scene_started')]);
    await guardian('revoke', { keepSessions: true });
    expect(await Participant.findOne({ participantId: child.participantId }).lean()).toMatchObject({ settings: null, stories: [] });
    expect(await Session.countDocuments()).toBe(1);
    expect((await put({ calm: true })).status).toBe(409);
  });
});

describe('the stories of a group', () => {
  const canOpen = async (user, { storyId, sceneId }) => [
    (await as(user, 'get', `/api/story/public/${storyId}`)).status, (await as(user, 'get', `/api/scene/${sceneId}`)).status,
  ];

  it('opens a draft to the mediators, and to nobody else', async () => {
    const draft = await makeStory(owner);
    const other = await makeStory(owner, 'Outra');
    const outsider = await mediator('De fora');
    expect(await canOpen(colleague, draft)).toEqual([404, 404]);
    await as(owner, 'post', here('/stories'), { storyId: draft.storyId }).expect(201);
    expect(await canOpen(colleague, draft)).toEqual([200, 200]);
    // Reading is all: the draft is still its author's.
    await as(colleague, 'get', `/api/story/${draft.storyId}`).expect(404);
    expect(await canOpen(colleague, other)).toEqual([404, 404]);
    for (const user of [outsider, null]) expect(await canOpen(user, draft)).toEqual([404, 404]);

    await as(owner, 'delete', here(`/stories/${draft.storyId}`)).expect(200);
    expect(await canOpen(colleague, draft)).toEqual([404, 404]);
  });

  it('opens one assigned to a single child too, until the author leaves or the role is lost', async () => {
    const draft = await makeStory(colleague);
    await as(colleague, 'post', of(child, '/stories'), { storyId: draft.storyId }).expect(201);
    expect(await canOpen(owner, draft)).toEqual([200, 200]);
    await User.updateOne({ _id: owner.userId }, { $set: { role: 'author' } });
    expect(await canOpen(owner, draft)).toEqual([404, 404]);
    await User.updateOne({ _id: owner.userId }, { $set: { role: 'mediator' } });
    await as(colleague, 'delete', here(`/mediators/${colleague.userId}`)).expect(200);
    expect(await canOpen(owner, draft)).toEqual([404, 404]);
    // Still listed, so somebody notices — without the title of what is not theirs.
    expect((await as(owner, 'get', of(child))).body.stories).toEqual([{ storyId: draft.storyId, available: false, title: '', sceneCount: 0 }]);
  });

  it('takes a public story from anyone, and says nothing about a stranger’s draft', async () => {
    const stranger = await createAuthedUser();
    const [open, hidden] = [await makeStory(stranger, 'Aberta', true), await makeStory(stranger, 'Segredo')];
    expect((await as(owner, 'post', here('/stories'), { storyId: open.storyId })).body).toMatchObject({ title: 'Aberta', available: true });
    // A colleague's draft neither: having the id does not make it mine to hand out.
    const colleagues = await makeStory(colleague, 'Da Bia');
    for (const storyId of [hidden.storyId, colleagues.storyId, crypto.randomUUID(), { $ne: '' }]) {
      const res = await as(owner, 'post', here('/stories'), { storyId });
      expect([res.status, res.body]).toEqual([404, { error: 'Story not found' }]);
    }
  });

  it('forgets a story its author deleted, and keeps the group’s sessions', async () => {
    const { storyId } = await makeStory(colleague, 'Efêmera');
    await as(colleague, 'post', here('/stories'), { storyId });
    await sit(child, storyId, [event('scene_started')]);
    await as(colleague, 'delete', `/api/story/${storyId}`).expect(200);
    expect((await as(owner, 'get', here())).body.stories).toEqual([]);
    const { body } = await as(owner, 'get', of(child));
    expect(body.sessions).toMatchObject([{ storyId, storyTitle: '' }]);
  });
});

describe('without a permission in force', () => {
  it('nothing about the child is taken in, whether it never was or no longer is', async () => {
    const { storyId } = await makeStory(owner);
    await as(owner, 'post', here('/stories'), { storyId });
    const waiting = (await as(owner, 'post', here('/participants'))).body;
    await guardian('revoke', { keepSessions: true });
    const write = vi.spyOn(Participant, 'updateOne');
    for (const c of [waiting, child]) {
      const answers = [
        await as(owner, 'put', of(c, '/settings'), { settings: { calm: true } }),
        await as(owner, 'post', of(c, '/stories'), { storyId }),
        await begin(c, storyId),
      ];
      expect(answers.map((r) => r.status)).toEqual([409, 409, 409]);
      // This is about the guardian, not a request to ask the child.
      expect(answers[2].body.askChild).toBeUndefined();
    }
    // Refused before writing, not written and then taken back.
    expect(write).not.toHaveBeenCalled();
    write.mockRestore();
    expect(await Session.countDocuments()).toBe(0);
  });
});

describe('a session in a group', () => {
  let storyId;
  beforeEach(async () => {
    storyId = (await makeStory(owner)).storyId;
    await as(owner, 'post', here('/stories'), { storyId });
  });

  it('asks the child first, once, and only for a story of theirs', async () => {
    expect((await begin(child, storyId, { childAssent: undefined })).body.askChild).toBe(true);
    expect((await begin(child, storyId, { childAssent: 'no' })).status).toBe(409);
    expect((await begin(child, (await makeStory(owner)).storyId)).status).toBe(404);
    expect(await Session.countDocuments()).toBe(0);
    expect((await begin(child, storyId)).status).toBe(201);
    expect((await begin(child, storyId, { childAssent: undefined })).status).toBe(201);
    expect((await Consent.findOne().lean()).childAssent).toBe('yes');
  });

  it('belongs to the group: nothing in it says who conducted it', async () => {
    await throughQr(as, owner, of(child), storyId);
    const stored = await Session.findOne().lean();
    expect(stored).toMatchObject({ groupId, participantId: child.participantId, participantCode: child.code });
    expect(stored.ownerId).toBeUndefined();
    expect(JSON.stringify(stored)).not.toContain(owner.userId);
    // The way in for sessions of one account does not reach it.
    await as(owner, 'get', `/api/sessions/${stored._id}`).expect(404);
  });

  it('stops being written when the permission ends or the mediator leaves', async () => {
    const device = await throughQr(as, colleague, of(child), storyId, { mode: 'ar' });
    const send = (from) => device.send(from, [event('paused', from)]);
    expect((await send(0)).status).toBe(200);
    await as(owner, 'delete', here(`/mediators/${colleague.userId}`));
    expect((await send(1)).status).toBe(404);
    await Group.updateOne({ groupId }, { $push: { mediators: { userId: colleague.userId } } });
    expect((await send(1)).status).toBe(200);
    await guardian('revoke', { keepSessions: true });
    expect((await send(2)).status).toBe(403);
  });

  it('is exported and erased by the owner, with codes only', async () => {
    const sessionId = await sit(child, storyId, [event('scene_started'), event('story_completed', 9)]);
    const csv = await as(owner, 'get', of(child, '/export?format=csv'));
    expect(csv.text.split('\r\n')).toHaveLength(3);
    const json = await as(owner, 'get', of(child, '/export'));
    expect(json.body.sessions).toHaveLength(1);
    expect(csv.text + JSON.stringify(json.body)).not.toMatch(/Maria|Terça|Ana/);
    expect(await DataAccess.countDocuments({ groupId, action: 'export', actorId: owner.userId })).toBe(2);
    await as(owner, 'delete', of(child, `/sessions/${sessionId}`)).expect(200);
    expect(await Session.countDocuments()).toBe(0);
  });

  it('shows the guardian the same progress, settings and stories', async () => {
    await as(owner, 'put', of(child, '/settings'), { settings: { calm: true } });
    await sit(child, storyId, [event('scene_started'), event('paused', 3), event('story_completed', 9)]);
    const { body } = await guardian('view');
    expect(body).toMatchObject({
      settings: { calm: true }, stories: ['A praia'],
      progress: { sessions: 1, storiesCompleted: 1, pausedMostAt: { scene: 0, count: 1, storyTitle: 'A praia' }, leftMostAt: null },
    });
    expect(JSON.stringify(body)).not.toMatch(/Terça|groupId|participantId/);
  });

  it('adds a group up only from five children on', async () => {
    const children = [child, ...await Promise.all([1, 2, 3].map(addChild))];
    for (const c of children) await sit(c, storyId, [event('story_completed', 5)]);
    expect((await as(owner, 'get', here())).body.summary).toBeNull();
    await sit(await addChild(), storyId, [event('abandoned', 5)]);
    expect((await as(owner, 'get', here())).body.summary).toEqual({ sessions: 5, completed: 4 });
  });
});

describe('progress', () => {
  it('says where, not how well', () => {
    const session = (storyId, ...events) => ({ storyId, events });
    const result = progress([
      session('a', event('paused', 1, 2), event('abandoned', 5, 2)),
      session('a', event('paused', 1, 2), event('paused', 4, 1), event('story_completed', 9, 3)),
      session('a', event('story_completed', 9, 3)),
      session('b', event('abandoned', 2, 0)),
    ], (id) => id.toUpperCase());
    expect(result).toEqual({
      sessions: 4,
      // The same story twice is one story.
      storiesCompleted: 1,
      pausedMostAt: { storyId: 'a', scene: 2, count: 2, storyTitle: 'A' },
      leftMostAt: { storyId: 'a', scene: 2, count: 1, storyTitle: 'A' },
    });
    expect(progress([], String)).toEqual({ sessions: 0, storiesCompleted: 0, pausedMostAt: null, leftMostAt: null });
  });
});
