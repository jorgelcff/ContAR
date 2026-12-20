const request = require('supertest');
const app = require('../app');
const storage = require('../config/cloudinary');
const { createAuthedUser } = require('./helpers');

const file = (digit, version = 1) =>
  `https://res.cloudinary.com/demo/video/upload/v${version}/contar/audio/${digit.repeat(40)}.mp3`;

describe('narration files after a scene changes', () => {
  const real = { ...storage };
  let destroyed;
  beforeEach(() => {
    destroyed = [];
    storage.cloudinaryConfigured = true;
    storage.destroyByUrl = async (url) => { destroyed.push(url); };
  });
  afterEach(() => Object.assign(storage, real));

  async function save(user, narrative, sceneId) {
    const res = await request(app).post('/api/scene').set('Authorization', user.authHeader)
      .send({ sceneId, metadata: { title: 'S' }, content: { narrative } });
    expect(res.status).toBe(200);
    return res.body.sceneId;
  }
  // The cleanup runs after the response. Every case ends with a replacement that
  // must be deleted, so "nothing else was" is checked once it has really run.
  async function settle(user) {
    const id = await save(user, { text: 'x', audioUrl: file('f') });
    await save(user, { text: 'x', audioUrl: '' }, id);
    await vi.waitFor(() => expect(destroyed).toContain(file('f')));
    return destroyed.filter((url) => url !== file('f'));
  }

  it('keeps a file another scene still plays — the bug that silenced 24 scenes', async () => {
    const user = await createAuthedUser();
    const original = await save(user, { text: 'a', audioUrl: file('a') });
    const copy = await save(user, { text: 'a', audioUrl: file('a', 2) });

    await save(user, { text: 'b', audioUrl: file('b') }, original);
    expect(await settle(user)).toEqual([]);

    // Once the last scene lets go of it, it is really unused.
    await save(user, { text: 'b', audioUrl: file('b') }, copy);
    await vi.waitFor(() => expect(destroyed).toContain(file('a', 2)));
    expect(destroyed).not.toContain(file('b'));
  });

  it("keeps a file that is another account's, or another scene's translation", async () => {
    const [user, other] = [await createAuthedUser(), await createAuthedUser()];
    await save(other, { text: 'a', audioUrl: '', translations: { en: { text: 'a', audioUrl: file('a') } } });
    const id = await save(user, { text: 'a', audioUrl: file('a') });
    await save(user, { text: 'a', audioUrl: '' }, id);
    expect(await settle(user)).toEqual([]);
  });

  it('keeps a file that only moved to another language, and one left alone', async () => {
    const user = await createAuthedUser();
    const id = await save(user, { text: 'a', audioUrl: file('a') });
    await save(user, { text: 'b', audioUrl: file('b'), translations: { pt: { text: 'a', audioUrl: file('a') } } }, id);
    await save(user, { text: 'edited', audioUrl: file('b'), translations: { pt: { text: 'a', audioUrl: file('a') } } }, id);
    expect(await settle(user)).toEqual([]);
  });

  it('never touches something that is not a narration file of ours', async () => {
    const user = await createAuthedUser();
    const id = await save(user, { text: 'a', audioUrl: 'https://res.cloudinary.com/demo/video/upload/v1/samples/dance.mp4' });
    await save(user, { text: 'a', audioUrl: '' }, id);
    expect(await settle(user)).toEqual([]);
  });

  it('no longer offers deleting a file by its address', async () => {
    const user = await createAuthedUser();
    const res = await request(app).delete('/api/media/audio')
      .set('Authorization', user.authHeader).send({ url: file('a') });
    expect(res.status).toBe(404);
    expect(destroyed).toEqual([]);
  });
});
