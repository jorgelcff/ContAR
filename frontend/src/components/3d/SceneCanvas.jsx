import { stageHeld } from '../../utils/stagePause';
import React, { useImperativeHandle, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { pickMouthSource } from '../../utils/lipsyncSources';
import { createSpeechMouth, readMouth, showSound, SHUT } from '../../utils/speechMouth';
import { createNarrationMouth } from '../../utils/narrationMouth';
import { lipsyncCapability } from '../../utils/lipsyncCapability';
import { useTranslation } from 'react-i18next';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { HDRLoader } from 'three/examples/jsm/loaders/HDRLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { CloseShot } from './CloseShot';
import { fitAcross, frameAsking, framePlaying } from '../../utils/stageFraming';
import { capTexturesPlugin } from '../../utils/capTextures';
import { VRMLoaderPlugin } from '@pixiv/three-vrm';
import { VRMAnimationLoaderPlugin, createVRMAnimationClip } from '@pixiv/three-vrm-animation';
import SpeechBubble from './SpeechBubble';
import { AvatarActor } from './AvatarActor';
import { faceOf } from '../../utils/faceMood';
import { StageSet } from './StageSet';
import { DialogueStage } from './DialogueStage';
import { stagedTransform } from '../../utils/dialogue';
import { calmPreset } from '../../utils/viewerPrefs';
import { BoneMapper, STANDARD_BONES } from '../../utils/BoneMapper';
import { applyPosePreset, captureRestPoseSnapshot, pickAnimationClip, ANIMATED_PRESETS } from '../../utils/posePresets';
import { loadClipsForPresets, presetMapFrom } from '../../utils/animationLibrary';
import { repositionSyntheticJaw, createJawDebugVisuals, SYNTHETIC_JAW_NAME } from '../../utils/syntheticJaw';
import { mapBones as mapBonesApi } from '../../api/sceneApi';
import { marginFor, rectOf, withinReach } from '../../utils/avatarHit';

// Enable Three.js's resource cache once, at module load — so reloading the
// same GLB/HDR skips a round-trip. This is global THREE state, not component
// state, so it belongs here rather than reassigned on every render.
THREE.Cache.enabled = true;

const BONE_LABELS = {
  hips: 'Quadril', spine: 'Coluna', chest: 'Tórax', upperChest: 'Tórax superior',
  neck: 'Pescoço', head: 'Cabeça', jaw: 'Mandíbula',
  leftShoulder: 'Ombro esq.', leftUpperArm: 'Braço esq.', leftLowerArm: 'Antebraço esq.', leftHand: 'Mão esq.',
  rightShoulder: 'Ombro dir.', rightUpperArm: 'Braço dir.', rightLowerArm: 'Antebraço dir.', rightHand: 'Mão dir.',
  leftUpperLeg: 'Coxa esq.', leftLowerLeg: 'Perna esq.', leftFoot: 'Pé esq.',
  rightUpperLeg: 'Coxa dir.', rightLowerLeg: 'Perna dir.', rightFoot: 'Pé dir.',
};

const DEFAULT_LIP_SYNC_CONFIG = {
  amplitudeMultiplier: 18,
  // Global ceiling on how wide the mouth opens (0–1). 1.0 = full ARKit gape
  // (looked exaggerated on TTS); ~0.7 keeps speech natural without going slack.
  mouthOpenScale: 0.7,
  noiseGate: 0.008,
  adaptiveNoiseGate: true,
  noiseFloorMultiplier: 2.2,
  noiseFloorRiseSpeed: 1.8,
  noiseFloorFallSpeed: 0.8,
  fullBandMix: 0.35,
  speechBandMix: 0.65,
  enableBandEnergy: true,
  visemeMode: 'heuristic',
  timelineMouthWeight: 0.72,
  timelineSpeechWeight: 0.28,
  enableJawFallback: true,
  jawFallbackStrength: 0.7,
  jawAttackSpeed: 22,
  jawReleaseSpeed: 12,
  jawMaxDeltaPerSecond: 4,
  enableJawMicroJitter: true,
  jawMicroJitterAmount: 0.045,
  jawMicroJitterSpeed: 7.5,
  showBlendshapeDebug: false,
};



const MOUTH_OPEN_PATTERNS = [
  /jaw.*open/i,
  /mouth.*open/i,
  /^jawopen$/i,
  /^mouthopen$/i,
  /viseme.*(aa|ah|ao|oh|o)/i,
];

const MOUTH_FALLBACK_PATTERNS = [/jaw/i, /mouth/i, /lip/i, /viseme/i];

// Embedded clips that are clearly rig poses — per-hand finger poses
// (pinch_L, point_R, allGrip_L…) and eye/face micro-anims (idle_eyes, blink…) —
// rather than full-body animations. Hidden from the "model animations" list,
// which is meant for body animations the user can play on their own.
const RIG_POSE_CLIP_PATTERNS = [
  /_[lr]$/i,
  /grip|pinch|point|thumb|index|finger|fist|knuckle|palm|mrp|allopen|allgrip/i,
  /eye|blink|wink|brow|jaw|viseme|mouth|tongue|teeth|phoneme/i,
];

const JAW_BONE_PATTERNS = [
  /jaw/i,
  /lower.?jaw/i,
  /jaw.?bone/i,
  /jaw.?joint/i,
  /jaw.?jnt/i,
  /mandible/i,
  /chin.?joint/i,
  /chin/i,
  /mixamorigjaw/i,
  /cc_base_jawroot/i,
  /head_jaw/i,
  /^__synthetic_jaw$/,
];

const VISEME_PATTERNS = {
  aa: [/viseme.*aa/i, /viseme.*ah/i, /mouthopen/i, /jawopen/i],
  oh: [/viseme.*oh/i, /viseme.*o/i, /mouthfunnel/i, /mouthpucker/i],
  ee: [/viseme.*ee/i, /viseme.*ih/i, /mouthsmile/i, /mouthstretch/i],
  fv: [/viseme.*ff/i, /viseme.*fv/i, /mouthrolllower/i],
  mbp: [/viseme.*pp/i, /viseme.*bb/i, /viseme.*mm/i, /mouthclose/i],
};

const NO_RIG_SAFE_PRESET = {
  amplitudeMultiplier: 10,
  noiseGate: 0.03,
  jawFallbackStrength: 0.14,
  jawAttackSpeed: 18,
  jawReleaseSpeed: 10,
  jawMaxDeltaPerSecond: 2.6,
  jawMicroJitterAmount: 0.02,
};

function normalizeAvatarUrl(url) {
  if (typeof url !== 'string') return '';

  const value = url.trim();
  if (!value) return '';

  // Keep already encoded HTTP(S) URLs untouched to avoid double-encoding.
  if (/^https?:\/\//i.test(value)) {
    return value;
  }

  // Data URLs may be returned by the SDK depending on export settings.
  if (/^data:/i.test(value)) {
    return value;
  }

  return value;
}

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
const COVER_WIDTH = 480;
const COVER_ASPECT = 8 / 5;
// From the camera to where the characters stand, before anyone turns the view.
const STAGE_DISTANCE = 3.5;
// From closer, 12 cm over the head are a long way on the screen, and what the
// character's box says of a seated head may be outside the picture.
const CLOSE_BUBBLE = { above: 0.02, insideBottom: 0 };

/** Opaque in the middle, gone by the rim (alphaMap reads the green channel). */
function createFloorFade() {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext("2d");
  const fade = ctx.createRadialGradient(128, 128, 0, 128, 128, 128);
  fade.addColorStop(0, "#fff");
  fade.addColorStop(0.3, "#999");
  fade.addColorStop(1, "#000");
  ctx.fillStyle = fade;
  ctx.fillRect(0, 0, 256, 256);
  return new THREE.CanvasTexture(canvas);
}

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
  face = '',
  textDisplayMode = "bubble",
  // Rigging aids (bone-mapping panel and its toggle) are authoring tools —
  // off unless the editor asks for them, so they never surface in the public
  // viewer or in AR.
  showRigTools = false,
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
  const lipSyncTelemetryRef = useRef({
    mouthOpen: 0,
    rms: 0,
    speechBand: 0,
    mode: "idle",
    analyserReady: false,
    mouthTargetCount: 0,
    jawBoneCount: 0,
  });
  const lastDebugCommitAtRef = useRef(0);
  const jawSmoothedOpenRef = useRef(0);
  const adaptiveNoiseFloorRef = useRef(0.005);
  const syntheticJawRef = useRef(null);
  // Mirrors syntheticJawRef.current for the JSX below — refs can't be read
  // during render (React has no way to know to re-render when one changes),
  // so this state is what the "jaw placement" button's visibility reacts to.
  const [hasSyntheticJaw, setHasSyntheticJaw] = useState(false);
  const jawDebugVisualsRef = useRef(null);
  const jawGuideTimerRef = useRef(null);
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
  useEffect(() => { shotRef.current = { shot, words: { bubble: 'bubble', subtitle: 'caption' }[textDisplayMode] || '' }; }, [shot, textDisplayMode]);
  const footroomRef = useRef(footroom);
  useEffect(() => { footroomRef.current = footroom; }, [footroom]);
  const [jawPlacementMode, setJawPlacementMode] = useState(false);
  const [jawOffset, setJawOffset] = useState({ x: 0, y: 0, z: 0 });
  const [jawRadius, setJawRadius] = useState(0.05);
  const [jawBaseWorldPos, setJawBaseWorldPos] = useState(null);
  const jawJitterPhaseRef = useRef(0);
  const onFacesRef = useRef(onFaces);
  useEffect(() => { onFacesRef.current = onFaces; }, [onFaces]);
  const onLipsyncCapabilityRef = useRef(onLipsyncCapability);
  useEffect(() => {
    onLipsyncCapabilityRef.current = onLipsyncCapability;
  }, [onLipsyncCapability]);
  const onJawApiRef = useRef(onJawApi);
  useEffect(() => {
    onJawApiRef.current = onJawApi;
  }, [onJawApi]);
  // Reusable typed array for analyser reads (allocated once per fftSize)
  const lipSyncDataRef = useRef(null);
  const lipSyncFreqDataRef = useRef(null);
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
  // Whether the analyser has reported any sound for the current audio. On
  // iPhone it never does, and the mouth then follows the decoded file instead.
  const analyserHeardRef = useRef({ url: "", heard: false });
  const narrationMouthRef = useRef(null);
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
  const [blendshapeMeshFilter, setBlendshapeMeshFilter] = useState("all");
  const [mouthMarkerInfo, setMouthMarkerInfo] = useState({
    source: "none",
    name: "",
  });
  const [rigCopyState, setRigCopyState] = useState("");
  const [aiMapState, setAiMapState] = useState(""); // '' | 'loading' | 'ok:N' | 'error'
  const [boneOverrides, setBoneOverrides] = useState({});
  const [boneMapperInfo, setBoneMapperInfo] = useState({
    source: "none",
    resolvedCount: 0,
  });
  // Controls visibility of the bone-override panel for regular users
  const [showBoneMapperPanel, setShowBoneMapperPanel] = useState(false);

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

  // The jaw guide (a dot and a yellow wireframe) used to sit on the face of
  // every avatar without a mouth of its own, for everyone, all the time. It is
  // an aid for placing the jaw: it shows for a moment after each adjustment.
  const rebuildJawGuide = useCallback((jawBone, radius, show = false) => {
    clearTimeout(jawGuideTimerRef.current);
    jawDebugVisualsRef.current?.dispose();
    const guide = createJawDebugVisuals(sceneRef.current, jawBone, radius);
    const setVisible = (visible) => {
      guide.marker.visible = visible;
      guide.radiusSphere.visible = visible;
    };
    setVisible(show);
    if (show) jawGuideTimerRef.current = setTimeout(() => setVisible(false), 3000);
    jawDebugVisualsRef.current = guide;
  }, []);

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
    camera.position.set(0, 1.6, 3.5);
    cameraRef.current = camera;

    // Orbit controls
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(0, 1, 0);
    controls.enableDamping = true;
    controls.dampingFactor = 0.05;
    controls.minDistance = 0.5;
    controls.maxDistance = 20;
    controlsRef.current = controls;

    // Lights
    const hemi = new THREE.HemisphereLight(0xffeeb1, 0x080820, 1);
    scene.add(hemi);

    const dir = new THREE.DirectionalLight(0xffffff, 1.5);
    dir.position.set(5, 10, 5);
    dir.castShadow = true;
    dir.shadow.mapSize.set(2048, 2048);
    dir.shadow.camera.near = 0.1;
    dir.shadow.camera.far = 50;
    dir.shadow.camera.left = -10;
    dir.shadow.camera.right = 10;
    dir.shadow.camera.top = 10;
    dir.shadow.camera.bottom = -10;
    scene.add(dir);

    // The floor fades out before its edge, so there is light under the feet and
    // a shadow on it but no horizon line cutting across the background.
    const ground = new THREE.Mesh(
      new THREE.CircleGeometry(4, 64),
      new THREE.MeshStandardMaterial({
        color: 0x2a2a3e,
        roughness: 0.8,
        transparent: true,
        alphaMap: createFloorFade(),
      }),
    );
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    scene.add(ground);

    const disc = new THREE.Mesh(
      new THREE.CircleGeometry(0.95, 96),
      new THREE.MeshBasicMaterial({ color: 0xc8472b, toneMapped: false }),
    );
    disc.position.set(0, 1.12, -1.2);
    disc.visible = false;
    scene.add(disc);
    // 0 = playing, 1 = title card. Starts already composed when the page opens
    // on the title, and eases from there.
    let openness = openingRef.current ? 1 : 0;
    const stillness = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    // The same for a question: 0 = playing, 1 = framed above its answers.
    let asking = 0;
    let lastFootroom = 0;
    // And for a scene seen from closer: 0 = whole bodies, 1 = close.
    let closeness = 0;
    let closeView = null;
    const closeShot = new CloseShot();
    const set = new StageSet(scene);
    set.fit(container.clientWidth / (container.clientHeight || 1));
    setRef.current = set;
    const composeStage = (delta) => {
      const target = openingRef.current ? 1 : 0;
      openness = stillness || motionRef.current.calm || Math.abs(target - openness) < 0.002
        ? target
        : THREE.MathUtils.damp(openness, target, 5, delta);
      disc.visible = openness > 0;
      set.fade(1 - openness);
      // A place has its own floor, level with this one.
      ground.visible = !set.place || !set.shown;
      const covered = headroomRef.current;
      const foot = footroomRef.current;
      if (foot) lastFootroom = foot;
      const askTarget = foot ? 1 : 0;
      asking = stillness || motionRef.current.calm || Math.abs(askTarget - asking) < 0.002
        ? askTarget
        : THREE.MathUtils.damp(asking, askTarget, 5, delta);
      // The first one's place counts even while it is empty, in the editor.
      const pair = stageRef.current?.model ? [avatarRef.current, stageRef.current.model] : null;
      const wanted = shotRef.current.shot;
      if (!openness && !covered && !asking && !pair && !wanted && !closeness) {
        container.dataset.shot = '';
        if (camera.view?.enabled) camera.clearViewOffset();
        return;
      }
      disc.scale.setScalar(openness);
      const w = container.clientWidth;
      const h = container.clientHeight;
      if (!w || !h) return;
      // Beside the words when there is width for both, above them when not.
      // On a phone the stage also steps back, or the disc would run past both
      // sides of the screen and under the logo.
      const wide = w > h * 1.1;
      const back = wide ? 0 : 0.35 * openness;
      // While playing: the same picture, fitted into what is left below.
      const playing = framePlaying(h, covered);
      const asked = asking ? frameAsking(h, covered, lastFootroom) : playing;
      const top = THREE.MathUtils.lerp(playing.top, asked.top, asking) * (1 - openness);
      const height = THREE.MathUtils.lerp(THREE.MathUtils.lerp(playing.height, asked.height, asking), h, openness);
      const fit = h / height;
      const seen = fit + back;
      const x = (wide ? -0.2 * w * openness : (-back / 2) * w) - ((fit - 1) / 2) * w;
      const y = (wide ? 0 : (0.2 * openness - back / 2) * h) - top * fit;
      // Two characters: back a little more when they do not fit side by side,
      // around the middle of what is free, so the heads stay clear of it.
      const across = pair
        ? fitAcross(
          pair.map((m) => ({ x: m?.position.x ?? 0, z: m?.position.z ?? 0, scale: m?.scale.x ?? 1 })),
          STAGE_DISTANCE * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * (w / h) * seen,
          STAGE_DISTANCE,
        )
        : { back: 1, slide: 0 };
      const extra = 1 + (across.back - 1) * (1 - openness);
      const free = (covered + h - lastFootroom * asking) / 2 / h;
      const plain = {
        x: x - (extra - 1) * 0.5 * w * seen + across.slide * (1 - openness) * 0.5 * w * seen,
        y: y - (extra - 1) * free * h * seen,
        width: w * seen * extra,
        height: h * seen * extra,
      };
      const cut = stillness || motionRef.current.calm;
      const actors = [actorRef.current, stageRef.current?.actor].filter((a) => a?.model);
      const next = closeShot.view({
        ...shotRef.current,
        actors, camera, delta, cut, covered,
        distance: STAGE_DISTANCE, width: w, height: h, foot: lastFootroom * asking, plainWidth: plain.width,
      });
      // Between one character and the next there is nobody to look at: it stays.
      if (next || actors.length) closeView = next || closeView;
      const closeTarget = wanted && closeView && (next || !actors.length) ? 1 : 0;
      closeness = cut || Math.abs(closeTarget - closeness) < 0.002
        ? closeTarget
        : THREE.MathUtils.damp(closeness, closeTarget, 5, delta);
      // For the tests, once it got there.
      container.dataset.shot = closeness === 1 && !openness ? wanted : '';
      const near = closeView ? closeness * (1 - openness) : 0;
      const mix = (k) => (near ? THREE.MathUtils.lerp(plain[k], closeView[k], near) : plain[k]);
      camera.setViewOffset(w, h, mix('x'), mix('y'), mix('width'), mix('height'));
    };

    // Photographs the narrator from the chest up for the story's cover. Drawn
    // and copied in one go, before the browser clears the drawing buffer, and
    // the next frame paints the normal view back.
    const captureCover = () => {
      const model = avatarRef.current;
      const { width, height } = renderer.domElement;
      if (!model || !width || !height) return null;
      const head = new THREE.Vector3();
      const headBone = boneMapperRef.current?.get("head");
      if (headBone) headBone.getWorldPosition(head);
      else {
        const box = new THREE.Box3().setFromObject(model);
        box.getCenter(head);
        head.y = box.max.y - 0.15;
      }
      const cropW = Math.min(width, height * COVER_ASPECT);
      const cropH = cropW / COVER_ASPECT;
      const size = THREE.MathUtils.clamp(model.scale.y || 1, 0.2, 5);
      const coverCamera = new THREE.PerspectiveCamera(30, width / height, 0.05, 50);
      const distance = (0.86 * size * (height / cropH)) / 2 / Math.tan(Math.PI / 12);
      coverCamera.position.set(head.x, head.y - 0.1 * size, head.z + distance);
      const kept = {
        ground: ground.visible,
        disc: disc.visible,
        position: disc.position.clone(),
        scale: disc.scale.x,
        set: set.shown,
      };
      ground.visible = false;
      // A cover is the narrator on the disc, wherever the scene happens.
      set.fade(0);
      disc.visible = true;
      disc.position.set(head.x, head.y + 0.02 * size, head.z - 0.7 * size);
      disc.scale.setScalar(0.42 * size);
      renderer.render(scene, coverCamera);
      const still = document.createElement("canvas");
      still.width = COVER_WIDTH;
      still.height = Math.round(COVER_WIDTH / COVER_ASPECT);
      still.getContext("2d").drawImage(
        renderer.domElement,
        (width - cropW) / 2, (height - cropH) / 2, cropW, cropH,
        0, 0, still.width, still.height,
      );
      ground.visible = kept.ground;
      set.fade(kept.set);
      disc.visible = kept.disc;
      disc.position.copy(kept.position);
      disc.scale.setScalar(kept.scale);
      renderer.render(scene, camera);
      const webp = still.toDataURL("image/webp", 0.82);
      // Older Safari cannot write WebP and hands back a PNG several times the size.
      return webp.startsWith("data:image/webp") ? webp : still.toDataURL("image/jpeg", 0.8);
    };
    captureCoverRef.current = captureCover;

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

    // Shared GLTF + DRACO loader
    const dracoLoader = new DRACOLoader();
    dracoLoader.setDecoderPath(
      "https://www.gstatic.com/draco/versioned/decoders/1.5.6/",
    );
    const gltfLoader = new GLTFLoader();
    gltfLoader.setDRACOLoader(dracoLoader);
    gltfLoader.setMeshoptDecoder(MeshoptDecoder);
    gltfLoader.setCrossOrigin("anonymous");
    loaderRef.current = createAvatarLoader(dracoLoader);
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
      const analyser = analyserRefLocal.current?.current;
      const lipSyncController = lipSyncControllerRef.current;
      const jawBones = jawBonesRef.current;
      const hasMorphs = lipSyncController?.hasTargets;
      const hasArkitVisemes = avatarRef.current?.userData.__hasArkitVisemes ?? false;
      const pseudoJawRig = isPseudoJawRig(jawBones);
      const effectiveConfig = pseudoJawRig
        ? {
            ...mergedLipSyncConfigRef.current,
            ...NO_RIG_SAFE_PRESET,
          }
        : mergedLipSyncConfigRef.current;
      // The first character's mouth stays shut while the second one speaks:
      // the analyser hears the voice whoever's line it is.
      const mouthSource = secondSpeaks ? "none" : pickMouthSource({
        hasAnalyser: Boolean(analyser),
        hasMorphs,
        hasJaw: jawBones.length > 0,
      });
      // Sound by sound (utils/mouthShapes.js), on any face but one whose jaw
      // the author chose or turned off by hand: those stay with the volume.
      const actor = actorRef.current;
      const ownMouth = lipSyncController?.hasMouth && (lipSyncController._mouthTargetCount > 0
        || (effectiveConfig.enableJawFallback && jawBones.every((b) => b === lipSyncController._jawBone)));
      const saying = !secondSpeaks && spoken && effectiveConfig.visemeMode === "timeline" ? spoken : null;

      // Once the voice stops the lips still have to come together, before the
      // branches below, which know nothing of these shapes, take over again.
      const bySound = Boolean(ownMouth && (saying || actor?.mouthOpenBySound));
      // The branches below write over the whole face, and in silence they clear
      // it: the feeling is taken off before them and put back after.
      if (!bySound) actor?.mood.lift();
      if (bySound) {
        actor.say(saying || SHUT, delta);
        lipSyncTelemetryRef.current = {
          mouthOpen: saying?.level ?? 0,
          rms: 0,
          speechBand: 0,
          mode: "sounds",
          analyserReady: Boolean(analyser),
          hasMorphs,
          hasArkitVisemes,
          mouthTargetCount: lipSyncController._mouthTargetCount,
          jawBoneCount: jawBones.length,
        };
      } else if (mouthSource === "analyser") {
        const binCount = analyser.frequencyBinCount;
        if (
          !lipSyncDataRef.current ||
          lipSyncDataRef.current.length !== binCount
        ) {
          lipSyncDataRef.current = new Uint8Array(binCount);
        }
        if (
          !lipSyncFreqDataRef.current ||
          lipSyncFreqDataRef.current.length !== binCount
        ) {
          lipSyncFreqDataRef.current = new Uint8Array(binCount);
        }
        analyser.getByteTimeDomainData(lipSyncDataRef.current);
        analyser.getByteFrequencyData(lipSyncFreqDataRef.current);

        let sum = 0;
        for (let i = 0; i < binCount; i++) {
          const v = (lipSyncDataRef.current[i] - 128) / 128;
          sum += v * v;
        }
        const rms = Math.sqrt(sum / binCount);

        const sampleRate = analyser.context.sampleRate || 48000;
        const hzPerBin = sampleRate / analyser.fftSize;
        const speechBand = averageRange(
          lipSyncFreqDataRef.current,
          hzPerBin,
          300,
          3000,
        );
        const lowBand = averageRange(
          lipSyncFreqDataRef.current,
          hzPerBin,
          200,
          700,
        );
        const midBand = averageRange(
          lipSyncFreqDataRef.current,
          hzPerBin,
          700,
          2400,
        );
        const highBand = averageRange(
          lipSyncFreqDataRef.current,
          hzPerBin,
          2400,
          5000,
        );

        const fullBandSource = rms;
        const speechBandSource = speechBand;
        const weightedEnergy = effectiveConfig.enableBandEnergy
          ? fullBandSource * effectiveConfig.fullBandMix +
            speechBandSource * effectiveConfig.speechBandMix
          : fullBandSource;

        const isLoudFrame = weightedEnergy > adaptiveNoiseFloorRef.current;
        const floorTrackingSpeed = isLoudFrame
          ? effectiveConfig.noiseFloorRiseSpeed
          : effectiveConfig.noiseFloorFallSpeed;
        adaptiveNoiseFloorRef.current = THREE.MathUtils.lerp(
          adaptiveNoiseFloorRef.current,
          weightedEnergy,
          THREE.MathUtils.clamp(floorTrackingSpeed * delta, 0, 1),
        );

        const adaptiveGate = effectiveConfig.adaptiveNoiseGate
          ? Math.max(
              effectiveConfig.noiseGate,
              adaptiveNoiseFloorRef.current *
                effectiveConfig.noiseFloorMultiplier,
            )
          : effectiveConfig.noiseGate;

        const amplified = weightedEnergy * effectiveConfig.amplitudeMultiplier;
        const gated =
          amplified <= adaptiveGate
            ? 0
            : (amplified - adaptiveGate) / Math.max(0.0001, 1 - adaptiveGate);
        const mouthTarget = THREE.MathUtils.clamp(gated, 0, 1);

        const prevOpen = jawSmoothedOpenRef.current;
        const smoothingSpeed =
          mouthTarget > prevOpen
            ? effectiveConfig.jawAttackSpeed
            : effectiveConfig.jawReleaseSpeed;
        const smoothedOpen = THREE.MathUtils.lerp(
          prevOpen,
          mouthTarget,
          THREE.MathUtils.clamp(smoothingSpeed * delta, 0, 1),
        );
        const maxDelta = effectiveConfig.jawMaxDeltaPerSecond * delta;
        jawSmoothedOpenRef.current = THREE.MathUtils.clamp(
          smoothedOpen,
          prevOpen - maxDelta,
          prevOpen + maxDelta,
        );
        let mouthOpen = THREE.MathUtils.clamp(
          jawSmoothedOpenRef.current,
          0,
          1,
        );

        // iPhone (WebKit) can feed this analyser pure silence while the audio
        // plays, so the mouth never moved there. Until the analyser has heard
        // anything for this audio, follow the decoded file's loudness instead.
        const narrationUrl = narrationAudioUrlRef.current;
        if (analyserHeardRef.current.url !== narrationUrl) {
          analyserHeardRef.current = { url: narrationUrl, heard: false };
        }
        if (rms > 0.01) analyserHeardRef.current.heard = true;
        if (narrationUrl && !analyserHeardRef.current.heard) {
          if (!narrationMouthRef.current) narrationMouthRef.current = createNarrationMouth();
          mouthOpen = narrationMouthRef.current.level({
            src: narrationUrl,
            currentSrc: narrationUrl,
            paused: !isSpeakingRef.current,
            ended: false,
            currentTime: audioCurrentTimeRef.current,
          }, null);
        }

        if (hasMorphs) {
          const sumBands = Math.max(0.0001, lowBand + midBand + highBand);
          const vowelOpen = THREE.MathUtils.clamp(
            (lowBand + midBand) / sumBands,
            0,
            1,
          );
          const bright = THREE.MathUtils.clamp(highBand / sumBands, 0, 1);
          const mouthScale = effectiveConfig.mouthOpenScale ?? 1;
          const openScaled = mouthOpen * mouthScale;

          lipSyncController.setGroupValue("aa", openScaled * vowelOpen);
          lipSyncController.setGroupValue(
            "oh",
            openScaled * THREE.MathUtils.clamp(lowBand / sumBands, 0, 1),
          );
          lipSyncController.setGroupValue("ee", openScaled * bright);
          lipSyncController.setGroupValue("fv", openScaled * bright * 0.65);
          lipSyncController.setGroupValue("mbp", (1 - mouthOpen) * 0.2);
        }

        // Visible baseline so the jaw always opens noticeably when audio is
        // playing, regardless of blendshape mapping — scaled by mouthOpenScale.
        if (hasMorphs) {
          lipSyncController.setGroupValue(
            "mouthOpen",
            mouthOpen * 0.45 * (effectiveConfig.mouthOpenScale ?? 1),
          );
        }

        if (
          effectiveConfig.enableJawFallback &&
          !hasMorphs &&
          jawBones.length > 0
        ) {
          jawJitterPhaseRef.current +=
            delta * effectiveConfig.jawMicroJitterSpeed * Math.PI * 2;
          const jawJitter = effectiveConfig.enableJawMicroJitter
            ? Math.sin(jawJitterPhaseRef.current) *
              effectiveConfig.jawMicroJitterAmount *
              mouthOpen
            : 0;
          const jawOpen = THREE.MathUtils.clamp(
            (mouthOpen + jawJitter) * (effectiveConfig.mouthOpenScale ?? 1),
            0,
            1,
          );
          const jawAngleDeg = pseudoJawRig ? 6.5 : 18;
          const jawOpenAngle = THREE.MathUtils.degToRad(
            jawAngleDeg * effectiveConfig.jawFallbackStrength * jawOpen,
          );
          jawBones.forEach((bone, index) => {
            if (!bone?.userData?.__jawRestQuat) return;
            bone.quaternion.copy(bone.userData.__jawRestQuat);
            const factor = pseudoJawRig ? (index === 0 ? 1 : -0.45) : 1;
            bone.rotateX(jawOpenAngle * factor);
          });
        }

        lipSyncTelemetryRef.current = {
          mouthOpen,
          rms,
          speechBand,
          mode: `${effectiveConfig.visemeMode}${
            !hasMorphs && jawBones.length > 0
              ? pseudoJawRig
                ? " (pseudo-safe)"
                : " (jaw)"
              : ""
          }`,
          analyserReady: true,
          hasMorphs,
          hasArkitVisemes,
          mouthTargetCount: lipSyncController?._mouthTargetCount ?? 0,
          jawBoneCount: jawBones.length,
        };
      } else {
        // No active audio — reset mouth morphs
        jawSmoothedOpenRef.current = THREE.MathUtils.lerp(
          jawSmoothedOpenRef.current,
          0,
          THREE.MathUtils.clamp(effectiveConfig.jawReleaseSpeed * delta, 0, 1),
        );

        lipSyncController?.resetAll();

        jawBones.forEach((bone) => {
          if (bone?.userData?.__jawRestQuat) {
            bone.quaternion.copy(bone.userData.__jawRestQuat);
          }
        });

        const hasAnalyser = Boolean(analyser);
        const hasRigTargets = hasMorphs || jawBones.length > 0;
        lipSyncTelemetryRef.current = {
          mouthOpen: 0,
          rms: 0,
          speechBand: 0,
          mode: !hasAnalyser
            ? "no-analyser"
            : !hasRigTargets
              ? "no-rig"
              : "idle",
          analyserReady: hasAnalyser,
          hasMorphs,
          hasArkitVisemes,
          mouthTargetCount: lipSyncController?._mouthTargetCount ?? 0,
          jawBoneCount: jawBones.length,
        };
      }

      if (!bySound) actor?.mood.lay();

      const now = performance.now();
      if (now - lastDebugCommitAtRef.current >= 220) {
        lastDebugCommitAtRef.current = now;
        updateMouthDebugMarker(
          mouthMarkerRef.current,
          jawBones,
          lipSyncController?._morphTargets || [],
          mouthMarkerInfoRef,
          pseudoJawRig,
          mergedLipSyncConfigRef.current.showBlendshapeDebug,
        );
        setDebugSnapshot(lipSyncTelemetryRef.current);
        if (lipSyncController) {
          setBlendshapeSnapshot(lipSyncController.getAll());
        }
        setMouthMarkerInfo(mouthMarkerInfoRef.current);
      }

      controls.update();
      composeStage(delta);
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
  const secondFace = faceOf(second);
  const secondTransform = useMemo(() => (twoOnStage ? stagedTransform(second) : null), [twoOnStage, second]);
  useEffect(() => {
    secondTransformRef.current = secondTransform;
    const stage = stageRef.current;
    if (!stage) return;
    stage.setSecond(secondUrl ? { modelUrl: secondUrl, posePreset: calm ? calmPreset(secondPose) : secondPose, face: secondFace } : null, {
      motion: { pace, calm },
    });
    if (!secondUrl) secondModelRef.current = null;
  // pace and calm reach a loaded actor through setMotion above.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [secondUrl, secondPose, secondFace, secondTransform]);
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
    const modelUrl = normalizeAvatarUrl(avatarUrl);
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

        // Inject a synthetic jaw bone for avatars with no mouth control
        syntheticJawRef.current = null;
        setHasSyntheticJaw(false);
        jawDebugVisualsRef.current?.dispose();
        jawDebugVisualsRef.current = null;
        setJawBaseWorldPos(null);
        setJawOffset({ x: 0, y: 0, z: 0 });
        const result = actor.syntheticJaw;
        if (result) {
          syntheticJawRef.current = result.jawBone;
          setHasSyntheticJaw(true);
          setJawRadius(result.radius);
          rebuildJawGuide(result.jawBone, result.radius);
          onJawApiRef.current?.({ hasSyntheticJaw: true, radius: result.radius });
        } else {
          onJawApiRef.current?.(null);
        }

        const jawBones = resolveJawBones(model, manualJawBoneName, boneMapper);

        // Tell the editor what this face can do with a viseme timeline, so the
        // speech panel stops promising precision the model cannot show.
        onLipsyncCapabilityRef.current?.(lipsyncCapability({
          hasArkitVisemes,
          mouthMorphCount: lipSyncController._mouthTargetCount,
          hasJaw: jawBones.length > 0 || Boolean(syntheticJawRef.current),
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

  const handleCopyRigReport = async () => {
    const report = buildRigReport({
      debugSnapshot,
      boneCatalogSnapshot,
      meshCatalogSnapshot,
      blendshapeSnapshot,
      manualJawBoneName,
      mouthMarkerInfo,
      boneMapperInfo,
      boneMapper: boneMapperRef.current,
    });
    try {
      await navigator.clipboard.writeText(report);
      setRigCopyState("Rig report copied");
      window.setTimeout(() => setRigCopyState(""), 1500);
    } catch {
      setRigCopyState("Failed to copy");
      window.setTimeout(() => setRigCopyState(""), 1500);
    }
  };

  // ── Expose jaw control API to parent ────────────────────────────────
  const jawRepositionHandler = useCallback((offset, radius) => {
    const model = avatarRef.current;
    const jawBone = syntheticJawRef.current;
    const boneMapper = boneMapperRef.current;
    const basePos = jawBaseWorldPos;
    if (!model || !jawBone || !boneMapper || !basePos) return;
    const newPos = basePos.clone().add(new THREE.Vector3(offset.x, offset.y, offset.z));
    const result = repositionSyntheticJaw(model, jawBone, newPos, boneMapper, radius);
    jawBone.updateWorldMatrix(true, false);
    const lipSync = lipSyncControllerRef.current;
    if (lipSync) lipSync._jawRestQuat = jawBone.quaternion.clone();
    jawBone.userData.__jawRestQuat = jawBone.quaternion.clone();
    rebuildJawGuide(jawBone, result.radius, true);
    const jawBones = resolveJawBones(model, manualJawBoneName, boneMapper);
    jawBonesRef.current = jawBones;
    return result;
  }, [jawBaseWorldPos, manualJawBoneName, rebuildJawGuide]);

  useEffect(() => {
    if (!syntheticJawRef.current) { onJawApiRef.current?.(null); return; }
    onJawApiRef.current?.({
      hasSyntheticJaw: true,
      jawPlacementMode,
      jawOffset,
      jawRadius,
      hasBasePos: !!jawBaseWorldPos,
      startPlacement: () => setJawPlacementMode(true),
      setOffset: (newOffset) => {
        setJawOffset(newOffset);
        jawRepositionHandler(newOffset, jawRadius);
      },
      setRadius: (newRadius) => {
        setJawRadius(newRadius);
        jawRepositionHandler(jawOffset, newRadius);
      },
    });
  }, [jawPlacementMode, jawOffset, jawRadius, jawBaseWorldPos, jawRepositionHandler]);

  // ── A tap on the narrator ────────────────────────────────────────────
  const avatarTapRef = useRef(onAvatarTap);
  useEffect(() => { avatarTapRef.current = onAvatarTap; }, [onAvatarTap]);
  const listensForTap = Boolean(onAvatarTap);
  useEffect(() => {
    const container = containerRef.current;
    if (!listensForTap || !container) return undefined;
    let down = null;
    const onDown = (e) => { down = { x: e.clientX, y: e.clientY }; };
    const onUp = (e) => {
      // A drag turns the camera; only a tap that stayed put is a tap.
      if (!down || Math.hypot(e.clientX - down.x, e.clientY - down.y) > 12) return;
      down = null;
      const model = avatarRef.current;
      const camera = cameraRef.current;
      if (!model || !camera) return;
      const rect = container.getBoundingClientRect();
      const box = new THREE.Box3().setFromObject(model);
      if (box.isEmpty()) return;
      const corners = [];
      for (const x of [box.min.x, box.max.x]) for (const y of [box.min.y, box.max.y]) for (const z of [box.min.z, box.max.z]) {
        const p = new THREE.Vector3(x, y, z).project(camera);
        // Behind the camera, a corner projects to nonsense.
        if (p.z <= 1) corners.push({ x: (p.x + 1) / 2 * rect.width, y: (1 - p.y) / 2 * rect.height });
      }
      const point = { x: e.clientX - rect.left, y: e.clientY - rect.top };
      if (withinReach(point, rectOf(corners), marginFor(rect.width, rect.height))) avatarTapRef.current?.();
    };
    container.addEventListener('pointerdown', onDown);
    container.addEventListener('pointerup', onUp);
    return () => {
      container.removeEventListener('pointerdown', onDown);
      container.removeEventListener('pointerup', onUp);
    };
  }, [listensForTap]);

  // ── Jaw placement click handler ──────────────────────────────────────
  useEffect(() => {
    if (!jawPlacementMode) return;
    const container = containerRef.current;
    const camera = cameraRef.current;
    if (!container || !camera) return;

    const raycaster = new THREE.Raycaster();
    const mouse = new THREE.Vector2();

    const handleClick = (e) => {
      const rect = container.getBoundingClientRect();
      mouse.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      mouse.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;

      raycaster.setFromCamera(mouse, camera);
      const model = avatarRef.current;
      if (!model) return;

      const meshes = [];
      model.traverse((n) => { if (n.isMesh) meshes.push(n); });
      const hits = raycaster.intersectObjects(meshes, false);
      if (!hits.length) return;

      const hitPoint = hits[0].point;
      const jawBone = syntheticJawRef.current;
      const boneMapper = boneMapperRef.current;
      if (!jawBone || !boneMapper) return;

      const { radius, affected } = repositionSyntheticJaw(
        model, jawBone, hitPoint, boneMapper,
      );

      // Store base position and reset sliders
      setJawBaseWorldPos(hitPoint.clone());
      setJawRadius(radius);
      setJawOffset({ x: 0, y: 0, z: 0 });

      // Update rest quat for lip sync
      jawBone.updateWorldMatrix(true, false);
      const lipSync = lipSyncControllerRef.current;
      if (lipSync) {
        lipSync._jawRestQuat = jawBone.quaternion.clone();
      }
      // Update jawBones ref for SceneCanvas animation loop
      jawBone.userData.__jawRestQuat = jawBone.quaternion.clone();

      rebuildJawGuide(jawBone, radius, true);

      // Re-resolve jaw bones so the animation loop uses the repositioned bone
      const jawBones = resolveJawBones(model, manualJawBoneName, boneMapper);
      jawBonesRef.current = jawBones;

      setJawPlacementMode(false);
      if (import.meta.env.DEV) {
        console.log(`[SyntheticJaw] placed at [${hitPoint.toArray().map(n => n.toFixed(4)).join(', ')}], ${affected} vertices`);
      }
    };

    container.addEventListener('click', handleClick, { once: true });
    return () => container.removeEventListener('click', handleClick);
  }, [jawPlacementMode, manualJawBoneName, rebuildJawGuide]);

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
        <div className="absolute inset-0 z-30 flex items-center justify-center bg-gray-900/75 pointer-events-none">
          <div className="flex flex-col items-center gap-4">
            <div className="relative">
              <div className="h-16 w-16 animate-spin rounded-full border-4 border-cyan-400 border-t-transparent" />
              <span className="absolute inset-0 flex items-center justify-center text-cyan-400 select-none">
                <svg
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  className="w-7 h-7"
                >
                  <path d="M12 12a4 4 0 1 0-4-4 4 4 0 0 0 4 4Zm-7 7a7 7 0 0 1 14 0" />
                </svg>
              </span>
            </div>
            <p className="text-sm text-cyan-200 font-medium">
              {t('viewerLoadingAvatar')}
            </p>
            <p className="text-xs tabular-nums text-gray-400">
              {avatarProgress === null ? t('loadingTakesSeconds') : `${avatarProgress}%`}
            </p>
          </div>
        </div>
      )}
      {avatarLoadError && (
        <div className="absolute top-3 left-3 right-3 z-20 rounded-xl border border-red-700/60 bg-red-950/90 px-4 py-3 text-sm text-red-200 flex items-start gap-2">
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
            className="w-5 h-5 shrink-0 text-red-400"
          >
            <path d="M12 3 2 20h20L12 3Z" />
            <path d="M12 9v5m0 3h.01" />
          </svg>
          <div>
            <p className="font-medium">{t('canvasAvatarFailed')}</p>
            <p className="text-xs text-red-300/80 mt-0.5">{avatarLoadError}</p>
          </div>
        </div>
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
        <div className="absolute right-3 top-3 z-20 rounded-md border border-cyan-700/70 bg-cyan-950/75 px-3 py-2 text-xs text-cyan-100">
          <p className="font-semibold uppercase tracking-wide text-cyan-200">
            Lip Sync
          </p>
          <p>Open: {debugSnapshot.mouthOpen.toFixed(2)}</p>
          <p>RMS: {debugSnapshot.rms.toFixed(3)}</p>
          <p>Voice Band: {debugSnapshot.speechBand.toFixed(3)}</p>
          <p>Mode: {debugSnapshot.mode}</p>
          <p>Analyser: {debugSnapshot.analyserReady ? "ready" : "missing"}</p>
          <p>Mouth Targets: {debugSnapshot.mouthTargetCount || 0}</p>
          <p>Jaw Bones: {debugSnapshot.jawBoneCount || 0}</p>
          <p>
            Mouth Marker: {mouthMarkerInfo.source}
            {mouthMarkerInfo.name ? ` (${mouthMarkerInfo.name})` : ""}
          </p>
        </div>
      )}
      {showDevTools && (
        <div className="absolute left-3 top-3 bottom-3 z-20 w-96 overflow-y-auto rounded-md border border-amber-700/70 bg-amber-950/90 px-3 py-2 text-xs text-amber-100">
          <p className="font-semibold uppercase tracking-wide text-amber-200">
            Rig Debug
          </p>
          <p>
            Esqueleto detectado:{" "}
            <span className="font-bold text-amber-300">
              {boneMapperInfo.source}
            </span>{" "}
            ({boneMapperInfo.resolvedCount} padrões mapeados)
          </p>
          <p>
            Ossos totais: {boneCatalogSnapshot.length} · Meshes:{" "}
            {meshCatalogSnapshot.length}
          </p>
          <button
            onClick={handleCopyRigReport}
            className="mt-2 w-full rounded border border-amber-700 bg-amber-900/60 px-2 py-1 text-xs text-amber-100 hover:bg-amber-800/70"
          >
            Copy rig report
          </button>
          {rigCopyState && (
            <p className="mt-1 text-xs text-amber-300">{rigCopyState}</p>
          )}

          <button
            onClick={handleAiMapBones}
            disabled={aiMapState === "loading"}
            className="mt-2 w-full rounded border border-amber-600 bg-amber-800/60 px-2 py-1 text-xs text-amber-100 hover:bg-amber-700/70 disabled:opacity-50"
          >
            {aiMapState === "loading"
              ? "Mapeando com IA..."
              : "Mapear ossos com IA"}
          </button>
          {aiMapState.startsWith("ok") && (
            <p className="mt-1 text-xs text-green-400">
              {aiMapState.split(":")[1]} ossos mapeados — pose reaplicada
            </p>
          )}
          {aiMapState === "error" && (
            <p className="mt-1 text-xs text-red-400">
              Erro ao chamar a API
            </p>
          )}

          <p className="mt-3 font-semibold text-amber-200">
            Calibrar mapeamento de ossos
          </p>
          <p className="text-xs text-amber-400 mb-1">
            Selecione qual osso do avatar corresponde a cada parte do corpo.
            "Auto" usa a detecção automática.
          </p>
          {STANDARD_BONES.map((standard) => (
            <div key={standard} className="flex items-center gap-1 mt-1">
              <span className="w-28 shrink-0 text-amber-300">
                {BONE_LABELS[standard] ?? standard}
              </span>
              <select
                value={boneOverrides[standard] ?? ""}
                onChange={(e) =>
                  setBoneOverrides((prev) => ({
                    ...prev,
                    [standard]: e.target.value,
                  }))
                }
                className="flex-1 rounded border border-amber-700 bg-amber-950 px-1 py-0.5 text-xs text-amber-100"
              >
                <option value="">Auto</option>
                {boneCatalogSnapshot.map((name) => (
                  <option key={name} value={name}>
                    {name}
                  </option>
                ))}
              </select>
            </div>
          ))}
          {Object.values(boneOverrides).some(Boolean) && (
            <button
              onClick={() => setBoneOverrides({})}
              className="mt-2 w-full rounded border border-red-700 bg-red-950/60 px-2 py-1 text-xs text-red-200 hover:bg-red-900/60"
            >
              Limpar overrides (voltar ao automático)
            </button>
          )}

          <label className="mt-3 block text-amber-300">
            Override mandíbula
          </label>
          <select
            value={manualJawBoneName}
            onChange={(e) => setManualJawBoneName(e.target.value)}
            className="mt-1 w-full rounded border border-amber-700 bg-amber-950 px-2 py-1 text-xs text-amber-100"
          >
            <option value="">Auto detect jaw bone</option>
            {boneCatalogSnapshot.map((name) => (
              <option key={name} value={name}>
                {name}
              </option>
            ))}
          </select>
          {hasSyntheticJaw && (
            <button
              onClick={() => setJawPlacementMode(true)}
              className={`mt-2 w-full rounded border px-2 py-1 text-xs ${
                jawPlacementMode
                  ? "border-cyan-400 bg-cyan-500 text-white animate-pulse"
                  : "border-cyan-600 bg-cyan-900/60 text-cyan-100 hover:bg-cyan-800/70"
              }`}
            >
              {jawPlacementMode
                ? "Clique na boca do avatar..."
                : "Posicionar mandíbula (clique no modelo)"}
            </button>
          )}
          <p className="mt-2 text-xs text-amber-300">
            Todos os ossos detectados
          </p>
          <ul className="max-h-20 overflow-y-auto rounded border border-amber-900/70 bg-amber-950/60 p-1">
            {boneCatalogSnapshot.slice(0, 40).map((name) => (
              <li key={name} className="truncate" title={name}>
                {name}
              </li>
            ))}
          </ul>
          <p className="mt-2 text-xs text-amber-300">Detected meshes</p>
          <ul className="max-h-20 overflow-y-auto rounded border border-amber-900/70 bg-amber-950/60 p-1">
            {meshCatalogSnapshot.slice(0, 20).map((name) => (
              <li key={name} className="truncate" title={name}>
                {name}
              </li>
            ))}
          </ul>
        </div>
      )}
      {/* ── Bone mapper panel — accessible to all users without ?dev ── */}
      {/* Panel height is capped against the canvas, not the viewport: at 70vh it
          grew up past the top of the 3D view and its header ended up out of
          reach underneath the toolbar. */}
      {showRigTools && !showDevTools && showBoneMapperPanel && boneCatalogSnapshot.length > 0 && (
        <div className="absolute left-3 bottom-3 z-20 w-72 max-h-[calc(100%-1.5rem)] overflow-y-auto rounded-md border border-gray-700/70 bg-gray-950/95 px-3 py-2 text-xs text-gray-100 shadow-xl">
          <div className="flex items-center justify-between mb-2">
            <p className="font-semibold text-gray-300 uppercase tracking-wide text-xs">
              🦴 Mapeamento de Ossos
            </p>
            <button
              onClick={() => setShowBoneMapperPanel(false)}
              className="text-gray-500 hover:text-gray-200 text-base leading-none transition-colors"
              title="Fechar"
            >
              ×
            </button>
          </div>
          <p className="text-xs text-gray-400 mb-2">
            Esqueleto detectado:{" "}
            <span className="text-cyan-300 font-medium">{boneMapperInfo.source}</span>
            {" "}({boneMapperInfo.resolvedCount} ossos mapeados automaticamente)
          </p>
          <p className="text-xs text-gray-500 mb-2">
            Se as poses estiverem incorretas, associe manualmente cada parte do corpo ao osso correto. "Auto" usa a detecção automática como fallback.
          </p>
          {STANDARD_BONES.map((standard) => (
            <div key={standard} className="flex items-center gap-1 mt-1">
              <span className="w-28 shrink-0 text-gray-400">
                {BONE_LABELS[standard] ?? standard}
              </span>
              <select
                value={boneOverrides[standard] ?? ""}
                onChange={(e) =>
                  setBoneOverrides((prev) => ({
                    ...prev,
                    [standard]: e.target.value,
                  }))
                }
                className="flex-1 rounded border border-gray-700 bg-gray-900 px-1 py-0.5 text-xs text-gray-100 focus:outline-none focus:border-cyan-500"
              >
                <option value="">Auto</option>
                {boneCatalogSnapshot.map((name) => (
                  <option key={name} value={name}>
                    {name}
                  </option>
                ))}
              </select>
            </div>
          ))}
          {Object.values(boneOverrides).some(Boolean) && (
            <button
              onClick={() => setBoneOverrides({})}
              className="mt-3 w-full rounded border border-red-700 bg-red-950/60 px-2 py-1 text-xs text-red-300 hover:bg-red-900/60 transition-colors"
            >
              Restaurar detecção automática
            </button>
          )}
        </div>
      )}

      {/* Bone mapper toggle button. Not on a phone: its panel is as wide as the
          stage there, and it is a repair tool, not a step of making a scene. */}
      {showRigTools && !showDevTools && !showBoneMapperPanel && boneCatalogSnapshot.length > 0 && (
        <button
          onClick={() => setShowBoneMapperPanel(true)}
          className="absolute left-3 top-3 z-20 max-md:hidden rounded-md border border-gray-600/60 bg-gray-900/80 px-2 py-1 text-xs text-gray-400 hover:text-gray-200 hover:border-gray-500 transition-colors backdrop-blur-sm"
          title="Configurar mapeamento de ossos (corrige poses incorretas)"
        >
          🦴 Ossos
        </button>
      )}
      {mergedLipSyncConfig.showBlendshapeDebug && (
        <div className="absolute right-3 bottom-3 z-20 w-80 max-h-72 overflow-y-auto rounded-md border border-slate-600 bg-slate-950/90 px-3 py-2 text-xs text-slate-100">
          <p className="mb-2 font-semibold uppercase tracking-wide text-slate-300">
            Blendshapes ({blendshapeSnapshot.length})
          </p>
          <label className="mb-2 block text-xs text-slate-400">
            Mesh filter
          </label>
          <select
            value={blendshapeMeshFilter}
            onChange={(e) => setBlendshapeMeshFilter(e.target.value)}
            className="mb-2 w-full rounded border border-slate-700 bg-slate-900 px-2 py-1 text-xs text-slate-100"
          >
            <option value="all">All meshes</option>
            {Array.from(
              new Set(blendshapeSnapshot.map((entry) => entry.meshName)),
            ).map((meshName) => (
              <option key={meshName} value={meshName}>
                {meshName}
              </option>
            ))}
          </select>
          {blendshapeSnapshot.length === 0 ? (
            <p className="text-slate-400">
              No morph targets found on this avatar.
            </p>
          ) : (
            <ul className="space-y-1">
              {blendshapeSnapshot
                .filter(
                  (entry) =>
                    blendshapeMeshFilter === "all" ||
                    entry.meshName === blendshapeMeshFilter,
                )
                .map((entry) => (
                  <li
                    key={entry.key}
                    className="flex items-center justify-between gap-2"
                  >
                    <span
                      className="truncate text-slate-300"
                      title={`${entry.meshName} :: ${entry.name}`}
                    >
                      {entry.name}
                    </span>
                    <span className="text-slate-400">
                      {entry.value.toFixed(2)}
                    </span>
                  </li>
                ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}

function createAvatarLoader(dracoLoader) {
  const loader = new GLTFLoader();
  loader.setDRACOLoader(dracoLoader);
  loader.setMeshoptDecoder(MeshoptDecoder);
  loader.setCrossOrigin("anonymous");
  loader.register((parser) => new VRMLoaderPlugin(parser));
  loader.register(capTexturesPlugin);
  return loader;
}

function createVRMALoader() {
  const loader = new GLTFLoader();
  loader.register((parser) => new VRMAnimationLoaderPlugin(parser));
  return loader;
}

function loadVRMAAnimation(url, vrm, animController, vrmaLoader) {
  if (!url || !vrm || !animController || !vrmaLoader) return;
  vrmaLoader.load(
    url,
    (vrmaGltf) => {
      const vrmAnimations = vrmaGltf.userData.vrmAnimations;
      if (!Array.isArray(vrmAnimations) || !vrmAnimations.length) {
        console.warn("VRMA: nenhuma animação encontrada no arquivo");
        return;
      }
      const clip = createVRMAnimationClip(vrmAnimations[0], vrm);
      clip.name = "__vrma__";
      animController.play(clip, 0.4);
    },
    undefined,
    (err) => console.error("VRMA load error:", err),
  );
}


function averageRange(freqData, hzPerBin, minHz, maxHz) {
  if (!freqData?.length || !hzPerBin) return 0;
  const minBin = Math.max(0, Math.floor(minHz / hzPerBin));
  const maxBin = Math.min(freqData.length - 1, Math.ceil(maxHz / hzPerBin));
  if (maxBin < minBin) return 0;

  let sum = 0;
  for (let i = minBin; i <= maxBin; i++) {
    sum += freqData[i] / 255;
  }
  return sum / Math.max(1, maxBin - minBin + 1);
}

function resolveJawBones(model, manualJawBoneName, boneMapper = null) {
  if (!model) return [];

  const selected = String(manualJawBoneName || "")
    .trim()
    .toLowerCase();

  // BoneMapper provides an exact jaw bone — use it unless the user overrides manually
  if (!selected && boneMapper?.has("jaw")) {
    const jaw = boneMapper.get("jaw");
    jaw.userData.__jawRestQuat = jaw.quaternion.clone();
    return [jaw];
  }

  const jawBones = [];
  model.traverse((node) => {
    if (!node?.isBone) return;
    const boneName = String(node.name || "").trim();
    if (!boneName) return;

    const normalized = boneName.toLowerCase();
    const matchesManual = selected && normalized === selected;
    const matchesAuto = JAW_BONE_PATTERNS.some((pattern) =>
      pattern.test(boneName),
    );
    if (!matchesManual && (!matchesAuto || selected)) {
      return;
    }

    node.userData.__jawRestQuat = node.quaternion.clone();
    jawBones.push(node);
  });

  if (jawBones.length === 0 && !selected) {
    const pseudo = [];
    model.traverse((node) => {
      if (!node?.isBone) return;
      const name = String(node.name || "")
        .trim()
        .toLowerCase();
      if (name === "head" || name === "neck") {
        node.userData.__jawRestQuat = node.quaternion.clone();
        pseudo.push(node);
      }
    });

    // Keep Head first so the primary marker and motion anchor stay consistent.
    pseudo.sort((a, b) => {
      const an = String(a.name || "").toLowerCase();
      const bn = String(b.name || "").toLowerCase();
      if (an === "head") return -1;
      if (bn === "head") return 1;
      return an.localeCompare(bn);
    });

    return pseudo;
  }

  return jawBones;
}

function isPseudoJawRig(jawBones) {
  if (!Array.isArray(jawBones) || !jawBones.length) return false;
  return jawBones.every((bone) => {
    const name = String(bone?.name || "").toLowerCase();
    return name === "head" || name === "neck";
  });
}

// `show` keeps the orange sphere itself out of the viewer and AR — it is a
// rigging aid, and was rendering on every avatar's face everywhere. The
// detection still runs regardless, because the rig report reads markerInfoRef
// to say where the mouth was found.
function updateMouthDebugMarker(
  marker,
  jawBones,
  morphs,
  markerInfoRef,
  pseudoJawRig,
  show,
) {
  if (!marker) return;

  if (jawBones.length > 0) {
    jawBones[0].getWorldPosition(marker.position);
    marker.visible = show;
    markerInfoRef.current = {
      source: pseudoJawRig ? "pseudo-jaw" : "jaw-bone",
      name: String(jawBones[0].name || ""),
    };
    return;
  }

  if (morphs.length > 0) {
    morphs[0].mesh.getWorldPosition(marker.position);
    marker.position.y -= 0.03;
    marker.visible = show;
    markerInfoRef.current = {
      source: "mouth-morph-mesh",
      name: String(morphs[0].mesh?.name || ""),
    };
    return;
  }

  marker.visible = false;
  markerInfoRef.current = { source: "none", name: "" };
}

function buildRigReport({
  debugSnapshot,
  boneCatalogSnapshot,
  meshCatalogSnapshot,
  blendshapeSnapshot,
  manualJawBoneName,
  mouthMarkerInfo,
  boneMapperInfo,
  boneMapper,
}) {
  const lines = [];
  lines.push("=== CONTАР RIG REPORT ===");
  lines.push(
    `skeletonSource=${boneMapperInfo?.source ?? "unknown"}  resolvedBones=${boneMapperInfo?.resolvedCount ?? 0}`,
  );
  lines.push(`mode=${debugSnapshot.mode}`);
  lines.push(`analyserReady=${debugSnapshot.analyserReady}`);
  lines.push(`mouthTargets=${debugSnapshot.mouthTargetCount ?? 0}`);
  lines.push(`arkitVisemes=${debugSnapshot.hasArkitVisemes ? 'yes' : 'no'}`);
  lines.push(`jawBones=${debugSnapshot.jawBoneCount ?? 0}`);
  lines.push(`manualJawBone=${manualJawBoneName || "(auto)"}`);
  lines.push(
    `mouthMarker=${mouthMarkerInfo.source}${mouthMarkerInfo.name ? `:${mouthMarkerInfo.name}` : ""}`,
  );
  lines.push(`bonesCount=${boneCatalogSnapshot.length}`);
  lines.push(`meshesCount=${meshCatalogSnapshot.length}`);
  lines.push(`blendshapeCount=${blendshapeSnapshot.length}`);

  // Bone mapping — standard → avatar bone name
  if (boneMapper && boneMapper.resolvedCount > 0) {
    lines.push("--- bone mapping ---");
    const mapped = boneMapper.toObject();
    for (const [standard, bone] of Object.entries(mapped)) {
      lines.push(`  ${standard.padEnd(16)} → ${bone?.name ?? "?"}`);
    }
  }

  lines.push("--- all bones ---");
  boneCatalogSnapshot.forEach((name) => lines.push(`  ${name}`));
  lines.push("--- meshes ---");
  meshCatalogSnapshot.forEach((name) => lines.push(`  ${name}`));
  lines.push("--- blendshapes ---");
  blendshapeSnapshot.forEach((item) => {
    const mesh = item.meshName || "(unknown mesh)";
    const name = item.name || `index:${item.index ?? "?"}`;
    lines.push(`  ${mesh}::${name}`);
  });
  return lines.join("\n");
}

/* ── Helpers ──────────────────────────────────────────────────────── */

function applyTransform(model, t, isVRM = false) {
  if (!model || !t) return;
  model.position.set(t.positionX ?? 0, t.positionY ?? 0, t.positionZ ?? 0);

  // Characters from VRM standard face +Z.
  // To make them face the camera (which looks down -Z), we apply Math.PI (180deg) base rotation.
  const baseRotY = isVRM ? Math.PI : 0;

  model.rotation.set(
    ((t.rotationX ?? 0) * Math.PI) / 180,
    ((t.rotationY ?? 0) * Math.PI) / 180 + baseRotY,
    ((t.rotationZ ?? 0) * Math.PI) / 180,
  );
  model.scale.setScalar(t.scale ?? 1);
}

function disposeObject3D(object) {
  if (!object) return;

  object.traverse((node) => {
    if (!node?.isMesh) return;
    node.geometry?.dispose?.();

    const { material } = node;
    if (Array.isArray(material)) {
      material.forEach((mat) => mat?.dispose?.());
    } else {
      material?.dispose?.();
    }
  });
}
