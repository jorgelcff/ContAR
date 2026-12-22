import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../api/sceneApi';
import { postKeepingAlive } from '../api/sessionsApi';
import { newId } from '../utils/newId';

// One place edits a scene at a time (backend/utils/sceneEditors.js). Two tabs
// autosaving the same scene used to refuse each other with conflicts on every
// edit; now the one that opened second says the scene is open elsewhere and
// offers to take it over, and the first stops when it does.
//
// The claim is renewed on a timer and expires on the server if nobody renews
// it, so a phone tab closed without a word does not leave the scene stuck.
// Other devices learn of a takeover on their next renewal; tabs of the same
// browser are told at once.

const RENEW_MS = 10_000;
const TAKEOVER_KEY = 'contar:editing:takeover';
const channel = typeof BroadcastChannel === 'function' ? new BroadcastChannel('contar-editing') : null;

const claimPath = (sceneId) => `/scene/${encodeURIComponent(sceneId)}/editing`;

/**
 * @returns {{ editorId: string, elsewhere: boolean, markElsewhere: () => void, takeOver: () => void }}
 */
export function useEditingClaim(sceneId, enabled) {
  const [editorId] = useState(newId);
  const [elsewhereFor, setElsewhereFor] = useState('');
  const holderRef = useRef(false);

  useEffect(() => {
    if (!enabled || !sceneId) return undefined;
    let alive = true;
    // Asked for by "Edit here", which reloads the page so it starts from what
    // the other place saved.
    let takeOver = sessionStorage.getItem(TAKEOVER_KEY) === sceneId;
    if (takeOver) sessionStorage.removeItem(TAKEOVER_KEY);

    const claim = async () => {
      try {
        const { data } = await api.post(claimPath(sceneId), { editorId, takeOver });
        takeOver = false;
        if (!alive) return;
        if (data?.holder) {
          if (!holderRef.current) channel?.postMessage({ sceneId, editorId });
          holderRef.current = true;
          setElsewhereFor('');
        } else {
          holderRef.current = false;
          setElsewhereFor(sceneId);
        }
      } catch {
        // No answer is not news about anyone else: keep editing as before.
      }
    };
    claim();
    const timer = setInterval(() => { if (holderRef.current) claim(); }, RENEW_MS);
    // A tab coming back to the front may have been asleep past its renewals.
    const onVisible = () => { if (document.visibilityState === 'visible' && holderRef.current) claim(); };
    const onMessage = (e) => {
      if (e.data?.sceneId === sceneId && e.data.editorId !== editorId) {
        holderRef.current = false;
        setElsewhereFor(sceneId);
      }
    };
    const release = () => {
      if (holderRef.current) postKeepingAlive(claimPath(sceneId), { editorId, release: true }).catch(() => {});
    };
    document.addEventListener('visibilitychange', onVisible);
    channel?.addEventListener('message', onMessage);
    window.addEventListener('pagehide', release);
    return () => {
      alive = false;
      clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
      channel?.removeEventListener('message', onMessage);
      window.removeEventListener('pagehide', release);
      release();
      holderRef.current = false;
    };
  }, [sceneId, enabled, editorId]);

  const markElsewhere = useCallback(() => {
    holderRef.current = false;
    setElsewhereFor(sceneId || '');
  }, [sceneId]);

  const takeOver = useCallback(() => {
    sessionStorage.setItem(TAKEOVER_KEY, sceneId);
    window.location.reload();
  }, [sceneId]);

  return { editorId, elsewhere: Boolean(sceneId) && elsewhereFor === sceneId, markElsewhere, takeOver };
}
