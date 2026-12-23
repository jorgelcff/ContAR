import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createRecorder } from './sessionRecorder';

const target = { storyId: 's1', consentId: 'c1', participantCode: 'K7M4', mode: 'browser' };
let post;
let states;
let recorder;

/** Every event that reached the server, in order, as the server would keep them. */
const stored = () => post.mock.calls
  .filter(([path]) => path.endsWith('/events'))
  .reduce((all, [, { from, events }]) => [...all.slice(0, from), ...events], [])
  .map((e) => `${e.type}@${e.t}`);

beforeEach(() => {
  vi.useFakeTimers();
  post = vi.fn(async (path) => (path === '/sessions' ? { sessionId: 'x' } : {}));
  states = [];
  recorder = createRecorder({ post, onChange: (s) => states.push(s.status), now: () => Date.now(), appVersion: '1' });
});
afterEach(() => vi.useRealTimers());
const wait = (ms) => vi.advanceTimersByTimeAsync(ms);

describe('the session recorder', () => {
  it('does nothing at all unless it was armed, and only for that story', async () => {
    recorder.record('s1', 'scene_started', 0);
    recorder.leave();
    recorder.stop();
    recorder.arm(target);
    recorder.record('other', 'scene_started', 0);
    await wait(60_000);
    expect(post).not.toHaveBeenCalled();
    expect(localStorage).toHaveLength(0);
  });

  it('makes no session when the story was opened but never started', async () => {
    recorder.arm(target);
    recorder.leave();
    await wait(60_000);
    expect(post).not.toHaveBeenCalled();
    expect(recorder.state.status).toBe('off');
  });

  it('creates it on the first event and sends the rest by turns, in seconds since the start', async () => {
    recorder.arm(target);
    await wait(5000); // reading the title card is not part of it
    recorder.record('s1', 'scene_started', 0);
    await wait(0);
    expect(post.mock.calls[0]).toEqual(['/sessions', { storyId: 's1', consentId: 'c1', mode: 'browser', appVersion: '1' }]);
    await wait(3000);
    recorder.record('s1', 'paused', 0);
    await wait(1000);
    recorder.record('s1', 'resumed', 0);
    expect(post).toHaveBeenCalledTimes(2);
    await wait(10_000);
    expect(post).toHaveBeenCalledTimes(3);
    recorder.record('s1', 'story_completed', 0);
    await wait(0);
    expect(stored()).toEqual(['scene_started@0', 'paused@3', 'resumed@4', 'story_completed@14']);
    recorder.record('s1', 'scene_started', 0);
    await wait(30_000);
    expect(stored()).toHaveLength(4);
    expect(states).toEqual(['armed', 'recording', 'ended']);
  });

  it('sends a stop pressed while the first request is still going', async () => {
    let answer;
    post.mockImplementationOnce(() => new Promise((resolve) => { answer = resolve; }));
    recorder.arm(target);
    recorder.record('s1', 'scene_started', 0);
    await wait(0);
    recorder.stop();
    expect(recorder.state.status).toBe('stopped');
    let settled = false;
    recorder.settled.then(() => { settled = true; });
    await wait(5);
    expect(settled).toBe(false);
    answer({ sessionId: 'x' });
    await wait(100);
    expect(settled).toBe(true);
    expect(stored()).toEqual(['scene_started@0', 'recording_stopped@0']);
    expect(post.mock.calls.filter(([path]) => path === '/sessions')).toHaveLength(1);
  });

  it('says when it is offline, and picks up where the server was', async () => {
    recorder.arm(target);
    recorder.record('s1', 'scene_started', 0);
    await wait(0);
    post.mockRejectedValueOnce(new Error('network'));
    recorder.record('s1', 'paused', 0);
    await wait(10_000);
    expect(recorder.state).toMatchObject({ status: 'recording', offline: true });
    recorder.record('s1', 'resumed', 0);
    await wait(10_000);
    expect(recorder.state.offline).toBe(false);
    expect(stored()).toEqual(['scene_started@0', 'paused@0', 'resumed@10']);
    expect(localStorage).toHaveLength(0);
  });

  it('gives up for good when the server says no', async () => {
    recorder.arm(target);
    post.mockRejectedValueOnce(Object.assign(new Error('no consent'), { status: 403 }));
    recorder.record('s1', 'scene_started', 0);
    await wait(0);
    expect(recorder.state.status).toBe('refused');
    recorder.record('s1', 'paused', 0);
    await wait(60_000);
    expect(post).toHaveBeenCalledTimes(1);
  });

  it('writes down that the page was left, and does not try for ever', async () => {
    recorder.arm(target);
    recorder.record('s1', 'scene_started', 2);
    await wait(2000);
    post.mockRejectedValue(new Error('network'));
    recorder.leave();
    expect(post.mock.calls.at(-1)[1].events).toEqual([{ type: 'abandoned', scene: 2, t: 2 }]);
    expect(recorder.state.status).toBe('off');
    await wait(600_000);
    expect(post.mock.calls.length).toBeLessThan(10);
  });

  it('starting another child’s session closes the one before it', async () => {
    recorder.arm(target);
    recorder.record('s1', 'scene_started', 0);
    await wait(0);
    recorder.arm({ ...target, consentId: 'c2' });
    recorder.record('s1', 'scene_started', 0);
    await wait(0);
    const created = post.mock.calls.filter(([path]) => path === '/sessions').map(([, body]) => body.consentId);
    expect(created).toEqual(['c1', 'c2']);
    expect(post.mock.calls.flatMap(([, body]) => body.events || []).map((e) => e.type))
      .toEqual(['scene_started', 'abandoned', 'scene_started']);
  });
});

describe('a mediated session’s device', () => {
  it('sends with its own access, to its own paths, and nothing through the account', async () => {
    const own = vi.fn(async (path) => (path === '/session' ? { sessionId: 'p', recordsChoices: true } : {}));
    recorder.arm({ storyId: 's1', mode: 'ar', post: own, open: '/session', events: '/events' });
    recorder.record('s1', 'scene_started', 0);
    await wait(0);
    recorder.record('s1', 'story_completed', 0);
    await wait(0);
    expect(post).not.toHaveBeenCalled();
    expect(own.mock.calls.map(([path]) => path)).toEqual(['/session', '/events', '/events']);
    expect(own.mock.calls[0][1]).toMatchObject({ mode: 'ar', storyId: 's1' });
    expect(own.mock.calls[2][1]).toMatchObject({ from: 1, events: [{ type: 'story_completed' }] });
  });

  it('gives up when its access has ended', async () => {
    const own = vi.fn(async () => { throw Object.assign(new Error('410'), { status: 410 }); });
    recorder.arm({ storyId: 's1', mode: 'browser', post: own, open: '/session', events: '/events' });
    recorder.record('s1', 'scene_started', 0);
    await wait(0);
    expect(recorder.state.status).toBe('refused');
  });
});

describe('choices in a recorded session', () => {
  const play = async () => {
    recorder.arm(target);
    recorder.record('s1', 'scene_started', 0, { node: 'aaaa01' });
    recorder.record('s1', 'interaction_shown', 0, { node: 'aaaa01', kind: 'choice', count: 2 });
    await wait(0);
    recorder.record('s1', 'option_chosen', 0, { node: 'aaaa01', optionId: 'praia01', label: 'Praia da Maria' });
    recorder.record('s1', 'story_completed', 0, { node: 'aaaa01' });
    await wait(0);
    return post.mock.calls.filter(([path]) => path.endsWith('/events')).flatMap(([, { events }]) => events);
  };

  it('sends them, with ids only, where the consent names them', async () => {
    post = vi.fn(async (path) => (path === '/sessions' ? { sessionId: 'x', recordsChoices: true } : {}));
    recorder = createRecorder({ post, onChange: () => {}, now: () => Date.now() });
    const sent = await play();
    expect(sent.map((e) => e.type)).toEqual(['scene_started', 'interaction_shown', 'option_chosen', 'story_completed']);
    expect(sent[2]).toEqual({ type: 'option_chosen', scene: 0, t: 0, node: 'aaaa01', optionId: 'praia01' });
  });

  it('leaves them out, even those made before the server answered, where it does not', async () => {
    const sent = await play();
    expect(sent.map((e) => e.type)).toEqual(['scene_started', 'story_completed']);
    expect(sent[0].node).toBe('aaaa01');
  });
});

