const { test, expect, registerUser } = require('./fixtures');
const { API_BASE, APP_BASE } = require('./config');

// The feeling on a face, chosen apart from the pose (frontend/src/utils/faceMood.js).
// data-face on the stage says what each character's face shows.
// Quick AR needs a camera: a pretend one, as in dialogue.spec.js.
test.use({
  permissions: ['camera'],
  launchOptions: { args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] },
});
const MODEL = `${APP_BASE}/default_avatar.glb`;
const shot = async (page, name) => { if (process.env.SHOTS) { await page.waitForTimeout(2000); await page.screenshot({ path: `${process.env.SHOTS}/${name}.png` }); } };
const setUp = async (page, request, contents) => {
  const user = await registerUser(request);
  const headers = { Authorization: `Bearer ${user.token}` };
  const scenes = [];
  for (const content of contents) {
    const { sceneId } = await (await request.post(`${API_BASE}/api/scene`, { headers, data: { metadata: { title: 'Rosto' }, content } })).json();
    scenes.push({ sceneId });
  }
  const { storyId } = await (await request.post(`${API_BASE}/api/story`, { headers, data: { metadata: { title: 'Rosto' }, scenes } })).json();
  await page.addInitScript((token) => {
    localStorage.setItem('auth:token', token);
    localStorage.setItem('contar:tour-done', '1');
  }, user.token);
  const saved = async (i = 0) => (await (await request.get(`${API_BASE}/api/scene/${scenes[i].sceneId}`, { headers })).json()).content;
  return { storyId, sceneId: scenes[0].sceneId, saved };
};
const words = (text) => ({ text, language: 'pt', displayMode: 'subtitle' });
const LONG = 'Eu queria muito brincar também, mas ainda não sei como pedir para entrar no jogo. Será que alguém pode me explicar as regras?';

test('in the editor the face is chosen apart from the pose, and saved', async ({ page, request }) => {
  test.setTimeout(80_000);
  const { storyId, sceneId, saved } = await setUp(page, request, [{ avatar: { modelUrl: MODEL, posePreset: 'idle' }, narrative: words('Oi!') }]);
  await page.goto(`/editor?storyId=${storyId}&sceneId=${sceneId}`);
  const stage = page.locator('[data-face]');
  const pose = page.locator('select[aria-labelledby="pose-selector-label"]').filter({ visible: true });
  await expect(stage).toHaveAttribute('data-face', ',', { timeout: 60_000 });
  // Another pose brings its own feeling at once: the first one's used to stay.
  await pose.selectOption('sad');
  await expect(stage).toHaveAttribute('data-face', 'sadness,');
  const faces = page.getByRole('group', { name: 'Expressão do rosto' }).filter({ visible: true });
  await faces.getByRole('button', { name: 'Preocupação' }).click();
  await pose.selectOption('wave');
  await expect(stage).toHaveAttribute('data-face', 'worry,');
  await faces.scrollIntoViewIfNeeded();
  await shot(page, 'face-editor');
  await expect.poll(async () => (await saved()).avatar.face, { timeout: 20_000 }).toBe('worry');
  await page.reload();
  await expect(stage).toHaveAttribute('data-face', 'worry,', { timeout: 60_000 });
  await faces.getByRole('button', { name: 'A que vem com a pose' }).click();
  await expect(stage).toHaveAttribute('data-face', 'warmth,');
  await expect.poll(async () => 'face' in (await saved()).avatar, { timeout: 20_000 }).toBe(false);
});

test('a scene of the same character does not keep the last one\'s feeling, and a listener keeps theirs', async ({ page, request }) => {
  test.setTimeout(80_000);
  await page.setViewportSize({ width: 390, height: 844 });
  const at = (x) => ({ position: [x, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1] });
  const line = (speaker, text) => ({ speaker, line: { pt: { text, audioUrl: '' } } });
  const { storyId } = await setUp(page, request, [
    { avatar: { modelUrl: MODEL, posePreset: 'sad' }, narrative: words(LONG) },
    { avatar: { modelUrl: MODEL, posePreset: 'idle' }, narrative: words(LONG) },
    { avatar: { modelUrl: MODEL, posePreset: 'speaker', face: 'joy', transform: at(-0.4) }, avatar2: { modelUrl: MODEL, posePreset: 'idle', face: 'sadness', transform: at(0.4) }, dialogue: [line(0, LONG), line(1, LONG)], narrative: words('') },
  ]);
  await page.goto(`/story/${storyId}`);
  const stage = page.locator('[data-face]');
  await page.getByRole('button', { name: /Começar|Ouvir/ }).first().click();
  await expect(stage).toHaveAttribute('data-face', 'sadness,', { timeout: 60_000 });
  await shot(page, 'face-phone');
  const next = page.getByRole('button', { name: /próxima cena/i }).filter({ visible: true }).first();
  await next.click();
  await expect(stage).toHaveAttribute('data-face', ',');
  await next.click();
  await expect(stage).toHaveAttribute('data-face', 'joy,sadness', { timeout: 60_000 });
  await shot(page, 'face-two');
});

// A line's face stays on whoever said it until their next line; the scene's
// own comes back with a line that has none.
const at = (x) => ({ position: [x, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1] });
const say = (speaker, text, face) => ({ speaker, ...(face ? { face } : {}), line: { pt: { text, audioUrl: '' } } });
const TALK = {
  avatar: { modelUrl: MODEL, posePreset: 'speaker', transform: at(-0.4) },
  avatar2: { modelUrl: MODEL, posePreset: 'idle', face: 'warmth', transform: at(0.4) },
  dialogue: [
    say(0, 'Eu perdi o meu lápis azul e estou triste.', 'sadness'),
    say(1, 'Que surpresa, ele está aqui na minha mesa!', 'surprise'),
    say(0, 'Obrigado por me contar onde ele estava.', 'joy'),
    say(1, 'De nada, pode pegar o seu lápis agora.'),
  ],
  narrative: words(''),
};
for (const [where, path] of [['in the browser', (id) => `/story/${id}`], ['in quick AR', (id) => `/ar?mode=pseudo&storyId=${id}`]]) {
  test(`each line puts its face on who says it, ${where}`, async ({ page, request }) => {
    test.setTimeout(120_000);
    await page.setViewportSize({ width: 390, height: 844 });
    const { storyId } = await setUp(page, request, [TALK]);
    await page.goto(path(storyId));
    const stage = page.locator('[data-characters]');
    await expect(stage).toHaveAttribute('data-characters', '2', { timeout: 60_000 });
    await expect(stage).toHaveAttribute('data-face', ',warmth', { timeout: 30_000 });
    await stage.evaluate((el) => {
      window.seen = [];
      new MutationObserver(() => { if (window.seen.at(-1) !== el.dataset.face) window.seen.push(el.dataset.face); })
        .observe(el, { attributes: true, attributeFilter: ['data-face'] });
    });
    await page.getByRole('button', { name: /começar|iniciar história|ouvir/i }).first().click();
    await expect(stage).toHaveAttribute('data-face', 'sadness,surprise', { timeout: 30_000 });
    await shot(page, `line-face-${where.replace(/ /g, '-')}`);
    await expect(stage).toHaveAttribute('data-face', 'joy,warmth', { timeout: 30_000 });
    const seen = await page.evaluate(() => window.seen);
    for (const faces of ['sadness,warmth', 'sadness,surprise', 'joy,surprise', 'joy,warmth']) expect(seen).toContain(faces);
  });
}

test('in the editor a line gets its own face, seen on stage while it is chosen', async ({ page, request }) => {
  test.setTimeout(100_000);
  const { storyId, sceneId, saved } = await setUp(page, request, [{ ...TALK, dialogue: TALK.dialogue.map(({ speaker, line }) => ({ speaker, line })) }]);
  await page.goto(`/editor?storyId=${storyId}&sceneId=${sceneId}`);
  const stage = page.locator('[data-characters]');
  await expect(stage).toHaveAttribute('data-face', ',warmth', { timeout: 60_000 });
  await page.locator('[data-tour="tab-fala"]').click();
  const line = page.getByTestId('dialogue-line').nth(1);
  await line.getByRole('button', { name: 'Expressão da fala 2: A da cena' }).click();
  await line.getByRole('button', { name: 'Surpresa' }).click();
  await expect(stage).toHaveAttribute('data-face', ',surprise');
  await line.scrollIntoViewIfNeeded();
  await shot(page, 'line-face-editor');
  await line.getByRole('button', { name: 'Expressão da fala 2: Surpresa' }).click();
  await expect(stage).toHaveAttribute('data-face', ',warmth');
  await expect.poll(async () => (await saved()).dialogue.map((l) => l.face || ''), { timeout: 20_000 }).toEqual(['', 'surprise', '', '']);
  await page.reload();
  await page.locator('[data-tour="tab-fala"]').click();
  await line.getByRole('button', { name: 'Expressão da fala 2: Surpresa' }).click();
  await line.getByRole('button', { name: 'A da cena', exact: true }).click();
  await expect.poll(async () => (await saved()).dialogue.some((l) => 'face' in l), { timeout: 20_000 }).toBe(false);
});

test('a pose chosen while the character is still coming down is the one it takes', async ({ page }) => {
  test.setTimeout(60_000);
  await page.addInitScript(() => localStorage.setItem('contar:tour-done', '1'));
  let arrive;
  const held = new Promise((resolve) => { arrive = resolve; });
  await page.route('**/default_avatar.glb', async (route) => { await held; await route.continue(); });
  const asked = page.waitForRequest('**/default_avatar.glb');
  await page.goto('/experimentar');
  await asked;
  const poses = page.locator('select[aria-labelledby="pose-selector-label"]').filter({ visible: true }).first();
  if (!await poses.count()) await page.getByRole('button', { name: 'Personagens' }).filter({ visible: true }).first().click();
  await poses.selectOption('sad');
  arrive();
  await expect(page.locator('[data-face]')).toHaveAttribute('data-face', 'sadness,', { timeout: 30_000 });
});
