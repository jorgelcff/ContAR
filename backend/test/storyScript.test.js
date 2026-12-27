const { makeStoryScript } = require('../controllers/storyScriptController');
const { LIMITS, readScript, systemPrompt, scriptEnabled, userPrompt } = require('../utils/storyScript');

const scene = (text) => ({ title: 'Cena', text });
const whole = {
  opening: scene('O Leo está no recreio.'), question: 'O que o Leo pode fazer?',
  answers: ['Perguntar', 'Olhar', 'Chamar'].map((label) => ({ label, picture: label, scene: scene(`${label}.`) })),
  ending: scene('O recreio acabou.'),
};
const call = async (ask, body) => {
  const res = { code: 200, status(c) { this.code = c; return this; }, json(b) { this.body = b; return this; } };
  await makeStoryScript(ask)({ body }, res);
  return res;
};

describe('a story script proposed by the model', () => {
  const before = { key: process.env.OPENAI_API_KEY, on: process.env.STORY_SCRIPT_ENABLED };
  beforeEach(() => { process.env.OPENAI_API_KEY = 'sk-not-real'; process.env.STORY_SCRIPT_ENABLED = 'true'; });
  afterEach(() => {
    process.env.OPENAI_API_KEY = before.key || '';
    if (before.on === undefined) delete process.env.STORY_SCRIPT_ENABLED; else process.env.STORY_SCRIPT_ENABLED = before.on;
  });
  const ask = { situation: 'Pedir para brincar no recreio', language: 'pt' };

  it('is off unless switched on, even with a key, and then asks nothing', async () => {
    delete process.env.STORY_SCRIPT_ENABLED;
    let asked = 0;
    expect(scriptEnabled()).toBe(false);
    expect((await call(async () => { asked += 1; }, ask)).code).toBe(503);
    expect(asked).toBe(0);
  });

  it('needs a situation, and gives back a whole story', async () => {
    const answer = async () => ({ content: JSON.stringify(whole) });
    expect((await call(answer, { situation: 'oi' })).code).toBe(400);
    const res = await call(answer, ask);
    expect(res.code).toBe(200);
    expect(res.body.script.answers).toHaveLength(3);
  });

  it('never hands over half a story, a refusal or a broken answer as a script', async () => {
    expect((await call(async () => ({ content: JSON.stringify({ ...whole, answers: whole.answers.slice(0, 1) }) }), ask)).code).toBe(502);
    expect((await call(async () => ({ content: '{"opening":' }), ask)).code).toBe(502);
    expect((await call(async () => ({ refusal: 'no' }), ask)).code).toBe(422);
    expect((await call(async () => { throw new Error('down'); }, ask)).code).toBe(502);
  });

  it('keeps to the limits the player has', () => {
    const long = readScript({ ...whole, answers: [...whole.answers, ...whole.answers].map((a) => ({ ...a, label: 'x'.repeat(200) })) });
    expect(long.answers).toHaveLength(LIMITS.maxAnswers);
    expect(long.answers[0].label).toHaveLength(LIMITS.label);
  });

  it('changes the draft the author has on screen, and asks nothing without one', async () => {
    const seen = [];
    const answer = async (request) => { seen.push(request); return { content: JSON.stringify(whole) }; };
    const edited = { ...whole, opening: scene('O Leo chegou ao pátio.') };
    expect((await call(answer, { ...ask, change: 'mais curto' })).code).toBe(400);
    expect((await call(answer, { ...ask, change: ' ', script: edited })).code).toBe(400);
    expect(seen).toHaveLength(0);
    expect((await call(answer, { ...ask, change: 'Deixe a resposta 2 mais curta', script: edited })).code).toBe(200);
    expect(userPrompt(seen[0])).toContain('O Leo chegou ao pátio.');
    expect(userPrompt(seen[0])).toContain('Deixe a resposta 2 mais curta');
    expect(userPrompt({ situation: 'x', goal: '' })).not.toContain('draft');
  });

  it('does not log what the author typed', async () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    await call(async () => { throw new Error(`bad: ${ask.situation}`); }, ask);
    expect(JSON.stringify(spy.mock.calls)).not.toContain('recreio');
    spy.mockRestore();
  });

  it('gives the model a name to use, but not over the ones of a draft', () => {
    const seen = new Set(Array.from({ length: 60 }, () => userPrompt({ situation: 'x', goal: '', language: 'fr' })));
    expect(seen.size).toBeGreaterThan(5);
    expect(userPrompt({ situation: 'x', goal: '', language: 'pt', script: whole, change: 'mais curto' })).not.toContain('Names to take from');
  });

  // Asked for something concrete to end a scene on, it wrote "hands in the lap".
  it('tells the model to leave the gaze and still hands out', () => expect(systemPrompt('pt')).toMatch(/Never write where the character looks, nor that hands/));

  it('tells the model that no answer is wrong', () => expect(systemPrompt('pt')).toMatch(/Never call one right, wrong/));
});
