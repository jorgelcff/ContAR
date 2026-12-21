const { test, expect, registerUser } = require('./fixtures');
const { API_BASE } = require('./config');
const AxeBuilder = require('@axe-core/playwright').default;

// Set as the admin in backend/scripts/serve-e2e.js.
const ADMIN = { email: 'e2e-admin@example.com', password: 'senha-de-teste-1' };

const auth = (user) => ({ Authorization: `Bearer ${user.token}` });

/** The admin's token. The first test to ask registers it; the others log in. */
async function admin(request) {
  const post = (path, data) => request.post(`${API_BASE}/api/auth/${path}`, { data });
  let res = await post('register', { name: 'Admin', ...ADMIN });
  if (!res.ok()) res = await post('login', ADMIN);
  expect(res.ok()).toBe(true);
  return res.json();
}
async function mediator(request) {
  const user = await registerUser(request);
  const res = await request.put(`${API_BASE}/api/admin/role`, { headers: auth(await admin(request)), data: { email: user.email, role: 'mediator' } });
  expect(res.ok()).toBe(true);
  return user;
}
const signIn = (page, user) => page.addInitScript((token) => localStorage.setItem('auth:token', token), user.token);
const call = async (request, user, method, path, data) => {
  const res = await request[method](`${API_BASE}/api${path}`, { headers: auth(user), data });
  expect(res.ok(), `${method} ${path}: ${res.status()}`).toBe(true);
  return res.json();
};
async function draft(request, user, title) {
  const { sceneId } = await call(request, user, 'post', '/scene', { content: { narrative: { text: 'Oi', language: 'pt' } } });
  return (await call(request, user, 'post', '/story', { metadata: { title }, scenes: [{ sceneId, order: 0 }] })).storyId;
}
const paper = {
  conductor: 'Ana', contact: 'ana@example.com', guardianName: 'Maria Responsável', relationship: 'mother', language: 'pt',
  acceptsRecording: true, acceptsHealthData: true, guardianChecked: true, termVersion: '2.0',
};

/** The page fits, and has nothing axe objects to, in both themes. */
async function sound(page) {
  for (const theme of ['light', 'dark']) {
    await page.evaluate((name) => { document.documentElement.dataset.theme = name; }, theme);
    // The colours fade from one theme to the other.
    await page.waitForTimeout(400);
    const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
    expect(violations.map((v) => `${theme} ${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`)).toEqual([]);
  }
  const size = page.viewportSize();
  for (const width of [360, size.width]) {
    await page.setViewportSize({ width, height: size.height });
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), `${width}px`).toBeLessThanOrEqual(0);
  }
}
const shot = (page, name) => (process.env.SHOTS ? page.screenshot({ path: `${process.env.SHOTS}/${name}.png`, fullPage: true }) : null);

test.describe('Groups', () => {
  test.setTimeout(120_000);

  test('from an empty group to a guardian who sees everything', async ({ page, request, browser }) => {
    const user = await mediator(request);
    await draft(request, user, 'A praia');
    await signIn(page, user);
    await page.goto('/stories');
    await page.getByRole('link', { name: 'Grupos' }).first().click();

    await page.getByLabel('Nome do grupo').fill('Terça, tarde');
    await sound(page);
    await shot(page, 'grupos');
    await page.getByRole('button', { name: 'Criar grupo' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Terça, tarde' })).toBeVisible();

    await page.getByRole('button', { name: 'Adicionar criança' }).click();
    await expect(page.getByText('Aguardando autorização do responsável')).toBeVisible();
    const child = await page.getByRole('heading', { level: 1 }).textContent();
    // Nothing about the child can be chosen before a guardian says yes.
    await expect(page.getByRole('heading', { name: 'Ajustes para assistir' })).toHaveCount(0);

    await page.getByRole('button', { name: 'Convidar o responsável' }).click();
    await page.getByLabel('Quem conduz a atividade').fill('Ana, Escola X');
    await page.getByRole('button', { name: 'Fazer o convite' }).click();
    const link = await page.getByTestId('invite-link').textContent();
    expect(link).toMatch(/\/convite#\w{4}-\w{4}-\w{4}$/);
    await sound(page);
    await shot(page, 'convite-pronto');
    await page.getByRole('button', { name: 'Já entreguei' }).click();
    await expect(page.getByText(/Convite aberto até/)).toBeVisible();

    // The guardian: another phone, no account.
    const phone = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'pt-BR' });
    const theirs = await phone.newPage();
    const addresses = [];
    theirs.on('request', (r) => addresses.push(r.url()));
    await theirs.goto(new URL(link).pathname + new URL(link).hash);
    await expect(theirs.getByText('Ana, Escola X', { exact: false }).first()).toBeVisible();
    await expect(theirs).toHaveURL(/\/convite$/);
    const accept = theirs.getByRole('button', { name: 'Autorizo', exact: true });
    await expect(theirs.locator('input:checked')).toHaveCount(0);
    await expect(accept).toBeDisabled();
    const boxes = theirs.getByRole('checkbox');
    await boxes.nth(0).check();
    await boxes.nth(1).check();
    // Another language is another text, so its boxes start over.
    await theirs.getByLabel('Idioma do termo').selectOption('en');
    await expect(theirs.locator('article[lang=en]')).toBeVisible();
    await expect(theirs.locator('input:checked')).toHaveCount(0);
    await theirs.getByLabel('Language of the term').selectOption('pt');
    await expect(theirs.locator('article[lang=pt]')).toBeVisible();
    await boxes.nth(0).check();
    await boxes.nth(1).check();
    await theirs.getByLabel('Nome do responsável').fill('Maria Responsável');
    await theirs.getByLabel('Parentesco').selectOption('mother');
    await sound(theirs);
    await shot(theirs, 'convite');
    await accept.click();
    const guardianCode = await theirs.getByTestId('guardian-code').textContent();
    await shot(theirs, 'convite-aceito');
    await theirs.getByRole('link', { name: 'Minha autorização' }).click();
    await theirs.getByLabel('Código do responsável').fill(guardianCode);
    await theirs.getByRole('button', { name: 'Abrir' }).click();
    await expect(theirs.getByText(/aguardando a confirmação/)).toBeVisible();

    // The mediator says who it was, and only then is there anything to choose.
    await page.reload();
    await page.getByRole('button', { name: 'Ver quem aceitou' }).click();
    await expect(page.getByText(/Maria Responsável \(Mãe\)/)).toBeVisible();
    await sound(page);
    await page.getByRole('button', { name: 'Sim, eu conferi' }).click();
    await expect(page.getByText('Autorização ativa')).toBeVisible();

    await page.getByRole('button', { name: 'Mudar ajustes' }).click();
    await page.getByRole('switch', { name: 'Modo calmo' }).check();
    await page.getByRole('slider', { name: 'Volume' }).fill('0.5');
    await sound(page);
    await shot(page, 'ajustes');
    await page.getByRole('button', { name: 'Salvar', exact: true }).click();
    await expect(page.getByText('Modo calmo: ligado, Volume: 50%')).toBeVisible();
    // It is the child's, not this device's.
    expect(await page.evaluate(() => localStorage.getItem('contar:viewer-prefs'))).toBeNull();

    await page.getByRole('button', { name: 'Adicionar história' }).click();
    await page.getByLabel('Uma das suas').selectOption({ label: 'A praia' });
    await page.getByRole('button', { name: 'Adicionar história' }).click();
    await expect(page.getByRole('button', { name: 'Tirar A praia' })).toBeVisible();

    // One session, straight through the API: conducting it is another screen.
    const [groupId, participantId] = page.url().split('/').slice(-2);
    const path = `/groups/${groupId}/participants/${participantId}`;
    const [{ storyId }] = (await call(request, user, 'get', path)).stories;
    const { sessionId } = await call(request, user, 'post', `${path}/sessions`, { storyId, mode: 'browser', childAssent: 'yes' });
    await call(request, user, 'post', `${path}/sessions/${sessionId}/events`, {
      from: 0, events: [['scene_started', 0], ['paused', 4], ['resumed', 9], ['scene_completed', 20], ['story_completed', 20]].map(([type, t]) => ({ type, scene: 0, t })),
    });
    await page.reload();
    await expect(page.getByText('1 sessão · 1 história vista até o fim')).toBeVisible();
    await expect(page.getByText('Mais pausas: cena 1 de “A praia” (1).')).toBeVisible();
    await page.getByRole('button', { name: 'Linha do tempo' }).click();
    await expect(page.getByText('Pausou na cena 1')).toBeVisible();
    await sound(page);
    await shot(page, 'crianca');

    // The same, for the guardian; then they end it.
    await theirs.reload();
    await theirs.getByLabel('Código do responsável').fill(guardianCode);
    await theirs.getByRole('button', { name: 'Abrir' }).click();
    for (const text of ['1 sessão · 1 história vista até o fim', 'Modo calmo: ligado, Volume: 50%', 'Quem vê estes registros']) {
      await expect(theirs.getByText(text)).toBeVisible();
    }
    await expect(theirs.getByText('Terça, tarde')).toHaveCount(0);
    await sound(theirs);
    await shot(theirs, 'responsavel');
    await theirs.getByRole('button', { name: 'Retirar autorização' }).click();
    await theirs.getByRole('button', { name: 'Parar e apagar tudo' }).click();
    await expect(theirs.getByText(/todos os registros foram apagados/)).toBeVisible();
    await page.reload();
    await expect(page.getByText(/Esta criança não foi encontrada/)).toBeVisible();

    // Neither code was ever in an address that left the phone.
    const inviteCode = new URL(link).hash.slice(1);
    expect(addresses.filter((a) => a.includes(inviteCode) || a.includes(guardianCode))).toEqual([]);
    expect(child).toMatch(/^\w{4}$/);
    await phone.close();
  });

  test('refusing costs nothing, and a used link says so', async ({ page, request }) => {
    const user = await mediator(request);
    const { groupId } = await call(request, user, 'post', '/groups', { name: 'Quinta' });
    const { participantId } = await call(request, user, 'post', `/groups/${groupId}/participants`);
    const { code } = await call(request, user, 'post', `/groups/${groupId}/participants/${participantId}/invite`, { conductor: 'Ana', contact: 'ana@example.com' });
    page.on('dialog', (d) => d.accept());
    await page.goto(`/convite#${code}`);
    await page.getByRole('button', { name: 'Não autorizo' }).click();
    await expect(page.getByText(/Nada será registrado, e nada do que você digitou/)).toBeVisible();
    await page.goto('about:blank');
    await page.goto(`/convite#${code}`);
    await expect(page.getByRole('alert')).toContainText('Este convite não funciona');
    await sound(page);
    const { participants } = await call(request, user, 'get', `/groups/${groupId}`);
    expect(participants[0]).toMatchObject({ status: 'waiting', inviteExpiresAt: null });
  });

  test('a second mediator comes in, is seen by the guardian, and takes over', async ({ page, request, browser }) => {
    const [owner, colleague] = [await mediator(request), await mediator(request)];
    const { groupId } = await call(request, owner, 'post', '/groups', { name: 'Sexta' });
    const child = await call(request, owner, 'post', `/groups/${groupId}/participants`);
    const { guardianCode } = await call(request, owner, 'post', `/groups/${groupId}/participants/${child.participantId}/consent`, paper);
    await signIn(page, owner);
    page.on('dialog', (d) => d.accept());
    await page.goto(`/groups/${groupId}`);
    await page.getByRole('button', { name: 'Convidar mediador' }).click();
    const code = await page.getByTestId('mediator-code').textContent();

    const context = await browser.newContext({ locale: 'pt-BR' });
    const theirs = await context.newPage();
    theirs.on('dialog', (d) => d.accept());
    await signIn(theirs, colleague);
    await theirs.goto('/groups');
    await theirs.getByLabel('Código do convite').fill(code.toLowerCase());
    await theirs.getByRole('button', { name: 'Entrar', exact: true }).click();
    await expect(theirs.getByRole('heading', { level: 1, name: 'Sexta' })).toBeVisible();
    // What is only the owner's is not even offered.
    await expect(theirs.getByRole('button', { name: /Encerrar o grupo|Convidar mediador/ })).toHaveCount(0);
    await theirs.getByRole('link', { name: child.code }).click();
    await theirs.getByRole('button', { name: 'Retirar autorização' }).click();
    await expect(theirs.getByRole('button', { name: 'Parar e apagar tudo' })).toHaveCount(0);

    const guardian = await (await request.post(`${API_BASE}/api/guardian/view`, { data: { code: guardianCode } })).json();
    expect(guardian.mediators.map((m) => m.isNew)).toEqual([false, true]);

    await page.reload();
    await sound(page);
    await shot(page, 'grupo');
    await page.getByLabel('Passar o grupo para').selectOption({ index: 1 });
    await page.getByRole('button', { name: 'Oferecer o grupo' }).click();
    await expect(page.getByText(/que ainda não aceitou/)).toBeVisible();
    await theirs.goto(`/groups/${groupId}`);
    await theirs.getByRole('button', { name: 'Assumir o grupo' }).click();
    await expect(theirs.getByRole('button', { name: /Encerrar o grupo/ })).toBeVisible();
    await page.reload();
    await page.getByRole('button', { name: 'Sair do grupo' }).click();
    await expect(page.getByText('Você ainda não está em nenhum grupo.')).toBeVisible();
    await theirs.getByRole('button', { name: /Encerrar o grupo/ }).click();
    await expect(theirs.getByText('Você ainda não está em nenhum grupo.')).toBeVisible();
    await context.close();
  });

  test('an admin makes and unmakes a mediator, and others are told how to become one', async ({ page, request }) => {
    const someone = await registerUser(request);
    await admin(request).then((who) => signIn(page, who));
    page.on('dialog', (d) => d.accept());
    await page.goto('/account');
    const panel = page.getByRole('region', { name: 'Quem pode ser mediador' });
    await panel.getByRole('button', { name: 'Abrir' }).click();
    await panel.getByLabel('Email da conta').fill(someone.email);
    await panel.getByRole('button', { name: 'Tornar mediador' }).click();
    const revoke = panel.getByRole('button', { name: `Retirar: ${someone.email}` });
    await expect(revoke).toBeVisible();
    await sound(page);
    await revoke.click();
    await expect(revoke).toHaveCount(0);

    await page.addInitScript((token) => localStorage.setItem('auth:token', token), someone.token);
    await page.goto('/groups');
    await expect(page.getByText(/Esta conta ainda não tem esse acesso/)).toBeVisible();
    await expect(page.getByRole('link', { name: 'Grupos' })).toHaveCount(0);
    await page.goto('/account');
    await expect(page.getByRole('heading', { name: 'Minha Conta' })).toBeVisible();
    await expect(panel).toHaveCount(0);
  });

  test('deleting an account asks about the groups others work in', async ({ page, request }) => {
    const [owner, colleague] = [await mediator(request), await mediator(request)];
    const { groupId } = await call(request, owner, 'post', '/groups', { name: 'Sábado' });
    const { code } = await call(request, owner, 'post', `/groups/${groupId}/mediators/invite`);
    await call(request, colleague, 'post', '/groups/join', { code });
    await signIn(page, owner);
    await page.goto('/account');
    await page.getByRole('button', { name: 'Apagar minha conta' }).click();
    await page.locator('section', { hasText: 'Apagar tudo?' }).locator('input[type=password]').last().fill(owner.password);
    const confirm = page.getByRole('button', { name: 'Sim, apagar tudo' });
    await confirm.click();
    await expect(page.getByText(/Você é dono de um grupo/)).toBeVisible();
    await expect(confirm).toBeDisabled();
    await page.getByLabel(/Encerrar e apagar o que eles guardam/).check();
    await confirm.click();
    await expect(page).not.toHaveURL(/account/);
    expect((await call(request, colleague, 'get', '/groups')).groups).toEqual([]);
  });
});
