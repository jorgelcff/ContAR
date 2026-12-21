const { test, expect, registerUser } = require('./fixtures');
const { API_BASE } = require('./config');

// The bubble floats above the narrator's head, which on a phone is right where
// the scene pictures are: the pictures were drawn over the words.
const LONG = 'Hoje vamos à praia. Primeiro a gente passa protetor, depois pega o balde e a pá, e só então entra na água.';

for (const [name, viewport, text] of [
  ['phone', { width: 375, height: 812 }, 'Hoje vamos à praia.'],
  ['phone, long line', { width: 375, height: 812 }, LONG],
  ['small phone', { width: 320, height: 568 }, LONG],
  ['laptop', { width: 1280, height: 720 }, LONG],
]) {
  test(`the scene pictures never cover the speech bubble (${name})`, async ({ page, request }) => {
    test.setTimeout(60_000);
    const { token } = await registerUser(request);
    const headers = { Authorization: `Bearer ${token}` };
    const scenes = [];
    for (let order = 0; order < 3; order += 1) {
      const res = await request.post(`${API_BASE}/api/scene`, {
        headers,
        data: { content: { avatar: { modelUrl: '/default_model.glb', posePreset: 'speaker' }, narrative: { text, language: 'pt', displayMode: 'bubble' } } },
      });
      scenes.push({ sceneId: (await res.json()).sceneId, order, durationSeconds: 60, advanceOn: 'time' });
    }
    const story = await request.post(`${API_BASE}/api/story`, { headers, data: { metadata: { title: 'A praia' }, scenes } });
    const { storyId } = await story.json();
    await request.put(`${API_BASE}/api/story/${storyId}/publish`, { headers, data: { isPublic: true } });

    await page.setViewportSize(viewport);
    await page.goto(`/story/${storyId}`);
    await page.getByRole('button', { name: 'Começar', exact: true }).click();
    const bubble = page.getByTestId('narration-bubble');
    await expect(bubble).toBeVisible({ timeout: 30_000 });
    const gap = async () => {
      const steps = await page.locator('.passos-palco').boundingBox();
      const box = await bubble.boundingBox();
      return box.y - (steps.y + steps.height);
    };
    await expect.poll(gap, { timeout: 15_000 }).toBeGreaterThanOrEqual(0);
    // Readable, not squeezed to a sliver.
    expect((await bubble.boundingBox()).height).toBeGreaterThanOrEqual(34);
    // This line fits whole; a longer one scrolls.
    if (viewport.width >= 375) expect(await bubble.evaluate((el) => el.scrollHeight - el.clientHeight)).toBeLessThanOrEqual(1);
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/${name.replace(/\W+/g, '-')}.png` });
  });
}
