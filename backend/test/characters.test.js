const request = require('supertest');
const app = require('../app');
const Character = require('../models/Character');
const { modelKey } = require('../utils/modelUrl');
const { createAuthedUser } = require('./helpers');

const A = 'https://example.com/a.glb';
const as = (user) => ({
  list: async () => (await request(app).get('/api/characters').set('Authorization', user.authHeader)).body.characters,
  keep: (body) => request(app).post('/api/characters').set('Authorization', user.authHeader).send(body),
  remove: (id) => request(app).delete(`/api/characters/${id}`).set('Authorization', user.authHeader),
  scene: async (modelUrl, title = 'Praia') => (await request(app).post('/api/scene').set('Authorization', user.authHeader)
    .send({ metadata: { title }, content: { avatar: { modelUrl } } })).body.sceneId,
});

describe('characters', () => {
  it('needs an account', async () => {
    expect((await request(app).get('/api/characters')).status).toBe(401);
    expect((await request(app).post('/api/characters').send({ url: A })).status).toBe(401);
    expect((await request(app).delete(`/api/characters/${'a'.repeat(40)}`)).status).toBe(401);
  });

  it('lists what the scenes already use, once, whatever stamp each was saved with', async () => {
    const me = as(await createAuthedUser());
    await me.scene(`${A}?_t=1`, 'Praia');
    await me.scene(`${A}?_t=2`, 'Escola');
    await me.scene('/default_model.glb');
    const list = await me.list();
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ scenes: 2, sceneTitle: 'Escola' });
  });

  it('gives the photo of a scene as the picture', async () => {
    const user = await createAuthedUser();
    const me = as(user);
    const sceneId = await me.scene(A);
    await request(app).put(`/api/scene/${sceneId}/thumbnail`).set('Authorization', user.authHeader)
      .send({ image: 'data:image/webp;base64,AAAA' });
    expect((await me.list())[0].cover).toMatchObject({ sceneId });
  });

  it('keeps one entry per file, and an empty name does not erase a good one', async () => {
    const me = as(await createAuthedUser());
    await me.keep({ url: A, name: 'Lia', source: 'upload' });
    await me.keep({ url: `${A}?_t=9` });
    const list = await me.list();
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ name: 'Lia', source: 'upload', scenes: 0 });
  });

  it('survives the same one kept twice at once', async () => {
    const me = as(await createAuthedUser());
    await Character.init();
    const all = await Promise.all([1, 2, 3, 4].map(() => me.keep({ url: A })));
    expect(all.map((r) => r.status)).toEqual([200, 200, 200, 200]);
    expect(await me.list()).toHaveLength(1);
  });

  it('removes from the list without touching the scene, and picking it again brings it back', async () => {
    const user = await createAuthedUser();
    const me = as(user);
    const sceneId = await me.scene(A);
    const [{ id }] = await me.list();
    expect((await me.remove(id)).status).toBe(200);
    expect(await me.list()).toEqual([]);
    const scene = await request(app).get(`/api/scene/${sceneId}`).set('Authorization', user.authHeader);
    expect(scene.body.content.avatar.modelUrl).toBe(A);
    await me.keep({ url: A });
    expect(await me.list()).toHaveLength(1);
  });

  it('lists the second character of a dialogue, once per scene, and lets it go', async () => {
    const user = await createAuthedUser();
    const me = as(user);
    const B = 'https://a.com/second.glb';
    const make = (avatar2) => request(app).post('/api/scene').set('Authorization', user.authHeader)
      .send({ metadata: { title: 'Conversa' }, content: { avatar: { modelUrl: A }, avatar2: { modelUrl: avatar2 } } });
    await make(B);
    await make(`${A}?_t=1`);
    await make('https://site.example/default_model.glb');
    await make('https://site.example/default_avatar.glb');
    const list = await me.list();
    expect(Object.fromEntries(list.map((c) => [c.url.split('?')[0], c.scenes]))).toEqual({ [A]: 4, [B]: 1 });
    expect((await me.remove(list.find((c) => c.url === B).id)).status).toBe(200);
    expect(await me.list()).toHaveLength(1);
  });

  it("keeps each account's list to itself", async () => {
    const me = as(await createAuthedUser());
    const other = as(await createAuthedUser());
    await me.keep({ url: A });
    const [{ id }] = await me.list();
    expect(await other.list()).toEqual([]);
    expect((await other.remove(id)).status).toBe(404);
    expect(await me.list()).toHaveLength(1);
  });

  it('keeps what was chosen in the maker, and what comes without it does not erase it', async () => {
    const me = as(await createAuthedUser());
    const look = { who: 'h3', years: 8, accessories: ['glasses'], tune: { eyes: 0.2 }, $where: 'x', 'a.b': 1 };
    await me.keep({ url: A, name: 'Lia', source: 'maker', look });
    await me.keep({ url: A });
    expect((await me.list())[0]).toMatchObject({ name: 'Lia', source: 'maker', look });
    // Not a look, or far too much of one: the character is kept without it.
    for (const [i, bad] of ['x', [1], { a: 'x'.repeat(5000) }].entries()) await me.keep({ url: `https://a.com/${i}.glb`, look: bad });
    expect((await me.list()).filter((c) => c.look)).toHaveLength(1);
  });

  describe('a character changed in the maker', () => {
    const B = 'https://example.com/b.glb';
    const setUp = async () => {
      const user = await createAuthedUser();
      const me = as(user);
      const scenes = [await me.scene(A), await me.scene(`${A}?_t=3`), await me.scene('https://example.com/other.glb'), await me.scene(A)];
      const { body: { storyId } } = await request(app).post('/api/story').set('Authorization', user.authHeader)
        .send({ metadata: { title: 'Recreio' }, scenes: scenes.slice(0, 3).map((sceneId) => ({ sceneId })) });
      await me.keep({ url: A, name: 'Lia', look: { who: 'h1' } });
      const { body: { id } } = await me.keep({ url: A });
      const replace = (body, who = user) => request(app).post(`/api/characters/${id}/replace`).set('Authorization', who.authHeader).send(body);
      const models = () => Promise.all(scenes.map(async (s) => (await request(app).get(`/api/scene/${s}`).set('Authorization', user.authHeader)).body.content.avatar.modelUrl));
      return { me, scenes, storyId, replace, models };
    };

    it('changes in the other scenes of that story, and nowhere else', async () => {
      const { me, scenes, storyId, replace, models } = await setUp();
      await me.keep({ url: B, name: 'Lia', look: { who: 'h2' } });
      expect((await replace({ url: B, storyId, exceptScene: scenes[0] })).body).toEqual({ scenes: 1 });
      expect(await models()).toEqual([A, B, 'https://example.com/other.glb', A]);
      expect((await me.list()).filter((c) => c.name === 'Lia').map((c) => c.url)).toEqual([B]);
    });

    it('needs both to be the caller’s own', async () => {
      const { storyId, replace, models } = await setUp();
      expect((await replace({ url: B, storyId })).status).toBe(404);
      const other = await createAuthedUser();
      await as(other).keep({ url: B });
      expect((await replace({ url: B, storyId }, other)).status).toBe(404);
      expect((await replace({ url: 'nope', storyId })).status).toBe(400);
      expect((await models()).slice(0, 1)).toEqual([A]);
    });
  });

  it('refuses addresses that are not web ones', async () => {
    const me = as(await createAuthedUser());
    for (const url of ['', 'blob:http://x/1', 'javascript:alert(1)', 'https://a.com/a b', { $ne: '' }, `https://a.com/${'x'.repeat(2000)}`]) {
      expect((await me.keep({ url })).status).toBe(400);
    }
    expect((await me.remove('nope')).status).toBe(400);
  });

  it('goes with the account', async () => {
    const user = await createAuthedUser();
    await as(user).keep({ url: A });
    const res = await request(app).delete('/api/auth/account').set('Authorization', user.authHeader).send({ password: user.password });
    expect(res.status).toBe(200);
    expect(await Character.countDocuments()).toBe(0);
  });
});

describe('modelKey', () => {
  it('ignores the stamp, the VALID version and the Cloudinary version', () => {
    const v = 'https://cdn.jsdelivr.net/gh/c-frame/valid-avatars-glb';
    expect(modelKey(`${v}@abc/avatars/x.glb`)).toBe(modelKey(`${v}/avatars/x.glb?_t=1`));
    const c = 'https://res.cloudinary.com/demo/raw/upload';
    expect(modelKey(`${c}/v12/contar/models/h.glb`)).toBe(modelKey(`${c}/v34/contar/models/h.glb`));
    expect(modelKey('https://a.com/x?sig=1&_t=2')).toBe('https://a.com/x?sig=1');
  });
});
