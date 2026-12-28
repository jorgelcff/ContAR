const { test, expect, registerUser } = require('./fixtures');
const { API_BASE } = require('./config');

// The model is never called here: its answer is written below. What is tested
// is what the author can do with a proposal, and the story it becomes.
const drawing = (url) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 80 80"><circle cx="40" cy="40" r="34" fill="${url.endsWith('1.png') ? '#0e7490' : '#c2410c'}"/></svg>`;
const scene = (title, text) => ({ title, text });
const SCRIPT = {
  opening: scene('O recreio', 'Este é o Leo. É hora do recreio. O Leo quer jogar bola.'),
  question: 'O que o Leo pode fazer?',
  answers: [
    { label: 'Perguntar se pode jogar', picture: 'perguntar', scene: scene('Ele pergunta', 'O Leo pergunta se pode jogar. Talvez digam sim, talvez peçam para esperar.') },
    { label: 'Olhar primeiro', picture: 'olhar', scene: scene('Ele olha', 'O Leo olha o jogo por um tempo.') },
    { label: 'Chamar a professora', picture: 'professora', scene: scene('Ele chama', 'O Leo chama a professora. Eles conversam.') },
  ],
  ending: scene('Fim do recreio', 'O recreio acabou. O Leo volta para a sala.'),
};

async function open(page, request, { on = true, reply = () => SCRIPT } = {}) {
  const asked = [];
  await page.route('**/api/config', (r) => r.fulfill({ json: { dialogue: true, storyScript: on } }));
  await page.route('**/api/story-script', (r) => { const body = r.request().postDataJSON(); asked.push(body); return r.fulfill({ json: { script: reply(body) } }); });
  await page.route('**/api/pictograms/search**', (r) => r.fulfill({ json: { results: ['1', '2'].map((ref) => ({ ref, keyword: 'x', preview: `https://pictos.e2e.test/${ref}.png` })) } }));
  await page.route('**/api/media/pictogram/arasaac', (r) => { const { ref } = r.request().postDataJSON(); return r.fulfill({ json: { source: 'arasaac', ref, url: `https://pictos.e2e.test/${ref}.png`, license: 'CC BY-NC-SA', credit: 'ARASAAC' } }); });
  await page.route('https://pictos.e2e.test/**', (r) => r.fulfill({ contentType: 'image/svg+xml', body: drawing(r.request().url()) }));
  await page.route('https://static.arasaac.org/**', (r) => r.fulfill({ contentType: 'image/svg+xml', body: drawing(r.request().url()) }));
  const user = await registerUser(request);
  const headers = { Authorization: `Bearer ${user.token}` };
  const { storyId } = await (await request.post(`${API_BASE}/api/story`, { headers, data: { metadata: { title: 'Recreio' }, scenes: [] } })).json();
  await page.addInitScript((token) => {
    localStorage.setItem('auth:token', token);
    localStorage.setItem('avaturn:onboarding:done', '1');
    localStorage.setItem('contar:tour-done', '1');
  }, user.token);
  await page.goto(`/editor?storyId=${storyId}`);
  await page.locator('[data-tour="tab-fala"]').waitFor({ timeout: 20000, state: 'attached' });
  const get = async (path) => (await request.get(`${API_BASE}/api/${path}`, { headers })).json();
  return { asked, story: () => get(`story/${storyId}`), scene: (id) => get(`scene/${id}`), scenes: () => get('scene') };
}
const button = (page) => page.locator('[data-script-button]').filter({ visible: true });

test.describe('A script proposed by the AI', () => {
  test('is reviewed first, and becomes an ordinary story only when accepted', async ({ page, request }) => {
    test.setTimeout(90_000);
    const { asked, story, scene: getScene, scenes } = await open(page, request);
    await button(page).click();
    const dialog = page.getByRole('dialog', { name: 'Começar com um roteiro' });
    await expect(dialog.getByText('Não escreva nome nem dado de ninguém.', { exact: false })).toBeVisible();
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/ask.png` });
    await dialog.getByLabel('Qual é a situação?').fill('No recreio, um menino quer entrar no jogo de bola.');
    await dialog.getByRole('button', { name: 'Propor um roteiro' }).click();
    await expect(dialog.getByText('Isto é um rascunho feito por IA.', { exact: false })).toBeVisible();
    expect(asked).toEqual([{ situation: 'No recreio, um menino quer entrar no jogo de bola.', goal: '', language: 'pt' }]);
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/review.png` });

    // Refused in part, changed in part.
    await dialog.getByRole('button', { name: 'Tirar a resposta 3' }).click();
    await dialog.getByLabel('Palavras do cartão').first().fill('Pedir para jogar');
    await dialog.getByRole('button', { name: 'Outra figura para “Olhar primeiro”' }).click();
    // Escape must not throw a review away, and nothing exists on the server yet.
    await page.keyboard.press('Escape');
    await expect(dialog).toBeVisible();
    expect((await story()).scenes).toHaveLength(0);
    expect((await scenes()).scenes).toHaveLength(0);

    await dialog.getByRole('button', { name: 'Criar 4 cenas' }).click();
    await expect(dialog).toBeHidden({ timeout: 20000 });
    await expect(page.locator('[data-scene-card]')).toHaveCount(4);
    if (process.env.SHOTS) { await page.waitForTimeout(3000); await page.screenshot({ path: `${process.env.SHOTS}/made.png` }); }
    await expect.poll(async () => (await story()).scenes.length, { timeout: 15000 }).toBe(4);
    const saved = (await story()).scenes;
    expect(saved[0].interaction.options.map((o) => [o.label.pt.text, o.next, o.pictogram.ref])).toEqual([
      ['Pedir para jogar', saved[1].nodeId, '1'], ['Olhar primeiro', saved[2].nodeId, '2'],
    ]);
    expect([saved[1], saved[2]].map((s) => s.interaction.next)).toEqual([saved[3].nodeId, saved[3].nodeId]);
    expect((await getScene(saved[1].sceneId)).content.narrative.text).toBe(SCRIPT.answers[0].scene.text);
    // Never offered over scenes that exist.
    await expect(button(page)).toHaveCount(0);
    // The first scene is on the bench, with its own words.
    await page.locator('[data-tour="tab-fala"]').click();
    await expect(page.getByPlaceholder(/texto da fala/i)).toHaveValue(SCRIPT.opening.text, { timeout: 15000 });
  });

  test('is drawn as a flow, and changed by asking in words', async ({ page, request }) => {
    test.setTimeout(90_000);
    // Answers as the model would: the draft it was sent, with one text shorter.
    const reply = (body) => (body.change
      ? { ...body.script, answers: body.script.answers.map((a, k) => (k === 1 ? { ...a, scene: { ...a.scene, text: 'O Leo olha.' } } : a)) }
      : SCRIPT);
    const { asked } = await open(page, request, { reply });
    await button(page).click();
    const dialog = page.getByRole('dialog', { name: 'Começar com um roteiro' });
    await dialog.getByLabel('Qual é a situação?').fill('No recreio, um menino quer entrar no jogo de bola.');
    await dialog.getByRole('button', { name: 'Propor um roteiro' }).click();

    // The answers part side by side, under the question and over the ending.
    const box = (name) => dialog.getByRole('textbox', { name }).boundingBox();
    const answers = await Promise.all([0, 1, 2].map((k) => dialog.getByLabel('O que acontece depois').nth(k).boundingBox()));
    expect(new Set(answers.map((b) => Math.round(b.y))).size).toBe(1);
    expect(answers[0].x).toBeLessThan(answers[1].x);
    expect((await box(/^Pergunta/)).y).toBeLessThan(answers[0].y);
    expect((await box(/^Final/)).y).toBeGreaterThan(answers[0].y);

    await dialog.getByLabel('Palavras do cartão').first().fill('Pedir para jogar');
    await dialog.getByRole('button', { name: 'Outra figura para “Olhar primeiro”' }).click();
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/flow.png` });
    await dialog.getByLabel('O que deve mudar?').fill('Deixe a resposta 2 mais curta');
    await dialog.getByRole('button', { name: 'Pedir a mudança' }).click();
    await expect(dialog.getByText('A IA mudou 1 texto', { exact: false })).toBeVisible();
    // What the author had typed went along, and stays.
    expect(asked[1].change).toBe('Deixe a resposta 2 mais curta');
    expect(asked[1].script.answers[0].label).toBe('Pedir para jogar');
    await expect(dialog.getByLabel('Palavras do cartão').first()).toHaveValue('Pedir para jogar');
    await expect(dialog.locator('[data-changed]')).toHaveCount(1);
    await expect(dialog.locator('[data-changed] textarea')).toHaveValue('O Leo olha.');
    await expect(dialog.locator('[data-changed]')).toBeInViewport();
    await expect(dialog.getByRole('button', { name: 'Outra figura para “Olhar primeiro”' }).locator('img')).toHaveAttribute('src', /2\.png/);
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/changed.png` });

    await dialog.getByRole('button', { name: 'Voltar aos textos de antes' }).click();
    await expect(dialog.getByLabel('O que acontece depois').nth(1)).toHaveValue(SCRIPT.answers[1].scene.text);
    await expect(dialog.getByLabel('Palavras do cartão').first()).toHaveValue('Pedir para jogar');
  });

  test('is not offered where the server has it off', async ({ page, request }) => {
    await open(page, request, { on: false });
    await expect(page.getByRole('button', { name: 'Adicionar cena' }).filter({ visible: true })).toBeVisible();
    await expect(page.locator('[data-script-button]')).toHaveCount(0);
  });

  test('fits a phone, from the História tab', async ({ page, request }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await open(page, request);
    await page.locator('nav').filter({ visible: true }).getByText('História', { exact: true }).last().click();
    await button(page).click();
    const dialog = page.getByRole('dialog', { name: 'Começar com um roteiro' });
    await dialog.getByLabel('Qual é a situação?').fill('No recreio, um menino quer jogar bola.');
    await dialog.getByRole('button', { name: 'Propor um roteiro' }).click();
    await expect(dialog.getByRole('button', { name: 'Criar 5 cenas' })).toBeInViewport();
    expect(await dialog.evaluate((d) => d.scrollWidth - d.clientWidth)).toBeLessThanOrEqual(0);
    if (process.env.SHOTS) {
      await page.screenshot({ path: `${process.env.SHOTS}/phone.png` });
      await dialog.getByLabel('O que deve mudar?').scrollIntoViewIfNeeded();
      await page.screenshot({ path: `${process.env.SHOTS}/phone2.png` });
    }
  });
});

const templates = (page) => page.locator('[data-template-button]').filter({ visible: true });

test.describe('A story begun from a template', () => {
  test('is read first, then has its place, expression and voice', async ({ page, request }) => {
    test.setTimeout(90_000);
    const spoken = [];
    let recorded = 0;
    // The AI is off here, as in production: templates do not depend on it.
    const { asked, story, scene: getScene, scenes } = await open(page, request, { on: false });
    await page.route('**/api/tts/generate', (r) => { spoken.push(r.request().postDataJSON()); return r.fulfill({ json: { audioBase64: 'AAAA', visemeTimeline: [], sentenceTimeline: [] } }); });
    await page.route('**/api/media/audio**', (r) => { recorded += 1; return r.fulfill({ json: { url: `https://audio.e2e.test/${recorded}.mp3` } }); });
    await page.route('https://audio.e2e.test/**', (r) => r.fulfill({ status: 404 }));
    await templates(page).click();
    const dialog = page.getByRole('dialog', { name: 'Começar com um modelo' });
    await expect(dialog.locator('[data-template]')).toHaveCount(6);
    if (process.env.SHOTS) { await page.waitForTimeout(800); await page.screenshot({ path: `${process.env.SHOTS}/list.png` }); }
    await dialog.getByRole('button', { name: /^Entrar numa brincadeira/ }).click();

    await expect(dialog.getByText('ainda sem revisão de especialista', { exact: false })).toBeVisible();
    // Nothing on this screen speaks of an AI that had no part in it.
    await expect(dialog.getByText(/\bIA\b|OpenAI/)).toHaveCount(0);
    await expect(dialog.getByLabel('O que deve mudar?')).toHaveCount(0);
    // Nothing pushes the review sideways: the row of characters did.
    expect(await dialog.locator('[data-script-flow]').evaluate((f) => f.parentElement.scrollWidth - f.parentElement.clientWidth)).toBeLessThanOrEqual(0);
    await expect(dialog.getByRole('button', { name: 'Blusa rosa', exact: false }).first()).toHaveAttribute('aria-pressed', 'true');
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/template.png` });
    await dialog.getByLabel('Palavras do cartão').first().fill('Pedir para jogar');
    expect((await scenes()).scenes).toHaveLength(0);

    await dialog.getByRole('button', { name: 'Criar 5 cenas' }).click();
    await expect(dialog).toBeHidden({ timeout: 20000 });
    await expect.poll(async () => (await story()).scenes.length, { timeout: 15000 }).toBe(5);
    const saved = (await story()).scenes;
    expect(saved[0].interaction.options.map((o) => o.label.pt.text)).toEqual(['Pedir para jogar', 'Olhar o jogo primeiro', 'Brincar de outra coisa']);
    const { content } = await getScene(saved[1].sceneId);
    expect(content).toMatchObject({ place: 'playground', shot: 'waist', avatar: { face: 'neutral' } });
    // Each answer's own pictogram, and not the first the search found.
    expect(saved[0].interaction.options.map((o) => o.pictogram.ref)).toEqual(['9840', '6564', '23392']);
    expect(content.avatar.modelUrl).toMatch(/child-pink-top\.glb$/);
    expect(new Set(spoken.map((s) => s.voiceId))).toEqual(new Set(['pt-BR-LeticiaNeural']));
    expect(asked).toEqual([]);
    // The question and its cards too: unrecorded, the device's own voice read them.
    expect(spoken.map((s) => s.text)).toEqual(expect.arrayContaining(['O que eu posso fazer?', 'Pedir para jogar', 'Olhar o jogo primeiro']));
    expect([saved[0].interaction.prompt, ...saved[0].interaction.options.map((o) => o.label)].every((w) => /audio\.e2e\.test/.test(w.pt.audioUrl))).toBe(true);
    expect((await story()).metadata.language).toBe('pt');

    // On the bench: the place is drawn, and the Fala tab keeps the character's voice.
    await expect(page.locator('[data-face]').first()).toHaveAttribute('data-face', /^warmth/, { timeout: 30000 });
    if (process.env.SHOTS) { await page.waitForTimeout(2000); await page.screenshot({ path: `${process.env.SHOTS}/stage.png` }); }
    await page.locator('[data-tour="tab-fala"]').click();
    await expect(page.getByRole('combobox', { name: 'Voz' }).first()).toHaveValue('pt-BR-LeticiaNeural', { timeout: 15000 });
    await expect(templates(page)).toHaveCount(0);

    // A question changed later, from another scene's bench, is still said by its own scene's voice.
    await page.locator('[data-scene-card]').nth(1).getByRole('button').first().click();
    await expect(page).toHaveURL(new RegExp(saved[1].sceneId));
    await page.locator('[data-question-button]').first().click();
    const question = page.getByRole('dialog', { name: 'No fim desta cena' });
    await question.getByLabel('A pergunta, dita depois da narração').fill('O que eu faço agora?');
    await question.getByRole('button', { name: 'Pronto' }).click();
    await page.locator('[data-tour="tab-historia"]').click();
    await page.getByRole('button', { name: /atualizar história|salvar história/i }).click();
    await expect.poll(() => spoken.at(-1), { timeout: 15000 }).toMatchObject({ text: 'O que eu faço agora?', voiceId: 'pt-BR-LeticiaNeural' });
  });

  test('between two people becomes a dialogue, each with their voice', async ({ page, request }) => {
    test.setTimeout(120_000);
    const spoken = [];
    let recorded = 0;
    const { story, scene: getScene } = await open(page, request, { on: false });
    await page.route('**/api/tts/generate', (r) => { spoken.push(r.request().postDataJSON()); return r.fulfill({ json: { audioBase64: 'AAAA', visemeTimeline: [], sentenceTimeline: [] } }); });
    await page.route('**/api/media/audio**', (r) => { recorded += 1; return r.fulfill({ json: { url: `https://audio.e2e.test/${recorded}.mp3` } }); });
    await page.route('https://audio.e2e.test/**', (r) => r.fulfill({ status: 404 }));
    await templates(page).click();
    const dialog = page.getByRole('dialog', { name: 'Começar com um modelo' });
    await dialog.locator(`[data-template="${process.env.TEMPLATE || 'decline'}"]`).click();
    await expect(dialog.getByLabel('Quem responde')).toHaveCount(4);
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/two-review.png` });
    if (!process.env.TEMPLATE) await dialog.getByLabel('Quem responde').first().fill('“Quer brincar de pega-pega?”');
    await expect(dialog.getByText('Expressão: Sorriso leve')).toHaveCount(1);
    await dialog.getByRole('button', { name: 'Criar 5 cenas' }).click();
    await expect(dialog).toBeHidden({ timeout: 20000 });
    await expect.poll(async () => (await story()).scenes.length, { timeout: 15000 }).toBe(5);
    const saved = (await story()).scenes;
    if (!process.env.TEMPLATE) {
      const { content } = await getScene(saved[0].sceneId);
      expect(content.dialogue.map((l) => [l.speaker, l.line.pt.text])).toEqual([
        [0, 'Oi! Meu nome é Leo. Eu estou em casa com a minha prima.'], [1, '“Quer brincar de pega-pega?”'], [0, 'Eu não quero brincar de pega-pega.'],
      ]);
      expect(content.dialogue.map((l) => l.face)).toEqual(['warmth', undefined, 'neutral']);
      expect(content.dialogue.map((l) => l.line.pt.voice)).toEqual(['pt-BR-LeticiaNeural:boy', 'pt-BR-LeticiaNeural', 'pt-BR-LeticiaNeural:boy']);
      expect(content.dialogue.every((l) => /audio\.e2e\.test/.test(l.line.pt.audioUrl))).toBe(true);
      expect((await getScene(saved[4].sceneId)).content).not.toHaveProperty('avatar2');
      // Said in all three answers, asked of the voice service once.
      expect(spoken.filter((s) => s.text === 'Outra pessoa pode responder de outro jeito.')).toHaveLength(1);
    }
    const { storyId } = await story();
    // Both on the bench, and an autosave of the editor keeps them.
    await expect(page.locator('[data-face]').first()).toHaveAttribute('data-face', /,/, { timeout: 40000 });
    if (process.env.SHOTS) {
      await page.waitForTimeout(2500); await page.screenshot({ path: `${process.env.SHOTS}/two-stage.png` });
      await page.locator('[data-scene-card]').nth(1).getByRole('button').first().click();
      await page.waitForTimeout(6000); await page.screenshot({ path: `${process.env.SHOTS}/two-answer.png` });
    }

    // On a phone each stands near an edge, and the words of both are read whole.
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`/story/${storyId}`);
    await page.getByRole('button', { name: 'Começar' }).click({ timeout: 30000 });
    const bubble = page.getByTestId('narration-bubble');
    const tails = [];
    for (const words of [/^Oi!/, /^“/]) {
      await expect(bubble).toHaveText(words, { timeout: 30000 });
      const box = await bubble.boundingBox();
      // Glad to say hello, and still so while the other speaks.
      await expect(page.locator('[data-face]')).toHaveAttribute('data-face', 'warmth,');
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(390);
      tails.push((await page.getByTestId('narration-tail').boundingBox()).x);
      if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/two-play${tails.length}.png` });
    }
    // Still over who speaks: the first on the left, the other on the right.
    expect(tails[0]).toBeLessThan(195);
    expect(tails[1]).toBeGreaterThan(195);
  });

  test('can be put back for another, and fits a phone', async ({ page, request }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await open(page, request, { on: false });
    await page.locator('nav').filter({ visible: true }).getByText('História', { exact: true }).last().click();
    await templates(page).click();
    const dialog = page.getByRole('dialog', { name: 'Começar com um modelo' });
    if (process.env.SHOTS) { await page.waitForTimeout(800); await page.screenshot({ path: `${process.env.SHOTS}/phone-list.png` }); }
    await dialog.getByRole('button', { name: /^Recusar um convite/ }).click();
    await expect(dialog.getByRole('button', { name: 'Criar 5 cenas' })).toBeInViewport();
    expect(await dialog.evaluate((d) => d.scrollWidth - d.clientWidth)).toBeLessThanOrEqual(0);
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/phone-template.png` });
    await dialog.getByRole('button', { name: 'Outros modelos' }).click();
    await expect(dialog.locator('[data-template]')).toHaveCount(6);
  });
});

test('one voice goes to a character in the whole story, and goes on after the service refuses', async ({ page, request }) => {
  test.setTimeout(120_000);
  const { story, scene: getScene } = await open(page, request, { on: false });
  const spoken = [];
  let recorded = 0;
  let refuse = 0;
  await page.route('**/api/tts/generate', (r) => {
    spoken.push(r.request().postDataJSON());
    if (refuse && spoken.length > refuse) return r.fulfill({ status: 429, json: {} });
    return r.fulfill({ json: { audioBase64: 'AAAA', visemeTimeline: [{ start: 0, end: 0.2, value: 'A' }, { start: 0.2, end: 0.4, value: 'B' }], sentenceTimeline: [] } });
  });
  await page.route('**/api/media/audio**', (r) => { recorded += 1; return r.fulfill({ json: { url: `https://audio.e2e.test/${recorded}.mp3` } }); });
  await page.route('https://audio.e2e.test/**', (r) => r.fulfill({ status: 404 }));
  await templates(page).click();
  const from = page.getByRole('dialog', { name: 'Começar com um modelo' });
  await from.locator('[data-template="decline"]').click();
  await from.getByRole('button', { name: 'Criar 5 cenas' }).click();
  await expect(from).toBeHidden({ timeout: 20000 });
  await expect.poll(async () => (await story()).scenes.length, { timeout: 15000 }).toBe(5);
  const saved = (await story()).scenes;
  const read = async () => Promise.all(saved.map(async (s) => (await getScene(s.sceneId)).content));
  const before = await read();
  await expect(page).toHaveURL(new RegExp(saved[0].sceneId));

  await page.locator('[data-tour="tab-fala"]').click();
  const first = page.getByTestId('character-1').filter({ visible: true });
  await first.getByRole('combobox').selectOption('pt-BR-JulioNeural');
  await first.getByRole('button', { name: 'Usar esta voz na história toda' }).click();
  const dialog = page.getByRole('dialog', { name: 'Uma voz para a história toda' });
  // 2 + 2 + 2 + 2 of his lines, the ending, the question and its three cards.
  await expect(dialog.getByText('13 textos serão gravados de novo.', { exact: false })).toBeVisible();
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/story-voice.png` });

  // The service says no part way: what was done stays whole, and it goes on from there.
  spoken.length = 0;
  refuse = 4;
  await dialog.getByRole('button', { name: 'Trocar a voz' }).click();
  await expect(dialog.getByRole('alert')).toContainText('Espere 15 minutos');
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/story-voice-limit.png` });
  refuse = 0;
  await dialog.getByRole('button', { name: 'Continuar' }).click();
  await expect(dialog.getByText('Pronto. Todas as cenas estão com a voz nova.')).toBeVisible({ timeout: 15000 });
  await dialog.getByRole('button', { name: 'Fechar' }).last().click();
  expect(new Set(spoken.map((s) => s.voiceId))).toEqual(new Set(['pt-BR-JulioNeural']));

  // The one on the bench goes by the autosave; the others went already.
  await expect.poll(async () => (await read()).map((c) => c.avatar.voices.pt), { timeout: 20000 }).toEqual(Array(5).fill('pt-BR-JulioNeural'));
  const after = await read();
  after.slice(0, 4).forEach((c, i) => c.dialogue.forEach((l, k) => {
    const old = before[i].dialogue[k];
    expect(l.line.pt.text).toBe(old.line.pt.text);
    if (l.speaker === 1) expect(l).toEqual(old);
    else {
      expect(l.line.pt.audioUrl).not.toBe(old.line.pt.audioUrl);
      expect(l.line.pt).toMatchObject({ voice: 'pt-BR-JulioNeural', mouth: expect.stringMatching(/./) });
    }
  }));
  expect(after[4].narrative.audioUrl).not.toBe(before[4].narrative.audioUrl);
  expect(after.map((c) => [c.place, c.props, c.avatar.transform, c.avatar2])).toEqual(before.map((c) => [c.place, c.props, c.avatar.transform, c.avatar2]));
  await expect.poll(async () => (await story()).scenes[0].interaction.prompt.pt.audioUrl, { timeout: 15000 }).not.toBe(saved[0].interaction.prompt.pt.audioUrl);
});
