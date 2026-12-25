const { test, expect } = require('./fixtures');
const AxeBuilder = require('@axe-core/playwright').default;

// Formalizes the ad-hoc axe-core contrast audit run manually during the
// design-system consolidation (13 accent-color families collapsed to 4, plus
// a full light/dark WCAG AA pass) into a permanent regression suite, so a
// future unmapped color or low-contrast text/background pairing fails CI
// instead of waiting for someone to notice.
//
// Was scoped to the single 'color-contrast' rule, to match what had actually
// been verified by hand at the time. Running the full WCAG AA set turned up
// five nodes in total across every page — a canvas carrying role="img" with no
// name, and four inputs whose labels sat beside them rather than around them,
// so they read as decoration to a screen reader. Both are fixed, so the audit
// no longer has a reason to look away from the rest.
async function contrastViolations(page) {
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze();
  return results.violations;
}

function describe(violations) {
  return violations
    .map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')} — ${v.help}`)
    .join('\n');
}

for (const theme of ['light', 'dark']) {
  test.describe(`axe color-contrast — ${theme} theme — public pages`, () => {
    test.use({ theme });

    test('landing page', async ({ page }) => {
      await page.goto('/');
      await page.waitForLoadState('networkidle');
      const violations = await contrastViolations(page);
      expect(violations, describe(violations)).toEqual([]);
    });

    test('login page', async ({ page }) => {
      await page.goto('/login');
      await page.waitForLoadState('networkidle');
      const violations = await contrastViolations(page);
      expect(violations, describe(violations)).toEqual([]);
    });

    test('AR mode-selection page', async ({ page }) => {
      await page.goto('/ar');
      await page.waitForLoadState('networkidle');
      const violations = await contrastViolations(page);
      expect(violations, describe(violations)).toEqual([]);
    });
  });

  test.describe(`axe color-contrast — ${theme} theme — authenticated pages`, () => {
    test.use({ theme });

    test('stories list', async ({ authedPage }) => {
      await authedPage.goto('/stories');
      await authedPage.waitForLoadState('networkidle');
      const violations = await contrastViolations(authedPage);
      expect(violations, describe(violations)).toEqual([]);
    });

    test('scenes list', async ({ authedPage }) => {
      await authedPage.goto('/scenes');
      await authedPage.waitForLoadState('networkidle');
      const violations = await contrastViolations(authedPage);
      expect(violations, describe(violations)).toEqual([]);
    });

    test('account page', async ({ authedPage }) => {
      await authedPage.goto('/account');
      await authedPage.waitForLoadState('networkidle');
      const violations = await contrastViolations(authedPage);
      expect(violations, describe(violations)).toEqual([]);
    });

    // The editor's 3D viewport keeps a render loop running, so the page never
    // truly reaches networkidle — wait for a concrete UI landmark instead,
    // matching the pattern already used by e2e/contrast.spec.js.
    test('editor — Avatar, Fala, Cena and História tabs', async ({ authedPage }) => {
      await authedPage.goto('/editor');
      await authedPage.locator('[data-tour="tab-fala"]').waitFor();

      const avatarViolations = await contrastViolations(authedPage);
      expect(avatarViolations, describe(avatarViolations)).toEqual([]);

      for (const tab of ['tab-fala', 'tab-cena', 'tab-historia']) {
        await authedPage.locator(`[data-tour="${tab}"]`).click();
        const violations = await contrastViolations(authedPage);
        expect(violations, `${tab}: ${describe(violations)}`).toEqual([]);
      }
    });

    // The Fala tab in dialogue mode, filled in: the speakers' coloured chips
    // are fixed colours, which the theme does not remap.
    test('editor — the Fala tab in dialogue mode', async ({ authedPage }) => {
      await authedPage.goto('/editor');
      await authedPage.locator('[data-tour="tab-fala"]').click();
      await authedPage.getByRole('radio', { name: /^diálogo$/i }).click();
      const panel = authedPage.getByTestId('dialogue-panel');
      await panel.getByRole('button', { name: /adicionar o personagem 2/i }).click();
      const setup = authedPage.getByTestId('second-setup');
      let violations = await contrastViolations(authedPage);
      expect(violations, `chooser: ${describe(violations)}`).toEqual([]);
      await setup.getByRole('button', { name: /camiseta branca/i }).click();
      violations = await contrastViolations(authedPage);
      expect(violations, `second character: ${describe(violations)}`).toEqual([]);
      await setup.getByRole('button', { name: /escrever as falas/i }).click();
      await panel.getByRole('button', { name: /personagem 1 fala/i }).click();
      await panel.getByRole('button', { name: /personagem 2 fala/i }).click();
      await panel.getByTestId('dialogue-line').nth(1).locator('textarea').fill('Uma fala');
      violations = await contrastViolations(authedPage);
      expect(violations, describe(violations)).toEqual([]);
    });
  });
}
