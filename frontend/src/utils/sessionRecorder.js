/** Nothing is recorded after one of these. */
const FINAL = ['story_completed', 'recording_stopped', 'abandoned'];

const SEND_EVERY_MS = 10_000;
const MAX_BATCH = 500;
// After the last event there is nobody left to notice a retry that never ends.
const LAST_TRIES = 5;

const OFF = { status: 'off', storyId: '', participantCode: '', offline: false };

/**
 * Writes down what happens in one recorded session (docs/sessoes-lgpd.md).
 *
 * Off is the normal state, and it does nothing at all: no request, no storage.
 * It has to be armed on purpose, for one story and one consent, and even then
 * the session only exists once the story starts.
 *
 * What is waiting to be sent lives in memory and nowhere else. A lost
 * connection costs that stretch rather than leaving it on a shared tablet.
 *
 * @param post  async (path, body) => answer; rejects with { status } when the
 *   server said no, and with anything else when it was not reached.
 * @param onChange  (state) => void, for the notice on the screen.
 */
export function createRecorder({ post, onChange, now = () => performance.now(), appVersion = '' }) {
  let state = OFF;
  // Until the last recording's last events have arrived, or been given up on.
  let settled = Promise.resolve();
  // One recording's own things, so that a new one can be armed while the last
  // events of the previous are still on their way.
  let run = null;

  const update = (next) => { state = { ...state, ...next }; onChange(state); };
  const isLive = () => state.status === 'armed' || state.status === 'recording';

  async function flush(mine, { leaving = false } = {}) {
    clearTimeout(mine.timer);
    if (!mine.queue.length || mine.refused) { mine.settle(); return; }
    // One at a time, except when the page is going away and there is no later.
    if (mine.sending && !leaving) return;
    mine.sending = true;
    const batch = mine.queue.slice(0, MAX_BATCH);
    try {
      if (!mine.sessionId) {
        const { storyId, consentId, mode } = mine.target;
        mine.sessionId = (await post('/sessions', { storyId, consentId, mode, appVersion })).sessionId;
      }
      await post(`/sessions/${mine.sessionId}/events`, { from: mine.stored, events: batch });
      mine.stored += batch.length;
      mine.queue.splice(0, batch.length);
      mine.tries = 0;
      if (run === mine && state.offline) update({ offline: false });
    } catch (err) {
      mine.tries += 1;
      // The server decided: withdrawn, erased, not allowed. Asking again would
      // not change that, and what is waiting must not be kept either.
      if ([400, 401, 403, 404, 410, 413].includes(err?.status)) {
        mine.refused = true;
        mine.queue = [];
        mine.settle();
        if (run === mine && isLive()) update({ status: 'refused', offline: false });
        return;
      }
      if (run === mine && isLive()) update({ offline: true });
    } finally {
      mine.sending = false;
    }
    if (mine.queue.length && !(mine.over && mine.tries >= LAST_TRIES)) {
      // What was added meanwhile goes now if it is the end, or on the next turn.
      schedule(mine, mine.over && !mine.tries ? 0 : SEND_EVERY_MS);
    } else if (mine.over) mine.settle();
  }

  function schedule(mine, delay = SEND_EVERY_MS) {
    clearTimeout(mine.timer);
    mine.timer = setTimeout(() => flush(mine), delay);
  }

  function record(storyId, type, scene, settings) {
    if (!isLive() || storyId !== state.storyId) return;
    const mine = run;
    if (state.status === 'armed') {
      mine.startedAt = now();
      update({ status: 'recording' });
    }
    mine.scene = scene;
    const event = { type, scene, t: Math.max(0, Math.round((now() - mine.startedAt) / 1000)) };
    if (settings) event.settings = settings;
    mine.queue.push(event);
    if (FINAL.includes(type)) {
      mine.over = true;
      settled = new Promise((resolve) => { mine.settle = resolve; });
      update({ status: type === 'recording_stopped' ? 'stopped' : 'ended', offline: false });
      flush(mine);
    } else if (mine.queue.length === 1 && !mine.sending) {
      // The first one goes at once: it is what creates the session, and what
      // finds out right away that it is not allowed.
      schedule(mine, mine.sessionId ? SEND_EVERY_MS : 0);
    }
  }

  return {
    get state() { return state; },
    /** Resolves when nothing is on its way any more: what to wait for before reading the list. */
    get settled() { return settled; },
    record,
    /** target: { storyId, consentId, participantCode, mode: 'browser' | 'ar' } */
    arm(target) {
      this.leave();
      run = { target, sessionId: '', startedAt: 0, scene: 0, queue: [], stored: 0, tries: 0, timer: 0, sending: false, over: false, refused: false, settle: () => {} };
      update({ ...OFF, status: 'armed', storyId: target.storyId, participantCode: target.participantCode });
    },
    /** The child or the adult said stop. The story goes on without it. */
    stop() {
      if (state.status === 'recording') record(state.storyId, 'recording_stopped', run.scene);
      else if (state.status === 'armed') update({ status: 'stopped' });
    },
    /** Left the story — for another page, or by closing this one. */
    leave() {
      if (state.status === 'recording') {
        const mine = run;
        const inFlight = mine.sending;
        record(state.storyId, 'abandoned', mine.scene);
        if (inFlight && mine.sessionId) flush(mine, { leaving: true });
      }
      if (state.status !== 'off') update(OFF);
    },
  };
}
