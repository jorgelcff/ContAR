import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ENVELOPE_RATE, loadEnvelope } from './narrationMouth';
import { createSpeechMouth, readMouth, SHUT, spokenShare } from './speechMouth';

// One second of voice, one of pause, one of voice.
const curve = Float32Array.from({ length: 3 * ENVELOPE_RATE }, (_, i) => (i < ENVELOPE_RATE || i >= 2 * ENVELOPE_RATE ? 1 : 0));

const playing = (time, src = 'http://x/voice.mp3') => ({ src, currentSrc: src, paused: false, ended: false, currentTime: time });

describe('how much has been said', () => {
  it('stands still during a pause', () => {
    expect(spokenShare(curve, 0.5)).toBeCloseTo(0.25, 1);
    expect(spokenShare(curve, 1.2)).toBeCloseTo(0.5, 2);
    expect(spokenShare(curve, 1.9)).toBeCloseTo(0.5, 2);
    expect(spokenShare(curve, 2.5)).toBeCloseTo(0.75, 1);
    expect(spokenShare(curve, 99)).toBe(1);
    expect(spokenShare(new Float32Array(10), 0.1)).toBe(0);
  });
});

describe('the mouth of whoever speaks', () => {
  beforeEach(() => {
    // The file is the curve above: a loud second, a silent one, a loud one.
    const rate = 6000;
    const samples = Float32Array.from({ length: 3 * rate }, (_, i) => (i < rate || i >= 2 * rate ? (i % 2 ? 0.5 : -0.5) : 0));
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve({ ok: true, arrayBuffer: () => new ArrayBuffer(8) })));
    vi.stubGlobal('window', {
      OfflineAudioContext: class {
        decodeAudioData() {
          return Promise.resolve({ numberOfChannels: 1, sampleRate: rate, getChannelData: () => samples });
        }
      },
    });
  });
  afterEach(() => vi.unstubAllGlobals());

  it('says the sound measured at that moment', () => {
    const mouth = createSpeechMouth();
    const words = { track: 'X10B10A20', text: 'outra coisa' };
    expect(mouth.read(playing(0.15), null, words, 1).sound).toBe('B');
    expect(mouth.read(playing(0.25), null, words, 1.1).sound).toBe('A');
    expect(mouth.read(playing(0.9), null, words, 1.2).sound).toBe('X');
  });

  it('shows the lips meeting even when that falls between two frames', () => {
    // A 40 ms "b" at 0.10 s, on a phone drawing 12 frames a second.
    const words = { track: 'A10B4A80' };
    const mouth = createSpeechMouth();
    const at = (t) => mouth.read(playing(t), null, words, 1 + t).sound;
    expect([0.08, 0.16, 0.24].map(at)).toEqual(['A', 'B', 'A']);
    // Seen already: not a second time. And a jump over it is not a slow frame.
    expect([0.02, 0.12, 0.2].map(at)).toEqual(['A', 'B', 'A']);
    expect([0.01, 0.7].map(at)).toEqual(['A', 'A']);
  });

  it('spreads the words over the voice when nothing was measured', async () => {
    await loadEnvelope('http://x/guess.mp3');
    const mouth = createSpeechMouth();
    const words = { text: 'mmmm uuuu' };
    const at = (t) => mouth.read(playing(t, 'http://x/guess.mp3'), null, words, 100 + t).sound;
    expect(at(0.3)).toBe('B');
    // The pause is silence, not the middle of the words.
    for (let t = 1.05; t < 1.9; t += 0.05) at(t);
    expect(at(1.9)).toBe('X');
    expect(at(2.7)).toBe('F');
  });

  it('follows the volume alone with no words, and until the file is heard', () => {
    const mouth = createSpeechMouth();
    expect(mouth.read(playing(0.2, 'http://x/new.mp3'), null, null, 1).sound).toBe(null);
    expect(mouth.read(playing(0.2, 'http://x/new2.mp3'), null, { text: 'oi' }, 1.1).sound).toBe(null);
  });

  it('is shut when nobody is speaking', () => {
    const mouth = createSpeechMouth();
    expect(mouth.read({ ...playing(0.15), paused: true }, null, { track: 'A50' }, 1).sound).toBe('X');
    // Asked to play, with nothing downloaded to play yet.
    expect(mouth.read({ ...playing(0), readyState: 1 }, null, { track: 'A50' }, 1.1).sound).toBe('X');
  });
});

describe('the mouth in the 2D view', () => {
  const cues = [{ start: 0, end: 1, value: 'A', measured: true }];
  const frame = (more) => readMouth({ mouth: createSpeechMouth(), cues, bySound: true, time: 0.5, ...more });

  it('follows the browser\'s own voice, and lets go when it ends', () => {
    // It has no file: the clock goes back to 0 and the cues stay loaded, which
    // once held the first sound on the face for good.
    expect(frame({ browserVoice: true })).toEqual({ sound: 'A', level: 1 });
    expect(frame({ browserVoice: false, time: 0 })).toBe(null);
  });

  it('leaves a paused recording and a microphone alone', () => {
    expect(frame({ audio: { ...playing(0.5), paused: true } })).toBe(null);
    expect(frame({ analyser: {} })).toBe(null);
  });

  it('starts from a shut mouth', () => expect(SHUT).toEqual({ sound: 'X', level: 0 }));
});
