const request = require('supertest');
const app = require('../app');
const Scene = require('../models/Scene');
const { createAuthedUser } = require('./helpers');

// The place of a scene and the things on its stage (utils/stageSet.js).
const save = (user, content, sceneId) => request(app).post('/api/scene').set('Authorization', user.authHeader)
  .send({ sceneId, metadata: { title: 'Recreio' }, content: { avatar: { modelUrl: '' }, ...content } });
const stored = async (res) => (await Scene.findOne({ sceneId: res.body.sceneId }).lean()).content;

describe('how close a scene is seen', () => {
  it('is kept when known, and gone for whole bodies', async () => {
    const user = await createAuthedUser();
    const res = await save(user, { shot: 'face' });
    expect((await stored(res)).shot).toBe('face');
    expect(await stored(await save(user, {}, res.body.sceneId))).not.toHaveProperty('shot');
    expect(await stored(await save(user, { shot: 'feet' }))).not.toHaveProperty('shot');
  });
});

describe('the place and the things of a scene', () => {
  it('are kept, and gone when the author takes them away', async () => {
    const user = await createAuthedUser();
    const res = await save(user, { place: 'playground', props: [{ id: 'ball', x: 0.75, z: 0.15 }] });
    expect(await stored(res)).toMatchObject({ place: 'playground', props: [{ id: 'ball', x: 0.75, z: 0.15 }] });
    const after = await stored(await save(user, {}, res.body.sceneId));
    expect(after).not.toHaveProperty('place');
    expect(after).not.toHaveProperty('props');
  });

  it('only as known ids and numbers within reach, three at most', async () => {
    const user = await createAuthedUser();
    const ball = { id: 'ball', x: 50, z: 'x', note: 'nome de alguém' };
    const content = await stored(await save(user, { place: '<script>', props: [{ id: 'gun' }, ball, ball, ball, ball] }));
    expect(content).not.toHaveProperty('place');
    expect(content.props).toEqual([ball, ball, ball].map(() => ({ id: 'ball', x: 2, z: 0 })));
    expect(await stored(await save(user, { props: 'ball' }))).not.toHaveProperty('props');
  });
});
