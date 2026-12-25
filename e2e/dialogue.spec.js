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

function silentWav(seconds) {
  const rate = 8000;
  const samples = rate * seconds;
  const buf = Buffer.alloc(44 + samples * 2);
  buf.write('RIFF', 0);
  buf.writeUInt32LE(36 + samples * 2, 4);
  buf.write('WAVE', 8);
  buf.write('fmt ', 12);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(1, 22);
  buf.writeUInt32LE(rate, 24);
  buf.writeUInt32LE(rate * 2, 28);
  buf.writeUInt16LE(2, 32);
  buf.writeUInt16LE(16, 34);
  buf.write('data', 36);
  buf.writeUInt32LE(samples * 2, 40);
  return buf;
}

// Two lines, each with when its sounds are said: lips shut, then open.
const SPOKEN = [say(0, 'Pá.'), say(1, 'Vou.')];
SPOKEN[0].line.pt = { ...SPOKEN[0].line.pt, audioUrl: 'https://voices.example.com/0.wav', mouth: 'B100A100' };
SPOKEN[1].line.pt = { ...SPOKEN[1].line.pt, audioUrl: 'https://voices.example.com/1.wav', mouth: 'G100E100' };

/** Every sound the stage showed, in order, from now until `last`. */
async function soundsUntil(page, last) {
  const stage = page.locator('[data-characters]');
  await stage.evaluate((el) => {
    window.heard = [];
    new MutationObserver(() => { if (el.dataset.mouth) window.heard.push(el.dataset.mouth); })
      .observe(el, { attributes: true, attributeFilter: ['data-mouth'] });
  });
  return async () => {
    await expect.poll(() => page.evaluate(() => window.heard.at(-1)), { timeout: 40_000 }).toBe(last);
    return page.evaluate(() => window.heard);
  };
}

test.describe('A scene in dialogue', () => {
  // The mouth had only loudness to go by for the second character and in AR.
  for (const [where, path] of [['in the browser', (id) => `/story/${id}`], ['in quick AR', (id) => `/ar?mode=pseudo&storyId=${id}`]]) {
    test(`each mouth says its own line's sounds ${where}`, async ({ page, request }) => {
      test.setTimeout(90_000);
      const { storyId } = await dialogueStory(request, SPOKEN);
      await page.route('https://voices.example.com/**', (route) => route.fulfill({
        body: silentWav(2), contentType: 'audio/wav', headers: { 'access-control-allow-origin': '*' },
      }));
      await page.goto(path(storyId));
      const sounds = await soundsUntil(page, '1:E');
      await page.getByRole('button', { name: /começar|iniciar história/i }).first().click();
      expect(await sounds()).toEqual(['0:B', '0:A', '1:G', '1:E']);
    });
  }

  // Each recording is 2 s long and takes 1.5 s to arrive, as on a phone's
  // network: a line used to last 400 ms while its own was still on the way.
  test('with recordings that arrive late, no line is passed over', async ({ page, request }) => {
    test.setTimeout(90_000);
    const recorded = LINES.map(({ speaker, line }, n) => ({ speaker, line: { pt: { text: line.pt.text, audioUrl: `https://voices.example.com/${n}.wav` } } }));
    const { storyId } = await dialogueStory(request, recorded);
    await page.route('https://voices.example.com/**', async (route) => {
      await new Promise((done) => { setTimeout(done, 1500); });
      await route.fulfill({ body: silentWav(2), contentType: 'audio/wav', headers: { 'access-control-allow-origin': '*' } });
    });
    await page.goto(`/story/${storyId}`);
    await expect(page.locator('[data-characters]')).toHaveAttribute('data-characters', '2', { timeout: 30_000 });
    await page.getByRole('button', { name: /começar|iniciar|start/i }).first().click();
    const caption = page.getByTestId('narration-caption');
    const since = [];
    for (const { line } of recorded) {
      await expect(caption).toHaveText(line.pt.text, { timeout: 20_000 });
      since.push(Date.now());
    }
    const lasted = since.slice(1).map((at, i) => at - since[i]);
    for (const ms of lasted) expect(ms, `each line in ms: ${lasted}`).toBeGreaterThan(1900);
  });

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
