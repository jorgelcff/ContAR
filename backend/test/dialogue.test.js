const request = require('supertest');
const app = require('../app');
const Scene = require('../models/Scene');
const storage = require('../config/cloudinary');
const { createAuthedUser } = require('./helpers');

// Two characters who speak in turns (docs/historias-interativas.md, section 5).
const second = { modelUrl: 'https://example.com/b.glb', posePreset: 'speaker', transform: { position: [0.7, 0, 0] }, voices: { pt: 'pt-BR-AntonioNeural' } };
const line = (speaker, pt, more = {}) => ({ speaker, line: { pt: { text: pt, audioUrl: '', voice: '' }, ...more } });
const scene = (content) => ({
  metadata: { title: 'Conversa' },
  content: {
    avatar: { modelUrl: 'https://example.com/a.glb', posePreset: 'idle' },
    narrative: { text: 'Olá', audioUrl: '', language: 'pt' },
    ...content,
  },
});
const save = (user, body) => request(app).post('/api/scene').set('Authorization', user.authHeader).send(body);
const stored = (sceneId) => Scene.findOne({ sceneId }).lean();

describe('a scene with two characters', () => {
  it('keeps the second character and the lines, in order, per language', async () => {
    const user = await createAuthedUser();
    const res = await save(user, scene({
      avatar2: second,
      dialogue: [line(0, 'Oi, Lia!'), line(1, 'Oi, Téo!', { en: { text: 'Hi, Téo!', audioUrl: 'https://cdn.example/hi.mp3', voice: 'en-US-AnaNeural' } })],
    }));
    expect(res.status).toBe(200);
    const got = await request(app).get(`/api/scene/${res.body.sceneId}`).set('Authorization', user.authHeader);
    expect(got.body.content.avatar2).toMatchObject({ modelUrl: second.modelUrl, posePreset: 'speaker', voices: { pt: 'pt-BR-AntonioNeural' } });
    expect(got.body.content.avatar2.transform).toEqual({ position: [0.7, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1] });
    expect(got.body.content.dialogue).toEqual([
      { speaker: 0, line: { pt: { text: 'Oi, Lia!', audioUrl: '', voice: '' } } },
      { speaker: 1, line: { pt: { text: 'Oi, Téo!', audioUrl: '', voice: '' }, en: { text: 'Hi, Téo!', audioUrl: 'https://cdn.example/hi.mp3', voice: 'en-US-AnaNeural' } } },
    ]);
  });

  it('keeps a line’s face when it is one a character can have', async () => {
    const user = await createAuthedUser();
    const res = await save(user, scene({ avatar2: second, dialogue: [{ ...line(0, 'Oi'), face: 'joy' }, { ...line(1, 'Oi'), face: 'evil' }, line(0, 'Tchau')] }));
    const { content } = await stored(res.body.sceneId);
    expect(content.dialogue.map((l) => l.face)).toEqual(['joy', undefined, undefined]);
  });

  it('keeps when each sound is said, only whole and only beside its recording', async () => {
    const user = await createAuthedUser();
    const words = (mouth, audioUrl = 'https://cdn.example/a.mp3') => ({ text: 'Oi', audioUrl, mouth });
    const res = await save(user, scene({
      narrative: { text: 'Olá', audioUrl: 'https://cdn.example/n.mp3', language: 'pt', mouth: 'X5E12', translations: { en: words('A9'), es: words('A9<') } },
      dialogue: [words('X12B7A14'), words('X12B7A14', ''), words('oi'), words({ $gt: '' }), words('A1'.repeat(10001))]
        .map((pt) => ({ speaker: 0, line: { pt } })),
    }));
    expect(res.status).toBe(200);
    const { content } = await stored(res.body.sceneId);
    expect(content.dialogue.map((l) => l.line.pt.mouth)).toEqual(['X12B7A14', undefined, undefined, undefined, undefined]);
    expect(content.narrative.mouth).toBe('X5E12');
    expect(content.narrative.translations.en.mouth).toBe('A9');
    expect(content.narrative.translations.es.mouth).toBeUndefined();
  });

  it('stores a scene of one narrator exactly as before: no second character, no lines', async () => {
    const user = await createAuthedUser();
    const res = await save(user, scene({ avatar2: { modelUrl: '' }, dialogue: [] }));
    const doc = await stored(res.body.sceneId);
    expect(doc.content).not.toHaveProperty('avatar2');
    expect(doc.content).not.toHaveProperty('dialogue');
    expect(doc.content.avatar).not.toHaveProperty('voices');
    expect(doc.content.narrative.text).toBe('Olá');
  });

  it('refuses a third character, and a line for a character who is not there', async () => {
    const user = await createAuthedUser();
    const third = await save(user, scene({ avatar2: second, avatar3: second }));
    expect(third.status).toBe(400);
    expect(third.body.code).toBe('tooManyCharacters');

    const crowd = await save(user, scene({ characters: [{}, {}, {}] }));
    expect(crowd.body.code).toBe('tooManyCharacters');

    const nobody = await save(user, scene({ dialogue: [line(0, 'Oi'), line(1, 'Quem fala?')] }));
    expect(nobody.status).toBe(400);
    expect(nobody.body.code).toBe('noSecondCharacter');

    const stranger = await save(user, scene({ avatar2: second, dialogue: [line(2, 'Eu')] }));
    expect(stranger.body.code).toBe('badSpeaker');
    const word = await save(user, scene({ avatar2: second, dialogue: [line('1', 'Eu')] }));
    expect(word.body.code).toBe('badSpeaker');
  });

  it('caps the lines, drops unknown languages, empty lines and odd voices and URLs', async () => {
    const user = await createAuthedUser();
    const many = await save(user, scene({ avatar2: second, dialogue: Array.from({ length: 41 }, (_, i) => line(i % 2, `fala ${i}`)) }));
    expect(many.body.code).toBe('tooManyLines');

    const res = await save(user, scene({
      avatar2: { ...second, modelUrl: 'javascript:alert(1)' },
      dialogue: [
        { speaker: 0, line: { pt: { text: 'Oi', audioUrl: 'data:audio/mp3;base64,AAA', voice: 'pt-BR-Francisca Neural"' }, de: { text: 'Hallo' }, 'en-US': { text: 'Hi' } } },
        { speaker: 0, line: { pt: { text: '   ', audioUrl: '' } } },
      ],
    }));
    expect(res.status).toBe(200);
    const doc = await stored(res.body.sceneId);
    // A model that is not a web address is no second character at all.
    expect(doc.content).not.toHaveProperty('avatar2');
    expect(doc.content.dialogue).toEqual([
      { speaker: 0, line: { pt: { text: 'Oi', audioUrl: '', voice: '' }, en: { text: 'Hi', audioUrl: '', voice: '' } } },
    ]);
  });

  it('keeps the first character’s voices, and only well-formed ones', async () => {
    const user = await createAuthedUser();
    const res = await save(user, scene({
      avatar: { modelUrl: 'https://example.com/a.glb', voices: { pt: 'pt-BR-FranciscaNeural', en: 'bad voice', xx: 'en-US-AnaNeural' } },
    }));
    const doc = await stored(res.body.sceneId);
    expect(doc.content.avatar.voices).toEqual({ pt: 'pt-BR-FranciscaNeural' });
  });

  it('says whether this server plays dialogue, switchable without a rebuild', async () => {
    expect((await request(app).get('/api/config')).body).toMatchObject({ dialogue: true });
    process.env.DIALOGUE_ENABLED = 'false';
    try {
      expect((await request(app).get('/api/config')).body).toMatchObject({ dialogue: false });
    } finally {
      delete process.env.DIALOGUE_ENABLED;
    }
  });
});

describe('narration files used by a dialogue', () => {
  const real = { ...storage };
  let destroyed;
  const file = (digit) => `https://res.cloudinary.com/demo/video/upload/v1/contar/audio/${digit.repeat(40)}.mp3`;
  beforeEach(() => {
    destroyed = [];
    storage.cloudinaryConfigured = true;
    storage.destroyByUrl = async (url) => { destroyed.push(url); };
  });
  afterEach(() => Object.assign(storage, real));

  it('keeps a recording moved from the narration into a line, and frees a line’s old one', async () => {
    const user = await createAuthedUser();
    const first = await save(user, scene({ narrative: { text: 'Oi', audioUrl: file('a'), language: 'pt' } }));
    const { sceneId } = first.body;
    // The narration's recording becomes the first line's.
    await save(user, { ...scene({ narrative: { text: '', audioUrl: '', language: 'pt' }, avatar2: second, dialogue: [{ speaker: 0, line: { pt: { text: 'Oi', audioUrl: file('a') } } }, { speaker: 1, line: { pt: { text: 'Olá', audioUrl: file('b') } } }] }), sceneId });
    // The second line is recorded again.
    await save(user, { ...scene({ narrative: { text: '', audioUrl: '', language: 'pt' }, avatar2: second, dialogue: [{ speaker: 0, line: { pt: { text: 'Oi', audioUrl: file('a') } } }, { speaker: 1, line: { pt: { text: 'Olá', audioUrl: file('c') } } }] }), sceneId });
    await vi.waitFor(() => expect(destroyed).toContain(file('b')));
    expect(destroyed).not.toContain(file('a'));
    expect(destroyed).not.toContain(file('c'));
  });

  it('keeps a line’s recording that another scene’s line still plays', async () => {
    const user = await createAuthedUser();
    const dialog = (audio) => scene({ avatar2: second, dialogue: [{ speaker: 1, line: { pt: { text: 'Olá', audioUrl: audio } } }] });
    const one = (await save(user, dialog(file('d')))).body.sceneId;
    await save(user, dialog(file('d')));
    await save(user, { ...dialog(file('e')), sceneId: one });
    // And a replacement that must go, so the cleanup is known to have run.
    const other = (await save(user, dialog(file('f')))).body.sceneId;
    await save(user, { ...dialog(''), sceneId: other });
    await vi.waitFor(() => expect(destroyed).toContain(file('f')));
    expect(destroyed).not.toContain(file('d'));
  });
});
