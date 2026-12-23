const { test, expect, registerUser } = require('./fixtures');
const { API_BASE } = require('./config');
const AxeBuilder = require('@axe-core/playwright').default;

const RECORDING = new RegExp(`^${API_BASE}/api/(sessions|consents|guardian)`);

/** Signs the page in as someone with a published story of silent, timed scenes. */
async function author(page, request, { scenes = 2, seconds = 3 } = {}) {
  const user = await registerUser(request);
  const headers = { Authorization: `Bearer ${user.token}` };
  const list = [];
  for (let order = 0; order < scenes; order += 1) {
    const res = await request.post(`${API_BASE}/api/scene`, {
      headers,
      data: {
        metadata: { title: `Cena ${order + 1}` },
        content: { avatar: { modelUrl: '/default_model.glb', posePreset: 'speaker' }, narrative: { text: 'Uma fala', language: 'pt' } },
      },
    });
    list.push({ sceneId: (await res.json()).sceneId, order, durationSeconds: seconds, advanceOn: 'time' });
  }
  const story = await request.post(`${API_BASE}/api/story`, { headers, data: { metadata: { title: 'A praia' }, scenes: list } });
  const { storyId } = await story.json();
  await request.put(`${API_BASE}/api/story/${storyId}/publish`, { headers, data: { isPublic: true } });
  await page.addInitScript((token) => localStorage.setItem('auth:token', token), user.token);
  return { headers, storyId };
}

/** Consent straight through the API, for what is not about the form. */
async function consent(request, headers) {
  const res = await request.post(`${API_BASE}/api/consents`, {
    headers,
    data: {
      guardianName: 'Maria Responsável', relationship: 'mother', conductor: 'Ana, UFPE', contact: 'ana@example.com', method: 'screen',
      language: 'pt', termVersion: '1.1', acceptsRecording: true, acceptsHealthData: true, guardianChecked: true, childAssent: 'yes',
    },
  });
  return res.json();
}
const sessions = async (request, headers, storyId) => (
  (await (await request.get(`${API_BASE}/api/sessions/export?storyId=${storyId}`, { headers })).json()).sessions
);
const events = (session) => session.events.map((e) => `${e.type} ${e.scene}`);
const begin = (page) => page.getByRole('button', { name: 'Começar', exact: true }).click();

async function noViolations(page) {
  const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`)).toEqual([]);
}

test.describe('Recorded sessions', () => {
  test.setTimeout(90_000);

  test('from the guardian’s permission to the timeline', async ({ page, request }) => {
    const { headers, storyId } = await author(page, request);
    await page.goto('/stories');
    await page.getByRole('button', { name: /mais ações/i }).click();
    await page.getByRole('menuitem', { name: 'Sessões registradas' }).click();

    await page.getByRole('button', { name: 'Nova participante' }).click();
    await page.getByLabel('Quem conduz a atividade').fill('Ana, UFPE');
    await page.getByRole('button', { name: 'Ler o termo' }).click();
    await expect(page.getByText('Ana, UFPE, com a plataforma ContAR')).toBeVisible();

    // Nothing is chosen for the guardian, and each answer is needed.
    const register = page.getByRole('button', { name: 'Registrar autorização' });
    await expect(page.locator('input:checked')).toHaveCount(0);
    await page.getByLabel('Sou mãe, pai ou responsável legal').check();
    await page.getByLabel('Autorizo, em especial').check();
    await page.getByLabel('Nome do responsável').fill('Maria Responsável');
    await page.getByLabel('Parentesco').selectOption('mother');
    await page.getByLabel(/conferi que esta pessoa/).check();
    await page.getByLabel(/Disse que não/).check();
    await expect(page.getByText('Então nada é registrado')).toBeVisible();
    await expect(register).toBeDisabled();
    await page.getByLabel('Disse que sim').check();
    await noViolations(page);
    await register.click();

    await expect(page.getByTestId('guardian-code')).toHaveText(/^\w{4}-\w{4}-\w{4}$/);
    const code = (await page.getByRole('heading', { name: /Autorização registrada/ }).textContent()).slice(-4);
    await page.getByRole('button', { name: 'O responsável já tem o código' }).click();

    await page.getByRole('listitem', { name: code }).getByRole('button', { name: 'Iniciar sessão' }).click();
    await expect(page.getByText(`Será registrado como ${code}`)).toBeVisible();
    // The screen goes to a child: no way from it into the account.
    await expect(page.getByRole('link')).toHaveCount(0);
    expect(await sessions(request, headers, storyId)).toHaveLength(0);

    await begin(page);
    await expect(page.getByText(`Registrando · ${code}`)).toBeVisible();
    await expect(page.getByRole('link')).toHaveCount(0);
    await expect(page.getByText('A sessão registrada terminou.')).toBeVisible({ timeout: 40_000 });
    await page.getByRole('link', { name: 'Voltar às sessões' }).click();

    await expect(page.getByText(/Viu até o fim/)).toBeVisible();
    await page.getByRole('button', { name: 'Linha do tempo' }).click();
    await expect(page.getByText('A história terminou')).toBeVisible();
    await noViolations(page);
    expect(events((await sessions(request, headers, storyId))[0])).toEqual([
      'settings 0', 'scene_started 0', 'scene_completed 0', 'scene_started 1', 'scene_completed 1', 'story_completed 1',
    ]);
  });

  test('whoever opens the link is not recorded, not even the author', async ({ page, request }) => {
    const { headers, storyId } = await author(page, request, { scenes: 1, seconds: 2 });
    await consent(request, headers);
    const asked = [];
    page.on('request', (r) => { if (RECORDING.test(r.url())) asked.push(r.url()); });
    await page.goto(`/story/${storyId}`);
    await begin(page);
    await expect(page.getByText('Fim', { exact: true })).toBeVisible({ timeout: 40_000 });
    await expect(page.getByText(/registra/i)).toHaveCount(0);
    expect(asked).toEqual([]);
    expect(await sessions(request, headers, storyId)).toHaveLength(0);
  });

  test('stops on request, at once, while the story goes on', async ({ page, request }) => {
    const { headers, storyId } = await author(page, request, { scenes: 2, seconds: 20 });
    await consent(request, headers);
    await page.goto(`/stories/${storyId}/sessions`);
    await page.getByRole('button', { name: 'Iniciar sessão' }).click();
    await begin(page);
    await page.getByRole('button', { name: 'Pausar' }).locator('visible=true').click();
    await page.getByRole('button', { name: 'Parar de registrar' }).click();
    await expect(page.getByText('Registro parado. A história continua normalmente.')).toBeVisible();
    await page.getByRole('button', { name: 'Próxima cena' }).or(page.getByRole('button', { name: 'Próximo' })).locator('visible=true').first().click();
    await expect.poll(async () => events((await sessions(request, headers, storyId))[0]).at(-1)).toBe('recording_stopped 0');
  });

  test('leaving is written down, and the next visit is anonymous again', async ({ page, request }) => {
    const { headers, storyId } = await author(page, request, { scenes: 2, seconds: 30 });
    await consent(request, headers);
    await page.goto(`/stories/${storyId}/sessions`);
    await page.getByRole('button', { name: 'Iniciar sessão' }).click();
    await begin(page);
    await expect.poll(async () => (await sessions(request, headers, storyId)).length).toBe(1);
    await page.reload();
    await expect.poll(async () => events((await sessions(request, headers, storyId))[0]).at(-1)).toBe('abandoned 0');
    await begin(page);
    await expect(page.getByText(/Registrando/)).toHaveCount(0);
    expect(await sessions(request, headers, storyId)).toHaveLength(1);
  });

  test('the guardian withdraws with the code, with no account, and everything goes', async ({ page, browser, request }) => {
    const { headers, storyId } = await author(page, request, { scenes: 1, seconds: 2 });
    const { guardianCode, consentId } = await consent(request, headers);
    const { sessionId } = await (await request.post(`${API_BASE}/api/sessions`, { headers, data: { storyId, consentId, mode: 'browser' } })).json();
    await request.post(`${API_BASE}/api/sessions/${sessionId}/events`, { headers, data: { from: 0, events: [{ type: 'paused', scene: 0, t: 65 }] } });

    const phone = await browser.newContext({ viewport: { width: 375, height: 812 }, locale: 'pt-BR' });
    const mine = await phone.newPage();
    await mine.goto('/minha-autorizacao');
    await mine.getByLabel('Código do responsável').fill('BBBB-BBBB-BBBB');
    await mine.getByRole('button', { name: 'Abrir', exact: true }).click();
    await expect(mine.getByRole('alert')).toContainText('Nenhum registro foi encontrado');
    await mine.getByLabel('Código do responsável').fill(guardianCode.toLowerCase());
    await mine.getByRole('button', { name: 'Abrir', exact: true }).click();
    await expect(mine.getByText('Pausou na cena 1')).toBeVisible();
    await expect(mine.getByText('1:05').first()).toBeVisible();
    expect(mine.url()).not.toContain(guardianCode.slice(0, 4));
    expect(await mine.evaluate(() => JSON.stringify(localStorage))).not.toContain(guardianCode.slice(0, 4).toLowerCase());
    expect(await mine.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
    await noViolations(mine);

    const file = mine.waitForEvent('download');
    await mine.getByRole('button', { name: 'Baixar os registros' }).click();
    expect((await file).suggestedFilename()).toBe('contar-registros.json');

    await mine.getByRole('button', { name: 'Retirar autorização' }).click();
    await mine.getByRole('button', { name: 'Parar e apagar tudo' }).click();
    await expect(mine.getByText('todos os registros foram apagados')).toBeVisible();
    await phone.close();
    expect(await sessions(request, headers, storyId)).toHaveLength(0);
    await page.goto(`/stories/${storyId}/sessions`);
    await expect(page.getByText('Nenhuma sessão registrada')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Iniciar sessão' })).toHaveCount(0);
  });
});
