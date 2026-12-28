const { test, expect, registerUser } = require('./fixtures');
const { API_BASE, APP_BASE } = require('./config');

// The feeling on a face, chosen apart from the pose (frontend/src/utils/faceMood.js).
// data-face on the stage says what each character's face shows.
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
