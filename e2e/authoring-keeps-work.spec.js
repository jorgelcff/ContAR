const { test, expect, registerUser } = require('./fixtures');
const { API_BASE } = require('./config');

// Found by making a story from nothing on 2026-12-27: typed words, the story's
// order and its questions were lost under a badge that said "Saved".
async function open(page, request, { titles = [], isPublic = false } = {}) {
  const user = await registerUser(request);
  const headers = { Authorization: `Bearer ${user.token}` };
  const ids = [];
  for (const title of titles) {
    const res = await request.post(`${API_BASE}/api/scene`, {
      headers, data: { metadata: { title }, content: { avatar: { modelUrl: 'http://127.0.0.1:1/a.glb' }, narrative: { text: title, language: 'pt' } } },
    });
    ids.push((await res.json()).sceneId);
  }
  const res = await request.post(`${API_BASE}/api/story`, {
    headers, data: { metadata: { title: 'Recreio' }, scenes: ids.map((sceneId, order) => ({ sceneId, order, durationSeconds: 3, advanceOn: 'time' })) },
  });
  const { storyId } = await res.json();
  if (isPublic) await request.put(`${API_BASE}/api/story/${storyId}/publish`, { headers, data: { isPublic: true } });
  await page.addInitScript((token) => {
    localStorage.setItem('auth:token', token);
    localStorage.setItem('avaturn:onboarding:done', '1');
    localStorage.setItem('contar:tour-done', '1');
  }, user.token);
  await page.goto(`/editor?storyId=${storyId}`);
  await page.locator('[data-tour="tab-fala"]').waitFor({ timeout: 20000 });
  const get = async (path) => (await request.get(`${API_BASE}/api/${path}`, { headers })).json();
  return { storyId, story: () => get(`story/${storyId}`), scene: (id) => get(`scene/${id}`) };
}

test.describe('The editor keeps what the author did', () => {
  test('words typed and nothing else pressed go with their own scene, and the story saves itself', async ({ page, request }) => {
    test.setTimeout(60_000);
    const { story, scene } = await open(page, request);
    await page.locator('[data-tour="tab-fala"]').click();
    const box = page.getByPlaceholder(/texto da fala/i);
    await box.fill('Este é o Leo.');
    await page.getByRole('button', { name: 'Adicionar cena' }).filter({ visible: true }).click();
    await expect(box).toHaveValue('');
    // No "update story": it reaches the server by itself.
    await expect.poll(async () => (await story()).scenes.length, { timeout: 15000 }).toBe(1);
    const [entry] = (await story()).scenes;
    expect((await scene(entry.sceneId)).content.narrative.text).toBe('Este é o Leo.');
  });

  test('a note survives a reload done at once', async ({ page, request }) => {
    test.setTimeout(60_000);
    const { story } = await open(page, request, { titles: ['Um', 'Dois'] });
    const note = page.locator('[data-scene-card] input[type="text"]').first();
    await note.fill('Depois do recreio');
    await page.reload();
    await expect(note).toHaveValue('Depois do recreio', { timeout: 15000 });
    await expect.poll(async () => (await story()).scenes[0].transitionText, { timeout: 15000 }).toBe('Depois do recreio');
  });

  test('a published story is not changed under who is watching it, and says so', async ({ page, request }) => {
    test.setTimeout(60_000);
    const { story } = await open(page, request, { titles: ['Um', 'Dois'], isPublic: true });
    await page.locator('[data-scene-card] input[type="text"]').first().fill('Ainda não');
    await expect(page.getByText('Mudanças da história ainda não publicadas').first()).toBeVisible();
    await page.waitForTimeout(4000);
    expect((await story()).scenes[0].transitionText).toBe('');
    await page.locator('[data-tour="tab-historia"]').click();
    await page.getByRole('button', { name: 'Atualizar História' }).click();
    await expect.poll(async () => (await story()).scenes[0].transitionText).toBe('Ainda não');
    await expect(page.getByText('Mudanças da história ainda não publicadas')).toHaveCount(0);
  });

  test('each answer keeps to its own scenes unless the author says otherwise', async ({ page, request }) => {
    test.setTimeout(60_000);
    const { story } = await open(page, request, { titles: ['O recreio', 'Pergunta', 'Olha', 'Fim'] });
    await page.locator('[data-scene-card] [data-question-button]').first().click();
    const dialog = page.getByRole('dialog', { name: 'No fim desta cena' });
    await dialog.getByLabel('Escolher uma figura').check();
    const goes = dialog.locator('ol > li').getByLabel('Esta resposta vai para');
    await goes.nth(0).selectOption({ label: '2. Pergunta' });
    await goes.nth(1).selectOption({ label: '3. Olha' });
    const meet = dialog.getByLabel('Depois das cenas das respostas, ir para');
    await expect(meet.locator('option:checked')).toHaveText('4. Fim');
    await dialog.getByRole('button', { name: 'Pronto' }).click();
    await expect.poll(async () => (await story()).flow, { timeout: 15000 }).toBe('branching');
    const { scenes } = await story();
    expect(scenes[1].interaction.next).toBe(scenes[3].nodeId);
    // Kept on purpose, the map says what the child will watch.
    await page.locator('[data-scene-card] [data-question-button]').nth(1).click();
    await dialog.locator('select').selectOption({ index: 0 });
    await dialog.getByRole('button', { name: 'Pronto' }).click();
    await page.locator('[data-story-map-button]').filter({ visible: true }).click();
    await expect(page.getByRole('dialog', { name: 'Mapa da história' }).getByText('Segue para a cena de outra resposta: “3. Olha”.')).toBeVisible();
  });
});
