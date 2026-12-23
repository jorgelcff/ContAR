import { describe, expect, it } from 'vitest';
import { profileDrift, withDrift } from './profileDrift';

/** As usePlayback records it: what applied. */
const applied = (over = {}) => ({
  calm: false, manualAdvance: false, muted: false, speechRate: 1, motionRate: 1, captions: 'author',
  confirmChoice: false, remindSeconds: 20, ...over,
});
const settings = (s, t = 0) => ({ type: 'settings', scene: 0, t, settings: s });

describe('what changed during a session', () => {
  it('is nothing when the session played the profile as it is', () => {
    expect(profileDrift(null, [settings(applied())])).toEqual({});
    const calmOne = { calm: true, speechRate: 0.7 };
    // Calm makes the two choices of interactive stories: that is no change.
    expect(profileDrift(calmOne, [settings(applied({ calm: true, speechRate: 0.7, confirmChoice: true, remindSeconds: 0 }))])).toEqual({});
  });

  it('is what the last settings say, not the first', () => {
    const events = [settings(applied()), { type: 'scene_started', scene: 0, t: 1 }, settings(applied({ captions: 'subtitle', remindSeconds: 40 }), 9)];
    expect(profileDrift({}, events)).toEqual({ captions: 'subtitle', remindSeconds: 40 });
  });

  it('counts turning calm off as one change, when the profile leaves the choices to calm', () => {
    expect(profileDrift({ calm: true }, [settings(applied({ calm: false }))])).toEqual({ calm: false });
    // Chosen in the profile, they are compared as they are.
    expect(profileDrift({ calm: true, confirmChoice: true }, [settings(applied({ calm: false }))])).toEqual({ calm: false, confirmChoice: false });
  });

  it('is nothing without a settings event at all', () => {
    expect(profileDrift({ calm: true }, [{ type: 'scene_started', scene: 0, t: 0 }])).toEqual({});
    expect(profileDrift({ calm: true }, undefined)).toEqual({});
  });

  it('goes into the profile without losing what was there', () => {
    const next = withDrift({ calm: true, volume: 0.4 }, { speechRate: 0.8, confirmChoice: false });
    expect(next).toMatchObject({ calm: true, volume: 0.4, speechRate: 0.8, confirmChoice: false });
  });
});
