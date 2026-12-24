const fs = require('fs');
const path = require('path');
const { test, expect, registerUser } = require('./fixtures');
const { API_BASE } = require('./config');

// What a visitor sees in quick AR while a character is on its way, and when it
// never arrives. Each scene has its own address, so each can be held or failed.
test.use({
  permissions: ['camera'],
  launchOptions: { args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] },
});

const MODEL = fs.readFileSync(path.join(__dirname, '../frontend/public/default_model.glb'));
const address = (name) => `https://models.example.com/${name}.glb`;

async function publish(request, names) {
  const user = await registerUser(request);
  const headers = { Authorization: `Bearer ${user.token}` };
  const scenes = [];
  for (const [order, name] of names.entries()) {
    const res = await request.post(`${API_BASE}/api/scene`, {
      headers,
      data: {
        metadata: { title: name },
        content: { avatar: { modelUrl: address(name) }, narrative: { text: `Fala ${name}`, language: 'pt', displayMode: 'subtitle' } },
      },
    });
    scenes.push({ sceneId: (await res.json()).sceneId, order, advanceOn: 'time', durationSeconds: 4 });
  }
  const story = await request.post(`${API_BASE}/api/story`, { headers, data: { metadata: { title: 'Espera' }, scenes } });
  const { storyId } = await story.json();
  await request.put(`${API_BASE}/api/story/${storyId}/publish`, { headers, data: { isPublic: true } });
  return storyId;
}

/** Serves each model as `how[name]` says: 'ok', 'fail', or a promise to wait for. */
async function serve(page, how) {
  const asked = [];
  await page.route('https://models.example.com/**', async (route) => {
    const name = path.basename(new URL(route.request().url()).pathname, '.glb');
    asked.push(name);
    await how[name];
    if (how[name] === 'fail') return route.abort();
    return route.fulfill({ body: MODEL, contentType: 'model/gltf-binary', headers: { 'access-control-allow-origin': '*' } });
  });
  return asked;
}

const gate = () => { let open; const wait = new Promise((r) => { open = r; }); return { wait, open }; };
const start = (page) => page.getByRole('button', { name: /iniciar história/i });
const notice = (page) => page.getByTestId('ar-load');

test('the start waits for the first character, and the next one comes down meanwhile', async ({ page, request }) => {
  test.setTimeout(90_000);
  const storyId = await publish(request, ['um', 'dois']);
  const first = gate();
  const second = gate();
  const asked = await serve(page, { um: first.wait, dois: second.wait });
  await page.goto(`/ar?mode=pseudo&storyId=${storyId}`);
  await expect(notice(page)).toContainText('Carregando personagem');
  await expect(start(page)).toBeDisabled();
  expect(asked).not.toContain('dois');

  first.open();
  await expect(start(page)).toBeEnabled({ timeout: 20_000 });
  await expect(notice(page)).toHaveCount(0);
  await start(page).click();
  await expect(page.getByText('Fala um', { exact: true })).toBeVisible({ timeout: 30_000 });
  await expect.poll(() => asked.includes('dois')).toBe(true);

  // Late for its scene: said over the camera, and the line waits for it.
  await expect(notice(page)).toContainText('Carregando personagem', { timeout: 20_000 });
  second.open();
  await expect(notice(page)).toHaveCount(0, { timeout: 20_000 });
  await expect(page.getByText('Fala dois', { exact: true })).toBeVisible();
});

test('a character that fails can be asked for again, without leaving', async ({ page, request }) => {
  test.setTimeout(90_000);
  const storyId = await publish(request, ['um']);
  const how = { um: 'fail' };
  await serve(page, how);
  await page.goto(`/ar?mode=pseudo&storyId=${storyId}`);
  await expect(notice(page)).toContainText('Não foi possível carregar', { timeout: 20_000 });
  // The story can still be heard without it.
  await expect(start(page)).toBeEnabled();
  how.um = 'ok';
  await notice(page).getByRole('button', { name: 'Tentar de novo' }).click();
  await expect(notice(page)).toHaveCount(0, { timeout: 20_000 });
  await start(page).click();
  await expect(page.getByText('Fala um', { exact: true })).toBeVisible({ timeout: 30_000 });
});

test('a long wait says the network may be slow', async ({ page, request }) => {
  test.setTimeout(60_000);
  const storyId = await publish(request, ['um']);
  const first = gate();
  await serve(page, { um: first.wait });
  await page.goto(`/ar?mode=pseudo&storyId=${storyId}`);
  await expect(notice(page)).toContainText('A internet pode estar lenta', { timeout: 25_000 });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({ path: '/tmp/ar-wait.png' });
  first.open();
  await expect(start(page)).toBeEnabled({ timeout: 20_000 });
});
