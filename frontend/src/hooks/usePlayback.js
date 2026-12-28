import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import i18n from '../i18n';
import { getPublicStory, getScene } from '../api/sceneApi';
import { preloadPresets } from '../utils/animationLibrary';
import { baseLanguage, narrationLanguages, pickNarration } from '../utils/narration';
import { ADVANCE_ON_NARRATION, NARRATION_TAIL_SECONDS, normalizeAdvanceOn, readingSeconds, sceneAdvanceMs } from '../utils/sceneAdvance';
import { dialogueLanguages, dialogueLines, facesAt, turnGapMs } from '../utils/dialogue';
import { useDialogueEnabled } from './useAppConfig';
import { classifyViewerError } from '../utils/viewerError';
import { useCalm, useViewerPrefs } from '../store/useViewerPrefs';
import { recorder } from '../store/useRecording';
import { END, asks, longestToEnd, nextOf, toNodes, exitsOf } from '../utils/storyGraph';
import { confirmsChoice, remindAfter } from '../utils/interactionRules';

// How long a scene will wait for a narration file before giving up on it.
const NARRATION_WAIT_LIMIT_MS = 12000;

// An interval and not requestAnimationFrame: the window's own frames may stop
// while an immersive AR session is running, and the story with them.
const TICK_MS = 50;

const ALWAYS_READY = () => true;
const NO_TIMELINE = [];

/**
 * The one story player: which scene is on, when it moves on, pause, back, end.
 *
 * The browser viewer, the AR modes and the no-AR fallback each had their own,
 * and they had drifted: AR kept counting a timed scene's seconds while paused
 * and stalled for good on a narration that would not load; the fallback
 * ignored the visitor's language and a scene's seconds altogether.
 *
 * It decides *when*; the host decides how that looks and how it sounds.
 *
 * @param voice  how narration is played — see hooks/narrationVoice.js.
 * @param isReady  (scene) => is this scene's character in place? The clock and
 *   the narration both wait for it, or the voice arrives before the character.
 * @param preloadAvatar  also download the next scene's model ahead of time.
 */
export default function usePlayback(storyId, {
  voice, isReady = ALWAYS_READY, language = '', sourceTag = '', preloadAvatar = false,
}) {
  const [reloadKey, setReloadKey] = useState(0);
  const loadKey = `${storyId || ''}#${reloadKey}`;
  const [loaded, setLoaded] = useState({ key: '', story: null, scenes: [], error: '' });
  const [index, setIndex] = useState(0);
  const [sceneState, setSceneState] = useState({ key: '', data: null });
  // Which language the visitor hears: the one they chose, or the browser's.
  const [narrationLanguage, setNarrationLanguage] = useState(() => language || i18n.language);
  const [hasStarted, setHasStarted] = useState(false); // needs a tap first
  const [isPlaying, setIsPlaying] = useState(false);
  const [hasFinished, setHasFinished] = useState(false);
  // The scene is over and the next has not begun: there is a note to read in
  // between, or it is the visitor who says when to go on.
  const [isWaiting, setIsWaiting] = useState(false);
  // A branching story (docs/historias-interativas.md): the scenes visited, in
  // order, for going back the way the child came rather than up the list.
  const [trail, setTrail] = useState([0]);
  // The scene is over and its question is on: nothing moves until an answer.
  const [isAsking, setIsAsking] = useState(false);
  // Paused while a question is on. Waiting for an answer is not paused, and
  // pausing is not "did not answer".
  const [isHeld, setIsHeld] = useState(false);
  const { speechRate, motionRate, captions, volume, muted, manualAdvance, confirmChoice, remindSeconds } = useViewerPrefs();
  const calm = useCalm();
  const [progress, setProgress] = useState(0);
  const [narrationUnavailable, setNarrationUnavailable] = useState(false);
  const elapsedRef = useRef(0);

  // ── The story ─────────────────────────────────────────────────
  useEffect(() => {
    if (!storyId) return undefined;
    let active = true;
    getPublicStory(storyId, sourceTag)
      .then((story) => {
        if (!active) return;
        const scenes = Array.isArray(story?.scenes)
          ? [...story.scenes].sort((a, b) => (a?.order ?? 0) - (b?.order ?? 0))
          : [];
        setLoaded({ key: loadKey, story, scenes, error: '' });
        setIndex(0);
        setTrail([0]);
        setIsAsking(false);
        setIsHeld(false);
        setHasStarted(false);
        setIsPlaying(false);
        setHasFinished(false);
        setIsWaiting(false);
      })
      .catch((err) => {
        if (active) setLoaded({ key: loadKey, story: null, scenes: [], error: classifyViewerError(err) });
      });
    return () => { active = false; };
  // sourceTag is deliberately not a dependency: this fetch is what counts the
  // visit, and re-running it because the tag changed would count one person twice.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loadKey]);

  const isCurrent = Boolean(storyId) && loaded.key === loadKey;
  const { story, scenes, error } = isCurrent ? loaded : { story: null, scenes: [], error: '' };
  const loading = Boolean(storyId) && !isCurrent;

  // ── The scene ─────────────────────────────────────────────────
  const entry = scenes[index];
  const sceneId = entry?.sceneId || '';
  // A scene that leads to itself plays again: counted, so it is a new key.
  const [replays, setReplays] = useState(0);
  // With the position, so the same scene twice in a row still plays twice.
  const sceneKey = sceneId ? `${index}:${sceneId}:${replays}` : '';

  useEffect(() => {
    if (!sceneKey) return undefined;
    let active = true;
    // Settled either way: a scene that failed to load is as decided as one
    // that arrived, and both let the story go on.
    const settle = (data) => { if (active) setSceneState({ key: sceneKey, data }); };
    getScene(sceneId).then(settle).catch(() => settle(null));
    return () => { active = false; };
  }, [sceneKey, sceneId]);

  // Until the next scene arrives the previous one stays up, rather than a
  // blank stage; sceneIsLoaded is what tells the two apart.
  const currentScene = sceneKey ? sceneState.data : null;
  const sceneIsLoaded = Boolean(sceneKey) && sceneState.key === sceneKey;
  const ready = sceneIsLoaded && Boolean(isReady(currentScene));

  // A scene in lines (docs/historias-interativas.md, section 5): its lines
  // take the place of the narration, one at a time. With dialogue off on this
  // server, or no second character, the first says them all.
  const dialogueOn = useDialogueEnabled();
  const talk = dialogueLines(currentScene?.content, narrationLanguage, { twoOnStage: dialogueOn });
  const inLines = talk.lines.length > 0;
  // Which line is on, for the scene on stage: a new one starts from its first,
  // and while it is on its way the last one keeps its last line. Counted by
  // the scene asked for, the wait showed the old scene's first line again, for
  // as long as 2.4 s.
  const [turnState, setTurnState] = useState({ key: '', n: 0 });
  const turn = inLines && turnState.key === sceneState.key ? Math.min(turnState.n, talk.lines.length - 1) : 0;
  const line = inLines ? talk.lines[turn] : null;
  const lastLine = !inLines || turn === talk.lines.length - 1;
  const toLine = (n) => setTurnState({ key: sceneState.key, n });
  const narration = line
    ? { text: line.text, audioUrl: line.audioUrl, mouth: line.mouth, language: talk.language, sentenceTimeline: NO_TIMELINE, isFallback: talk.isFallback }
    : pickNarration(currentScene?.content?.narrative, narrationLanguage);
  const offeredLanguages = inLines ? dialogueLanguages(currentScene?.content) : narrationLanguages(currentScene?.content?.narrative);
  // A visitor whose language the story does not have is asked which of the
  // available ones to hear, rather than handed the original unannounced.
  const needsLanguageChoice = offeredLanguages.length > 0
    && !offeredLanguages.includes(baseLanguage(narrationLanguage));

  // ── What a recorded session is told ───────────────────────────
  // Nothing, for every visitor who was not asked and did not agree: the
  // recorder ignores it all unless it was armed for this story.
  // Every event says its scene's node as well as its position: once a story
  // branches, the position no longer says which scene it was. A scene saved
  // before node ids has none, and its events go without.
  const record = (type, data) => recorder.record(storyId, type, index,
    type === 'settings' ? data : { node: scenes[index]?.nodeId || '', ...data });

  // What applied, not "follow calm mode": that is what the session was played with.
  const settings = JSON.stringify({
    calm, manualAdvance, muted, speechRate, motionRate, captions,
    confirmChoice: confirmsChoice({ confirmChoice }, calm),
    remindSeconds: remindAfter({ remindSeconds }, calm),
  });
  const recordedSettings = useRef('');
  const recordSettings = () => {
    if (recordedSettings.current === settings) return;
    recordedSettings.current = settings;
    record('settings', JSON.parse(settings));
  };
  useEffect(() => {
    if (!hasStarted) return undefined;
    // Once the slider rests: what was chosen, not every step on the way there.
    const timer = setTimeout(recordSettings, 800);
    return () => clearTimeout(timer);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hasStarted, settings]);

  const recordedScene = useRef('');
  useEffect(() => {
    if (!hasStarted || !ready || recordedScene.current === sceneKey) return;
    recordedScene.current = sceneKey;
    record('scene_started');
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hasStarted, ready, sceneKey]);

  // ── The graph ─────────────────────────────────────────────────
  // A linear story is the list in order, as it always was; only a branching
  // one follows links, and a story saved before they existed has none.
  const branching = story?.flow === 'branching';
  const nodes = useMemo(() => toNodes(scenes), [scenes]);
  const node = nodes[index];
  const question = branching && asks(node) ? node.interaction : null;
  /** Where the story goes from here: a position, or END. */
  const exitFor = (optionId) => {
    if (branching) return nextOf(nodes, index, optionId);
    return index + 1 < scenes.length ? index + 1 : END;
  };

  // ── Moving between scenes ─────────────────────────────────────
  const moveTo = (position, { push = branching } = {}) => {
    const target = Math.max(0, Math.min(position, scenes.length - 1));
    elapsedRef.current = 0;
    setProgress(0);
    setHasFinished(false);
    setIsAsking(false);
    setIsHeld(false);
    // A scene that had ended was not paused: the story goes on from there.
    if (isWaiting || isAsking) {
      setIsWaiting(false);
      setIsPlaying(true);
    }
    if (push) setTrail((t) => [...t, target]);
    // In a branching story a scene can lead to itself ("again?"): that plays it
    // again rather than doing nothing.
    if (target === index) {
      if (branching) { voice.stop(); setReplays((n) => n + 1); }
      return;
    }
    setIndex(target);
  };
  // The visitor's own move, as opposed to the story moving on.
  const goTo = (position) => {
    const target = Math.max(0, Math.min(position, scenes.length - 1));
    if (target < index) record('went_back');
    // After a scene has ended, the next one is not a skip.
    else if (target > index + (isWaiting ? 1 : 0)) record('scene_skipped');
    if (target !== index) moveTo(target, { push: false });
  };
  const isLastScene = !question && exitFor() === END;
  // The author's note between this scene and the next. Not after a question:
  // the next scene depends on the answer, and the note on the way to one.
  const transitionNote = isLastScene || question ? '' : String(entry?.transitionText || '').trim();
  const finish = () => {
    elapsedRef.current = 0;
    setProgress(100);
    setIsPlaying(false);
    setIsWaiting(false);
    setIsAsking(false);
    setHasFinished(true);
    record('story_completed');
  };
  const advance = (target) => (target === END ? finish() : moveTo(target));
  // Past the last scene there is only the end, and only once it has played.
  const next = () => {
    if (isLastScene && isWaiting) return finish();
    if (!branching) return goTo(index + 1);
    // On to the question, not past it: the child's answer is the way on.
    if (question) {
      if (isAsking) return undefined;
      if (!isWaiting) record('scene_skipped');
      voice.stop();
      setIsWaiting(false);
      ask();
      return undefined;
    }
    if (!isWaiting) record('scene_skipped');
    return advance(exitFor());
  };
  const prev = () => {
    if (!branching) return goTo(index - 1);
    if (trail.length < 2) return undefined;
    record('went_back');
    const back = trail.slice(0, -1);
    setTrail(back);
    return moveTo(back[back.length - 1], { push: false });
  };
  /** Back to a scene already on the way, from the scene marks. */
  const goToStep = (step) => {
    if (!branching) return goTo(step);
    if (step < 0 || step >= trail.length - 1) return undefined;
    record('went_back');
    setTrail(trail.slice(0, step + 1));
    return moveTo(trail[step], { push: false });
  };
  /** The scene is over; its question is on, and waits. */
  function ask() {
    elapsedRef.current = 0;
    setProgress(100);
    setIsPlaying(false);
    setIsAsking(true);
    record('interaction_shown', { kind: question.kind, count: question.options?.length || 0 });
  }
  /**
   * The child's answer: an option, or a tap on the character (no option).
   * auto: the author's default option, taken because nobody answered, which
   * is recorded as that and never as the child's choice.
   */
  const answer = (optionId, { auto = false } = {}) => {
    if (!isAsking) return;
    if (question?.kind === 'tap') record('character_tapped');
    else record(auto ? 'default_used' : 'option_chosen', { optionId });
    advance(exitFor(optionId));
  };
  /** What happened during a question that is not an answer: an option heard, the question asked again. */
  const note = (type, data) => {
    if (isAsking && (type === 'option_heard' || type === 'reminded')) record(type, data);
  };

  const endScene = () => {
    record('scene_completed');
    if (question) ask();
    else if (manualAdvance || transitionNote) {
      elapsedRef.current = 0;
      setProgress(100);
      setIsPlaying(false);
      setIsWaiting(true);
    } else advance(exitFor());
  };

  // A note goes by itself once there has been time to read it, unless this
  // visitor is the one who decides.
  useEffect(() => {
    if (!isWaiting || manualAdvance) return undefined;
    const timer = setTimeout(next, ((readingSeconds(transitionNote) + 1) * 1000) / Math.min(1, speechRate));
    return () => clearTimeout(timer);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isWaiting, manualAdvance, transitionNote, speechRate]);

  // ── The narration ─────────────────────────────────────────────
  // Loaded as soon as the scene is known, played only once it is ready.
  const mayLoad = voice.loadsBeforeStart || hasStarted;
  useEffect(() => {
    if (!sceneState.key || !mayLoad) return undefined;
    // Another language is another recording, from its own beginning.
    elapsedRef.current = 0;
    setProgress(0);
    setNarrationUnavailable(false);
    voice.load(narration);
    return undefined;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sceneState, mayLoad, narration.audioUrl, narration.text, turn]);

  // A scene waiting on a narration that never loads would wait forever. After
  // this it falls back to its configured seconds: a story that runs short
  // beats one that stalls. Only while it is really waited for: counted from
  // the title screen, a visitor slow to tap found the first line given up on.
  useEffect(() => {
    if (!isPlaying || !ready || !narration.audioUrl) return undefined;
    const giveUp = setTimeout(() => setNarrationUnavailable(true), NARRATION_WAIT_LIMIT_MS);
    return () => clearTimeout(giveUp);
  }, [isPlaying, ready, sceneState, narration.audioUrl, narration.text, turn]);

  useEffect(() => {
    if (!hasStarted || !narration.audioUrl) return;
    if (isPlaying && ready) voice.play();
    else voice.pause();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hasStarted, isPlaying, ready, sceneState, narration.audioUrl, turn]);

  useEffect(() => {
    voice.setOutput({ rate: speechRate, volume: muted ? 0 : volume });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [speechRate, volume, muted]);

  useEffect(() => () => { voice.stop(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // ── The clock ─────────────────────────────────────────────────
  // null: the narration's length has not arrived yet. Hold the scene.
  // A line lasts its recording, or the time to read it, and then a short
  // pause before the next one; only the last keeps a scene's breath at the end.
  const lineMs = line
    ? sceneAdvanceMs({
      advanceOn: ADVANCE_ON_NARRATION,
      durationSeconds: readingSeconds(line.text) || 1,
      text: line.text,
      hasNarrationAudio: Boolean(line.audioUrl),
      audioDuration: voice.duration,
      audioUnavailable: narrationUnavailable,
      tailSeconds: lastLine ? NARRATION_TAIL_SECONDS : 0.15,
    })
    : null;
  // Not known is not zero: null plus the pause made 400 ms, and every line
  // whose recording was still on its way was passed over but the last.
  const talkMs = lineMs === null ? null : lineMs + (lastLine ? 0 : turnGapMs(calm));
  const durationMs = line
    ? talkMs
    : sceneAdvanceMs({
      advanceOn: entry?.advanceOn,
      durationSeconds: entry?.durationSeconds,
      text: narration.text,
      hasNarrationAudio: Boolean(narration.audioUrl),
      audioDuration: voice.duration,
      audioUnavailable: narrationUnavailable,
    });
  const followsVoice = Boolean(narration.audioUrl)
    && (Boolean(line) || normalizeAdvanceOn(entry?.advanceOn) === ADVANCE_ON_NARRATION);

  // The clock runs at the speed of the voice, so whoever slows the speech down
  // still hears the whole line. A silent scene is read: slower speech asks for
  // more time there too, but faster speech does not make anyone read faster.
  const pace = narration.audioUrl ? speechRate : Math.min(1, speechRate);

  useEffect(() => {
    if (!isPlaying || !ready || durationMs === null) return undefined;
    let last = performance.now();
    const count = () => {
      const now = performance.now();
      elapsedRef.current += (now - last) * pace;
      last = now;
    };
    const lines = inLines ? talk.lines.length : 1;
    const timer = setInterval(() => {
      count();
      // The whole conversation is the scene: its bar fills line by line.
      setProgress(Math.min(100, ((turn + Math.min(1, elapsedRef.current / durationMs)) / lines) * 100));
      if (elapsedRef.current < durationMs) return;
      // The clock says the line is over but the voice is still on it — it
      // stopped to buffer on a slow connection. Let it finish, within reason.
      if (followsVoice && voice.remaining() > 0.25
        && elapsedRef.current < durationMs + NARRATION_WAIT_LIMIT_MS) return;
      clearInterval(timer);
      if (!lastLine) {
        // On to the next line, from its own beginning.
        elapsedRef.current = 0;
        setNarrationUnavailable(false);
        toLine(turn + 1);
        return;
      }
      endScene();
    }, TICK_MS);
    return () => { count(); clearInterval(timer); };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isPlaying, ready, durationMs, sceneKey, scenes.length, followsVoice, pace, manualAdvance, turn, lastLine]);

  // ── Warm the next scene ───────────────────────────────────────
  // In a branching story, the first of the ways on: the one the eye meets.
  const nextPosition = branching ? exitsOf(nodes, index).find((t) => t !== END) : index + 1;
  const nextSceneId = scenes[nextPosition]?.sceneId;
  const currentModelUrl = currentScene?.content?.avatar?.modelUrl || '';
  const currentSecondUrl = currentScene?.content?.avatar2?.modelUrl || '';
  // With the avatar, wait for the current model: preloading the one already on
  // its way raced it, and a multi-megabyte file came down twice.
  const mayPreload = preloadAvatar ? Boolean(currentModelUrl) : hasStarted;
  const preloadedRef = useRef(new Set());
  useEffect(() => {
    if (!nextSceneId || !mayPreload) return undefined;
    let active = true;
    getScene(nextSceneId)
      .then((data) => {
        if (!active) return;
        // The clip the next pose needs, or the character stands still waiting.
        // A dialogue waits for both of its characters.
        const cast = [data?.content?.avatar, dialogueOn && data?.content?.avatar2].filter(Boolean);
        preloadPresets(cast.map((c) => c.posePreset));
        if (!preloadAvatar) return;
        const urls = new Set(cast.map((c) => c.modelUrl).filter(Boolean));
        // Through three's own loader: that fills THREE.Cache under the key
        // GLTFLoader looks up. A bare fetch only warmed the HTTP cache, which
        // the loader missed.
        THREE.Cache.enabled = true;
        for (const url of urls) {
          if (url === currentModelUrl || url === currentSecondUrl || preloadedRef.current.has(url)) continue;
          preloadedRef.current.add(url);
          new THREE.FileLoader()
            .setResponseType('arraybuffer')
            .load(url, () => {}, undefined, () => {
              preloadedRef.current.delete(url); // failed — let it retry later
            });
        }
      })
      .catch(() => {});
    return () => { active = false; };
  }, [nextSceneId, mayPreload, preloadAvatar, currentModelUrl, currentSecondUrl, dialogueOn]);

  // ── What the visitor can do ───────────────────────────────────
  /**
   * Must run directly inside the tap: audio has to be unlocked by a gesture.
   * With the character in place, playing is the unlock; with it still loading
   * — or with another language just chosen — that would say a word over an
   * empty stage, or in the wrong language, so unlock without a sound.
   */
  const start = ({ inLanguage = '', onUnlock } = {}) => {
    if (ready && !inLanguage && voice.loadsBeforeStart) voice.play();
    else voice.unlock();
    onUnlock?.();
    if (inLanguage) setNarrationLanguage(inLanguage);
    recordSettings();
    setHasStarted(true);
    setIsPlaying(true);
  };

  const restart = () => {
    voice.stop();
    toLine(0);
    elapsedRef.current = 0;
    setProgress(0);
    setHasFinished(false);
    setIsWaiting(false);
    setIsAsking(false);
    setIsHeld(false);
    setTrail([0]);
    setIndex(0);
    setIsPlaying(true);
  };

  const togglePlay = () => {
    // During a question, pause is pause: the question stays, and its timers stop.
    if (isAsking) {
      record(isHeld ? 'resumed' : 'paused');
      setIsHeld((held) => !held);
      return;
    }
    // Playing on from the end of a scene is hearing it again, from its start,
    // and a conversation from its first line.
    if (hasFinished || isWaiting) { voice.stop(); toLine(0); }
    record(hasFinished || isWaiting ? 'replayed' : isPlaying ? 'paused' : 'resumed');
    setHasFinished(false);
    setIsWaiting(false);
    setIsPlaying((playing) => !playing);
  };

  return {
    story, scenes, loading, error,
    reload: () => setReloadKey((key) => key + 1),
    index, currentScene, ready, progress,
    // The scene asked for is the one here: until then, nobody knows which
    // characters there are to wait for.
    sceneIsLoaded,
    hasStarted, isPlaying, isWaiting, hasFinished, isLastScene,
    start, restart, next, prev, goTo, togglePlay,
    transitionNote: isWaiting ? transitionNote : '',
    // Interactive stories. `steps` is null for a linear story, whose marks
    // are the list itself.
    branching, isAsking, isHeld, answer, note, goToStep,
    // What the play button offers. A question waiting is not playing, but its
    // button pauses it: showing "play" there would say the opposite.
    canPause: isPlaying || (isAsking && !isHeld),
    question: isAsking && question ? { ...question, nodeId: node.nodeId } : null,
    steps: branching ? {
      visited: trail,
      // "Scene 3 of up to 5", or just "Scene 3" when a loop is in reach.
      total: (() => {
        const rest = longestToEnd(nodes, index);
        return rest === null ? null : trail.length - 1 + rest;
      })(),
    } : null,
    narration, narrationLanguage, setNarrationLanguage, offeredLanguages, needsLanguageChoice,
    // Who is saying the current line: 0 or 1, or null in a scene of one
    // narration. Only while it is being said, so the mouth and the bubble
    // know when nobody is talking.
    speaker: line && isPlaying && ready ? line.speaker : null,
    // Who has the floor, playing or paused: the listener keeps looking at the
    // speaker during a pause, and the bubble stays over who said the words.
    focus: line ? line.speaker : null,
    // The faces the lines have put on each character so far, '' for the scene's
    // own; not before the start, when nobody has said anything yet.
    lineFaces: facesAt(hasStarted ? talk.lines : [], turn),
    dialogue: inLines ? { turn, count: talk.lines.length, twoOnStage: talk.lines.some((l) => l.speaker === 1) } : null,
  };
}
