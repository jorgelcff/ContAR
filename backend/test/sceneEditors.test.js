const request = require('supertest');
const app = require('../app');
const { createAuthedUser } = require('./helpers');
const sceneEditors = require('../utils/sceneEditors');

const SCENE = '22222222-2222-4222-8222-222222222222';
const claimAs = (user, body, sceneId = SCENE) => request(app)
  .post(`/api/scene/${sceneId}/editing`).set('Authorization', user.authHeader).send(body);
const save = (user, editorId, title) => request(app)
  .post('/api/scene').set('Authorization', user.authHeader)
  .send({ sceneId: SCENE, editorId, metadata: { title }, content: {} });

beforeEach(() => sceneEditors.clearAll());

describe('one editor per scene', () => {
  it('lets the first claim, refuses the second until it takes over, then refuses the first', async () => {
    const user = await createAuthedUser();
    expect((await claimAs(user, { editorId: 'a' })).body).toEqual({ holder: true });
    expect((await claimAs(user, { editorId: 'b' })).body).toEqual({ holder: false });
    expect((await claimAs(user, { editorId: 'a' })).body).toEqual({ holder: true });
    expect((await claimAs(user, { editorId: 'b', takeOver: true })).body).toEqual({ holder: true });
    expect((await claimAs(user, { editorId: 'a' })).body).toEqual({ holder: false });
  });

  it('refuses a save from the editor that lost the scene, and keeps the other\'s', async () => {
    const user = await createAuthedUser();
    await claimAs(user, { editorId: 'a' });
    expect((await save(user, 'a', 'Primeira')).status).toBe(200);
    await claimAs(user, { editorId: 'b', takeOver: true });
    const late = await save(user, 'a', 'Atrasada');
    expect([late.status, late.body.code]).toEqual([409, 'editingElsewhere']);
    expect((await save(user, 'b', 'Segunda')).status).toBe(200);
    const scene = await request(app).get(`/api/scene/${SCENE}`).set('Authorization', user.authHeader);
    expect(scene.body.metadata.title).toBe('Segunda');
  });

  it('never refuses a save that names no editor', async () => {
    const user = await createAuthedUser();
    await claimAs(user, { editorId: 'a' });
    expect((await save(user, undefined, 'Sem editor')).status).toBe(200);
  });

  it('lets go of a claim nobody renews, so a closed phone tab does not lock the scene', () => {
    const t0 = 1_000_000;
    expect(sceneEditors.claim('u', SCENE, 'a', { now: t0 })).toBe(true);
    expect(sceneEditors.claim('u', SCENE, 'b', { now: t0 + sceneEditors.CLAIM_MS - 1 })).toBe(false);
    expect(sceneEditors.claim('u', SCENE, 'b', { now: t0 + sceneEditors.CLAIM_MS })).toBe(true);
  });

  it('frees the scene on release', async () => {
    const user = await createAuthedUser();
    await claimAs(user, { editorId: 'a' });
    await claimAs(user, { editorId: 'a', release: true });
    expect((await claimAs(user, { editorId: 'b' })).body).toEqual({ holder: true });
  });

  it('keeps one account\'s claims apart from another\'s, and hides scenes that are not yours', async () => {
    const [owner, other] = [await createAuthedUser(), await createAuthedUser()];
    await save(owner, undefined, 'Do dono');
    await claimAs(owner, { editorId: 'a' });
    expect((await claimAs(other, { editorId: 'b', takeOver: true })).status).toBe(404);
    expect((await claimAs(owner, { editorId: 'a' })).body).toEqual({ holder: true });
  });

  it('asks for a session', async () => {
    const res = await request(app).post(`/api/scene/${SCENE}/editing`).send({ editorId: 'a' });
    expect(res.status).toBe(401);
  });
});
