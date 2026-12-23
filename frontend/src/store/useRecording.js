import { create } from 'zustand';
import { postKeepingAlive } from '../api/sessionsApi';
import { createRecorder } from '../utils/sessionRecorder';
import { playPoster } from '../api/playApi';
import { subscribePlayAccess } from '../utils/playAccess';

/**
 * Whether what happens on this screen is being recorded: 'off' | 'armed' |
 * 'recording' | 'offline' … — see utils/sessionRecorder.js.
 *
 * In memory on purpose. Reloading the page, or opening the story any other
 * way, is back to the anonymous viewer.
 */
export const useRecording = create(() => ({ status: 'off', storyId: '', participantCode: '', offline: false }));

export const recorder = createRecorder({
  post: (path, body) => postKeepingAlive(path, body),
  onChange: (state) => useRecording.setState(state),
  appVersion: import.meta.env.VITE_APP_VERSION || '',
});

// A mediated session's device: armed for its story as soon as it is in, with
// its own access. No code on the screen: that device may not be the mediator's.
let armedFor = null;
subscribePlayAccess((access) => {
  if (access && access !== armedFor) {
    armedFor = access;
    recorder.arm({ storyId: access.storyId, participantCode: '', mode: access.mode, post: playPoster(access.token), open: '/session', events: '/events' });
  } else if (!access && armedFor) {
    armedFor = null;
    recorder.leave();
  }
});

/** Is this story on the screen as part of a recorded session, even one just ended? */
export const useIsGuided = (storyId) => useRecording((r) => r.status !== 'off' && r.storyId === storyId);
