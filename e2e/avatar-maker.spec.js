const { test, expect } = require('./fixtures');
const { gridGlb } = require('./glb');
const AxeBuilder = require('@axe-core/playwright').default;

// The off-menu page that makes a character (/teste/avatar). The real files come
// from another site, so what the faces look like was judged by eye; the rules
// are in utils/avatarMaker.test.js. Here: a network that fails is said, nothing
// can be saved without a character, and trying again asks for it again.
test('says when the character cannot be fetched, and lets one try again', async ({ page }) => {
  let asked = 0;
  await page.route('https://cdn.jsdelivr.net/**', (route) => { asked += 1; return route.abort(); });
  await page.goto('/teste/avatar');
  const main = page.getByTestId('avatar-maker');
  await expect(main).toHaveAttribute('data-state', 'failed', { timeout: 20_000 });
  await expect(main.getByRole('button', { name: 'Salvar em Meus personagens' })).toBeDisabled();
  const before = asked;
  await main.getByRole('button', { name: 'Tentar de novo' }).click();
  await expect.poll(() => asked).toBeGreaterThan(before);
});

test('a file that is not one of these bodies does not break the page', async ({ page }) => {
  await page.route('https://cdn.jsdelivr.net/**', (route) => route.fulfill({
    headers: { 'Access-Control-Allow-Origin': '*' }, body: gridGlb(4), contentType: 'model/gltf-binary',
  }));
  await page.goto('/teste/avatar');
  const main = page.getByTestId('avatar-maker');
  await expect(main).toHaveAttribute('data-state', 'failed', { timeout: 20_000 });
  // What was chosen is still what is shown as chosen.
  await main.getByRole('group', { name: 'Pele', exact: true }).getByRole('button', { name: 'Pele, opção 7' }).click();
  const seventh = main.getByRole('button', { name: 'Pele, opção 7' });
  await expect(seventh).toHaveAttribute('aria-pressed', 'true');
  await main.getByRole('button', { name: 'Desfazer' }).click();
  await expect(seventh).toHaveAttribute('aria-pressed', 'false');
  await main.getByRole('button', { name: 'Refazer' }).click();
  await expect(seventh).toHaveAttribute('aria-pressed', 'true');
  // Turning it without a mouse, also while there is nothing to turn.
  for (const name of ['Girar para a esquerda', 'Girar para a direita', 'Afastar', 'Aproximar']) await main.getByRole('button', { name }).click();
  // Closing the page loses nothing.
  await page.reload();
  await expect(seventh).toHaveAttribute('aria-pressed', 'true');
});

for (const theme of ['light', 'dark']) {
  test.describe(theme, () => {
    test.use({ theme });
    test(`every choice has a name and enough contrast (${theme})`, async ({ page }) => {
      await page.route('https://cdn.jsdelivr.net/**', (route) => route.abort());
      await page.goto('/teste/avatar');
      await expect(page.getByTestId('avatar-maker')).toHaveAttribute('data-state', 'failed', { timeout: 20_000 });
      const parts = page.getByRole('group', { name: 'O que mudar' });
      for (const part of ['Corpo', 'Rosto', 'Cabelo', 'Roupas']) {
        await parts.getByRole('button', { name: part }).click();
        const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
        expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`)).toEqual([]);
      }
    });
  });
}

// The measured body is made of files of this site, so here it is really built.
test('the other body is built, aged in years, and brought back', async ({ page }) => {
  test.setTimeout(120_000);
  await page.route('https://cdn.jsdelivr.net/**', (route) => route.abort());
  await page.goto('/teste/avatar');
  const main = page.getByTestId('avatar-maker');
  await expect(main).toHaveAttribute('data-state', 'failed', { timeout: 20_000 });
  const which = main.getByRole('group', { name: 'Qual corpo' });
  await which.getByRole('button', { name: 'Novo (MakeHuman)' }).click();
  await expect(main).toHaveAttribute('data-state', 'ready', { timeout: 45_000 });
  await main.getByRole('group', { name: 'Idade' }).getByRole('button', { name: 'Criança' }).click();
  await expect(main.getByText('8 anos')).toBeVisible();
  await expect(main).toHaveAttribute('data-state', 'ready', { timeout: 45_000 });
  for (const part of ['Corpo', 'Rosto', 'Cabelo', 'Roupas']) {
    await main.getByRole('group', { name: 'O que mudar' }).getByRole('button', { name: part }).click();
    const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
    expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`)).toEqual([]);
  }
  await main.getByRole('button', { name: 'Vestido' }).click();
  await expect(main.getByRole('group', { name: 'Calça ou saia' })).toHaveCount(0);
  await expect(main).toHaveAttribute('data-state', 'ready', { timeout: 45_000 });
  await page.reload();
  await expect(which.getByRole('button', { name: 'Novo (MakeHuman)' })).toHaveAttribute('aria-pressed', 'true');
  await which.getByRole('button', { name: 'Atual' }).click();
  await expect(which.getByRole('button', { name: 'Atual' })).toHaveAttribute('aria-pressed', 'true');
  await main.getByRole('group', { name: 'O que mudar' }).getByRole('button', { name: 'Corpo' }).click();
  await expect(main.getByRole('group', { name: 'Idade' }).getByRole('button', { name: 'Criança' })).toHaveAttribute('aria-pressed', 'true');
});
