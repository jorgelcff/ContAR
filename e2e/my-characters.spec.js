const { test, expect } = require('./fixtures');
const { gridGlb } = require('./glb');
const { API_BASE } = require('./config');

const CDN = 'https://cdn.jsdelivr.net/gh/c-frame/valid-avatars-glb';
const headers = { 'Access-Control-Allow-Origin': '*' };

/** The editor, ready, with everything outside this machine answered here. */
async function openEditor(page) {
  await page.goto('/editor');
  await page.locator('[data-tour="scene-canvas"]').waitFor({ timeout: 20000 });
}
const mine = (page) => page.getByRole('button', { name: 'Meus personagens' });
/** What the open scene will be saved with. */
const linkField = async (page) => {
  const field = page.getByPlaceholder(/url do avatar/i);
  if (!(await field.isVisible().catch(() => false))) await page.getByText('Mais opções').first().click();
  return field;
};

test.describe('My characters', () => {
  test('an uploaded file is compressed, kept, and can be used again without uploading', async ({ authedPage: page }) => {
    test.setTimeout(90_000);
    const file = gridGlb();
    let sent = 0;
    let uploads = 0;
    page.on('request', (r) => {
      if (r.method() === 'POST' && r.url().endsWith('/api/media/model')) uploads += 1;
    });
    page.on('response', async (r) => {
      if (r.request().method() === 'POST' && r.url().endsWith('/api/media/model')) sent = (await r.json()).size;
    });
    await openEditor(page);
    await page.locator('input[type="file"][accept^=".glb"]').setInputFiles({ name: 'Lia.glb', mimeType: 'model/gltf-binary', buffer: file });
    await expect.poll(() => sent, { timeout: 30000 }).toBeGreaterThan(0);
    expect(sent).toBeLessThan(file.length / 2);

    await mine(page).click();
    const dialog = page.getByText('Lia', { exact: true });
    await expect(dialog).toBeVisible();
    await dialog.click();
    await expect(await linkField(page)).toHaveValue(/\/uploads\/models\//);
    expect(uploads).toBe(1);

    // Off the list, and off it for good.
    await mine(page).click();
    page.once('dialog', (d) => d.accept());
    await page.getByRole('button', { name: 'Tirar Lia da lista' }).click();
    await expect(page.getByText(/ainda não há nada aqui/i)).toBeVisible();
  });

  test('the second character of a dialogue is compressed, kept, and picked from the same list', async ({ authedPage: page }) => {
    test.setTimeout(90_000);
    const file = gridGlb();
    let sent = 0;
    page.on('response', async (r) => {
      if (r.request().method() === 'POST' && r.url().endsWith('/api/media/model')) sent = (await r.json()).size;
    });
    await openEditor(page);
    await page.locator('[data-tour="tab-fala"]').click();
    await page.getByRole('radio', { name: /^diálogo$/i }).click();
    const panel = page.getByTestId('dialogue-panel');
    await panel.getByRole('button', { name: /adicionar o personagem 2/i }).click();
    const setup = page.getByTestId('second-setup');
    await setup.locator('input[type="file"]').setInputFiles({ name: 'Beto.glb', mimeType: 'model/gltf-binary', buffer: file });
    // The view carries the address the scene will be saved with.
    await expect(setup).toHaveAttribute('data-model-url', /\/uploads\/models\//, { timeout: 30000 });
    expect(sent).toBeLessThan(file.length / 2);
    const kept = await setup.getAttribute('data-model-url');

    await setup.getByRole('button', { name: /trocar/i }).click();
    await setup.getByTestId('second-chooser').getByRole('button', { name: /personagem padrão/i }).click();
    await expect(setup).toHaveAttribute('data-model-url', /default_avatar/);
    await setup.getByRole('button', { name: /trocar/i }).click();
    await setup.getByTestId('second-chooser').getByRole('button', { name: /meus personagens/i }).click();
    await page.getByText('Beto', { exact: true }).click();
    await expect(setup).toHaveAttribute('data-model-url', kept);
  });

  test('picking the same VALID character twice asks for one address', async ({ authedPage: page }) => {
    test.setTimeout(90_000);
    const models = [];
    await page.route(`${CDN}**`, (route) => {
      const url = route.request().url();
      if (url.endsWith('avatars.json')) return route.fulfill({ headers, json: [{ text: 'Asian_F_1', image: 'i.jpg', model: 'a.glb', ethnicity: 'Asian', gender: 'F' }] });
      if (url.includes('.glb')) { models.push(url); return route.fulfill({ headers, body: gridGlb(20), contentType: 'model/gltf-binary' }); }
      return route.fulfill({ status: 404, headers });
    });
    await openEditor(page);
    const link = await linkField(page);
    const pick = async () => {
      await page.getByRole('button', { name: /VALID/ }).click();
      await page.getByTitle('Asian_F_1').click();
      await expect(link).toHaveValue(/a\.glb$/);
    };
    await pick();
    await expect.poll(() => models.length).toBeGreaterThan(0);
    await page.waitForTimeout(500);
    await pick();
    await page.waitForTimeout(1500);
    expect(new Set(models).size).toBe(1);
    expect(models[0]).toMatch(/valid-avatars-glb@[0-9a-f]{40}\/a\.glb$/);

    await mine(page).click();
    await expect(page.getByText('Asian F 1')).toBeVisible();
  });

  test("CharacterStudio's import lasts: it is uploaded, not left at a blob address", async ({ authedPage: page }) => {
    test.setTimeout(90_000);
    await openEditor(page);
    const link = await linkField(page);
    await page.getByRole('button', { name: /CharacterStudio/ }).click();
    await page.getByRole('button', { name: /importar/i }).click();
    await page.locator('.fixed input[type="file"]').setInputFiles({ name: 'Estudio.glb', mimeType: 'model/gltf-binary', buffer: gridGlb(40) });
    await expect(link).toHaveValue(/\/uploads\/models\//, { timeout: 30000 });
    await mine(page).click();
    await expect(page.getByText('Estudio')).toBeVisible();
  });

  test('an avatar out of Avaturn ends up as a small copy of our own', async ({ authedPage: page }) => {
    test.setTimeout(90_000);
    const model = gridGlb();
    await page.route(`${API_BASE}/api/avatar/session`, (route) => route.fulfill({ headers, json: { sessionUrl: 'https://demo.avaturn.dev/x', avaturnUserId: 'u1' } }));
    await page.route('https://**avaturn.dev/**', (route) => (route.request().url().includes('.glb')
      ? route.fulfill({ headers, body: model, contentType: 'model/gltf-binary' })
      : route.fulfill({ contentType: 'text/html', body: '<script>setTimeout(()=>parent.postMessage({event:"export",url:"https://assets.avaturn.dev/me.glb"},"*"),800)</script>' })));
    await openEditor(page);
    const link = await linkField(page);
    await page.locator('[data-tour="avatar-upload"]').click();
    await expect(link).toHaveValue(/\/uploads\/models\//, { timeout: 30000 });
  });
});
