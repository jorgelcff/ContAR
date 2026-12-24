import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import usePlayback from './usePlayback';
import { getAppConfig, getPublicStory, getScene } from '../api/sceneApi';
import { useViewerPrefs } from '../store/useViewerPrefs';
import { recorder } from '../store/useRecording';

vi.mock('../api/sceneApi', () => ({ getPublicStory: vi.fn(), getScene: vi.fn(), getAppConfig: vi.fn(async () => ({ dialogue: true })) }));
vi.mock('../store/useRecording', () => ({ recorder: { record: vi.fn() } }));
vi.mock('../utils/animationLibrary', () => ({ preloadPresets: vi.fn() }));

const spoken = { text: 'Olá', audioUrl: 'https://cdn/pt.mp3', language: 'pt' };
const silent = { text: 'Olá', language: 'pt' };

function fakeVoice(over = {}) {
  return {
    duration: 0, loadsBeforeStart: true,
    load: vi.fn(), play: vi.fn(), pause: vi.fn(), stop: vi.fn(), unlock: vi.fn(), setOutput: vi.fn(),
    remaining: vi.fn(() => 0), ...over,
  };
}

/** Mounts a story of these scenes; `set` changes the host's side of the deal. */
async function mount(scenes, options = {}) {
  getPublicStory.mockResolvedValue({
    flow: options.flow,
    scenes: scenes.map(({ sceneId, advanceOn, durationSeconds, transitionText, nodeId, interaction }, order) => (
      { sceneId: sceneId || `s${order}`, order, advanceOn, durationSeconds, transitionText, nodeId, interaction }
    )),
  });
  getScene.mockImplementation(async (id) => {
    const at = scenes.findIndex((scene, i) => (scene.sceneId || `s${i}`) === id);
    const { narrative, avatar2, dialogue } = scenes[at];
    return { sceneId: id, content: { narrative, avatar2, dialogue } };
  });
  const voice = options.voice || fakeVoice();
  const view = renderHook((props) => usePlayback('story', props), {
    initialProps: { language: 'pt', ...options, voice },
  });
  await act(() => vi.advanceTimersByTimeAsync(0));
  return {
    voice,
    get now() { return view.result.current; },
    do: (fn) => act(async () => { fn(view.result.current); await vi.advanceTimersByTimeAsync(0); }),
    wait: (ms) => act(() => vi.advanceTimersByTimeAsync(ms)),
    set: (props) => act(async () => { view.rerender({ language: 'pt', voice, ...options, ...props }); }),
  };
}

beforeEach(() => { vi.useFakeTimers(); useViewerPrefs.getState().reset(); });
const prefer = (prefs) => act(async () => { useViewerPrefs.getState().change(prefs); });
afterEach(() => { vi.useRealTimers(); vi.clearAllMocks(); });

const timed = (seconds, narrative = silent) => ({ advanceOn: 'time', durationSeconds: seconds, narrative });

describe('usePlayback', () => {
  it('waits for the visitor, then goes scene by scene to the end', async () => {
    const story = await mount([timed(5), timed(5)]);
    await story.wait(20000);
    expect(story.now).toMatchObject({ index: 0, hasStarted: false, isPlaying: false });

    await story.do((p) => p.start());
    await story.wait(4900);
    expect(story.now.index).toBe(0);
    await story.wait(300);
    expect(story.now.index).toBe(1);
    // The last scene is a scene: it gets its time before the end.
    await story.wait(4000);
    expect(story.now.hasFinished).toBe(false);
    await story.wait(1300);
    expect(story.now).toMatchObject({ index: 1, hasFinished: true, isPlaying: false });

    await story.do((p) => p.restart());
    expect(story.now).toMatchObject({ index: 0, hasFinished: false, isPlaying: true });
  });

  it('stops counting while paused — in AR a paused timed scene moved on anyway', async () => {
    const story = await mount([timed(5), timed(5)]);
    await story.do((p) => p.start());
    await story.wait(3000);
    await story.do((p) => p.togglePlay());
    await story.wait(60000);
    expect(story.now.index).toBe(0);
    await story.do((p) => p.togglePlay());
    await story.wait(1500);
    expect(story.now.index).toBe(0);
    await story.wait(700);
    expect(story.now.index).toBe(1);
  });

  it('holds the clock and the voice until the character is in place', async () => {
    const story = await mount([timed(5, spoken), timed(5)], { isReady: () => false });
    await story.do((p) => p.start());
    expect(story.voice.unlock).toHaveBeenCalled();
    await story.wait(20000);
    expect(story.voice.play).not.toHaveBeenCalled();
    expect(story.now).toMatchObject({ index: 0, progress: 0 });

    await story.set({ isReady: () => true });
    expect(story.voice.play).toHaveBeenCalled();
    await story.wait(5200);
    expect(story.now.index).toBe(1);
  });

  it('holds a narrated scene until its length is known, then for that long', async () => {
    const story = await mount([{ narrative: spoken, durationSeconds: 4 }, timed(5)]);
    await story.do((p) => p.start());
    await story.wait(9000);
    expect(story.now.index).toBe(0);
    await story.set({ voice: { ...story.voice, duration: 10 } });
    await story.wait(11000);
    expect(story.now.index).toBe(0);
    await story.wait(400);
    expect(story.now.index).toBe(1);
  });

  it('lets a voice that stopped to buffer finish its line', async () => {
    const voice = fakeVoice({ duration: 5, remaining: vi.fn(() => 2) });
    const story = await mount([{ narrative: spoken }, timed(5)], { voice });
    await story.do((p) => p.start());
    await story.wait(9000);
    expect(story.now.index).toBe(0);
    voice.remaining.mockReturnValue(0);
    await story.wait(100);
    expect(story.now.index).toBe(1);
  });

  it('gives up on a narration that never loads — in AR the story stalled for good', async () => {
    const story = await mount([{ narrative: spoken, durationSeconds: 4 }, timed(5)]);
    await story.do((p) => p.start());
    await story.wait(11900);
    expect(story.now.index).toBe(0);
    await story.wait(200);
    await story.wait(4200);
    expect(story.now.index).toBe(1);
  });

  it('plays the same scene twice in a row twice', async () => {
    const story = await mount([{ ...timed(5, spoken), sceneId: 'x' }, { ...timed(5, spoken), sceneId: 'x' }]);
    await story.do((p) => p.start());
    const before = story.voice.load.mock.calls.length;
    await story.do((p) => p.next());
    expect(story.now.index).toBe(1);
    expect(story.voice.load.mock.calls.length).toBe(before + 1);
  });

  it('starts in the language chosen without a word of the original', async () => {
    const both = { ...spoken, translations: { en: { text: 'Hello', audioUrl: 'https://cdn/en.mp3' } } };
    const story = await mount([{ narrative: both }], { language: 'ja' });
    expect(story.now).toMatchObject({ needsLanguageChoice: true, offeredLanguages: ['pt', 'en'] });
    await story.do((p) => p.start({ inLanguage: 'en' }));
    expect(story.now.narration.text).toBe('Hello');
    expect(story.voice.load.mock.lastCall[0].audioUrl).toBe('https://cdn/en.mp3');
    expect(story.voice.play.mock.invocationCallOrder[0])
      .toBeGreaterThan(story.voice.load.mock.invocationCallOrder.at(-1));
  });

  it('stays inside the story', async () => {
    const story = await mount([timed(5), timed(5)]);
    await story.do((p) => p.prev());
    expect(story.now.index).toBe(0);
    await story.do((p) => p.next());
    await story.do((p) => p.next());
    expect(story.now.index).toBe(1);
  });

  it('says what went wrong, and can try again', async () => {
    getPublicStory.mockRejectedValueOnce({ response: { status: 404 } });
    const view = renderHook(() => usePlayback('gone', { voice: fakeVoice() }));
    expect(view.result.current.loading).toBe(true);
    await act(() => vi.advanceTimersByTimeAsync(0));
    expect(view.result.current).toMatchObject({ loading: false, error: 'notFound' });

    getPublicStory.mockResolvedValueOnce({ scenes: [] });
    await act(async () => { view.result.current.reload(); await vi.advanceTimersByTimeAsync(0); });
    expect(view.result.current.error).toBe('');
    expect(view.result.current.story).toBeTruthy();
  });

  describe('the note between two scenes', () => {
    const withNote = { ...timed(5), transitionText: 'Agora vamos para a escola' };

    it('is shown for as long as it takes to read, then gives way', async () => {
      const story = await mount([withNote, timed(5)]);
      await story.do((p) => p.start());
      expect(story.now.transitionNote).toBe('');
      await story.wait(5200);
      expect(story.now).toMatchObject({ index: 0, transitionNote: 'Agora vamos para a escola', isPlaying: false });
      await story.wait(3500);
      expect(story.now.index).toBe(0);
      await story.wait(1200);
      expect(story.now).toMatchObject({ index: 1, transitionNote: '', isPlaying: true });
    });

    it('stays until the button for whoever decides when to go on', async () => {
      await prefer({ manualAdvance: true });
      const story = await mount([withNote, timed(5)]);
      await story.do((p) => p.start());
      await story.wait(5200);
      await story.wait(600000);
      expect(story.now).toMatchObject({ index: 0, transitionNote: 'Agora vamos para a escola' });
      await story.do((p) => p.next());
      expect(story.now.index).toBe(1);
    });

    it('does not stand in the way of someone skipping ahead, nor after the last scene', async () => {
      const story = await mount([withNote, withNote]);
      await story.do((p) => p.start());
      await story.do((p) => p.next());
      expect(story.now).toMatchObject({ index: 1, isWaiting: false });
      await story.wait(5200);
      expect(story.now).toMatchObject({ hasFinished: true, transitionNote: '' });
    });
  });

  describe('as the person watching prefers', () => {
    it('gives slower speech the time it now takes, even changed halfway', async () => {
      const story = await mount([timed(10, spoken), timed(5)]);
      await story.do((p) => p.start());
      await story.wait(5000);
      await prefer({ speechRate: 0.5 });
      expect(story.voice.setOutput).toHaveBeenLastCalledWith({ rate: 0.5, volume: 1 });
      await story.wait(9500);
      expect(story.now.index).toBe(0);
      await story.wait(800);
      expect(story.now.index).toBe(1);
    });

    it('never hurries the reading of a silent scene', async () => {
      await prefer({ speechRate: 1.5 });
      const story = await mount([timed(6), timed(5)]);
      await story.do((p) => p.start());
      await story.wait(5800);
      expect(story.now.index).toBe(0);
    });

    it('mutes without forgetting the volume', async () => {
      await prefer({ volume: 0.4, muted: true });
      const story = await mount([timed(5)]);
      expect(story.voice.setOutput).toHaveBeenLastCalledWith({ rate: 1, volume: 0 });
      await prefer({ muted: false });
      expect(story.voice.setOutput).toHaveBeenLastCalledWith({ rate: 1, volume: 0.4 });
    });

    it('goes on only when asked to, the end included', async () => {
      await prefer({ manualAdvance: true });
      const story = await mount([timed(5), timed(5)]);
      await story.do((p) => p.start());
      await story.wait(5200);
      await story.wait(600000);
      expect(story.now).toMatchObject({ index: 0, isWaiting: true, isPlaying: false });

      // Hearing it again is a whole scene again, and waits again.
      await story.do((p) => p.togglePlay());
      expect(story.now).toMatchObject({ isWaiting: false, isPlaying: true });
      await story.wait(5200);
      expect(story.now).toMatchObject({ index: 0, isWaiting: true });

      await story.do((p) => p.next());
      expect(story.now).toMatchObject({ index: 1, isWaiting: false, isPlaying: true });
      await story.wait(5200);
      expect(story.now).toMatchObject({ isWaiting: true, isLastScene: true, hasFinished: false });
      await story.do((p) => p.next());
      expect(story.now).toMatchObject({ isWaiting: false, hasFinished: true });
    });
  });
});

describe('what a recorded session is told', () => {
  const told = () => recorder.record.mock.calls.map(([, type, scene]) => `${type} ${scene}`);

  it('is every scene, by itself, to the end', async () => {
    const story = await mount([timed(5), timed(5)]);
    expect(told()).toEqual([]);
    await story.do((p) => p.start());
    // In two: a new scene only begins once React has drawn it.
    await story.wait(5200);
    await story.wait(5200);
    expect(told()).toEqual([
      'settings 0', 'scene_started 0', 'scene_completed 0', 'scene_started 1', 'scene_completed 1', 'story_completed 1',
    ]);
    expect(recorder.record.mock.calls[0]).toEqual(['story', 'settings', 0, {
      confirmChoice: false, remindSeconds: 20,
      calm: false, manualAdvance: false, muted: false, speechRate: 1, motionRate: 1, captions: 'author',
    }]);
  });

  it('tells what the visitor did from what the story did', async () => {
    const story = await mount([timed(5), timed(5), timed(5)]);
    await story.do((p) => p.start());
    recorder.record.mockClear();
    await story.do((p) => p.togglePlay());
    await story.do((p) => p.togglePlay());
    await story.do((p) => p.next());
    await story.do((p) => p.prev());
    await story.do((p) => p.prev()); // already on the first one
    await story.do((p) => p.goTo(2));
    await story.do((p) => p.next()); // already on the last one
    expect(told()).toEqual([
      'paused 0', 'resumed 0', 'scene_skipped 0', 'scene_started 1', 'went_back 1', 'scene_started 0', 'scene_skipped 0', 'scene_started 2',
    ]);
  });

  it('does not call going on when asked to a skip', async () => {
    await prefer({ manualAdvance: true });
    const story = await mount([timed(5), timed(5)]);
    await story.do((p) => p.start());
    await story.wait(5200);
    await story.do((p) => p.togglePlay()); // hear it again
    await story.wait(5200);
    await story.do((p) => p.next());
    await story.wait(5200);
    await story.do((p) => p.next());
    expect(told()).toEqual([
      'settings 0', 'scene_started 0', 'scene_completed 0', 'replayed 0', 'scene_completed 0', 'scene_started 1', 'scene_completed 1',
      'story_completed 1',
    ]);
  });

  it('is a setting once the slider rests, not every step of the way', async () => {
    const story = await mount([timed(60)]);
    await story.do((p) => p.start());
    recorder.record.mockClear();
    for (const speechRate of [0.9, 0.8, 0.7]) {
      await prefer({ speechRate });
      await story.wait(100);
    }
    await prefer({ volume: 0.2 });
    await story.wait(3000);
    expect(told()).toEqual(['settings 0']);
    expect(recorder.record.mock.calls[0][3].speechRate).toBe(0.7);
  });
});

describe('a story with choices', () => {
  const pic = { url: 'https://x/p.png' };
  const ask = (options) => ({ ...timed(5), nodeId: 'q', interaction: { kind: 'choice', options } });
  const opt = (optionId, next) => ({ optionId, next, label: { pt: { text: optionId } }, pictogram: pic });
  // The question; the park ends the story, the beach goes to the last scene.
  const beachOrPark = () => [ask([opt('praia', 'c'), opt('parque', 'end')]), { ...timed(5), nodeId: 'b' }, { ...timed(5), nodeId: 'c' }];

  it('asks at the end of the scene, waits without limit, and goes where the answer leads', async () => {
    const story = await mount(beachOrPark(), { flow: 'branching' });
    await story.do((p) => p.start());
    await story.wait(5200);
    expect(story.now).toMatchObject({ index: 0, isAsking: true, isPlaying: false });
    expect(story.now.question.options.map((o) => o.optionId)).toEqual(['praia', 'parque']);
    expect(story.now.steps).toEqual({ visited: [0], total: 2 });
    await story.wait(10 * 60 * 1000);
    expect(story.now).toMatchObject({ index: 0, isAsking: true, hasFinished: false });

    await story.do((p) => p.answer('praia'));
    expect(story.now).toMatchObject({ index: 2, isAsking: false, isPlaying: true, question: null });
    expect(story.now.steps).toEqual({ visited: [0, 2], total: 2 });
  });

  it('goes back the way it came, not up the list, and asks again', async () => {
    const story = await mount(beachOrPark(), { flow: 'branching' });
    await story.do((p) => p.start());
    await story.wait(5200);
    await story.do((p) => p.answer('praia'));
    await story.do((p) => p.prev());
    expect(story.now).toMatchObject({ index: 0, steps: { visited: [0] } });
    await story.wait(5200);
    expect(story.now.isAsking).toBe(true);
    await story.do((p) => p.answer('parque'));
    expect(story.now.hasFinished).toBe(true);
  });

  it('goes on to the question when asked to skip, never past it', async () => {
    const story = await mount(beachOrPark(), { flow: 'branching' });
    await story.do((p) => p.start());
    await story.do((p) => p.next());
    expect(story.now).toMatchObject({ index: 0, isAsking: true });
    await story.do((p) => p.next());
    expect(story.now).toMatchObject({ index: 0, isAsking: true });
  });

  it('holds a question when paused, and still takes the answer', async () => {
    const story = await mount(beachOrPark(), { flow: 'branching' });
    await story.do((p) => p.start());
    await story.wait(5200);
    await story.do((p) => p.togglePlay());
    expect(story.now).toMatchObject({ isAsking: true, isHeld: true });
    expect(recorder.record).toHaveBeenCalledWith('story', 'paused', 0, { node: 'q' });
    await story.do((p) => p.answer('praia'));
    expect(story.now).toMatchObject({ index: 2, isHeld: false });
  });

  it('tells a recorded session what was asked and answered, by ids', async () => {
    const story = await mount(beachOrPark(), { flow: 'branching' });
    await story.do((p) => p.start());
    await story.wait(5200);
    await story.do((p) => p.note('option_heard', { optionId: 'parque' }));
    await story.do((p) => p.answer('praia'));
    const told = recorder.record.mock.calls.filter(([, type]) => !['settings', 'scene_started'].includes(type));
    expect(told.map(([, type, scene, data]) => [type, scene, data])).toEqual([
      ['scene_completed', 0, { node: 'q' }],
      ['interaction_shown', 0, { node: 'q', kind: 'choice', count: 2 }],
      ['option_heard', 0, { node: 'q', optionId: 'parque' }],
      ['option_chosen', 0, { node: 'q', optionId: 'praia' }],
    ]);
  });

  it('records the default option as no answer, never as a choice', async () => {
    const story = await mount(beachOrPark(), { flow: 'branching' });
    await story.do((p) => p.start());
    await story.wait(5200);
    await story.do((p) => p.answer('parque', { auto: true }));
    expect(recorder.record).toHaveBeenCalledWith('story', 'default_used', 0, { node: 'q', optionId: 'parque' });
    expect(recorder.record).not.toHaveBeenCalledWith('story', 'option_chosen', expect.anything(), expect.anything());
  });

  it('counts only "scene 3" once a loop is in reach', async () => {
    const scenes = beachOrPark();
    scenes[2].interaction = { kind: 'none', next: 'q' };
    const story = await mount(scenes, { flow: 'branching' });
    await story.do((p) => p.start());
    expect(story.now.steps.total).toBeNull();
  });

  it('plays a story without the branching flow as the list, whatever its entries say', async () => {
    const story = await mount(beachOrPark());
    await story.do((p) => p.start());
    await story.wait(5200);
    expect(story.now).toMatchObject({ index: 1, isAsking: false, steps: null, branching: false });
  });
});


describe('a scene in lines, by two characters', () => {
  const avatar2 = { modelUrl: 'https://example.com/b.glb' };
  const say = (speaker, pt, more = {}) => ({ speaker, line: { pt: { text: pt, audioUrl: '' }, ...more } });
  // Two words each: read in the minimum 3.5 s, then a 0.4 s pause between lines.
  const talking = (lines = [say(0, 'Oi, Lia!'), say(1, 'Oi, Téo!')]) => ({ narrative: { text: 'ignorada', language: 'pt' }, avatar2, dialogue: lines });

  it('says the lines one at a time, each by its speaker, then goes on', async () => {
    const story = await mount([talking(), timed(5)]);
    await story.do((p) => p.start());
    expect(story.now.speaker).toBe(0);
    expect(story.now.narration.text).toBe('Oi, Lia!');
    expect(story.now.dialogue).toEqual({ turn: 0, count: 2, twoOnStage: true });
    expect(story.voice.load).toHaveBeenLastCalledWith(expect.objectContaining({ text: 'Oi, Lia!' }));

    await story.wait(3800);
    expect(story.now.dialogue.turn).toBe(0);
    // The bar is the whole conversation: half of it at the first line's end.
    expect(story.now.progress).toBeGreaterThan(45);
    expect(story.now.progress).toBeLessThanOrEqual(50);
    await story.wait(200);
    expect(story.now).toMatchObject({ index: 0, speaker: 1, narration: expect.objectContaining({ text: 'Oi, Téo!' }) });
    expect(story.voice.load).toHaveBeenLastCalledWith(expect.objectContaining({ text: 'Oi, Téo!' }));

    await story.wait(3600);
    expect(story.now.index).toBe(1);
    expect(story.now.speaker).toBeNull();
  });

  it('waits for each line’s own recording, as long as it lasts', async () => {
    const voice = fakeVoice({ duration: 6 });
    const story = await mount([talking([say(0, 'Oi', { pt: { text: 'Oi', audioUrl: 'https://cdn/1.mp3' } }), say(1, 'Tchau')]), timed(5)], { voice });
    await story.do((p) => p.start());
    await story.wait(6400);
    expect(story.now.dialogue.turn).toBe(0);
    await story.wait(300);
    expect(story.now.dialogue.turn).toBe(1);
  });

  // Seen on a real story: "not known yet" plus the pause between lines came to
  // 400 ms, so on a slow network every line but the last went by unheard.
  it('holds a line until its recording says how long it is', async () => {
    const recorded = (n) => ({ pt: { text: `Fala ${n}`, audioUrl: `https://cdn/${n}.mp3` } });
    const story = await mount([talking([say(0, 'a', recorded(1)), say(1, 'b', recorded(2))]), timed(5)]);
    await story.do((p) => p.start());
    await story.wait(3000);
    expect(story.now.dialogue.turn).toBe(0);
    await story.set({ voice: { ...story.voice, duration: 2 } });
    await story.wait(2400);
    expect(story.now.dialogue.turn).toBe(0);
    await story.wait(300);
    expect(story.now.dialogue.turn).toBe(1);
  });

  it('counts the wait for a recording from the start, not from the title screen', async () => {
    const story = await mount([{ narrative: spoken, durationSeconds: 4 }, timed(5)]);
    await story.wait(20000);
    await story.do((p) => p.start());
    await story.wait(8000);
    expect(story.now.index).toBe(0);
  });

  it('holds the conversation while paused, and plays it again from its first line', async () => {
    const story = await mount([talking()], { manualAdvance: true });
    await prefer({ manualAdvance: true });
    await story.do((p) => p.start());
    await story.wait(2000);
    await story.do((p) => p.togglePlay());
    expect(story.now.speaker).toBeNull();
    // Still the first character's floor: the other keeps looking at them.
    expect(story.now.focus).toBe(0);
    await story.wait(60000);
    expect(story.now.dialogue.turn).toBe(0);
    await story.do((p) => p.togglePlay());
    await story.wait(2000);
    expect(story.now.dialogue.turn).toBe(1);
    await story.wait(4000);
    expect(story.now.isWaiting).toBe(true);
    await story.do((p) => p.togglePlay());
    expect(story.now.dialogue.turn).toBe(0);
    expect(story.now.speaker).toBe(0);
  });

  it('offers only the languages the whole conversation has', async () => {
    const story = await mount([talking([say(0, 'Oi', { en: { text: 'Hi' } }), say(1, 'Tchau')])]);
    expect(story.now.offeredLanguages).toEqual(['pt']);
  });

  it('keeps the last line up while the next scene is on its way, not the first one again', async () => {
    const story = await mount([talking(), talking([say(1, 'Vamos?')])]);
    await story.do((p) => p.start());
    let arrive;
    const next = await getScene('s1');
    getScene.mockImplementation(() => new Promise((resolve) => { arrive = () => resolve(next); }));
    while (story.now.index === 0) await story.wait(200);
    await story.wait(3000);
    expect(story.now.narration.text).toBe('Oi, Téo!');
    await story.do(() => arrive());
    expect(story.now.narration.text).toBe('Vamos?');
    expect(story.now.dialogue.turn).toBe(0);
  });

  it('has the first character say every line where this server plays no dialogue', async () => {
    getAppConfig.mockResolvedValueOnce({ dialogue: false });
    const story = await mount([talking()]);
    await story.do((p) => p.start());
    expect(story.now.dialogue).toEqual({ turn: 0, count: 2, twoOnStage: false });
    await story.wait(4000);
    expect(story.now.narration.text).toBe('Oi, Téo!');
    expect(story.now.speaker).toBe(0);
  });
});
