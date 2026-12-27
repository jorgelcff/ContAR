const { test, expect, registerUser } = require('./fixtures');
const { API_BASE } = require('./config');

// The place a scene happens in and the things on its stage: chosen in the
// editor, saved, and there for who watches (frontend/src/utils/stageSet.js).
const shot = async (page, name) => { if (process.env.SHOTS) { await page.waitForTimeout(2500); await page.screenshot({ path: `${process.env.SHOTS}/${name}.png` }); } };

test('a place and things are chosen, moved, saved, and the visitor can hide the place', async ({ page, request }) => {
  test.setTimeout(240_000);
  const user = await registerUser(request);
  const headers = { Authorization: `Bearer ${user.token}` };
  const saved = async (id) => (await (await request.get(`${API_BASE}/api/scene/${id}`, { headers })).json()).content;
  const { sceneId } = await (await request.post(`${API_BASE}/api/scene`, { headers, data: { metadata: { title: 'Recreio' }, content: { avatar: { modelUrl: '/default_avatar.glb' }, narrative: { text: 'Oi! Vamos brincar? Eu trouxe uma bola e um lanche. A gente pode dividir o lanche, depois jogar bola, e no fim guardar tudo na mochila antes de voltar para a sala.', language: 'pt', displayMode: 'subtitle' } } } })).json();
  const { storyId } = await (await request.post(`${API_BASE}/api/story`, { headers, data: { metadata: { title: 'Recreio', isPublic: true }, scenes: [{ sceneId }] } })).json();
  await page.addInitScript((token) => {
    localStorage.setItem('auth:token', token);
    localStorage.setItem('contar:tour-done', '1');
  }, user.token);
  await page.goto(`/editor?storyId=${storyId}&sceneId=${sceneId}`);
  await page.getByRole('button', { name: 'Cena', exact: true }).filter({ visible: true }).first().click();
  const places = page.getByRole('group', { name: 'Onde acontece' }).filter({ visible: true });
  await expect(places.getByRole('button', { name: 'Sem cenário' })).toHaveAttribute('aria-pressed', 'true');
  // A scene nobody gave a place to is stored as it always was.
  expect(await saved(sceneId)).not.toHaveProperty('place');

  const things = page.getByRole('group', { name: 'Objetos na cena' }).filter({ visible: true });
  for (const [id, name] of [['classroom', 'Sala de aula'], ['cafeteria', 'Refeitório'], ['home', 'Sala de casa'], ['clinic', 'Consultório'], ['playground', 'Parquinho']]) {
    await places.getByRole('button', { name }).click();
    await expect(places.getByRole('button', { name })).toHaveAttribute('aria-pressed', 'true');
    await shot(page, `editor-${id}`);
  }
  await things.getByRole('button', { name: 'Colocar: Mesa' }).click();
  await things.getByRole('button', { name: 'Colocar: Lanche' }).click();
  await things.getByRole('button', { name: 'Colocar: Bola' }).click();
  await expect(things.getByRole('button', { name: 'Colocar: Planta' })).toBeDisabled();
  const ball = things.getByRole('group', { name: 'Bola' });
  await ball.getByRole('button', { name: 'À direita' }).click();
  await expect.poll(async () => (await saved(sceneId)).props, { timeout: 20_000 }).toEqual([
    { id: 'table', x: -0.75, z: 0.15 }, { id: 'lunch', x: -0.75, z: 0.15 }, { id: 'ball', x: 0.75, z: 0.15 },
  ]);
  expect((await saved(sceneId)).place).toBe('playground');
  await shot(page, 'editor');

  await page.reload();
  await page.getByRole('button', { name: 'Cena', exact: true }).filter({ visible: true }).first().click();
  await expect(places.getByRole('button', { name: 'Parquinho' })).toHaveAttribute('aria-pressed', 'true');
  await expect(ball).toBeVisible();

  for (const [name, size] of [['wide', { width: 1280, height: 800 }], ['phone', { width: 390, height: 844 }]]) {
    await page.setViewportSize(size);
    await page.goto(`/story/${storyId}`);
    await expect(page.getByRole('button', { name: /Começar|Ouvir/ }).first()).toBeEnabled({ timeout: 60_000 });
    await shot(page, `${name}-title`);
    await page.getByRole('button', { name: /Começar|Ouvir/ }).first().click();
    await expect(page.locator('[data-place]')).toHaveAttribute('data-place', 'playground');
    await shot(page, `${name}-playing`);
  }
  await page.getByRole('button', { name: 'Ajustes para assistir' }).click();
  await page.getByRole('switch', { name: 'Fundo simples' }).click();
  await expect(page.getByRole('switch', { name: 'Fundo simples' })).toBeChecked();
  await page.keyboard.press('Escape');
  await expect(page.locator('[data-place]')).toHaveAttribute('data-place', '');
  await shot(page, 'phone-plain');
});

test('on a phone the stage stays in view while its place is chosen', async ({ page, request }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 390, height: 844 });
  const user = await registerUser(request);
  await page.addInitScript((token) => {
    localStorage.setItem('auth:token', token);
    localStorage.setItem('contar:tour-done', '1');
  }, user.token);
  await page.goto('/editor');
  await page.locator('[data-tour-phone="tab-cena"]').click();
  const places = page.getByRole('group', { name: 'Onde acontece' }).filter({ visible: true });
  await places.getByRole('button', { name: 'Sala de casa' }).click();
  const canvas = await page.locator('[data-tour="scene-canvas"]').boundingBox();
  // The choice itself: the top of its group may be scrolled away.
  const panel = await places.getByRole('button', { name: 'Sala de casa' }).boundingBox();
  expect(canvas.y + canvas.height).toBeLessThanOrEqual(panel.y);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await shot(page, 'phone-editor');
});
