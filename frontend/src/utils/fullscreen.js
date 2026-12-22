// Full screen for the camera view, where it exists. On a small phone the
// browser's address bar and the system bar take a good part of the height over
// the camera; Chrome on Android lets a page hide both. Safari on iPhone does
// not offer it for pages (only for video), so there nothing happens and the
// page stays as it was.
//
// Must be called inside the tap: browsers refuse full screen without one.

export function canGoFullscreen(doc = document) {
  return Boolean(doc.fullscreenEnabled && doc.documentElement?.requestFullscreen);
}

/** Asks for full screen; resolves to whether the page is in it. Never throws. */
export async function enterFullscreen(doc = document) {
  if (!canGoFullscreen(doc)) return false;
  if (doc.fullscreenElement) return true;
  try {
    await doc.documentElement.requestFullscreen({ navigationUI: 'hide' });
    return true;
  } catch {
    // Refused (no tap, or a browser setting): the page is still usable as is.
    return false;
  }
}

/** Leaves full screen if this page is in it. Never throws. */
export async function exitFullscreen(doc = document) {
  if (!doc.fullscreenElement || !doc.exitFullscreen) return;
  try { await doc.exitFullscreen(); } catch { /* already left, by gesture or key */ }
}
