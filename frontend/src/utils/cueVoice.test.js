import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createCueVoice } from './cueVoice';

function fakes() {
  const spoken = [];
  const audios = [];
  const speech = {
    speak: vi.fn((u) => spoken.push(u)),
    cancel: vi.fn(),
  };
  function Utterance(text) { this.text = text; }
  const makeAudio = () => {
    const audio = { play: vi.fn(() => Promise.resolve()), pause: vi.fn() };
    audios.push(audio);
    return audio;
  };
  return { spoken, audios, speech, Utterance, voice: createCueVoice({ speech, Utterance, makeAudio }) };
}

describe('the voice of a question', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('plays nothing when muted or at volume 0, and is done at once', async () => {
    const { voice, spoken, audios } = fakes();
    await voice.say({ text: 'praia', audioUrl: 'https://x/a.mp3' }, { muted: true });
    await voice.say({ text: 'praia' }, { volume: 0 });
    expect([spoken.length, audios.length]).toEqual([0, 0]);
  });

  it('plays the recording at the player volume, and ends when it ends', async () => {
    const { voice, audios, spoken } = fakes();
    const done = vi.fn();
    voice.say({ text: 'praia', audioUrl: 'https://x/a.mp3' }, { volume: 0.4 }).then(done);
    expect(audios[0]).toMatchObject({ src: 'https://x/a.mp3', volume: 0.4 });
    expect(spoken).toHaveLength(0);
    audios[0].onended();
    await Promise.resolve();
    expect(done).toHaveBeenCalled();
  });

  it('reads the text in the story language when there is no recording', () => {
    const { voice, spoken } = fakes();
    voice.say({ text: 'parque', lang: 'pt' }, { volume: 1 });
    expect(spoken[0]).toMatchObject({ text: 'parque', lang: 'pt', volume: 1 });
  });

  it('cuts the one before when asked for another', async () => {
    const { voice, audios } = fakes();
    const first = vi.fn();
    voice.say({ audioUrl: 'https://x/1.mp3' }).then(first);
    voice.say({ audioUrl: 'https://x/2.mp3' });
    await Promise.resolve();
    expect(first).toHaveBeenCalled();
    expect(audios[0].pause).toHaveBeenCalled();
  });

  it('gives up on a voice that never says it ended', async () => {
    const { voice } = fakes();
    const done = vi.fn();
    voice.say({ text: 'oi' }).then(done);
    await vi.advanceTimersByTimeAsync(15000);
    expect(done).toHaveBeenCalled();
  });
});
