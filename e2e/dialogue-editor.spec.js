const { test, expect, registerUser } = require('./fixtures');
const { API_BASE } = require('./config');

// Writing a dialogue in the editor: a second character, lines for each, saved
// by the autosave and back on reopening, with the second standing in the
// preview (data-characters on the canvas).

async function dismissTourIfShown(page) {
  const skipTour = page.getByRole('button', { name: /pular/i });
  if (await skipTour.isVisible().catch(() => false)) await skipTour.click();
}

test('the editor writes a dialogue the server keeps and gives back', async ({ page, request }) => {
  test.setTimeout(120_000);
  const user = await registerUser(request);
  const headers = { Authorization: `Bearer ${user.token}` };
  const res = await request.post(`${API_BASE}/api/scene`, {
    headers,
    data: { metadata: { title: 'Conversa' }, content: { avatar: { modelUrl: '/default_model.glb' }, narrative: { text: 'Narração', language: 'pt' } } },
  });
  const { sceneId } = await res.json();

  await page.addInitScript((token) => localStorage.setItem('auth:token', token), user.token);
  await page.goto(`/editor?sceneId=${sceneId}`);
  await page.locator('[data-tour="scene-canvas"]').waitFor({ timeout: 20_000 });
  await dismissTourIfShown(page);
  await page.locator('[data-tour="tab-fala"]').click();
  await dismissTourIfShown(page);

  // The tab shows narration or dialogue, one at a time.
  await page.getByRole('radio', { name: /^diálogo$/i }).click();
  const panel = page.getByTestId('dialogue-panel');
  await panel.getByRole('button', { name: /adicionar o personagem 2/i }).click();
  // Who is on stage is chosen in the Characters tab: the button goes there.
  const setup = page.getByTestId('second-setup');
  await setup.getByTestId('second-chooser').getByRole('button', { name: /camiseta branca/i }).click();
  await expect(panel).toHaveCount(0);
  await expect(page.getByRole('radio', { name: 'Personagem 2' })).toHaveAttribute('aria-checked', 'true');
  // Nothing is cut off at the panel's edge: the numbers used to be.
  expect(await setup.evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0);
  await setup.getByRole('button', { name: /frente a frente/i }).click();
  await expect(setup.getByText('-30°')).toBeInViewport();
  await setup.getByRole('button', { name: /escrever as falas/i }).click();
  await expect(panel.getByTestId('character-2')).toBeVisible();
  await panel.getByRole('button', { name: /personagem 1 fala/i }).click();
  await panel.getByRole('button', { name: /personagem 2 fala/i }).click();
  const lines = panel.getByTestId('dialogue-line');
  await expect(lines).toHaveCount(2);
  await lines.nth(0).locator('textarea').fill('Eu começo.');
  await lines.nth(1).locator('textarea').fill('E eu respondo.');
  // The narration side says the lines play in its place.
  await page.getByRole('radio', { name: /^narração$/i }).click();
  await expect(page.getByText(/elas tocam no lugar desta narração/i)).toBeVisible();
  await page.getByRole('button', { name: /ver o diálogo/i }).click();
  await expect(lines).toHaveCount(2);
  await expect(page.locator('[data-characters]').first()).toHaveAttribute('data-characters', '2', { timeout: 30_000 });

  // The autosave runs a few seconds after the last edit.
  await expect.poll(async () => {
    const r = await request.get(`${API_BASE}/api/scene/${sceneId}`, { headers });
    const { content } = await r.json();
    return {
      second: Boolean(content?.avatar2?.modelUrl),
      lines: (content?.dialogue || []).map((l) => [l.speaker, l.line?.pt?.text]),
    };
  }, { timeout: 30_000 }).toEqual({ second: true, lines: [[0, 'Eu começo.'], [1, 'E eu respondo.']] });

  // Reopened, the tab opens on the dialogue, the lines are there, and the
  // second one stands in the preview.
  await page.evaluate(() => localStorage.removeItem('contar:scene-store'));
  await page.reload();
  await page.locator('[data-tour="tab-fala"]').click();
  await dismissTourIfShown(page);
  await expect(page.getByRole('radio', { name: /^diálogo$/i })).toHaveAttribute('aria-checked', 'true');
  await expect(page.getByTestId('dialogue-line')).toHaveCount(2);
  await expect(page.getByTestId('dialogue-line').nth(1).locator('textarea')).toHaveValue('E eu respondo.');
  await expect(page.locator('[data-characters]').first()).toHaveAttribute('data-characters', '2', { timeout: 30_000 });

  // Taking the dialogue away leaves a scene of one narrator.
  page.once('dialog', (d) => d.accept());
  await page.getByTestId('dialogue-panel').getByRole('button', { name: /voltar a um narrador/i }).click();
  await expect.poll(async () => {
    const r = await request.get(`${API_BASE}/api/scene/${sceneId}`, { headers });
    const { content } = await r.json();
    return [Boolean(content?.avatar2), content?.dialogue?.length ?? 0];
  }, { timeout: 30_000 }).toEqual([false, 0]);
});
