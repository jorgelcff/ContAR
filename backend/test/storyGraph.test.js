const request = require('supertest');
const app = require('../app');
const Story = require('../models/Story');
const Consent = require('../models/Consent');
const Session = require('../models/Session');
const { CURRENT_VERSION } = require('../consent/terms');
const graph = require('../utils/storyGraph');
const { planMigration, migrateStories } = require('../utils/storyMigration');
const { createAuthedUser } = require('./helpers');
const { cleanEvent, toCsv } = require('../utils/sessionData');
const { choicesOf } = require('../utils/choiceSummary');

const SCENES = [
  '11111111-1111-4111-8111-111111111111',
  '22222222-2222-4222-8222-222222222222',
  '33333333-3333-4333-8333-333333333333',
];
const PNG = 'https://res.cloudinary.com/x/image/upload/p.png';
const as = (user, method, path, body) => {
  const call = request(app)[method](path).set('Authorization', user ? user.authHeader : '');
  return body ? call.send(body) : call;
};
const option = (text, next, more = {}) => ({ label: { pt: { text } }, pictogram: { source: 'upload', url: PNG }, next, ...more });
const linear = () => SCENES.map((sceneId, order) => ({ sceneId, order }));
// The first scene asks; the beach goes on to the third, the park ends there.
const branching = (nodes = ['aaaa01', 'bbbb02', 'cccc03']) => [
  { sceneId: SCENES[0], order: 0, nodeId: nodes[0], interaction: { kind: 'choice', options: [option('Praia', nodes[1]), option('Parque', 'end')] } },
  { sceneId: SCENES[1], order: 1, nodeId: nodes[1] },
  { sceneId: SCENES[2], order: 2, nodeId: nodes[2] },
];
const save = (user, scenes, more = {}) => as(user, 'post', '/api/story', { metadata: { title: 'A praia' }, scenes, ...more });

afterEach(() => { delete process.env.ARASAAC_ENABLED; });

describe('a story saved before the graph existed', () => {
  it('plays as before: linear, in order, with nothing added', async () => {
    const user = await createAuthedUser();
    await Story.collection.insertOne({
      storyId: '44444444-4444-4444-8444-444444444444', ownerId: user.userId, isPublic: true, views: 7, completions: 2,
      metadata: { title: 'Antiga' }, scenes: linear().reverse().map((s, i) => ({ ...s, order: 2 - i })),
    });
    const { status, body } = await request(app).get('/api/story/public/44444444-4444-4444-8444-444444444444');
    expect(status).toBe(200);
    expect(body.scenes.map((s) => s.sceneId)).toEqual(SCENES.slice().reverse());
    expect(body.flow).toBeUndefined();
    expect(body.scenes.every((s) => s.interaction === undefined)).toBe(true);
  });
});

describe('saving the graph', () => {
  it('gives every scene a node id and keeps the ones it was given', async () => {
    const user = await createAuthedUser();
    const first = (await save(user, linear())).body;
    expect(first.flow).toBe('linear');
    expect(new Set(first.nodes).size).toBe(3);
    const again = (await save(user, linear().map((s, i) => ({ ...s, nodeId: first.nodes[i] })), { storyId: first.storyId })).body;
    expect(again.nodes).toEqual(first.nodes);
    expect([first.version, again.version]).toEqual([1, 2]);
  });

  it('makes a story with a question branching, and keeps the options in the author\'s order', async () => {
    const user = await createAuthedUser();
    const { storyId, flow, problems } = (await save(user, branching())).body;
    expect([flow, problems]).toEqual(['branching', []]);
    const story = (await as(user, 'get', `/api/story/${storyId}`)).body;
    expect(story.scenes[0].interaction.options.map((o) => o.label.pt.text)).toEqual(['Praia', 'Parque']);
  });

  it('keeps no more than the limit of options, two for yes or no, and nothing it does not know', async () => {
    const [node] = graph.sanitizeNodes([{ interaction: {
      kind: 'choice', options: [option('a'), option('b'), option('c'), option('d')], extra: 'x',
    } }]);
    expect(node.interaction.options).toHaveLength(graph.RULES.maxOptions);
    expect(node.interaction.extra).toBeUndefined();
    const [yesno] = graph.sanitizeNodes([{ interaction: { kind: 'yesno', options: [option('s'), option('n'), option('t')] } }]);
    expect(yesno.interaction.options).toHaveLength(2);
    const [odd] = graph.sanitizeNodes([{ interaction: { kind: 'dance' } }]);
    expect(odd.interaction.kind).toBe('none');
  });

  it('writes the ARASAAC licence and credit itself, whatever the browser sent', () => {
    const [node] = graph.sanitizeNodes([{ interaction: { kind: 'yesno', options: [
      option('Sim', '', { pictogram: { source: 'arasaac', ref: '5584', url: PNG, license: 'CC0', credit: 'eu' } }),
      option('Não', '', { pictogram: { source: 'upload', url: 'javascript:alert(1)' } }),
    ] } }]);
    expect(node.interaction.options[0].pictogram).toEqual({ source: 'arasaac', ref: '5584', url: PNG, ...graph.ARASAAC });
    expect(graph.ARASAAC.credit).toContain('Sergio Palao');
    expect(node.interaction.options[1].pictogram).toBeNull();
  });

  it('with ARASAAC switched off, refuses new ones and shows old ones without the picture', async () => {
    const user = await createAuthedUser();
    const scenes = branching();
    scenes[0].interaction.options[0].pictogram = { source: 'arasaac', ref: '5584', url: PNG };
    const { storyId } = (await save(user, scenes)).body;
    await as(user, 'put', `/api/story/${storyId}/publish`, { isPublic: true });

    process.env.ARASAAC_ENABLED = 'false';
    const shown = (await request(app).get(`/api/story/public/${storyId}`)).body;
    expect(shown.scenes[0].interaction.options[0]).toMatchObject({ label: { pt: { text: 'Praia' } }, pictogram: null });
    expect(shown.scenes[0].interaction.options[1].pictogram.url).toBe(PNG);
    const [refused] = graph.sanitizeNodes([{ interaction: { kind: 'yesno', options: [option('S', '', { pictogram: { source: 'arasaac', ref: '1', url: PNG } })] } }]);
    expect(refused.interaction.options[0].pictogram).toBeNull();
    expect((await request(app).get('/api/pictograms/config')).body).toEqual({ arasaac: null });
    delete process.env.ARASAAC_ENABLED;
    expect((await request(app).get('/api/pictograms/config')).body.arasaac.license).toBe('CC BY-NC-SA');
  });
});

describe('what keeps a story from being published', () => {
  const nodes = (scenes) => graph.sanitizeNodes(scenes);
  const codes = (scenes) => graph.validate(nodes(scenes)).map((p) => `${p.nodeId}:${p.code}`);

  it('finds nothing wrong with a linear story or a well-linked one', () => {
    expect(codes(linear())).toEqual([]);
    expect(codes(branching())).toEqual([]);
  });

  it('a scene nobody reaches, a link to nowhere, a missing picture, too few options', () => {
    const scenes = branching();
    scenes[0].interaction.options[1].next = 'zzzz99';
    expect(codes(scenes)).toContain('aaaa01:unknown_target');
    const lonely = branching();
    lonely[0].interaction.options[0].next = 'cccc03';
    expect(codes(lonely)).toContain('bbbb02:unreachable');
    const bare = branching();
    bare[0].interaction.options[0].pictogram = null;
    expect(codes(bare)).toContain('aaaa01:option_pictogram');
    const one = branching();
    one[0].interaction.options.pop();
    expect(codes(one)).toContain('aaaa01:options_count');
  });

  it('a loop is fine while there is a way out, and not when there is none', () => {
    const loop = branching();
    loop[2].interaction = { kind: 'none', next: 'aaaa01' }; // back to the question, which can end
    expect(codes(loop)).toEqual([]);
    const trap = branching();
    trap[0].interaction.options[1].next = 'bbbb02';
    trap[2].interaction = { kind: 'none', next: 'aaaa01' };
    expect(codes(trap)).toEqual(expect.arrayContaining(['aaaa01:no_end', 'bbbb02:no_end', 'cccc03:no_end']));
  });

  it('refuses to publish it, saying which scene and why', async () => {
    const user = await createAuthedUser();
    const scenes = branching();
    scenes[0].interaction.options[1].next = 'zzzz99';
    const { storyId, problems } = (await save(user, scenes)).body;
    expect(problems).toEqual([{ nodeId: 'aaaa01', code: 'unknown_target' }]);
    const refused = await as(user, 'put', `/api/story/${storyId}/publish`, { isPublic: true });
    expect([refused.status, refused.body.problems]).toEqual([422, problems]);
    expect((await request(app).get(`/api/story/public/${storyId}`)).status).toBe(404);
  });

  it('keeps a published story playable: a broken save is refused and nothing changes', async () => {
    const user = await createAuthedUser();
    const { storyId } = (await save(user, branching())).body;
    expect((await as(user, 'put', `/api/story/${storyId}/publish`, { isPublic: true })).status).toBe(200);
    const broken = branching();
    broken[0].interaction.options[0].next = 'zzzz99';
    expect((await save(user, broken, { storyId })).status).toBe(422);
    const shown = (await request(app).get(`/api/story/public/${storyId}`)).body;
    expect(shown.scenes[0].interaction.options[0].next).toBe('bbbb02');
  });
});

describe('who sees what', () => {
  it('the public link carries no history of the options, and nobody else can save over the story', async () => {
    const [owner, other] = [await createAuthedUser(), await createAuthedUser()];
    const { storyId } = (await save(owner, branching())).body;
    await save(owner, branching().map((s, i) => (i ? s : { ...s, interaction: { ...s.interaction, options: [option('Mar', 'bbbb02'), option('Parque', 'end')] } })), { storyId });
    await as(owner, 'put', `/api/story/${storyId}/publish`, { isPublic: true });
    const shown = (await request(app).get(`/api/story/public/${storyId}`)).body;
    expect(shown.retiredOptions).toBeUndefined();
    expect((await save(other, linear(), { storyId })).status).toBe(404);
    expect((await as(other, 'get', `/api/story/${storyId}`)).status).toBe(404);
  });
});

describe('what an option meant when a child chose it', () => {
  it('remembers a changed and a removed option, up to the version they held', async () => {
    const user = await createAuthedUser();
    const first = (await save(user, branching())).body;
    const saved = (await as(user, 'get', `/api/story/${first.storyId}`)).body;
    const [beach, park] = saved.scenes[0].interaction.options;
    const edited = branching();
    edited[0].interaction.options = [{ ...beach, label: { pt: { text: 'Mar' } } }, { ...option('Casa', 'end') }];
    await save(user, edited.map((s, i) => ({ ...s, nodeId: saved.scenes[i].nodeId })), { storyId: first.storyId });
    const story = await Story.findOne({ storyId: first.storyId }).lean();

    expect(graph.optionAt(story, beach.optionId, 1)).toMatchObject({ option: { label: { pt: { text: 'Praia' } } }, changed: true, removed: false });
    expect(graph.optionAt(story, beach.optionId, 2)).toMatchObject({ option: { label: { pt: { text: 'Mar' } } }, changed: false });
    expect(graph.optionAt(story, park.optionId, 1)).toMatchObject({ option: { label: { pt: { text: 'Parque' } } }, removed: true });
    expect(graph.optionAt(story, 'nunca1', 1)).toBeNull();
  });
});

describe('the migration', () => {
  it('gives old stories node ids and a linear flow, changes nothing else, and does nothing twice', async () => {
    const user = await createAuthedUser();
    const storyId = '55555555-5555-4555-8555-555555555555';
    await Story.collection.insertOne({
      storyId, ownerId: user.userId, isPublic: true, views: 12, completions: 3, viewsBySource: { poster: 9 },
      metadata: { title: 'Antiga' }, scenes: linear().map((s) => ({ ...s, transitionText: 'e então', durationSeconds: 5, advanceOn: 'time', markerUrl: '' })),
    });
    await Session.collection.insertOne({ _id: 's1', storyId, ownerId: user.userId, events: [{ type: 'scene_started', scene: 2, t: 4 }] });

    expect(await migrateStories({ dryRun: true })).toMatchObject({ changed: 1 });
    expect((await Story.findOne({ storyId }).lean()).flow).toBeUndefined();

    expect(await migrateStories({ dryRun: false })).toMatchObject({ changed: 1 });
    const after = await Story.findOne({ storyId }).lean();
    expect(after.flow).toBe('linear');
    expect(after.scenes.every((s) => /^[a-z0-9]{4,12}$/.test(s.nodeId))).toBe(true);
    expect(after.scenes.map(({ sceneId, order, transitionText, durationSeconds, advanceOn }) => ({ sceneId, order, transitionText, durationSeconds, advanceOn })))
      .toEqual(linear().map((s) => ({ ...s, transitionText: 'e então', durationSeconds: 5, advanceOn: 'time' })));
    expect([after.views, after.completions, after.viewsBySource, after.isPublic, after.version || 0]).toEqual([12, 3, { poster: 9 }, true, 0]);
    expect(after.scenes.every((s) => s.interaction === undefined)).toBe(true);
    expect((await Session.findById('s1').lean()).events[0].scene).toBe(2);
    expect((await request(app).get(`/api/story/public/${storyId}`)).status).toBe(200);

    expect(await migrateStories({ dryRun: false })).toMatchObject({ changed: 0 });
    expect(planMigration(after)).toBeNull();
  });
});

describe('pictures for the options', () => {
  it('takes a small PNG from a signed-in author, and nothing else', async () => {
    const user = await createAuthedUser();
    const png = Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d4944415478da63f8ffff3f0005fe02fea7d6a1b20000000049454e44ae426082', 'hex');
    const ok = await as(user, 'post', '/api/media/image').attach('file', png, { filename: 'p.png', contentType: 'image/png' });
    expect(ok.status).toBe(200);
    expect(ok.body.url).toMatch(/\/uploads\/images\/.+\.png$/);
    const text = await as(user, 'post', '/api/media/image').attach('file', Buffer.from('oi'), { filename: 'p.txt', contentType: 'text/plain' });
    expect(text.status).toBe(400);
    expect((await request(app).post('/api/media/image').attach('file', png, { filename: 'p.png', contentType: 'image/png' })).status).toBe(401);
  });
});

describe('pictures from ARASAAC', () => {
  const png = Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d4944415478da63f8ffff3f0005fe02fea7d6a1b20000000049454e44ae426082', 'hex');
  const answer = (status, body) => ({
    ok: status >= 200 && status < 300, status,
    json: async () => body, arrayBuffer: async () => body.buffer.slice(body.byteOffset, body.byteOffset + body.byteLength),
  });
  let calls;
  beforeEach(() => {
    calls = [];
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (url) => {
      calls.push(String(url));
      if (String(url).includes('/search/')) {
        if (String(url).endsWith('/nada')) return answer(404, {});
        return answer(200, [{ _id: 30518, keywords: [{ keyword: 'praia' }] }, { _id: 'x' }, { _id: 2925, keywords: [] }]);
      }
      if (String(url).includes('/66/')) return answer(200, Buffer.from('<html>'));
      return answer(200, png);
    });
  });
  afterEach(() => { vi.restoreAllMocks(); delete process.env.ARASAAC_ENABLED; });

  it('searches through the server, in the author\'s language, for a signed-in author', async () => {
    const user = await createAuthedUser();
    const found = await as(user, 'get', '/api/pictograms/search?q=praia&lang=fr');
    expect(found.body.results).toEqual([
      { ref: '30518', keyword: 'praia', preview: 'https://static.arasaac.org/pictograms/30518/30518_300.png' },
      { ref: '2925', keyword: 'praia', preview: 'https://static.arasaac.org/pictograms/2925/2925_300.png' },
    ]);
    expect(calls[0]).toBe('https://api.arasaac.org/v1/pictograms/fr/search/praia');
    expect((await as(user, 'get', '/api/pictograms/search?q=nada')).body.results).toEqual([]);
    expect((await as(null, 'get', '/api/pictograms/search?q=praia')).status).toBe(401);
  });

  it('keeps its own copy, with the licence and credit from the server', async () => {
    const user = await createAuthedUser();
    const kept = await as(user, 'post', '/api/media/pictogram/arasaac', { ref: '2925', license: 'CC0', credit: 'eu' });
    expect(kept.status).toBe(200);
    expect(kept.body).toMatchObject({ source: 'arasaac', ref: '2925', license: 'CC BY-NC-SA', credit: graph.ARASAAC.credit });
    expect(kept.body.url).toMatch(/\/uploads\/images\/.+\.png$/);
    expect(calls).toEqual(['https://static.arasaac.org/pictograms/2925/2925_500.png']);
    expect((await as(user, 'post', '/api/media/pictogram/arasaac', { ref: '66' })).status).toBe(502);
    expect((await as(user, 'post', '/api/media/pictogram/arasaac', { ref: '../x' })).status).toBe(400);
  });

  it('offers nothing from ARASAAC when it is switched off', async () => {
    process.env.ARASAAC_ENABLED = 'false';
    const user = await createAuthedUser();
    expect((await as(user, 'get', '/api/pictograms/search?q=praia')).status).toBe(403);
    expect((await as(user, 'post', '/api/media/pictogram/arasaac', { ref: '2925' })).status).toBe(403);
    expect(calls).toEqual([]);
  });
});

describe('a session and its consent', () => {
  let owner;
  beforeEach(async () => {
    process.env.CONSENT_SECRET = 'unit_test_consent_secret_0123456789abcdef';
    owner = await createAuthedUser();
    process.env.SESSION_RECORDING_EMAILS = owner.email;
  });
  const acceptance = {
    guardianName: 'Maria', relationship: 'mother', conductor: 'Ana, UFPE', contact: 'ana@example.com',
    method: 'screen', language: 'pt', termVersion: CURRENT_VERSION,
    acceptsRecording: true, acceptsHealthData: true, guardianChecked: true, childAssent: 'yes',
  };

  it('keeps the story\'s version, and records choices only under the term that names them', async () => {
    const { storyId } = (await save(owner, branching())).body;
    await save(owner, branching(), { storyId });
    const { consentId } = (await as(owner, 'post', '/api/consents', acceptance)).body;
    const opened = await as(owner, 'post', '/api/sessions', { storyId, consentId, mode: 'browser' });
    expect([opened.status, opened.body.recordsChoices]).toEqual([201, true]);
    expect(await Session.findById(opened.body.sessionId).lean()).toMatchObject({ storyVersion: 2, recordsChoices: true });

    // A consent to the version before, which said nothing about choices.
    await Consent.updateOne({ consentId }, { $set: { 'term.version': '1.0' } });
    const older = await as(owner, 'post', '/api/sessions', { storyId, consentId, mode: 'browser' });
    expect([older.status, older.body.recordsChoices]).toEqual([201, false]);
  });

  it('takes the choices a consent names, and refuses them, whole, where it does not', async () => {
    const { storyId } = (await save(owner, branching())).body;
    const { consentId } = (await as(owner, 'post', '/api/consents', acceptance)).body;
    const choices = [
      { type: 'scene_started', scene: 0, t: 0, node: 'aaaa01' },
      { type: 'interaction_shown', scene: 0, t: 5, node: 'aaaa01', kind: 'choice', count: 2 },
      { type: 'option_chosen', scene: 0, t: 9, node: 'aaaa01', optionId: 'praia01' },
    ];
    const yes = (await as(owner, 'post', '/api/sessions', { storyId, consentId, mode: 'browser' })).body.sessionId;
    expect((await as(owner, 'post', `/api/sessions/${yes}/events`, { from: 0, events: choices })).body.count).toBe(3);
    expect((await Session.findById(yes).lean()).events[2]).toEqual({ type: 'option_chosen', scene: 0, t: 9, node: 'aaaa01', optionId: 'praia01' });

    await Consent.updateOne({ consentId }, { $set: { 'term.version': '1.0' } });
    const no = (await as(owner, 'post', '/api/sessions', { storyId, consentId, mode: 'browser' })).body.sessionId;
    const refused = await as(owner, 'post', `/api/sessions/${no}/events`, { from: 0, events: choices });
    expect(refused.status).toBe(400);
    expect((await Session.findById(no).lean()).events).toEqual([]);
    // What that consent did name still goes in, with the scene's node.
    expect((await as(owner, 'post', `/api/sessions/${no}/events`, { from: 0, events: [choices[0]] })).body.count).toBe(1);
  });

describe('what an event may carry', () => {
  it('keeps ids, never words, and refuses a choice without its option', () => {
    expect(cleanEvent({ type: 'paused', scene: 1, t: 3, node: 'n0', optionId: 'abcd' })).toEqual({ type: 'paused', scene: 1, t: 3 });
    expect(cleanEvent({ type: 'option_chosen', scene: 1, t: 3, node: 'abcd1', optionId: 'Praia da Maria' })).toBeNull();
    expect(cleanEvent({ type: 'option_chosen', scene: 1, t: 3, optionId: 'abcd1' })).toBeNull();
    expect(cleanEvent({ type: 'interaction_shown', scene: 1, t: 3, node: 'abcd1', kind: 'choice', count: 7 })).toBeNull();
    expect(cleanEvent({ type: 'character_tapped', scene: 1, t: 3, node: 'abcd1', label: 'x' })).toEqual({ type: 'character_tapped', scene: 1, t: 3, node: 'abcd1' });
  });

  it('puts node and option in the export, as ids', () => {
    const session = { _id: 's1', participantCode: 'P1', storyId: 'x', startedAt: new Date(0), endedAt: new Date(9000), mode: 'browser', appVersion: '1', events: [
      { type: 'option_chosen', scene: 0, t: 9, node: 'aaaa01', optionId: 'praia01' },
    ] };
    const [head, row] = toCsv([session]).split('\r\n').map((line) => line.split(','));
    expect(head.slice(-4)).toEqual(['node', 'option', 'kind', 'options']);
    expect(row.slice(-4)).toEqual(['aaaa01', 'praia01', '', '']);
  });
});

describe('what the mediator is told about the answers', () => {
  const pic = (u) => ({ source: 'upload', url: `https://x/${u}.png` });
  const story = {
    storyId: 'st', version: 3,
    scenes: [
      { nodeId: 'aaaa01', interaction: { kind: 'choice', options: [
        { optionId: 'praia01', label: { pt: { text: 'Praia nova' } }, pictogram: pic('praia2'), next: '' },
      ] } },
      { nodeId: 'tttt01', interaction: { kind: 'tap', next: '' } },
    ],
    retiredOptions: [
      { optionId: 'praia01', label: { pt: { text: 'Praia' } }, pictogram: pic('praia'), untilVersion: 2 },
      { optionId: 'parque1', label: { pt: { text: 'Parque' } }, pictogram: pic('parque'), untilVersion: 2 },
    ],
  };
  const session = (id, version, picks, taps = []) => ({
    _id: id, storyId: 'st', storyVersion: version, startedAt: new Date(0),
    events: [
      { type: 'scene_started', scene: 0, t: 0, node: 'aaaa01' },
      { type: 'interaction_shown', scene: 0, t: 4, node: 'aaaa01', kind: 'choice', count: 2 },
      ...picks,
      { type: 'scene_started', scene: 1, t: 10, node: 'tttt01' },
      { type: 'interaction_shown', scene: 1, t: 12, node: 'tttt01', kind: 'tap', count: 0 },
      ...taps,
    ],
  });

  it('tells each choice as it was, counted per session, and no answer apart', () => {
    const sessions = [
      session('new', 3, [{ type: 'option_chosen', scene: 0, t: 6, node: 'aaaa01', optionId: 'praia01' }],
        [{ type: 'character_tapped', scene: 1, t: 13, node: 'tttt01' }]),
      session('old', 2, [{ type: 'option_chosen', scene: 0, t: 6, node: 'aaaa01', optionId: 'parque1' }]),
      session('auto', 2, [{ type: 'default_used', scene: 0, t: 64, node: 'aaaa01', optionId: 'praia01' }]),
      session('ancient', undefined, [{ type: 'option_chosen', scene: 0, t: 6, node: 'aaaa01', optionId: 'gone001' }]),
      { _id: 'linear', storyId: 'st', startedAt: new Date(0), events: [{ type: 'scene_started', scene: 0, t: 0 }] },
    ];
    const [told] = choicesOf(sessions, new Map([['st', story]]), () => 'Passeio');
    expect(told).toMatchObject({ storyId: 'st', storyTitle: 'Passeio', sessions: 4 });
    expect(told.last.path.map((s) => [s.node, s.asked, s.answer && (s.answer.tapped ? 'tapped' : s.answer.label.pt.text)]))
      .toEqual([['aaaa01', 'choice', 'Praia nova'], ['tttt01', 'tap', 'tapped']]);
    const [choice, tap] = told.questions;
    expect(choice.options.map((o) => [o.optionId, o.chosenIn, o.note, o.label?.pt?.text ?? null])).toEqual([
      ['praia01', 1, null, 'Praia nova'],
      ['parque1', 1, 'removed', 'Parque'],
      ['gone001', 1, 'missing', null],
    ]);
    expect([choice.shownIn, choice.noAnswerIn]).toEqual([4, 1]);
    expect([tap.shownIn, tap.tappedIn]).toEqual([4, 1]);
    // The old session's beach is the beach it saw, with a note that it changed.
    const [, old] = choicesOf([sessions[2]], new Map([['st', story]]), () => '');
    expect(old).toBeUndefined();
    expect(choicesOf([session('o2', 2, [{ type: 'option_chosen', scene: 0, t: 6, node: 'aaaa01', optionId: 'praia01' }])], new Map([['st', story]]), () => '')[0]
      .last.path[0].answer).toMatchObject({ label: { pt: { text: 'Praia' } }, note: 'changed', auto: false });
  });
});
});
