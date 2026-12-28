import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { pickNarration } from '../utils/narration';
import { MARKER_AR_ENABLED } from '../utils/features';
import i18n from '../i18n';
import ErrorBoundary from '../components/ui/ErrorBoundary';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import * as THREE from 'three';
import { QRCodeCanvas } from 'qrcode.react';
import Header from '../components/ui/Header';
import Icon from '../components/ui/Icon';
import { useSceneStore } from '../store/useSceneStore';
import { getScene } from '../api/sceneApi';
import useAudio from '../hooks/useAudio';
import usePlayback from '../hooks/usePlayback';
import { voiceFromAudio } from '../hooks/narrationVoice';
import { useCalm, useViewerPrefs } from '../store/useViewerPrefs';
import { stageFromContent } from '../utils/stageSet';
import { faceOf } from '../utils/faceMood';
import { calmPreset, captionMode } from '../utils/viewerPrefs';
import PlayerSettings from '../components/player/PlayerSettings';
import RecordingNotice from '../components/sessions/RecordingNotice';
import { useIsGuided } from '../store/useRecording';
import { getPlayAccess } from '../utils/playAccess';
import PlayerPrompt from '../components/player/PlayerPrompt';
import SceneSteps from '../components/player/SceneSteps';
import { DEFAULT_MODEL, isDefaultModel as isStockModel } from '../utils/defaultModel';
import { createSpeechMouth, showSound, SHUT } from '../utils/speechMouth';
import PseudoARScene from './ar/PseudoARScene';
import {
  ARDialogue,
  ARNarration,
  ARPoseRig,
  StoryOverlay,
  createARLipSync,
  buildQueryUrl,
  createAvatarGLTFLoader,
  disposeObject3D,
  fitModelToGround,
  getArUsableAvatarUrl,
  normalizeAvatarUrl,
  readSavedScale,
  resolveSceneAvatarUrl,
  resolveSceneDisplayMode,
  resolveSceneFace,
  resolveScenePosePreset,
  saveScale,
  secondBesideCentre,
  useARDialogue,
  useARStory,
  useARViewer,
} from './ar/arShared';

const SceneCanvas = lazy(() => import('../components/3d/SceneCanvas'));
// A stable reference for "no sentence timeline" — a fresh `[]` literal on
// every render would retrigger the narration-timeline effect for no reason.
const EMPTY_SENTENCE_TIMELINE = [];

function SurfaceARScene({ modelUrl, initialScale = 1, storyId, sceneId, language = '', narrativeAudioUrl, narrativeText, narrativeMouth = '', narrativeIsFallback, posePreset, face = '', displayMode, alone = null, onBack }) {
  const { t } = useTranslation();
  const containerRef = useRef(null);
  // Root handed to WebXR as the dom-overlay: transparent and click-through, so
  // the camera feed shows and taps still reach the canvas to place the avatar.
  const overlayRef = useRef(null);
  const rendererRef = useRef(null);
  const sceneRef = useRef(null);
  const cameraRef = useRef(null);
  const reticleRef = useRef(null);
  const modelRootRef = useRef(null);
  const loaderRef = useRef(null);
  const controllerRef = useRef(null);
  // Pose / animation rig (matches the editor's poses & animation clips)
  const poseRigRef = useRef(null);
  const clockRef = useRef(new THREE.Clock());
  const effectivePoseRef = useRef('idle');
  const effectiveFaceRef = useRef('');
  const narrationTextRef = useRef('');
  // A dialogue's second character (ARDialogue in ./ar/arShared.jsx).
  const dialogueRef = useRef(null);
  const focusRef = useRef(null);
  const [secondSettled, setSecondSettled] = useState('');
  const sentenceTimelineRef = useRef([]);
  const hitTestSourceRef = useRef(null);
  const referenceSpaceRef = useRef(null);
  const xrSessionRef = useRef(null);
  const lockPlacementRef = useRef(true);
  const placedRef = useRef(false);
  // True when the session started without hit-test: there's no surface reticle,
  // so the avatar is anchored in front of the camera using the WebXR viewer pose.
  const noHitTestRef = useRef(false);
  const scaleRef = useRef(initialScale);
  // Lip sync
  const lipSyncRef = useRef(null);
  const [speechMouth] = useState(createSpeechMouth);
  // What is being said, for the mouth: read by the frame loop.
  const wordsRef = useRef(null);
  const [supported, setSupported] = useState(null);
  const [arActive, setArActive] = useState(false);
  const [starting, setStarting] = useState(false);
  const [loadingModel, setLoadingModel] = useState(false);
  const [scale, setScale] = useState(initialScale);
  const [lockPlacement, setLockPlacement] = useState(true);
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const [hitTestUnsupported, setHitTestUnsupported] = useState(false);
  const [controlsMin, setControlsMin] = useState(false);
  const scaleLabel = `${Math.round(scale * 100)}%`;
  const [speechPlaying, setSpeechPlaying] = useState(false);
  // placedRef drives the XR frame loop, which must not wait for a render;
  // this mirrors it so the story can wait for the avatar to be placed before
  // it starts speaking. A model that failed to load counts as settled.
  const [avatarPlaced, setAvatarPlaced] = useState(false);
  // With two characters the story also waits for the second (a failure counts
  // as settled, as for the first).
  const [secondWanted, setSecondWanted] = useState('');
  const story = useARStory(storyId, {
    ready: arActive && !loadingModel && (avatarPlaced || Boolean(error)) && (!secondWanted || secondWanted === secondSettled),
    language,
  });
  const dialogue = useARDialogue(story, storyId, alone);
  if (secondWanted !== dialogue.secondUrl) setSecondWanted(dialogue.secondUrl);
  focusRef.current = dialogue.focus;
  const effectiveModelUrl = resolveSceneAvatarUrl(story, storyId, modelUrl);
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
  const sentenceTimeline = storyId && story.hasStarted
    ? story.narration.sentenceTimeline
    : EMPTY_SENTENCE_TIMELINE;
  sentenceTimelineRef.current = sentenceTimeline;
  const pseudoHref = useMemo(
    () => buildQueryUrl('/ar', { mode: 'pseudo', modelUrl, scale: initialScale, storyId: storyId || undefined, sceneId: sceneId || undefined, lang: language || undefined }),
    [modelUrl, initialScale, storyId, sceneId, language]
  );

  // Toggle playback of the narration saved in the editor (non-story mode).
  // Reuses the hidden <audio> element from useARStory and the same
  // AudioContext/analyser used for story lip sync.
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

  // Must be called directly from a click handler — requestSession requires
  // transient user activation. three.js's ARButton swallows rejections from
  // this call silently, which left the page on a transparent black canvas
  // with no feedback when the session failed to start (e.g. hit-test
  // unsupported, camera permission denied).
  const startArSession = async () => {
    const renderer = rendererRef.current;
    const container = containerRef.current;
    if (!renderer || !container || starting || arActive) return;
    // The overlay root has to be the element that holds the interface. It used
    // to be `container`, which holds only the canvas — so during a session the
    // UA showed the canvas and nothing else, and every control (including the
    // one that starts the story) was invisible.
    const overlayRoot = overlayRef.current || container;
    setStarting(true);
    setError('');
    setHitTestUnsupported(false);

    const requestSession = (requireHitTest) =>
      navigator.xr.requestSession('immersive-ar', {
        ...(requireHitTest ? { requiredFeatures: ['hit-test'] } : {}),
        optionalFeatures: ['hit-test', 'dom-overlay'],
        domOverlay: { root: overlayRoot },
      });

    try {
      let session;
      try {
        session = await requestSession(true);
        noHitTestRef.current = false;
      } catch (e) {
        // navigator.xr.isSessionSupported('immersive-ar') only checks the base
        // session — it can return true even when this device's WebXR/ARCore
        // build lacks the hit-test feature. Rather than failing, retry without
        // requiring hit-test: we still get camera passthrough + 6DOF positional
        // tracking and just anchor the avatar in front of the camera (no surface
        // detection / reticle).
        if (e?.name === 'NotSupportedError') {
          session = await requestSession(false);
          noHitTestRef.current = true;
        } else {
          throw e;
        }
      }
      renderer.xr.setReferenceSpaceType('local');
      await renderer.xr.setSession(session);
    } catch (err) {
      console.error('Failed to start AR session', err);
      if (err?.name === 'NotAllowedError') {
        setError(t('arCameraDenied'));
      } else if (err?.name === 'NotSupportedError') {
        setHitTestUnsupported(true);
        setError(t('arNoWebxr'));
      } else {
        setError(t('arSessionFailed', { error: err?.message || err?.name || '—' }));
      }
    } finally {
      setStarting(false);
    }
  };

  const stopArSession = () => {
    xrSessionRef.current?.end?.().catch(() => {});
  };

  // No-hit-test fallback: anchor the avatar ~1.6m in front of the camera using
  // the live WebXR viewer pose (camera.matrixWorld), facing the user, with its
  // feet roughly at floor level (~1.6m below eye height).
  const placeInFrontOfCamera = () => {
    const camera = cameraRef.current;
    const target = modelRootRef.current;
    if (!camera || !target) return;
    const camPos = new THREE.Vector3();
    const camQuat = new THREE.Quaternion();
    camera.matrixWorld.decompose(camPos, camQuat, new THREE.Vector3());
    const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(camQuat);
    forward.y = 0;
    if (forward.lengthSq() < 1e-6) forward.set(0, 0, -1);
    forward.normalize();
    target.position.set(
      camPos.x + forward.x * 1.6,
      camPos.y - 1.6,
      camPos.z + forward.z * 1.6
    );
    target.rotation.set(0, Math.atan2(camPos.x - target.position.x, camPos.z - target.position.z), 0);
    target.scale.setScalar(scaleRef.current);
    target.visible = true;
  };

  // Async WebXR support check — avoids false negatives on browsers
  // that have navigator.xr but don't actually support immersive-ar.
  useEffect(() => {
    if (!navigator?.xr) { setSupported(false); return; }
    let active = true;
    navigator.xr.isSessionSupported('immersive-ar')
      .then((ok) => { if (active) setSupported(ok); })
      .catch(() => { if (active) setSupported(false); });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    lockPlacementRef.current = lockPlacement;
  }, [lockPlacement]);

  useEffect(() => {
    scaleRef.current = scale;
    saveScale(scale);
    if (modelRootRef.current) {
      modelRootRef.current.scale.setScalar(scale);
    }
  }, [scale]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container || supported === null || !supported) return undefined;

    // Keep the scene background transparent — an opaque background color
    // would paint over the camera passthrough during the AR session,
    // making everything look like a black screen. The container div has
    // its own dark background for the pre-AR preview.
    const scene = new THREE.Scene();
    scene.background = null;
    sceneRef.current = scene;

    const camera = new THREE.PerspectiveCamera(70, container.clientWidth / container.clientHeight, 0.01, 20);
    camera.position.set(0, 1.6, 0);
    cameraRef.current = camera;

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setPixelRatio(window.devicePixelRatio);
    renderer.setSize(container.clientWidth, container.clientHeight);
    // Default clear alpha is 1 (opaque) even with alpha:true — without this,
    // every frame paints an opaque black background that hides the AR camera
    // passthrough behind it, leaving only WebGL-rendered objects (e.g. the
    // reticle) visible against black.
    renderer.setClearColor(0x000000, 0);
    renderer.xr.enabled = true;
    rendererRef.current = renderer;
    container.appendChild(renderer.domElement);

    const ambient = new THREE.HemisphereLight(0xffffff, 0x333344, 1.4);
    scene.add(ambient);

    const directional = new THREE.DirectionalLight(0xffffff, 1.4);
    directional.position.set(2, 4, 1);
    scene.add(directional);

    const reticle = new THREE.Mesh(
      new THREE.RingGeometry(0.08, 0.12, 32).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: 0x22d3ee })
    );
    reticle.matrixAutoUpdate = false;
    reticle.visible = false;
    scene.add(reticle);
    reticleRef.current = reticle;

    const modelRoot = new THREE.Group();
    modelRoot.visible = false;
    modelRoot.scale.setScalar(scaleRef.current);
    scene.add(modelRoot);
    modelRootRef.current = modelRoot;

    loaderRef.current = createAvatarGLTFLoader();
    dialogueRef.current = new ARDialogue({
      modelRoot,
      loader: loaderRef.current,
      onSettled: (url) => setSecondSettled(url),
    });

    const controller = renderer.xr.getController(0);
    controller.addEventListener('select', () => {
      const target = modelRootRef.current;
      if (!target) return;

      // Don't allow placement if the model hasn't loaded yet
      if (!target.children.some((c) => !ARDialogue.isOwn(c))) {
        setStatus(t('arModelStillLoading'));
        return;
      }

      // No-hit-test mode: each tap re-anchors the avatar in front of the camera.
      if (noHitTestRef.current) {
        placeInFrontOfCamera();
        placedRef.current = true; setAvatarPlaced(true);
        setStatus(t('arPlacedInFront'));
        return;
      }

      const reticleMesh = reticleRef.current;
      if (!reticleMesh || !reticleMesh.visible) {
        setStatus(t('arNoSurfaceYet'));
        return;
      }
      if (lockPlacementRef.current && placedRef.current) return;

      target.visible = true;
      target.position.setFromMatrixPosition(reticleMesh.matrix);
      target.quaternion.setFromRotationMatrix(reticleMesh.matrix);
      target.scale.setScalar(scaleRef.current);
      placedRef.current = true; setAvatarPlaced(true);
      setStatus(t('arPlacedSurface'));
    });
    scene.add(controller);
    controllerRef.current = controller;

    let hitTestSourceRequested = false;

    renderer.xr.addEventListener('sessionstart', () => {
      const session = renderer.xr.getSession();
      if (!session || hitTestSourceRequested) return;
      hitTestSourceRequested = true;
      xrSessionRef.current = session;
      placedRef.current = false; setAvatarPlaced(false);
      setArActive(true);
      setStatus(noHitTestRef.current ? t('arTapToPlaceFront') : t('arMoveToDetect'));

      session.addEventListener('end', () => {
        hitTestSourceRequested = false;
        hitTestSourceRef.current = null;
        referenceSpaceRef.current = null;
        xrSessionRef.current = null;
        reticle.visible = false;
        setArActive(false);
      });

      // Only the surface-detection path needs a hit-test source.
      if (!noHitTestRef.current) {
        session.requestReferenceSpace('viewer').then((viewerSpace) => {
          session.requestHitTestSource({ space: viewerSpace }).then((source) => {
            hitTestSourceRef.current = source;
          });
        }).catch((err) => {
          console.error('AR hit-test source request failed', err);
          setError(t('arHitTestFailed'));
        });
      }

      session.requestReferenceSpace('local').then((space) => {
        referenceSpaceRef.current = space;
      });
    });

    renderer.setAnimationLoop((time, frame) => {
      if (frame && !noHitTestRef.current && hitTestSourceRef.current && referenceSpaceRef.current) {
        const hitTestResults = frame.getHitTestResults(hitTestSourceRef.current);
        if (hitTestResults.length > 0) {
          const pose = hitTestResults[0].getPose(referenceSpaceRef.current);
          reticle.visible = true;
          reticle.matrix.fromArray(pose.transform.matrix);
        } else {
          reticle.visible = false;
        }
      }

      // No-hit-test mode: auto-anchor in front of the camera on the first frame
      // after the model has loaded, so the user sees the avatar without tapping.
      if (noHitTestRef.current && !placedRef.current && modelRootRef.current?.children.some((c) => !ARDialogue.isOwn(c))) {
        placeInFrontOfCamera();
        placedRef.current = true; setAvatarPlaced(true);
      }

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

      renderer.render(scene, camera);
    });

    const resizeObserver = new ResizeObserver(() => {
      const width = container.clientWidth;
      const height = container.clientHeight;
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
      renderer.setSize(width, height);
    });
    resizeObserver.observe(container);

    setStatus(t('tapToPlace'));

    return () => {
      renderer.setAnimationLoop(null);
      resizeObserver.disconnect();
      if (controllerRef.current && sceneRef.current) {
        sceneRef.current.remove(controllerRef.current);
      }
      xrSessionRef.current?.end?.().catch(() => {});
      xrSessionRef.current = null;
      if (container.contains(renderer.domElement)) {
        container.removeChild(renderer.domElement);
      }
      renderer.dispose();
      poseRigRef.current?.dispose();
      poseRigRef.current = null;
      dialogueRef.current?.dispose();
      dialogueRef.current = null;
      disposeObject3D(modelRootRef.current);
      hitTestSourceRef.current?.cancel?.();
      hitTestSourceRef.current = null;
      sceneRef.current = null;
      cameraRef.current = null;
      rendererRef.current = null;
      modelRootRef.current = null;
      loaderRef.current = null;
      reticleRef.current = null;
    };
  }, [t, supported]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!loaderRef.current || !modelRootRef.current) return;
    const normalizedUrl = normalizeAvatarUrl(effectiveModelUrl);
    if (!normalizedUrl) {
      setError('');
      setLoadingModel(false);
      modelRootRef.current.visible = false;
      return;
    }

    setLoadingModel(true);
    setError('');
    placedRef.current = false; setAvatarPlaced(false);
    modelRootRef.current.visible = false;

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

        setLoadingModel(false);
        setStatus(t('arMoveToDetect'));
      },
      undefined,
      (err) => {
        if (!current) return;
        console.error('AR model load failed', err);
        setLoadingModel(false);
        setError(err?.message || 'Failed to load model');
      }
    );
    return () => { current = false; };
  }, [motionRef, effectiveModelUrl, t]);

  // Re-apply the pose when the scene's pose changes without the model changing.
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
  }, [supported, dialogue.secondUrl, secondPose, viewer.calm, JSON.stringify(dialogue.second?.transform), JSON.stringify(dialogue.first?.transform)]);
  useEffect(() => { dialogueRef.current?.feel(dialogue.secondFace); }, [dialogue.secondFace]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { dialogueRef.current?.setProps(dialogue.props); }, [supported, JSON.stringify(dialogue.props)]);
  useEffect(() => {
    dialogueRef.current?.setMotion(motionRef.current);
  }, [motionRef, viewer.calm]);

  useEffect(() => {
    poseRigRef.current?.setNarrationTimeline(sentenceTimeline);
  }, [sentenceTimeline]);

  if (supported === null) {
    return (
      <div className="ar-dark flex h-dvh w-screen items-center justify-center bg-black text-white flex-col gap-4">
        <div className="h-10 w-10 animate-spin rounded-full border-4 border-cyan-400 border-t-transparent" />
        <p className="text-sm text-gray-300">{t('arCheckingSupport')}</p>
      </div>
    );
  }

  if (!supported) {
    return (
      <ThreeJsFallbackScene
        modelUrl={modelUrl}
        storyId={storyId}
        language={language}
        narrativeAudioUrl={narrativeAudioUrl}
        narrativeText={narrativeText}
        narrativeIsFallback={narrativeIsFallback}
        onBack={onBack}
      />
    );
  }

  return (
    <div className="ar-dark relative h-dvh w-screen overflow-hidden bg-black text-white">
      {/* Hidden audio element for story playback */}
      <audio ref={story.audioRef} crossOrigin="anonymous" preload="auto" className="hidden" />

      <div ref={containerRef} className={`absolute inset-0 ${viewer.calm ? 'palco-calmo' : ''}`} />

      <div ref={overlayRef} className="absolute inset-0 z-10 pointer-events-none">
        <div className="absolute inset-x-0 top-0 z-20 pointer-events-auto">
          <Header />
        </div>

        {/* Story splash / controls */}
        <StoryOverlay
          story={story}
          storyId={storyId}
          compact
          container={overlayRef}
          onStart={(inLanguage) => {
            // Single tap: unlock narration audio AND start the WebXR session.
            // Both must happen synchronously in this click handler — AR session
            // start requires transient user activation.
            story.start({ inLanguage });
            startArSession();
          }}
        />

        {/* Narration text overlay (subtitle / bubble / none) */}
        {arActive && <ARNarration mode={effectiveDisplayMode} text={narrationText} />}

        {/* Status panel (only shown when no story or story not started) */}
        {(!storyId || !story.hasStarted) && (
          <div className="pointer-events-auto absolute left-4 right-4 top-16 z-20 max-w-xs rounded-xl border border-white/10 bg-black/70 p-4 backdrop-blur-sm">
            <p className="text-xs uppercase tracking-[0.2em] text-cyan-300">{t('arTitle')}</p>
            <p className="mt-2 text-sm text-gray-200">{status || t('tapToPlace')}</p>
            {loadingModel && (
              <div className="mt-2 flex items-center gap-2">
                <div className="h-4 w-4 animate-spin rounded-full border-2 border-cyan-400 border-t-transparent shrink-0" />
                <p className="text-xs text-cyan-300">{t('arLoadingChar')}</p>
              </div>
            )}
            {!loadingModel && error && <p className="mt-1 text-xs text-red-400">{error}</p>}
          </div>
        )}

        <div className="pointer-events-auto absolute bottom-4 left-4 right-4 z-30 rounded-2xl border border-white/10 bg-black/80 p-3 backdrop-blur-sm md:left-1/2 md:right-auto md:w-130 md:-translate-x-1/2">
          {/* Header: minimize toggle so the panel doesn't cover the narration */}
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium uppercase tracking-wider text-cyan-300">{t('arControls')}</span>
            <button
              onClick={() => setControlsMin((m) => !m)}
              title={controlsMin ? t('arExpand') : t('arMinimize')}
              className="rounded-lg border border-white/10 bg-gray-800 px-3 py-1.5 text-sm text-white hover:bg-gray-700">
              {controlsMin ? '▴' : '▾'}
            </button>
          </div>

          {!controlsMin && (
            <>
              <div className="mt-2 grid grid-cols-2 gap-2 md:flex md:flex-row md:items-center">
                <button onClick={onBack}
                  className="min-h-12 rounded-xl border border-white/10 bg-gray-800 px-4 py-3 text-sm font-medium text-white hover:bg-gray-700 active:bg-gray-600">
                  ← {t('back')}
                </button>
                <button
                  onClick={() => {
                    placedRef.current = false; setAvatarPlaced(false);
                    setStatus(t('arMoveToDetect'));
                    if (modelRootRef.current) modelRootRef.current.visible = false;
                  }}
                  className="min-h-12 rounded-xl border border-white/10 bg-gray-800 px-4 py-3 text-sm font-medium text-white hover:bg-gray-700 active:bg-gray-600">
                  {t('reset')}
                </button>
                <label className="col-span-2 flex items-center gap-3 rounded-xl border border-white/10 bg-gray-900 px-4 py-3 text-sm text-gray-200 cursor-pointer">
                  <input type="checkbox" checked={lockPlacement} onChange={(e) => setLockPlacement(e.target.checked)} className="w-5 h-5 accent-cyan-400 cursor-pointer" />
                  <span>{lockPlacement ? t('arPositionLocked') : t('arMoveAvatar')}</span>
                </label>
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

              {error && <p className="mt-3 text-xs text-red-400">{error}</p>}
              {hitTestUnsupported && (
                <Link to={pseudoHref}
                  className="mt-2 inline-flex w-full items-center justify-center rounded-xl bg-emerald-700 hover:bg-emerald-600 px-4 py-3 text-sm font-semibold text-white transition-colors">
                  {t('openPseudoAr')} →
                </Link>
              )}
            </>
          )}

          <button
            onClick={() => {
              if (arActive) return stopArSession();
              // Starting the session from here used to leave the story sitting at
              // its splash: the avatar could be placed and moved, and narration
              // never began. Both have to happen in this one gesture — audio
              // unlock and requestSession each need the user activation.
              if (storyId && !story.hasStarted) story.start();
              return startArSession();
            }}
            disabled={starting}
            className="mt-3 w-full min-h-12 rounded-xl bg-cyan-700 hover:bg-cyan-600 active:bg-cyan-800 px-4 py-3 text-sm font-semibold text-white transition-colors disabled:opacity-60">
            {starting ? t('arStarting') : arActive ? t('arEndSession') : t('arStartSession')}
          </button>
        </div>
      </div>
    </div>
  );
}

function MarkerFrame({ modelUrl, markerUrl, useHiro, initialScale = 1, storyId, narrativeAudioUrl, narrativeIsFallback, backHref = '/ar' }) {
  const { t } = useTranslation();
  const { audioRef, ...story } = useARStory(storyId);
  const [speechPlaying, setSpeechPlaying] = useState(false);

  const iframeSrc = useMemo(
    () => buildQueryUrl('/ar-marker.html', { modelUrl, markerUrl, useHiro: useHiro ? '1' : '', scale: initialScale }),
    [markerUrl, modelUrl, useHiro, initialScale]
  );

  // Toggle playback of the narration saved in the editor (non-story mode) —
  // the marker view's avatar lives inside the AR.js iframe, so there's no
  // lip sync to drive here, just the narration audio itself. Mirrors
  // SurfaceARScene's toggleSpeech, reusing the same hidden <audio> element.
  const toggleSpeech = () => {
    const el = audioRef.current;
    if (!el || !narrativeAudioUrl) return;
    if (speechPlaying) {
      el.pause();
      setSpeechPlaying(false);
      return;
    }
    if (el.src !== narrativeAudioUrl) {
      el.src = narrativeAudioUrl;
      el.load();
    }
    el.play().catch(() => {});
    setSpeechPlaying(true);
  };

  useEffect(() => {
    const el = audioRef.current;
    if (!el) return;
    const onEnded = () => setSpeechPlaying(false);
    el.addEventListener('ended', onEnded);
    return () => el.removeEventListener('ended', onEnded);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="relative flex flex-col h-dvh bg-gray-950 text-white overflow-hidden">
      {/* Hidden audio element — plays story narration from React (not inside iframe) */}
      <audio ref={audioRef} crossOrigin="anonymous" preload="auto" className="hidden" />

      <Header />
      <div className="border-b border-gray-800 bg-gray-900 px-4 py-3 flex items-center justify-between gap-3">
        <div>
          <h2 className="font-semibold">{storyId ? story.story?.metadata?.title || t('arLoadingShort') : t('markerUrl')}</h2>
          <p className="text-xs text-gray-400">
            {storyId ? t('arScenesCount', { count: story.scenes.length }) : t('arMarkerCustomHint')}
          </p>
        </div>
        <a href={backHref} className="rounded-full bg-gray-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-gray-600">
          {t('back')}
        </a>
      </div>

      <div className="flex-1 overflow-hidden bg-black relative">
        <iframe title="Marker AR" src={iframeSrc} allow="camera; microphone" className="h-full w-full border-0" />

        {/* Story splash overlay */}
        <StoryOverlay story={story} storyId={storyId} onStart={(inLanguage) => story.start({ inLanguage })} />
      </div>

      {/* Story controls bar (shown after start) */}
      {storyId && story.hasStarted && (
        <div className="shrink-0 border-t border-gray-800 bg-gray-900/95 px-4 py-3">
          <StoryOverlay story={story} storyId={storyId} />
        </div>
      )}

      {/* Editor narration playback (non-story mode) — same play button the
          other two AR modes already have. */}
      {!storyId && narrativeAudioUrl && (
        <div className="shrink-0 border-t border-gray-800 bg-gray-900/95 px-4 py-3">
          <button
            onClick={toggleSpeech}
            className="w-full py-2.5 flex items-center justify-center gap-2 rounded-lg bg-emerald-700 hover:bg-emerald-600 text-sm font-semibold text-white transition-colors">
            <Icon name={speechPlaying ? 'pause' : 'play'} className="w-4 h-4" />
            {t(speechPlaying ? 'pauseNarration' : 'playNarration')}
          </button>
          {narrativeIsFallback && (
            <p className="mt-1.5 text-center text-xs text-amber-300">{t('viewerNarrationFallback')}</p>
          )}
        </div>
      )}
    </div>
  );
}

export default function ARPage() {
  const { t } = useTranslation();
  const [searchParams] = useSearchParams();
  const mode = searchParams.get('mode') || '';
  const storedAvatarUrl = useSceneStore((s) => s.avatarUrl);
  const storedNarrativeAudioUrl = useSceneStore((s) => s.narrativeAudioUrl);
  const storedSpeechText = useSceneStore((s) => s.speechText);
  const storedPosePreset = useSceneStore((s) => s.posePreset);
  const storedFace = useSceneStore((s) => s.face);
  const storedTextDisplayMode = useSceneStore((s) => s.textDisplayMode);

  // Resolve effective URL: query param → stored avatar (non-blob) → default
  const resolveUrl = (param, stored) => {
    const paramUrl = getArUsableAvatarUrl(param);
    if (paramUrl) return paramUrl;
    const storedUrl = getArUsableAvatarUrl(stored);
    if (storedUrl) return storedUrl;
    return DEFAULT_MODEL;
  };

  const [modelUrl, setModelUrl] = useState(
    () => resolveUrl(searchParams.get('modelUrl'), storedAvatarUrl)
  );
  const [markerUrl, setMarkerUrl] = useState(searchParams.get('markerUrl') || '');
  const [initialScale, setInitialScale] = useState(readSavedScale);
  const [storyId, setStoryId] = useState(searchParams.get('storyId') || '');
  // Single (non-story) scene id, so a QR code opened on another device can
  // fetch the scene's own narration instead of relying on this browser's
  // localStorage — see the fetch effect below.
  const [sceneId, setSceneId] = useState(searchParams.get('sceneId') || '');
  // The narration language the visitor chose in the story viewer, if any.
  const narrationLanguageParam = searchParams.get('lang') || '';
  // null = checking, true/false = WebXR immersive-ar support result
  // (no navigator.xr at all means AR is definitely unsupported, no need to check)
  const [surfaceArSupported, setSurfaceArSupported] = useState(() => (navigator?.xr ? null : false));

  // Re-resolve synchronously when the store rehydrates or params change —
  // avoids a setState-in-effect cascade for this derived-state sync.
  const syncKey = `${searchParams.toString()}|${storedAvatarUrl}`;
  const [prevSyncKey, setPrevSyncKey] = useState(syncKey);
  if (syncKey !== prevSyncKey) {
    setPrevSyncKey(syncKey);
    setModelUrl(resolveUrl(searchParams.get('modelUrl'), storedAvatarUrl));
    setMarkerUrl(searchParams.get('markerUrl') || '');
    setStoryId(searchParams.get('storyId') || '');
    setSceneId(searchParams.get('sceneId') || '');
  }

  // A QR/link scanned on a different device starts with empty localStorage,
  // so the narration saved for this scene has to come from the backend
  // instead of the (device-local) Zustand store below — mirrors how
  // useARStory already fetches each story scene via getScene().
  const effectiveSceneId = storyId ? '' : sceneId;
  const [fetchedScene, setFetchedScene] = useState(null);
  // The scene exists but is not ours to read: a draft opened from its QR code
  // on a phone that is not signed in. Said, or it would just be a mute avatar.
  const [sceneIsPrivate, setSceneIsPrivate] = useState(false);
  const [prevEffectiveSceneId, setPrevEffectiveSceneId] = useState(effectiveSceneId);
  if (effectiveSceneId !== prevEffectiveSceneId) {
    setPrevEffectiveSceneId(effectiveSceneId);
    setSceneIsPrivate(false);
    if (!effectiveSceneId) setFetchedScene(null);
  }
  useEffect(() => {
    if (!effectiveSceneId) return undefined;
    let active = true;
    getScene(effectiveSceneId)
      .then((d) => { if (active) setFetchedScene(d); })
      .catch((err) => {
        if (!active) return;
        setFetchedScene(null);
        setSceneIsPrivate(err?.response?.status === 404);
      });
    return () => { active = false; };
  }, [effectiveSceneId]);

  const fetchedNarration = fetchedScene
    ? pickNarration(fetchedScene.content?.narrative, narrationLanguageParam || i18n.language)
    : null;
  const effectiveNarrativeAudioUrl = fetchedNarration?.audioUrl || storedNarrativeAudioUrl;
  const effectiveSpeechText = fetchedNarration?.text || storedSpeechText;
  const effectivePosePreset = fetchedScene?.content?.avatar?.posePreset || storedPosePreset;
  const effectiveFace = fetchedScene ? faceOf(fetchedScene.content?.avatar) : storedFace;
  const effectiveTextDisplayMode = fetchedScene?.content?.narrative?.displayMode || storedTextDisplayMode;
  // Said plainly rather than silently substituted — same reasoning as the
  // story viewer's own fallback notice (StoryViewerPage.jsx).
  const effectiveNarrativeIsFallback = Boolean(fetchedNarration?.isFallback);

  // iOS Safari has no navigator.xr at all — detect this upfront so the
  // "Abrir AR de Superfície" button can be disabled instead of leading
  // to the 3D fallback (which looks like a broken/blocked AR mode).
  useEffect(() => {
    if (!navigator?.xr) return;
    let active = true;
    navigator.xr.isSessionSupported('immersive-ar')
      .then((ok) => { if (active) setSurfaceArSupported(ok); })
      .catch(() => { if (active) setSurfaceArSupported(false); });
    return () => { active = false; };
  }, []);

  const handleScaleChange = (v) => {
    setInitialScale(v);
    saveScale(v);
  };

  const isUsingStoredAvatar =
    Boolean(getArUsableAvatarUrl(storedAvatarUrl)) &&
    !searchParams.get('modelUrl');

  const isBlobOnly =
    storedAvatarUrl?.startsWith('blob:') && !searchParams.get('modelUrl');

  // Came here from a story (its "View in AR" link or its QR code): the AR
  // views load every scene's own avatar, so nothing about this browser's
  // stored avatar applies.
  const fromStory = Boolean(storyId);
  // Only say "default demo avatar" when that is actually what will load. The
  // story viewer and the editor both link here with the scene's avatar in the
  // URL, and that used to be announced as the demo too.
  const isDefaultModel = isStockModel(modelUrl);
  // A phone or tablet: no fine pointer and no hover.
  const onPhone = typeof window !== 'undefined' && typeof window.matchMedia === 'function'
    && window.matchMedia('(pointer: coarse) and (hover: none)').matches;

  const surfaceHref = useMemo(
    () => buildQueryUrl('/ar', { mode: 'surface', modelUrl, scale: initialScale, storyId: storyId || undefined, sceneId: sceneId || undefined, lang: narrationLanguageParam || undefined }),
    [modelUrl, initialScale, storyId, sceneId, narrationLanguageParam]
  );
  const pseudoHref = useMemo(
    () => buildQueryUrl('/ar', { mode: 'pseudo', modelUrl, scale: initialScale, storyId: storyId || undefined, sceneId: sceneId || undefined, lang: narrationLanguageParam || undefined }),
    [modelUrl, initialScale, storyId, sceneId, narrationLanguageParam]
  );
  const markerHref = useMemo(
    () => buildQueryUrl('/ar', { mode: 'marker', modelUrl, markerUrl, scale: initialScale, storyId: storyId || undefined, sceneId: sceneId || undefined }),
    [markerUrl, modelUrl, initialScale, storyId, sceneId]
  );

  // Back from a mode lands on the chooser for the same story, scene and
  // language. It used to go to a bare /ar, so leaving a story's AR to try
  // another mode dropped the story and the next mode opened with nothing.
  const chooserHref = buildQueryUrl('/ar', {
    modelUrl: searchParams.get('modelUrl') || undefined,
    storyId: searchParams.get('storyId') || undefined,
    sceneId: searchParams.get('sceneId') || undefined,
    lang: narrationLanguageParam || undefined,
  });
  // A whole new page, so the camera and the AR session are let go of for
  // certain. Except in a mediated session: its access lives in this page, and
  // a reload would end it, so the child could not try another mode.
  const navigate = useNavigate();
  const backToChooser = () => (getPlayAccess() ? navigate(chooserHref) : window.location.assign(chooserHref));

  if (mode === "surface") {
    const scaleParam = parseFloat(searchParams.get("scale"));
    const startScale =
      Number.isFinite(scaleParam) && scaleParam > 0
        ? scaleParam
        : readSavedScale();
    return (
      <SurfaceARScene
        language={narrationLanguageParam}
        modelUrl={modelUrl}
        initialScale={startScale}
        storyId={searchParams.get("storyId") || ""}
        sceneId={searchParams.get("sceneId") || ""}
        narrativeAudioUrl={effectiveNarrativeAudioUrl}
        narrativeText={effectiveSpeechText}
        narrativeMouth={fetchedNarration?.mouth}
        narrativeIsFallback={effectiveNarrativeIsFallback}
        posePreset={effectivePosePreset}
        face={effectiveFace}
        displayMode={effectiveTextDisplayMode}
        alone={fetchedScene?.content}
        onBack={backToChooser}
      />
    );
  }

  if (mode === "pseudo") {
    const scaleParam = parseFloat(searchParams.get("scale"));
    const startScale =
      Number.isFinite(scaleParam) && scaleParam > 0
        ? scaleParam
        : readSavedScale();
    return (
      <PseudoARScene
        language={narrationLanguageParam}
        modelUrl={modelUrl}
        initialScale={startScale}
        storyId={searchParams.get("storyId") || ""}
        narrativeAudioUrl={effectiveNarrativeAudioUrl}
        narrativeText={effectiveSpeechText}
        narrativeMouth={fetchedNarration?.mouth}
        narrativeIsFallback={effectiveNarrativeIsFallback}
        posePreset={effectivePosePreset}
        face={effectiveFace}
        displayMode={effectiveTextDisplayMode}
        alone={fetchedScene?.content}
        onBack={backToChooser}
      />
    );
  }

  if (mode === 'marker') {
    const scaleParam = parseFloat(searchParams.get('scale'));
    const startScale = Number.isFinite(scaleParam) && scaleParam > 0 ? scaleParam : readSavedScale();
    return (
      <MarkerFrame
        modelUrl={modelUrl}
        markerUrl={markerUrl}
        useHiro={searchParams.get('useHiro') === '1'}
        initialScale={startScale}
        storyId={searchParams.get('storyId') || ''}
        narrativeAudioUrl={effectiveNarrativeAudioUrl}
        narrativeIsFallback={effectiveNarrativeIsFallback}
        backHref={chooserHref}
      />
    );
  }

  const isHttp = typeof window !== 'undefined'
    && window.location.protocol !== 'https:'
    && window.location.hostname !== 'localhost'
    && window.location.hostname !== '127.0.0.1';

  const hiroHref = buildQueryUrl('/ar', {
    mode: 'marker',
    modelUrl,
    useHiro: '1',
    scale: initialScale,
    storyId: storyId || undefined,
  });

  return (
    <div className="flex h-dvh flex-col overflow-hidden bg-gray-900 text-white">
      <Header />
      <div className="flex-1 overflow-y-auto">
        <div className="mx-auto flex max-w-5xl flex-col gap-8 px-4 py-8 md:px-8 md:py-12">

          {/* HTTPS warning */}
          {isHttp && (
            <div className="rounded-2xl border border-amber-600/50 bg-amber-950/40 px-4 py-3 flex gap-3 items-start">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className="w-5 h-5 shrink-0 text-amber-400 mt-0.5"><path d="M12 3 2 20h20L12 3Z"/><path d="M12 9v5m0 3h.01"/></svg>
              <div>
                <p className="text-sm font-semibold text-amber-300">{t('arHttpsTitle')}</p>
                <p className="text-xs text-amber-200/70 mt-0.5">
                  {t('arHttpsDesc')}
                </p>
              </div>
            </div>
          )}

          <h1 className="max-w-2xl text-3xl font-bold leading-tight md:text-5xl">{t('arMenuHeading')}</h1>

          {/* Avatar source banner — only for someone authoring on this device.
              A visitor arriving from a story's QR code has nothing in this
              browser's storage, so they used to be told they were "using the
              default demo avatar" — false, since the story loads each scene's
              own narrator — and offered a link into the editor. */}
          {fromStory ? null : isUsingStoredAvatar ? (
            <p className="text-gray-300">
              {t('arUsingSavedAvatar')}. <Link to="/editor" className="font-semibold underline underline-offset-4">{t('arChangeAvatar')}</Link>
            </p>
          ) : isBlobOnly ? (
            <p className="max-w-2xl text-amber-300">
              {t('arLocalAvatarDesc')} <Link to="/editor" className="font-semibold underline underline-offset-4">{t('arOpenEditor')}</Link>
            </p>
          ) : isDefaultModel ? (
            <p className="max-w-2xl text-gray-300">
              {t('arDefaultAvatarTitle')}. <Link to="/editor" className="font-semibold underline underline-offset-4">{t('arOpenEditor')}</Link>
            </p>
          ) : null}

          {sceneIsPrivate && (
            <p role="status" className="max-w-2xl text-amber-300">{t('arScenePrivate')}</p>
          )}

          {/* Share with smartphone — pointless on the phone itself, which is
              where anyone who scanned a QR code already is. */}
          {!onPhone && (
          <div className="flex flex-col items-start gap-8 rounded-xl bg-[var(--contar-urucum)] p-6 text-[#fff] sm:flex-row sm:items-center md:p-10">
            <div className="shrink-0 rounded-lg bg-[#fff] p-3">
              <QRCodeCanvas
                // A canvas carrying role="img" with no name is unreadable to a
                // screen reader: it announces "image" and stops. The link is
                // beside it in text, so the name only has to say what this is.
                aria-label={t('qrButton')}
                value={window.location.href}
                size={512}
                level="M"
                marginSize={1}
                style={{ width: 176, height: 176 }}
              />
            </div>
            <div className="flex flex-col items-start gap-4">
              <h2 className="text-2xl font-bold md:text-3xl">{t('arSmartphoneTitle')}</h2>
              <p className="max-w-md">{t('arSmartphoneDesc')}</p>
              <button
                onClick={() => { navigator.clipboard.writeText(window.location.href).catch(() => {}); }}
                className="inline-flex min-h-11 items-center gap-2 rounded-lg border-2 border-current px-4 text-sm font-semibold"
              >
                <Icon name="link" className="h-4 w-4" /> {t('arCopyLink')}
              </button>
            </div>
          </div>
          )}

          <section className="flex flex-col">
            {!onPhone && <h2 className="pb-4 text-lg font-semibold text-gray-300">{t('arOnThisDevice')}</h2>}

            {/* Camera + gyroscope: works on iPhone and Android, so it comes first. */}
            <div className="grid items-center gap-4 border-t border-gray-700 py-6 md:grid-cols-[1fr_auto] md:gap-10">
              <div className="flex flex-col gap-1.5">
                <h3 className="text-xl font-bold">{t('arImmersiveTitle')}</h3>
                <p className="max-w-2xl text-gray-300">{t('pseudoArDescription')}</p>
                <p className="text-sm text-gray-400">
                  <span>{t('arImmersiveReqDevice')}</span>
                </p>
              </div>
              <Link to={pseudoHref}
                // On a computer the way in is the code above, so only a phone
                // gets this as the main button.
                className={`inline-flex min-h-12 items-center justify-center rounded-lg px-5 text-sm font-semibold transition-colors ${onPhone ? 'bg-cyan-700 text-white hover:bg-cyan-600' : 'border border-gray-500 text-gray-100 hover:bg-gray-800'}`}>
                {t('openPseudoAr')}
              </Link>
            </div>

            {/* Surface AR — hidden on a phone that cannot run it. Every iPhone,
                and Android without ARCore, got a card saying "not supported":
                a dead end for a visitor who scanned a QR code, with the one
                mode that does work sitting beside it. On a computer it stays,
                since there it tells an author what their phone needs. */}
            {!(onPhone && surfaceArSupported === false) && (
            <div className="grid items-center gap-4 border-t border-gray-700 py-6 md:grid-cols-[1fr_auto] md:gap-10">
              <div className="flex flex-col gap-1.5">
                <h3 className="text-xl font-bold">{t('arSurfaceTitle')}</h3>
                <p className="max-w-2xl text-gray-300">{t('arSurfaceDesc')}</p>
                <p className="text-sm text-gray-400">
                  {t('arSurfaceReqDevice')}
                </p>
              </div>
              {surfaceArSupported !== false && (
                <Link to={surfaceHref} className="inline-flex min-h-12 items-center justify-center rounded-lg px-5 text-sm font-semibold transition-colors border border-gray-500 text-gray-100 hover:bg-gray-800">
                  {t('openSurfaceAr')}
                </Link>
              )}
            </div>
            )}

            {/* Marker AR — switched off, see utils/features.js */}
            {MARKER_AR_ENABLED && (
            <div className="rounded-2xl border border-gray-700/40 bg-gray-800/40 p-5 flex flex-col gap-4">
              <div>
                <h2 className="text-lg font-bold text-white">{t('arMarkerTitle')}</h2>
                <p className="mt-1 text-sm text-gray-300">
                  {t('arMarkerDesc')}
                </p>
              </div>
              <div className="rounded-xl bg-gray-800/40 px-3 py-2 text-xs text-gray-400 space-y-1">
                <p className="font-semibold text-gray-300 mb-1">{t('arRequirements')}</p>
                <p>{t('arMarkerReqDevice')}</p>
                <p>{t('arMarkerReqBrowsers')}</p>
                <p>{t('arMarkerReqMarker')}</p>
              </div>
              <div className="mt-auto flex flex-col gap-2">
                <Link to={hiroHref}
                  className="inline-flex items-center justify-center gap-2 rounded-xl bg-cyan-700 hover:bg-cyan-600 px-4 py-3 text-sm font-semibold text-white transition-colors">
                  <Icon name="play" className="w-4 h-4" />
                  {t('arMarkerDemoBtn')}
                </Link>
                {markerUrl ? (
                  <Link to={markerHref}
                    className="inline-flex items-center justify-center rounded-xl border border-white/10 bg-gray-800 hover:bg-gray-700 px-4 py-2 text-xs font-medium text-gray-300 transition-colors">
                    {t('arMarkerCustomBtn')}
                  </Link>
                ) : (
                  <span className="inline-flex items-center justify-center rounded-xl border border-white/10 bg-gray-800/50 px-4 py-2 text-xs font-medium text-gray-500 cursor-not-allowed">
                    {t('arMarkerNoCustomMarker')}
                  </span>
                )}
              </div>
            </div>
            )}
          </section>

          {/* Hiro marker instructions — off along with marker AR */}
          {MARKER_AR_ENABLED && (
          <div className="rounded-2xl border border-white/5 bg-white/3 p-5">
            <p className="text-sm font-semibold text-white mb-3">{t('arHiroHowTitle')}</p>
            <ol className="space-y-2 text-sm text-gray-300">
              <li className="flex gap-2"><span className="text-gray-400 font-bold shrink-0">1.</span> {t('arHiroStep1')}</li>
              <li className="flex gap-2"><span className="text-gray-400 font-bold shrink-0">2.</span> {t('arHiroStep2')}
                <a href="https://raw.githubusercontent.com/AR-js-org/AR.js/master/data/images/hiro.png"
                  target="_blank" rel="noreferrer"
                  className="text-cyan-400 hover:text-cyan-300 underline ml-1">
                  {t('arHiroStep2Link')}
                </a>
              </li>
              <li className="flex gap-2"><span className="text-gray-400 font-bold shrink-0">3.</span> {t('arHiroStep3')}</li>
              <li className="flex gap-2"><span className="text-gray-400 font-bold shrink-0">4.</span> {t('arHiroStep4')}</li>
            </ol>
          </div>
          )}

          {/* Scale pre-config + URL inputs */}
          <details className="border-t border-gray-700">
            <summary className="cursor-pointer py-5 font-medium text-gray-300 hover:text-white">
              {t('arAdvancedSettings')}
            </summary>
            <div className="flex max-w-xl flex-col gap-4 pb-5">

              {/* Scale slider */}
              <div>
                <div className="flex items-center justify-between mb-2">
                  <span className="text-sm font-medium text-gray-200">{t('arAvatarInitialSize')}</span>
                  <span className="text-sm font-bold text-cyan-300 tabular-nums w-14 text-right">
                    {Math.round(initialScale * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min="0.1"
                  max="3.0"
                  step="0.05"
                  value={initialScale}
                  onChange={(e) => handleScaleChange(Number(e.target.value))}
                  className="w-full accent-cyan-400 cursor-pointer"
                />
                <div className="flex justify-between text-xs text-gray-500 mt-1">
                  <span>10%</span>
                  <span>100%</span>
                  <span>300%</span>
                </div>
                <p className="text-xs text-gray-500 mt-1">
                  {t('arScaleAutoSaved')}
                </p>
              </div>

              {/* Story selector */}
              <div className="border-t border-gray-700 pt-4">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-sm font-medium text-gray-200">{t('arStoryForAr')}</span>
                  <Link to="/stories" className="text-xs text-cyan-400 hover:text-cyan-300">
                    {t('arViewMyStories')}
                  </Link>
                </div>
                <input
                  type="text"
                  value={storyId}
                  onChange={(e) => setStoryId(e.target.value.trim())}
                  placeholder={t('arStoryIdPlaceholder')}
                  className="w-full rounded-lg border border-white/10 bg-gray-900 px-3 py-2 text-sm text-white placeholder:text-gray-500 focus:outline-none focus:ring-2 focus:ring-cyan-400"
                />
                {storyId && (
                  <p className="text-xs text-emerald-400 mt-1.5">
                    {t('arStoryConfigured')}
                  </p>
                )}
                <p className="text-xs text-gray-500 mt-1">
                  {t('arCopyIdHint')}
                </p>
              </div>

              <div className={`border-t border-gray-700 pt-4 grid gap-4 ${MARKER_AR_ENABLED ? 'md:grid-cols-2' : ''}`}>
                <label className="flex flex-col gap-2">
                  <span className="text-xs font-medium text-gray-400">{t('modelUrl')}</span>
                  <input type="text" value={modelUrl} onChange={(e) => setModelUrl(e.target.value)}
                    placeholder="https://.../avatar.glb"
                    className="rounded-lg border border-white/10 bg-gray-900 px-3 py-2 text-sm text-white placeholder:text-gray-500 focus:outline-none focus:ring-2 focus:ring-cyan-400" />
                </label>
                {MARKER_AR_ENABLED && (
                  <label className="flex flex-col gap-2">
                    <span className="text-xs font-medium text-gray-400">{t('markerUrl')}</span>
                    <input type="text" value={markerUrl} onChange={(e) => setMarkerUrl(e.target.value)}
                      placeholder="https://.../pattern.patt"
                      className="rounded-lg border border-white/10 bg-gray-900 px-3 py-2 text-sm text-white placeholder:text-gray-500 focus:outline-none focus:ring-2 focus:ring-cyan-400" />
                  </label>
                )}
              </div>
            </div>
          </details>

        </div>
      </div>
    </div>
  );
}

function ThreeJsFallbackScene({ modelUrl, storyId, language = '', narrativeAudioUrl, narrativeText, narrativeMouth = '', narrativeIsFallback, onBack }) {
  const { t } = useTranslation();
  const audio = useAudio();
  const [scale, setScale] = useState(1);
  const [avatarReport, setAvatarReport] = useState({ status: 'loading', url: '' });
  const guided = useIsGuided(storyId);
  const playback = usePlayback(storyId, {
    voice: voiceFromAudio(audio),
    language,
    isReady: (scene) => {
      const url = scene?.content?.avatar?.modelUrl || modelUrl;
      return !url || (avatarReport.url === url && avatarReport.status !== 'loading');
    },
  });
  const {
    story: storyMeta, scenes, index, currentScene, narration, hasStarted, isPlaying,
    start, next, prev, togglePlay, isWaiting, transitionNote,
  } = playback;
  const calm = useCalm();
  const { motionRate, captions } = useViewerPrefs();

  const hiroHref = buildQueryUrl('/ar', { mode: 'marker', modelUrl: modelUrl || DEFAULT_MODEL, useHiro: '1' });

  // Load the narration saved in the editor (non-story mode). Playback is
  // started by the user via the "Tocar fala" button, not automatically.
  useEffect(() => {
    if (storyId || !narrativeAudioUrl) return;
    audio.loadUrl(narrativeAudioUrl);
    audio.loadMouth({ mouth: narrativeMouth, text: narrativeText });
  }, [storyId, narrativeAudioUrl, narrativeText, narrativeMouth]); // eslint-disable-line react-hooks/exhaustive-deps

  const avatarUrl = currentScene?.content?.avatar?.modelUrl || modelUrl;
  const authoredPose = currentScene?.content?.avatar?.posePreset || 'idle';
  const posePreset = calm ? calmPreset(authoredPose) : authoredPose;
  const speechText = (storyId ? narration.text : narrativeText) || '';

  const toggleNarration = () => {
    if (audio.isPlaying) audio.pause();
    else audio.play().catch(() => {});
  };

  const transform = useMemo(() => ({ positionX: 0, positionY: 0, positionZ: 0, rotationY: 0, scale }), [scale]);
  // The second character of a dialogue keeps its place beside the first, who
  // stands at the centre here.
  const dialogue = useARDialogue(playback, storyId);
  const secondHere = useMemo(
    () => (dialogue.second ? secondBesideCentre(dialogue.first, dialogue.second, scale) : null),
    [dialogue.first, dialogue.second, scale],
  );
  const propsHere = useMemo(() => {
    const [x = 0, , z = 0] = dialogue.first?.transform?.position || [];
    return stageFromContent(currentScene?.content).props.map((p) => ({ ...p, x: p.x - x, z: p.z - z }));
  }, [dialogue.first, currentScene]);

  return (
    <div className="relative flex flex-col h-dvh bg-gray-950 text-white overflow-hidden">
      <RecordingNotice storyId={storyId} className="relative z-40 shrink-0" />
      {!guided && <Header />}
      <div className="shrink-0 border-b border-gray-800 bg-gray-900 px-4 py-3 flex items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className="w-4 h-4 shrink-0 text-amber-400"><path d="M12 3 2 20h20L12 3Z"/><path d="M12 9v5m0 3h.01"/></svg>
            <h2 className="font-semibold text-amber-300">{t('arNotAvailableTitle')}</h2>
          </div>
          <p className="text-xs text-gray-400 mt-0.5">{t('arNotAvailableDesc')}</p>
          {!storyId && MARKER_AR_ENABLED && (
            <p className="text-xs text-gray-500 mt-1">
              {t('arTryHiroPre')} <a href={hiroHref} className="text-cyan-400 hover:underline">{t('arHiroDemoName')}</a> {t('arTryHiroPost')}
            </p>
          )}
        </div>
        <button onClick={onBack} className="shrink-0 rounded-full bg-gray-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-gray-600">
          {t('back')}
        </button>
      </div>

      {/* Story splash */}
      {storyId && !hasStarted && storyMeta && (
        <div className="absolute inset-0 z-30 flex items-center justify-center bg-black/70 backdrop-blur-sm">
          <div className="mx-6 w-full max-w-sm rounded-2xl border border-white/10 bg-black/90 p-6 text-center">
            <p className="text-xs uppercase tracking-widest text-cyan-300 mb-2">{t('arStoryInAr')}</p>
            <h2 className="text-xl font-bold text-white mb-1">{storyMeta?.metadata?.title}</h2>
            <p className="text-sm text-gray-400 mb-5">{t('arScenesCount', { count: scenes.length })}</p>
            <button onClick={() => start()}
              className="w-full py-3 flex items-center justify-center gap-2 rounded-xl bg-cyan-700 hover:bg-cyan-600 text-white font-semibold">
              <Icon name="play" className="w-4 h-4" />
              {t('arStartStory')}
            </button>
            <PlayerSettings className="mx-auto mt-4" />
          </div>
        </div>
      )}

      <div className={`flex-1 overflow-hidden ${calm ? 'palco-calmo' : ''}`}>
        <Suspense fallback={
          <div className="flex h-full items-center justify-center bg-gray-900">
            <div className="flex flex-col items-center gap-4">
              <div className="h-12 w-12 animate-spin rounded-full border-4 border-cyan-400 border-t-transparent" />
              <p className="text-sm text-cyan-200 font-medium">{t('viewerPreparing')}</p>
              <p className="text-xs text-gray-500">{t('viewerWait')}</p>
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
              face={faceOf(currentScene?.content?.avatar)}
              lineFaces={playback.lineFaces}
              speechText={speechText}
              sentenceTimeline={audio.sentenceTimeline}
              textDisplayMode={captionMode(captions, currentScene?.content?.narrative?.displayMode || 'bubble')}
              pace={motionRate}
              calm={calm}
              visemeTimeline={audio.visemeTimeline}
              audioElRef={audio.audioElRef}
              audioCurrentTime={audio.audioCurrentTime}
              isSpeaking={audio.isSpeaking || audio.isPlaying}
              lipSyncConfig={audio.lipSyncConfig}
              onAvatarStatus={(status, url) => setAvatarReport({ status, url })}
              second={secondHere}
              props={propsHere}
              focus={dialogue.focus}
            />
          </ErrorBoundary>
        </Suspense>
      </div>

      {/* Story controls */}
      {storyId && hasStarted && (
        <div className="shrink-0 border-t border-gray-800 bg-gray-900/95 px-4 py-3">
          <SceneSteps playback={playback} className="passos-ar" />
          <div className="flex items-center gap-2">
            {/* Deciding takes the transport's place: below it, it would cover the face. */}
            {isWaiting && !transitionNote ? <PlayerPrompt playback={playback} inRow className="flex-1" /> : <>
            <button onClick={prev} aria-label={t('viewerPrev')} disabled={index === 0}
              className="flex-1 py-2 flex items-center justify-center rounded-lg bg-gray-700 text-xs text-white disabled:opacity-40">
              <Icon name="skip-back" className="w-4 h-4" />
            </button>
            <button onClick={togglePlay} aria-label={isPlaying ? t('pause') : t('play')}
              className="flex-1 py-2 flex items-center justify-center rounded-lg bg-cyan-700 text-xs text-white font-semibold">
              <Icon name={isPlaying ? 'pause' : 'play'} className="w-4 h-4" />
            </button>
            <button onClick={next} aria-label={t('viewerNext')} disabled={index >= scenes.length - 1}
              className="flex-1 py-2 flex items-center justify-center rounded-lg bg-gray-700 text-xs text-white disabled:opacity-40">
              <Icon name="skip-forward" className="w-4 h-4" />
            </button>
            </>}
            <PlayerSettings />
          </div>
          {transitionNote && <PlayerPrompt playback={playback} className="mt-3" />}
        </div>
      )}

      {/* Editor narration playback (non-story mode) */}
      {!storyId && narrativeAudioUrl && (
        <div className="shrink-0 border-t border-gray-800 bg-gray-900/95 px-4 py-3">
          <button
            onClick={toggleNarration}
            className="w-full py-2.5 flex items-center justify-center gap-2 rounded-lg bg-emerald-700 hover:bg-emerald-600 text-sm font-semibold text-white transition-colors">
            <Icon name={audio.isPlaying ? 'pause' : 'play'} className="w-4 h-4" />
            {t(audio.isPlaying ? 'pauseNarration' : 'playNarration')}
          </button>
          {narrativeIsFallback && (
            <p className="mt-1.5 text-center text-xs text-amber-300">{t('viewerNarrationFallback')}</p>
          )}
        </div>
      )}

      {/* Scale control */}
      <div className="shrink-0 border-t border-gray-800 bg-gray-950/95 px-4 py-3 backdrop-blur-sm">
        <label className="flex items-center gap-2 text-sm text-gray-200">
          <span>{t('scale')}</span>
          <input type="range" min="0.2" max="2.0" step="0.01" value={scale}
            onChange={(e) => setScale(Number(e.target.value))} className="flex-1 accent-cyan-400" />
          <span className="w-12 text-right">{`${Math.round(scale * 100)}%`}</span>
        </label>
      </div>
    </div>
  );
}