import { newId } from '../utils/newId';
import React, { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import ErrorBoundary from '../components/ui/ErrorBoundary';
import { normalizeAdvanceOn } from '../utils/sceneAdvance';
import { storyPayload, storyToOpen } from '../utils/storyDraft';
import useStoryAutosave, { markStorySaved } from '../hooks/useStoryAutosave';
import { pickPreviewSource } from '../utils/scenePreview';
import { classifyViewerError, NOT_FOUND } from '../utils/viewerError';
import { rememberDraft, readDraft, forgetDraft, shouldRestoreDraft } from '../utils/sceneDraft';
import { retryDelay } from '../auth/sessionRecovery';
import { useGuest, useGuestGuard } from '../auth/useGuest';
import GuestInvitation from '../components/ui/GuestInvitation';
import { Link } from 'react-router-dom';
import { useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import Header from '../components/ui/Header';
import LeftPanel from '../components/ui/LeftPanel';
import BottomNav from '../components/ui/BottomNav';
import Icon from '../components/ui/Icon';
import PlayGlyph from '../components/ui/PlayGlyph';
import { givenTitle, sceneLabel } from '../utils/sceneLabel';
import WalkthroughTour, { shouldShowTour } from '../components/ui/WalkthroughTour';
import StoryBuilderPanel from '../components/ui/StoryBuilderPanel';
import { useSceneStore, hadLocalAvatarOnInit } from '../store/useSceneStore';
import useAudio from '../hooks/useAudio';
import { useToast } from '../context/ToastContext';
import { getScene, getStory, saveScene, saveStory, publishStory, uploadAudio, saveSceneCover, generateTTS } from '../api/sceneApi';
import { missingAudio, withAudio } from '../utils/interactionDraft';
import { defaultVoiceFor } from '../utils/ttsVoices';
import { DEFAULT_MODEL } from '../utils/defaultModel';
import { faceOf } from '../utils/faceMood';
import { stageFromContent } from '../utils/stageSet';
import { dialogueFromContent, storedSecond } from '../utils/dialogueDraft';
import { facesAt } from '../utils/dialogue';
import { postKeepingAlive } from '../api/sessionsApi';
import { useEditingClaim } from '../hooks/useEditingClaim';

const SceneCanvas = lazy(() => import('../components/3d/SceneCanvas'));

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

// What the phone's bottom bar covers.
const ROOM_FOR_NAV = 'pb-[calc(3.75rem+env(safe-area-inset-bottom,0px))] md:pb-0';

export default function EditorPage() {
  // Trying it without an account: the character, the words and the browser's
  // own voice all work; anything that needs the server asks first.
  const { isGuest } = useGuest();
  const guard = useGuestGuard();
  const [searchParams, setSearchParams] = useSearchParams();
  const { t } = useTranslation();
  const { addToast } = useToast();
  // Tracks which sceneId was last loaded — string (not boolean) so navigating
  // between two scenes in the same session works correctly.
  const loadedSceneIdRef = useRef(null);
  // Tracks which storyId was already fetched from the DB this session. Editing a
  // scene navigates to /editor?sceneId=X&storyId=Y, which must NOT re-fetch and
  // overwrite the in-memory storyScenes (the user may have added scenes that
  // aren't persisted to the story yet) — that wiped the timeline on "Editar".
  const loadedStoryIdRef = useRef(null);
  const [sceneLoading, setSceneLoading] = useState(false);

  const {
    avatarUrl,
    transform,
    posePreset,
    vrmaUrl, setVrmaUrl,
    speechText,
    textDisplayMode, setTextDisplayMode,
    sceneTitle,
    setStoryTitle,
    setStoryDescription,
    storyScenes, setStoryScenes,
    sceneTitlesById, setSceneTitlesById,
    currentSceneId,
    currentStoryId, setCurrentStoryId,
    isStoryPublic, setIsStoryPublic,
    narrativeAudioUrl,
    editingLanguage,
    buildScenePayload,
    timelineBlocks,
    animSpeed,
    animLoopOnce,
    face,
    second,
    dialogueLines,
    lineOnStage,
    voices,
    place,
    props,
    shot,
  } = useSceneStore();
  // The second character of a dialogue, standing beside the first in the preview.
  const previewSecond = useMemo(() => storedSecond(second), [second]);
  // While a line's face is being chosen, the stage shows the faces of that moment.
  const lineFaces = useMemo(() => facesAt(second ? dialogueLines : dialogueLines.map((l) => ({ ...l, speaker: 0 })),
    dialogueLines.findIndex((l) => l.id === lineOnStage)), [second, dialogueLines, lineOnStage]);

  // Persists newly generated/uploaded/recorded narration audio to Cloudinary,
  // and points the scene's narrativeAudioUrl at it. The previous file is the
  // server's to remove, once the scene is saved and only if no other scene
  // plays it: deleting it from here silenced every scene sharing it.
  const persistGeneratedAudio = async (blob, meta) => {
    try {
      const url = await uploadAudio(blob);
      useSceneStore.getState().setNarrativeAudioUrl(url, meta?.mouth || '');
      // Only an Azure TTS generation carries real sentence timing (see
      // useAudio.generateWithAzure); a file upload or recording has none, and
      // clearing it here is correct — the previous recording's timing no
      // longer describes this audio.
      useSceneStore.getState().setNarrativeSentenceTimeline(meta?.sentenceTimeline || []);
    } catch {
      addToast(t('epAudioUploadFailed'), 'error');
    }
  };

  const audio = useAudio({ onAudioBlob: persistGeneratedAudio });

  // ── Switching narration language moves the audio with it ──────
  // The speech panel draws everything from the audio hook: the playback
  // controls, the "sync lips to this audio" box, the viseme count. The hook
  // was only ever pointed at a clip on scene load and by the Run button, so
  // picking a different language left it holding the previous one. Switching
  // to a language with no recording still offered Play — and pressing it
  // played the previous language's voice underneath the new language's text.
  // The viseme timeline was stale for the same reason, so lip sync animated
  // words the audio was not saying.
  const shownLanguageRef = useRef(null);
  useEffect(() => {
    const previous = shownLanguageRef.current;
    shownLanguageRef.current = editingLanguage;
    // First render, and the scene-load path, already point the hook at the
    // right clip; re-doing it here would regenerate visemes for no reason.
    if (previous === null || previous === editingLanguage) return;

    const entry = useSceneStore.getState().narrations?.[editingLanguage] || {};
    // Clears the clip, the playback clock and the previous language's visemes.
    audio.reset();
    if (entry.audioUrl) {
      audio.loadUrl(entry.audioUrl);
      audio.loadMouth(entry);
      // Only the original language ever has real sentence timing (see
      // buildNarrative) — a translation falls back to the word-count estimate,
      // which is what an empty array here already means downstream.
      audio.applySentenceTimeline(entry.sentenceTimeline);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editingLanguage]);

  // ── Run the scene, in place ───────────────────────────────────
  // Everything needed to play a scene is already on screen; what was missing
  // was something to start it from the top. Seeing it meant saving and opening
  // the viewer in another tab.
  const previewSource = pickPreviewSource({
    narrationAudioUrl: narrativeAudioUrl,
    speechText,
    webSpeechAvailable: typeof window !== 'undefined' && Boolean(window.speechSynthesis),
  });
  const isPreviewing = audio.isPlaying || audio.isSpeaking;

  const runScene = async () => {
    if (isPreviewing) {
      audio.stop();
      audio.stopWebSpeech();
      return;
    }
    if (previewSource === 'audio') {
      if (audio.audioUrl !== narrativeAudioUrl) audio.loadUrl(narrativeAudioUrl);
      audio.stop(); // rewind, so "run" always starts at the beginning
      await audio.play().catch(() => {});
      return;
    }
    if (previewSource === 'speech') audio.speakWithWebSpeech(speechText);
  };

  const [showTour, setShowTour] = useState(shouldShowTour);
  const [mobilePanelTab, setMobilePanelTab] = useState(null);
  // The phone's drawer leaves the stage in view above it (LeftPanel).
  const [stageShared, setStageShared] = useState(false);
  // Names of animation clips embedded in the currently loaded avatar GLB,
  // surfaced by SceneCanvas so the panel can offer them for direct selection.
  const [avatarClips, setAvatarClips] = useState([]);
  const [jawApi, setJawApi] = useState(null);
  // What the loaded avatar's face can do with a viseme timeline — 'visemes',
  // 'jawOnly' or 'none'. Drives whether the speech panel claims lip sync is
  // synced or admits the model cannot show it.
  const [lipsyncCapability, setLipsyncCapability] = useState(null);
  // Which feelings each character's face can show; null until it is on stage.
  const [faces, setFaces] = useState([null, null]);
  const onFaces = useCallback((which, moods) => setFaces((was) => was.map((m, i) => (i === which ? moods : m))), []);

  // A guest arrives with an empty studio otherwise, which demonstrates
  // nothing. Seed the bundled character and a line to hear it say, once.
  const seededRef = useRef(false);
  useEffect(() => {
    if (!isGuest || seededRef.current) return;
    seededRef.current = true;
    const store = useSceneStore.getState();
    if (!store.avatarUrl) {
      useSceneStore.setState({
        avatarUrl: DEFAULT_MODEL,
        posePreset: 'speaker',
        sceneTitle: t('guestDemoTitle'),
      });
      store.setSpeechText(t('guestDemoLine'));
    }
  }, [isGuest, t]);

  useEffect(() => {
    if (hadLocalAvatarOnInit()) {
      addToast(t('epLocalAvatarRemoved'), 'info', 5000);
    }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const [isAddingScene, setIsAddingScene] = useState(false);

  // ── Cover for the scene and story lists ─────────────────────
  // Photographed here because this is the one place the character is already
  // loaded, by the person who owns it. Once per look (avatar + pose), and never
  // on the way of anything: a cover that fails to save is simply not there.
  const coverCaptureRef = useRef(null);
  const coverTakenRef = useRef('');
  const [readyAvatarUrl, setReadyAvatarUrl] = useState('');
  useEffect(() => {
    if (isGuest || !currentSceneId || !avatarUrl || avatarUrl.startsWith('blob:') || readyAvatarUrl !== avatarUrl) return undefined;
    const look = `${currentSceneId}|${avatarUrl}|${posePreset}`;
    if (coverTakenRef.current === look) return undefined;
    // Time for the pose's clip to arrive and the body to settle into it.
    const timer = setTimeout(() => {
      const image = coverCaptureRef.current?.();
      if (!image) return;
      coverTakenRef.current = look;
      saveSceneCover(currentSceneId, image).catch(() => {});
    }, 2500);
    return () => clearTimeout(timer);
  }, [isGuest, currentSceneId, avatarUrl, posePreset, readyAvatarUrl]);
  const [isStorySaving, setIsStorySaving] = useState(false);
  const [error, setError] = useState('');
  // Which story has answered from the server: until it does, this browser's
  // copy may be older than the one there, and sending it would undo work.
  const [openedStoryId, setOpenedStoryId] = useState('');
  const storySave = useStoryAutosave({
    enabled: !isGuest && Boolean(currentStoryId) && openedStoryId === currentStoryId,
    untitled: t('storyTitlePlaceholder'),
    busy: isStorySaving,
  });

  // ── Autosave ────────────────────────────────────────────────
  const [autosaveStatus, setAutosaveStatus] = useState(null); // null | 'saving' | Date
  // True while the current state differs from what's persisted (the 3s window
  // before autosave fires, or after a failed save) — surfaced as "Unsaved".
  const [isDirty, setIsDirty] = useState(false);
  const autosaveTimerRef = useRef(null);
  const pendingPayloadRef = useRef(null);
  // Signature (serialized payload) of the last state persisted to / loaded from
  // the server. Comparing against it tells real edits apart from the store
  // updates a scene load triggers, so opening a scene never flashes "Unsaved".
  const lastSavedSigRef = useRef(null);
  const autosaveEducatedRef = useRef(false);
  // updatedAt this editor is working from, sent with every save so the server
  // can tell us if another tab saved in the meantime instead of us quietly
  // overwriting it. Cleared on load; refreshed after each successful save.
  const baseUpdatedAtRef = useRef(null);
  // True from asking the server for the scene in the address until it answers.
  const waitingForSceneRef = useRef(false);
  // Set when it answers, so the autosave looks again with the scene in place.
  const [settledSceneId, setSettledSceneId] = useState('');
  // Set once a conflict is reported — autosave stops rather than fighting the
  // other tab and burying the user in toasts.
  const [saveConflict, setSaveConflict] = useState(false);
  // Only one place edits a scene at a time; claimed once the scene on screen
  // is the one being edited (see the autosave's wait just below).
  const addressSceneId = searchParams.get('sceneId') || '';
  const editing = useEditingClaim(
    currentSceneId,
    !isGuest && Boolean(currentSceneId) && (!addressSceneId || settledSceneId === addressSceneId),
  );
  const editingElsewhere = editing.elsewhere;
  const editorId = editing.editorId;
  // The autosave waiting out its five seconds, to run at once when the tab
  // goes to the background: switching to another tab is the moment that tab
  // may load this scene, and it should find these edits there.
  const saveNowRef = useRef(null);

  useEffect(() => {
    // A guest has nowhere to autosave to — every attempt would be a 401 every
    // five seconds, and an "unsaved" badge nagging about work that was never
    // going to be kept.
    if (isGuest) return;
    // Not before the scene the address names has arrived. Until then what is
    // on screen is the persisted store, which every tab shares and may hold
    // another tab's state, and there is no version to send: a save with none
    // passes the server's conflict check. Measured: a second tab opened on a
    // scene posted it with baseUpdatedAt null, unasked, and both tabs then got
    // 409 on every edit. (In development React remounts on opening, and the
    // flush on leaving sent it at once; elsewhere a slow server did the same.)
    const urlSceneId = searchParams.get('sceneId') || '';
    if (urlSceneId && (loadedSceneIdRef.current !== urlSceneId || waitingForSceneRef.current)) {
      pendingPayloadRef.current = null;
      return;
    }
    // Only autosave when there is meaningful content to preserve
    const hasContent = Boolean(avatarUrl || speechText || sceneTitle);
    if (!hasContent) {
      pendingPayloadRef.current = null;
      return;
    }
    const payload = buildScenePayload(currentSceneId || undefined);
    const sig = JSON.stringify(payload);
    // Nothing actually changed vs the persisted/loaded state — stay "saved".
    if (sig === lastSavedSigRef.current) {
      pendingPayloadRef.current = null;
      setIsDirty(false);
      return;
    }
    if (saveConflict || editingElsewhere) {
      pendingPayloadRef.current = null;
      return;
    }
    pendingPayloadRef.current = payload;
    setIsDirty(true);
    clearTimeout(autosaveTimerRef.current);
    // A save that fails for a passing reason — no answer, the server waking
    // up, a 5xx — is tried again on its own, backing off over about the fifty
    // seconds a sleeping server takes to boot, then every thirty. It used to
    // try once and wait for the next edit, so an author who typed a line, saw
    // "check your connection" and stopped typing had a save that never ran.
    // Any new edit cancels the chain (the cleanup below) and starts a fresh
    // one with the new content.
    const attempt = async (tryNumber) => {
      saveNowRef.current = null;
      setAutosaveStatus('saving');
      try {
        const result = await saveScene({ ...payload, baseUpdatedAt: baseUpdatedAtRef.current, editorId });
        pendingPayloadRef.current = null;
        // It is on the server now; any draft kept from an earlier failure is
        // stale and must not come back over this.
        forgetDraft();
        if (result?.sceneId && !currentSceneId) {
          useSceneStore.getState().setCurrentSceneId(result.sceneId);
        }
        const savedId = result?.sceneId || currentSceneId || undefined;
        lastSavedSigRef.current = JSON.stringify(
          useSceneStore.getState().buildScenePayload(savedId),
        );
        if (result?.updatedAt) baseUpdatedAtRef.current = result.updatedAt;
        setIsDirty(false);
        setAutosaveStatus(new Date());
        if (!autosaveEducatedRef.current) {
          autosaveEducatedRef.current = true;
          addToast(t('epAutosaveEducational'), 'info', 4000);
        }
        if (tryNumber > 0) addToast(t('epAutosaveRecovered'), 'success', 4000);
      } catch (err) {
        setAutosaveStatus(null);
        const status = err?.response?.status;
        if (status === 409 && err?.response?.data?.code === 'editingElsewhere') {
          // Taken over somewhere else: the notice over the editor says so.
          editing.markElsewhere();
          setIsDirty(true);
        } else if (status === 409) {
          // Another tab (or device) saved this scene after we loaded it.
          // Keep what is on screen, stop writing, and let the user decide.
          setSaveConflict(true);
          setIsDirty(true);
          addToast(t('epSaveConflict'), 'warning', 12000);
        } else if (status === 401 || status === 403) {
          // Signing back in reloads the editor, so without this the work is
          // gone by the time the author can act on the message.
          rememberDraft(payload);
          addToast(t('epAutosaveFailedAuth'), 'error', 7000);
        } else {
          // "Check your connection" should not also mean "type it again".
          rememberDraft(payload);
          const passing = !status || status >= 500 || status === 408 || status === 429;
          // Once, not on every retry — a warning per attempt is just noise.
          if (tryNumber === 0) addToast(t('epAutosaveFailed'), 'warning', 5000);
          // A 400 or a 413 will not fix itself; asking again only repeats it.
          if (passing) {
            const wait = retryDelay(tryNumber) ?? 30000;
            autosaveTimerRef.current = setTimeout(() => attempt(tryNumber + 1), wait);
          }
        }
      }
    };
    autosaveTimerRef.current = setTimeout(() => attempt(0), 5000);
    saveNowRef.current = () => { clearTimeout(autosaveTimerRef.current); attempt(0); };
    return () => { clearTimeout(autosaveTimerRef.current); saveNowRef.current = null; };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [avatarUrl, speechText, sceneTitle, posePreset, transform, timelineBlocks, currentSceneId, narrativeAudioUrl, textDisplayMode, animSpeed, animLoopOnce, face, vrmaUrl, second, dialogueLines, voices, place, props, shot, saveConflict, searchParams, settledSceneId, editingElsewhere]);

  useEffect(() => {
    const hidden = () => { if (document.visibilityState === 'hidden') saveNowRef.current?.(); };
    document.addEventListener('visibilitychange', hidden);
    return () => document.removeEventListener('visibilitychange', hidden);
  }, []);

  // Flush a still-pending autosave when leaving the editor (e.g. clicking
  // "Minhas cenas" right after a change), so edits made within the 3s
  // debounce window aren't silently dropped.
  // Reloading or closing the tab unmounts nothing, so the flush below never ran
  // there: a change made in the last five seconds was lost (measured: an avatar
  // chosen two seconds before a reload, and no scene on the server at all). The
  // draft is what the editor already brings back on opening the scene, while the
  // server has nothing newer; the request is for a tab that is not coming back.
  useEffect(() => {
    const leave = () => {
      const payload = pendingPayloadRef.current;
      if (!payload) return;
      rememberDraft(payload);
      postKeepingAlive('/scene', { ...payload, baseUpdatedAt: baseUpdatedAtRef.current, editorId }).catch(() => {});
    };
    window.addEventListener('pagehide', leave);
    return () => window.removeEventListener('pagehide', leave);
  }, [editorId]);

  useEffect(() => () => {
    if (pendingPayloadRef.current) {
      // Sent with the base version like every other save. There is no component
      // left to report a conflict to, so it fails silently — but silently
      // declining to overwrite a newer save beats silently destroying it, and
      // in the ordinary single-tab case the versions match and this lands.
      saveScene({ ...pendingPayloadRef.current, baseUpdatedAt: baseUpdatedAtRef.current, editorId })
        .catch(() => {});
    }
  }, [editorId]);

  const isStoryLinked = Boolean(currentStoryId);
  // Route to the /ar mode menu (not straight to Surface AR) so the user can pick
  // a mode their device supports — Surface AR needs WebXR hit-test, which many
  // phones lack even when they report immersive-ar support.
  // sceneId lets a QR code scanned on another device fetch this scene's own
  // narration from the backend instead of relying on this browser's
  // localStorage (which a different device never has) — see ARPage.jsx.
  const arHref = avatarUrl
    ? `/ar?modelUrl=${encodeURIComponent(avatarUrl)}${currentSceneId ? `&sceneId=${encodeURIComponent(currentSceneId)}` : ''}`
    : '/ar';

  // ── Load scene from ?sceneId= URL param ─────────────────────
  useEffect(() => {
    const sceneId = searchParams.get('sceneId') || '';
    if (!sceneId) return;
    if (loadedSceneIdRef.current === sceneId) return; // already loaded this scene
    loadedSceneIdRef.current = sceneId;

    // A different scene — nothing is in conflict yet, and there is no version
    // to base a save on until the fetch below returns one.
    setSaveConflict(false);
    baseUpdatedAtRef.current = null;
    waitingForSceneRef.current = true;

    // Stop and clear any audio/viseme timeline left over from the previous
    // scene — otherwise its generated narration keeps playing/lip-syncing
    // after switching to a different scene for editing.
    audio.reset();

    // What is on screen before the clear below. That clear is what makes a
    // failed fetch destructive: the store is persisted, so once it is emptied
    // the empty version is what survives a reload — the author loses the scene
    // by doing nothing worse than opening it while the server was asleep.
    // Only useful if it is this same scene; putting another scene's content
    // back under this id would send it to the wrong record on the next save.
    const beforeClear = useSceneStore.getState();
    const recoverable = beforeClear.currentSceneId === sceneId
      ? {
        currentSceneId: beforeClear.currentSceneId,
        avatarUrl: beforeClear.avatarUrl,
        speechText: beforeClear.speechText,
        sceneTitle: beforeClear.sceneTitle,
        posePreset: beforeClear.posePreset,
        narrativeAudioUrl: beforeClear.narrativeAudioUrl,
        narrativeSentenceTimeline: beforeClear.narrativeSentenceTimeline,
        narrations: beforeClear.narrations,
        textDisplayMode: beforeClear.textDisplayMode,
        animSpeed: beforeClear.animSpeed,
        animLoopOnce: beforeClear.animLoopOnce,
        face: beforeClear.face,
        vrmaUrl: beforeClear.vrmaUrl,
      }
      : null;

    // Clear the store before fetching so autosave doesn't fire stale data from
    // the previous session while waiting for the network response.
    useSceneStore.setState({
      currentSceneId: sceneId,   // set immediately so autosave targets the right scene
      avatarUrl: '',
      speechText: '',
      sceneTitle: '',
      posePreset: 'idle',
      narrativeAudioUrl: '',
      narrativeSentenceTimeline: [],
      narrations: {},
      textDisplayMode: 'bubble',
      // Reset with the rest: these used to survive here, so opening a second
      // scene inherited the previous one's playback settings.
      animSpeed: 1,
      animLoopOnce: false,
      face: '',
      vrmaUrl: '',
    });

    setSceneLoading(true);
    getScene(sceneId)
      .then((data) => {
        if (!data) return;
        // Work a previous save could not deliver outranks the server copy,
        // but only while the server has nothing newer — see sceneDraft.js.
        const draft = readDraft();
        const restoring = shouldRestoreDraft({
          draft, sceneId, serverUpdatedAt: data.updatedAt,
        });
        if (draft?.payload?.sceneId === sceneId) forgetDraft();
        const source = restoring ? draft.payload : data;
        const avatar = source.content?.avatar || {};
        const narrative = source.content?.narrative || {};
        const pos = avatar.transform?.position || [0, 0, 0];
        const rot = avatar.transform?.rotation || [0, 0, 0];
        const scale = avatar.transform?.scale || [1, 1, 1];
        useSceneStore.setState({
          currentSceneId: data.sceneId,
          sceneTitle: givenTitle(source.metadata?.title),
          avatarUrl: avatar.modelUrl || '',
          posePreset: avatar.posePreset || 'idle',
          transform: {
            positionX: pos[0] ?? 0,
            positionY: pos[1] ?? 0,
            positionZ: pos[2] ?? 0,
            rotationX: ((rot[0] ?? 0) * 180) / Math.PI,
            rotationY: ((rot[1] ?? 0) * 180) / Math.PI,
            rotationZ: ((rot[2] ?? 0) * 180) / Math.PI,
            scale: scale[0] ?? 1,
          },
          // Unpack the stored narration into the per-language working set. A
          // scene saved before this existed has no stated language; treat it as
          // the authored one so nothing is presented as a translation of
          // something that does not exist.
          ...(() => {
            const authored = narrative.language || 'pt';
            const narrations = { [authored]: {
              text: narrative.text || '', audioUrl: narrative.audioUrl || '', mouth: narrative.mouth || '',
              sentenceTimeline: Array.isArray(narrative.sentenceTimeline) ? narrative.sentenceTimeline : [],
            } };
            for (const [lang, entry] of Object.entries(narrative.translations || {})) {
              narrations[lang] = { text: entry?.text || '', audioUrl: entry?.audioUrl || '', mouth: entry?.mouth || '' };
            }
            return {
              narrations,
              narrationLanguage: authored,
              editingLanguage: authored,
              speechText: narrative.text || '',
              narrativeAudioUrl: narrative.audioUrl || '',
              narrativeSentenceTimeline: Array.isArray(narrative.sentenceTimeline) ? narrative.sentenceTimeline : [],
            };
          })(),
          textDisplayMode: narrative.displayMode || 'bubble',
          animSpeed: Number(avatar.animSpeed) || 1,
          animLoopOnce: Boolean(avatar.animLoopOnce),
          face: faceOf(avatar),
          vrmaUrl: avatar.vrmaUrl || '',
          // The second character and the lines, if the scene is a dialogue.
          ...(() => {
            const { second, lines, voices } = dialogueFromContent(source.content);
            return { second, dialogueLines: lines, voices };
          })(),
          ...stageFromContent(source.content),
        });

        // Always the server's version, restored draft or not: it is what the
        // next save has to be based on for conflict detection to mean anything.
        baseUpdatedAtRef.current = data.updatedAt || null;

        if (restoring) {
          // Deliberately NOT marked clean: this is the state the server does
          // not have. Leaving the signature unset is what makes autosave fire
          // and actually deliver the recovered work.
          lastSavedSigRef.current = null;
          setIsDirty(true);
          setAutosaveStatus(null);
          addToast(t('epDraftRestored'), 'info', 9000);
        } else {
          // The freshly loaded scene matches what's persisted — mark it clean so
          // the autosave effect doesn't flag it as unsaved right after opening.
          lastSavedSigRef.current = JSON.stringify(
            useSceneStore.getState().buildScenePayload(data.sceneId),
          );
          setIsDirty(false);
          setAutosaveStatus(null);
        }

        // Load this scene's previously generated narration audio (if any) so
        // playback and lip sync reflect THIS scene, not whatever was loaded
        // before.
        if (narrative.audioUrl) {
          audio.loadUrl(narrative.audioUrl);
          audio.loadMouth(narrative);
          audio.applySentenceTimeline(narrative.sentenceTimeline);
        }
      })
      .catch((err) => {
        // Undo the pre-emptive clear, so a server that was merely asleep does
        // not cost the author the scene.
        if (recoverable) useSceneStore.setState(recoverable);
        // A scene that could not be fetched is usually still there; saying
        // "not found or no permission" for a dropped connection is both wrong
        // and frightening.
        const kind = classifyViewerError(err);
        addToast(
          kind === NOT_FOUND ? t('epSceneNotFound') : t('epSceneLoadUnreachable'),
          kind === NOT_FOUND ? 'error' : 'warning',
          9000,
        );
      })
      .finally(() => {
        waitingForSceneRef.current = false;
        setSettledSceneId(sceneId);
        setSceneLoading(false);
      });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams]);

  // ── Load story from URL ──────────────────────────────────────
  useEffect(() => {
    const routeStoryId = searchParams.get('storyId') || '';
    // Captured before setCurrentStoryId below: whether the store was already
    // holding this same story, and scenes for it. "Concluir cena e adicionar à
    // história" only updates the store — nothing reaches the database until the
    // story is saved — so a remount (opening a scene from the scenes list, or a
    // reload) would otherwise overwrite those pending scenes with the database
    // copy that does not have them yet, and the user's work silently vanishes.
    const storeBefore = useSceneStore.getState();

    if (routeStoryId !== currentStoryId) setCurrentStoryId(routeStoryId);
    if (!routeStoryId) return;
    // Only load each story from the DB once per mount. Without this, navigating
    // to edit a scene within the story re-fetches and clobbers any unsaved
    // scenes the user added to the timeline.
    if (loadedStoryIdRef.current === routeStoryId) return;
    loadedStoryIdRef.current = routeStoryId;

    getStory(routeStoryId)
      .then((data) => {
        setIsStoryPublic(Boolean(data?.isPublic));
        const version = data?.version || 0;
        const open = storyToOpen(storeBefore, routeStoryId, version);
        const metadata = { storyTitle: data?.metadata?.title || '', storyDescription: data?.metadata?.description || '' };
        if (open !== 'local') {
          setStoryTitle(metadata.storyTitle);
          setStoryDescription(metadata.storyDescription);
        }
        const scenes = Array.isArray(data?.scenes)
          ? [...data.scenes]
              .sort((a, b) => (a?.order ?? 0) - (b?.order ?? 0))
              .map((item) => ({
                sceneId: item?.sceneId || '',
                transitionText: item?.transitionText || '',
                durationSeconds: Number(item?.durationSeconds) || 0,
                advanceOn: normalizeAdvanceOn(item?.advanceOn),
                markerUrl: item?.markerUrl || '',
                // The scene's place in the story's graph and what the child
                // does at its end: dropped here, the next save erased them.
                nodeId: item?.nodeId || '',
                interaction: item?.interaction || null,
              }))
          : [];
        // Merge rather than replace: keep any scene the store already has for
        // this story that the database has not caught up with, appended after
        // the saved ones so the saved order still wins.
        if (open === 'merge') {
          const saved = new Set(scenes.map((s) => s.sceneId));
          const pending = storeBefore.storyScenes.filter(
            (s) => s.sceneId && !saved.has(s.sceneId),
          );
          setStoryScenes([...scenes, ...pending]);
        } else if (open === 'server') {
          setStoryScenes(scenes);
        }
        // Whatever differs from this was never sent, and now will be.
        markStorySaved({ ...metadata, storyScenes: scenes }, routeStoryId, version);
        setOpenedStoryId(routeStoryId);
        // Open the story's first scene for editing when entering a story
        // directly (no sceneId in the URL), so the editor isn't blank. The
        // scene-load effect picks up the added sceneId param.
        if (!searchParams.get('sceneId') && scenes[0]?.sceneId) {
          setSearchParams({ storyId: routeStoryId, sceneId: scenes[0].sceneId }, { replace: true });
        }
      })
      .catch((err) => setError(`${t('errorLoading')}: ${err.message}`));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams, t]);

  // ── Load missing scene titles ────────────────────────────────
  useEffect(() => {
    const sceneIds = [...new Set(storyScenes.map((s) => s.sceneId).filter(Boolean))];
    const missing = sceneIds.filter((id) => sceneTitlesById[id] === undefined);
    if (!missing.length) return;
    let active = true;
    Promise.all(
      missing.map(async (id) => {
        try { const s = await getScene(id); return [id, sceneLabel(s?.metadata?.title, s?.content?.narrative?.text)]; }
        catch { return [id, '']; }
      })
    ).then((entries) => {
      if (!active) return;
      setSceneTitlesById((prev) => {
        const next = { ...prev };
        entries.forEach(([id, title]) => { next[id] = title; });
        return next;
      });
    });
    return () => { active = false; };
  }, [storyScenes, sceneTitlesById, setSceneTitlesById]);

  // ── Keep timeline in sync with live scene title edits ────────
  useEffect(() => {
    if (!currentSceneId) return;
    setSceneTitlesById((prev) => {
      const current = prev[currentSceneId];
      const next = sceneLabel(sceneTitle, speechText);
      if (current === next) return prev;
      return { ...prev, [currentSceneId]: next };
    });
  }, [currentSceneId, sceneTitle, speechText, setSceneTitlesById]);

  // ── Handlers ─────────────────────────────────────────────────
  /**
   * Copies a scene in the story and drops the copy right after it.
   *
   * Building eleven scenes that differ only in their line meant rebuilding the
   * avatar, the pose, the framing and the pacing eleven times. The copy is a
   * new scene of its own from the first moment — editing it must never reach
   * back into the original.
   */
  const handleDuplicateScene = async (index) => {
    if (isAddingScene) return;
    const item = storyScenes[index];
    if (!item?.sceneId) return;
    setIsAddingScene(true);
    setError('');
    try {
      const source = await getScene(item.sceneId);
      const title = sceneLabel(source?.metadata?.title, source?.content?.narrative?.text) || t('epUntitledScene');
      const copy = await saveScene({
        // No sceneId: the server mints a new one rather than writing over the
        // scene being copied.
        metadata: { ...(source?.metadata || {}), title: t('epCopyOf', { title }) },
        content: source?.content || {},
      });
      if (!copy?.sceneId) throw new Error('missing sceneId');

      // A node of its own: the copy is another place in the story.
      useSceneStore.getState().insertStoryScene(index + 1, { ...item, sceneId: copy.sceneId, nodeId: '' });
      useSceneStore.getState().setSceneTitlesById({ [copy.sceneId]: t('epCopyOf', { title }) });
      addToast(t('epSceneDuplicated'), 'success', 3000);
    } catch (err) {
      setError(err?.response?.data?.error || err.message || 'Failed to duplicate scene');
    } finally {
      setIsAddingScene(false);
    }
  };

  const handleAddCurrentSceneToStory = async () => {
    // Guard against double-click creating multiple blank entries
    if (isAddingScene) return;
    setIsAddingScene(true);
    setError('');
    try {
      const store = useSceneStore.getState();
      const existingId = store.currentSceneId;
      const hadAudio = !!store.narrativeAudioUrl;

      // 1. Save current scene in-place (update, never create a copy).
      //    Only bother if there is actual content worth preserving.
      if (existingId || store.avatarUrl || store.speechText || store.sceneTitle) {
        try {
          const result = await saveScene({
            ...buildScenePayload(existingId || undefined),
            baseUpdatedAt: baseUpdatedAtRef.current,
            editorId,
          });
          // Keep the autosave's base in step, or its next write would
          // conflict with this one — from the very same tab.
          if (result?.updatedAt) baseUpdatedAtRef.current = result.updatedAt;
          const savedId = result?.sceneId;
          // If this scene wasn't in the story yet, add it (first-time add).
          if (savedId && !store.storyScenes.some((s) => s.sceneId === savedId)) {
            store.addStoryScene(savedId);
            store.setSceneTitlesById({ [savedId]: sceneLabel(store.sceneTitle, store.speechText) });
          }
        } catch (err) {
          // Changed in another tab since this one loaded it: no retry and no
          // connection will help, and saying "check your connection" sent the
          // author pressing the button again against the same refusal.
          if (err?.response?.data?.code === 'editingElsewhere') {
            editing.markElsewhere();
            return;
          }
          if (err?.response?.status === 409) {
            setSaveConflict(true);
            addToast(t('epSaveConflict'), 'warning', 12000);
            return;
          }
          // Do NOT fall through to the reset below. The reset is what makes a
          // failed save destructive: the scene never reached the server, and
          // clearing the editor is what takes it off the screen as well. Stop
          // here with the work still visible, and keep a draft in case the tab
          // goes away before the author can retry.
          rememberDraft(buildScenePayload(existingId || undefined));
          addToast(t('epAddSceneSaveFailed'), 'error', 9000);
          return;
        }
      }

      // 2. Generate a fresh UUID for the new blank scene, reset editor.
      //    Deliberately NOT added to storyScenes yet — it has no content and
      //    was never saved to the backend. Adding it here used to leave a
      //    phantom, unloadable scene reference in the story the moment this
      //    button was clicked once and the user stopped (e.g. a one-scene
      //    story): step 1's logic above already adds a scene correctly (only
      //    once it has real, saved content), and this new blank scene will
      //    go through that same path the next time this button is clicked.
      const newSceneId = newId();
      // Chaining scenes within a story keeps the narrator — only the narration
      // for the finished scene is cleared.
      store.resetSceneForNew({ keepCharacter: true });
      store.setCurrentSceneId(newSceneId);

      // 3. Pre-mark as "loaded" so the scene-load effect doesn't try to GET
      //    this UUID from the server (it doesn't exist yet — first edit/autosave
      //    will create it via upsert).
      loadedSceneIdRef.current = newSceneId;

      // 4. Update URL so the address bar reflects the new scene and a refresh
      //    lands back here (once it's been saved at least once).
      const params = new URLSearchParams(searchParams);
      params.set('sceneId', newSceneId);
      setSearchParams(params, { replace: false });

      const n = useSceneStore.getState().storyScenes.length;
      addToast(t('epSceneAddedClear', { n }), 'success', 3000);
      if (!hadAudio) {
        addToast(t('epSceneNoAudioWarning'), 'warning', 5000);
      }
    } catch (err) {
      setError(`${t('errorSaving')}: ${err.message}`);
      addToast(`Erro: ${err.message}`, 'error');
    } finally {
      setIsAddingScene(false);
    }
  };

  const handleAddSceneIdToStory = (sceneId) => {
    setError('');
    const { storyScenes: scenes, addStoryScene } = useSceneStore.getState();
    if (!sceneId || !UUID_RE.test(sceneId)) {
      addToast(t('invalidSceneId'), 'warning');
      return false;
    }
    if (scenes.some((item) => item.sceneId === sceneId)) {
      addToast(t('sceneAlreadyInStory'), 'warning');
      return false;
    }
    addStoryScene(sceneId);
    addToast(t('epSceneAdded'), 'success');
    return true;
  };

  const handleSaveStory = async () => {
    if (!storyScenes.length) {
      addToast(t('epAddSceneFirst'), 'warning');
      return;
    }
    setIsStorySaving(true);
    setError('');
    try {
      // The words of questions and options get a voice before the save, so the
      // player can say them. Best effort: what fails is read by the device's
      // own voice in the player. Said by the voice of the scene they belong to.
      await storySave.settle();
      let entries = useSceneStore.getState().storyScenes;
      const missing = missingAudio(entries).slice(0, 40);
      if (missing.length) {
        const voicesOf = {};
        await Promise.all([...new Set(missing.map((m) => entries[m.entry].sceneId))].map(async (id) => {
          const { currentSceneId: onBench, voices: here } = useSceneStore.getState();
          voicesOf[id] = id === onBench ? here?.[0] : (await getScene(id).catch(() => null))?.content?.avatar?.voices;
        }));
        const made = await Promise.all(missing.map(async (m) => {
          try {
            const { audioBase64 } = await generateTTS(m.text, voicesOf[entries[m.entry].sceneId]?.[m.language] || defaultVoiceFor(m.language));
            const bytes = Uint8Array.from(atob(audioBase64), (c) => c.charCodeAt(0));
            return { ...m, url: await uploadAudio(new Blob([bytes], { type: 'audio/mpeg' })) };
          } catch {
            return m;
          }
        }));
        useSceneStore.getState().setStoryScenes((now) => withAudio(now, made));
        entries = useSceneStore.getState().storyScenes;
      }
      const sent = { ...useSceneStore.getState(), storyScenes: entries };
      const result = await saveStory(storyPayload(sent, t('storyTitlePlaceholder')));
      // The ids as the server kept them (it gives one to a scene that had none,
      // or a second copy of the same), so links made next point at the same nodes.
      if (Array.isArray(result?.nodes) && result.nodes.length === entries.length) {
        useSceneStore.getState().setStoryScenes((scenes) => scenes.map((s, i) => ({ ...s, nodeId: result.nodes[i] })));
      }
      const savedStoryId = result?.storyId || currentStoryId || '';
      if (savedStoryId && !currentStoryId) setCurrentStoryId(savedStoryId);
      markStorySaved(sent, savedStoryId, result?.version || 0);
      setOpenedStoryId(savedStoryId);
      addToast(t('epStorySaved'), 'success');
      return savedStoryId;
    } catch (err) {
      // A published story with a broken question is kept as it was: the map
      // on the scenes panel says what to fix.
      if (err?.response?.status === 422) {
        addToast(t('storyProblemsRefused', { count: err.response.data?.problems?.length || 1 }), 'warning', 9000);
        return '';
      }
      setError(`${t('errorSaving')}: ${err.message}`);
      addToast(`Erro ao salvar história: ${err.message}`, 'error');
      return '';
    } finally {
      setIsStorySaving(false);
    }
  };

  // Publishing always saves first, so the public link never shows stale
  // content relative to what's currently in the editor.
  const handlePublishStory = async () => {
    const storyId = await handleSaveStory();
    if (!storyId) return;
    try {
      await publishStory(storyId, true);
      setIsStoryPublic(true);
      addToast(t('epStoryPublished'), 'success');
    } catch (err) {
      // The server refuses to publish from an unconfirmed address; say what to
      // do about it rather than surfacing a bare 403.
      if (err?.response?.data?.code === 'EMAIL_NOT_VERIFIED') {
        addToast(t('publishNeedsVerify'), 'warning', 9000);
        return;
      }
      if (err?.response?.status === 422) {
        addToast(t('storyProblemsUnpublished', { count: err.response.data?.problems?.length || 1 }), 'warning', 9000);
        return;
      }
      addToast(`${t('errorSaving')}: ${err.message}`, 'error');
    }
  };

  const handleUnpublishStory = async () => {
    if (!currentStoryId) return;
    try {
      await publishStory(currentStoryId, false);
      setIsStoryPublic(false);
      addToast(t('epStoryUnpublished'), 'info');
    } catch (err) {
      addToast(`${t('errorSaving')}: ${err.message}`, 'error');
    }
  };

  // Save status shown in the editor toolbar: unsaved (amber) → saving → saved.
  const savedTime = autosaveStatus instanceof Date
    ? autosaveStatus.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })
    : '';
  // A published story waits for the author's own "update": see useStoryAutosave.
  const storyWaits = storySave.unsaved && isStoryPublic && !isDirty;
  const unsaved = isDirty || storySave.unsaved;
  const saving = autosaveStatus === 'saving' || storySave.saving;
  const unsavedText = t(storyWaits ? 'epStoryWaits' : 'epUnsavedChanges');
  const saveStatusEl = unsaved && !storySave.saving ? (
    <span className="flex items-center gap-1.5 text-sm font-medium text-amber-400 shrink-0">
      <span className="h-2 w-2 rounded-full bg-amber-400 animate-pulse" />
      {unsavedText}
    </span>
  ) : saving ? (
    <span className="flex items-center gap-1.5 text-sm text-gray-400 shrink-0">
      <span className="h-4 w-4 animate-spin rounded-full border-2 border-gray-500 border-t-transparent" />
      {t('headerAutosaveSaving')}
    </span>
  ) : autosaveStatus instanceof Date ? (
    <span className="flex items-center gap-1.5 text-sm text-emerald-400/90 shrink-0">
      <Icon name="check" className="h-4 w-4" />
      {t('headerAutosaveSaved', { time: savedTime })}
    </span>
  ) : null;
  const saveStatusCompactEl = unsaved && !storySave.saving ? (
    <span title={unsavedText} className="h-3 w-3 shrink-0 rounded-full bg-amber-400 animate-pulse" />
  ) : saving ? (
    <span className="h-3.5 w-3.5 shrink-0 animate-spin rounded-full border-2 border-gray-500 border-t-transparent" />
  ) : autosaveStatus instanceof Date ? (
    <Icon name="check" className="h-4 w-4 shrink-0 text-emerald-400" />
  ) : null;

  return (
    <div className="flex flex-col h-dvh bg-gray-900 text-white overflow-hidden">
      {/* Stays, unlike the toast: once it faded, "unsaved changes" was left with no reason and no way out. */}
      {saveConflict && (
        <div role="alert" className="fixed inset-x-0 bottom-4 z-50 mx-auto flex w-[min(40rem,calc(100%-2rem))] flex-wrap items-center gap-3 rounded-xl border border-amber-500 bg-gray-900 p-4 text-sm text-white shadow-xl">
          <p className="min-w-0 flex-1">{t('epSaveConflict')} <span className="text-gray-300">{t('epConflictLoses')}</span></p>
          <button type="button" onClick={() => window.location.reload()} className="inline-flex min-h-11 items-center rounded-lg bg-cyan-700 px-4 font-semibold text-white hover:bg-cyan-600">
            {t('epConflictReload')}
          </button>
        </div>
      )}
      {/* Covers the editor rather than leaving it editable: edits made here
          would only be refused, or would write an older state over the other
          place's. */}
      {editingElsewhere && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-gray-950/80 p-4 backdrop-blur-sm">
          <div role="alertdialog" aria-modal="true" aria-labelledby="elsewhere-title" aria-describedby="elsewhere-body"
            className="w-full max-w-md rounded-2xl border border-white/10 bg-gray-900 p-6 text-white shadow-xl">
            <h2 id="elsewhere-title" className="text-lg font-semibold">{t('epElsewhereTitle')}</h2>
            <p id="elsewhere-body" className="mt-2 text-sm text-gray-300">{t('epElsewhereBody')}</p>
            <div className="mt-5 flex flex-wrap gap-3">
              <button type="button" autoFocus onClick={editing.takeOver}
                className="inline-flex min-h-11 items-center rounded-lg bg-cyan-700 px-4 font-semibold text-white hover:bg-cyan-600">
                {t('epElsewhereTakeOver')}
              </button>
              <Link to="/scenes" className="inline-flex min-h-11 items-center rounded-lg border border-white/15 px-4 text-white hover:bg-white/5">
                {t('epElsewhereBack')}
              </Link>
            </div>
          </div>
        </div>
      )}
      {/* Not for a guest. Someone who just scanned a QR code has ten seconds
          of patience, and a tour in front of "change the words
          and hear it" is the friction this mode exists to remove. The banner
          and a scene that is already filled in are the guidance here; the tour
          is waiting for them in the real editor once they have an account. */}
      <WalkthroughTour isOpen={showTour && !isGuest} onClose={() => setShowTour(false)} />
      <Header onTour={isGuest ? undefined : () => setShowTour(true)} />
      {error && (
        <div className="shrink-0 bg-red-900/80 text-red-200 text-sm px-4 py-2 border-b border-red-700 flex items-center justify-between gap-2">
          <span>{error}</span>
          <button onClick={() => setError('')} className="text-red-300 hover:text-white text-lg leading-none">×</button>
        </div>
      )}
      <div className="shrink-0 border-b border-gray-800 bg-gray-950 px-4 py-2 flex items-center justify-between gap-2 md:hidden">
        <div className="flex items-center gap-1.5 min-w-0">
          <span className="truncate text-sm font-medium text-gray-200">{sceneTitle?.trim() || t('epUntitledScene')}</span>
          {saveStatusCompactEl}
        </div>
        <div className="flex items-center gap-2 shrink-0">
        <Link to={arHref} className="flex min-h-9 items-center gap-1.5 rounded-lg border border-gray-600 px-3 text-sm font-medium text-gray-200 hover:bg-gray-800">
          <Icon name="cube" className="h-4 w-4" />
          {t('viewerOpenAr')}
        </Link>
        </div>
      </div>
      {/* The bottom bar is fixed over the page; without this room it covered the
          caption under the narrator. A guest's room is under the invitation at
          the end of the page, and leaves with it while a character is chosen:
          the drawer then covered 64 px of the stage, feet included. */}
      <div className={`flex flex-1 overflow-hidden ${isGuest && !stageShared ? '' : ROOM_FOR_NAV}`}>
        <LeftPanel
          onAddCurrentSceneToStory={guard('save', handleAddCurrentSceneToStory)}
          onDuplicateScene={guard('save', handleDuplicateScene)}
          onAddSceneIdToStory={guard('save', handleAddSceneIdToStory)}
          onSaveStory={guard('save', handleSaveStory)}
          onPublishStory={guard('publish', handlePublishStory)}
          onUnpublishStory={guard('publish', handleUnpublishStory)}
          isStorySaving={isStorySaving}
          isStoryLinked={isStoryLinked}
          isStoryPublic={isStoryPublic}
          audio={audio}
          vrmaUrl={vrmaUrl}
          onLoadVrma={setVrmaUrl}
          textDisplayMode={textDisplayMode}
          onTextDisplayModeChange={setTextDisplayMode}
          mobilePanelTab={mobilePanelTab}
          onMobilePanelClose={() => setMobilePanelTab(null)}
          onStageShared={setStageShared}
          onMobileTab={setMobilePanelTab}
          avatarClips={avatarClips}
          jawApi={jawApi}
          lipsyncCapability={lipsyncCapability}
          faces={faces}
        />
        <div className="flex-1 flex flex-col overflow-hidden">
          <div className="hidden md:flex shrink-0 items-center gap-3 px-4 py-2 border-b border-gray-800 bg-gray-950">
            <div className="flex flex-1 items-center gap-2 min-w-0">
              <span className="truncate text-sm font-medium text-gray-200" title={sceneTitle?.trim() || undefined}>
                {sceneTitle?.trim() || t('epUntitledScene')}
              </span>
            </div>
            {saveStatusEl}
            <div className="flex flex-1 items-center justify-end gap-2 shrink-0">
              <Link data-tour="ar-btn" to={arHref} className="flex min-h-9 items-center gap-1.5 rounded-lg border border-gray-600 px-3 text-sm font-medium text-gray-200 hover:bg-gray-800">
                <Icon name="cube" className="h-4 w-4" />
                {t('viewerOpenAr')}
              </Link>
            </div>
          </div>
          <div className={`relative flex-1 overflow-hidden ${stageShared ? 'max-md:mb-[46dvh]' : ''}`} data-tour="scene-canvas">
            {sceneLoading && (
              <div className="absolute inset-0 z-20 flex flex-col items-center justify-center bg-gray-900/90 gap-3">
                <div className="h-10 w-10 animate-spin rounded-full border-4 border-cyan-400 border-t-transparent" />
                <p className="text-sm text-cyan-200 font-medium">{t('epLoadingScene')}</p>
              </div>
            )}
            <Suspense fallback={
              <div className="flex h-full items-center justify-center bg-gray-900">
                <div className="flex flex-col items-center gap-4">
                  <div className="h-12 w-12 animate-spin rounded-full border-4 border-cyan-400 border-t-transparent" />
                  <p className="text-sm text-cyan-200 font-medium">{t('epPreparingStage')}</p>
                  <p className="text-xs text-gray-400">{t('avaturnLoadingHint')}</p>
                </div>
              </div>
            }>
              {/* A model nobody has tested can throw while rendering; keeping
                  that inside the canvas leaves the rest of the screen usable.
                  Keyed on the avatar, so loading another one tries again. */}
              <ErrorBoundary compact resetKey={avatarUrl}>
                <SceneCanvas
                  avatarUrl={avatarUrl}
                  transform={transform}
                  posePreset={posePreset}
                  speechText={speechText}
                  sentenceTimeline={audio.sentenceTimeline}
                  analyserRef={audio.analyserRef}
                  audioElRef={audio.audioElRef}
                  narrationAudioUrl={audio.audioUrl}
                  lipSyncConfig={audio.lipSyncConfig}
                  visemeTimeline={audio.visemeTimeline}
                  audioCurrentTime={audio.audioCurrentTime}
                  isSpeaking={audio.isSpeaking || audio.isPlaying}
                  browserVoice={audio.isSpeaking}
                  vrmaUrl={vrmaUrl}
                  animSpeed={animSpeed}
                  animLoopOnce={animLoopOnce}
                  face={face}
                  lineFaces={lineFaces}
                  onFaces={onFaces}
                  // Not while a character is chosen on a phone: in half a stage
                  // the words were cut at the top, and they are not what is looked at.
                  textDisplayMode={stageShared ? 'none' : textDisplayMode}
                  resettable
                  onAvatarClips={setAvatarClips}
                  onJawApi={setJawApi}
                  onLipsyncCapability={setLipsyncCapability}
                  onAvatarStatus={(status, url) => setReadyAvatarUrl(status === 'ready' ? url : '')}
                  coverCaptureRef={coverCaptureRef}
                  second={previewSecond}
                  place={place}
                  props={props}
                  shot={shot}
                />
              </ErrorBoundary>
            </Suspense>

            {/* Over the canvas rather than in a side panel, so it is reachable
                whichever tab is open and on a phone too. Top corner, above the
                caption: narration captions span the full width along the bottom
                and grow upward (up to 35vh), so on a phone even a bottom-corner
                control ended up under the subtitle and its taps went to the
                caption. The caption cannot be narrowed to make room: SceneCanvas
                draws it for the public viewer and AR as well. */}
            {!avatarUrl && !sceneLoading && !previewSecond && !mobilePanelTab && (
              <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-4 p-6 text-center md:hidden">
                <p className="text-sm text-gray-300">{t('rcEmptyStage')}</p>
                <button onClick={() => setMobilePanelTab('avatar')} className="min-h-12 rounded-lg bg-cyan-700 px-5 text-sm font-semibold text-white hover:bg-cyan-600">
                  {t('rcPick')}
                </button>
              </div>
            )}
            <div className="pointer-events-none absolute right-4 top-4 z-20">
              <button
                onClick={runScene}
                disabled={previewSource === 'none'}
                title={previewSource === 'none'
                  ? t('editorRunSceneEmpty')
                  : (isPreviewing ? t('editorRunSceneStop') : t('editorRunScene'))}
                aria-label={isPreviewing ? t('editorRunSceneStop') : t('editorRunScene')}
                className="pointer-events-auto flex h-14 w-14 items-center justify-center rounded-full bg-[var(--contar-marfim)] text-[var(--contar-nanquim)] shadow-lg transition-colors hover:bg-white disabled:cursor-not-allowed disabled:opacity-40"
              >
                <PlayGlyph shape={isPreviewing ? 'stop' : 'play'} />
              </button>
            </div>
          </div>
          <StoryBuilderPanel
            onAddScene={handleAddCurrentSceneToStory}
            onDuplicateScene={guard('save', handleDuplicateScene)}
            isAddingScene={isAddingScene}
          />
        </div>
      </div>

      {isGuest && (
        // The last thing on the page: the room for the bottom bar is under it,
        // or the bar covers the invitation to create an account.
        <div className={`${ROOM_FOR_NAV} ${stageShared ? 'max-md:hidden' : ''}`}>
          <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 border-b border-cyan-800/40 bg-cyan-950/30 px-4 py-2 text-xs text-cyan-100">
            <span>{t('guestBannerText')}</span>
            <Link to="/login?create=1" className="font-semibold text-cyan-300 underline-offset-4 hover:underline">
              {t('guestBannerCreate')}
            </Link>
          </div>
        </div>
      )}

      <GuestInvitation />

      {/* Mobile bottom navigation */}
      <BottomNav
        activeTab={mobilePanelTab}
        onTabChange={(tab) => setMobilePanelTab((prev) => (prev === tab ? null : tab))}
      />
    </div>
  );
}
