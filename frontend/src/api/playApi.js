import { playRequest } from './sceneApi';
import { getPlayAccess, setPlayAccess } from '../utils/playAccess';

/**
 * A device in a mediated session: trading the QR code's code for the access,
 * and giving it up. See utils/playAccess.js.
 *
 * @param returnTo  only when the mediator started it on this same device: where
 *   to come back to afterwards. Kept with the access, in memory.
 */
export async function claimPlay(code, { returnTo = '' } = {}) {
  const got = await playRequest('/claim', { method: 'POST', body: { code }, token: '' });
  const access = { ...got, returnTo };
  setPlayAccess(access);
  return access;
}

/**
 * For the recorder: the session's own requests, surviving the page going away.
 * With the token it was armed with: the last event leaves after the access is
 * already gone from memory.
 */
export const playPoster = (token) => (path, body) => playRequest(path, { method: 'POST', body, keepalive: true, token });

/** The page is going away, or the session is over: the access goes, here and on the server. */
export function leavePlay() {
  const access = getPlayAccess();
  if (!access) return;
  setPlayAccess(null);
  playRequest('/leave', { method: 'POST', body: {}, keepalive: true, token: access.token }).catch(() => {});
}
