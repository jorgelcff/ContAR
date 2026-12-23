const { test, expect, registerUser } = require('./fixtures');
const { API_BASE } = require('./config');

// Quick AR on a computer with a pretend camera: the same player as the browser
// viewer, behind different controls.
test.use({
  permissions: ['camera'],
  launchOptions: { args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] },
});

async function publishStory(request, scenes) {
  const user = await registerUser(request);
  const headers = { Authorization: `Bearer ${user.token}` };
  const entries = [];
  for (const [order, { text, ...entry }] of scenes.entries()) {
    const res = await request.post(`${API_BASE}/api/scene`, {
      headers,
      data: {
        metadata: { title: `Cena ${order + 1}` },
        content: { avatar: { modelUrl: '/default_model.glb' }, narrative: { text, language: 'pt', displayMode: 'subtitle' } },
      },
    });
    entries.push({ sceneId: (await res.json()).sceneId, order, ...entry });
  }
  const story = await request.post(`${API_BASE}/api/story`, {
    headers, data: { metadata: { title: 'História em AR' }, scenes: entries },
  });
  const { storyId } = await story.json();
  await request.put(`${API_BASE}/api/story/${storyId}/publish`, { headers, data: { isPublic: true } });
  return { storyId, headers, token: user.token };
}

test.describe('A story in quick AR', () => {
  test('moves on by itself, and a pause holds it', async ({ page, request }) => {
    test.setTimeout(90_000);
    const { storyId } = await publishStory(request, [
      { text: 'Primeira fala', advanceOn: 'time', durationSeconds: 6 },
      { text: 'Segunda fala', advanceOn: 'time', durationSeconds: 60 },
    ]);
    await page.goto(`/ar?mode=pseudo&storyId=${storyId}`);
    await page.getByRole('button', { name: /iniciar história/i }).click();
    const caption = (text) => page.getByText(text, { exact: true });
    await expect(caption('Primeira fala')).toBeVisible({ timeout: 30_000 });

    // Longer than the scene's own six seconds: a paused scene used to go on.
    await page.getByRole('button', { name: /^pausar$/i }).click();
    await page.waitForTimeout(8000);
    await expect(caption('Primeira fala')).toBeVisible();

    await page.getByRole('button', { name: /^tocar$/i }).click();
    await expect(caption('Segunda fala')).toBeVisible({ timeout: 15_000 });
    await page.getByRole('button', { name: /voltar à cena anterior/i }).click();
    await expect(caption('Primeira fala')).toBeVisible();
  });

  test('is recorded the same way as in the browser, when a guardian agreed', async ({ page, request }) => {
    test.setTimeout(90_000);
    const { storyId, headers, token } = await publishStory(request, [{ text: 'Uma fala', advanceOn: 'time', durationSeconds: 3 }]);
    await page.addInitScript((t) => localStorage.setItem('auth:token', t), token);
    await request.post(`${API_BASE}/api/consents`, {
      headers,
      data: {
        guardianName: 'Maria', relationship: 'mother', conductor: 'Ana', contact: 'ana@example.com', method: 'screen', language: 'pt',
        termVersion: '1.1', acceptsRecording: true, acceptsHealthData: true, guardianChecked: true, childAssent: 'yes',
      },
    });
    await page.goto(`/stories/${storyId}/sessions`);
    await page.getByRole('button', { name: 'Iniciar em RA' }).click();
    await expect(page.getByText(/Será registrado como/)).toBeVisible();
    await page.getByRole('button', { name: /iniciar história/i }).click();
    await expect(page.getByText(/^Registrando/)).toBeVisible({ timeout: 30_000 });
    const recorded = async () => (await (await request.get(`${API_BASE}/api/sessions?storyId=${storyId}`, { headers })).json()).sessions[0];
    await expect.poll(async () => (await recorded())?.outcome, { timeout: 40_000 }).toBe('story_completed');
    expect((await recorded()).mode).toBe('ar');
  });
});
