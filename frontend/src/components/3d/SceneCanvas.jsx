import { stageHeld } from '../../utils/stagePause';
import React, { useImperativeHandle, useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { createSpeechMouth, readMouth, showSound, SHUT } from '../../utils/speechMouth';
import { lipsyncCapability } from '../../utils/lipsyncCapability';
import { useTranslation } from 'react-i18next';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { HDRLoader } from 'three/examples/jsm/loaders/HDRLoader.js';
import { StageView } from './StageView';
import Icon from '../ui/Icon';
import SpeechBubble from './SpeechBubble';
import { AvatarActor } from './AvatarActor';
import { faceOf } from '../../utils/faceMood';
import { StageSet } from './StageSet';
import { lightStage, StagePicture } from './StagePicture';
import { DEFAULT_LIP_SYNC_CONFIG, NarratorMouth } from './NarratorMouth';
import { applyTransform, createAvatarLoader, createVRMALoader, disposeObject3D, loadVRMAAnimation } from './avatarFiles';
import { isPseudoJawRig, resolveJawBones, updateMouthDebugMarker } from './jawBones';
import { captureCover } from './coverShot';
import { useAvatarTap } from './useAvatarTap';
import { useSyntheticJaw } from './useSyntheticJaw';
import { LoadErrorNotice, LoadingNotice } from './StageNotices';
import { BlendshapePanel, RigPanel } from './RigPanel';
import { DialogueStage } from './DialogueStage';
import { stagedTransform } from '../../utils/dialogue';
import { calmPreset } from '../../utils/viewerPrefs';
import { BoneMapper } from '../../utils/BoneMapper';
import { applyPosePreset, captureRestPoseSnapshot, pickAnimationClip, ANIMATED_PRESETS } from '../../utils/posePresets';
import { loadClipsForPresets, presetMapFrom } from '../../utils/animationLibrary';
import { mapBones as mapBonesApi } from '../../api/sceneApi';

// Enable Three.js's resource cache once, at module load — so reloading the
// same GLB/HDR skips a round-trip. This is global THREE state, not component
// state, so it belongs here rather than reassigned on every render.
THREE.Cache.enabled = true;

// Embedded clips that are clearly rig poses — per-hand finger poses
// (pinch_L, point_R, allGrip_L…) and eye/face micro-anims (idle_eyes, blink…) —
// rather than full-body animations. Hidden from the "model animations" list,
// which is meant for body animations the user can play on their own.
const RIG_POSE_CLIP_PATTERNS = [
  /_[lr]$/i,
  /grip|pinch|point|thumb|index|finger|fist|knuckle|palm|mrp|allopen|allgrip/i,
  /eye|blink|wink|brow|jaw|viseme|mouth|tongue|teeth|phoneme/i,
];

/**
 * SceneCanvas — Three.js scene wrapped in a React component.
 *
 * Props:
 *   avatarUrl   – GLB model URL to load (changes trigger a reload)
 *   transform   – { positionX, positionY, positionZ, rotationY (deg), scale }
 *   posePreset  – idle | walk | run | dance | speaker | neutral | wave | hands_on_hips | salute | arms_crossed | t_pose | think | point | bow | pray | shrug
 *   speechText  – text to display in the speech bubble above the avatar's head
 *   sentenceTimeline – real per-sentence audio timing for speechText (Azure
 *                      SentenceBoundary events), if this scene has it — see
 *                      AnimationController.setNarrationTimeline
 *   analyserRef – ref to a Web Audio API AnalyserNode used for real-time lip sync
 *   narrationAudioUrl – URL of the audio behind analyserRef; lets the mouth
 *                       follow the decoded file when the analyser hears
 *                       nothing (iPhone — see utils/narrationMouth)
 */
// From closer, 12 cm over the head are a long way on the screen, and what the
// character's box says of a seated head may be outside the picture.
const CLOSE_BUBBLE = { above: 0.02, insideBottom: 0 };

export default function SceneCanvas({
  avatarUrl,
  transform,
  posePreset: authoredPosePreset,
  speechText: lineText,
  sentenceTimeline,
  analyserRef,
  // The <audio> behind analyserRef: its own clock, for the mouth.
  audioElRef,
  narrationAudioUrl = "",
  lipSyncConfig,
  visemeTimeline,
  audioCurrentTime,
  // Whether a voice is actually speaking right now. Without it the mouth had
  // no way to learn that it should close — see utils/lipsyncSources.
  isSpeaking = false,
  // It is the browser's own voice, which has no <audio> (the editor's preview).
  browserVoice = false,
  vrmaUrl,
  animSpeed,
  animLoopOnce,
  // The face the author chose, or '' for the pose's own (utils/faceMood.js).
  face: sceneFace = '',
  // What the lines said so far put on each character, over the scene's own:
  // [first, second], '' for none (utils/dialogue.js, facesAt).
  lineFaces = null,
  textDisplayMode = "bubble",
  // A way back to the first view, once it was turned, zoomed or dragged.
  resettable = false,
  lockView = false,
  onAvatarClips,
  onJawApi,
  onLipsyncCapability,
  // Told which feelings each face can show, as (0 or 1, list of moods).
  onFaces,
  onAvatarStatus,
  // The stage as a title card: the urucum disc behind the narrator, who steps
  // aside to leave room for the words laid over the canvas.
  opening = false,
  // Pixels at the top of the canvas covered by something laid over it. The
  // narrator is framed below them, so there is room left for the bubble.
  headroom = 0,
  // Pixels at the bottom covered by a question's answers: the characters are
  // framed above them (utils/stageFraming.js).
  footroom = 0,
  // What whoever is watching asked for, on top of the author's animSpeed —
  // see AnimationController.setPace and setCalm.
  pace = 1,
  calm = false,
  // Receives a function that photographs the narrator for the scene's cover.
  coverCaptureRef,
  // Called when a tap lands on the narrator, with room around it
  // (utils/avatarHit.js): "tap the character" questions. Off when absent.
  onAvatarTap,
  // A dialogue (docs/historias-interativas.md, section 5): the second
  // character, { modelUrl, posePreset, transform } in the same shape as the
  // first's, and who has the floor, 0 or 1 (null in a scene of one narrator,
  // or before the first line). The words of the line are speechText.
  second = null,
  focus = null,
  // Where the scene happens and what is on its stage (utils/stageSet.js).
  place = "",
  props = null,
  // How close it is seen: '' for whole bodies, or one of SHOTS (utils/stageFraming.js).
  shot = "",
}) {
  const { t } = useTranslation();
  // While the second character speaks the first listens: idle, the head
  // turned, the mouth shut, no gestures, and the bubble over the other.
  const twoOnStage = Boolean(second?.modelUrl);
  const listening = twoOnStage && focus === 1;
  const posePreset = listening ? 'idle' : authoredPosePreset;
  const speechText = listening ? '' : lineText;
  const face = lineFaces?.[0] || sceneFace;
  const containerRef = useRef(null);
  const rendererRef = useRef(null);
  const sceneRef = useRef(null);
  const cameraRef = useRef(null);
  const controlsRef = useRef(null);
  const avatarRef = useRef(null);
  // The character on stage (./AvatarActor.js). The refs below point at its
  // parts, so the editor's rigging aids keep reading them as before.
  const actorRef = useRef(null);
  const animControllerRef = useRef(null);
  const lipSyncControllerRef = useRef(null);
  const clockRef = useRef(new THREE.Timer());
  const animFrameRef = useRef(null);
  const idleClipRef = useRef(null);
  const avatarClipsRef = useRef([]);
  // Stable ref to the latest onAvatarClips callback so the avatarUrl-scoped
  // load effect can emit the model's embedded clip names without depending on
  // the callback identity (which would re-run the whole loader).
  const onAvatarClipsRef = useRef(onAvatarClips);
  const posePresetRef = useRef(posePreset);
  const faceRef = useRef(face);
  const transformRef = useRef(transform);
  // What is being said, for a character that finishes loading later.
  const saidRef = useRef({ speechText, sentenceTimeline });
  const loaderRef = useRef(null);
  const vrmaLoaderRef = useRef(null);
  const vrmRef = useRef(null);
  // Clips loaded from /animations/manifest.json, keyed by preset name
  const externalClipsRef = useRef({});
  const vrmaUrlRef = useRef(vrmaUrl || null);
  const boneMapperRef = useRef(null);
  const baseBoneMapperRef = useRef(null);
  const skeletonHelperRef = useRef(null);
  const activeAvatarLoadIdRef = useRef(0);
  const extraClipsRef = useRef([]);
  const isVisibleRef = useRef(true);
  const mouthMarkerRef = useRef(null);
  const mouthMarkerInfoRef = useRef({ source: "none", name: "" });

  const jawBonesRef = useRef([]);
  const lastDebugCommitAtRef = useRef(0);
  const captureCoverRef = useRef(null);
  useImperativeHandle(coverCaptureRef, () => () => captureCoverRef.current?.() ?? null, []);
  // How animations run, for the current controller and for the one the next
  // avatar brings: a model that finished loading after these were set used to
  // play at its own speed, looping, whatever the scene said.
  const motionRef = useRef({});
  // The second character (./DialogueStage.js) and its turn.
  const stageRef = useRef(null);
  const secondModelRef = useRef(null);
  const secondTransformRef = useRef(null);
  // Whose sounds the mouths say: one voice at a time, so one of these.
  const [speechMouth] = useState(createSpeechMouth);
  const focusRef = useRef(focus);
  useEffect(() => { focusRef.current = focus; }, [focus]);
  const secondUrl = twoOnStage ? second.modelUrl.trim() : '';
  const [secondSettled, setSecondSettled] = useState('');
  useEffect(() => {
    const motion = { timeScale: animSpeed ?? 1, loopOnce: animLoopOnce ?? false, pace, calm };
    const changedLoop = motionRef.current.loopOnce !== motion.loopOnce;
    motionRef.current = motion;
    const controller = animControllerRef.current;
    if (!controller) return;
    controller.setTimeScale(motion.timeScale);
    controller.setPace(pace);
    controller.setCalm(calm);
    stageRef.current?.setMotion({ pace, calm });
    // Setting it again would restart the clip.
    if (changedLoop) controller.setLoopOnce(motion.loopOnce);
  }, [animSpeed, animLoopOnce, pace, calm]);
  const setRef = useRef(null);
  const openingRef = useRef(opening);
  useEffect(() => { openingRef.current = opening; }, [opening]);
  const headroomRef = useRef(headroom);
  useEffect(() => { headroomRef.current = headroom; }, [headroom]);
  // What the picture has to know besides: how close, and where the words go.
  const shotRef = useRef({ shot, words: '' });
  const viewRef = useRef(null);
  // Another framing is another picture: a view turned for the one before does not fit it.
  useEffect(() => { viewRef.current?.home(); }, [shot]);
  // Before there is a view on the first run: the stage below reads the ref.
  const lockRef = useRef(lockView);
  useEffect(() => { lockRef.current = lockView; viewRef.current?.lock(lockView); }, [lockView]);
  useEffect(() => { shotRef.current = { shot, words: { bubble: 'bubble', subtitle: 'caption' }[textDisplayMode] || '' }; }, [shot, textDisplayMode]);
  const footroomRef = useRef(footroom);
  useEffect(() => { footroomRef.current = footroom; }, [footroom]);
  const onFacesRef = useRef(onFaces);
  useEffect(() => { onFacesRef.current = onFaces; }, [onFaces]);
  const onLipsyncCapabilityRef = useRef(onLipsyncCapability);
  useEffect(() => {
    onLipsyncCapabilityRef.current = onLipsyncCapability;
  }, [onLipsyncCapability]);
  const visemeTimelineRef = useRef(visemeTimeline || []);
  const audioCurrentTimeRef = useRef(audioCurrentTime || 0);
  // Mirror the analyserRef prop into a local ref so the render-loop closure
  // can always access the latest value without requiring scene reinitialisation.
  const analyserRefLocal = useRef(analyserRef);
  useEffect(() => {
    analyserRefLocal.current = analyserRef;
  }, [analyserRef]);
  const audioElRefLocal = useRef(audioElRef);
  useEffect(() => { audioElRefLocal.current = audioElRef; }, [audioElRef]);

  const narrationAudioUrlRef = useRef(narrationAudioUrl);
  useEffect(() => {
    narrationAudioUrlRef.current = narrationAudioUrl;
  }, [narrationAudioUrl]);
  const browserVoiceRef = useRef(browserVoice);
  useEffect(() => { browserVoiceRef.current = browserVoice; }, [browserVoice]);
  const isSpeakingRef = useRef(isSpeaking);
  useEffect(() => {
    isSpeakingRef.current = isSpeaking;
  }, [isSpeaking]);
  useEffect(() => {
    visemeTimelineRef.current = Array.isArray(visemeTimeline)
      ? visemeTimeline
      : [];
  }, [visemeTimeline]);
  useEffect(() => {
    audioCurrentTimeRef.current = Number(audioCurrentTime) || 0;
  }, [audioCurrentTime]);

  // Apply a .vrma animation whenever the URL changes (or after VRM loads)
  useEffect(() => {
    vrmaUrlRef.current = vrmaUrl || null;
    if (
      vrmaUrl &&
      vrmRef.current &&
      animControllerRef.current &&
      vrmaLoaderRef.current
    ) {
      loadVRMAAnimation(
        vrmaUrl,
        vrmRef.current,
        animControllerRef.current,
        vrmaLoaderRef.current,
      );
    }
  }, [vrmaUrl]);

  // Expose renderer/camera to SpeechBubble via state once scene is ready
  const [renderCtx, setRenderCtx] = useState(null);
  const [avatarLoading, setAvatarLoading] = useState(false);
  // How far the model has downloaded, 0–100, or null when the server sends no
  // length to measure against. On the wifi at an event a multi-megabyte avatar
  // is many seconds of a spinner that looks identical to a spinner that has
  // hung — a number is the difference between waiting and giving up.
  const [avatarProgress, setAvatarProgress] = useState(null);
  const [avatarLoadError, setAvatarLoadError] = useState("");
  // The avatar URL whose load last finished, successfully or not.
  const [settledAvatarUrl, setSettledAvatarUrl] = useState("");

  // Whether the character is actually on screen yet. The story viewer starts
  // its scene timer on the Play gesture, so a multi-megabyte model used to be
  // downloading into a scene that was already running: the narration had
  // begun and the progress bar had moved before anyone appeared.
  const onAvatarStatusRef = useRef(onAvatarStatus);
  useEffect(() => {
    onAvatarStatusRef.current = onAvatarStatus;
  }, [onAvatarStatus]);
  // Reported with the URL it is about. A bare "ready" was ambiguous: when the
  // avatar URL changes, this effect runs in the same commit as the loader,
  // before avatarLoading has flipped, and announced the *old* model as the new
  // one being ready. The viewer, for its part, had to reset to "loading" on
  // every scene change — and a next scene with the same avatar reloads
  // nothing, so nothing ever cleared it and the story stopped there.
  // settledAvatarUrl is only written by the loader's own completion.
  // With two characters, the scene waits for both: the second arriving after
  // its first line has begun would be a voice with nobody saying it.
  useEffect(() => {
    if (!avatarUrl) { onAvatarStatusRef.current?.('none', ''); return; }
    if (settledAvatarUrl !== avatarUrl || (secondUrl && secondSettled !== secondUrl)) {
      onAvatarStatusRef.current?.('loading', avatarUrl);
      return;
    }
    // Reported as settled on failure too: a model that will never arrive must
    // not hold the story open forever.
    onAvatarStatusRef.current?.(avatarLoadError ? 'error' : 'ready', avatarUrl);
  }, [avatarUrl, settledAvatarUrl, avatarLoadError, secondUrl, secondSettled]);
  const [debugSnapshot, setDebugSnapshot] = useState({
    mouthOpen: 0,
    rms: 0,
    speechBand: 0,
    mode: "idle",
  });
  const [blendshapeSnapshot, setBlendshapeSnapshot] = useState([]);
  const [boneCatalogSnapshot, setBoneCatalogSnapshot] = useState([]);
  const [meshCatalogSnapshot, setMeshCatalogSnapshot] = useState([]);
  const [manualJawBoneName, setManualJawBoneName] = useState("");
  const [mouthMarkerInfo, setMouthMarkerInfo] = useState({
    source: "none",
    name: "",
  });
  const [aiMapState, setAiMapState] = useState(""); // '' | 'loading' | 'ok:N' | 'error'
  const [boneOverrides, setBoneOverrides] = useState({});
  const [boneMapperInfo, setBoneMapperInfo] = useState({
    source: "none",
    resolvedCount: 0,
  });
  // Controls visibility of the bone-override panel for regular users
  const [viewMoved, setViewMoved] = useState(false);

  const mergedLipSyncConfig = useMemo(
    () => ({
      ...DEFAULT_LIP_SYNC_CONFIG,
      ...(lipSyncConfig || {}),
    }),
    [lipSyncConfig],
  );
  // The render loop below lives inside a mount-once effect and reads this
  // via a ref (not the closed-over variable) so changing lip-sync settings
  // mid-session takes effect immediately instead of needing a remount.
  const mergedLipSyncConfigRef = useRef(mergedLipSyncConfig);
  useEffect(() => {
    mergedLipSyncConfigRef.current = mergedLipSyncConfig;
  }, [mergedLipSyncConfig]);

  // Dev tools only visible when ?dev is present in the URL
  const showDevTools = useMemo(() => {
    try {
      return new URLSearchParams(window.location.search).has("dev");
    } catch {
      return false;
    }
  }, []);

  useEffect(() => {
    posePresetRef.current = posePreset;
  }, [posePreset]);

  useEffect(() => {
    onAvatarClipsRef.current = onAvatarClips;
  }, [onAvatarClips]);

  useEffect(() => {
    if (!avatarRef.current) return;
    jawBonesRef.current = resolveJawBones(
      avatarRef.current,
      manualJawBoneName,
      boneMapperRef.current,
    );
  }, [manualJawBoneName]);

  // Bone override: rebuild effective BoneMapper and reapply pose
  useEffect(() => {
    const base = baseBoneMapperRef.current;
    const model = avatarRef.current;
    if (!base || !model) return;

    const effective = base.clone();
    const overrideEntries = Object.entries(boneOverrides);
    if (overrideEntries.length > 0) {
      model.traverse((node) => {
        if (!node?.isBone) return;
        for (const [standard, boneName] of overrideEntries) {
          if (boneName && node.name === boneName) effective.set(standard, node);
        }
      });
    }
    boneMapperRef.current = effective;

    if (animControllerRef.current) {
      animControllerRef.current._boneMapper = effective;
      animControllerRef.current._speakerBones = undefined;
      animControllerRef.current._chestBone = undefined;
      animControllerRef.current._hipsParentCorrection = undefined;
    }

    applyPosePreset(
      model,
      animControllerRef.current,
      idleClipRef.current,
      avatarClipsRef.current,
      posePresetRef.current,
      effective,
      externalClipsRef.current,
    );
  }, [boneOverrides]);

  const { hasSyntheticJaw, jawPlacementMode, startPlacement, adoptJaw } = useSyntheticJaw({
    onJawApi, manualJawBoneName,
    containerRef, sceneRef, cameraRef, avatarRef, boneMapperRef, jawBonesRef, lipSyncControllerRef,
  });
  useAvatarTap(onAvatarTap, { containerRef, avatarRef, cameraRef });

  /* ── Scene initialisation (once) ─────────────────────────────────── */
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    // Renderer
    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(container.clientWidth, container.clientHeight);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.0;
    container.appendChild(renderer.domElement);
    rendererRef.current = renderer;

    // Scene
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x1b1a2e);
    sceneRef.current = scene;

    // Small debug marker used to indicate inferred mouth/jaw location.
    const marker = new THREE.Mesh(
      new THREE.SphereGeometry(0.03, 12, 12),
      new THREE.MeshStandardMaterial({
        color: 0xff9f1c,
        emissive: 0x442200,
        roughness: 0.3,
      }),
    );
    marker.visible = false;
    scene.add(marker);
    mouthMarkerRef.current = marker;

    // Camera
    const camera = new THREE.PerspectiveCamera(
      45,
      container.clientWidth / container.clientHeight,
      0.1,
      100,
    );
    cameraRef.current = camera;

    // Orbit controls
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.05;
    controlsRef.current = controls;
    const view = new StageView(camera, controls, setViewMoved);
    viewRef.current = view;
    view.lock(lockRef.current);

    const { ground, disc } = lightStage(scene);
    const stillness = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    const set = new StageSet(scene);
    set.fit(container.clientWidth / (container.clientHeight || 1));
    setRef.current = set;
    const picture = new StagePicture({ container, camera, controls, view, set, ground, disc, opening: openingRef.current, stillness });
    controls.addEventListener('start', () => { if (shotRef.current.shot) view.aim(picture.closeShot.middle()); });
    captureCoverRef.current = () => captureCover({
      renderer, scene, camera, ground, disc, set, model: avatarRef.current, boneMapper: boneMapperRef.current,
    });
    const mouth = new NarratorMouth();

    // HDR environment map
    new HDRLoader().load(
      "/brown_photostudio_01.hdr",
      (texture) => {
        texture.mapping = THREE.EquirectangularReflectionMapping;
        scene.environment = texture;
      },
      undefined,
      () => {}, // silently ignore if not found
    );

    loaderRef.current = createAvatarLoader();
    const stage = new DialogueStage({
      parent: scene,
      loader: loaderRef.current,
      place: (model, gltf) => applyTransform(model, secondTransformRef.current, Boolean(gltf?.userData?.vrm)),
      onSettled: (url) => {
        secondModelRef.current = stage.model;
        setSecondSettled(url);
        if (stage.actor) onFacesRef.current?.(1, stage.actor.mood.moods);
      },
    });
    stageRef.current = stage;
    vrmaLoaderRef.current = createVRMALoader();

    // The legacy /animation.glb idle used to be fetched here on every mount
    // (0.23 MB). the manifest's idle does the same job and is always
    // part of what the animation library loads, so it went.

    // Animation clips are no longer fetched here all at once — see the
    // pose-driven effect below and utils/animationLibrary.js.

    // Render loop
    const animate = () => {
      if (!isVisibleRef.current) return;
      animFrameRef.current = requestAnimationFrame(animate);
      clockRef.current.update();
      const delta = clockRef.current.getDelta();
      if (stageHeld()) return;
      // Real audio position, if a scene has real sentence timing — see
      // AnimationController.setNarrationTimeline. Harmless when it doesn't:
      // that plan stays null and this call is a no-op.
      animControllerRef.current?.setNarrationTime(audioCurrentTimeRef.current);
      // Through the actor, which also turns a listener's head after the clips.
      if (actorRef.current) actorRef.current.update(delta);
      else animControllerRef.current?.update(delta);

      // The second character: its turn, its mouth from the same voice while it
      // speaks, the first one's head toward it, and the ring under the speaker.
      const secondOn = Boolean(stageRef.current?.actor);
      const secondSpeaks = secondOn && focusRef.current === 1;
      const spoken = readMouth({
        mouth: speechMouth,
        audio: audioElRefLocal.current?.current,
        analyser: analyserRefLocal.current?.current,
        cues: visemeTimelineRef.current,
        bySound: mergedLipSyncConfigRef.current.visemeMode === "timeline",
        browserVoice: browserVoiceRef.current,
        time: audioCurrentTimeRef.current,
      });
      showSound(containerRef.current, secondSpeaks ? 1 : 0, spoken);
      stageRef.current?.frame({
        delta,
        primary: actorRef.current,
        focus: secondOn ? focusRef.current : null,
        mouth: secondSpeaks && spoken ? spoken : SHUT,
        still: stillness || motionRef.current.calm,
      });

      // ── Lip sync: voice-band aware analysis + viseme mapping ──
      const lipSync = lipSyncControllerRef.current;
      const jawBones = jawBonesRef.current;
      mouth.frame({
        delta,
        actor: actorRef.current,
        lipSync,
        jawBones,
        hasArkitVisemes: avatarRef.current?.userData.__hasArkitVisemes ?? false,
        analyser: analyserRefLocal.current?.current,
        config: mergedLipSyncConfigRef.current,
        secondSpeaks,
        spoken,
        audioUrl: narrationAudioUrlRef.current,
        speaking: isSpeakingRef.current,
        time: audioCurrentTimeRef.current,
      });

      const now = performance.now();
      if (now - lastDebugCommitAtRef.current >= 220) {
        lastDebugCommitAtRef.current = now;
        updateMouthDebugMarker(
          mouthMarkerRef.current,
          jawBones,
          lipSync?._morphTargets || [],
          mouthMarkerInfoRef,
          isPseudoJawRig(jawBones),
          mergedLipSyncConfigRef.current.showBlendshapeDebug,
        );
        setDebugSnapshot(mouth.seen);
        if (lipSync) {
          setBlendshapeSnapshot(lipSync.getAll());
        }
        setMouthMarkerInfo(mouthMarkerInfoRef.current);
      }

      controls.update();
      view.update();
      picture.compose(delta, {
        opening: openingRef.current,
        headroom: headroomRef.current,
        footroom: footroomRef.current,
        calm: motionRef.current.calm,
        framing: shotRef.current,
        first: actorRef.current,
        model: avatarRef.current,
        second: stageRef.current,
      });
      // For the tests: the feeling on each face.
      const feeling = actorRef.current ? [actorRef.current, stageRef.current?.actor].map((a) => a?.mood.shown || '').join() : '';
      if (container.dataset.face !== feeling) container.dataset.face = feeling;
      renderer.render(scene, camera);
    };
    animate();

    // Responsive resize
    const resizeObserver = new ResizeObserver(() => {
      const w = container.clientWidth;
      const h = container.clientHeight;
      camera.aspect = w / h;
      set.fit(w / h);
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    });
    resizeObserver.observe(container);

    // Pause render loop while off-screen to reduce CPU/GPU pressure.
    const intersectionObserver = new IntersectionObserver(
      ([entry]) => {
        const wasVisible = isVisibleRef.current;
        isVisibleRef.current = entry.isIntersecting;
        if (!wasVisible && entry.isIntersecting) {
          clockRef.current.update(); // reset accumulated time before resuming
          animate();
        }
      },
      { threshold: 0.01 },
    );
    intersectionObserver.observe(container);

    setRenderCtx({ renderer, camera });

    return () => {
      cancelAnimationFrame(animFrameRef.current);
      resizeObserver.disconnect();
      intersectionObserver.disconnect();
      controls.dispose();
      actorRef.current?.dispose();
      actorRef.current = null;
      animControllerRef.current = null;
      lipSyncControllerRef.current = null;
      mouthMarkerRef.current?.geometry?.dispose?.();
      mouthMarkerRef.current?.material?.dispose?.();
      mouthMarkerRef.current = null;
      stageRef.current?.dispose();
      stageRef.current = null;
      setRef.current?.dispose();
      setRef.current = null;
      secondModelRef.current = null;
      renderer.dispose();
      if (container.contains(renderer.domElement)) {
        container.removeChild(renderer.domElement);
      }
      setRenderCtx(null);
    };
  }, [speechMouth]);

  /* ── The second character, in a dialogue ──────────────────────────── */
  const secondPose = second?.posePreset || 'idle';
  const secondFace = lineFaces?.[1] || faceOf(second);
  const secondTransform = useMemo(() => (twoOnStage ? stagedTransform(second) : null), [twoOnStage, second]);
  useEffect(() => {
    secondTransformRef.current = secondTransform;
    const stage = stageRef.current;
    if (!stage) return;
    stage.setSecond(secondUrl ? { modelUrl: secondUrl, posePreset: calm ? calmPreset(secondPose) : secondPose, face: secondFace } : null, {
      motion: { pace, calm },
    });
    if (!secondUrl) secondModelRef.current = null;
  // pace and calm reach a loaded actor through setMotion above, and the face
  // through the effect below: put here, each line would start the pose again.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [secondUrl, secondPose, secondTransform]);
  useEffect(() => { stageRef.current?.feel(secondFace); }, [secondFace]);
  // The second character's words, for its gestures, while it has the floor.
  useEffect(() => {
    stageRef.current?.setLine(listening ? lineText : '');
  }, [listening, lineText, secondSettled]);

  /* ── Avatar loading (when URL changes) ───────────────────────────── */
  useEffect(() => {
    // When avatarUrl is cleared, actively remove the old model from the scene
    // so no "ghost" avatar remains visible from the previous session/scene.
    if (!avatarUrl) {
      if (avatarRef.current && sceneRef.current) {
        sceneRef.current.remove(avatarRef.current);
        disposeObject3D(avatarRef.current);
        actorRef.current?.dispose();
        actorRef.current = null;
        animControllerRef.current = null;
        lipSyncControllerRef.current = null;
        avatarRef.current = null;
        vrmRef.current = null;
        avatarClipsRef.current = [];
        onAvatarClipsRef.current?.([]);
      }
      return;
    }
    if (!sceneRef.current || !loaderRef.current) return;
    const modelUrl = typeof avatarUrl === 'string' ? avatarUrl.trim() : '';
    const loadId = ++activeAvatarLoadIdRef.current;
    let cancelled = false;

    if (!modelUrl) {
      Promise.resolve().then(() => {
        setAvatarLoadError("Avatar URL is empty or invalid.");
      });
      return;
    }

    // Remove old avatar
    if (avatarRef.current) {
      sceneRef.current.remove(avatarRef.current);
      actorRef.current?.dispose();
      actorRef.current = null;
      animControllerRef.current = null;
      lipSyncControllerRef.current = null;
      avatarRef.current = null;
      vrmRef.current = null;
      avatarClipsRef.current = [];
      onAvatarClipsRef.current?.([]);
      jawBonesRef.current = [];
      boneMapperRef.current = null;
      baseBoneMapperRef.current = null;
      if (skeletonHelperRef.current) {
        sceneRef.current.remove(skeletonHelperRef.current);
        skeletonHelperRef.current = null;
      }
      mouthMarkerInfoRef.current = { source: "none", name: "" };
      // mouthMarkerInfo (state, for the debug-panel text) intentionally
      // mirrors the ref above (read synchronously by the render loop) —
      // resetting both together when the avatar changes is correct here.
      setMouthMarkerInfo({ source: "none", name: "" });
      if (mouthMarkerRef.current) {
        mouthMarkerRef.current.visible = false;
      }
    }

    setAvatarLoading(true);
    setAvatarProgress(null);
    const avatarLoader = loaderRef.current;
    if (!avatarLoader) {
      setAvatarLoadError("Avatar loader is not ready yet.");
      setAvatarLoading(false);
      setSettledAvatarUrl(avatarUrl);
      return;
    }

    avatarLoader.load(
      modelUrl,
      (gltf) => {
        if (cancelled || loadId !== activeAvatarLoadIdRef.current) {
          disposeObject3D(gltf.scene);
          return;
        }

        const model = gltf.scene;
        setAvatarLoadError("");
        setAvatarLoading(false);
        setSettledAvatarUrl(avatarUrl);

        const maxAniso = rendererRef.current?.capabilities.getMaxAnisotropy() || 1;
        model.traverse((node) => {
          if (node.isMesh) {
            node.castShadow = true;
            node.receiveShadow = true;
            const mats = Array.isArray(node.material) ? node.material : [node.material];
            for (const mat of mats) {
              if (!mat) continue;
              for (const key of ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'emissiveMap', 'aoMap']) {
                if (mat[key]) mat[key].anisotropy = maxAniso;
              }
            }
          }
        });

        // Apply current transform
        // Everything here is read as it is now, not as it was when the download
        // began: a pose chosen meanwhile was lost, and the menu still showed it.
        applyTransform(model, transformRef.current, !!gltf.userData.vrm);

        sceneRef.current.add(model);
        avatarRef.current = model;

        // The model's own embedded clips come first in avatarClips, then the
        // extra pre-loaded ones it lacks; the idle is the first model's, kept.
        if (!idleClipRef.current && gltf.animations?.length) {
          idleClipRef.current = gltf.animations[0];
        }
        const motion = motionRef.current;
        // Bone map (VRM → Mixamo → CC3 → generic), mouth (with a synthetic
        // jaw for a face that has none) and the animation controller.
        actorRef.current?.dispose();
        const actor = new AvatarActor(gltf, {
          model,
          motion,
          extraClips: extraClipsRef.current,
          idleClip: idleClipRef.current,
          externalClips: externalClipsRef.current,
          beforeController: captureRestPoseSnapshot,
        });
        actorRef.current = actor;
        const boneMapper = actor.boneMapper;
        boneMapperRef.current = boneMapper;
        const lipSyncController = actor.lipSync;
        lipSyncControllerRef.current = lipSyncController;

        // One shape per sound (Avaturn T2, Ready Player Me), told to the speech panel.
        const allMorphNames = new Set(lipSyncController.getAll().map((t) => t.name));
        const hasArkitVisemes = allMorphNames.has('viseme_aa');
        avatarRef.current.userData.__hasArkitVisemes = hasArkitVisemes;

        // The jaw bone made for a face with no mouth of its own, if this is one.
        adoptJaw(actor.syntheticJaw);

        const jawBones = resolveJawBones(model, manualJawBoneName, boneMapper);

        // Tell the editor what this face can do with a viseme timeline, so the
        // speech panel stops promising precision the model cannot show.
        onLipsyncCapabilityRef.current?.(lipsyncCapability({
          hasArkitVisemes,
          mouthMorphCount: lipSyncController._mouthTargetCount,
          hasJaw: jawBones.length > 0 || Boolean(actor.syntheticJaw),
        }));

        const boneNames = [];
        const meshNames = [];
        model.traverse((node) => {
          if (node?.isBone) {
            const name = String(node.name || "").trim();
            if (name) boneNames.push(name);
          }
          if (node?.isMesh) {
            const name = String(node.name || "").trim();
            if (name) meshNames.push(name);
          }
        });
        setBoneCatalogSnapshot(boneNames);
        setMeshCatalogSnapshot(meshNames);
        setBoneMapperInfo({
          source: boneMapper.source,
          resolvedCount: boneMapper.resolvedCount,
        });
        baseBoneMapperRef.current = boneMapper;

        // Skeleton wireframe in dev mode
        if (showDevTools) {
          if (skeletonHelperRef.current) {
            sceneRef.current?.remove(skeletonHelperRef.current);
          }
          const helper = new THREE.SkeletonHelper(model);
          sceneRef.current.add(helper);
          skeletonHelperRef.current = helper;
        }

        jawBonesRef.current = jawBones;

        avatarClipsRef.current = actor.avatarClips;
        // Surface the model's own embedded clips (NOT the Mixamo extras merged
        // in below) so the editor can offer them for direct selection. We send
        // { name, index } so the panel selects by index — embedded clips are
        // first in avatarClipsRef, so the index is unambiguous even when several
        // clips share the same name (common in Mixamo exports → "mixamo.com").
        onAvatarClipsRef.current?.(
          (Array.isArray(gltf.animations) ? gltf.animations : [])
            .map((c, index) => ({ name: String(c?.name || "").trim(), index }))
            .filter((c) => c.name && !RIG_POSE_CLIP_PATTERNS.some((re) => re.test(c.name))),
        );
        const animController = actor.controller;
        animControllerRef.current = animController;

        // Store VRM instance (null for non-VRM GLB models like Avaturn)
        vrmRef.current = actor.vrm;

        actor.feel(faceRef.current);
        actor.apply(posePresetRef.current);
        onFacesRef.current?.(0, actor.mood.moods);
        animController.setNarrationText(saidRef.current.speechText);
        animController.setNarrationTimeline(saidRef.current.sentenceTimeline);

        // Apply any .vrma animation that was set before this avatar finished loading
        if (vrmRef.current && vrmaUrlRef.current && vrmaLoaderRef.current) {
          loadVRMAAnimation(
            vrmaUrlRef.current,
            vrmRef.current,
            animController,
            vrmaLoaderRef.current,
          );
        }

        // AI bone enhancement — fires asynchronously for 'generic' skeletons that
        // resolved too few bones. Animation already plays with the sync mapping;
        // the AI response upgrades it in-place when it arrives.
        if (boneMapper.source === "generic" && boneMapper.resolvedCount < 14) {
          const allBones = [];
          model.traverse((n) => {
            if (n?.isBone && n.name) allBones.push(n);
          });
          BoneMapper.enhanceWithAI(boneMapper, allBones, mapBonesApi)
            .then(() => {
              // Only apply if this avatar is still the active one
              if (cancelled || loadId !== activeAvatarLoadIdRef.current) return;
              boneMapperRef.current = boneMapper;
              baseBoneMapperRef.current = boneMapper;
              if (animControllerRef.current) {
                animControllerRef.current._boneMapper = boneMapper;
                animControllerRef.current._boneNameSet = null; // force rebuild
                animControllerRef.current._boneByName = null;
                animControllerRef.current._speakerBones = undefined;
                animControllerRef.current._chestBone = undefined;
                animControllerRef.current._hipsParentCorrection = undefined;
              }
              setBoneMapperInfo({
                source: boneMapper.source,
                resolvedCount: boneMapper.resolvedCount,
              });
              applyPosePreset(
                model,
                animControllerRef.current,
                idleClipRef.current,
                avatarClipsRef.current,
                posePresetRef.current,
                boneMapper,
                externalClipsRef.current,
              );
            })
            .catch(() => {});
        }
      },
      (event) => {
        if (cancelled || loadId !== activeAvatarLoadIdRef.current) return;
        // Content-Length is not guaranteed — without it there is a count of
        // bytes but nothing to divide by, so say nothing rather than invent a
        // percentage.
        const total = Number(event?.total) || 0;
        const loaded = Number(event?.loaded) || 0;
        setAvatarProgress(total > 0 ? Math.min(100, Math.round((loaded / total) * 100)) : null);
      },
      (err) => {
        if (cancelled || loadId !== activeAvatarLoadIdRef.current) {
          return;
        }
        console.error("Avatar loader error:", err);
        const details =
          err?.message || err?.target?.statusText || "Unknown load error";
        setAvatarLoadError(`Failed to load avatar model from URL: ${details}`);
        setAvatarLoading(false);
        setSettledAvatarUrl(avatarUrl);
      },
    );

    return () => {
      cancelled = true;
    };
  }, [avatarUrl]); // eslint-disable-line react-hooks/exhaustive-deps

  /* ── Transform updates (live sliders) ────────────────────────────── */
  useEffect(() => {
    transformRef.current = transform;
    if (!avatarRef.current || !transform) return;
    const isVRM = !!vrmRef.current;
    applyTransform(avatarRef.current, transform, isVRM);
  }, [transform]);

  // After the effect that builds the scene, so that there is one to put it in.
  useEffect(() => {
    setRef.current?.set(place, props || []);
    if (containerRef.current) containerRef.current.dataset.place = place;
  }, [place, props]);

  // The body below is moved without the actor, so the face has to be told: it
  // kept the first pose's feeling, and a scene of the same character after a
  // sad one was still sad.
  useEffect(() => {
    faceRef.current = face;
    actorRef.current?.feel(face, posePreset);
  }, [face, posePreset]);

  useEffect(() => {
    if (!avatarRef.current) return;
    applyPosePreset(
      avatarRef.current,
      animControllerRef.current,
      idleClipRef.current,
      avatarClipsRef.current,
      posePreset,
      boneMapperRef.current,
      externalClipsRef.current,
    );
    // Switching pose can reset the model's position/rotation (e.g. leaving
    // walk_circle snaps back to its orbit center) — re-apply the configured
    // transform afterwards so scene transitions land on the right spot.
    if (transformRef.current) {
      applyTransform(avatarRef.current, transformRef.current, !!vrmRef.current);
    }
  }, [posePreset]);

  // ── Animation clips, fetched for the pose in use ────────────────
  // Only the clips this pose needs (plus idle, the universal fallback) come
  // down, through a cache shared with the story viewer's preloading and the AR
  // views. Each file is registered once. The pose is re-applied only when a
  // newly arrived clip changes what would actually play — a clip for some other
  // pose, or one the current pose already had, must not restart it.
  const registeredClipFilesRef = useRef(new Set());
  useEffect(() => {
    let active = true;
    loadClipsForPresets([posePreset]).then((loaded) => {
      if (!active) return;
      const fresh = loaded.filter(({ entry }) => !registeredClipFilesRef.current.has(entry.file));
      if (!fresh.length) return;
      fresh.forEach(({ entry }) => registeredClipFilesRef.current.add(entry.file));

      const current = posePresetRef.current;
      const playing = () => pickAnimationClip(
        current, idleClipRef.current, avatarClipsRef.current, externalClipsRef.current,
      );
      const before = playing();

      presetMapFrom(fresh, externalClipsRef.current);
      const clips = fresh.map(({ clip }) => clip);
      // Available to the next avatar that loads, too.
      extraClipsRef.current = [
        ...extraClipsRef.current,
        ...clips.filter((c) => !extraClipsRef.current.some((e) => e.name === c.name)),
      ];

      if (!avatarRef.current || !animControllerRef.current) return;
      animControllerRef.current.addClips(clips);
      avatarClipsRef.current = [
        ...avatarClipsRef.current,
        ...clips.filter((c) => !avatarClipsRef.current.some((a) => a.name === c.name)),
      ];
      if (ANIMATED_PRESETS.includes(String(current).toLowerCase()) && playing() !== before) {
        applyPosePreset(
          avatarRef.current,
          animControllerRef.current,
          idleClipRef.current,
          avatarClipsRef.current,
          current,
          boneMapperRef.current,
          externalClipsRef.current,
        );
        if (transformRef.current) {
          applyTransform(avatarRef.current, transformRef.current, !!vrmRef.current);
        }
      }
    });
    return () => { active = false; };
  }, [posePreset]);

  // ── Narration text (drives the speaker gesture layer's sentence-by-sentence
  // accents — see AnimationController.setNarrationText) ───────────────────
  useEffect(() => {
    saidRef.current.speechText = speechText;
    animControllerRef.current?.setNarrationText(speechText);
  }, [speechText]);

  // ── Real narration timing, when a scene has it — takes priority over the
  // word-count estimate above (see AnimationController.setNarrationTimeline).
  useEffect(() => {
    saidRef.current.sentenceTimeline = sentenceTimeline;
    animControllerRef.current?.setNarrationTimeline(sentenceTimeline);
  }, [sentenceTimeline]);

  const handleAiMapBones = async () => {
    const model = avatarRef.current;
    const mapper = boneMapperRef.current;
    if (!model || !mapper) return;

    setAiMapState("loading");
    const allBones = [];
    model.traverse((n) => {
      if (n?.isBone && n.name) allBones.push(n);
    });

    try {
      const boneNames = allBones.map((b) => b.name);
      const aiMapping = await mapBonesApi(boneNames);

      const byName = Object.fromEntries(allBones.map((b) => [b.name, b]));
      let added = 0;
      for (const [standard, boneName] of Object.entries(aiMapping)) {
        if (byName[boneName]) {
          mapper.set(standard, byName[boneName]);
          added++;
        }
      }
      mapper.source = "ai";

      boneMapperRef.current = mapper;
      baseBoneMapperRef.current = mapper;
      if (animControllerRef.current) {
        animControllerRef.current._boneMapper = mapper;
        animControllerRef.current._boneNameSet = null;
        animControllerRef.current._boneByName = null;
        animControllerRef.current._speakerBones = undefined;
        animControllerRef.current._chestBone = undefined;
        animControllerRef.current._hipsParentCorrection = undefined;
      }
      setBoneMapperInfo({
        source: mapper.source,
        resolvedCount: mapper.resolvedCount,
      });
      applyPosePreset(
        model,
        animControllerRef.current,
        idleClipRef.current,
        avatarClipsRef.current,
        posePresetRef.current,
        mapper,
        externalClipsRef.current,
      );
      setAiMapState(`ok:${added}`);
      window.setTimeout(() => setAiMapState(""), 3000);
    } catch {
      setAiMapState("error");
      window.setTimeout(() => setAiMapState(""), 3000);
    }
  };

  return (
    <div
      ref={containerRef}
      // Readable from outside the canvas (e2e, the fps page): how many
      // characters stand on stage and who has the floor.
      data-characters={secondUrl && secondSettled === secondUrl && stageRef.current?.model ? 2 : 1}
      data-focus={focus ?? ''}
      className="relative flex-1 w-full h-full overflow-hidden"
      style={{ touchAction: "none", cursor: jawPlacementMode ? "crosshair" : undefined }}
    >
      {jawPlacementMode && (
        <div className="absolute inset-x-0 top-0 z-30 flex justify-center pointer-events-none">
          <div className="mt-4 rounded-lg bg-cyan-900/90 border border-cyan-400 px-6 py-3 text-sm text-cyan-100 shadow-lg animate-pulse">
            Clique na boca do avatar para posicionar a mandíbula
          </div>
        </div>
      )}
      {avatarLoading && !opening && (
        <LoadingNotice progress={avatarProgress} />
      )}
      {avatarLoadError && (
        <LoadErrorNotice error={avatarLoadError} />
      )}
      {renderCtx && textDisplayMode === "bubble" && (
        <SpeechBubble
          text={lineText}
          avatarRef={listening && secondSettled === secondUrl ? secondModelRef : avatarRef}
          camera={renderCtx.camera}
          renderer={renderCtx.renderer}
          headroom={headroom}
          {...(shot ? CLOSE_BUBBLE : null)}
        />
      )}
      {textDisplayMode === "subtitle" && lineText && (
        // ar-dark: pins this caption to always-dark styling, matching the (also
        // theme-independent) 3D viewport behind it — see index.css's ar-dark rules.
        <div className="ar-dark absolute bottom-6 left-1/2 -translate-x-1/2 z-10 pointer-events-none px-4 w-full max-w-2xl"
          style={footroom ? { bottom: footroom + 8 } : undefined}>
          {/* Height is capped and scrolls: the caption only had a width limit,
              so a long narration grew until it covered the viewport and hid the
              narrator it was captioning. */}
          <div data-testid="narration-caption" className="bg-black/70 backdrop-blur-sm text-white text-base text-center font-medium leading-snug rounded-lg px-5 py-2.5 shadow-xl wrap-break-word max-h-[35vh] overflow-y-auto pointer-events-auto">
            {lineText}
          </div>
        </div>
      )}
      {showDevTools && (
        <RigPanel
          {...{
            debugSnapshot, mouthMarkerInfo, boneMapperInfo, boneMapperRef,
            boneCatalogSnapshot, meshCatalogSnapshot, blendshapeSnapshot,
            boneOverrides, setBoneOverrides, manualJawBoneName, setManualJawBoneName,
            aiMapState, hasSyntheticJaw, jawPlacementMode,
          }}
          onAiMapBones={handleAiMapBones}
          onPlaceJaw={startPlacement}
        />
      )}
      {resettable && viewMoved && !lockView && (
        // A tap on the player's stage is "next scene". There it goes where the
        // words are not: by the feet, or under the scene marks over a caption.
        <button type="button" onClick={(e) => { e.stopPropagation(); viewRef.current?.home(); }}
          style={!headroom ? undefined : textDisplayMode === 'subtitle' ? { top: headroom + 12 } : { top: 'auto', bottom: footroom + 12 }}
          className="absolute left-3 top-3 z-20 flex min-h-10 items-center gap-2 rounded-md border border-gray-500 bg-gray-900/90 px-3 text-sm text-gray-100 hover:bg-gray-800">
          <Icon name="refresh" className="h-4 w-4" /> {t('canvasResetView')}
        </button>
      )}
      {mergedLipSyncConfig.showBlendshapeDebug && (
        <BlendshapePanel blendshapeSnapshot={blendshapeSnapshot} />
      )}
    </div>
  );
}
