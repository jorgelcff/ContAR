const { test, expect } = require('./fixtures');

// The off-menu page that measures a device with one and with two characters
// (/teste/fps). Headless Chromium draws on the CPU, so the numbers here say
// nothing about a phone: this only checks that both runs happen and end in a
// verdict, with two characters really on stage for the second.
test('the frame rate page measures one character, then two, and says what it found', async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto('/teste/fps?seconds=2');
  const panel = page.getByTestId('fps-panel');
  await panel.getByRole('button', { name: /começar a medição/i }).click();
  await expect(page.locator('[data-characters]')).toHaveAttribute('data-characters', '2', { timeout: 60_000 });
  await expect(page.getByTestId('fps-verdict')).toBeVisible({ timeout: 60_000 });
  for (const key of ['one', 'two']) {
    const average = await page.getByTestId(`fps-${key}`).locator('td').first().textContent();
    expect(Number(average)).toBeGreaterThan(0);
  }
  await expect(panel.getByRole('button', { name: /medir de novo/i })).toBeEnabled();
});

// Pressed during the download, the button used to accept a run whose start
// nobody could tell: it now waits for the character.
test('the measuring button waits for the character to load', async ({ page }) => {
  test.setTimeout(90_000);
  let release;
  const held = new Promise((resolve) => { release = resolve; });
  await page.route(/\.glb(\?|$)/, async (route) => { await held; await route.continue(); });
  await page.goto('/teste/fps?seconds=2');
  const panel = page.getByTestId('fps-panel');
  await expect(panel.getByRole('button', { name: /carregando os personagens/i })).toBeDisabled();
  release();
  await expect(panel.getByRole('button', { name: /começar a medição/i })).toBeEnabled({ timeout: 60_000 });
});

test('without its model, the page says so and does not measure', async ({ page }) => {
  await page.route(/\.glb(\?|$)/, (route) => route.abort());
  await page.goto('/teste/fps?seconds=2');
  const panel = page.getByTestId('fps-panel');
  await expect(panel.getByRole('alert')).toBeVisible({ timeout: 30_000 });
  await expect(panel.getByRole('button', { name: /começar a medição/i })).toBeDisabled();
});
