import { afterEach, describe, expect, it } from 'vitest';
import { useViewerPrefs } from './useViewerPrefs';
import { setPlayAccess } from '../utils/playAccess';
import { DEFAULT_PREFS, PREFS_KEY } from '../utils/viewerPrefs';

const stored = () => JSON.parse(localStorage.getItem(PREFS_KEY) || 'null');

afterEach(() => {
  setPlayAccess(null);
  localStorage.clear();
  useViewerPrefs.getState().reset();
  localStorage.clear();
});

describe('the preferences in a mediated session', () => {
  it('are the child’s, on top of the defaults, not what this device had', () => {
    useViewerPrefs.getState().change({ muted: true, speechRate: 1.4 });
    setPlayAccess({ token: 't', storyId: 's', settings: { calm: true, speechRate: 0.7, confirmChoice: true, remindSeconds: 20 } });
    expect(useViewerPrefs.getState()).toMatchObject({
      ...DEFAULT_PREFS, calm: true, speechRate: 0.7, confirmChoice: true, remindSeconds: 20, muted: false,
    });
  });

  it('change for the session without touching the device’s, which come back after', () => {
    useViewerPrefs.getState().change({ captions: 'bubble' });
    setPlayAccess({ token: 't', storyId: 's', settings: { speechRate: 0.7 } });
    useViewerPrefs.getState().change({ captions: 'subtitle', remindSeconds: 40 });
    expect(useViewerPrefs.getState()).toMatchObject({ captions: 'subtitle', speechRate: 0.7, remindSeconds: 40 });
    expect(stored()).toMatchObject({ captions: 'bubble', speechRate: 1, remindSeconds: null });
    // Going back to the start, in a session, is going back to the child's.
    useViewerPrefs.getState().reset();
    expect(useViewerPrefs.getState()).toMatchObject({ captions: 'author', speechRate: 0.7 });

    setPlayAccess(null);
    expect(useViewerPrefs.getState()).toMatchObject({ captions: 'bubble', speechRate: 1, remindSeconds: null });
  });

  it('are the defaults for a child with no profile', () => {
    useViewerPrefs.getState().change({ volume: 0.2 });
    setPlayAccess({ token: 't', storyId: 's', settings: null });
    expect(useViewerPrefs.getState()).toMatchObject(DEFAULT_PREFS);
  });
});
