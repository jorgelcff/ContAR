const { test, expect } = require('./fixtures');

// The off-menu page that shows a mouth moved by volume beside one moved sound
// by sound (/teste/boca). What the faces look like is for a person to judge:
// this checks that the avatar loads, the voice is asked for once, and the
// sounds that came with it are played.
test('the mouth page shows each sound, and says a sentence with the voice’s own timing', async ({ authedPage: page }) => {
  test.setTimeout(90_000);
  const asked = [];
  const silence = Buffer.alloc(44 + 16000);
  silence.write('RIFF', 0); silence.writeUInt32LE(36 + 16000, 4); silence.write('WAVEfmt ', 8);
  silence.writeUInt32LE(16, 16); silence.writeUInt16LE(1, 20); silence.writeUInt16LE(1, 22);
  silence.writeUInt32LE(8000, 24); silence.writeUInt32LE(16000, 28); silence.writeUInt16LE(2, 32);
  silence.writeUInt16LE(16, 34); silence.write('data', 36); silence.writeUInt32LE(16000, 40);
  await page.route('**/api/tts/generate', (route) => {
    asked.push(route.request().postDataJSON().text);
    return route.fulfill({ json: { audioBase64: silence.toString('base64'), visemeTimeline: [{ start: 0, end: 0.5, value: 'B' }, { start: 0.5, end: 1, value: 'A' }], sentenceTimeline: [] } });
  });
  await page.goto('/teste/boca');
  const main = page.getByTestId('mouth-test');
  await expect(main).toHaveAttribute('data-kind', 'visemes', { timeout: 40_000 });
  const lips = main.getByRole('button', { name: 'P · B · M' });
  await lips.click();
  await expect(lips).toHaveAttribute('aria-pressed', 'true');

  const speak = main.getByRole('button', { name: /^falar$/i });
  await speak.click();
  await expect(lips).toHaveAttribute('aria-pressed', 'false');
  await expect.poll(() => main.locator('audio').evaluate((a) => a.ended), { timeout: 15_000 }).toBe(true);
  // The same sentence again is the same recording.
  await speak.click();
  await expect.poll(() => main.locator('audio').evaluate((a) => a.currentTime > 0)).toBe(true);
  expect(asked).toHaveLength(1);
});
