const { test, expect } = require('./fixtures');

// The landing page is the first thing a poster's QR code can open, on a phone
// that may have no usable GPU. These hold with or without the live 3D stage.
test.describe('landing page', () => {
  test('lets a visitor into the editor without an account', async ({ page }) => {
    await page.goto('/');
    await page.locator('.palco-ato').first().getByRole('link').click();
    await expect(page).toHaveURL(/\/experimentar$/);
  });

  test('the narrator speaks with captions, and stops when asked', async ({ page }) => {
    await page.goto('/');
    const button = page.locator('.botao-voz').first();
    await button.click();
    await expect(button).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('.palco-legenda')).toBeVisible();
    await button.click();
    await expect(button).toHaveAttribute('aria-pressed', 'false');
    await expect(page.locator('.palco-legenda')).toHaveCount(0);
  });

  test('credits both events and the three institutions', async ({ page }) => {
    await page.goto('/');
    for (const name of [/SVR 2026/, /SIBGRAPI 2026/, /UFPE/, /Voxar Labs/, /UPE\)/]) {
      const logo = page.locator('.pesquisa').getByRole('img', { name });
      await logo.scrollIntoViewIfNeeded();
      await expect.poll(() => logo.evaluate((img) => img.naturalWidth)).toBeGreaterThan(0);
    }
  });
});
