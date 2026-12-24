const { test, expect, registerUser } = require('./fixtures');
const { API_BASE, APP_BASE } = require('./config');

// A scene told by two characters in turns (docs/historias-interativas.md,
// section 5). The canvas says how many stand on stage and who has the floor in
// data-characters / data-focus; the words are read from the caption.

// Quick AR needs a camera: a pretend one, as in ar-player.spec.js.
test.use({
  permissions: ['camera'],
  launchOptions: { args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] },
});

const MODEL = `${APP_BASE}/default_model.glb`;
const say = (speaker, text) => ({ speaker, line: { pt: { text, audioUrl: '' } } });

async function dialogueStory(request, lines, { second = true } = {}) {
  const user = await registerUser(request);
  const headers = { Authorization: `Bearer ${user.token}` };
  const scene = await request.post(`${API_BASE}/api/scene`, {
    headers,
    data: {
      metadata: { title: 'Conversa' },
      content: {
        avatar: { modelUrl: '/default_model.glb', transform: { position: [-0.4, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1] } },
        ...(second ? { avatar2: { modelUrl: MODEL, posePreset: 'idle', transform: { position: [0.4, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1] } } } : {}),
        narrative: { text: 'Uma cena em diálogo', language: 'pt', displayMode: 'subtitle' },
        dialogue: lines,
      },
    },
  });
  expect(scene.ok(), await scene.text()).toBeTruthy();
  const { sceneId } = await scene.json();
  const story = await request.post(`${API_BASE}/api/story`, {
    headers, data: { metadata: { title: 'Conversa' }, scenes: [{ sceneId, order: 0, advanceOn: 'narration', durationSeconds: 5 }] },
  });
  const { storyId } = await story.json();
  await request.put(`${API_BASE}/api/story/${storyId}/publish`, { headers, data: { isPublic: true } });
  return { storyId, token: user.token };
}

const LINES = [say(0, 'Oi, eu sou a primeira.'), say(1, 'E eu respondo em seguida.'), say(0, 'Então terminamos juntos.')];

test.describe('A scene in dialogue', () => {
  test('in the browser: two on stage, the lines in turns, a pause holds the turn', async ({ page, request }) => {
    test.setTimeout(90_000);
    const { storyId } = await dialogueStory(request, LINES);
    await page.goto(`/story/${storyId}`);
    const stage = page.locator('[data-characters]');
    await expect(stage).toHaveAttribute('data-characters', '2', { timeout: 30_000 });
    await page.getByRole('button', { name: /começar|iniciar|start/i }).first().click();

    const caption = page.getByTestId('narration-caption');
    await expect(caption).toHaveText(LINES[0].line.pt.text, { timeout: 20_000 });
    await expect(stage).toHaveAttribute('data-focus', '0');
    await expect(caption).toHaveText(LINES[1].line.pt.text, { timeout: 15_000 });
    await expect(stage).toHaveAttribute('data-focus', '1');

    // Paused, the second keeps the floor and the line stays.
    await page.getByRole('button', { name: /^pausar$/i }).first().click();
    await page.waitForTimeout(6000);
    await expect(caption).toHaveText(LINES[1].line.pt.text);
    await expect(stage).toHaveAttribute('data-focus', '1');

    await page.getByRole('button', { name: /^tocar$/i }).first().click();
    await expect(caption).toHaveText(LINES[2].line.pt.text, { timeout: 15_000 });
    await expect(stage).toHaveAttribute('data-focus', '0');
  });

  test('with dialogue off on the server, one character says every line', async ({ page, request }) => {
    test.setTimeout(90_000);
    const { storyId } = await dialogueStory(request, LINES);
    await page.route('**/api/config', (r) => r.fulfill({ json: { dialogue: false } }));
    await page.goto(`/story/${storyId}`);
    const stage = page.locator('[data-characters]');
    await page.getByRole('button', { name: /começar|iniciar|start/i }).first().click();
    const caption = page.getByTestId('narration-caption');
    await expect(caption).toHaveText(LINES[0].line.pt.text, { timeout: 20_000 });
    await expect(caption).toHaveText(LINES[1].line.pt.text, { timeout: 15_000 });
    await expect(stage).toHaveAttribute('data-characters', '1');
    // The second character's line, said by the first.
    await expect(stage).toHaveAttribute('data-focus', '0');
  });

  test('in the AR page on a device without WebXR: the 3D view keeps the second beside the first', async ({ page, request }) => {
    test.setTimeout(90_000);
    const { storyId } = await dialogueStory(request, LINES);
    await page.goto(`/ar?mode=surface&storyId=${storyId}`);
    const stage = page.locator('[data-characters]');
    await expect(stage).toHaveAttribute('data-characters', '2', { timeout: 30_000 });
    await page.getByRole('button', { name: /iniciar história/i }).click();
    await expect(stage).toHaveAttribute('data-focus', '0', { timeout: 20_000 });
    await expect(stage).toHaveAttribute('data-focus', '1', { timeout: 20_000 });
  });

  test.describe('in quick AR', () => {
    test('the same turns, with both characters in front of the camera', async ({ page, request }) => {
      test.setTimeout(90_000);
      const { storyId } = await dialogueStory(request, LINES);
      await page.goto(`/ar?mode=pseudo&storyId=${storyId}`);
      await page.getByRole('button', { name: /iniciar história/i }).click();
      const caption = (text) => page.getByText(text, { exact: true });
      const stage = page.locator('[data-characters]');
      await expect(caption(LINES[0].line.pt.text)).toBeVisible({ timeout: 30_000 });
      await expect(stage).toHaveAttribute('data-characters', '2');
      await expect(stage).toHaveAttribute('data-focus', '0');
      await expect(caption(LINES[1].line.pt.text)).toBeVisible({ timeout: 15_000 });
      await expect(stage).toHaveAttribute('data-focus', '1');
    });
  });
});
