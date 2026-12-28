const { test, expect, registerUser } = require('./fixtures');
const { API_BASE } = require('./config');
const AxeBuilder = require('@axe-core/playwright').default;
const { call, groupWithChild, mediator, passFor, recorded } = require('./mediation');

/**
 * The mediated session (docs/mediacao.md, section 6): started from the child's
 * page, played on this device or on another one through a QR code, with the
 * child's settings, and ended by the story, the mediator, four hours or a reload.
 */

const PLAY_OR_OLD = new RegExp(`^${API_BASE}/api/(play|sessions|consents)`);

/** A draft of silent, timed scenes: nobody can open it without an account, or a session. */
async function story(request, user, { scenes = 2, seconds = 3, title = 'A praia' } = {}) {
  const list = [];
  for (let order = 0; order < scenes; order += 1) {
    const { sceneId } = await call(request, user, 'post', '/scene', {
      metadata: { title: `Cena ${order + 1}` },
      content: { avatar: { modelUrl: '/default_model.glb', posePreset: 'speaker' }, narrative: { text: 'Uma fala', language: 'pt' } },
    });
    list.push({ sceneId, order, durationSeconds: seconds, advanceOn: 'time' });
  }
  return (await call(request, user, 'post', '/story', { metadata: { title }, scenes: list })).storyId;
}

/** A mediator with a child, a story given to the group, and the child's page open. */
async function ready(page, request, storyOptions) {
  const user = await mediator(request);
  const storyId = await story(request, user, storyOptions);
  const child = await groupWithChild(request, user, [storyId]);
  await page.addInitScript((token) => localStorage.setItem('auth:token', token), user.token);
  return { user, storyId, child };
}
const events = (session) => session.events.map((e) => `${e.type} ${e.scene}`);
const begin = (page) => page.getByRole('button', { name: 'Começar', exact: true }).click();
const panel = (page) => page.getByRole('region', { name: 'Sessão mediada' });
/** Starts it from the panel; the child is asked first, once. */
async function start(page, child, mode = 'Na tela') {
  await page.goto(child.page);
  await panel(page).getByLabel(mode).check();
  const made = page.waitForResponse((r) => r.url().endsWith('/passes') && r.request().method() === 'POST' && r.status() === 201);
  await panel(page).getByRole('button', { name: 'Iniciar sessão' }).click();
  await panel(page).getByRole('button', { name: 'Disse que sim' }).click();
  return (await (await made).json()).code;
}
async function noViolations(page) {
  const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`)).toEqual([]);
}

test.describe('Mediated session', () => {
  test.setTimeout(120_000);

  test('on this device: the child’s settings, not the device’s, and back to the panel', async ({ page, request }) => {
    const { user, child } = await ready(page, request, { scenes: 2, seconds: 8 });
    await call(request, user, 'put', `${child.path}/settings`, { settings: { calm: true, speechRate: 0.8 } });
    await page.goto(child.page);
    await expect(panel(page).getByText('não diz nada sobre a criança')).toBeVisible();
    await noViolations(page);

    await start(page, child);
    await expect(panel(page).getByTitle('QR code da sessão')).toBeVisible();
    await noViolations(page);
    await panel(page).getByRole('button', { name: 'Abrir neste aparelho' }).click();

    await expect(page.getByText('Sessão mediada: será registrada quando a história começar')).toBeVisible();
    // The screen goes to a child: no way from it into the account, and no code.
    await expect(page.getByRole('link')).toHaveCount(0);
    await expect(page.getByText(child.code)).toHaveCount(0);
    await begin(page);
    await expect(page.getByText('Sessão mediada · registrando')).toBeVisible();

    // Changed during the session: the child's, for this session only.
    await page.getByRole('button', { name: 'Ajustes para assistir' }).locator('visible=true').click();
    const settings = page.getByRole('dialog', { name: 'Ajustes para assistir' });
    await expect(settings.getByRole('switch', { name: 'Modo calmo' })).toBeChecked();
    await settings.getByRole('switch', { name: 'Modo calmo' }).uncheck();
    await settings.getByRole('button', { name: 'Fechar' }).click();
    await expect(page.getByText('A sessão registrada terminou.')).toBeVisible({ timeout: 40_000 });
    expect(await page.evaluate(() => localStorage.getItem('contar:viewer-prefs'))).toBeNull();

    await page.getByRole('link', { name: 'Voltar à página da criança' }).click();
    await expect(panel(page).getByText('A última sessão terminou com a história.')).toBeVisible();
    await expect(panel(page).getByText('Durante a sessão, estes ajustes foram mudados:')).toBeVisible();
    await expect(panel(page).getByRole('listitem')).toHaveText(['Modo calmo: desligado']);
    await noViolations(page);
    await panel(page).getByRole('button', { name: 'Guardar no perfil' }).click();
    await expect(page.getByText(/Velocidade da fala: 0,8×/)).toBeVisible();
    await expect(page.getByText(/Modo calmo: ligado/)).toHaveCount(0);

    const [session] = await recorded(request, user, child.path);
    expect(session.mode).toBe('browser');
    expect(session.events[0]).toMatchObject({ type: 'settings', settings: { calm: true, speechRate: 0.8 } });
    expect(events(session).filter((e) => !e.startsWith('settings'))).toEqual([
      'scene_started 0', 'scene_completed 0', 'scene_started 1', 'scene_completed 1', 'story_completed 1',
    ]);
    // The device's own were never touched.
    expect(await page.evaluate(() => localStorage.getItem('contar:viewer-prefs'))).toBeNull();
  });

  test('another device, through the QR code: once, nothing about the child, ended from the panel', async ({ page, request, browser }) => {
    const { user, child } = await ready(page, request, { scenes: 2, seconds: 30 });
    const code = await start(page, child);

    const phone = await browser.newContext({ viewport: { width: 375, height: 812 }, locale: 'pt-BR' });
    const theirs = await phone.newPage();
    await theirs.goto(`/m#${code}`);
    await expect(theirs).toHaveURL(/\/story\/[0-9a-f-]+$/);
    await expect(theirs.getByText('Sessão mediada: será registrada quando a história começar')).toBeVisible();
    for (const secret of [code, child.code, child.participantId, child.groupId]) {
      expect(await theirs.evaluate(() => document.body.innerText + window.location.href + JSON.stringify(localStorage))).not.toContain(secret);
    }

    // The same code a second time, anywhere, is spent.
    const again = await phone.newPage();
    await again.goto(`/m#${code}`);
    await expect(again.getByRole('heading', { name: 'Este código não vale mais' })).toBeVisible();
    expect(again.url()).not.toContain(code);

    // The panel says it is going on since the code was read, before anything was
    // recorded: ended that early, there is rightly no session to look at.
    const written = theirs.waitForResponse((r) => r.url().endsWith('/play/events') && r.ok());
    await begin(theirs);
    await expect(theirs.getByText('Sessão mediada · registrando')).toBeVisible();
    await written;
    await expect(panel(page).getByText('Em andamento: A praia')).toBeVisible({ timeout: 15_000 });
    await panel(page).getByRole('button', { name: 'Encerrar sessão' }).click();
    await expect(panel(page).getByText('A última sessão foi encerrada aqui.')).toBeVisible();
    // The device finds out on its next send, and the story goes on.
    // Its next send is when the scene ends (30 s), then up to 10 s more.
    await expect(theirs.getByText(/Nada está sendo registrado/)).toBeVisible({ timeout: 50_000 });
    await phone.close();

    const [session] = await recorded(request, user, child.path);
    expect(events(session).at(-1)).toMatch(/^recording_stopped/);
  });

  test('a reload ends it: written down as left, and the device is a stranger again', async ({ page, request, browser }) => {
    const { user, storyId, child } = await ready(page, request, { scenes: 2, seconds: 30 });
    const { code } = await passFor(request, user, child.path, storyId);
    const phone = await browser.newContext({ locale: 'pt-BR' });
    const theirs = await phone.newPage();
    await theirs.goto(`/m#${code}`);
    await begin(theirs);
    await expect.poll(async () => (await recorded(request, user, child.path)).length).toBe(1);
    await theirs.reload();
    await expect.poll(async () => events((await recorded(request, user, child.path))[0]).at(-1)).toBe('abandoned 0');
    // A draft, and no account on that device: nothing to open any more.
    await expect(theirs.getByText(/Sessão mediada/)).toHaveCount(0);
    await theirs.goto(`/m#${code}`);
    await expect(theirs.getByRole('heading', { name: 'Este código não vale mais' })).toBeVisible();
    await phone.close();
    await page.goto(child.page);
    await expect(panel(page).getByText('A última sessão terminou: a história foi fechada ou recarregada no aparelho.')).toBeVisible();
  });

  test('stops on request, at once, while the story goes on', async ({ page, request }) => {
    const { user, child } = await ready(page, request, { scenes: 2, seconds: 20 });
    await start(page, child);
    await panel(page).getByRole('button', { name: 'Abrir neste aparelho' }).click();
    await begin(page);
    await page.getByRole('button', { name: 'Parar de registrar' }).click();
    await expect(page.getByText('Registro parado. A história continua normalmente.')).toBeVisible();
    await expect.poll(async () => events((await recorded(request, user, child.path))[0] || { events: [] }).at(-1)).toMatch(/^recording_stopped/);
  });

  test('whoever opens a story’s link is not recorded, not even a mediator', async ({ page, request }) => {
    const { user, storyId } = await ready(page, request, { scenes: 1, seconds: 2 });
    await call(request, user, 'put', `/story/${storyId}/publish`, { isPublic: true });
    const asked = [];
    page.on('request', (r) => { if (PLAY_OR_OLD.test(r.url())) asked.push(r.url()); });
    await page.goto(`/story/${storyId}`);
    await begin(page);
    await expect(page.getByText('Fim', { exact: true })).toBeVisible({ timeout: 40_000 });
    await expect(page.getByText(/registra/i)).toHaveCount(0);
    expect(asked).toEqual([]);
  });

  test('the old way in is gone: a story’s page only lists what was kept', async ({ page, request }) => {
    const user = await registerUser(request);
    const storyId = await story(request, user, { scenes: 1 });
    await page.addInitScript((token) => localStorage.setItem('auth:token', token), user.token);
    const old = await request.post(`${API_BASE}/api/consents`, { headers: { Authorization: `Bearer ${user.token}` }, data: {} });
    expect(old.status()).toBe(404);
    await page.goto(`/stories/${storyId}/sessions`);
    await expect(page.getByText('Registradas antes dos grupos.')).toBeVisible();
    await expect(page.getByRole('button', { name: /Nova participante|Iniciar/ })).toHaveCount(0);
  });
});
