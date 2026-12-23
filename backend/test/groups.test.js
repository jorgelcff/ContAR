// Many accounts per file; read once, when the routes are built.
process.env.AUTH_RATE_LIMIT_MAX = '5000';
process.env.BCRYPT_COST = '4';
const request = require('supertest');
const app = require('../app');
const Consent = require('../models/Consent');
const DataAccess = require('../models/DataAccess');
const Group = require('../models/Group');
const Invite = require('../models/Invite');
const Participant = require('../models/Participant');
const Session = require('../models/Session');
const User = require('../models/User');
const { GROUP_VERSION, LANGUAGES, TERMS, renderTerm } = require('../consent/terms');
const { sweepConsents, addMonths, DAY_MS } = require('../utils/sessionRetention');
const { sweepGroups } = require('../utils/groupRetention');
const { createAuthedUser } = require('./helpers');

const asking = { conductor: 'Ana, Escola X', contact: 'ana@example.com' };
const accepted = {
  guardianName: 'Maria Responsável', relationship: 'mother', acceptsRecording: true, acceptsHealthData: true,
  termVersion: GROUP_VERSION, language: 'pt',
};

let owner;
let colleague;
let admin;
let groupId;

const as = (user, method, path, body) => {
  const req = request(app)[method](path).set('Authorization', user.authHeader);
  return body ? req.send(body) : req;
};
const open = (method, path, body) => request(app)[method](path).send(body);
const mediator = async (name) => {
  const user = await createAuthedUser({ name });
  await User.updateOne({ _id: user.userId }, { $set: { role: 'mediator' } });
  return user;
};
const here = (path = '') => `/api/groups/${groupId}${path}`;
const childPath = (child, path = '') => here(`/participants/${child.participantId}${path}`);

const addChild = async () => (await as(owner, 'post', here('/participants'))).body;
const invite = async (child, by = owner) => (await as(by, 'post', childPath(child, '/invite'), asking)).body.code;
const accept = async (code, over = {}) => open('post', '/api/invites/accept', { ...accepted, code, ...over });
const statusOf = async (child) => (await as(owner, 'get', here())).body.participants.find((p) => p.participantId === child.participantId);
const confirm = async (child, isGuardian = true) => {
  const { consentId } = (await as(owner, 'get', childPath(child, '/guardian'))).body;
  return as(owner, 'post', childPath(child, '/confirm'), { consentId, isGuardian });
};
/** Invited, accepted and confirmed. */
const activeChild = async () => {
  const child = await addChild();
  const { guardianCode } = (await accept(await invite(child))).body;
  await confirm(child).then((r) => expect(r.status).toBe(200));
  return { ...child, guardianCode };
};
/** What the next stage will write: one sitting of this child. */
const record = async (child) => Session.create({
  groupId, participantId: child.participantId, participantCode: child.code, storyId: 'story',
  consentId: (await Consent.findOne({ participantId: child.participantId }).sort({ acceptedAt: -1 })).consentId,
  mode: 'browser', startedAt: new Date(), endedAt: new Date(), expiresAt: addMonths(new Date(), 6),
});
const guardian = (path, code, more) => open('post', `/api/guardian/${path}`, { code, ...more });

beforeEach(async () => {
  process.env.CONSENT_SECRET = 'unit_test_consent_secret_0123456789abcdef';
  [owner, colleague, admin] = [await mediator('Ana'), await mediator('Bia'), await createAuthedUser({ name: 'Admin' })];
  process.env.ADMIN_EMAILS = admin.email;
  groupId = (await as(owner, 'post', '/api/groups', { name: 'Terça, tarde' })).body.groupId;
  const { code } = (await as(owner, 'post', here('/mediators/invite'))).body;
  await as(colleague, 'post', '/api/groups/join', { code });
});
afterAll(() => { process.env.ADMIN_EMAILS = ''; });

describe('a group', () => {
  it('has a neutral name and nowhere to write about a child', async () => {
    await as(owner, 'post', '/api/groups', { name: '   ' }).expect(400);
    await as(owner, 'post', here('/participants'), { name: 'Pedro', notes: 'TEA', code: 'PEDRO' });
    const stored = await Participant.findOne().lean();
    expect(Object.keys(stored).sort()).toEqual(['__v', '_id', 'code', 'groupId', 'participantId', 'settings', 'stories', 'waitingSince']);
    expect(stored.code).toMatch(/^[2-9B-DF-HJKMNP-TV-Z]{4}$/);
  });

  it('is joined once per invite, and only by a mediator', async () => {
    const { code } = (await as(owner, 'post', here('/mediators/invite'))).body;
    await as(await createAuthedUser(), 'post', '/api/groups/join', { code }).expect(403);
    // Already in: does not use it up.
    await as(colleague, 'post', '/api/groups/join', { code }).expect(200);
    const [third, fourth] = [await mediator('C'), await mediator('D')];
    const both = await Promise.all([third, fourth].map((u) => as(u, 'post', '/api/groups/join', { code })));
    expect(both.map((r) => r.status).sort()).toEqual([201, 404]);
    expect((await Group.findOne().lean()).mediators).toHaveLength(3);
  });

  it('is not joined with a guardian’s invite, nor after a week', async () => {
    const third = await mediator('C');
    await as(third, 'post', '/api/groups/join', { code: await invite(await addChild()) }).expect(404);
    const { code } = (await as(owner, 'post', here('/mediators/invite'))).body;
    await Invite.updateMany({ kind: 'mediator' }, { $set: { expiresAt: new Date(Date.now() - 1000) } });
    await as(third, 'post', '/api/groups/join', { code }).expect(404);
  });

  it('is passed on only to who accepts it', async () => {
    await as(colleague, 'post', here('/transfer/accept')).expect(409);
    await as(owner, 'post', here('/transfer'), { userId: admin.userId }).expect(400);
    await as(owner, 'post', here('/transfer'), { userId: colleague.userId }).expect(200);
    expect((await as(colleague, 'get', '/api/groups')).body.groups[0]).toMatchObject({ isOwner: false, offeredToMe: true });
    await as(owner, 'delete', here(`/mediators/${owner.userId}`)).expect(409);
    await as(colleague, 'post', here('/transfer/accept')).expect(200);
    await as(owner, 'patch', here(), { name: 'x' }).expect(403);
    await as(owner, 'delete', here(`/mediators/${owner.userId}`)).expect(200);
    await as(owner, 'get', here()).expect(404);
  });

  it('keeps the children when a mediator leaves, but not the invites they handed out', async () => {
    const child = await activeChild();
    const waiting = await addChild();
    const code = await invite(waiting, colleague);
    await as(colleague, 'delete', here(`/mediators/${colleague.userId}`)).expect(200);
    await as(colleague, 'get', here()).expect(404);
    expect((await open('post', '/api/invites/view', { code })).status).toBe(404);
    expect((await statusOf(child)).status).toBe('active');
    expect((await guardian('view', child.guardianCode)).body.mediators.map((m) => m.name)).toEqual(['Ana']);
    expect(await DataAccess.countDocuments({ action: 'member_left', subjectId: colleague.userId })).toBe(1);
  });

  it('erases everything about the children when it closes', async () => {
    const child = await activeChild();
    await record(child);
    await invite(await addChild());
    expect((await as(owner, 'delete', here())).body).toEqual({ closed: true, participants: 2 });
    expect(await Promise.all([Group, Participant, Session, Invite].map((m) => m.countDocuments()))).toEqual([0, 0, 0, 0]);
    // The proof that there was a permission, with nobody in it.
    expect(await Consent.find().lean()).toMatchObject([{ participantId: '', participantCode: '', guardianName: '', invitedBy: '', guardianCodeHash: '' }]);
    expect((await guardian('view', child.guardianCode)).status).toBe(404);
  });
});

describe('inviting a guardian', () => {
  it('shows the term in their language and says nothing about the group', async () => {
    const child = await addChild();
    const code = await invite(child);
    const { body } = await open('post', '/api/invites/view', { code, language: 'fr' });
    expect(body).toMatchObject({ participantCode: child.code, term: { language: 'fr', version: GROUP_VERSION } });
    expect(JSON.stringify(body)).toContain('Ana, Escola X');
    expect(JSON.stringify(body)).not.toMatch(/Terça|\{\{/);
    expect(JSON.stringify(await Invite.find().lean())).not.toContain(code.slice(0, 4));
  });

  it('has the whole term in the four languages', () => {
    for (const language of LANGUAGES) {
      const { sections, checks } = renderTerm({ version: GROUP_VERSION, language, ...asking });
      expect(sections).toHaveLength(TERMS['1.0'].pt.sections.length + 1);
      expect(new Set(sections.map((s) => s.heading)).size).toBe(sections.length);
      expect(checks).toHaveLength(2);
      expect(JSON.stringify(sections)).not.toMatch(/\{\{|undefined/);
    }
  });

  it('takes nothing incomplete, and does not use the invite up for it', async () => {
    const code = await invite(await addChild());
    for (const gap of [{ guardianName: ' ' }, { relationship: 'x' }, { acceptsRecording: 'true' }, { acceptsHealthData: undefined }]) {
      expect((await accept(code, gap)).status, JSON.stringify(gap)).toBe(400);
    }
    expect((await accept(code, { termVersion: '1.0' })).status).toBe(409);
    expect((await accept(code)).status).toBe(201);
    expect((await accept(code)).status).toBe(404);
  });

  it('is accepted once even when pressed twice', async () => {
    const child = await addChild();
    const code = await invite(child);
    const both = await Promise.all([accept(code), accept(code)]);
    expect(both.map((r) => r.status).sort()).toEqual([201, 404]);
    expect(await Consent.countDocuments({ participantId: child.participantId })).toBe(1);
  });

  it('may be refused, cancelled or replaced', async () => {
    const child = await addChild();
    const refused = await invite(child);
    await open('post', '/api/invites/decline', { code: refused }).expect(200);
    const cancelled = await invite(child);
    await as(owner, 'delete', childPath(child, '/invite')).expect(200);
    const replaced = await invite(child);
    const last = await invite(child);
    for (const code of [refused, cancelled, replaced]) expect((await accept(code)).status).toBe(404);
    expect((await accept(last)).status).toBe(201);
  });

  it('counts for nothing until a mediator says it was the guardian', async () => {
    const child = await addChild();
    const { guardianCode } = (await accept(await invite(child))).body;
    expect(await statusOf(child)).toMatchObject({ status: 'to_confirm', toConfirm: true });
    expect((await guardian('view', guardianCode)).body).toMatchObject({ pending: true, active: false, sessions: [] });

    // What was read is what is confirmed.
    await as(owner, 'post', childPath(child, '/confirm'), { consentId: 'other', isGuardian: true }).expect(409);
    await as(owner, 'post', childPath(child, '/confirm'), { isGuardian: 'yes' }).expect(400);
    await confirm(child).then((r) => expect(r.status).toBe(200));
    expect((await statusOf(child)).status).toBe('active');
    expect((await guardian('view', guardianCode)).body).toMatchObject({ active: true, participantCode: child.code });
  });

  it('leaves no trace of someone who was not the guardian', async () => {
    const child = await addChild();
    const { guardianCode } = (await accept(await invite(child))).body;
    await confirm(child, false).then((r) => expect(r.body).toEqual({ confirmed: false }));
    expect(await Consent.countDocuments()).toBe(0);
    expect((await guardian('view', guardianCode)).status).toBe(404);
    expect((await statusOf(child)).status).toBe('waiting');
  });

  // The link of a renewal, forwarded: accepting it hands out a guardian code.
  it('does not open the earlier sessions to whoever accepted a second invite', async () => {
    const child = await activeChild();
    await record(child);
    const { guardianCode: intruder } = (await accept(await invite(child), { guardianName: 'Outra Pessoa' })).body;
    for (const path of ['view', 'export']) {
      const { body } = await guardian(path, intruder);
      expect(body.sessions).toEqual([]);
      expect(JSON.stringify(body)).not.toContain('Maria');
    }
    expect((await guardian('revoke', intruder)).body).toEqual({ revoked: true, erased: 0 });
    expect(await Session.countDocuments()).toBe(1);
    expect((await guardian('view', child.guardianCode)).body.sessions).toHaveLength(1);
  });

  it('keeps the old permission until the new one is confirmed, then retires its code', async () => {
    const child = await activeChild();
    await record(child);
    const { guardianCode: fresh } = (await accept(await invite(child))).body;
    expect(await statusOf(child)).toMatchObject({ status: 'active', toConfirm: true });
    await confirm(child);
    expect((await guardian('view', child.guardianCode)).status).toBe(404);
    expect((await guardian('view', fresh)).body.sessions).toHaveLength(1);
  });

  it('can be on paper, in front of the mediator', async () => {
    const child = await addChild();
    const paper = { ...asking, ...accepted };
    await as(owner, 'post', childPath(child, '/consent'), paper).expect(400);
    const { body } = await as(owner, 'post', childPath(child, '/consent'), { ...paper, guardianChecked: true });
    expect((await statusOf(child)).status).toBe('active');
    expect((await guardian('view', body.guardianCode)).body.active).toBe(true);
  });

  it('asks again when the term changes', async () => {
    const child = await activeChild();
    await Consent.updateMany({}, { $set: { 'term.version': '1.0' } });
    expect((await statusOf(child)).status).toBe('outdated');
  });
});

describe('the guardian', () => {
  it('sees who sees, with whoever came after marked, and nothing of the group', async () => {
    const child = await activeChild();
    const { code } = (await as(owner, 'post', here('/mediators/invite'))).body;
    await as(await mediator('Caio'), 'post', '/api/groups/join', { code });
    const { body } = await guardian('view', child.guardianCode);
    expect(body.mediators.map((m) => [m.name, m.isNew])).toEqual([['Ana', false], ['Bia', false], ['Caio', true]]);
    expect(JSON.stringify(body)).not.toMatch(/Terça|groupId|userId/);
    expect(JSON.stringify(body)).not.toContain(colleague.email);
  });

  it('never reaches a child with the same code in another group', async () => {
    const mine = await activeChild();
    await record(mine);
    const other = (await as(colleague, 'post', '/api/groups', { name: 'Outro' })).body.groupId;
    const twin = await Participant.create({ groupId: other, code: mine.code });
    await Session.create({
      groupId: other, participantId: twin.participantId, participantCode: twin.code, storyId: 's', consentId: 'x',
      mode: 'browser', startedAt: new Date(), endedAt: new Date(), expiresAt: addMonths(new Date(), 6),
    });
    // And one from the time a permission belonged to an account.
    await Session.create({
      ownerId: owner.userId, participantCode: mine.code, storyId: 's', consentId: 'y',
      mode: 'browser', startedAt: new Date(), endedAt: new Date(), expiresAt: addMonths(new Date(), 6),
    });
    expect((await guardian('view', mine.guardianCode)).body.sessions).toHaveLength(1);
    expect((await guardian('revoke', mine.guardianCode)).body).toEqual({ revoked: true, erased: 1 });
    expect(await Session.countDocuments()).toBe(2);
    expect(await Participant.countDocuments({ participantId: twin.participantId })).toBe(1);
  });

  it('erases the child from the group, or only stops', async () => {
    const [kept, gone] = [await activeChild(), await activeChild()];
    await record(kept);
    await guardian('revoke', kept.guardianCode, { keepSessions: true });
    expect((await statusOf(kept)).status).toBe('withdrawn');
    expect(await Session.countDocuments()).toBe(1);
    await guardian('revoke', gone.guardianCode);
    expect(await statusOf(gone)).toBeUndefined();
    expect(await Consent.countDocuments({ participantId: '' })).toBe(1);
  });

  it('may ask in person: any mediator stops it', async () => {
    const child = await activeChild();
    await as(colleague, 'post', childPath(child, '/revoke')).expect(200);
    expect((await statusOf(child)).status).toBe('withdrawn');
  });
});

describe('the admin', () => {
  const setRole = (email, role) => as(admin, 'put', '/api/admin/role', { email, role });

  it('lets mediators in, and sees no group name, child or guardian', async () => {
    const teacher = await createAuthedUser({ name: 'Caio' });
    await as(teacher, 'post', '/api/groups', { name: 'x' }).expect(403);
    await setRole(` ${teacher.email.toUpperCase()} `, 'mediator').then((r) => expect(r.status).toBe(200));
    await as(teacher, 'post', '/api/groups', { name: 'x' }).expect(201);
    await setRole(teacher.email, 'admin').then((r) => expect(r.status).toBe(400));
    await setRole('ninguem@example.com', 'mediator').then((r) => expect(r.status).toBe(404));

    const child = await activeChild();
    await setRole(owner.email, 'author');
    const seen = JSON.stringify((await as(admin, 'get', '/api/admin/mediators')).body);
    expect(seen).toContain(groupId);
    for (const secret of ['Terça', 'Maria', child.participantId, `"${child.code}"`]) expect(seen).not.toContain(secret);
  });

  it('suspends the groups of who loses the role, with the guardians still able to act', async () => {
    const child = await activeChild();
    await setRole(owner.email, 'author');
    await as(owner, 'get', here()).expect(404);
    await as(colleague, 'get', here()).expect(200);
    await as(colleague, 'post', here('/participants')).expect(409);
    await as(colleague, 'post', childPath(child, '/invite'), asking).expect(409);
    expect((await guardian('view', child.guardianCode)).status).toBe(200);
    expect((await guardian('revoke', child.guardianCode)).status).toBe(200);
    await setRole(owner.email, 'mediator');
    await as(owner, 'post', here('/participants')).expect(201);
  });

  it('hands a suspended group to someone already in it, and no other', async () => {
    const stranger = await mediator('C');
    await as(admin, 'post', `/api/admin/groups/${groupId}/transfer`, { userId: colleague.userId }).expect(404);
    await setRole(owner.email, 'author');
    await as(admin, 'post', `/api/admin/groups/${groupId}/transfer`, { userId: stranger.userId }).expect(404);
    await as(admin, 'post', `/api/admin/groups/${groupId}/transfer`, { userId: owner.userId }).expect(404);
    await as(admin, 'post', `/api/admin/groups/${groupId}/transfer`, { userId: colleague.userId }).expect(200);
    expect(await Group.findOne().lean()).toMatchObject({ ownerId: colleague.userId, frozenAt: null, mediators: [{ userId: colleague.userId }] });
  });

  it('takes who loses the role out of everyone else’s groups', async () => {
    await setRole(colleague.email, 'author');
    await setRole(colleague.email, 'mediator');
    await as(colleague, 'get', here()).expect(404);
  });
});

describe('what is left behind', () => {
  const later = (days) => new Date(Date.now() + days * DAY_MS);

  it('clears codes nobody authorised, once no invite is open', async () => {
    const [empty, invited, active] = [await addChild(), await addChild(), await activeChild()];
    await invite(invited);
    expect(await sweepGroups(later(6))).toBe(0);
    // The invite still open is what keeps the second.
    await Invite.updateMany({}, { $set: { expiresAt: later(9) } });
    expect(await sweepGroups(later(8))).toBe(1);
    expect((await Participant.find().lean()).map((p) => p.code).sort()).toEqual([invited.code, active.code].sort());
    expect(empty.code).toBeTruthy();
    expect(await sweepGroups(later(10))).toBe(1);
  });

  it('clears an acceptance nobody confirmed, and a group nobody took over', async () => {
    const child = await addChild();
    await accept(await invite(child));
    await sweepGroups(later(29));
    expect(await Consent.countDocuments()).toBe(1);
    await sweepGroups(later(31));
    expect(await Consent.countDocuments()).toBe(0);

    await as(admin, 'put', '/api/admin/role', { email: owner.email, role: 'author' });
    await sweepGroups(later(29));
    expect(await Group.countDocuments()).toBe(1);
    await sweepGroups(later(31));
    expect(await Group.countDocuments()).toBe(0);
  });

  it('clears a child half a year after the last session', async () => {
    const child = await activeChild();
    await sweepConsents(addMonths(new Date(), 5));
    expect((await statusOf(child)).status).toBe('active');
    await sweepConsents(addMonths(new Date(), 7));
    expect(await Participant.countDocuments()).toBe(0);
    expect(await Consent.findOne().lean()).toMatchObject({ revokedBy: 'expired', guardianName: '', participantId: '' });
  });

  it('asks before an account takes other people’s group with it', async () => {
    const child = await activeChild();
    await record(child);
    const erase = (more) => as(owner, 'delete', '/api/auth/account', { password: owner.password, ...more });
    expect((await erase()).body.sharedGroups).toBe(1);
    expect(await User.countDocuments({ _id: owner.userId })).toBe(1);
    await erase({ closeGroups: true }).then((r) => expect(r.status).toBe(200));
    const counts = await Promise.all([Group, Participant, Session, Consent, Invite].map((m) => m.countDocuments()));
    expect(counts).toEqual([0, 0, 0, 0, 0]);
  });

  it('lets a mediator’s account go without touching the group', async () => {
    await activeChild();
    await as(colleague, 'delete', '/api/auth/account', { password: colleague.password }).expect(200);
    const { body } = await as(owner, 'get', here());
    expect([body.mediators.length, body.participants.length]).toEqual([1, 1]);
  });

  it('expires the invites in the database itself', async () => {
    await Invite.init();
    const ttl = (await Invite.collection.indexes()).filter((i) => i.expireAfterSeconds === 0);
    expect(ttl.map((i) => Object.keys(i.key)[0])).toEqual(['expiresAt']);
  });
});
