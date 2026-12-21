import { describe, expect, it } from 'vitest';
import { ANIMATED_PRESETS } from './posePresets';
import { DEFAULT_PREFS, calmPreset, captionMode, cleanPrefs } from './viewerPrefs';

describe('cleanPrefs', () => {
  it('gives the defaults for nothing, or for nonsense', () => {
    for (const junk of [undefined, null, 'x', [], { speechRate: 'fast', captions: 'huge', calm: 1 }]) {
      expect(cleanPrefs(junk)).toEqual(DEFAULT_PREFS);
    }
  });

  it('keeps what is valid, bounds what is not, drops what it does not know', () => {
    expect(cleanPrefs({ speechRate: 0.8, volume: 7, motionRate: 0, muted: true, calm: false, old: 1 }))
      .toEqual({ ...DEFAULT_PREFS, speechRate: 0.8, volume: 1, motionRate: 0.5, muted: true, calm: false });
  });
});

describe('captionMode', () => {
  it('is the author’s unless the visitor chose', () => {
    expect(captionMode('author', 'bubble')).toBe('bubble');
    expect(captionMode('none', 'bubble')).toBe('none');
    expect(captionMode('subtitle', 'none')).toBe('subtitle');
  });
});

describe('calmPreset', () => {
  it('leaves nothing that travels, dances or gestures widely', () => {
    for (const preset of ANIMATED_PRESETS.filter((p) => p !== 'sad' && p !== 'sneak')) {
      expect(calmPreset(preset)).toBe('idle');
    }
    expect(calmPreset('clip:3')).toBe('idle');
    expect(calmPreset('speaker_excited')).toBe('speaker_calm');
  });

  it('keeps poses that are already still, which carry the scene’s meaning', () => {
    for (const preset of ['sad', 'think', 'arms_crossed', 'neutral', 'wave']) {
      expect(calmPreset(preset)).toBe(preset);
    }
  });
});
