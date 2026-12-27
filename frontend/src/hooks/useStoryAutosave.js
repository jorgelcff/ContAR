import { useCallback, useEffect, useRef, useState } from 'react';
import { useSceneStore } from '../store/useSceneStore';
import { saveStory } from '../api/sceneApi';
import { postKeepingAlive } from '../api/sessionsApi';
import { retryDelay } from '../auth/sessionRecovery';
import { withNodeIds } from '../utils/interactionDraft';
import { storyIsUnsaved, storyPayload, storySignature } from '../utils/storyDraft';

const WAIT = 2500;

/** Remember what the server now holds, so the next change can be told from it. */
export function markStorySaved(state, storyId, version) {
  useSceneStore.getState().setStorySaved({ storyId, version, signature: storySignature({ ...state, currentStoryId: storyId }) });
}

/**
 * Saves a draft story by itself, as its scenes already were. A published one is
 * left to the author's button: whoever has the link would be playing a story
 * halfway through being changed. Its edits still say "unsaved", and stay in
 * this browser until sent.
 */
export default function useStoryAutosave({ enabled, untitled, busy }) {
  const unsaved = useSceneStore(storyIsUnsaved);
  const signature = useSceneStore(storySignature);
  const isPublic = useSceneStore((s) => s.isStoryPublic);
  const [saving, setSaving] = useState(false);
  const runningRef = useRef(null);
  const on = enabled && !isPublic && !busy;
  const onRef = useRef(on);
  useEffect(() => { onRef.current = on; }, [on]);

  const send = useCallback(async () => {
    const store = useSceneStore.getState();
    if (!onRef.current || !store.currentStoryId || !storyIsUnsaved(store)) return;
    // Links point at node ids: named here, the server keeps them as they are.
    const named = withNodeIds(store.storyScenes);
    if (named !== store.storyScenes) store.setStoryScenes(named);
    const state = useSceneStore.getState();
    setSaving(true);
    try {
      const result = await saveStory(storyPayload(state, untitled));
      markStorySaved(state, state.currentStoryId, result?.version);
    } finally {
      setSaving(false);
    }
  }, [untitled]);

  useEffect(() => {
    if (!on || !unsaved) return undefined;
    let timer;
    const attempt = (n) => {
      // One at a time, or an older copy could land after a newer one.
      const run = (runningRef.current || Promise.resolve()).then(send);
      runningRef.current = run.catch(() => {});
      run.catch((err) => {
        const status = err?.response?.status;
        if (status && status < 500 && status !== 408 && status !== 429) return;
        timer = setTimeout(() => attempt(n + 1), retryDelay(n) ?? 30000);
      });
    };
    timer = setTimeout(() => attempt(0), WAIT);
    return () => clearTimeout(timer);
  }, [on, unsaved, signature, send]);

  // The preview opens in a new tab, which hides this one: it should find the
  // story as it is here. And a tab that closes, or a page left, takes its copy along.
  useEffect(() => {
    const hidden = () => { if (document.visibilityState === 'hidden') send().catch(() => {}); };
    const leave = () => {
      const state = useSceneStore.getState();
      if (onRef.current && state.currentStoryId && storyIsUnsaved(state)) {
        postKeepingAlive('/story', storyPayload(state, untitled)).catch(() => {});
      }
    };
    document.addEventListener('visibilitychange', hidden);
    window.addEventListener('pagehide', leave);
    return () => {
      document.removeEventListener('visibilitychange', hidden);
      window.removeEventListener('pagehide', leave);
      send().catch(() => {});
    };
  }, [send, untitled]);

  // Whoever saves by hand waits for the one on its way.
  const settle = useCallback(() => runningRef.current || Promise.resolve(), []);
  return { unsaved, saving, settle };
}
