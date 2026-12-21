const request = require('supertest');
const app = require('../app');
const { createAuthedUser } = require('./helpers');

const sampleScene = {
  metadata: { title: 'Test Scene', theme: '' },
  content: {
    avatar: { modelUrl: 'https://example.com/avatar.glb', posePreset: 'idle' },
    narrative: { text: 'Hello', audioUrl: '', displayMode: 'bubble' },
  },
};

describe('POST /api/scene', () => {
  it('rejects unauthenticated requests', async () => {
    const res = await request(app).post('/api/scene').send(sampleScene);
    expect(res.status).toBe(401);
  });

  it('creates a scene owned by the caller and returns a UUID sceneId', async () => {
    const user = await createAuthedUser();
    const res = await request(app)
      .post('/api/scene')
      .set('Authorization', user.authHeader)
      .send(sampleScene);

    expect(res.status).toBe(200);
    expect(res.body.sceneId).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i);
  });

  it('updates the same scene in place when sceneId is passed again (upsert, not duplicate)', async () => {
    const user = await createAuthedUser();
    const first = await request(app)
      .post('/api/scene')
      .set('Authorization', user.authHeader)
      .send(sampleScene);

    const updated = await request(app)
      .post('/api/scene')
      .set('Authorization', user.authHeader)
      .send({ ...sampleScene, sceneId: first.body.sceneId, metadata: { title: 'Renamed' } });

    expect(updated.body.sceneId).toBe(first.body.sceneId);

    const list = await request(app).get('/api/scene').set('Authorization', user.authHeader);
    expect(list.body.scenes).toHaveLength(1);
    expect(list.body.scenes[0].metadata.title).toBe('Renamed');
  });

  it("refuses to write over another account's scene", async () => {
    // The upsert used to match on sceneId alone and set ownerId to the caller,
    // so posting a sceneId you had merely seen took the scene over: it left the
    // owner's list and joined yours. Scene ids are public — they are the
    // /scene/:id share link — so sharing a scene gave it away.
    const owner = await createAuthedUser();
    const attacker = await createAuthedUser();

    const created = await request(app)
      .post('/api/scene')
      .set('Authorization', owner.authHeader)
      .send(sampleScene);
    const { sceneId } = created.body;

    const hijack = await request(app)
      .post('/api/scene')
      .set('Authorization', attacker.authHeader)
      .send({ ...sampleScene, sceneId, metadata: { title: 'Taken over' } });
    expect(hijack.status).toBe(403);

    // The scene is untouched and still the owner's.
    const after = await request(app).get(`/api/scene/${sceneId}`).set('Authorization', owner.authHeader);
    expect(after.body.metadata.title).toBe('Test Scene');

    const ownerList = await request(app).get('/api/scene').set('Authorization', owner.authHeader);
    expect(ownerList.body.scenes.map((s) => s.sceneId)).toContain(sceneId);

    const attackerList = await request(app).get('/api/scene').set('Authorization', attacker.authHeader);
    expect(attackerList.body.scenes.map((s) => s.sceneId)).not.toContain(sceneId);
  });

  it('ignores a client-supplied sceneId that is not a valid UUID (mints a real one instead)', async () => {
    const user = await createAuthedUser();
    const res = await request(app)
      .post('/api/scene')
      .set('Authorization', user.authHeader)
      .send({ ...sampleScene, sceneId: 'not-a-uuid' });

    expect(res.status).toBe(200);
    expect(res.body.sceneId).not.toBe('not-a-uuid');
  });
});

describe('GET /api/scene/:id', () => {
  it('reports a conflict instead of overwriting a newer save from another tab', async () => {
    // Autosave fires every few seconds, so two tabs on one scene otherwise take
    // turns overwriting each other with whatever each had in memory, and
    // whoever loses never finds out.
    const user = await createAuthedUser();
    const first = await request(app)
      .post('/api/scene')
      .set('Authorization', user.authHeader)
      .send(sampleScene);
    const { sceneId, updatedAt } = first.body;
    expect(updatedAt).toBeTruthy();

    // Tab A saves, moving the scene forward.
    await request(app)
      .post('/api/scene')
      .set('Authorization', user.authHeader)
      .send({ ...sampleScene, sceneId, baseUpdatedAt: updatedAt, metadata: { title: 'From tab A' } });

    // Tab B is still working from the original version.
    const stale = await request(app)
      .post('/api/scene')
      .set('Authorization', user.authHeader)
      .send({ ...sampleScene, sceneId, baseUpdatedAt: updatedAt, metadata: { title: 'From tab B' } });

    expect(stale.status).toBe(409);
    const after = await request(app).get(`/api/scene/${sceneId}`).set('Authorization', user.authHeader);
    expect(after.body.metadata.title).toBe('From tab A');
  });

  it('still saves when the client sends no base version (older clients)', async () => {
    const user = await createAuthedUser();
    const created = await request(app)
      .post('/api/scene').set('Authorization', user.authHeader).send(sampleScene);
    const res = await request(app)
      .post('/api/scene').set('Authorization', user.authHeader)
      .send({ ...sampleScene, sceneId: created.body.sceneId, metadata: { title: 'No version' } });
    expect(res.status).toBe(200);
  });

  // The id alone used to open any scene, drafts included.
  describe('who may read it', () => {
    async function sceneBy(user) {
      const res = await request(app).post('/api/scene').set('Authorization', user.authHeader).send(sampleScene);
      return res.body.sceneId;
    }
    async function storyBy(user, sceneId, isPublic) {
      const res = await request(app).post('/api/story').set('Authorization', user.authHeader)
        .send({ metadata: { title: 'S' }, scenes: [{ sceneId, order: 0 }] });
      const done = await request(app).put(`/api/story/${res.body.storyId}/publish`)
        .set('Authorization', user.authHeader).send({ isPublic });
      expect(done.status).toBe(200);
      return res.body.storyId;
    }
    const read = (sceneId, user) => {
      const req = request(app).get(`/api/scene/${sceneId}`);
      return user ? req.set('Authorization', user.authHeader) : req;
    };

    it('lets the owner read a draft, and nobody else', async () => {
      const owner = await createAuthedUser();
      const sceneId = await sceneBy(owner);
      expect((await read(sceneId, owner)).status).toBe(200);
      expect((await read(sceneId)).status).toBe(404);
      expect((await read(sceneId, await createAuthedUser())).status).toBe(404);
    });

    it('gives a draft the same answer as a scene that does not exist', async () => {
      const sceneId = await sceneBy(await createAuthedUser());
      const draft = await read(sceneId);
      const missing = await read('11111111-1111-4111-8111-111111111111');
      expect(draft.body).toEqual(missing.body);
    });

    it('opens to everyone while a story of the owner using it is published', async () => {
      const owner = await createAuthedUser();
      const sceneId = await sceneBy(owner);
      const storyId = await storyBy(owner, sceneId, false);
      expect((await read(sceneId)).status).toBe(404);

      const publish = (isPublic) => request(app).put(`/api/story/${storyId}/publish`)
        .set('Authorization', owner.authHeader).send({ isPublic });
      await publish(true);
      expect((await read(sceneId)).status).toBe(200);
      await publish(false);
      expect((await read(sceneId)).status).toBe(404);
    });

    it('cannot be opened by publishing a story around someone else\'s scene', async () => {
      const owner = await createAuthedUser();
      const stranger = await createAuthedUser();
      const sceneId = await sceneBy(owner);
      await storyBy(stranger, sceneId, true);
      expect((await read(sceneId)).status).toBe(404);
      expect((await read(sceneId, stranger)).status).toBe(404);
    });

    it('treats a stale token as no token', async () => {
      const owner = await createAuthedUser();
      const sceneId = await sceneBy(owner);
      await storyBy(owner, sceneId, true);
      const res = await request(app).get(`/api/scene/${sceneId}`).set('Authorization', 'Bearer stale');
      expect(res.status).toBe(200);
    });
  });

  it('returns 404 for a well-formed but unknown UUID', async () => {
    const res = await request(app).get('/api/scene/11111111-1111-4111-8111-111111111111');
    expect(res.status).toBe(404);
  });

  it('returns 400 for a malformed id', async () => {
    const res = await request(app).get('/api/scene/not-a-uuid');
    expect(res.status).toBe(400);
  });
});

describe('GET /api/scene', () => {
  it('only lists scenes owned by the caller', async () => {
    const owner = await createAuthedUser();
    const other = await createAuthedUser();

    await request(app).post('/api/scene').set('Authorization', owner.authHeader).send(sampleScene);
    await request(app).post('/api/scene').set('Authorization', other.authHeader).send(sampleScene);

    const res = await request(app).get('/api/scene').set('Authorization', owner.authHeader);
    expect(res.body.scenes).toHaveLength(1);
  });
});

describe('DELETE /api/scene/:id', () => {
  it("rejects deleting another user's scene", async () => {
    const owner = await createAuthedUser();
    const intruder = await createAuthedUser();
    const created = await request(app)
      .post('/api/scene')
      .set('Authorization', owner.authHeader)
      .send(sampleScene);

    const res = await request(app)
      .delete(`/api/scene/${created.body.sceneId}`)
      .set('Authorization', intruder.authHeader);

    expect(res.status).toBe(404);
  });

  it('deletes a scene the caller owns', async () => {
    const user = await createAuthedUser();
    const created = await request(app)
      .post('/api/scene')
      .set('Authorization', user.authHeader)
      .send(sampleScene);

    const res = await request(app)
      .delete(`/api/scene/${created.body.sceneId}`)
      .set('Authorization', user.authHeader);

    expect(res.status).toBe(200);
    expect(res.body.deleted).toBe(true);

    const getRes = await request(app).get(`/api/scene/${created.body.sceneId}`).set('Authorization', user.authHeader);
    expect(getRes.status).toBe(404);
  });
});

// A scene can carry the same narration in several languages, so one QR code
// serves whoever scans it. `content` is handed to mongoose whole and
// translations is a Mixed field, so nothing in the schema checks it — the
// controller is the only thing standing between that document and whatever a
// client sends.
describe('narration in more than one language', () => {
  const withTranslations = (translations, language = 'pt') => ({
    content: {
      narrative: { text: 'Olá', audioUrl: 'https://cdn/pt.mp3', language, translations },
    },
  });

  async function save(user, body) {
    const res = await request(app)
      .post('/api/scene')
      .set('Authorization', user.authHeader)
      .send(body);
    expect(res.status).toBe(200);
    const stored = await request(app).get(`/api/scene/${res.body.sceneId}`).set('Authorization', user.authHeader);
    return stored.body.content.narrative;
  }

  it('stores a translation per language, each with its own audio', async () => {
    const user = await createAuthedUser();
    const narrative = await save(user, withTranslations({
      en: { text: 'Hello', audioUrl: 'https://cdn/en.mp3' },
      es: { text: 'Hola', audioUrl: 'https://cdn/es.mp3' },
    }));

    expect(narrative.language).toBe('pt');
    expect(narrative.translations.en).toEqual({ text: 'Hello', audioUrl: 'https://cdn/en.mp3' });
    expect(narrative.translations.es.audioUrl).toBe('https://cdn/es.mp3');
    // The original is untouched by any of it.
    expect(narrative.text).toBe('Olá');
  });

  it('drops languages the interface cannot label', async () => {
    const user = await createAuthedUser();
    const narrative = await save(user, withTranslations({
      en: { text: 'Hello' },
      kl: { text: 'Klingon' },
      __proto__: { text: 'nope' },
      'not a language at all': { text: 'nope' },
    }));
    expect(Object.keys(narrative.translations)).toEqual(['en']);
  });

  it('normalizes a region tag onto its language', async () => {
    const user = await createAuthedUser();
    const narrative = await save(user, withTranslations({ 'en-GB': { text: 'Hello' } }, 'pt-BR'));
    expect(narrative.translations.en.text).toBe('Hello');
    expect(narrative.language).toBe('pt');
  });

  it('ignores an empty slot the editor merely opened', async () => {
    const user = await createAuthedUser();
    const narrative = await save(user, withTranslations({
      en: { text: '', audioUrl: '' },
      es: { text: 'Hola' },
    }));
    expect(narrative.translations.en).toBeUndefined();
    expect(narrative.translations.es.text).toBe('Hola');
  });

  // An empty map is not serialized back, which is the same thing as having no
  // translations — and removing the last one really does remove it, checked
  // below rather than assumed.
  const stored = (narrative) => narrative.translations || {};

  it('refuses shapes that are not translations', async () => {
    const user = await createAuthedUser();
    for (const translations of ['a string', 42, ['en'], null]) {
      expect(stored(await save(user, withTranslations(translations)))).toEqual({});
    }
    expect(stored(await save(user, withTranslations({ en: 'Hello' })))).toEqual({});
  });

  it('a translation removed from a scene stays removed', async () => {
    const user = await createAuthedUser();
    const created = await request(app)
      .post('/api/scene')
      .set('Authorization', user.authHeader)
      .send(withTranslations({ en: { text: 'Hello' } }));
    const { sceneId } = created.body;

    const added = await request(app).get(`/api/scene/${sceneId}`).set('Authorization', user.authHeader);
    expect(added.body.content.narrative.translations.en.text).toBe('Hello');

    await request(app)
      .post('/api/scene')
      .set('Authorization', user.authHeader)
      .send({ sceneId, ...withTranslations({}) });

    const after = await request(app).get(`/api/scene/${sceneId}`).set('Authorization', user.authHeader);
    expect(stored(after.body.content.narrative)).toEqual({});
  });

  it('bounds what one scene can store', async () => {
    const user = await createAuthedUser();
    const narrative = await save(user, withTranslations({
      en: { text: 'x'.repeat(9000), audioUrl: `https://cdn/${'y'.repeat(3000)}.mp3` },
    }));
    expect(narrative.translations.en.text.length).toBe(5000);
    expect(narrative.translations.en.audioUrl.length).toBe(2000);
  });

  it('leaves a scene saved before any of this existed alone', async () => {
    const user = await createAuthedUser();
    const res = await request(app)
      .post('/api/scene')
      .set('Authorization', user.authHeader)
      .send({ content: { narrative: { text: 'Uma cena antiga', audioUrl: 'https://cdn/old.mp3' } } });
    expect(res.status).toBe(200);

    const saved = await request(app).get(`/api/scene/${res.body.sceneId}`).set('Authorization', user.authHeader);
    expect(saved.body.content.narrative.text).toBe('Uma cena antiga');
    expect(saved.body.content.narrative.language).toBe('');
    expect(stored(saved.body.content.narrative)).toEqual({});
  });
});

// Real per-sentence audio timing from Azure's synthesis (see
// ttsController.buildSentenceTimeline), used to sync the narrator's gestures
// to the actual speech instead of a word-count estimate. Schema-typed (unlike
// translations), but still worth bounding defensively in the controller.
describe('sentence timeline (narration gesture sync)', () => {
  const withTimeline = (sentenceTimeline) => ({
    content: {
      narrative: { text: 'Olá! Tudo bem?', audioUrl: 'https://cdn/pt.mp3', sentenceTimeline },
    },
  });

  async function save(user, body) {
    const res = await request(app)
      .post('/api/scene')
      .set('Authorization', user.authHeader)
      .send(body);
    expect(res.status).toBe(200);
    const stored = await request(app).get(`/api/scene/${res.body.sceneId}`).set('Authorization', user.authHeader);
    return stored.body.content.narrative;
  }

  it('stores a sentence timeline alongside the narration', async () => {
    const user = await createAuthedUser();
    const narrative = await save(user, withTimeline([
      { start: 0, end: 0.9, text: 'Olá!' },
      { start: 0.95, end: 2.1, text: 'Tudo bem?' },
    ]));
    expect(narrative.sentenceTimeline).toEqual([
      { start: 0, end: 0.9, text: 'Olá!' },
      { start: 0.95, end: 2.1, text: 'Tudo bem?' },
    ]);
  });

  it('drops entries with a zero/negative-length or non-numeric span', async () => {
    const user = await createAuthedUser();
    const narrative = await save(user, withTimeline([
      { start: 0, end: 0.9, text: 'ok' },
      { start: 1, end: 1, text: 'zero-length' },
      { start: 2, end: 1.5, text: 'backwards' },
      { start: 'nope', end: 3, text: 'not a number' },
    ]));
    expect(narrative.sentenceTimeline).toEqual([{ start: 0, end: 0.9, text: 'ok' }]);
  });

  it('refuses shapes that are not a sentence timeline', async () => {
    const user = await createAuthedUser();
    for (const sentenceTimeline of ['a string', 42, { start: 0, end: 1 }, null]) {
      expect((await save(user, withTimeline(sentenceTimeline))).sentenceTimeline).toEqual([]);
    }
  });

  it('bounds how many entries one scene can store', async () => {
    const user = await createAuthedUser();
    const huge = Array.from({ length: 600 }, (_, i) => ({ start: i, end: i + 0.5, text: 'x' }));
    const narrative = await save(user, withTimeline(huge));
    expect(narrative.sentenceTimeline.length).toBe(500);
  });

  it('leaves a scene saved before any of this existed alone', async () => {
    const user = await createAuthedUser();
    const res = await request(app)
      .post('/api/scene')
      .set('Authorization', user.authHeader)
      .send({ content: { narrative: { text: 'Uma cena antiga', audioUrl: 'https://cdn/old.mp3' } } });
    const saved = await request(app).get(`/api/scene/${res.body.sceneId}`).set('Authorization', user.authHeader);
    expect(saved.body.content.narrative.sentenceTimeline).toEqual([]);
  });
});

describe('scene cover', () => {
  const image = `data:image/webp;base64,${Buffer.from('picture').toString('base64')}`;
  async function sceneOf(user) {
    const res = await request(app).post('/api/scene').set('Authorization', user.authHeader).send(sampleScene);
    return res.body;
  }
  const put = (user, id, body) => request(app)
    .put(`/api/scene/${id}/thumbnail`).set('Authorization', user.authHeader).send(body);

  it('is stored by the owner, served as an image and listed on scene and story', async () => {
    const user = await createAuthedUser();
    const { sceneId, updatedAt } = await sceneOf(user);
    expect((await put(user, sceneId, { image })).status).toBe(200);

    const served = await request(app).get(`/api/scene/${sceneId}/thumbnail`);
    expect(served.status).toBe(200);
    expect(served.headers['content-type']).toBe('image/webp');
    expect(served.body.toString()).toBe('picture');

    const { body: { scenes } } = await request(app).get('/api/scene').set('Authorization', user.authHeader);
    expect(scenes[0].thumbnailAt).toBeTruthy();
    // Not an edit: the list order and the editor's conflict check rely on it.
    expect(scenes[0].updatedAt).toBe(updatedAt);

    await request(app).post('/api/story').set('Authorization', user.authHeader)
      .send({ metadata: { title: 'S' }, scenes: [{ sceneId, order: 0 }] });
    const { body: { stories } } = await request(app).get('/api/story').set('Authorization', user.authHeader);
    expect(stories[0].cover.sceneId).toBe(sceneId);
  });

  it('survives the next save and stays out of the public scene', async () => {
    const user = await createAuthedUser();
    const { sceneId } = await sceneOf(user);
    await put(user, sceneId, { image });
    await request(app).post('/api/scene').set('Authorization', user.authHeader).send({ ...sampleScene, sceneId });

    expect((await request(app).get(`/api/scene/${sceneId}/thumbnail`)).status).toBe(200);
    expect((await request(app).get(`/api/scene/${sceneId}`).set('Authorization', user.authHeader)).body.thumbnail).toBeUndefined();
  });

  it('is refused from anyone else, and when it is not a small picture', async () => {
    const owner = await createAuthedUser();
    const other = await createAuthedUser();
    const { sceneId } = await sceneOf(owner);
    expect((await put(other, sceneId, { image })).status).toBe(404);
    expect((await put(owner, sceneId, { image: 'data:image/svg+xml;base64,AAAA' })).status).toBe(400);
    expect((await put(owner, sceneId, { image: 'data:text/html;base64,AAAA' })).status).toBe(400);
    expect((await put(owner, sceneId, { image: `data:image/webp;base64,${'A'.repeat(90000)}` })).status).toBe(400);
    expect((await put(owner, sceneId, { image: { $gt: '' } })).status).toBe(400);
    expect((await request(app).get(`/api/scene/${sceneId}/thumbnail`)).status).toBe(404);
  });
});
