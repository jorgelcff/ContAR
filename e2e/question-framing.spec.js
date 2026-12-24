const { test, expect, registerUser } = require('./fixtures');
const { API_BASE, APP_BASE } = require('./config');

// On a phone the answers covered both characters and the last words. During a
// question the words leave a small stage and stay on a large one
// (frontend/src/utils/stageFraming.js has the picture's own numbers).
const words = (text) => ({ pt: { text, audioUrl: '' } });
const picture = { source: 'upload', url: `${APP_BASE}/logo/contar-logo-negativo.svg`, license: '', credit: 'Pictograms author: Sergio Palao. Origin: ARASAAC (http://www.arasaac.org). License: CC (BY-NC-SA). Owner: Government of Aragon (Spain)' };
const option = (optionId, text) => ({ optionId, next: 'end', label: words(text), pictogram: picture });
const MODEL = `${APP_BASE}/default_model.glb`;

async function publish(request) {
  const headers = { Authorization: `Bearer ${(await registerUser(request)).token}` };
  const at = (x) => ({ position: [x, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1] });
  const scene = await request.post(`${API_BASE}/api/scene`, {
    headers,
    data: {
      metadata: { title: 'Convite' },
      content: {
        avatar: { modelUrl: MODEL, transform: at(-0.4) },
        avatar2: { modelUrl: MODEL, posePreset: 'idle', transform: at(0.4) },
        narrative: { text: '', language: 'pt' },
        dialogue: [{ speaker: 1, line: words('Quer jogar comigo?') }],
      },
    },
  });
  const { sceneId } = await scene.json();
  const saved = await request.post(`${API_BASE}/api/story`, {
    headers,
    data: {
      metadata: { title: 'Convite', description: 'Dois personagens conversam em turnos e quem assiste escolhe o que acontece. Demonstração.' },
      scenes: [{ sceneId, order: 0, nodeId: 'aaaa', interaction: {
        kind: 'choice', prompt: words('O que ele pode responder?'),
        options: [option('simm', 'Sim, quero'), option('naoo', 'Hoje não, obrigado'), option('qual', 'Perguntar qual é o jogo')],
      } }],
    },
  });
  const { storyId, problems } = await saved.json();
  expect(problems).toEqual([]);
  await request.put(`${API_BASE}/api/story/${storyId}/publish`, { headers, data: { isPublic: true } });
  return storyId;
}

for (const [name, viewport, stays] of [['a phone', { width: 360, height: 720 }, false], ['a computer', { width: 1280, height: 800 }, true]]) {
  test(`the answers on ${name}: the last words ${stays ? 'stay, above them' : 'make room for the characters'}`, async ({ page, request }) => {
    test.setTimeout(90_000);
    await page.setViewportSize(viewport);
    await page.goto(`/story/${await publish(request)}`);
    await expect(page.locator('[data-characters]')).toHaveAttribute('data-characters', '2', { timeout: 30_000 });
    await page.getByRole('button', { name: /começar/i }).first().click();
    const bubble = page.getByTestId('narration-bubble');
    await expect(bubble).toBeVisible({ timeout: 20_000 });
    const question = page.getByRole('group', { name: 'O que ele pode responder?' });
    await expect(question.locator('.escolha-cartao')).toHaveCount(3, { timeout: 30_000 });
    // The picture eases into place, slowly without a GPU.
    await page.waitForTimeout(4000);
    if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}-${viewport.width}.png` });
    if (!stays) { await expect(bubble).toHaveCount(0); return; }
    const words = await bubble.boundingBox();
    expect(words.y + words.height).toBeLessThan((await question.boundingBox()).y);
  });
}
