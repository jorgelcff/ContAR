const { test, expect, registerUser } = require('./fixtures');
const { API_BASE, APP_BASE } = require('./config');

// How close a scene is seen: chosen in the editor, saved, and shown so to who
// watches (frontend/src/utils/stageFraming.js, frameClose).
const MODEL = `${APP_BASE}/default_avatar.glb`;
const LONG = 'Oi! Eu fiquei feliz porque você veio brincar comigo hoje. A gente pode jogar bola, depois montar os blocos, e no fim guardar tudo na mochila antes de voltar para a sala.';
const shot = async (page, name) => { if (process.env.SHOTS) { await page.waitForTimeout(2500); await page.screenshot({ path: `${process.env.SHOTS}/${name}.png` }); } };
const at = (x) => ({ position: [x, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1] });
const line = (speaker, text) => ({ speaker, line: { pt: { text, audioUrl: '' } } });
const said = (displayMode) => ({ text: LONG, language: 'pt', displayMode });

async function setUp(page, request, contents) {
  const user = await registerUser(request);
  const headers = { Authorization: `Bearer ${user.token}` };
  const scenes = [];
  for (const content of contents) {
    const { sceneId } = await (await request.post(`${API_BASE}/api/scene`, { headers, data: { metadata: { title: 'Recreio' }, content } })).json();
    scenes.push({ sceneId });
  }
  const { storyId } = await (await request.post(`${API_BASE}/api/story`, { headers, data: { metadata: { title: 'Recreio', isPublic: true }, scenes } })).json();
  await page.addInitScript((token) => { localStorage.setItem('auth:token', token); localStorage.setItem('contar:tour-done', '1'); }, user.token);
  const saved = async () => (await (await request.get(`${API_BASE}/api/scene/${scenes[0].sceneId}`, { headers })).json()).content;
  return { storyId, sceneId: scenes[0].sceneId, saved };
}

test('in the editor a scene is brought closer, saved, and brought back', async ({ page, request }) => {
  test.setTimeout(120_000);
  const { storyId, sceneId, saved } = await setUp(page, request, [{ avatar: { modelUrl: MODEL, posePreset: 'happy' }, narrative: said('bubble') }]);
  await page.goto(`/editor?storyId=${storyId}&sceneId=${sceneId}`);
  await page.getByRole('button', { name: 'Cena', exact: true }).filter({ visible: true }).first().click();
  const shots = page.getByRole('group', { name: 'Enquadramento' }).filter({ visible: true });
  const stage = page.locator('[data-face]');
  await expect(shots.getByRole('button', { name: 'Corpo inteiro' })).toHaveAttribute('aria-pressed', 'true');
  await expect(stage).toHaveAttribute('data-face', 'joy,', { timeout: 60_000 });
  await shot(page, 'editor-whole');
  await shots.getByRole('button', { name: 'Da cintura para cima' }).click();
  await expect(stage).toHaveAttribute('data-shot', 'waist', { timeout: 20_000 });
  await shot(page, 'editor-waist');
  await shots.getByRole('button', { name: 'Rosto' }).click();
  await expect(stage).toHaveAttribute('data-shot', 'face', { timeout: 20_000 });
  await shot(page, 'editor-face');
  await expect.poll(async () => (await saved()).shot, { timeout: 20_000 }).toBe('face');
  await page.reload();
  await page.getByRole('button', { name: 'Cena', exact: true }).filter({ visible: true }).first().click();
  await expect(shots.getByRole('button', { name: 'Rosto' })).toHaveAttribute('aria-pressed', 'true');
  await shots.getByRole('button', { name: 'Corpo inteiro' }).click();
  await expect.poll(async () => 'shot' in (await saved()), { timeout: 20_000 }).toBe(false);
});

for (const [name, size] of [['phone', { width: 390, height: 844 }], ['wide', { width: 1280, height: 800 }]]) {
  test(`who watches sees each scene from as close as it asks (${name})`, async ({ page, request }) => {
    test.setTimeout(150_000);
    await page.setViewportSize(size);
    const { storyId } = await setUp(page, request, [
      { avatar: { modelUrl: MODEL, posePreset: 'happy' }, narrative: said('bubble'), shot: 'face' },
      { avatar: { modelUrl: MODEL, posePreset: 'wave' }, narrative: said('subtitle'), shot: 'waist', place: 'classroom' },
      { avatar: { modelUrl: MODEL, posePreset: 'speaker', face: 'joy', transform: at(-0.4) }, avatar2: { modelUrl: `${APP_BASE}/characters/rocketbox/child-blue-sweater.glb`, posePreset: 'idle', face: 'sadness', transform: at(0.4) }, dialogue: [line(0, LONG), line(1, LONG)], narrative: { text: '', language: 'pt' }, shot: 'face' },
      { avatar: { modelUrl: MODEL, posePreset: 'idle' }, narrative: said('bubble') },
    ]);
    await page.goto(`/story/${storyId}`);
    const stage = page.locator('[data-face]');
    await page.getByRole('button', { name: /Começar|Ouvir/ }).first().click();
    const next = page.getByRole('button', { name: /próxima cena/i }).filter({ visible: true }).first();
    for (const [i, close] of ['face', 'waist', 'face', ''].entries()) {
      if (i) await next.click();
      await expect(stage).toHaveAttribute('data-shot', close, { timeout: 60_000 });
      await shot(page, `${name}-${i}`);
      if (i === 0) {
        // The words stay on the screen, below the scene marks.
        const words = await page.getByTestId('narration-bubble').boundingBox();
        const canvas = await stage.boundingBox();
        expect(words.y).toBeGreaterThanOrEqual(canvas.y);
        expect(words.x).toBeGreaterThanOrEqual(0);
        expect(words.x + words.width).toBeLessThanOrEqual(size.width);
      }
    }
  });
}

test('a view turned, zoomed and dragged in the editor comes back with one tap', async ({ page, request }) => {
  test.setTimeout(90_000);
  const { sceneId } = await setUp(page, request, [{ avatar: { modelUrl: MODEL }, narrative: said('none'), shot: 'waist', place: 'home' }]);
  await page.goto(`/editor?sceneId=${sceneId}`);
  const stage = page.locator('[data-face]');
  await expect(stage).toHaveAttribute('data-shot', 'waist', { timeout: 60_000 });
  // The bone tool used to sit there, over the picture.
  await expect(page.getByRole('button', { name: /Ossos/ })).toHaveCount(0);
  const back = page.getByRole('button', { name: 'Voltar à vista inicial' });
  await expect(back).toHaveCount(0);
  const { x, y, width, height } = await stage.boundingBox();
  await page.mouse.move(x + width / 2, y + height / 2);
  for (let i = 0; i < 5; i++) await page.mouse.wheel(0, -200);
  await page.mouse.down();
  await page.mouse.move(x + width / 2 + 120, y + height / 2 - 120, { steps: 5 });
  await page.mouse.up();
  await expect(back).toBeVisible();
  await back.click();
  await expect(back).toHaveCount(0);
  await expect(stage).toHaveAttribute('data-shot', 'waist');
});

test('who watches may turn the picture and come back, or keep it still', async ({ page, request }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 390, height: 844 });
  const scene = { avatar: { modelUrl: MODEL }, narrative: said('bubble'), place: 'home' };
  const { storyId } = await setUp(page, request, [scene, scene]);
  await page.goto(`/story/${storyId}`);
  await page.getByRole('button', { name: /Começar|Ouvir/ }).first().click();
  const stage = page.locator('[data-face]');
  await expect(stage).toHaveAttribute('data-face', /,/, { timeout: 60_000 });
  const back = page.getByRole('button', { name: 'Voltar à vista inicial' });
  const drag = async () => {
    const { x, y, width, height } = await stage.boundingBox();
    await page.mouse.move(x + width / 2, y + height * 0.6);
    await page.mouse.down();
    await page.mouse.move(x + width / 2 + 90, y + height * 0.6, { steps: 5 });
    await page.mouse.up();
  };
  await drag();
  await expect(back).toBeVisible();
  // Letting go of the mouse was a click, and a click is "next scene".
  await expect(page.getByText('Cena 1 de 2')).toBeVisible();
  await shot(page, 'moved');
  await back.click();
  await expect(back).toHaveCount(0);
  await expect(page.getByText('Cena 1 de 2')).toBeVisible();

  await drag();
  await expect(back).toBeVisible();
  await page.getByRole('button', { name: 'Ajustes para assistir' }).click();
  await page.getByRole('switch', { name: 'Travar a vista' }).check();
  await expect(back).toHaveCount(0);
  await shot(page, 'locked');
  await page.keyboard.press('Escape');
  await drag();
  await page.waitForTimeout(500);
  await expect(back).toHaveCount(0);

  // Kept on the device, and so from the first moment of the next visit.
  await page.goto(`/story/${storyId}`);
  await page.getByRole('button', { name: /Começar|Ouvir/ }).first().click();
  await expect(stage).toHaveAttribute('data-face', /,/, { timeout: 60_000 });
  await drag();
  await page.waitForTimeout(500);
  await expect(back).toHaveCount(0);
});
