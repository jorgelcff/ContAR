const request = require('supertest');
const app = require('../app');
const Scene = require('../models/Scene');
const { createAuthedUser } = require('./helpers');

// The feeling on a face, apart from the pose (utils/face.js).
const stored = async (user, avatar, avatar2) => {
  const res = await request(app).post('/api/scene').set('Authorization', user.authHeader)
    .send({ metadata: { title: 'Rosto' }, content: { avatar: { modelUrl: '', ...avatar }, ...(avatar2 ? { avatar2 } : {}) } });
  return (await Scene.findOne({ sceneId: res.body.sceneId }).lean()).content;
};

describe('the face of a character', () => {
  it('is kept for both, and left out when it is the pose\'s own', async () => {
    const user = await createAuthedUser();
    const second = { modelUrl: 'https://example.com/b.glb', face: 'worry' };
    const both = await stored(user, { face: 'sadness' }, second);
    expect([both.avatar.face, both.avatar2.face]).toEqual(['sadness', 'worry']);
    const none = await stored(user, {}, { ...second, face: undefined });
    expect(none.avatar).not.toHaveProperty('face');
    expect(none.avatar2).not.toHaveProperty('face');
  });

  it('is only one of the known ones', async () => {
    const user = await createAuthedUser();
    const content = await stored(user, { face: '<b>' }, { modelUrl: 'https://example.com/b.glb', face: { $gt: '' } });
    expect(content.avatar).not.toHaveProperty('face');
    expect(content.avatar2).not.toHaveProperty('face');
  });
});
