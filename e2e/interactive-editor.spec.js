const { test, expect, registerUser } = require('./fixtures');
const { API_BASE } = require('./config');

// The author's side of a question (docs/historias-interativas.md, section 5):
// built in a dialog on the scene's card, checked as it is built, and saved
// with the story.
const PNG = Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d4944415478da63f8ffff3f0005fe02fea7d6a1b20000000049454e44ae426082', 'hex');

// ARASAAC is a third party: its search and the server's copy of a pictogram
// are answered here, so the run never leaves the machine.
async function offlineArasaac(page) {
  await page.route('**/api/pictograms/search**', (route) => route.fulfill({ json: { results: [] } }));
  await page.route('**/api/media/pictogram/arasaac', async (route) => {
    const { ref } = route.request().postDataJSON();
    await route.fulfill({ json: { source: 'arasaac', ref, url: `https://pictos.e2e.test/${ref}.png`, license: 'CC BY-NC-SA 4.0', credit: 'ARASAAC' } });
  });
  await page.route('https://pictos.e2e.test/**', (route) => route.fulfill({ contentType: 'image/png', body: PNG }));
}

test.describe('Making a question in the editor', () => {
  async function openStory(page, request) {
    await offlineArasaac(page);
    const user = await registerUser(request);
    const auth = { Authorization: `Bearer ${user.token}` };
    const ids = [];
    for (const title of ['Pergunta', 'Praia', 'Parque']) {
      const scene = await request.post(`${API_BASE}/api/scene`, {
        headers: auth,
        data: { metadata: { title }, content: { avatar: { modelUrl: 'http://127.0.0.1:1/a.glb' }, narrative: { text: title, language: 'pt' } } },
      });
      ids.push((await scene.json()).sceneId);
    }
    const story = await request.post(`${API_BASE}/api/story`, {
      headers: auth,
      data: { metadata: { title: 'Passeio' }, scenes: ids.map((sceneId, order) => ({ sceneId, order, durationSeconds: 3, advanceOn: 'time' })) },
    });
    const { storyId } = await story.json();
    await page.addInitScript((t) => localStorage.setItem('auth:token', t), user.token);
    await page.goto(`/editor?storyId=${storyId}`);
    await page.locator('[data-tour="scene-canvas"]').waitFor({ timeout: 20000 });
    const skip = page.getByRole('button', { name: /pular/i });
    if (await skip.isVisible().catch(() => false)) await skip.click();
    // On a phone the scene list lives in the História tab, so it is in the page but hidden.
    await page.locator('[data-question-button]').first().waitFor({ state: 'attached', timeout: 15000 });
    return { storyId, auth };
  }

  test('a choice with two pictures, each leading somewhere, is saved with the story', async ({ page, request }) => {
    test.setTimeout(90_000);
    const { storyId, auth } = await openStory(page, request);
    await expect(page.locator('[data-question-button]').first()).toHaveText('Segue para a próxima cena');

    await page.locator('[data-question-button]').first().click();
    const dialog = page.getByRole('dialog', { name: 'No fim desta cena' });
    await dialog.getByLabel('Escolher uma figura').check();
    await dialog.getByLabel('A pergunta, dita depois da narração').fill('Para onde vamos?');

    const options = dialog.locator('ol > li');
    await expect(options).toHaveCount(2);
    // Until both options have words and a picture, the dialog says so.
    await expect(dialog.getByText('Toda opção precisa de uma figura.')).toBeVisible();
    for (const [k, [text, goes]] of [['Praia', '2. Praia'], ['Parque', '3. Parque']].entries()) {
      const option = options.nth(k);
      await option.getByLabel('As palavras do cartão').fill(text);
      // The picture is chosen in a step of its own, and the list comes back after.
      await option.getByRole('button', { name: `Escolher a figura da opção ${k + 1}` }).click();
      await expect(dialog.getByRole('heading', { name: `Figura da opção ${k + 1}` })).toBeVisible();
      await dialog.getByRole('button', { name: 'Figura minha' }).click();
      await dialog.locator('input[type="file"]').setInputFiles({ name: 'p.png', mimeType: 'image/png', buffer: PNG });
      await dialog.getByLabel('Licença (por exemplo “minha”, CC BY)').fill('minha');
      if (process.env.SHOTS && k === 0) await page.screenshot({ path: `${process.env.SHOTS}/step.png` });
      await dialog.getByRole('button', { name: 'Voltar às opções' }).click();
      await expect(option.getByRole('button', { name: `Trocar a figura da opção ${k + 1}` }).locator('img')).toBeVisible();
      await option.getByLabel('Esta resposta vai para').selectOption({ label: goes });
    }
    await expect(dialog.getByText('Toda opção precisa de uma figura.')).toBeHidden();
    // The park is the last scene; the beach would go on to the park unless told otherwise.
    await dialog.getByRole('button', { name: 'Pronto' }).click();
    await expect(page.locator('[data-question-button]').first()).toHaveText('Pergunta: 2 opções');

    // The beach leads on to the park by default: the map counts it, and says all is well.
    await page.locator('[data-story-map-button]').filter({ visible: true }).click();
    const map = page.getByRole('dialog', { name: 'Mapa da história' });
    await expect(map.getByText('Toda cena pode ser alcançada, e todo caminho chega a um fim.')).toBeVisible();
    await map.getByRole('button', { name: /fechar/i }).click();

    // The save button lives in the História tab of the side panel.
    await page.locator('[data-tour="tab-historia"]').click();
    await page.getByRole('button', { name: /atualizar história|salvar história/i }).click();
    await expect.poll(async () => {
      const saved = await (await request.get(`${API_BASE}/api/story/${storyId}`, { headers: auth })).json();
      return saved.flow;
    }, { timeout: 20000 }).toBe('branching');
    const saved = await (await request.get(`${API_BASE}/api/story/${storyId}`, { headers: auth })).json();
    const [first, beach, park] = saved.scenes;
    expect(first.interaction.prompt.pt.text).toBe('Para onde vamos?');
    expect(first.interaction.options.map((o) => [o.label.pt.text, o.next, o.pictogram.license])).toEqual([
      ['Praia', beach.nodeId, 'minha'],
      ['Parque', park.nodeId, 'minha'],
    ]);
    // A scene that just goes on sends nothing.
    expect(beach.interaction?.kind ?? 'none').toBe('none');
  });

  test('yes or no comes with its pictures: the author only says where each answer leads', async ({ page, request }) => {
    test.setTimeout(90_000);
    const { storyId, auth } = await openStory(page, request);
    await page.locator('[data-question-button]').first().click();
    const dialog = page.getByRole('dialog', { name: 'No fim desta cena' });
    await dialog.getByLabel('Sim ou não').check();
    await dialog.getByLabel('A pergunta, dita depois da narração').fill('Vamos à praia?');
    const options = dialog.locator('ol > li');
    for (const k of [0, 1]) await expect(options.nth(k).getByRole('button', { name: `Trocar a figura da opção ${k + 1}` }).locator('img')).toBeVisible();
    await expect(dialog.getByText('Toda opção precisa de uma figura.')).toBeHidden();
    await options.nth(0).getByLabel('Esta resposta vai para').selectOption({ label: '2. Praia' });
    await options.nth(1).getByLabel('Esta resposta vai para').selectOption({ label: '3. Parque' });
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/yesno.png` });
    await dialog.getByRole('button', { name: 'Pronto' }).click();
    await expect(page.locator('[data-question-button]').first()).toHaveText('Pergunta: sim ou não');

    await page.locator('[data-tour="tab-historia"]').click();
    await page.getByRole('button', { name: /atualizar história|salvar história/i }).click();
    await expect.poll(async () => {
      const saved = await (await request.get(`${API_BASE}/api/story/${storyId}`, { headers: auth })).json();
      return saved.flow;
    }, { timeout: 20000 }).toBe('branching');
    const saved = await (await request.get(`${API_BASE}/api/story/${storyId}`, { headers: auth })).json();
    expect(saved.scenes[0].interaction.options.map((o) => [o.label.pt.text, o.pictogram.source, new URL(o.pictogram.url).pathname])).toEqual([
      ['Sim', 'upload', '/pictograms/yes.svg'],
      ['Não', 'upload', '/pictograms/no.svg'],
    ]);
  });

  test('closing the dialog without "Done" leaves the scene as it was', async ({ page, request }) => {
    test.setTimeout(60_000);
    await openStory(page, request);
    await page.locator('[data-question-button]').first().click();
    const dialog = page.getByRole('dialog', { name: 'No fim desta cena' });
    await dialog.getByLabel('Sim ou não').check();
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
    await expect(page.locator('[data-question-button]').first()).toHaveText('Segue para a próxima cena');
    await expect(page.locator('[data-story-map-button]')).toHaveCount(0);
  });

  // The dialog used to grow and shrink as the kind changed, under the
  // author's pointer. It opens at one size, on a desk and on a phone, and each
  // kind says what it does.
  for (const [name, viewport] of [['desk', { width: 1280, height: 800 }], ['phone', { width: 390, height: 844 }]]) {
    test(`the question dialog keeps one size while the kind changes (${name})`, async ({ page, request }) => {
      test.setTimeout(90_000);
      await page.setViewportSize(viewport);
      await openStory(page, request);
      if (name === 'phone') await page.getByRole('button', { name: 'História', exact: true }).click();
      await page.locator('[data-question-button]').filter({ visible: true }).first().click();
      const dialog = page.getByRole('dialog', { name: 'No fim desta cena' });
      await expect(dialog.getByLabel('Segue')).toBeChecked();
      await expect(dialog.getByText('A história segue sozinha depois da narração.')).toBeVisible();
      await expect(dialog.getByLabel('Escolher uma figura')).toHaveAccessibleDescription(/De 2 a 3 cartões/);

      const first = await dialog.boundingBox();
      expect(first.x).toBeGreaterThanOrEqual(0);
      expect(first.x + first.width).toBeLessThanOrEqual(viewport.width);
      expect(first.y + first.height).toBeLessThanOrEqual(viewport.height);
      for (const kind of ['Tocar no personagem', 'Escolher uma figura', 'Sim ou não', 'Segue']) {
        await dialog.getByLabel(kind).check();
        expect(await dialog.boundingBox()).toEqual(first);
        // Nothing wider than the dialog, and the buttons always in reach.
        expect(await dialog.evaluate((d) => [...d.querySelectorAll('*')].every((e) => e.scrollWidth <= e.clientWidth + 1 || getComputedStyle(e).overflowX !== 'visible' || e.getBoundingClientRect().right <= d.getBoundingClientRect().right + 1))).toBe(true);
        await expect(dialog.getByRole('button', { name: 'Pronto' })).toBeInViewport();
        if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/q-${name}-${kind.split(' ')[0]}.png` });
      }
    });
  }

  // A finger needs room, and a phone on its side has little height. Measured
  // before: targets of 22-38 px, and 170 of 322 px left between title and buttons.
  test.describe('on a touch screen on its side', () => {
    test.use({ viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true });

    test('every control is at least 44 px, and the dialog keeps its margins', async ({ page, request }) => {
      test.setTimeout(90_000);
      await openStory(page, request);
      const question = page.locator('[data-question-button]').filter({ visible: true }).first();
      if (!(await question.isVisible().catch(() => false))) await page.getByRole('button', { name: 'História', exact: true }).tap();
      await question.tap();
      const dialog = page.getByRole('dialog', { name: 'No fim desta cena' });
      await dialog.getByLabel('Sim ou não').check();
      await expect(dialog.locator('ol img')).toHaveCount(2);
      const seen = await dialog.evaluate((d) => {
        const box = d.getBoundingClientRect();
        const small = [...d.querySelectorAll('button, select, input, textarea')]
          .filter((e) => e.type !== 'radio' && e.type !== 'file' && e.getBoundingClientRect().height > 0)
          .filter((e) => { const r = e.getBoundingClientRect(); return r.height < 44 || r.width < 44; })
          .map((e) => e.getAttribute('aria-label') || e.innerText || e.tagName);
        return { small, margins: [box.left, innerWidth - box.right, box.top, innerHeight - box.bottom], middle: d.children[1].clientHeight };
      });
      expect(seen.small).toEqual([]);
      for (const m of seen.margins) expect(m).toBeGreaterThanOrEqual(12);
      expect(seen.middle).toBeGreaterThanOrEqual(200);
      await expect(dialog.getByRole('button', { name: 'Pronto' })).toBeInViewport();
    });
  });
});
