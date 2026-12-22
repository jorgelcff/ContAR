const { test, expect, registerUser } = require('./fixtures');
const { API_BASE } = require('./config');

// The editor autosaves every few seconds, so what it does when a save does not
// land decides whether the user loses work. The handling existed but nothing
// exercised it — these drive the two ways a save goes wrong.
test.describe('When a save does not land', () => {
  test('a failed autosave warns and keeps the text on screen', async ({ page, request }) => {
    test.setTimeout(60_000);
    const user = await registerUser(request);
    await page.addInitScript((token) => {
      localStorage.setItem('auth:token', token);
      localStorage.setItem('avaturn:onboarding:done', '1');
      localStorage.setItem('contar:tour-done', '1');
    }, user.token);

    await page.route('**/api/scene', async (route) => {
      if (route.request().method() === 'POST') {
        await route.fulfill({ status: 500, contentType: 'application/json', body: '{"error":"boom"}' });
        return;
      }
      await route.continue();
    });

    await page.goto('/editor');
    await page.locator('[data-tour="tab-cena"]').click();
    const title = page.getByPlaceholder('Minha Cena').first();
    await title.fill('Trabalho que não pode sumir');

    // Autosave is debounced a few seconds; the warning follows the failure.
    await expect(page.getByText(/não foi possível salvar|falha ao salvar|erro ao salvar/i).first())
      .toBeVisible({ timeout: 25_000 });

    // The edit is still in the editor — a failed save must not discard it.
    await expect(title).toHaveValue('Trabalho que não pode sumir');
  });

  test('a scene changed elsewhere is reported instead of being overwritten', async ({ page, request }) => {
    test.setTimeout(60_000);
    const user = await registerUser(request);
    await page.addInitScript((token) => {
      localStorage.setItem('auth:token', token);
      localStorage.setItem('avaturn:onboarding:done', '1');
      localStorage.setItem('contar:tour-done', '1');
    }, user.token);

    // Stand in for another tab having saved after this one loaded.
    await page.route('**/api/scene', async (route) => {
      if (route.request().method() === 'POST') {
        await route.fulfill({
          status: 409,
          contentType: 'application/json',
          body: JSON.stringify({ error: 'This scene was changed somewhere else' }),
        });
        return;
      }
      await route.continue();
    });

    await page.goto('/editor');
    await page.locator('[data-tour="tab-cena"]').click();
    await page.getByPlaceholder('Minha Cena').first().fill('Editando em duas abas');

    await expect(page.getByText(/outra aba|outro dispositivo/i).first())
      .toBeVisible({ timeout: 25_000 });
  });

  test('a story update refused for that reason says so, and offers to reload', async ({ page, request }) => {
    test.setTimeout(60_000);
    const user = await registerUser(request);
    await page.addInitScript((token) => {
      localStorage.setItem('auth:token', token);
      localStorage.setItem('avaturn:onboarding:done', '1');
      localStorage.setItem('contar:tour-done', '1');
    }, user.token);
    await page.route('**/api/scene', async (route) => {
      if (route.request().method() !== 'POST') return route.continue();
      return route.fulfill({ status: 409, contentType: 'application/json', body: '{"error":"changed"}' });
    });
    await page.goto('/editor');
    await page.locator('[data-tour="tab-cena"]').click();
    await page.getByPlaceholder('Minha Cena').first().fill('Duas abas');
    // Before the autosave, so the button is what meets the refusal.
    await page.getByRole('button', { name: 'Concluir cena e adicionar à história' }).first().click();
    const alert = page.getByRole('alert').filter({ hasText: 'outra aba' }).filter({ has: page.getByRole('button', { name: 'Recarregar' }) });
    await expect(alert).toBeVisible();
    await expect(page.getByText(/Confira a conexão/i)).toHaveCount(0);
    // Still there once the toasts have gone.
    await page.waitForTimeout(13_000);
    await expect(alert.getByRole('button', { name: 'Recarregar' })).toBeVisible();
  });

  test('a change made just before a reload is not lost', async ({ page, request }) => {
    test.setTimeout(60_000);
    const user = await registerUser(request);
    const headers = { Authorization: `Bearer ${user.token}` };
    const { sceneId } = await (await request.post(`${API_BASE}/api/scene`, {
      headers, data: { metadata: { title: 'Antes' }, content: { narrative: { text: 'Oi' } } },
    })).json();
    await page.addInitScript((token) => {
      localStorage.setItem('auth:token', token);
      localStorage.setItem('avaturn:onboarding:done', '1');
      localStorage.setItem('contar:tour-done', '1');
    }, user.token);
    await page.goto(`/editor?sceneId=${sceneId}`);
    await page.locator('[data-tour="tab-cena"]').click();
    const title = page.getByPlaceholder('Minha Cena').first();
    await expect(title).toHaveValue('Antes');
    await title.fill('Depois');
    // Well inside the five seconds the autosave waits.
    await page.waitForTimeout(500);
    await page.reload();
    const saved = async () => (await (await request.get(`${API_BASE}/api/scene/${sceneId}`, { headers })).json()).metadata.title;
    await expect.poll(saved, { timeout: 20_000 }).toBe('Depois');
    await page.locator('[data-tour="tab-cena"]').click();
    await expect(page.getByPlaceholder('Minha Cena').first()).toHaveValue('Depois');
  });

  test('a second tab on the same scene saves nothing on opening, and the first keeps saving', async ({ context, request }) => {
    test.setTimeout(90_000);
    const user = await registerUser(request);
    const headers = { Authorization: `Bearer ${user.token}` };
    const { sceneId } = await (await request.post(`${API_BASE}/api/scene`, {
      headers, data: { metadata: { title: 'Base' }, content: { narrative: { text: 'Oi' } } },
    })).json();
    await context.addInitScript((token) => {
      localStorage.setItem('auth:token', token);
      localStorage.setItem('avaturn:onboarding:done', '1');
      localStorage.setItem('contar:tour-done', '1');
    }, user.token);
    const title = (page) => page.getByPlaceholder(/Minha Cena|My Scene/).first();
    const open = async () => {
      const page = await context.newPage();
      await page.goto(`/editor?sceneId=${sceneId}`);
      await page.locator('[data-tour="tab-cena"]').click();
      await expect(title(page)).toHaveValue(/./);
      return page;
    };
    const first = await open();
    await title(first).fill('Uma aba editada');
    const saved = async () => (await (await request.get(`${API_BASE}/api/scene/${sceneId}`, { headers })).json());
    await expect.poll(async () => (await saved()).metadata.title, { timeout: 20_000 }).toBe('Uma aba editada');
    const before = (await saved()).updatedAt;

    const second = await open();
    const posts = [];
    second.on('request', (r) => { if (r.method() === 'POST' && r.url().endsWith('/api/scene')) posts.push(r.postData()); });
    // Past the autosave's five seconds, and past a reload of the page by React.
    await second.waitForTimeout(8000);
    expect(posts).toEqual([]);
    expect((await saved()).updatedAt).toBe(before);

    await title(first).fill('A primeira de novo');
    await expect.poll(async () => (await saved()).metadata.title, { timeout: 20_000 }).toBe('A primeira de novo');
    await expect(first.getByRole('button', { name: /Recarregar|Reload/ })).toHaveCount(0);
  });
});
