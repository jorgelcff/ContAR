const { test, expect, registerUser } = require('./fixtures');
const { API_BASE } = require('./config');
const { groupWithChild, mediator, passFor, recorded } = require('./mediation');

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
  test('can be begun with the phone on its side', async ({ page, request }) => {
    test.setTimeout(60_000);
    await page.setViewportSize({ width: 844, height: 390 });
    const { storyId } = await publishStory(request, [{ text: 'Primeira fala', advanceOn: 'time', durationSeconds: 60 }]);
    await page.goto(`/ar?mode=pseudo&storyId=${storyId}`);
    // The controls lay over this button.
    await page.getByRole('button', { name: /iniciar história/i }).click();
    await expect(page.getByText('Primeira fala', { exact: true })).toBeVisible({ timeout: 30_000 });
    await expect(page.getByRole('button', { name: /encerrar ar/i })).toBeVisible();
    // The words are under the character's face, not over it.
    expect((await page.getByText('Primeira fala', { exact: true }).boundingBox()).y).toBeGreaterThan(240);
    if (process.env.SHOTS) { await page.waitForTimeout(1500); await page.screenshot({ path: `${process.env.SHOTS}/ar-on-its-side.png` }); }
  });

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

  test('is recorded the same way as in the browser, in a mediated session', async ({ page, request }) => {
    test.setTimeout(90_000);
    const { storyId } = await publishStory(request, [{ text: 'Uma fala', advanceOn: 'time', durationSeconds: 3 }]);
    const user = await mediator(request);
    const child = await groupWithChild(request, user, [storyId]);
    const { code } = await passFor(request, user, child.path, storyId, 'ar');
    // A device with no account, from the QR code to the AR chooser of that story.
    await page.goto(`/m#${code}`);
    await expect(page).toHaveURL(new RegExp(`/ar\\?storyId=${storyId}$`));
    await page.getByRole('link', { name: 'Abrir AR Rápida' }).click();
    await expect(page.getByText('Sessão mediada: será registrada quando a história começar')).toBeVisible();
    await page.getByRole('button', { name: /iniciar história/i }).click();
    await expect(page.getByText('Sessão mediada · registrando')).toBeVisible({ timeout: 30_000 });
    const last = async () => (await recorded(request, user, child.path))[0];
    await expect.poll(async () => (await last())?.outcome, { timeout: 40_000 }).toBe('story_completed');
    expect((await last()).mode).toBe('ar');
  });
});
