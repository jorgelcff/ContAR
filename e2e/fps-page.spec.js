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
