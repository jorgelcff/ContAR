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

  test('a second tab on the same scene saves nothing, says where it is open, and takes it over', async ({ context, request }) => {
    test.setTimeout(120_000);
    const user = await registerUser(request);
    const headers = { Authorization: `Bearer ${user.token}` };
    const { sceneId } = await (await request.post(`${API_BASE}/api/scene`, {
      headers, data: { metadata: { title: 'Base' }, content: { narrative: { text: 'Oi' } } },
    })).json();
    await context.addInitScript((token) => {
      localStorage.setItem('auth:token', token);
      localStorage.setItem('avaturn:onboarding:done', '1');
      localStorage.setItem('contar:tour-done', '1');
      localStorage.setItem('contar:language', 'pt');
    }, user.token);
    const title = (page) => page.getByPlaceholder('Minha Cena').first();
    const notice = (page) => page.getByRole('alertdialog', { name: 'Esta cena está aberta em outro lugar' });
    const saved = async () => (await (await request.get(`${API_BASE}/api/scene/${sceneId}`, { headers })).json());
    const open = async () => {
      const page = await context.newPage();
      const posts = [];
      page.on('request', (r) => { if (r.method() === 'POST' && r.url().endsWith('/api/scene')) posts.push(r.postData()); });
      await page.goto(`/editor?sceneId=${sceneId}`);
      return { page, posts };
    };

    const first = await open();
    await first.page.locator('[data-tour="tab-cena"]').click();
    await title(first.page).fill('Uma aba editada');
    await expect.poll(async () => (await saved()).metadata.title, { timeout: 20_000 }).toBe('Uma aba editada');
    const before = (await saved()).updatedAt;

    const second = await open();
    await expect(notice(second.page)).toBeVisible({ timeout: 15_000 });
    await expect(notice(first.page)).toHaveCount(0);
    // Past the autosave's five seconds, and past a remount by React.
    await second.page.waitForTimeout(7000);
    expect(second.posts).toEqual([]);
    expect((await saved()).updatedAt).toBe(before);

    const tookOver = second.page.waitForResponse(async (r) => r.url().endsWith('/editing')
      && r.request().method() === 'POST' && (await r.json().catch(() => ({}))).holder === true);
    await notice(second.page).getByRole('button', { name: 'Editar aqui' }).click();
    await tookOver;
    await expect(notice(second.page)).toHaveCount(0);
    // Told at once, not on its next renewal ten seconds on.
    await expect(notice(first.page)).toBeVisible({ timeout: 2000 });
    await second.page.locator('[data-tour="tab-cena"]').click();
    await expect(title(second.page)).toHaveValue('Uma aba editada');
    await title(second.page).fill('Agora na segunda');
    await expect.poll(async () => (await saved()).metadata.title, { timeout: 20_000 }).toBe('Agora na segunda');
    await expect(second.page.getByRole('alert').filter({ hasText: /outra aba|outro dispositivo/i })).toHaveCount(0);
  });

  test('a tab that lost the scene cannot write its older copy over it', async ({ page, request }) => {
    test.setTimeout(60_000);
    const user = await registerUser(request);
    const headers = { Authorization: `Bearer ${user.token}` };
    const { sceneId } = await (await request.post(`${API_BASE}/api/scene`, {
      headers, data: { metadata: { title: 'Base' }, content: { narrative: { text: 'Oi' } } },
    })).json();
    await page.addInitScript((token) => {
      localStorage.setItem('auth:token', token);
      localStorage.setItem('avaturn:onboarding:done', '1');
      localStorage.setItem('contar:tour-done', '1');
      localStorage.setItem('contar:language', 'pt');
    }, user.token);
    await page.goto(`/editor?sceneId=${sceneId}`);
    await page.locator('[data-tour="tab-cena"]').click();
    await expect(page.getByPlaceholder('Minha Cena').first()).toHaveValue('Base');
    // Another device takes over: no browser message reaches this tab, only the server knows.
    await expect.poll(async () => (await request.post(`${API_BASE}/api/scene/${sceneId}/editing`, {
      headers, data: { editorId: 'outro-aparelho', takeOver: true },
    })).status()).toBe(200);
    await page.getByPlaceholder('Minha Cena').first().fill('Cópia velha');
    await expect(page.getByRole('alertdialog', { name: 'Esta cena está aberta em outro lugar' })).toBeVisible({ timeout: 20_000 });
    const saved = (await (await request.get(`${API_BASE}/api/scene/${sceneId}`, { headers })).json()).metadata.title;
    expect(saved).toBe('Base');
  });
});
