const { test, expect, registerUser } = require('./fixtures');
const { API_BASE } = require('./config');
const AxeBuilder = require('@axe-core/playwright').default;

/** A published story of silent, timed scenes. */
async function publishStory(request, texts, { seconds = 4, displayMode = 'bubble', note = '' } = {}) {
  const user = await registerUser(request);
  const headers = { Authorization: `Bearer ${user.token}` };
  const scenes = [];
  for (const [order, text] of texts.entries()) {
    const res = await request.post(`${API_BASE}/api/scene`, {
      headers,
      data: {
        metadata: { title: `Cena ${order + 1}` },
        content: {
          avatar: { modelUrl: '/default_model.glb', posePreset: 'speaker' },
          narrative: { text, language: 'pt', displayMode },
        },
      },
    });
    scenes.push({ sceneId: (await res.json()).sceneId, order, durationSeconds: seconds, advanceOn: 'time', transitionText: note });
  }
  const story = await request.post(`${API_BASE}/api/story`, {
    headers, data: { metadata: { title: 'História tranquila' }, scenes },
  });
  const { storyId } = await story.json();
  await request.put(`${API_BASE}/api/story/${storyId}/publish`, { headers, data: { isPublic: true } });
  return `/story/${storyId}`;
}

const gear = (page) => page.getByRole('button', { name: 'Ajustes para assistir' }).locator('visible=true');
const start = (page) => page.getByRole('button', { name: /começar/i }).click();

test.describe('Viewing settings', () => {
  test('are reached, changed and left with the keyboard, and are still there next time', async ({ page, request }) => {
    test.setTimeout(60_000);
    const url = await publishStory(request, ['Uma fala']);
    await page.goto(url);
    await gear(page).focus();
    await page.keyboard.press('Enter');
    const panel = page.getByRole('dialog', { name: 'Ajustes para assistir' });
    await expect(panel).toBeFocused();

    await page.keyboard.press('Tab'); // close
    await page.keyboard.press('Tab'); // calm mode
    await expect(panel.getByRole('switch', { name: 'Modo calmo' })).toBeFocused();
    await page.keyboard.press('Space');
    await panel.getByRole('slider', { name: 'Velocidade da fala' }).focus();
    await page.keyboard.press('ArrowLeft');
    await panel.getByText('Sem texto').click();
    await page.keyboard.press('Escape');
    await expect(panel).toHaveCount(0);
    await expect(gear(page)).toBeFocused();

    await page.reload();
    await gear(page).click();
    await expect(panel.getByRole('switch', { name: 'Modo calmo' })).toBeChecked();
    await expect(panel.getByText('0,9×')).toBeVisible();
    await expect(panel.getByRole('radio', { name: 'Sem texto' })).toBeChecked();
    await panel.getByRole('button', { name: 'Voltar ao padrão' }).click();
    await expect(panel.getByRole('switch', { name: 'Modo calmo' })).not.toBeChecked();
  });

  test('the visitor’s choice of text wins over the author’s', async ({ page, request }) => {
    test.setTimeout(60_000);
    await page.goto(await publishStory(request, ['Fala em balão'], { seconds: 60 }));
    await start(page);
    await expect(page.getByTestId('narration-bubble')).toBeVisible({ timeout: 30_000 });
    await gear(page).click();
    await page.getByText('Legenda', { exact: true }).click();
    await expect(page.getByTestId('narration-caption')).toBeVisible();
    await expect(page.getByTestId('narration-bubble')).toHaveCount(0);
    await page.getByText('Sem texto', { exact: true }).click();
    await expect(page.getByTestId('narration-caption')).toHaveCount(0);
  });

  test('with manual advance nothing goes on until the button, not even a tap on the stage', async ({ page, request }) => {
    test.setTimeout(90_000);
    await page.addInitScript(() => localStorage.setItem('contar:viewer-prefs', JSON.stringify({ manualAdvance: true })));
    await page.goto(await publishStory(request, ['Primeira', 'Segunda']));
    await start(page);
    const goOn = page.getByRole('button', { name: 'Próxima cena', exact: true });
    await expect(goOn).toBeFocused({ timeout: 40_000 });
    await page.waitForTimeout(6000);
    await page.locator('canvas').first().click({ position: { x: 30, y: 300 } });
    await expect(page.getByText('Cena 1 de 2', { exact: true })).toBeVisible();

    await goOn.focus();
    await page.keyboard.press('Space');
    await expect(page.getByText('Cena 2 de 2', { exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Terminar a história' })).toBeVisible({ timeout: 20_000 });
    await expect(page.getByText(/^fim$/i)).toHaveCount(0);
    await page.getByRole('button', { name: 'Terminar a história' }).click();
    await expect(page.getByText(/^fim$/i)).toBeVisible();
  });

  test('a device that asks for less motion starts in calm mode, and can say no', async ({ page, request }) => {
    test.setTimeout(60_000);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto(await publishStory(request, ['Uma fala']));
    await expect(page.locator('.palco-calmo')).toBeVisible({ timeout: 30_000 });
    await gear(page).click();
    const calm = page.getByRole('switch', { name: 'Modo calmo' });
    await expect(calm).toBeChecked();
    await calm.click();
    await expect(page.locator('.palco-calmo')).toHaveCount(0);
  });
});

test.describe('Knowing what comes next', () => {
  test('the scenes are counted and can be gone to, and the note is read between them', async ({ page, request }) => {
    test.setTimeout(90_000);
    await page.goto(await publishStory(request, ['Primeira', 'Segunda', 'Terceira'], { note: 'Agora vamos para a escola' }));
    await start(page);
    await expect(page.getByText('Cena 1 de 3', { exact: true })).toBeVisible();
    await expect(page.getByText('Agora vamos para a escola')).toBeVisible({ timeout: 30_000 });
    // By itself, once there has been time to read it.
    await expect(page.getByText('Cena 2 de 3', { exact: true })).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText('Agora vamos para a escola')).toHaveCount(0);

    await page.getByRole('button', { name: 'Cena 3 de 3' }).click();
    await expect(page.getByText('Cena 3 de 3', { exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Cena 3 de 3' })).toHaveAttribute('aria-current', 'step');
  });
});

test.describe('The player to assistive technology', () => {
  for (const theme of ['light', 'dark']) {
    test(`axe finds nothing wrong with the settings, the scenes or the prompt — ${theme}`, async ({ page, request }) => {
      test.setTimeout(90_000);
      await page.addInitScript((value) => {
        localStorage.setItem('contar:theme', value);
        localStorage.setItem('contar:viewer-prefs', JSON.stringify({ manualAdvance: true }));
      }, theme);
      await page.goto(await publishStory(request, ['Primeira', 'Segunda']));
      await start(page);
      await expect(page.getByRole('button', { name: 'Próxima cena', exact: true })).toBeVisible({ timeout: 40_000 });
      await gear(page).click();
      const { violations } = await new AxeBuilder({ page })
        .include('.ajustes').include('.passos').include('.decisao-palco').analyze();
      expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(', ')}`)).toEqual([]);
    });
  }
});
