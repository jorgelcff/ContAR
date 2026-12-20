import React, { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import ErrorBoundary from '../components/ui/ErrorBoundary';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import * as THREE from 'three';
import { useTranslation } from 'react-i18next';
import Header from '../components/ui/Header';
import Icon from '../components/ui/Icon';
import PlayGlyph from '../components/ui/PlayGlyph';
import { getPublicStory, getScene, markStoryFinished } from '../api/sceneApi';
import { sceneAdvanceMs } from '../utils/sceneAdvance';
import { preloadPresets } from '../utils/animationLibrary';
import { pickNarration, narrationLanguages, baseLanguage } from '../utils/narration';
import i18n from '../i18n';
import ViewerError from '../components/ui/ViewerError';
import { classifyViewerError } from '../utils/viewerError';

// How long a scene will wait for a narration file before giving up on it.
const NARRATION_WAIT_LIMIT_MS = 12000;
import useAudio from '../hooks/useAudio';
import { stripEmojis, linkifyText } from '../utils/text';
import './viewer.css';

const SceneCanvas = lazy(() => import('../components/3d/SceneCanvas'));

export default function StoryViewerPage() {
  const { id } = useParams();
  const { t }  = useTranslation();
  const audio  = useAudio();

  const [story, setStory]               = useState(null);
  const [storyScenes, setStoryScenes]   = useState([]);
  const [index, setIndex]               = useState(0);
  // Set when a scene set to wait for its narration has waited too long for the
  // audio to load — see the loader below.
  const [narrationUnavailable, setNarrationUnavailable] = useState(false);
  // The canvas's last word on its avatar: which model, and whether it has
  // finished loading. Kept with the URL so readiness belongs to one model —
  // the next scene with the same narrator is ready at once, a different one
  // waits for its own load, and nothing has to be reset on a scene change.
  const [avatarReport, setAvatarReport] = useState({ status: 'loading', url: '' });
  // Which scene the loaded sceneData belongs to. Without it the advance rule
  // ran before the scene arrived, read "no narration" off a null, and fell
  // straight back to counting seconds — the very thing it replaces.
  const [loadedSceneId, setLoadedSceneId] = useState('');
  // Reaching the end used to do nothing at all: the progress bar filled, the
  // controls greyed out, and the visitor was left looking at a still frame
  // with no indication anything had finished — at the exact moment they were
  // most interested.
  const [hasFinished, setHasFinished] = useState(false);
  // Which QR code or link this visit came from, so the author can tell the
  // poster from the slide from the handout. Read once — it is a property of
  // the arrival, not of the session.
  const [searchParams] = useSearchParams();
  const sourceTag = searchParams.get('from') || '';
  // Which language the visitor is hearing. Starts from their own browser — a
  // QR code at a poster has nobody standing next to it to ask — and can be
  // changed from the control in the top bar.
  const [narrationLang, setNarrationLang] = useState(() => i18n.language);
  const [sceneData, setSceneData]       = useState(null);
  const [hasStarted, setHasStarted]     = useState(false); // user must click ▶ first
  const [isPlaying, setIsPlaying]       = useState(false);
  const [scale, setScale]               = useState(1);
  const [sceneProgress, setSceneProgress] = useState(0);
  const [loading, setLoading]           = useState(true);
  // True once loading has run long enough to be a sleeping server waking up
  // rather than an ordinary fetch.
  const [slowLoad, setSlowLoad]         = useState(false);
  useEffect(() => {
    if (!loading) return undefined;
    const id = setTimeout(() => setSlowLoad(true), 4000);
    return () => clearTimeout(id);
  }, [loading]);
  // The kind of failure, not its message: a story that is gone, a connection
  // that did not complete and a server that broke want different offers.
  const [error, setError]               = useState('');
  const [reloadKey, setReloadKey]       = useState(0);
  const [fullscreen, setFullscreen]     = useState(false);

  const playbackBaseMsRef   = useRef(0);
  const playbackStartMsRef  = useRef(0);
  const progressFrameRef    = useRef(0);

  // ── Load story ────────────────────────────────────────────────
  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');

    getPublicStory(id, sourceTag)
      .then((data) => {
        if (!active) return;
        setStory(data);
        const ordered = Array.isArray(data?.scenes)
          ? [...data.scenes].sort((a, b) => (a?.order ?? 0) - (b?.order ?? 0))
          : [];
        setStoryScenes(ordered);
        setIndex(0);
        setIsPlaying(false); // wait for user gesture
        setHasStarted(false);
        setScale(1);
        setSceneProgress(0);
        playbackBaseMsRef.current = 0;
        playbackStartMsRef.current = 0;
      })
      .catch((err) => {
        if (!active) return;
        setError(classifyViewerError(err));
      })
      .finally(() => { if (active) setLoading(false); });

    return () => { active = false; };
  // sourceTag is deliberately not a dependency: this fetch is what counts the
  // visit, and re-running it because the tag changed would count the same
  // person twice.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, reloadKey]);

  // ── User starts the story (gesture → unlocks audio) ──────────
  // Reported once per visit: watching it twice is one person who stayed.
  const reportedFinishRef = useRef(false);
  useEffect(() => {
    if (!hasFinished || reportedFinishRef.current || !id) return;
    reportedFinishRef.current = true;
    markStoryFinished(id);
  }, [hasFinished, id]);

  const restart = () => {
    setHasFinished(false);
    setIndex(0);
    setSceneProgress(0);
    playbackBaseMsRef.current = 0;
    playbackStartMsRef.current = 0;
    setIsPlaying(true);
  };

  const handleStart = () => {
    setHasStarted(true);
    setIsPlaying(true);
    // Audio has to be unlocked inside this gesture. With the character already
    // there, playing is the unlock. With it still loading, playing would start
    // the narration over an empty stage — so unlock silently and let the
    // effect below start the clip once the character appears.
    if (avatarSettled) audio.play().catch(() => {});
    else audio.prime();
  };

  // Which narration this visitor gets, resolved once and used by everything
  // below: what plays, what the bubble shows, and how long the scene holds.
  // Declared here because the auto-advance effect right underneath needs it.
  const narration = pickNarration(sceneData?.content?.narrative, narrationLang);
  const offeredLanguages = narrationLanguages(sceneData?.content?.narrative);

  // Is this scene's character on screen — or is there none to wait for? A
  // scene without an avatar never mounts the canvas, so it would otherwise
  // wait for a report that never comes.
  // A visitor whose language the story does not have is asked which of the
  // available ones to hear, rather than being handed the original with a small
  // note — at a poster there is nobody to explain why the voice is in Spanish.
  const needsLanguageChoice = offeredLanguages.length > 0
    && !offeredLanguages.includes(baseLanguage(narrationLang));
  const languageName = (lang) => {
    try {
      const name = new Intl.DisplayNames([i18n.language], { type: 'language' }).of(lang);
      return name ? name.charAt(0).toLocaleUpperCase(i18n.language) + name.slice(1) : lang.toUpperCase();
    } catch {
      return lang.toUpperCase();
    }
  };
  const startIn = (lang) => {
    setNarrationLang(lang);
    setHasStarted(true);
    setIsPlaying(true);
    // Silent unlock only: the clip loaded right now is the *original*
    // language's, and playing it to unlock audio would say a word or two in
    // the language the visitor just said they could not follow.
    audio.prime();
  };

  const sceneIsLoaded = loadedSceneId === storyScenes[index]?.sceneId;
  const sceneModelUrl = sceneData?.content?.avatar?.modelUrl || '';
  const avatarSettled = sceneIsLoaded && (
    !sceneModelUrl
    || (avatarReport.url === sceneModelUrl && avatarReport.status !== 'loading')
  );

  // ── Scene progress / auto-advance ─────────────────────────────
  useEffect(() => {
    if (loading || error || !storyScenes.length || !isPlaying) return undefined;
    // Nothing is known about this scene yet; deciding now would decide wrong.
    if (loadedSceneId !== storyScenes[index]?.sceneId) return undefined;
    // Neither is the character. The timer used to start on the Play gesture,
    // so a model still downloading meant the scene ran without anyone in it
    // and the visitor met a character halfway through its own line. A model
    // that failed, or a scene with none, still counts as settled.
    if (!avatarSettled) return undefined;

    const durationMs = sceneAdvanceMs({
      advanceOn: storyScenes[index]?.advanceOn,
      durationSeconds: storyScenes[index]?.durationSeconds,
      text: narration.text,
      hasNarrationAudio: Boolean(narration.audioUrl),
      audioDuration: audio.audioDuration,
      audioUnavailable: narrationUnavailable,
    });
    // null means the narration's length has not arrived yet. Hold the scene —
    // this effect re-runs when it does.
    if (durationMs === null) return undefined;

    // The closing scene is a scene: it gets its time on screen like the rest.
    // This used to fire the moment the last scene was *reached*, before the
    // timer below ever started, so the final line was on screen for a single
    // frame — the loudest version of "a scene ended by itself", and worst on
    // a silent scene, where there is no voice still playing to contradict it.
    const isLastScene = index >= storyScenes.length - 1;

    playbackStartMsRef.current = window.performance.now();

    const tick = (now) => {
      const progress = Math.min(
        100,
        ((playbackBaseMsRef.current + (now - playbackStartMsRef.current)) / durationMs) * 100
      );
      setSceneProgress(progress);

      if (progress < 100 && isPlaying) {
        progressFrameRef.current = window.requestAnimationFrame(tick);
        return;
      }

      playbackBaseMsRef.current = 0;
      playbackStartMsRef.current = 0;
      setSceneProgress(100);
      if (isLastScene) {
        setIsPlaying(false);
        setHasFinished(true);
        return;
      }
      setIndex((prev) => Math.min(prev + 1, storyScenes.length - 1));
    };

    progressFrameRef.current = window.requestAnimationFrame(tick);

    return () => {
      if (playbackStartMsRef.current) {
        playbackBaseMsRef.current += window.performance.now() - playbackStartMsRef.current;
        playbackStartMsRef.current = 0;
      }
      window.cancelAnimationFrame(progressFrameRef.current);
    };
  }, [error, index, isPlaying, loading, storyScenes, sceneData, loadedSceneId, audio.audioDuration, narrationUnavailable, narration.audioUrl, narration.text, avatarSettled]);

  useEffect(() => {
    if (!storyScenes.length) return;
    // Stepping back with the controls means the visitor is watching again.
    if (index < storyScenes.length - 1) setHasFinished(false);
    setSceneProgress(0);
    playbackBaseMsRef.current = 0;
    playbackStartMsRef.current = 0;
    window.cancelAnimationFrame(progressFrameRef.current);
  }, [index, storyScenes]);

  // ── Load current scene ────────────────────────────────────────
  const currentSceneId = storyScenes[index]?.sceneId || '';

  useEffect(() => {
    let active = true;
    if (!currentSceneId) { setSceneData(null); setLoadedSceneId(''); return undefined; }
    // Settled either way — a scene that failed to load is as decided as one
    // that arrived, and both release the hold below.
    const settle = (data) => {
      if (!active) return;
      setSceneData(data);
      setLoadedSceneId(currentSceneId);
    };
    getScene(currentSceneId).then(settle).catch(() => settle(null));
    return () => { active = false; };
  }, [currentSceneId]);

  // ── Load audio when scene changes ─────────────────────────────
  useEffect(() => {
    const narrativeAudioUrl = narration.audioUrl;
    const text = narration.text;
    setNarrationUnavailable(false);

    if (narrativeAudioUrl) {
      audio.loadUrl(narrativeAudioUrl);
      // A recording with no text of its own has nothing to derive visemes
      // from — and must not keep the previous language's, which would shape
      // the mouth around words the voice is not saying.
      if (text) audio.generateVisemeTimelineFromText(text);
      else audio.clearVisemeTimeline();
      // A scene waiting on a narration that never loads would wait forever.
      // After this, it falls back to its configured seconds and the story
      // keeps moving — a story that runs short beats one that stalls.
      const giveUp = setTimeout(() => setNarrationUnavailable(true), NARRATION_WAIT_LIMIT_MS);
      return () => clearTimeout(giveUp);
    }

    audio.stop();
    audio.clearVisemeTimeline();
    return undefined;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sceneData, narration.audioUrl, narration.text]);

  // ── Sync play / pause with audio ──────────────────────────────
  // Only called after hasStarted — audio element already unlocked by handleStart()
  useEffect(() => {
    if (!hasStarted || !audio.audioUrl) return;
    // The narration waits for the character, like the scene's clock does.
    if (isPlaying && avatarSettled) {
      audio.play().catch(() => {});
    } else {
      audio.pause();
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hasStarted, isPlaying, audio.audioUrl, avatarSettled]);

  // Stop audio when leaving the page
  useEffect(() => () => { audio.stop(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // ── Keyboard navigation ───────────────────────────────────────
  useEffect(() => {
    if (!hasStarted) return;
    const handleKeyDown = (e) => {
      switch (e.key) {
        case 'ArrowRight':
        case 'ArrowDown':
          e.preventDefault();
          setIndex((p) => Math.min(p + 1, storyScenes.length - 1));
          break;
        case 'ArrowLeft':
        case 'ArrowUp':
          e.preventDefault();
          setIndex((p) => Math.max(0, p - 1));
          break;
        case ' ':
          e.preventDefault();
          setIsPlaying((p) => !p);
          break;
        default:
          break;
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [hasStarted, storyScenes.length]);

  // ── Preload next scene's GLB ───────────────────────────────────
  // Only worth doing when the next scene brings a *different* avatar. A story
  // normally keeps one narrator throughout, and preloading the model already on
  // screen actively hurt: this fetch fired before the canvas had finished
  // loading the very same file, so neither could reuse the other's cache entry
  // and a multi-megabyte GLB came down twice on the critical path.
  const currentModelUrl = sceneData?.content?.avatar?.modelUrl || '';
  const nextSceneId = storyScenes[index + 1]?.sceneId;
  const preloadedRef = useRef(new Set());
  useEffect(() => {
    // Wait for the current scene, otherwise there is nothing to compare against
    // and the preload races it exactly as before.
    if (!nextSceneId || !currentModelUrl) return;
    let active = true;
    getScene(nextSceneId)
      .then((data) => {
        if (!active) return;
        // The next scene's animation clip, if its pose has one — worth it even
        // when the avatar stays the same, which is the common case.
        preloadPresets([data?.content?.avatar?.posePreset]);
        const url = data?.content?.avatar?.modelUrl;
        if (!url || url === currentModelUrl) return;
        if (preloadedRef.current.has(url)) return;
        preloadedRef.current.add(url);
        // Load through three's own FileLoader rather than a bare fetch: that
        // fills THREE.Cache under the same URL key GLTFLoader looks up, so the
        // canvas reuses these bytes. A plain fetch only warmed the HTTP cache,
        // which the loader missed — the file came down a second time anyway.
        THREE.Cache.enabled = true;
        new THREE.FileLoader()
          .setResponseType('arraybuffer')
          .load(url, () => {}, undefined, () => {
            preloadedRef.current.delete(url); // failed — let it retry later
          });
      })
      .catch(() => {});
    return () => { active = false; };
  }, [nextSceneId, currentModelUrl]);

  // ── Derived values ────────────────────────────────────────────
  const transform = useMemo(() => {
    if (!sceneData?.content?.avatar?.transform) return null;
    const t = sceneData.content.avatar.transform;
    return {
      positionX: t.position?.[0] ?? 0,
      positionY: t.position?.[1] ?? 0,
      positionZ: t.position?.[2] ?? 0,
      rotationY: ((t.rotation?.[1] ?? 0) * 180) / Math.PI,
      scale: t.scale?.[0] ?? 1,
    };
  }, [sceneData]);

  // Before the first play and after the last scene the canvas is a title card:
  // the narrator on stage with the words beside them, and none of the player.
  const opening = !hasStarted || hasFinished;
  const title = stripEmojis(story?.metadata?.title) || t('appTitle');
  const privateBadge = story && story.isPublic === false && (
    // The author can open an unpublished story, so say so — otherwise this URL
    // looks shareable and 404s for whoever receives it.
    <span title={t('viewerPrivatePreviewHint')} className="selo-privado">
      {t('viewerPrivatePreview')}
    </span>
  );
  // Only when there is something to switch to. The visitor's own browser
  // already chose; this is for when it chose wrong.
  const languagePicker = offeredLanguages.length > 1 && (
    <select
      data-testid="narration-language"
      aria-label={t('viewerNarrationLanguage')}
      value={narration.language || offeredLanguages[0]}
      onChange={(e) => setNarrationLang(e.target.value)}
      className="min-h-10 rounded-full border border-gray-600 bg-gray-800 px-3 text-sm text-gray-100"
    >
      {offeredLanguages.map((lang) => (
        <option key={lang} value={lang}>{lang.toUpperCase()}</option>
      ))}
    </select>
  );
  const scaleLabel = `${Math.round(scale * 100)}%`;
  // Sends the user to the /ar mode menu (Surface AR, Quick/markerless AR,
  // Marker AR) instead of a single hardcoded mode — not every device
  // supports WebXR hit-test, so the user needs to pick what works for them.
  // Carries the current scene's markerUrl (if set) so it's pre-filled if the
  // user picks Marker AR from the menu.
  const currentMarkerUrl = storyScenes[index]?.markerUrl || '';
  // Carries the language being heard, so AR does not fall back to the
  // device's own after the visitor chose another one here.
  const arHref = `/ar?storyId=${id}${narration.language ? `&lang=${encodeURIComponent(narration.language)}` : ''}${sceneData?.content?.avatar?.modelUrl ? `&modelUrl=${encodeURIComponent(sceneData.content.avatar.modelUrl)}` : ''}${currentMarkerUrl ? `&markerUrl=${encodeURIComponent(currentMarkerUrl)}` : ''}`;

  // ── Render ────────────────────────────────────────────────────
  return (
    <div className="flex flex-col h-dvh bg-gray-900 text-white overflow-hidden">
      {!fullscreen && (loading || error || !opening) && (
        <div className="hidden md:block shrink-0">
          <Header />
        </div>
      )}

      {loading ? (
        <div className="relative flex-1 flex flex-col gap-4 p-6">
          <div className="flex-1 flex flex-col gap-4 animate-pulse">
            <div className="h-6 w-48 rounded bg-gray-700/60" />
            <div className="h-4 w-72 rounded bg-gray-700/40" />
            <div className="flex-1 rounded-xl bg-gray-800/60" />
          </div>
          {/* The server sleeps when nobody has used it for a while, and the
              first visitor after that waits about fifty seconds for it. That
              wait used to be a silent pulsing skeleton — long enough for
              someone who scanned a poster to decide it was broken and leave. */}
          {slowLoad && (
            <div className="absolute inset-0 flex items-center justify-center p-6" role="status">
              <div className="max-w-xs rounded-2xl border border-white/10 bg-gray-900/90 px-5 py-4 text-center shadow-xl">
                <div className="mx-auto mb-3 h-8 w-8 animate-spin rounded-full border-4 border-cyan-400 border-t-transparent" />
                <p className="font-semibold text-white">{t('viewerWakingTitle')}</p>
                <p className="mt-1 text-sm text-gray-300">{t('viewerWakingBody')}</p>
              </div>
            </div>
          )}
        </div>
      ) : error ? (
        <ViewerError kind={error} onRetry={() => { setError(''); setReloadKey((n) => n + 1); }} />
      ) : (
        <>
          {/* Top bar */}
          {!fullscreen && !opening && (
          <div className="shrink-0 border-b border-gray-700 bg-gray-800 px-4 py-3 flex items-center justify-between gap-3">
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-lg font-semibold">{title}</h2>
                {privateBadge}
                {languagePicker}
              </div>
              {story?.metadata?.description && (
                <p className="text-sm text-gray-400">{linkifyText(story.metadata.description)}</p>
              )}
              {/* Said plainly rather than silently substituted: someone who
                  scanned a code expecting their own language should know why
                  they are hearing another. */}
              {narration.isFallback && (
                <p className="text-xs text-amber-300">{t('viewerNarrationFallback')}</p>
              )}
            </div>
            <div className="hidden md:flex shrink-0 items-center gap-2 text-sm">
              <button onClick={() => setIndex((p) => Math.max(0, p - 1))} disabled={index <= 0}
                aria-label={t('viewerPrev')} title={t('viewerPrev')}
                className="grid h-11 w-11 place-items-center rounded-full text-gray-200 hover:bg-gray-700 disabled:opacity-40">
                <Icon name="skip-back" className="h-5 w-5" />
              </button>
              <button onClick={() => setIsPlaying((p) => !p)}
                aria-label={isPlaying ? t('pause') : t('play')} title={isPlaying ? t('pause') : t('play')}
                className="grid h-11 w-11 place-items-center rounded-full bg-cyan-700 text-white hover:bg-cyan-600">
                <PlayGlyph shape={isPlaying ? 'pause' : 'play'} />
              </button>
              <button onClick={() => setIndex((p) => Math.min(storyScenes.length - 1, p + 1))}
                disabled={index >= storyScenes.length - 1}
                aria-label={t('viewerNext')} title={t('viewerNext')}
                className="grid h-11 w-11 place-items-center rounded-full text-gray-200 hover:bg-gray-700 disabled:opacity-40">
                <Icon name="skip-forward" className="h-5 w-5" />
              </button>
              <span className="min-w-10 text-center tabular-nums text-gray-300">
                {storyScenes.length ? `${index + 1}/${storyScenes.length}` : '0/0'}
              </span>
              <label className="ml-2 flex items-center gap-2 text-gray-300">
                {t('scale')}
                <input type="range" min="0.6" max="1.4" step="0.01" value={scale}
                  onChange={(e) => setScale(Number(e.target.value))}
                  className="w-24 accent-cyan-400" />
                <span className="w-11 text-right tabular-nums">{scaleLabel}</span>
              </label>
              <Link to={arHref}
                className="ml-2 flex min-h-11 items-center gap-2 rounded-full border border-gray-500 px-4 font-semibold text-gray-100 hover:bg-gray-700">
                <Icon name="cube" className="h-4 w-4" />
                {t('viewerOpenAr')}
              </Link>
            </div>
          </div>
          )}

          {/* Canvas area */}
          <div
            className={`flex-1 overflow-hidden relative ${fullscreen || opening ? '' : 'pb-24 md:pb-0'}`}
            onClick={() => { if (hasStarted) setIndex((p) => Math.min(p + 1, storyScenes.length - 1)); }}
          >

            {opening && (
              // The canvas behind this advances the story when tapped, so the
              // title card has to keep its own taps to itself.
              <div className="abertura ar-dark" onClick={(e) => e.stopPropagation()}>
                <div className="abertura-topo">
                  <Link to="/" aria-label="ContAR">
                    <img src={`${import.meta.env.BASE_URL}logo/contar-logo-negativo.svg`} alt="ContAR" />
                  </Link>
                  <div className="flex items-center gap-2">
                    {privateBadge}
                    {!needsLanguageChoice && languagePicker}
                  </div>
                </div>

                {hasFinished ? (
                  <div className="abertura-texto">
                    <p className="abertura-fim">{t('viewerTheEnd')}</p>
                    <h2>{title}</h2>
                    <div className="abertura-acoes">
                      <button onClick={restart} className="abertura-botao">
                        {t('viewerWatchAgain')}
                      </button>
                      <Link to={arHref} className="abertura-botao-linha">{t('viewerOpenAr')}</Link>
                    </div>
                    {/* The moment someone has just watched a whole story is the
                        one moment they might want to make one. Into the editor,
                        not a sign-up form: they can change the words and hear it
                        before being asked for anything. */}
                    <p className="abertura-nota">
                      {t('viewerMakeYourOwnHint')}{' '}
                      <Link to="/experimentar">{t('viewerMakeYourOwn')}</Link>
                    </p>
                  </div>
                ) : (
                  <div className="abertura-texto">
                    <h1>{title}</h1>
                    {story?.metadata?.description && (
                      <p className="abertura-descricao">{linkifyText(story.metadata.description)}</p>
                    )}
                    {needsLanguageChoice && <p>{t('viewerNotInYourLanguage')}</p>}
                    <div className="abertura-acoes">
                      {needsLanguageChoice ? offeredLanguages.map((lang) => (
                        <button key={lang} lang={lang} onClick={() => startIn(lang)} className="abertura-botao">
                          <PlayGlyph className="h-5 w-5" />
                          {t('viewerListenIn', { language: languageName(lang) })}
                        </button>
                      )) : (
                        <button onClick={handleStart} className="abertura-botao">
                          <PlayGlyph className="h-5 w-5" />
                          {t('viewerStart')}
                        </button>
                      )}
                      <Link to={arHref} className="abertura-botao-linha">{t('viewerOpenAr')}</Link>
                    </div>
                    <p className="abertura-nota" role="status">
                      {avatarSettled
                        ? `${t('viewerSceneCount', { count: storyScenes.length })} · ${t('viewerAudioNote')}`
                        : t('viewerLoadingAvatar')}
                    </p>
                  </div>
                )}
              </div>
            )}

            {/* One mark per scene: how far along the story is, and how much is
                left, without a percentage nobody asked for. */}
            {!opening && (
              <div className="andamento" aria-hidden="true">
                {storyScenes.map((scene, i) => (
                  <i key={`${scene.sceneId}-${i}`}>
                    <b style={{ transform: `scaleX(${i < index ? 1 : i === index ? sceneProgress / 100 : 0})` }} />
                  </i>
                ))}
              </div>
            )}

            {/* Fullscreen toggle */}
            {!opening && <button
              onClick={(e) => { e.stopPropagation(); setFullscreen((v) => !v); }}
              className="md:hidden absolute top-5 right-3 z-30 rounded-full bg-gray-900/60 border border-white/20 w-10 h-10 flex items-center justify-center text-white text-lg backdrop-blur-sm active:bg-gray-900/80"
              aria-label={fullscreen ? 'Sair da tela cheia' : 'Tela cheia'}
            >
              {fullscreen
                ? <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="w-5 h-5"><path d="M18 6 6 18M6 6l12 12"/></svg>
                : <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="w-5 h-5"><path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7"/></svg>
              }
            </button>}

            {/* Mobile controls */}
            {!fullscreen && !opening && (
            <div className="md:hidden fixed inset-x-0 bottom-0 z-30 border-t border-gray-700 bg-gray-950 px-4 py-3"
              onClick={(e) => e.stopPropagation()}>
              {/* No scene counter here: the marks over the canvas already say it. */}
              <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2 text-sm">
                <div className="col-start-2 flex items-center gap-3">
                  <button onClick={() => setIndex((p) => Math.max(0, p - 1))} disabled={index <= 0}
                    aria-label={t('viewerPrev')}
                    className="grid h-12 w-12 place-items-center rounded-full text-gray-200 active:bg-gray-700 disabled:opacity-40">
                    <Icon name="skip-back" className="h-5 w-5" />
                  </button>
                  <button onClick={() => setIsPlaying((p) => !p)} aria-label={isPlaying ? t('pause') : t('play')}
                    className="grid h-14 w-14 place-items-center rounded-full bg-cyan-700 text-white active:bg-cyan-600">
                    <PlayGlyph shape={isPlaying ? 'pause' : 'play'} className="h-7 w-7" />
                  </button>
                  <button onClick={() => setIndex((p) => Math.min(storyScenes.length - 1, p + 1))}
                    disabled={index >= storyScenes.length - 1} aria-label={t('viewerNext')}
                    className="grid h-12 w-12 place-items-center rounded-full text-gray-200 active:bg-gray-700 disabled:opacity-40">
                    <Icon name="skip-forward" className="h-5 w-5" />
                  </button>
                </div>
                <Link to={arHref} aria-label={t('viewerOpenAr')}
                  className="flex min-h-12 items-center gap-1.5 justify-self-end rounded-full border border-gray-500 px-3 font-semibold text-gray-100">
                  <Icon name="cube" className="h-4 w-4" />
                  AR
                </Link>
              </div>
            </div>
            )}

            {/* Scene canvas */}
            <div className="h-full w-full origin-center transition-transform duration-300"
              style={{ transform: opening ? undefined : `scale(${scale})` }}>
              {sceneData ? (
                sceneData?.content?.avatar?.modelUrl ? (
                  <Suspense fallback={
                    <div className="flex h-full items-center justify-center bg-gray-900">
                      <div className="flex flex-col items-center gap-4">
                        <div className="h-12 w-12 animate-spin rounded-full border-4 border-cyan-400 border-t-transparent" />
                        <p className="text-sm text-cyan-200 font-medium">{t('viewerPreparing')}</p>
                        <p className="text-xs text-gray-400">{t('viewerWait')}</p>
                      </div>
                    </div>
                  }>
                    {/* A model nobody has tested can throw while rendering; keeping
                        that inside the canvas leaves the rest of the screen usable.
                        Keyed on the avatar, so loading another one tries again. */}
                    <ErrorBoundary compact resetKey={sceneData.content.avatar.modelUrl}>
                      <SceneCanvas
                        avatarUrl={sceneData.content.avatar.modelUrl}
                        transform={transform}
                        posePreset={sceneData?.content?.avatar?.posePreset || 'idle'}
                        // Nobody is speaking over the title card.
                        speechText={opening ? '' : narration.text}
                        opening={opening}
                        sentenceTimeline={narration.sentenceTimeline}
                        textDisplayMode={sceneData?.content?.narrative?.displayMode || 'bubble'}
                        vrmaUrl={sceneData?.content?.avatar?.vrmaUrl || ''}
                        animSpeed={sceneData?.content?.avatar?.animSpeed ?? 1}
                        animLoopOnce={Boolean(sceneData?.content?.avatar?.animLoopOnce)}
                        vrmExpression={sceneData?.content?.avatar?.vrmExpression || ''}
                        analyserRef={audio.analyserRef}
                        narrationAudioUrl={audio.audioUrl}
                        lipSyncConfig={audio.lipSyncConfig}
                        visemeTimeline={audio.visemeTimeline}
                        audioCurrentTime={audio.audioCurrentTime}
                        isSpeaking={audio.isSpeaking || audio.isPlaying}
                        onAvatarStatus={(status, url) => setAvatarReport({ status, url })}
                      />
                    </ErrorBoundary>
                  </Suspense>
                ) : (
                  <div className="h-full flex flex-col items-center justify-center bg-gray-900 gap-4 px-6 text-center">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" className="w-14 h-14 text-gray-600"><path d="M12 12a4 4 0 1 0-4-4 4 4 0 0 0 4 4Zm-7 7a7 7 0 0 1 14 0"/></svg>
                    <p className="text-gray-300 font-medium">{t('noAvatarInScene')}</p>
                    <p className="text-xs text-gray-400 max-w-xs">
                      Abra esta cena no editor, selecione um avatar e salve novamente.
                    </p>
                  </div>
                )
              ) : (
                <div className="h-full flex items-center justify-center text-gray-400">
                  {t('viewerSceneNotFound')}
                </div>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
