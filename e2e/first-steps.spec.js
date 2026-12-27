const { test, expect, registerUser } = require('./fixtures');
const { API_BASE } = require('./config');

// What someone new meets in the editor: a short tour in the order a story is
// made, and scenes that can be told apart before anyone names them.
async function signIn(page, request, { tour = false } = {}) {
  const user = await registerUser(request);
  await page.addInitScript(([token, done]) => {
    localStorage.setItem('auth:token', token);
    if (done) localStorage.setItem('contar:tour-done', '1'); else localStorage.removeItem('contar:tour-done');
  }, [user.token, !tour]);
  return { Authorization: `Bearer ${user.token}` };
}

for (const [name, size] of [['a computer', { width: 1280, height: 720 }], ['a phone', { width: 390, height: 844 }]]) {
  test(`the tour has five steps, each pointing at something, on ${name}`, async ({ page, request }) => {
    await page.setViewportSize(size);
    await signIn(page, request, { tour: true });
    await page.goto('/editor');
    const tour = page.getByRole('dialog', { name: 'Tour' });
    for (const [i, title] of ['Quem conta a história', 'O que ele fala', 'Uma cena para cada momento', 'Perguntas com respostas', 'Veja e compartilhe'].entries()) {
      await expect(tour.getByText(title, { exact: true })).toBeVisible({ timeout: 20_000 });
      await expect(page.locator('#tour-mask rect')).toHaveCount(2);
      await expect(tour).toBeInViewport({ ratio: 0.99 });
      if (process.env.SHOTS && (i === 0 || i === 3)) { await page.waitForTimeout(500); await page.screenshot({ path: `${process.env.SHOTS}/tour-${size.width}-${i}.png` }); }
      await tour.getByRole('button').last().click();
    }
    await expect(tour).toHaveCount(0);
  });
}

test('a scene without a name is known by how it begins, or by its number', async ({ page, request }) => {
  const headers = await signIn(page, request);
  const scene = async (title, text) => (await (await request.post(`${API_BASE}/api/scene`, { headers, data: { metadata: title === null ? {} : { title }, content: { narrative: { text, language: 'pt' } } } })).json()).sceneId;
  const ids = [await scene('Pátio', 'Oi'), await scene(null, 'Este é o Leo. É hora do recreio.'), await scene(null, '')];
  const { storyId } = await (await request.post(`${API_BASE}/api/story`, { headers, data: { metadata: { title: 'Recreio' }, scenes: ids.map((sceneId) => ({ sceneId })) } })).json();
  await page.goto(`/editor?storyId=${storyId}&sceneId=${ids[0]}`);
  const cards = page.locator('[data-scene-card]');
  await expect(cards.nth(0)).toContainText('1. Pátio', { timeout: 20_000 });
  await expect(cards.nth(1)).toContainText('2. Este é o Leo. É hora…');
  await expect(cards.nth(2)).toContainText('Cena 3');
  for (const id of ids) await expect(page.getByText(id.slice(0, 8))).toHaveCount(0);
});
