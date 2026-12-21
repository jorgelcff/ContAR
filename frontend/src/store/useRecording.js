import { create } from 'zustand';
import { postKeepingAlive } from '../api/sessionsApi';
import { createRecorder } from '../utils/sessionRecorder';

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

/** Is this story on the screen as part of a recorded session, even one just ended? */
export const useIsGuided = (storyId) => useRecording((r) => r.status !== 'off' && r.storyId === storyId);
