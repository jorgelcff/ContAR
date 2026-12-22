import { describe, expect, it, vi } from 'vitest';
import { enterFullscreen, exitFullscreen, canGoFullscreen } from './fullscreen';

const fakeDoc = ({ enabled = true, inFullscreen = false, refuse = false } = {}) => {
  const doc = {
    fullscreenEnabled: enabled,
    fullscreenElement: inFullscreen ? {} : null,
    exitFullscreen: vi.fn(async () => { doc.fullscreenElement = null; }),
    documentElement: {
      requestFullscreen: vi.fn(async () => {
        if (refuse) throw new TypeError('Permissions check failed');
        doc.fullscreenElement = doc.documentElement;
      }),
    },
  };
  return doc;
};

describe('fullscreen', () => {
  it('asks for full screen with the browser bars hidden', async () => {
    const doc = fakeDoc();
    expect(await enterFullscreen(doc)).toBe(true);
    expect(doc.documentElement.requestFullscreen).toHaveBeenCalledWith({ navigationUI: 'hide' });
  });

  it('does nothing where pages cannot have it (Safari on iPhone)', async () => {
    const doc = fakeDoc({ enabled: false });
    delete doc.documentElement.requestFullscreen;
    expect(canGoFullscreen(doc)).toBe(false);
    expect(await enterFullscreen(doc)).toBe(false);
  });

  it('answers false instead of throwing when the browser refuses', async () => {
    expect(await enterFullscreen(fakeDoc({ refuse: true }))).toBe(false);
  });

  it('does not ask twice', async () => {
    const doc = fakeDoc({ inFullscreen: true });
    expect(await enterFullscreen(doc)).toBe(true);
    expect(doc.documentElement.requestFullscreen).not.toHaveBeenCalled();
  });

  it('leaves only when in it', async () => {
    const outside = fakeDoc();
    await exitFullscreen(outside);
    expect(outside.exitFullscreen).not.toHaveBeenCalled();
    const inside = fakeDoc({ inFullscreen: true });
    await exitFullscreen(inside);
    expect(inside.exitFullscreen).toHaveBeenCalled();
  });
});
