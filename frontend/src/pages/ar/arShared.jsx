/* eslint-disable react-refresh/only-export-components */
import usePlayback from '../../hooks/usePlayback';
import { useElementVoice } from '../../hooks/narrationVoice';
import { useCalm, useViewerPrefs } from '../../store/useViewerPrefs';
import { calmPreset, captionMode } from '../../utils/viewerPrefs';
import ViewerError from '../../components/ui/ViewerError';
import PlayerSettings from '../../components/player/PlayerSettings';
import PlayerPrompt from '../../components/player/PlayerPrompt';
import SceneSteps from '../../components/player/SceneSteps';
import PlayerChoice from '../../components/player/PlayerChoice';
import { sceneCount } from '../../utils/storyGraph';
import RecordingNotice from '../../components/sessions/RecordingNotice';
import i18n from '../../i18n';
import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import Icon from '../../components/ui/Icon';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { capTexturesPlugin } from '../../utils/capTextures';
import { VRMLoaderPlugin } from '@pixiv/three-vrm';
import { LipSyncController } from '../../controllers/LipSyncController';
import { injectSyntheticJaw } from '../../utils/syntheticJaw';
import { AvatarActor } from '../../components/3d/AvatarActor';
import { StageSet } from '../../components/3d/StageSet';
import { DialogueStage } from '../../components/3d/DialogueStage';
import { createSpeechMouth, SHUT } from '../../utils/speechMouth';
import { AR_PER_METRE, arScale } from '../../utils/arFraming';
import { PROPS, stageFromContent } from '../../utils/stageSet';
import { faceOf } from '../../utils/faceMood';
import { secondCharacter } from '../../utils/dialogue';
import { useDialogueEnabled } from '../../hooks/useAppConfig';

export const AR_SCALE_KEY = 'contar:ar-scale';
export const AR_SCALE_DEFAULT = 1.0;

export function readSavedScale() {
  const v = parseFloat(localStorage.getItem(AR_SCALE_KEY));
  return Number.isFinite(v) && v > 0 ? v : AR_SCALE_DEFAULT;
}

export function saveScale(v) {
  localStorage.setItem(AR_SCALE_KEY, String(v));
}

export function normalizeAvatarUrl(url) {
  if (typeof url !== 'string') return '';
  const value = url.trim();
  if (!value) return '';
  if (/^https?:\/\//i.test(value) || /^data:/i.test(value) || /^blob:/i.test(value)) {
    return value;
  }
  return value;
}

// Returns a URL safe to use in AR route transitions. Blob URLs are excluded
// because they're revoked/invalidated when leaving the page that created
// them. Accepts HTTP(S), data URLs and relative paths like /uploads/models/x.glb
// (local-disk fallback when Cloudinary isn't configured).
export function getArUsableAvatarUrl(url) {
  if (typeof url !== 'string') return '';
  const value = url.trim();
  if (!value || /^blob:/i.test(value)) return '';
  if (/^https?:\/\//i.test(value) || /^data:/i.test(value)) return value;
  if (/^(\/|\.\/|\.\.\/)/.test(value)) return value;
  return '';
}

export function disposeObject3D(object) {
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

export function fitModelToGround(model) {
  if (!model) return;
  const box = new THREE.Box3().setFromObject(model);
  if (box.isEmpty()) return;
  const center = box.getCenter(new THREE.Vector3());
  const k = arScale(box.getSize(new THREE.Vector3()));
  model.scale.multiplyScalar(k);
  // What it is off by grows with it.
  model.position.set(-center.x * k, -box.min.y * k, -center.z * k);
}

// When playing a story, each scene can specify its own avatar — falls back
// to the page-level modelUrl (e.g. the user's saved avatar) outside of story
// mode or once the story's scenes have no avatar override.
export function resolveSceneAvatarUrl(story, storyId, fallbackUrl) {
  if (storyId && story.currentScene?.content?.avatar?.modelUrl) {
    return story.currentScene.content.avatar.modelUrl;
  }
  return fallbackUrl;
}

// Same idea for the pose: a story scene's pose preset overrides the page-level
// pose (and defaults to "idle" so AR matches the editor's default).
export function resolveScenePosePreset(story, storyId, fallback) {
  if (storyId && story.currentScene?.content?.avatar?.posePreset) {
    return story.currentScene.content.avatar.posePreset;
  }
  return fallback || 'idle';
}

/** And for the face chosen apart from it ('' leaves it to the pose), a line's before the scene's. */
export function resolveSceneFace(story, storyId, fallback) {
  const avatar = storyId && story.currentScene?.content?.avatar;
  return avatar ? story.lineFaces?.[0] || faceOf(avatar) : fallback || '';
}

// How narration text is shown ('bubble' | 'subtitle' | 'none'): a story scene's
// saved displayMode wins, else the page-level mode, defaulting to subtitle in AR
// (a bottom caption reads better over a camera feed than a floating bubble).
export function resolveSceneDisplayMode(story, storyId, fallback) {
  if (storyId && story.currentScene?.content?.narrative?.displayMode) {
    return story.currentScene.content.narrative.displayMode;
  }
  return fallback || 'subtitle';
}

// On-screen narration overlay for AR (the editor's 3D-tracked bubble can't be
// reused over a camera feed). 'subtitle' → bottom caption, 'bubble' → a speech
// bubble higher up, 'none' → nothing. Sits above the bottom control bar.
export function ARNarration({ mode, text }) {
  if (!text || mode === 'none') return null;

  if (mode === 'bubble') {
    return (
      <div className="pointer-events-none absolute inset-x-0 bottom-48 z-20 flex justify-center px-4">
        <div className="relative max-w-xs rounded-2xl bg-white px-4 py-2.5 text-center text-sm font-medium text-gray-900 shadow-xl">
          {text}
          <span className="absolute -bottom-2 left-1/2 h-0 w-0 -translate-x-1/2 border-x-8 border-x-transparent border-t-8 border-t-white" />
        </div>
      </div>
    );
  }

  // subtitle (default). On a phone on its side that height is the faces': just
  // above the minimized controls instead.
  return (
    <div className="pointer-events-none absolute inset-x-0 bottom-44 [@media(max-height:500px)]:bottom-20 z-20 flex justify-center px-4">
      <div className="max-w-lg rounded-lg bg-gray-900/70 px-4 py-2 text-center text-sm font-medium text-white backdrop-blur-sm">
        {text}
      </div>
    </div>
  );
}

// Lip sync for an AR avatar. Avatars with no mouth morphs and no jaw bone
// (Meshy and other AI-generated rigs) get the same runtime jaw the editor
// injects — without it the mouth moved in the preview but stayed shut in AR.
// The pose rig below already made it (components/3d/AvatarActor.js): this
// hands that one back rather than putting a second jaw in the same head.
export function createARLipSync(model, boneMapper) {
  const actor = model?.userData?.__avatarActor;
  if (actor?.lipSync) return actor.lipSync;
  const lipSync = new LipSyncController(model);
  if (!lipSync.hasMouth) {
    const result = injectSyntheticJaw(model, boneMapper);
    if (result) {
      lipSync._jawBone = result.jawBone;
      lipSync._jawRestQuat = result.jawBone.quaternion.clone();
    }
  }
  return lipSync;
}

// The AR scenes' name for a character on stage, with the arguments they pass.
// Host must call update(delta) each frame and dispose() on teardown.
export class ARPoseRig extends AvatarActor {
  constructor(gltf, model, motion = {}) {
    super(gltf, { model, motion });
  }
}

export function buildQueryUrl(path, params) {
  const basePath = import.meta.env.BASE_URL || "/";
  const url = new URL(
    `${basePath}${path.replace(/^\/+/, "")}`,
    window.location.origin,
  );
  Object.entries(params).forEach(([key, value]) => {
    if (value) url.searchParams.set(key, value);
  });
  return `${url.pathname}${url.search}${url.hash}`;
}

// Returns a GLTFLoader pre-configured with Draco compression + VRM support,
// matching the setup shared by every AR scene that loads avatar models.
export function createAvatarGLTFLoader() {
  const dracoLoader = new DRACOLoader();
  dracoLoader.setDecoderPath('https://www.gstatic.com/draco/versioned/decoders/1.5.6/');
  const gltfLoader = new GLTFLoader();
  gltfLoader.setDRACOLoader(dracoLoader);
  gltfLoader.setMeshoptDecoder(MeshoptDecoder);
  gltfLoader.setCrossOrigin('anonymous');
  gltfLoader.register((parser) => new VRMLoaderPlugin(parser)); // VRM support
  gltfLoader.register(capTexturesPlugin);
  return gltfLoader;
}

// ── Story player hook ─────────────────────────────────────────────────────────
// The shared player (hooks/usePlayback.js) speaking through an <audio> element.
// Host must render: <audio ref={story.audioRef} crossOrigin="anonymous" />
//
// `ready` is the host's word that the avatar is actually in place — loaded,
// and in surface AR placed on a surface by the visitor's tap. Hosts with
// nothing to wait for leave it at its default.
export function useARStory(storyId, { ready = true, language = '' } = {}) {
  const { voice, audioRef, analyserRef, connect } = useElementVoice();
  // The next scene's characters come down while this one plays: they used to be
  // asked for only on arrival, and the visitor watched an empty camera again.
  // Not before this scene is ready, so the two do not share a slow network.
  const playback = usePlayback(storyId, { voice, isReady: () => ready, language, preloadAvatar: ready });
  return {
    ...playback,
    audioRef,
    // Loudness of the narration, for the mouth; null until connectAudio().
    analyserRef,
    connectAudio: connect,
    start: (options) => playback.start({ ...options, onUnlock: connect }),
  };
}

// The visitor's preferences, applied to an AR scene: the pose and caption mode
// to use instead of the authored ones, and how the avatar moves. motionRef is
// for a rig created later, when the model finishes loading.
export function useARViewer(poseRigRef, { posePreset, displayMode }) {
  const calm = useCalm();
  const { motionRate: pace, captions } = useViewerPrefs();
  const motionRef = useRef({ pace, calm });
  useEffect(() => {
    motionRef.current = { pace, calm };
    poseRigRef.current?.setMotion(motionRef.current);
  }, [poseRigRef, pace, calm]);
  return {
    calm,
    motionRef,
    posePreset: calm ? calmPreset(posePreset) : posePreset,
    displayMode: captionMode(captions, displayMode),
  };
}

// ── A dialogue in AR (docs/historias-interativas.md, section 5) ─────────────
// The scene's second character, unless the server has dialogue off, and
// whether the first one is listening now.
export function useARDialogue(story, storyId, alone = null) {
  const enabled = useDialogueEnabled();
  const content = storyId ? story.currentScene?.content : alone;
  // A scene opened by itself has one narrator here.
  const second = secondCharacter(storyId ? content : null, { enabled });
  const secondUrl = second ? normalizeAvatarUrl(second.modelUrl) : '';
  return {
    first: content?.avatar || null,
    // The scene's things come along; its place does not: the real one is there.
    props: stageFromContent(content).props,
    second: secondUrl ? second : null,
    secondUrl,
    secondFace: story.lineFaces?.[1] || faceOf(second),
    listening: Boolean(secondUrl) && story.focus === 1,
    focus: secondUrl && story.hasStarted ? story.focus : null,
  };
}

const offsetOf = (raw) => {
  const t = raw?.transform || {};
  const p = Array.isArray(t.position) ? t.position : [0, 0, 0];
  const r = Array.isArray(t.rotation) ? t.rotation : [0, 0, 0];
  const s = Array.isArray(t.scale) ? t.scale : [1, 1, 1];
  return { x: Number(p[0]) || 0, z: Number(p[2]) || 0, yaw: Number(r[1]) || 0, scale: Number(s[0]) || 1 };
};

/**
 * Stands the second character where the editor put it, relative to the first:
 * AR resizes the first to its own height (fitModelToGround), so the gap and the
 * second's size follow that same factor, and both stand on the floor.
 * Exported for the tests.
 */
export function placeSecondInAR(model, primary, firstRaw, secondRaw) {
  const a = offsetOf(firstRaw);
  const b = offsetOf(secondRaw ?? { transform: { position: [0.6, 0, 0] } });
  const fit = primary ? primary.scale.x / a.scale : null;
  model.position.set(0, 0, 0);
  model.rotation.set(0, (primary?.rotation.y || 0) + b.yaw - a.yaw, 0);
  if (fit) model.scale.setScalar(fit * b.scale);
  else fitModelToGround(model);
  model.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(model);
  if (box.isEmpty()) return;
  const center = box.getCenter(new THREE.Vector3());
  const k = fit ?? model.scale.x;
  model.position.set(-center.x + (b.x - a.x) * k, -box.min.y, -center.z + (b.z - a.z) * k);
}

/**
 * The second character, as a 3D view takes it, when the first stands at the
 * centre at the given scale (the 3D fallback of the AR page).
 */
export function secondBesideCentre(firstRaw, secondRaw, scale = 1) {
  const a = offsetOf(firstRaw);
  const b = offsetOf(secondRaw);
  const k = scale / a.scale;
  return {
    ...secondRaw,
    transform: {
      position: [(b.x - a.x) * k, 0, (b.z - a.z) * k],
      rotation: [0, b.yaw - a.yaw, 0],
      scale: [b.scale * k, b.scale * k, b.scale * k],
    },
  };
}

/**
 * The second character inside an AR view's model group, and its turns. The
 * host keeps the first character, its rig and its loop; it calls frame() after
 * its own rig's update and leaves alone whatever isOwn() says is this one's
 * when it empties the group to change the first character.
 */
export class ARDialogue {
  constructor({ modelRoot, loader, onSettled, onProgress }) {
    this.root = modelRoot;
    this.first = null;
    this.secondRaw = null;
    this.mouth = createSpeechMouth();
    this.things = null;
    this.props = [];
    this.stage = new DialogueStage({
      parent: modelRoot,
      loader,
      onSettled,
      onProgress,
      place: (model) => placeSecondInAR(model, this.primary(), this.first, this.secondRaw),
    });
  }

  static isOwn(child) { return Boolean(child?.userData?.dialogueStage); }

  primary() { return this.root.children.find((c) => !ARDialogue.isOwn(c)) || null; }

  get model() { return this.stage.model; }

  setScene({ first, second, motion, posePreset, face = faceOf(second) }) {
    this.first = first;
    this.secondRaw = second;
    const url = second ? normalizeAvatarUrl(second.modelUrl) : '';
    this.stage.setSecond(url ? { modelUrl: url, posePreset: posePreset || second.posePreset || 'idle', face } : null, { motion });
    this._placeProps();
  }

  /** The scene's things, standing around the first character as in the editor. */
  setProps(props) {
    this.props = props;
    if (!this.things) {
      if (!props.length) return;
      this.things = new StageSet(this.root);
      this.things.group.userData.dialogueStage = true;
    }
    this.things.set('', props);
    this._placeProps();
  }

  /** How many AR metres one of the editor's is: the first character's measure. */
  _measure() {
    const primary = this.primary();
    return (primary?.scale.x || AR_PER_METRE) / offsetOf(this.first).scale;
  }

  _placeProps() {
    if (!this.things) return;
    const k = this._measure();
    const { x, z } = offsetOf(this.first);
    this.things.group.scale.setScalar(k);
    this.things.group.position.set(-x * k, 0, -z * k);
  }

  /** What stands here, for utils/arFraming.js, at 100%. */
  spread() {
    const k = this._measure();
    const a = offsetOf(this.first);
    const at = (p, half) => ({ x: (p.x - a.x) * k, z: (p.z - a.z) * k, half });
    return [
      { x: 0, z: 0, half: 0.4 },
      ...(this.stage.model ? [at(offsetOf(this.secondRaw), 0.4)] : []),
      ...this.props.map((p) => at(p, (PROPS.find((q) => q.id === p.id)?.reach?.[0] || 0.2) * k)),
    ];
  }

  /** The first character has (re)arrived: stand the rest around it again. */
  primaryArrived() { this.stage.replace(); this._placeProps(); }

  /** Before asking for the same second character again. */
  forgetSecond() { this.stage.forget(); }

  setMotion(motion) { this.stage.setMotion(motion); }

  setLine(text) { this.stage.setLine(text); }

  feel(face) { this.stage.feel(face); }

  frame({ delta, primaryRig, focus, audio, analyser, words, still }) {
    const mouth = focus === 1 && this.stage.actor ? this.mouth.read(audio, analyser, words) : SHUT;
    this.stage.frame({ delta, primary: primaryRig, focus: this.stage.actor ? focus : null, mouth, still });
  }

  dispose() { this.stage.dispose(); this.things?.dispose(); this.things = null; }
}

// ── Story player overlay (shared UI across modes) ─────────────────────────────
/** A language's name in the interface language: 'en' → "Inglês". */
function languageName(lang) {
  try {
    const name = new Intl.DisplayNames([i18n.language], { type: 'language' }).of(lang);
    return name ? name.charAt(0).toLocaleUpperCase(i18n.language) + name.slice(1) : lang.toUpperCase();
  } catch {
    return String(lang).toUpperCase();
  }
}

// `container`: where the settings panel goes — see PlayerSettings.
// `bare`: the site's bar is hidden (AR running), so the controls go to the top.
/**
 * What a wait looks like in quick AR: words, a bar that only moves forward,
 * and a way out when it failed. Nothing spins or blinks: predictability comes
 * first here, and a bar standing still says the truth about a slow network.
 */
export function LoadNotice({ load, className = '' }) {
  const { t } = useTranslation();
  const { failed, slow, percent, onRetry } = load;
  return (
    <div role="status" data-testid="ar-load" className={`flex flex-col items-center gap-2 text-center text-sm text-gray-100 ${className}`}>
      {failed ? (
        <>
          <p className="font-semibold">{t('arCharFailed')}</p>
          <button onClick={onRetry} className="min-h-11 rounded-xl border border-gray-400 px-5 font-semibold text-white">
            {t('viewerTryAgain')}
          </button>
        </>
      ) : (
        <>
          <p className="font-semibold">
            {t('arLoadingChar')}
            {/* Shown, not read out: a screen reader would say every step. */}
            {percent !== null && <span aria-hidden="true" className="tabular-nums"> {percent}%</span>}
          </p>
          {percent !== null && (
            <div aria-hidden="true" className="h-1.5 w-48 max-w-full overflow-hidden rounded-full bg-white/20">
              <div className="h-full rounded-full bg-cyan-400" style={{ width: `${percent}%` }} />
            </div>
          )}
          {slow && <p className="text-gray-300">{t('arLoadSlow')}</p>}
        </>
      )}
    </div>
  );
}

export function StoryOverlay({ story, storyId, compact = false, bare = false, barRef, onStart, container, load }) {
  const { t } = useTranslation();
  // Quick AR says how the wait is going even before there is a story to name.
  if (storyId && !story.story && load) {
    return (
      <div className="pointer-events-auto absolute inset-0 z-30 flex items-center justify-center overflow-y-auto bg-gray-900">
        {story.error ? <ViewerError kind={story.error} onRetry={story.reload} /> : <LoadNotice load={load} />}
      </div>
    );
  }
  if (!storyId || !story.story) return null;

  if (!story.hasStarted) {
    return (
      <div className="pointer-events-auto absolute inset-0 z-30 flex justify-center overflow-y-auto bg-gray-900/65 py-3 backdrop-blur-sm">
        <div className="mx-6 my-auto w-full max-w-sm rounded-2xl border border-white/10 bg-gray-900/90 p-6 text-center">
          <p className="text-xs uppercase tracking-[0.2em] text-cyan-300 mb-2">{t('arStoryInAr')}</p>
          <h2 className="text-xl font-bold text-white mb-1">{story.story?.metadata?.title}</h2>
          <p className="text-sm text-gray-400 mb-5">{t('arScenesCount', { count: story.scenes.length })}</p>
          {/* Same as the story viewer: a visitor whose language the story
              does not have chooses one of the languages it does, and that tap
              also starts. A QR code can point straight here, so this is the
              only place some visitors would get to choose. */}
          {story.needsLanguageChoice ? (
            <div className="flex flex-col gap-2">
              <p className="text-sm text-gray-300 mb-1">{t('viewerNotInYourLanguage')}</p>
              {story.offeredLanguages.map((lang) => (
                <button
                  key={lang}
                  lang={lang}
                  onClick={() => onStart(lang)}
                  disabled={load?.waiting}
                  className="disabled:opacity-50 w-full py-3 flex items-center justify-center gap-2 rounded-xl bg-cyan-700 hover:bg-cyan-600 active:scale-[0.98] text-white font-semibold transition-all"
                >
                  <Icon name="play" className="w-4 h-4" />
                  {t('viewerListenIn', { language: languageName(lang) })}
                </button>
              ))}
            </div>
          ) : (
          <button
            onClick={() => onStart()}
            disabled={load?.waiting}
            className="disabled:opacity-50 w-full py-3 flex items-center justify-center gap-2 rounded-xl bg-cyan-700 hover:bg-cyan-600 active:scale-[0.98] text-white font-semibold transition-all"
          >
            <Icon name="play" className="w-4 h-4" />
            {t('arStartStory')}
          </button>
          )}
          {(load?.waiting || load?.failed) && <LoadNotice load={load} className="mt-4" />}
          <PlayerSettings container={container} className="mx-auto mt-4" />
          <RecordingNotice storyId={storyId} className="mt-4 rounded-lg text-left" />
        </div>
      </div>
    );
  }

  // In a branching story, back is the way taken, and on is never past a question.
  const cannotGoBack = story.branching ? (story.steps?.visited.length ?? 1) < 2 : story.index === 0;
  const cannotGoOn = story.branching
    ? story.isAsking || (story.isLastScene && !story.isWaiting)
    : story.index >= story.scenes.length - 1;
  const count = sceneCount(story);

  return (
    <>
    <div ref={barRef} className={`pointer-events-auto ${compact ? `absolute ${bare ? 'top-3' : 'top-16'} left-3 right-3 z-25` : ''} rounded-xl border border-white/10 bg-gray-900/80 px-3 py-2.5 backdrop-blur-sm`}>
      <RecordingNotice storyId={storyId} className="mb-2 rounded-lg" />
      {/* Over the camera, only the marks: the pictures and "Scene 1 of 4" were
          a row of their own, about half of this panel's 120 px. The count
          moves beside the buttons; the marks still say it to a screen reader. */}
      <SceneSteps playback={story} slim={compact} className={compact ? 'passos-ar-finos' : 'passos-ar'} />
      <div className="flex items-center gap-2">
        {compact && (
          <span aria-hidden="true" className="shrink-0 px-1 text-sm font-semibold tabular-nums text-white">
            {count.total === null ? count.current : `${count.current}/${count.total}`}
          </span>
        )}
        {/* Deciding takes the transport's place: below it, it would cover the face. */}
        {story.isWaiting && !story.transitionNote ? <PlayerPrompt playback={story} inRow className="flex-1" /> : <>
        <button onClick={story.prev} aria-label={t('viewerPrev')} disabled={cannotGoBack}
          className={`flex-1 ${compact ? 'min-h-11' : 'py-1.5'} flex items-center justify-center rounded-lg bg-gray-700 hover:bg-gray-600 text-xs text-white disabled:opacity-40`}>
          <Icon name="skip-back" className="w-4 h-4" />
        </button>
        <button onClick={story.togglePlay} aria-label={story.canPause ? t('pause') : t('play')}
          className={`flex-1 ${compact ? 'min-h-11' : 'py-1.5'} flex items-center justify-center rounded-lg bg-cyan-700 hover:bg-cyan-600 text-xs text-white font-semibold`}>
          <Icon name={story.canPause ? 'pause' : 'play'} className="w-4 h-4" />
        </button>
        <button onClick={story.next} aria-label={t('viewerNext')} disabled={cannotGoOn}
          className={`flex-1 ${compact ? 'min-h-11' : 'py-1.5'} flex items-center justify-center rounded-lg bg-gray-700 hover:bg-gray-600 text-xs text-white disabled:opacity-40`}>
          <Icon name="skip-forward" className="w-4 h-4" />
        </button>
        </>}
        <PlayerSettings container={container} />
      </div>
      {story.transitionNote && <PlayerPrompt playback={story} className="mt-3" />}
      {/* Without the camera to cover, the question goes under the controls. */}
      {!compact && <PlayerChoice playback={story} className="mt-3" />}
    </div>
    {/* Over the camera, low on the screen: the character stays in sight above,
        and the tap is the big button, for the character moves with the phone. */}
    {compact && <PlayerChoice playback={story} className="pointer-events-auto absolute inset-x-3 bottom-6 z-30" />}
    </>
  );
}
