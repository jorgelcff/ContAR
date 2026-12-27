const { test, expect, registerUser } = require('./fixtures');
const { API_BASE } = require('./config');

// Making a character without leaving the scene, and changing it afterwards. The
// maker itself is in avatar-maker.spec.js; here is what reaches the story.
const ready = (page) => expect(page.getByTestId('avatar-maker')).toHaveAttribute('data-state', 'ready', { timeout: 60_000 });

test('a character is made in the editor, used, and changed in every scene of the story', async ({ page, request }) => {
  test.setTimeout(240_000);
  const user = await registerUser(request);
  const headers = { Authorization: `Bearer ${user.token}` };
  const get = async (path) => (await request.get(`${API_BASE}/api/${path}`, { headers })).json();
  const model = async (id) => (await get(`scene/${id}`)).content.avatar.modelUrl;
  const newScene = async (title) => (await (await request.post(`${API_BASE}/api/scene`, { headers, data: { metadata: { title }, content: { avatar: { modelUrl: '' } } } })).json()).sceneId;
  const [first, second] = [await newScene('Uma'), await newScene('Duas')];
  const { storyId } = await (await request.post(`${API_BASE}/api/story`, { headers, data: { metadata: { title: 'Recreio' }, scenes: [first, second].map((sceneId) => ({ sceneId })) } })).json();
  await page.addInitScript((token) => {
    localStorage.setItem('auth:token', token);
    localStorage.setItem('avaturn:onboarding:done', '1');
    localStorage.setItem('contar:tour-done', '1');
  }, user.token);
  await page.goto(`/editor?storyId=${storyId}&sceneId=${first}`);
  await page.locator('[data-tour="avatar-upload"]').click();
  await ready(page);
  const maker = page.getByTestId('avatar-maker');
  await maker.getByRole('textbox', { name: 'Nome do personagem' }).fill('Lia');
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/maker.png` });
  await maker.getByRole('button', { name: 'Salvar e usar na cena' }).click();
  await expect(maker).toBeHidden({ timeout: 60_000 });
  await expect.poll(() => model(first), { timeout: 20_000 }).toMatch(/\/uploads\/models\//);
  const made = await model(first);
  const [entry] = (await get('characters')).characters;
  expect(entry).toMatchObject({ name: 'Lia', source: 'maker', url: made });
  expect(entry.look.who).toBeTruthy();
  expect(entry.thumbUrl).toMatch(/\/uploads\/images\//);

  // The other scene uses it too, as a story made from one character does.
  const other = await get(`scene/${second}`);
  await request.post(`${API_BASE}/api/scene`, { headers, data: { sceneId: second, metadata: other.metadata, content: { ...other.content, avatar: { ...other.content.avatar, modelUrl: made } } } });

  await page.getByRole('button', { name: 'Ajustar este personagem' }).click();
  await ready(page);
  await expect(maker.getByRole('textbox', { name: 'Nome do personagem' })).toHaveValue('Lia');
  await maker.getByRole('group', { name: 'Idade' }).getByRole('button', { name: 'Criança' }).click();
  await ready(page);
  await expect(maker.getByRole('checkbox', { name: 'Trocar também nas outras cenas desta história' })).toBeChecked();
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/adjust.png` });
  await maker.getByRole('button', { name: 'Salvar mudanças' }).click();
  await expect(maker).toBeHidden({ timeout: 60_000 });
  await expect(page.getByText('Personagem trocado aqui e em mais 1 cena.')).toBeVisible();
  await expect.poll(() => model(first), { timeout: 20_000 }).not.toBe(made);
  expect(await model(second)).toBe(await model(first));
  const list = (await get('characters')).characters;
  expect(list.map((c) => [c.name, c.look?.age])).toEqual([['Lia', 'child']]);

  // From the list as well, with its picture.
  await page.getByRole('button', { name: 'Meus personagens' }).click();
  await expect(page.getByRole('button', { name: 'Ajustar Lia' })).toBeVisible();
  if (process.env.SHOTS) { await page.waitForTimeout(1500); await page.screenshot({ path: `${process.env.SHOTS}/mine.png` }); }
});

test('the maker fits a phone, over the scene, and closes without losing what was chosen', async ({ page, request }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 390, height: 844 });
  const user = await registerUser(request);
  await page.addInitScript((token) => {
    localStorage.setItem('auth:token', token);
    localStorage.setItem('contar:tour-done', '1');
  }, user.token);
  await page.goto('/editor');
  await page.locator('[data-tour-phone="tab-avatar"]').click();
  const open = page.locator('[data-tour="avatar-upload"]').filter({ visible: true });
  await open.click();
  await ready(page);
  const maker = page.getByTestId('avatar-maker');
  await maker.getByRole('group', { name: 'Idade' }).getByRole('button', { name: 'Criança' }).click();
  await ready(page);
  expect(await maker.evaluate((el) => el.parentElement.scrollWidth - el.parentElement.clientWidth)).toBeLessThanOrEqual(0);
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/maker-phone.png` });
  await page.getByRole('button', { name: 'Fechar' }).last().click();
  await expect(maker).toHaveCount(0);
  await open.click();
  await expect(maker.getByRole('group', { name: 'Idade' }).getByRole('button', { name: 'Criança' })).toHaveAttribute('aria-pressed', 'true');
});
