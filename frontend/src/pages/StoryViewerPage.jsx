import React, { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import ErrorBoundary from '../components/ui/ErrorBoundary';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import Header from '../components/ui/Header';
import Icon from '../components/ui/Icon';
import PlayGlyph from '../components/ui/PlayGlyph';
import { markStoryFinished } from '../api/sceneApi';
import i18n from '../i18n';
import ViewerError from '../components/ui/ViewerError';
import useAudio from '../hooks/useAudio';
import usePlayback from '../hooks/usePlayback';
import { voiceFromAudio } from '../hooks/narrationVoice';
import { useCalm, useViewerPrefs } from '../store/useViewerPrefs';
import { faceOf } from '../utils/faceMood';
import { stageFromContent } from '../utils/stageSet';
import { calmPreset, captionMode } from '../utils/viewerPrefs';
import PlayerSettings from '../components/player/PlayerSettings';
import PlayerPrompt from '../components/player/PlayerPrompt';
import SceneSteps from '../components/player/SceneSteps';
import PlayerChoice from '../components/player/PlayerChoice';
import RecordingNotice from '../components/sessions/RecordingNotice';
import { useIsGuided } from '../store/useRecording';
import { usePlayAccess } from '../hooks/usePlayAccess';
import { stripEmojis, linkifyText } from '../utils/text';
import { secondCharacter } from '../utils/dialogue';
import { useDialogueEnabled } from '../hooks/useAppConfig';
import { wordsFit } from '../utils/stageFraming';
import './viewer.css';

const SceneCanvas = lazy(() => import('../components/3d/SceneCanvas'));

export default function StoryViewerPage() {
  const { id } = useParams();
  const { t }  = useTranslation();
  const audio  = useAudio();

  // The canvas's last word on its avatar: which model, and whether it has
  // finished loading. Kept with the URL so readiness belongs to one model —
  // the next scene with the same narrator is ready at once, a different one
  // waits for its own load, and nothing has to be reset on a scene change.
  const [avatarReport, setAvatarReport] = useState({ status: 'loading', url: '' });
  // Which QR code or link this visit came from, so the author can tell the
  // poster from the slide from the handout. Read once — it is a property of
  // the arrival, not of the session.
  const [searchParams] = useSearchParams();
  const sourceTag = searchParams.get('from') || '';
  const [scale, setScale]               = useState(1);
  const [fullscreen, setFullscreen]     = useState(false);

  const calm = useCalm();
  // In a recorded session the screen is in a child's hands, on an adult's
  // account: nothing on it leads out of the story.
  const guided = useIsGuided(id);
  const playAccess = usePlayAccess();
  const pressRef = useRef(null);
  const { motionRate, captions, manualAdvance, plainStage, lockView } = useViewerPrefs();
  const playback = usePlayback(id, {
    voice: voiceFromAudio(audio),
    sourceTag,
    preloadAvatar: true,
    // A scene without an avatar never mounts the canvas, so it would otherwise
    // wait for a report that never comes. One that failed to load is settled.
    isReady: (scene) => {
      const url = scene?.content?.avatar?.modelUrl;
      return !url || (avatarReport.url === url && avatarReport.status !== 'loading');
    },
  });
  const {
    story, scenes: storyScenes, loading, error, reload,
    index, currentScene: sceneData, ready: avatarSettled, transitionNote,
    hasStarted, isWaiting, hasFinished,
    start, restart, next, prev, togglePlay,
    branching, isAsking, isLastScene, steps, question, answer, canPause,
    narration, setNarrationLanguage, offeredLanguages, needsLanguageChoice,
    focus, lineFaces,
  } = playback;
  // A dialogue's second character, unless this server has dialogue off
  // (DIALOGUE_ENABLED=false): then the first one says every line.
  const dialogueOn = useDialogueEnabled();
  const stageSet = useMemo(() => stageFromContent(sceneData?.content), [sceneData]);
  const second = useMemo(
    () => secondCharacter(sceneData?.content, { enabled: dialogueOn }),
    [sceneData, dialogueOn],
  );

  // In a branching story, back is the way taken, and on is never past a
  // question: the answer is the way on.
  const cannotGoBack = branching ? (steps?.visited.length ?? 1) < 2 : index <= 0;
  const cannotGoOn = branching ? isAsking || (isLastScene && !isWaiting) : index >= storyScenes.length - 1;

  // True once loading has run long enough to be a sleeping server waking up
  // rather than an ordinary fetch.
  const [slowLoad, setSlowLoad]         = useState(false);
  useEffect(() => {
    if (!loading) return undefined;
    const id = setTimeout(() => setSlowLoad(true), 4000);
    return () => clearTimeout(id);
  }, [loading]);
  // Reported once per visit: watching it twice is one person who stayed.
  const reportedFinishRef = useRef(false);
  useEffect(() => {
    if (!hasFinished || reportedFinishRef.current || !id) return;
    reportedFinishRef.current = true;
    markStoryFinished(id);
  }, [hasFinished, id]);

  const languageName = (lang) => {
    try {
      const name = new Intl.DisplayNames([i18n.language], { type: 'language' }).of(lang);
      return name ? name.charAt(0).toLocaleUpperCase(i18n.language) + name.slice(1) : lang.toUpperCase();
    } catch {
      return lang.toUpperCase();
    }
  };
  // ── Keyboard navigation ───────────────────────────────────────
  useEffect(() => {
    if (!hasStarted) return;
    const handleKeyDown = (e) => {
      // A focused control keeps its own keys: space presses the button it is
      // on, and arrows move through a list, not through the story.
      if (e.target.closest?.('input, select, textarea')) return;
      if (e.key === ' ' && e.target.closest?.('button, a')) return;
      switch (e.key) {
        case 'ArrowRight':
        case 'ArrowDown':
          e.preventDefault();
          next();
          break;
        case 'ArrowLeft':
        case 'ArrowUp':
          e.preventDefault();
          prev();
          break;
        case ' ':
          e.preventDefault();
          togglePlay();
          break;
        default:
          break;
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  });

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
  const authoredPose = sceneData?.content?.avatar?.posePreset || 'idle';
  const posePreset = calm ? calmPreset(authoredPose) : authoredPose;

  // In calm mode a change of character, and the title card giving way to the
  // story, come up out of the dark stage instead of cutting.
  const stageRef = useRef(null);
  const [stepsHeight, setStepsHeight] = useState(0);
  // How much of the stage's bottom a question covers, its answers included.
  const [asked, setAsked] = useState({ footroom: 0, height: 0 });
  const onQuestionTop = useCallback((top) => {
    const stage = stageRef.current;
    setAsked(top === null || !stage
      ? { footroom: 0, height: 0 }
      : { footroom: Math.max(0, stage.offsetTop + stage.offsetHeight - top), height: stage.offsetHeight });
  }, []);
  const avatarLoading = avatarReport.status === 'loading';
  useEffect(() => {
    if (!calm || avatarLoading) return;
    stageRef.current?.animate?.([{ opacity: 0 }, { opacity: 1 }], { duration: 1200, easing: 'ease-out' });
  }, [calm, opening, avatarLoading, avatarReport.url]);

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
      onChange={(e) => setNarrationLanguage(e.target.value)}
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
      <RecordingNotice storyId={id} className="relative z-50 shrink-0" />
      {!fullscreen && !guided && (loading || error || !opening) && (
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
        <ViewerError kind={error} onRetry={reload} />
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
              <button onClick={prev} disabled={cannotGoBack}
                aria-label={t('viewerPrev')} title={t('viewerPrev')}
                className="grid h-11 w-11 place-items-center rounded-full text-gray-200 hover:bg-gray-700 disabled:opacity-40">
                <Icon name="skip-back" className="h-5 w-5" />
              </button>
              <button onClick={togglePlay}
                aria-label={canPause ? t('pause') : t('play')} title={canPause ? t('pause') : t('play')}
                className="grid h-11 w-11 place-items-center rounded-full bg-cyan-700 text-white hover:bg-cyan-600">
                <PlayGlyph shape={canPause ? 'pause' : 'play'} />
              </button>
              <button onClick={next}
                disabled={cannotGoOn}
                aria-label={t('viewerNext')} title={t('viewerNext')}
                className="grid h-11 w-11 place-items-center rounded-full text-gray-200 hover:bg-gray-700 disabled:opacity-40">
                <Icon name="skip-forward" className="h-5 w-5" />
              </button>
              <label className="ml-2 flex items-center gap-2 text-gray-300">
                {t('scale')}
                <input type="range" min="0.6" max="1.4" step="0.01" value={scale}
                  onChange={(e) => setScale(Number(e.target.value))}
                  className="w-24 accent-cyan-400" />
                <span className="w-11 text-right tabular-nums">{scaleLabel}</span>
              </label>
              <PlayerSettings className="ml-2" />
              {!guided && <Link to={arHref}
                className="flex min-h-11 items-center gap-2 rounded-full border border-gray-500 px-4 font-semibold text-gray-100 hover:bg-gray-700">
                <Icon name="cube" className="h-4 w-4" />
                {t('viewerOpenAr')}
              </Link>}
            </div>
          </div>
          )}

          {/* Canvas area */}
          <div
            className={`flex-1 overflow-hidden relative ${fullscreen || opening ? '' : 'pb-24 md:pb-0'}`}
            // Whoever turned on "only when I say so" means the button, not a hand
            // that brushed the screen.
            // Nor one that turned the picture: a mouse lets go with a click, and the
            // scene was skipped by whoever dragged it.
            onPointerDownCapture={(e) => { pressRef.current = [e.clientX, e.clientY]; }}
            onClick={(e) => {
              const [x, y] = pressRef.current || [e.clientX, e.clientY];
              if (hasStarted && !manualAdvance && Math.hypot(e.clientX - x, e.clientY - y) < 8) next();
            }}
          >

            {opening && (
              // The canvas behind this advances the story when tapped, so the
              // title card has to keep its own taps to itself.
              <div className="abertura ar-dark" onClick={(e) => e.stopPropagation()}>
                <div className="abertura-topo">
                  {guided ? (
                    <img src={`${import.meta.env.BASE_URL}logo/contar-logo-negativo.svg`} alt="ContAR" />
                  ) : (
                    <Link to="/" aria-label="ContAR">
                      <img src={`${import.meta.env.BASE_URL}logo/contar-logo-negativo.svg`} alt="ContAR" />
                    </Link>
                  )}
                  <div className="flex items-center gap-2">
                    {privateBadge}
                    {!needsLanguageChoice && languagePicker}
                    <PlayerSettings />
                  </div>
                </div>

                {hasFinished ? (
                  <div className="abertura-texto">
                    <p className="abertura-fim">{t('viewerTheEnd')}</p>
                    <h2>{title}</h2>
                    <div className="abertura-acoes">
                      {/* A mediated session's access ends with the story: there is no again. */}
                      {!playAccess && (
                        <button onClick={restart} className="abertura-botao">
                          {t('viewerWatchAgain')}
                        </button>
                      )}
                      {!guided && <Link to={arHref} className="abertura-botao-linha">{t('viewerOpenAr')}</Link>}
                    </div>
                    {/* The moment someone has just watched a whole story is the
                        one moment they might want to make one. Into the editor,
                        not a sign-up form: they can change the words and hear it
                        before being asked for anything. */}
                    <p className="abertura-nota">
                      {guided ? t('recordingHandBack') : t('viewerMakeYourOwnHint')}{' '}
                      {/* In a session the way back, if any, is in the notice above. */}
                      {!guided && <Link to="/experimentar">{t('viewerMakeYourOwn')}</Link>}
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
                        <button key={lang} lang={lang} onClick={() => start({ inLanguage: lang })} className="abertura-botao">
                          <PlayGlyph className="h-5 w-5" />
                          {t('viewerListenIn', { language: languageName(lang) })}
                        </button>
                      )) : (
                        <button onClick={() => start()} className="abertura-botao">
                          <PlayGlyph className="h-5 w-5" />
                          {t('viewerStart')}
                        </button>
                      )}
                      {!guided && <Link to={arHref} className="abertura-botao-linha">{t('viewerOpenAr')}</Link>}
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

            {!opening && <SceneSteps playback={playback} slim={fullscreen} onHeight={setStepsHeight} className="passos-palco" />}

            <PlayerPrompt playback={playback} className={transitionNote ? 'passagem-palco' : `decisao-palco ${fullscreen ? '' : 'decisao-larga'}`} />
            <PlayerChoice playback={playback} onTop={onQuestionTop} className={`escolha-palco ${fullscreen ? 'escolha-cheia' : ''}`} />

            {/* Fullscreen toggle. Offered on narrow screens only, but once on it
                stays in every width: a phone turned on its side is wider than
                md, and hiding it there left no way out of full screen. */}
            {!opening && <button
              onClick={(e) => { e.stopPropagation(); setFullscreen((v) => !v); }}
              className={`${fullscreen ? '' : 'md:hidden'} absolute top-2 right-3 z-30 rounded-full bg-gray-900/60 border border-white/20 w-10 h-10 flex items-center justify-center text-white text-lg backdrop-blur-sm active:bg-gray-900/80`}
              aria-label={t(fullscreen ? 'playerExitFullscreen' : 'playerFullscreen')}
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
                <PlayerSettings className="justify-self-start" />
                {isWaiting && !transitionNote ? (
                  <PlayerPrompt playback={playback} inRow className="col-span-2" />
                ) : <>
                <div className="col-start-2 flex items-center gap-3">
                  <button onClick={prev} disabled={cannotGoBack}
                    aria-label={t('viewerPrev')}
                    className="grid h-12 w-12 place-items-center rounded-full text-gray-200 active:bg-gray-700 disabled:opacity-40">
                    <Icon name="skip-back" className="h-5 w-5" />
                  </button>
                  <button onClick={togglePlay} aria-label={canPause ? t('pause') : t('play')}
                    className="grid h-14 w-14 place-items-center rounded-full bg-cyan-700 text-white active:bg-cyan-600">
                    <PlayGlyph shape={canPause ? 'pause' : 'play'} className="h-7 w-7" />
                  </button>
                  <button onClick={next}
                    disabled={cannotGoOn} aria-label={t('viewerNext')}
                    className="grid h-12 w-12 place-items-center rounded-full text-gray-200 active:bg-gray-700 disabled:opacity-40">
                    <Icon name="skip-forward" className="h-5 w-5" />
                  </button>
                </div>
                {!guided && <Link to={arHref} aria-label={t('viewerOpenAr')}
                  className="flex min-h-12 items-center gap-1.5 justify-self-end rounded-full border border-gray-500 px-3 font-semibold text-gray-100">
                  <Icon name="cube" className="h-4 w-4" />
                  AR
                </Link>}
                </>}
              </div>
            </div>
            )}

            {/* Scene canvas */}
            <div ref={stageRef} className={`h-full w-full origin-center transition-transform duration-300 ${calm ? 'palco-calmo' : ''}`}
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
                        posePreset={posePreset}
                        // Nobody is speaking over the title card.
                        speechText={opening ? '' : narration.text}
                        opening={opening}
                        headroom={opening ? 0 : stepsHeight}
                        footroom={opening ? 0 : asked.footroom}
                        sentenceTimeline={narration.sentenceTimeline}
                        textDisplayMode={wordsFit(asked.height, stepsHeight, asked.footroom)
                          ? captionMode(captions, sceneData?.content?.narrative?.displayMode || 'bubble')
                          : 'none'}
                        pace={motionRate}
                        calm={calm}
                        vrmaUrl={sceneData?.content?.avatar?.vrmaUrl || ''}
                        animSpeed={sceneData?.content?.avatar?.animSpeed ?? 1}
                        animLoopOnce={Boolean(sceneData?.content?.avatar?.animLoopOnce)}
                        face={faceOf(sceneData?.content?.avatar)}
                        lineFaces={lineFaces}
                        analyserRef={audio.analyserRef}
                        audioElRef={audio.audioElRef}
                        narrationAudioUrl={audio.audioUrl}
                        lipSyncConfig={audio.lipSyncConfig}
                        visemeTimeline={audio.visemeTimeline}
                        audioCurrentTime={audio.audioCurrentTime}
                        isSpeaking={audio.isSpeaking || audio.isPlaying}
                        onAvatarStatus={(status, url) => setAvatarReport({ status, url })}
                        onAvatarTap={question?.kind === 'tap' ? () => answer('') : undefined}
                        place={plainStage ? '' : stageSet.place}
                        props={stageSet.props}
                        shot={stageSet.shot}
                        resettable
                        lockView={lockView}
                        second={second}
                        focus={opening ? null : focus}
                      />
                    </ErrorBoundary>
                  </Suspense>
                ) : (
                  <div className="h-full flex flex-col items-center justify-center bg-gray-900 gap-4 px-6 text-center">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" className="w-14 h-14 text-gray-600"><path d="M12 12a4 4 0 1 0-4-4 4 4 0 0 0 4 4Zm-7 7a7 7 0 0 1 14 0"/></svg>
                    <p className="text-gray-300 font-medium">{t('noAvatarInScene')}</p>
                    <p className="text-xs text-gray-400 max-w-xs">
                      {t('playerNoAvatarHint')}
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
