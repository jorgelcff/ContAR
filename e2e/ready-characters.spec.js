const { test, expect } = require('./fixtures');
const { gridGlb } = require('./glb');
const { API_BASE } = require('./config');

const headers = { 'Access-Control-Allow-Origin': '*' };

// A new scene opened on an empty stage: the way in was making an avatar.
test('a new scene has characters ready to pick, and keeps the one picked', async ({ authedPage: page }) => {
  test.setTimeout(90_000);
  await page.route('https://cdn.jsdelivr.net/**', (route) => (route.request().url().includes('.glb')
    ? route.fulfill({ headers, body: gridGlb(20), contentType: 'model/gltf-binary' })
    : route.fulfill({ status: 404, headers })));
  await page.goto('/editor');
  await page.locator('[data-tour="scene-canvas"]').waitFor({ timeout: 20_000 });
  const ready = page.getByTestId('ready-characters');
  await expect(ready.getByRole('button')).toHaveCount(18);
  const saved = page.waitForResponse((r) => r.request().method() === 'POST' && r.url() === `${API_BASE}/api/scene`, { timeout: 40_000 });
  await ready.getByRole('button', { name: 'Suéter vermelho' }).click();
  // Still there: trying the next one is one tap.
  await ready.getByRole('button', { name: 'Camiseta branca' }).click();
  await expect(ready.getByRole('button', { name: 'Camiseta branca' })).toHaveAttribute('aria-pressed', 'true');
  expect((await saved).request().postDataJSON().content.avatar.modelUrl).toMatch(/^http.*\/default_avatar\.glb$/);
});

test.describe('on a phone', () => {
  test.use({ viewport: { width: 360, height: 640 }, hasTouch: true });

  test('an empty stage says where to start, and the stage stays above the drawer', async ({ authedPage: page }) => {
    test.setTimeout(90_000);
    await page.goto('/editor');
    const stage = page.locator('[data-tour="scene-canvas"]');
    await stage.waitFor({ timeout: 20_000 });
    await page.getByRole('button', { name: 'Escolher personagem' }).click();
    const drawer = page.getByRole('button', { name: 'Fechar painel' });
    await page.getByTestId('ready-characters').last().getByRole('button', { name: 'Camiseta branca' }).click();
    const bottomOf = async (l) => { const b = await l.boundingBox(); return b.y + b.height; };
    await expect.poll(async () => (await drawer.boundingBox()).y - await bottomOf(stage)).toBeGreaterThanOrEqual(-6);
    expect((await stage.boundingBox()).height).toBeGreaterThan(150);

    // Nothing over the stage: the scene can be played with the drawer open.
    const play = await stage.getByRole('button').first().boundingBox();
    expect(await page.evaluate(([x, y]) => Boolean(document.elementFromPoint(x, y)?.closest('[data-tour="scene-canvas"]')), [play.x + 20, play.y + 20])).toBe(true);

    // Speech needs the room: that drawer goes back over a dimmed stage.
    await page.locator('nav').last().getByRole('button', { name: /fala/i }).click();
    await expect.poll(async () => (await stage.boundingBox()).height).toBeGreaterThan(300);
  });
});

test('both characters are chosen in one tab, which leads to their lines', async ({ authedPage: page }) => {
  test.setTimeout(60_000);
  await page.goto('/editor');
  await page.locator('[data-tour="scene-canvas"]').waitFor({ timeout: 20_000 });
  await page.getByTestId('ready-characters').getByRole('button', { name: 'Camiseta branca' }).click();
  await page.getByRole('radio', { name: '+ Personagem 2' }).click();
  await page.getByTestId('second-chooser').getByRole('button', { name: 'Camiseta branca' }).click();
  await page.getByRole('button', { name: 'Frente a frente' }).click();
  // Back and forth between the two keeps what was chosen.
  await page.getByRole('radio', { name: 'Personagem 1' }).click();
  await expect(page.getByTestId('second-setup')).toHaveCount(0);
  await page.getByRole('radio', { name: 'Personagem 2' }).click();
  await expect(page.getByRole('button', { name: 'Frente a frente' })).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: 'Escrever as falas' }).click();
  await expect(page.getByTestId('dialogue-panel').getByTestId('character-2')).toBeVisible();
  // And from the lines back to the character.
  await page.getByTestId('character-2').getByRole('button', { name: /modelo, pose e lugar/i }).click();
  await expect(page.getByTestId('second-setup')).toBeVisible();
});
