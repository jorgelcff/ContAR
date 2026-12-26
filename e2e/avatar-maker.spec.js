const { test, expect } = require('./fixtures');
const AxeBuilder = require('@axe-core/playwright').default;

// The off-menu page that makes a character (/teste/avatar). What the faces look
// like was judged by eye; the rules are in utils/human.test.js. Here: a network
// that fails is said, nothing can be saved without a character, and trying again
// asks for it again.
const PARTS = '**/characters/human/*.bin';
test('says when the character cannot be fetched, and lets one try again', async ({ page }) => {
  let asked = 0;
  await page.route(PARTS, (route) => { asked += 1; return route.abort(); });
  await page.goto('/teste/avatar');
  const main = page.getByTestId('avatar-maker');
  await expect(main).toHaveAttribute('data-state', 'failed', { timeout: 20_000 });
  await expect(main.getByRole('button', { name: 'Salvar em Meus personagens' })).toBeDisabled();
  const before = asked;
  await main.getByRole('button', { name: 'Tentar de novo' }).click();
  await expect.poll(() => asked).toBeGreaterThan(before);
});

test('a server that answers with a page instead of the body does not break this one', async ({ page }) => {
  await page.route(PARTS, (route) => route.fulfill({ body: '<!doctype html>', contentType: 'text/html' }));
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
      await page.route(PARTS, (route) => route.abort());
      await page.goto('/teste/avatar');
      await expect(page.getByTestId('avatar-maker')).toHaveAttribute('data-state', 'failed', { timeout: 20_000 });
      const parts = page.getByRole('group', { name: 'O que mudar' });
      for (const part of ['Corpo', 'Rosto', 'Cabelo', 'Roupas', 'Acessórios']) {
        await parts.getByRole('button', { name: part }).click();
        const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
        expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`)).toEqual([]);
      }
    });
  });
}

test('is built from files of this site only, aged in years, and kept', async ({ page }) => {
  test.setTimeout(120_000);
  let outside = 0;
  await page.route('https://cdn.jsdelivr.net/**', (route) => { outside += 1; return route.abort(); });
  await page.goto('/teste/avatar');
  const main = page.getByTestId('avatar-maker');
  await expect(main).toHaveAttribute('data-state', 'ready', { timeout: 45_000 });
  await main.getByRole('group', { name: 'Idade' }).getByRole('button', { name: 'Criança' }).click();
  await expect(main.getByText('8 anos')).toBeVisible();
  await expect(main).toHaveAttribute('data-state', 'ready', { timeout: 45_000 });
  for (const part of ['Corpo', 'Rosto', 'Cabelo', 'Roupas', 'Acessórios']) {
    await main.getByRole('group', { name: 'O que mudar' }).getByRole('button', { name: part }).click();
    const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
    expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`)).toEqual([]);
  }
  // Hair is shown one kind at a time, and what can be adjusted follows the style.
  await main.getByRole('group', { name: 'O que mudar' }).getByRole('button', { name: 'Cabelo' }).click();
  await main.getByRole('group', { name: 'Tipo de cabelo' }).getByRole('button', { name: 'Longos' }).click();
  await main.getByRole('button', { name: 'Longo ondulado' }).click();
  const long = main.getByRole('slider', { name: 'Comprimento' });
  await long.fill('0.5');
  await expect(long).toHaveAttribute('aria-valuetext', 'mais longo');
  await expect(main).toHaveAttribute('data-state', 'ready', { timeout: 45_000 });
  await main.getByRole('group', { name: 'Tipo de cabelo' }).getByRole('button', { name: 'Curtos ou sem cabelo' }).click();
  await main.getByRole('button', { name: 'Sem cabelo', exact: true }).click();
  await expect(long).toHaveCount(0);
  await main.getByRole('group', { name: 'O que mudar' }).getByRole('button', { name: 'Acessórios' }).click();
  // What goes on is listed, and comes off from there.
  const worn = main.getByRole('group', { name: 'O que o personagem está usando' });
  await main.getByRole('button', { name: 'Óculos', exact: true }).click();
  await worn.getByRole('button', { name: 'Tirar: Óculos', exact: true }).click();
  await expect(main.getByRole('button', { name: 'Óculos', exact: true })).toHaveAttribute('aria-pressed', 'false');
  await main.getByRole('group', { name: 'O que mudar' }).getByRole('button', { name: 'Roupas' }).click();
  await main.getByRole('button', { name: 'Vestido' }).click();
  await expect(main.getByRole('group', { name: 'Calça ou saia' })).toHaveCount(0);
  await expect(main).toHaveAttribute('data-state', 'ready', { timeout: 45_000 });
  await page.reload();
  await expect(main.getByRole('group', { name: 'Idade' }).getByRole('button', { name: 'Criança' })).toHaveAttribute('aria-pressed', 'true');
  await expect(main).toHaveAttribute('data-state', 'ready', { timeout: 45_000 });
  expect(outside).toBe(0);
});
