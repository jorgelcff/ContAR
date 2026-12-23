const { test, expect, registerUser } = require('./fixtures');
const { API_BASE } = require('./config');

// The full-screen toggle is offered only below md (768 px). A phone in full
// screen that is turned on its side becomes wider than that, and the button
// used to vanish with it: no way out, and no controls.
test('full screen can be left after turning the phone on its side', async ({ page, request }) => {
  test.setTimeout(60_000);
  const user = await registerUser(request);
  const auth = { Authorization: `Bearer ${user.token}` };
  const scene = await request.post(`${API_BASE}/api/scene`, {
    headers: auth,
    data: { metadata: { title: 'Cena' }, content: { avatar: { modelUrl: 'http://127.0.0.1:1/a.glb' }, narrative: { text: 'Uma fala', language: 'pt' } } },
  });
  const { sceneId } = await scene.json();
  const story = await request.post(`${API_BASE}/api/story`, {
    headers: auth,
    data: { metadata: { title: 'Deitado' }, scenes: [{ sceneId, order: 0, durationSeconds: 60, advanceOn: 'time' }] },
  });
  const { storyId } = await story.json();
  await request.put(`${API_BASE}/api/story/${storyId}/publish`, { headers: auth, data: { isPublic: true } });

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`/story/${storyId}`);
  await page.getByRole('button', { name: /iniciar|começar/i }).first().click();
  await page.getByRole('button', { name: 'Tela cheia', exact: true }).click();
  const leave = page.getByRole('button', { name: 'Sair da tela cheia' });
  await expect(leave).toBeVisible();

  await page.setViewportSize({ width: 844, height: 390 });
  await expect(leave).toBeVisible();
  await leave.click();
  await expect(leave).toBeHidden();
  // Out of full screen: the story's own bar, with its controls, is back.
  await expect(page.getByText('Deitado', { exact: true }).first()).toBeVisible();
  await expect(page.getByRole('button', { name: /^(pausar|reproduzir|tocar|play|pause)$/i }).filter({ visible: true }).first()).toBeVisible();
});
