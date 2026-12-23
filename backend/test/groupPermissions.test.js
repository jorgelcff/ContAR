// Many accounts per file; read once, when the routes are built.
process.env.AUTH_RATE_LIMIT_MAX = '5000';
process.env.BCRYPT_COST = '4';
const request = require('supertest');
const app = require('../app');
const Consent = require('../models/Consent');
const Group = require('../models/Group');
const Invite = require('../models/Invite');
const Participant = require('../models/Participant');
const PlayPass = require('../models/PlayPass');
const Session = require('../models/Session');
const User = require('../models/User');
const { groupRoutes, inviteRoutes, adminRoutes } = require('../routes/groupRoutes');
const { GROUP_VERSION } = require('../consent/terms');
const { createAuthedUser } = require('./helpers');

/**
 * Every route of the groups, asked by every kind of account. A route added
 * without a line here fails the first test.
 *
 * What each account should get, in the order of WHO below:
 *   401 no login · 403 not for this role · 404 told it does not exist · 'ok' let in
 */
const WHO = ['nobody', 'author', 'otherMediator', 'removed', 'member', 'inviter', 'owner', 'admin'];
const OUTSIDE = [401, 404, 404, 404];
const ANYONE_IN = [...OUTSIDE, 'ok', 'ok', 'ok', 404];
const OWNER_ONLY = [...OUTSIDE, 403, 403, 'ok', 404];
const MEDIATORS = [401, 403, 'ok', 'ok', 'ok', 'ok', 'ok', 403];
const ADMIN = [401, 403, 403, 403, 403, 403, 403, 'ok'];

const asking = { conductor: 'Ana, Escola X', contact: 'ana@example.com' };
const accepted = {
  guardianName: 'Maria Responsável', relationship: 'mother', acceptsRecording: true, acceptsHealthData: true,
  termVersion: GROUP_VERSION, language: 'pt',
};
const G = '/api/groups/:g';
const P = `${G}/participants/:p`;

const ROUTES = [
  ['get', '/api/groups', MEDIATORS],
  ['post', '/api/groups', MEDIATORS, { name: 'Terça' }],
  ['get', '/api/groups/term', MEDIATORS],
  // Let in, and told the code is no good: the role was enough to ask.
  ['post', '/api/groups/join', [401, 403, 'asked', 'asked', 'asked', 'asked', 'asked', 403], { code: 'BBBB-BBBB-BBBB' }],
  ['get', G, ANYONE_IN],
  ['patch', G, OWNER_ONLY, { name: 'Quarta' }],
  ['delete', G, OWNER_ONLY],
  ['post', `${G}/transfer`, OWNER_ONLY, { userId: '' }],
  // Not offered to anyone here, so whoever is in gets a conflict.
  ['post', `${G}/transfer/accept`, [...OUTSIDE, 409, 409, 409, 404]],
  ['post', `${G}/mediators/invite`, OWNER_ONLY],
  // The mediator being removed is `member`: they may leave, a colleague may not throw them out.
  ['delete', `${G}/mediators/:member`, [...OUTSIDE, 'ok', 403, 'ok', 404]],
  ['post', `${G}/participants`, ANYONE_IN],
  ['delete', P, OWNER_ONLY],
  ['post', `${P}/invite`, ANYONE_IN, asking],
  ['delete', `${P}/invite`, ANYONE_IN],
  ['post', `${P}/consent`, ANYONE_IN, { ...asking, ...accepted, guardianChecked: true }],
  ['get', `${P}/guardian`, [...OUTSIDE, 403, 'ok', 'ok', 404]],
  ['post', `${P}/confirm`, [...OUTSIDE, 403, 'ok', 'ok', 404], { isGuardian: true, consentId: ':c' }],
  ['post', `${P}/revoke`, ANYONE_IN],
  ['post', `${G}/stories`, ANYONE_IN, { storyId: ':story' }],
  ['delete', `${G}/stories/:story`, ANYONE_IN],
  ['get', P, ANYONE_IN],
  ['put', `${P}/settings`, ANYONE_IN, { settings: { calm: true } }],
  ['post', `${P}/stories`, ANYONE_IN, { storyId: ':story' }],
  ['delete', `${P}/stories/:story`, ANYONE_IN],
  ['get', `${P}/export`, OWNER_ONLY],
  ['post', `${P}/sessions`, ANYONE_IN, { storyId: ':story', mode: 'browser', childAssent: 'yes' }],
  ['post', `${P}/passes`, ANYONE_IN, { storyId: ':story', mode: 'ar' }],
  ['get', `${P}/passes/:pass`, ANYONE_IN],
  ['post', `${P}/passes/:pass/end`, ANYONE_IN],
  ['get', `${P}/sessions/:sitting`, ANYONE_IN],
  ['delete', `${P}/sessions/:sitting`, OWNER_ONLY],
  ['post', `${P}/sessions/:sitting/events`, ANYONE_IN, { from: 0, events: [{ type: 'paused', scene: 0, t: 1 }] }],
  ['get', '/api/admin/mediators', ADMIN],
  ['put', '/api/admin/role', ADMIN, { email: ':author', role: 'author' }],
  // Not suspended, so not even an admin finds it.
  ['post', '/api/admin/groups/:g/transfer', [401, 403, 403, 403, 403, 403, 403, 404], { userId: ':member' }],
];

const mediator = async (name) => {
  const user = await createAuthedUser({ name });
  await User.updateOne({ _id: user.userId }, { $set: { role: 'mediator' } });
  return user;
};
const call = (user, method, path, body) => {
  const req = request(app)[method](path).set('Authorization', user?.authHeader || '');
  return body ? req.send(body) : req;
};

/** A group with everyone in it, a story, and one child: allowed on paper, recorded once, and with a renewal waiting to be confirmed. */
async function world() {
  const who = {
    nobody: null,
    author: await createAuthedUser({ name: 'Autora' }),
    otherMediator: await mediator('De outro grupo'),
    removed: await mediator('Removida'),
    member: await mediator('Colega'),
    inviter: await mediator('Quem convidou'),
    owner: await mediator('Dona'),
    admin: await createAuthedUser({ name: 'Admin' }),
  };
  process.env.ADMIN_EMAILS = who.admin.email;
  const joined = (user) => ({ userId: user.userId });
  const group = await Group.create({
    name: 'Segunda', ownerId: who.owner.userId,
    mediators: [who.owner, who.member, who.inviter, who.removed].map(joined),
  });
  await call(who.owner, 'delete', `/api/groups/${group.groupId}/mediators/${who.removed.userId}`).expect(200);
  // Belongs to a group of their own, with a child in it: having the role is not the point.
  const elsewhere = await Group.create({ name: 'Outro', ownerId: who.otherMediator.userId, mediators: [joined(who.otherMediator)] });
  const stranger = await Participant.create({ groupId: elsewhere.groupId, code: 'ZZZZ' });

  const base = `/api/groups/${group.groupId}/participants`;
  const child = (await call(who.inviter, 'post', base)).body;
  const itsPath = `${base}/${child.participantId}`;
  await call(who.owner, 'post', `${itsPath}/consent`, { ...asking, ...accepted, guardianChecked: true }).expect(201);
  // A published story of someone else's: assigning it depends on nothing but being in.
  const { storyId } = (await call(who.author, 'post', '/api/story', { metadata: { title: 'A praia' }, scenes: [] })).body;
  await call(who.author, 'put', `/api/story/${storyId}/publish`, { isPublic: true }).expect(200);
  await call(who.owner, 'post', `/api/groups/${group.groupId}/stories`, { storyId }).expect(201);
  const { sessionId } = (await call(who.owner, 'post', `${itsPath}/sessions`, { storyId, mode: 'browser', childAssent: 'yes' }).expect(201)).body;
  const { passId } = (await call(who.owner, 'post', `${itsPath}/passes`, { storyId, mode: 'browser' }).expect(201)).body;
  const { code } = (await call(who.inviter, 'post', `${itsPath}/invite`, asking)).body;
  await request(app).post('/api/invites/accept').send({ ...accepted, code }).expect(201);
  const consent = await Consent.findOne({ participantId: child.participantId, method: 'screen' }).lean();
  return { who, group, child, consent, elsewhere, stranger, storyId, sessionId, passId };
}

const fill = (value, w) => JSON.parse(JSON.stringify(value ?? null)
  .replaceAll(':g', w.group.groupId)
  .replaceAll(':story', w.storyId)
  .replaceAll(':sitting', w.sessionId)
  .replaceAll(':pass', w.passId)
  .replaceAll(':p', w.child.participantId)
  .replaceAll(':member', w.who.member.userId)
  .replaceAll(':author', w.who.author.email)
  .replaceAll(':c', w.consent.consentId)) ?? undefined;

/** Everything the routes could have changed. */
const everything = async () => JSON.stringify(await Promise.all(
  [Group, Participant, Consent, Invite, User, Session, PlayPass].map((model) => model.find().sort({ _id: 1 }).lean()),
));

beforeEach(() => {
  process.env.CONSENT_SECRET = 'unit_test_consent_secret_0123456789abcdef';
});
afterAll(() => { process.env.ADMIN_EMAILS = ''; });

describe('who may use the groups', () => {
  it('has a line here for every route there is', () => {
    const real = [['/api/groups', groupRoutes], ['/api/admin', adminRoutes]].flatMap(([base, router]) => (
      router.stack.filter((layer) => layer.route).flatMap(({ route }) => (
        Object.keys(route.methods).map((method) => `${method} ${base}${route.path === '/' ? '' : route.path}`)
      ))));
    const listed = ROUTES.map(([method, path]) => `${method} ${path}`
      .replace(':member', ':userId').replace(':story', ':storyId').replace(':sitting', ':sessionId').replace(':pass', ':passId').replace(':g', ':groupId').replace(/:p(?=\/|$)/, ':participantId'));
    expect(listed.sort()).toEqual(real.sort());
    expect(real.length).toBeGreaterThan(30);
  });

  it.each(ROUTES)('%s %s', async (method, path, expected, body) => {
    const w = await world();
    const before = await everything();
    // Those who are refused first: whatever they do must leave no trace.
    for (const [i, name] of WHO.entries()) {
      if (typeof expected[i] !== 'number') continue;
      const res = await call(w.who[name], method, fill(path, w), fill(body, w));
      expect(res.status, name).toBe(expected[i]);
      if (expected[i] === 404) expect(res.body, name).toEqual({ error: 'Not found' });
    }
    expect(await everything()).toBe(before);

    for (const [i, name] of WHO.entries()) {
      if (typeof expected[i] === 'number') continue;
      const { status, body: answer } = await call(w.who[name], method, fill(path, w), fill(body, w));
      if (expected[i] === 'asked') expect([status, answer.error], name).toEqual([404, 'Invite not found']);
      // The one before them may have used it up already; being refused is something else.
      else expect([200, 201, 404, 409, 410], name).toContain(status);
    }
  }, 30_000);

  // The loop above accepts "already done" from the second one on. Here each of
  // them is the first.
  it.each(ROUTES.flatMap(([method, path, expected, body]) => (
    WHO.filter((_, i) => expected[i] === 'ok').map((name) => [name, method, path, body])
  )))('lets %s in: %s %s', async (name, method, path, body) => {
    const w = await world();
    const { status } = await call(w.who[name], method, fill(path, w), fill(body, w));
    expect([200, 201]).toContain(status);
  }, 30_000);

  it('does not find a child of another group, whichever way it is asked', async () => {
    const w = await world();
    const before = await everything();
    for (const [method, path, , body] of ROUTES.filter(([, p]) => p.startsWith(P))) {
      const mine = path.replace(':g', w.group.groupId).replace(':p', w.stranger.participantId);
      const theirs = path.replace(':g', w.elsewhere.groupId).replace(':p', w.child.participantId);
      expect((await call(w.who.owner, method, mine, fill(body, w))).status, `${method} ${path}`).toBe(404);
      expect((await call(w.who.owner, method, theirs, fill(body, w))).status, `${method} ${path}`).toBe(404);
      expect((await call(w.who.otherMediator, method, theirs, fill(body, w))).status, `${method} ${path}`).toBe(404);
    }
    expect(await everything()).toBe(before);
  });

  it('takes the role away at once, whatever the token says', async () => {
    const w = await world();
    const path = `/api/groups/${w.group.groupId}`;
    await call(w.who.member, 'get', path).expect(200);
    await User.updateOne({ _id: w.who.member.userId }, { $set: { role: 'author' } });
    await call(w.who.member, 'get', path).expect(404);
  });

  it('is off without a key to protect the names with, and for an unconfirmed address', async () => {
    const w = await world();
    process.env.CONSENT_SECRET = '';
    await call(w.who.owner, 'post', '/api/groups', { name: 'x' }).expect(403);
    await call(w.who.owner, 'get', `/api/groups/${w.group.groupId}`).expect(404);
    process.env.CONSENT_SECRET = 'unit_test_consent_secret_0123456789abcdef';
    await User.updateMany({}, { $set: { emailVerified: false } });
    await call(w.who.owner, 'post', '/api/groups', { name: 'x' }).expect(403);
    await call(w.who.admin, 'get', '/api/admin/mediators').expect(403);
  });

  it('the invites ask for no account, and give every bad code the same answer', async () => {
    expect(inviteRoutes.stack.filter((l) => l.route).map((l) => l.route.path)).toEqual(['/view', '/accept', '/decline']);
    const w = await world();
    const { code: forMediator } = (await call(w.who.owner, 'post', `/api/groups/${w.group.groupId}/mediators/invite`)).body;
    for (const path of ['view', 'accept', 'decline']) {
      for (const code of [undefined, '', { $ne: '' }, 'BBBB-BBBB-BBBB', forMediator]) {
        const res = await request(app).post(`/api/invites/${path}`).send({ ...accepted, code });
        expect([res.status, res.body], `${path} ${code}`).toEqual([404, { error: 'Invite not found' }]);
      }
    }
  });
});
