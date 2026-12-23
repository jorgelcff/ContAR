/**
 * The access a device holds in a mediated session (docs/mediacao.md,
 * section 6): a token that reads one story and sends one session's events.
 *
 * In memory and nowhere else, on purpose. A reload, or a closed tab, loses it,
 * and the code that gave it is already spent: a tablet passed on to the next
 * child does not carry the last one's session.
 */
let current = null;
const listeners = new Set();

export const getPlayAccess = () => current;
export function setPlayAccess(next) {
  current = next;
  listeners.forEach((listener) => listener(current));
}
export function subscribePlayAccess(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** The access, if it is for this story. */
export const playAccessFor = (storyId) => (current && storyId && current.storyId === storyId ? current : null);

const CODE_RE = /^[A-Za-z0-9_-]{43}$/;
/** The code after the #, which browsers never send to a server (nor into its logs). */
export function playCodeFrom(hash) {
  const code = String(hash || '').replace(/^#/, '');
  return CODE_RE.test(code) ? code : '';
}

/** Where the device goes once in: the 2D player, or the AR chooser for that story. */
export const playerPath = (storyId, mode) => (mode === 'ar'
  ? `/ar?storyId=${encodeURIComponent(storyId)}`
  : `/story/${encodeURIComponent(storyId)}`);

/** The link in the QR code: the code and nothing else. */
export const playLink = (origin, code) => `${origin}/m#${code}`;
