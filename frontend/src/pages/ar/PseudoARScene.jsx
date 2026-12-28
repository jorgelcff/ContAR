import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import * as THREE from 'three';
import Header from '../../components/ui/Header';
import SpeechBubble from '../../components/3d/SpeechBubble';
import Icon from '../../components/ui/Icon';
import { useDeviceOrientation } from '../../hooks/useDeviceOrientation';
import { createSpeechMouth, showSound, SHUT } from '../../utils/speechMouth';
import {
  ARNarration,
  ARPoseRig,
  StoryOverlay,
  createARLipSync,
  createAvatarGLTFLoader,
  disposeObject3D,
  fitModelToGround,
  normalizeAvatarUrl,
  resolveSceneAvatarUrl,
  resolveSceneDisplayMode,
  resolveSceneFace,
  resolveScenePosePreset,
  saveScale,
  useARStory,
  useARViewer,
} from './arShared';

const PLACEMENT_DISTANCE = 1.8;
const CAMERA_HEIGHT = 1.6;
// A stable reference for "no sentence timeline" — a fresh `[]` literal on
// every render would retrigger the narration-timeline effect for no reason.
const EMPTY_SENTENCE_TIMELINE = [];

// "Pseudo-AR" / Magic Window: overlays the avatar scene on the live camera
// feed and drives the virtual camera's rotation from the device gyroscope, so
// the avatar appears anchored as the user pans the phone. No marker and no
// WebXR session required — works on iOS Safari and Android Chrome alike.
import { enterFullscreen, exitFullscreen } from '../../utils/fullscreen';
import { calmPreset } from '../../utils/viewerPrefs';
// The dialogue's names apart from the import above, which other work touches.
import { standBack } from '../../utils/arFraming';
import { ARDialogue, LoadNotice, useARDialogue } from './arShared';
import useAfter from '../../hooks/useAfter';
import { loadPercent } from '../../utils/loadProgress';

// After this long the wait says that the network may be the reason.
const SLOW_MS = 12000;
// A character already downloaded takes a moment to stand up: not worth a word.
const NOTICE_MS = 500;

// Height of an element as it changes, for what has to stay clear of it.
function useHeight() {
  const [height, setHeight] = useState(0);
  const ref = useCallback((node) => {
    if (!node) return undefined;
    const observer = new ResizeObserver(() => setHeight(node.offsetHeight));
    observer.observe(node);
    setHeight(node.offsetHeight);
    return () => { observer.disconnect(); setHeight(0); };
  }, []);
  return [ref, height];
}

export default function PseudoARScene({ modelUrl, initialScale = 1, storyId, language = '', narrativeAudioUrl, narrativeText, narrativeMouth = '', narrativeIsFallback, posePreset, face = '', displayMode, alone = null, onBack }) {
  const { t } = useTranslation();
  const containerRef = useRef(null);
  const videoRef = useRef(null);
  const rendererRef = useRef(null);
  const sceneRef = useRef(null);
  const cameraRef = useRef(null);
  const modelRootRef = useRef(null);
  const loaderRef = useRef(null);
  const streamRef = useRef(null);
  const scaleRef = useRef(initialScale);
  // Which way the camera looked when the scene was put in front of it.
  const anchorRef = useRef(null);
  // Pose / animation rig (matches the editor's poses & animation clips)
  const poseRigRef = useRef(null);
  const clockRef = useRef(new THREE.Clock());
  const effectivePoseRef = useRef('idle');
  const effectiveFaceRef = useRef('');
  const narrationTextRef = useRef('');
  const sentenceTimelineRef = useRef([]);
  // Lip sync
  const lipSyncRef = useRef(null);
  const [speechMouth] = useState(createSpeechMouth);
  // What is being said, for the mouth: read by the frame loop.
  const wordsRef = useRef(null);
  const deviceOrientation = useDeviceOrientation();

  const [arActive, setArActive] = useState(false);
  const [starting, setStarting] = useState(false);
  // The address last settled, not a "loading" flag: a flag set by the effect
  // that starts the download is still down on the render where the scene
  // changes, and that render took the old character for the new one.
  const [firstSettled, setFirstSettled] = useState({ url: '', ok: true });
  // Bytes so far, by address, for both characters.
  const [bytes, setBytes] = useState({});
  const [attempt, setAttempt] = useState(0);
  const [scale, setScale] = useState(initialScale);
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const [controlsMin, setControlsMin] = useState(false);
  // Camera and renderer, for the bubble that follows the narrator's head.
  const [stage, setStage] = useState(null);
  const [panelRef, panelHeight] = useHeight();
  const [storyBarRef, storyBarHeight] = useHeight();
  const scaleLabel = `${Math.round(scale * 100)}%`;
  const [speechPlaying, setSpeechPlaying] = useState(false);
  // The avatar is in front of the camera once the camera is running and the
  // model has finished loading (or failed — a story must not stall on it).
  // With two characters it waits for the second too (failing counts as settled).
  const [secondWanted, setSecondWanted] = useState('');
  const [secondSettled, setSecondSettled] = useState('');
  const [secondFailed, setSecondFailed] = useState('');
  const [firstWanted, setFirstWanted] = useState('');
  const loadingModel = Boolean(firstWanted) && firstSettled.url !== firstWanted;
  const loadingSecond = Boolean(secondWanted) && secondWanted !== secondSettled;
  const story = useARStory(storyId, {
    ready: arActive && !loadingModel && !loadingSecond,
    language,
  });
  // A dialogue's second character (ARDialogue in ./arShared.jsx).
  const dialogueRef = useRef(null);
  const focusRef = useRef(null);
  const dialogue = useARDialogue(story, storyId, alone);
  if (secondWanted !== dialogue.secondUrl) setSecondWanted(dialogue.secondUrl);
  focusRef.current = dialogue.focus;
  // The bubble goes over whoever says the line.
  const secondModelRef = useRef(null);
  secondModelRef.current = dialogue.listening && secondSettled === dialogue.secondUrl ? dialogueRef.current?.model : null;

  const cameraSupported = typeof navigator !== 'undefined' && !!navigator.mediaDevices?.getUserMedia;
  const effectiveModelUrl = resolveSceneAvatarUrl(story, storyId, modelUrl);
  const firstUrl = normalizeAvatarUrl(effectiveModelUrl) || '';
  if (firstWanted !== firstUrl) setFirstWanted(firstUrl);
  // What the visitor is told while waiting. The first scene is waited for
  // before the camera opens; the camera over an empty floor read as a crash.
  const waiting = loadingModel || loadingSecond || (Boolean(storyId) && !story.sceneIsLoaded);
  const failed = !waiting && Boolean((firstUrl && !firstSettled.ok) || (secondWanted && secondFailed === secondWanted));
  const slow = useAfter(waiting, SLOW_MS);
  const noticeDue = useAfter(waiting || failed, NOTICE_MS);
  const retry = () => {
    if (!firstSettled.ok) setFirstSettled({ url: '', ok: true });
    if (secondFailed) {
      dialogueRef.current?.forgetSecond();
      setSecondFailed('');
      setSecondSettled('');
    }
    setError('');
    setBytes({});
    setAttempt((n) => n + 1);
  };
  const load = {
    waiting,
    failed,
    slow,
    percent: loadPercent([{ url: firstUrl, done: !loadingModel }, { url: secondWanted, done: !loadingSecond }], bytes),
    onRetry: retry,
  };
  const viewer = useARViewer(poseRigRef, {
    // The first character listens, idle, while the second one speaks.
    posePreset: dialogue.listening ? 'idle' : resolveScenePosePreset(story, storyId, posePreset),
    displayMode: resolveSceneDisplayMode(story, storyId, displayMode),
  });
  const { motionRef, posePreset: effectivePosePreset, displayMode: effectiveDisplayMode } = viewer;
  effectivePoseRef.current = effectivePosePreset;
  const effectiveFace = resolveSceneFace(story, storyId, face);
  effectiveFaceRef.current = effectiveFace;
  const narrationText = storyId
    // The chosen language's text. This read the original's text directly, so
    // a visitor hearing a translation read the subtitle in another language.
    ? (story.hasStarted ? story.narration.text : '')
    : (narrativeText || '');
  // The words drive the gestures of whoever says them.
  const rigText = dialogue.listening ? '' : narrationText;
  narrationTextRef.current = rigText;
  wordsRef.current = {
    track: storyId ? story.narration.mouth : narrativeMouth,
    text: storyId ? story.narration.text : narrativeText,
  };
  // Real per-sentence timing, story mode only — a standalone shared scene
  // (no storyId) has no timeline plumbed to this component at all, so it
  // falls back to the text estimate automatically (see setNarrationTimeline).
  // The narration's own, not the scene's: a translation has no timing, and the
  // original's would place the gestures on words nobody is saying.
  const sentenceTimeline = storyId && story.hasStarted
    ? story.narration.sentenceTimeline
    : EMPTY_SENTENCE_TIMELINE;
  sentenceTimelineRef.current = sentenceTimeline;

  // Toggle playback of the narration saved in the editor (non-story mode).
  const toggleSpeech = () => {
    const el = story.audioRef.current;
    if (!el || !narrativeAudioUrl) return;
    if (speechPlaying) {
      el.pause();
      setSpeechPlaying(false);
      return;
    }
    story.connectAudio();
    if (el.src !== narrativeAudioUrl) {
      el.src = narrativeAudioUrl;
      el.load();
    }
    el.play().catch(() => {});
    setSpeechPlaying(true);
  };

  useEffect(() => {
    const el = story.audioRef.current;
    if (!el) return;
    const onEnded = () => setSpeechPlaying(false);
    el.addEventListener('ended', onEnded);
    return () => el.removeEventListener('ended', onEnded);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Whole percents only: a download reports hundreds of times.
  const onBytes = (url, { loaded, total }) => setBytes((was) => {
    const before = was[url];
    const step = (b) => (b?.total ? Math.floor((b.loaded / b.total) * 100) : -1);
    return before && step(before) === step({ loaded, total }) ? was : { ...was, [url]: { loaded, total } };
  });

  // Stands the scene where it was anchored, as far back as it needs to be all
  // in the picture (utils/arFraming.js). Not by the size slider: stepping back
  // as it grows would undo what the slider was moved for.
  const stand = () => {
    const camera = cameraRef.current;
    const modelRoot = modelRootRef.current;
    const forward = anchorRef.current;
    if (!camera || !modelRoot || !forward) return;
    const { middle, distance } = standBack(dialogueRef.current?.spread() || [], { aspect: camera.aspect, fov: camera.fov, near: PLACEMENT_DISTANCE });
    // Facing the viewer, its right is the viewer's too.
    modelRoot.rotation.y = Math.atan2(-forward.x, -forward.z);
    modelRoot.position.set(
      camera.position.x + forward.x * distance + forward.z * middle,
      camera.position.y - CAMERA_HEIGHT,
      camera.position.z + forward.z * distance - forward.x * middle,
    );
  };
  const standRef = useRef(stand);
  useEffect(() => { standRef.current = stand; });

  // Re-anchors the avatar in front of wherever the camera is currently facing.
  const placeInFront = () => {
    const camera = cameraRef.current;
    const modelRoot = modelRootRef.current;
    if (!camera || !modelRoot) return;
    const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion);
    forward.y = 0;
    if (forward.lengthSq() < 1e-6) forward.set(0, 0, -1);
    forward.normalize();
    anchorRef.current = forward;
    stand();
    modelRoot.visible = true;
  };

  const resetPosition = () => {
    placeInFront();
  };

  // Must run directly inside the "Start AR" tap: getUserMedia and
  // DeviceOrientationEvent.requestPermission() both require transient user
  // activation on iOS Safari.
  const startPseudoAr = async () => {
    if (starting || arActive) return;
    setStarting(true);
    setError('');
    // In the tap, like the motion permission below: full screen needs one.
    // Hides the address bar where the browser allows it (Android).
    enterFullscreen();
    // Open, the panel covered the narrator's body (244 px of 560 on a small
    // phone); what is needed while watching is in the minimized row.
    setControlsMin(true);
    // iOS 13+: requestPermission() MUST be called synchronously inside the tap,
    // before any await. Awaiting getUserMedia first consumes the user gesture,
    // so the motion prompt never appears and the gyroscope stays dead — which
    // makes the magic window (and "reposition") look broken on iPhone. Kick the
    // permission request off first, then await its result after the camera.
    const orientationPermission = deviceOrientation.requestPermission();
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play().catch(() => {});
      }

      const permission = await orientationPermission;
      if (permission === 'granted') {
        deviceOrientation.start((quaternion) => {
          cameraRef.current?.quaternion.copy(quaternion);
        });
      } else {
        setStatus(t('pseudoArOrientationUnsupported'));
      }

      placeInFront();
      setArActive(true);
      if (permission === 'granted') setStatus(t('pseudoArDriftHint'));
    } catch (err) {
      console.error('Failed to start Pseudo AR', err);
      if (err?.name === 'NotAllowedError') {
        setError(t('pseudoArCameraError'));
      } else {
        setError(t('arCameraAccessError', { error: err?.message || err?.name || '—' }));
      }
    } finally {
      setStarting(false);
    }
  };

  const stopPseudoAr = () => {
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
    deviceOrientation.stop();
    if (cameraRef.current) cameraRef.current.quaternion.identity();
    if (modelRootRef.current) modelRootRef.current.visible = false;
    setArActive(false);
    setStatus('');
    exitFullscreen();
  };

  useEffect(() => () => { exitFullscreen(); }, []);

  useEffect(() => {
    scaleRef.current = scale;
    saveScale(scale);
    if (modelRootRef.current) {
      modelRootRef.current.scale.setScalar(scale);
    }
  }, [scale]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return undefined;

    // Transparent scene/renderer — the live camera <video> behind the canvas
    // shows through, same trick used for WebXR passthrough in SurfaceARScene.
    const scene = new THREE.Scene();
    scene.background = null;
    sceneRef.current = scene;

    const camera = new THREE.PerspectiveCamera(70, container.clientWidth / container.clientHeight, 0.01, 20);
    camera.position.set(0, CAMERA_HEIGHT, 0);
    cameraRef.current = camera;

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setPixelRatio(window.devicePixelRatio);
    renderer.setSize(container.clientWidth, container.clientHeight);
    renderer.setClearColor(0x000000, 0);
    rendererRef.current = renderer;
    container.appendChild(renderer.domElement);
    setStage({ camera, renderer });

    const ambient = new THREE.HemisphereLight(0xffffff, 0x333344, 1.4);
    scene.add(ambient);

    const directional = new THREE.DirectionalLight(0xffffff, 1.4);
    directional.position.set(2, 4, 1);
    scene.add(directional);

    const modelRoot = new THREE.Group();
    modelRoot.visible = false;
    modelRoot.scale.setScalar(scaleRef.current);
    scene.add(modelRoot);
    modelRootRef.current = modelRoot;

    loaderRef.current = createAvatarGLTFLoader();
    dialogueRef.current = new ARDialogue({
      modelRoot,
      loader: loaderRef.current,
      onSettled: (url, ok) => { setSecondSettled(url); setSecondFailed(ok ? '' : url); },
      onProgress: onBytes,
    });

    renderer.setAnimationLoop(() => {
      // Real audio position, if this scene has real sentence timing — see
      // AnimationController.setNarrationTimeline. Harmless no-op otherwise.
      poseRigRef.current?.setNarrationTime(story.audioRef.current?.currentTime ?? 0);
      // Drive pose animations (idle/walk/dance/…) + blink/breathing each frame.
      const delta = clockRef.current.getDelta();
      poseRigRef.current?.update(delta);
      // The second character, its mouth while it speaks, and the turns.
      dialogueRef.current?.frame({
        delta,
        primaryRig: poseRigRef.current,
        focus: focusRef.current,
        audio: story.audioRef.current,
        analyser: story.analyserRef.current,
        words: wordsRef.current,
        still: Boolean(motionRef.current?.calm),
      });

      // The mouth, sound by sound — see utils/narrationMouth.js for why this
      // no longer reads the live analyser alone (silent on iPhone). Shut while
      // the second character says the line.
      const listening = focusRef.current === 1 && dialogueRef.current?.model;
      const said = speechMouth.read(story.audioRef.current, story.analyserRef.current, wordsRef.current);
      poseRigRef.current?.say(listening ? SHUT : said, delta);
      showSound(container, listening ? 1 : 0, said);
      // For the tests, as in the 3D view: the feeling on each face.
      const feeling = [poseRigRef.current, dialogueRef.current?.stage.actor].map((a) => a?.mood.shown || '').join();
      if (container.dataset.face !== feeling) container.dataset.face = feeling;

      renderer.render(scene, camera);
    });

    const resizeObserver = new ResizeObserver(() => {
      const width = container.clientWidth;
      const height = container.clientHeight;
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
      renderer.setSize(width, height);
      standRef.current(); // a phone turned on its side sees more across
    });
    resizeObserver.observe(container);

    setStatus(t('pseudoArStatusReady'));

    return () => {
      renderer.setAnimationLoop(null);
      resizeObserver.disconnect();
      streamRef.current?.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
      deviceOrientation.stop();
      if (container.contains(renderer.domElement)) {
        container.removeChild(renderer.domElement);
      }
      renderer.dispose();
      poseRigRef.current?.dispose();
      poseRigRef.current = null;
      dialogueRef.current?.dispose();
      dialogueRef.current = null;
      disposeObject3D(modelRootRef.current);
      sceneRef.current = null;
      cameraRef.current = null;
      rendererRef.current = null;
      modelRootRef.current = null;
      loaderRef.current = null;
      setStage(null);
    };
  }, [t]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!loaderRef.current || !modelRootRef.current) return;
    const normalizedUrl = normalizeAvatarUrl(effectiveModelUrl);
    if (!normalizedUrl) {
      setError('');
      return;
    }

    setError('');

    // The second character and its ring stay: they are the dialogue's.
    for (const child of [...modelRootRef.current.children]) {
      if (ARDialogue.isOwn(child)) continue;
      modelRootRef.current.remove(child);
      disposeObject3D(child);
    }

    // A load that another has replaced must not land. Both used to be added
    // when they arrived, and only the last got the pose rig: a second avatar
    // stood beside the first in T-pose (measured in quick AR: 2 models). React
    // runs this twice in development, and the model changes mid-load in use.
    let current = true;
    loaderRef.current.load(
      normalizedUrl,
      (gltf) => {
        const model = gltf.scene;
        if (!current) {
          disposeObject3D(model);
          return;
        }
        model.traverse((node) => {
          if (node.isMesh) {
            node.castShadow = true;
            node.receiveShadow = true;
          }
        });
        fitModelToGround(model);
        modelRootRef.current.add(model);
        modelRootRef.current.scale.setScalar(scaleRef.current);

        // Pose/animation rig — apply the scene's pose, then load shared
        // animation clips and re-apply (so walk/dance/etc. animate).
        poseRigRef.current?.dispose();
        const rig = new ARPoseRig(gltf, model, motionRef.current);
        poseRigRef.current = rig;
        if (lipSyncRef.current) lipSyncRef.current.dispose();
        lipSyncRef.current = createARLipSync(model, rig.boneMapper);
        rig.feel(effectiveFaceRef.current);
        rig.apply(effectivePoseRef.current);
        rig.setNarrationText(narrationTextRef.current);
        rig.setNarrationTimeline(sentenceTimelineRef.current);
        // Only the clips this pose needs — see utils/animationLibrary.js.
        rig.usePreset(effectivePoseRef.current);
        dialogueRef.current?.primaryArrived();

        setFirstSettled({ url: normalizedUrl, ok: true });
      },
      (event) => { if (current) onBytes(normalizedUrl, event); },
      (err) => {
        if (!current) return;
        console.error('Pseudo AR model load failed', err);
        setFirstSettled({ url: normalizedUrl, ok: false });
        // A story says it in its own notice, in the visitor's words.
        if (!storyId) setError(err?.message || 'Failed to load model');
      }
    );
    return () => { current = false; };
  }, [motionRef, effectiveModelUrl, storyId, attempt]);

  // Re-apply the pose when the scene's pose changes without the model changing
  // (e.g. advancing to a story scene that reuses the same avatar).
  useEffect(() => {
    poseRigRef.current?.apply(effectivePosePreset);
    poseRigRef.current?.usePreset(effectivePosePreset);
  }, [effectivePosePreset]);
  // Apart from the pose: a line's face must not start the body over.
  useEffect(() => { poseRigRef.current?.feel(effectiveFace); }, [effectiveFace]);

  // ── Narration text (drives the speaker gesture layer's sentence-by-sentence
  // accents — see AnimationController.setNarrationText) ───────────────────
  useEffect(() => {
    poseRigRef.current?.setNarrationText(rigText);
    dialogueRef.current?.setLine(dialogue.listening ? narrationText : '');
  }, [rigText, narrationText, dialogue.listening, secondSettled]);

  // The scene's second character, when it has one.
  const secondPose = dialogue.second?.posePreset || 'idle';
  useEffect(() => {
    dialogueRef.current?.setScene({
      first: dialogue.first,
      second: dialogue.second,
      motion: motionRef.current,
      posePreset: viewer.calm ? calmPreset(secondPose) : secondPose,
      face: dialogue.secondFace,
    });
  // Keyed on what changes the stage, not on the scene object's identity.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [attempt, dialogue.secondUrl, secondPose, viewer.calm, JSON.stringify(dialogue.second?.transform), JSON.stringify(dialogue.first?.transform)]);
  useEffect(() => { dialogueRef.current?.feel(dialogue.secondFace); }, [dialogue.secondFace]);
  useEffect(() => {
    dialogueRef.current?.setProps(dialogue.props);
    stand();
  // And again once each character is there, since they are what is measured.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [JSON.stringify(dialogue.props), firstSettled, secondSettled, dialogue.secondUrl]);
  useEffect(() => {
    dialogueRef.current?.setMotion(motionRef.current);
  }, [motionRef, viewer.calm]);

  useEffect(() => {
    poseRigRef.current?.setNarrationTimeline(sentenceTimeline);
  }, [sentenceTimeline]);

  const startStopButton = (extra) => (
    <button
      onClick={arActive ? stopPseudoAr : startPseudoAr}
      disabled={starting || !cameraSupported || (Boolean(storyId) && !story.hasStarted && waiting)}
      className={`${extra} min-h-11 rounded-xl bg-cyan-700 hover:bg-cyan-600 active:bg-cyan-800 px-4 py-2.5 text-sm font-semibold text-white transition-colors disabled:opacity-60`}>
      {starting ? '...' : arActive ? t('pseudoArStop') : t('pseudoArStart')}
    </button>
  );

  return (
    <div className="ar-dark relative h-dvh w-screen overflow-hidden bg-black text-white">
      {/* Hidden audio element for story playback */}
      <audio ref={story.audioRef} crossOrigin="anonymous" preload="auto" className="hidden" />

      {/* Live camera feed background */}
      <video ref={videoRef} playsInline muted autoPlay className="absolute inset-0 h-full w-full object-cover" />

      {/* Transparent Three.js canvas on top of the camera feed */}
      <div
        ref={containerRef}
        // How many characters stand here and who has the floor, readable
        // from outside the canvas (e2e).
        data-characters={dialogue.secondUrl && secondSettled === dialogue.secondUrl ? 2 : 1}
        data-focus={dialogue.focus ?? ''}
        className={`absolute inset-0 ${viewer.calm ? 'palco-calmo' : ''}`}
      />

      {/* Not over the camera: on a small phone the site's bar, the browser's
          and the controls left the narrator half the screen (measured at
          360x560: 61 + ~120 + 120 px). Ending the AR brings it back. */}
      {!arActive && (
        <div className="absolute inset-x-0 top-0 z-20">
          <Header />
        </div>
      )}

      {/* Story splash / controls */}
      <StoryOverlay
        story={story}
        storyId={storyId}
        compact
        bare={arActive}
        barRef={storyBarRef}
        load={load}
        onStart={(inLanguage) => {
          story.start({ inLanguage });
          startPseudoAr();
        }}
      />

      {/* In the middle of the camera, where the character is about to be. */}
      {arActive && noticeDue && (!storyId || story.hasStarted) && (
        <div className="absolute inset-x-4 top-1/2 z-20 flex -translate-y-1/2 justify-center">
          <LoadNotice load={load} className="max-w-xs rounded-2xl border border-white/10 bg-gray-900/90 px-5 py-4" />
        </div>
      )}

      {/* Narration text overlay (subtitle / bubble / none) */}
      {/* The bubble at the head, as in the viewer. It used to sit at a fixed
          height, 192 px above the bottom edge: on a phone that is the middle
          of the body, and wherever the narrator stood. */}
      {arActive && (effectiveDisplayMode === 'bubble' && stage ? (
        <SpeechBubble
          text={narrationText}
          avatarRef={secondModelRef.current ? secondModelRef : modelRootRef}
          camera={stage.camera}
          renderer={stage.renderer}
          headroom={storyBarHeight ? storyBarHeight + 12 : 0}
          insideTop={storyBarHeight ? storyBarHeight + 12 : 0}
          insideBottom={panelHeight + 28}
        />
      ) : (
        <ARNarration mode={effectiveDisplayMode} text={narrationText} />
      ))}

      {/* Status panel (only shown when no story or story not started) */}
      {/* Before the AR, or while something is wrong. Once it ran it stayed over
          the narrator's face repeating the panel's own hint. */}
      {(!storyId || !story.hasStarted) && (!arActive || error) && (
        <div className="absolute left-4 right-4 top-16 z-20 max-w-xs rounded-xl border border-white/10 bg-black/70 p-4 backdrop-blur-sm">
          <p className="text-xs uppercase tracking-[0.2em] text-cyan-300">{t('arTitle')}</p>
          <p className="mt-2 text-sm text-gray-200">{status || t('pseudoArStatusReady')}</p>
          {!storyId && (waiting || failed) && <LoadNotice load={load} className="mt-3" />}
          {!loadingModel && error && <p className="mt-1 text-xs text-red-400">{error}</p>}
          {!cameraSupported && (
            <p className="mt-1 text-xs text-amber-400">{t('pseudoArCameraError')}</p>
          )}
        </div>
      )}

      {/* On a phone on its side the panel lay over the card's start button, and
          the story could not be begun: there it waits for the start. */}
      <div ref={panelRef} className={`${storyId && !story.hasStarted ? '[@media(max-height:500px)]:hidden' : ''} absolute z-30 rounded-2xl border border-white/10 bg-black/80 backdrop-blur-sm md:left-1/2 md:right-auto md:w-130 md:-translate-x-1/2 ${controlsMin ? 'bottom-3 left-3 right-3 p-2' : 'bottom-4 left-4 right-4 p-3'}`}>
        {/* Minimized it is one row, the toggle beside the button that ends
            the AR: a row of its own for the word "Controls" cost a third of
            the panel's 120 px. */}
        {controlsMin ? (
          <div className="flex items-center gap-2">
            <button
              onClick={() => setControlsMin(false)}
              title={t('arExpand')}
              aria-label={t('arExpand')}
              aria-expanded="false"
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-white/10 bg-gray-800 text-sm text-white hover:bg-gray-700">
              <Icon name="chevron-up" className="h-5 w-5" />
            </button>
            {/* A scene without a story has no other way to play its narration
                or to bring the narrator back once it drifts. */}
            {!storyId && narrativeAudioUrl && (
              <button
                onClick={toggleSpeech}
                aria-label={t(speechPlaying ? 'pauseNarration' : 'playNarration')}
                title={t(speechPlaying ? 'pauseNarration' : 'playNarration')}
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-emerald-700 text-white hover:bg-emerald-600">
                <Icon name={speechPlaying ? 'pause' : 'play'} className="h-5 w-5" />
              </button>
            )}
            {arActive && (
              <button
                onClick={resetPosition}
                aria-label={t('pseudoArResetPosition')}
                title={t('pseudoArResetPosition')}
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-white/10 bg-gray-800 text-white hover:bg-gray-700">
                <Icon name="target" className="h-5 w-5" />
              </button>
            )}
            {startStopButton('flex-1')}
          </div>
        ) : (
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-medium uppercase tracking-wider text-cyan-300">{t('arControls')}</span>
          <button
            onClick={() => setControlsMin(true)}
            title={t('arMinimize')}
            aria-label={t('arMinimize')}
            aria-expanded="true"
            className="flex h-11 w-11 items-center justify-center rounded-xl border border-white/10 bg-gray-800 text-sm text-white hover:bg-gray-700">
            <Icon name="chevron-down" className="h-5 w-5" />
          </button>
        </div>
        )}

        {!controlsMin && (
          <>
            <div className="mt-2 grid grid-cols-2 gap-2 md:flex md:flex-row md:items-center">
              <button onClick={onBack}
                className="min-h-12 rounded-xl border border-white/10 bg-gray-800 px-4 py-3 text-sm font-medium text-white hover:bg-gray-700 active:bg-gray-600">
                ← {t('back')}
              </button>
              <button
                onClick={resetPosition}
                disabled={!arActive}
                className="min-h-12 rounded-xl border border-white/10 bg-gray-800 px-4 py-3 text-sm font-medium text-white hover:bg-gray-700 active:bg-gray-600 disabled:opacity-40">
                {t('pseudoArResetPosition')}
              </button>
              {!storyId && narrativeAudioUrl && (
                <button
                  onClick={toggleSpeech}
                  className="col-span-2 min-h-12 flex items-center justify-center gap-2 rounded-xl border border-white/10 bg-emerald-700 hover:bg-emerald-600 active:bg-emerald-800 px-4 py-3 text-sm font-semibold text-white transition-colors">
                  <Icon name={speechPlaying ? 'pause' : 'play'} className="w-4 h-4" />
                  {t(speechPlaying ? 'pauseNarration' : 'playNarration')}
                </button>
              )}
              {!storyId && narrativeAudioUrl && narrativeIsFallback && (
                <p className="col-span-2 text-xs text-amber-300">{t('viewerNarrationFallback')}</p>
              )}
            </div>

            <label className="mt-3 flex items-center gap-3 text-sm text-gray-200">
              <span className="shrink-0 w-14 text-right text-xs text-gray-400">{scaleLabel}</span>
              <input type="range" min="0.2" max="2.0" step="0.01" value={scale}
                onChange={(e) => setScale(Number(e.target.value))}
                className="flex-1 accent-cyan-400 cursor-pointer" />
              <span className="shrink-0 text-xs text-gray-400">{t('scale')}</span>
            </label>

            {arActive && <p className="mt-2 text-xs text-gray-400">{t('pseudoArDriftHint')}</p>}
            {error && <p className="mt-3 text-xs text-red-400">{error}</p>}
            {startStopButton('mt-3 w-full')}
          </>
        )}
      </div>
    </div>
  );
}
