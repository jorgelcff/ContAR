import { expect, it } from 'vitest';
import { holdStage, stageHeld } from './stagePause';

it('draws again only when everyone has let go, however often each does', () => {
  const [a, b] = [holdStage(), holdStage()];
  a(); a();
  expect(stageHeld()).toBe(true);
  b();
  expect(stageHeld()).toBe(false);
});
