const { test, expect, registerUser } = require('./fixtures');
const { API_BASE } = require('./config');

// A story with a question (docs/historias-interativas.md): the player stops at
// the end of the scene, the answer says where to go, and "back" is the way the
// child came, not the list.
test.describe('A story with a question', () => {
  // Nothing answers on port 1: the pictures fail at once, as a missing one would.
  const picture = { source: 'upload', url: 'http://127.0.0.1:1/p.png', license: '', credit: 'Desenho da autora' };
  const option = (optionId, text, next) => ({ optionId, next, label: { pt: { text } }, pictogram: picture });

  async function publish(request, token) {
    const auth = { Authorization: `Bearer ${token}` };
    const ids = [];
    for (const text of ['Vamos passear?', 'O parque tem balanço.', 'A praia tem areia.']) {
      const scene = await request.post(`${API_BASE}/api/scene`, {
        headers: auth,
        data: {
          metadata: { title: text },
          content: { avatar: { modelUrl: 'http://127.0.0.1:1/a.glb' }, narrative: { text, language: 'pt' } },
        },
      });
      ids.push((await scene.json()).sceneId);
    }
    const interactions = [
      { kind: 'choice', prompt: { pt: { text: 'Para onde vamos?' } }, options: [option('praia', 'Praia', 'cccc'), option('parque', 'Parque', 'bbbb')] },
      { kind: 'none', next: 'end' },
      { kind: 'none', next: '' },
    ];
    const saved = await request.post(`${API_BASE}/api/story`, {
      headers: auth,
      data: {
        metadata: { title: 'Passeio' },
        scenes: ids.map((sceneId, order) => ({
          sceneId, order, durationSeconds: 1, advanceOn: 'time', nodeId: ['aaaa', 'bbbb', 'cccc'][order], interaction: interactions[order],
        })),
      },
    });
    const body = await saved.json();
    expect(body).toMatchObject({ flow: 'branching', problems: [] });
    const published = await request.put(`${API_BASE}/api/story/${body.storyId}/publish`, { headers: auth, data: { isPublic: true } });
    expect(published.ok()).toBe(true);
    return body.storyId;
  }

  test('a recorded session under the new term keeps what was asked and chosen, by ids', async ({ page, request }) => {
    test.setTimeout(90_000);
    const user = await registerUser(request);
    const headers = { Authorization: `Bearer ${user.token}` };
    const storyId = await publish(request, user.token);
    await request.post(`${API_BASE}/api/consents`, {
      headers,
      data: {
        guardianName: 'Maria Responsável', relationship: 'mother', conductor: 'Ana, UFPE', contact: 'ana@example.com', method: 'screen',
        language: 'pt', termVersion: '1.1', acceptsRecording: true, acceptsHealthData: true, guardianChecked: true, childAssent: 'yes',
      },
    });
    await page.addInitScript((token) => localStorage.setItem('auth:token', token), user.token);
    await page.goto(`/stories/${storyId}/sessions`);
    await page.getByRole('button', { name: 'Iniciar sessão' }).click();
    await page.getByRole('button', { name: 'Começar', exact: true }).click();

    const question = page.getByRole('group', { name: 'Para onde vamos?' });
    await question.locator('.escolha-cartao', { hasText: 'Parque' }).click({ timeout: 20000 });
    await expect(page.getByText('A sessão registrada terminou.')).toBeVisible({ timeout: 40_000 });

    const exported = await (await request.get(`${API_BASE}/api/sessions/export?storyId=${storyId}`, { headers })).json();
    const told = exported.sessions[0].events.filter((e) => e.type !== 'settings').map((e) => [e.type, e.node, e.optionId ?? '']);
    expect(told).toEqual([
      ['scene_started', 'aaaa', ''],
      ['scene_completed', 'aaaa', ''],
      ['interaction_shown', 'aaaa', ''],
      ['option_chosen', 'aaaa', 'parque'],
      ['scene_started', 'bbbb', ''],
      ['scene_completed', 'bbbb', ''],
      ['story_completed', 'bbbb', ''],
    ]);
  });

  test('waits for the answer, follows it, and goes back the way it came', async ({ page, request }) => {
    test.setTimeout(90_000);
    const user = await registerUser(request);
    const storyId = await publish(request, user.token);

    await page.goto(`/story/${storyId}`);
    await page.getByRole('button', { name: /iniciar|começar/i }).first().click();
    await expect(page.getByText('Cena 1 de até 2', { exact: true })).toBeVisible();

    const question = page.getByRole('group', { name: 'Para onde vamos?' });
    await expect(question).toBeVisible({ timeout: 20000 });
    const cards = question.locator('.escolha-cartao');
    await expect(cards).toHaveText(['Praia', 'Parque']);
    await expect(question.getByText('Desenho da autora')).toBeVisible();
    // No time limit: the story is still asking well after the scene ended.
    await page.waitForTimeout(3000);
    await expect(question).toBeVisible();

    await cards.first().click();
    await expect(page.getByText('Cena 2 de até 2', { exact: true })).toBeVisible();
    await expect(question).toBeHidden();

    // Back from the beach is the question, not the park, which is above it in the list.
    await page.getByRole('button', { name: /cena anterior/i }).filter({ visible: true }).click();
    await expect(page.getByText('Cena 1 de até 2', { exact: true })).toBeVisible();
    await expect(question).toBeVisible({ timeout: 20000 });
    await question.locator('.escolha-cartao', { hasText: 'Parque' }).click();
    await expect(page.getByText(/^fim$/i)).toBeVisible({ timeout: 20000 });
  });

  test('a published story refuses a save that would break its questions', async ({ request }) => {
    const user = await registerUser(request);
    const storyId = await publish(request, user.token);
    const auth = { Authorization: `Bearer ${user.token}` };
    const current = await (await request.get(`${API_BASE}/api/story/${storyId}`, { headers: auth })).json();
    const scenes = current.scenes.map((s) => ({ ...s }));
    scenes[0].interaction = { ...scenes[0].interaction, options: [scenes[0].interaction.options[0]] };
    const refused = await request.post(`${API_BASE}/api/story`, { headers: auth, data: { storyId, metadata: current.metadata, scenes } });
    expect(refused.status()).toBe(422);
    expect((await refused.json()).problems.map((p) => p.code)).toContain('options_count');
  });
});
