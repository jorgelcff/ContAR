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

  const panel = page.getByTestId('dialogue-panel');
  await panel.getByRole('button', { name: /adicionar segundo personagem/i }).click();
  await panel.getByRole('button', { name: /personagem padrão/i }).click();
  await panel.getByRole('button', { name: /fala do personagem 1/i }).click();
  await panel.getByRole('button', { name: /fala do personagem 2/i }).click();
  const lines = panel.getByTestId('dialogue-line');
  await expect(lines).toHaveCount(2);
  await lines.nth(0).locator('textarea').fill('Eu começo.');
  await lines.nth(1).locator('textarea').fill('E eu respondo.');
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

  // Reopened, the lines are there, and the second one stands in the preview.
  await page.evaluate(() => localStorage.removeItem('contar:scene-store'));
  await page.reload();
  await page.locator('[data-tour="tab-fala"]').click();
  await dismissTourIfShown(page);
  await expect(page.getByTestId('dialogue-line')).toHaveCount(2);
  await expect(page.getByTestId('dialogue-line').nth(1).locator('textarea')).toHaveValue('E eu respondo.');
  await expect(page.locator('[data-characters]').first()).toHaveAttribute('data-characters', '2', { timeout: 30_000 });

  // Taking the dialogue away leaves a scene of one narrator.
  page.once('dialog', (d) => d.accept());
  await page.getByTestId('dialogue-panel').getByRole('button', { name: /tirar o diálogo/i }).click();
  await expect.poll(async () => {
    const r = await request.get(`${API_BASE}/api/scene/${sceneId}`, { headers });
    const { content } = await r.json();
    return [Boolean(content?.avatar2), content?.dialogue?.length ?? 0];
  }, { timeout: 30_000 }).toEqual([false, 0]);
});
