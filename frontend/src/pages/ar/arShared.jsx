/* eslint-disable react-refresh/only-export-components */
import usePlayback from '../../hooks/usePlayback';
import { useElementVoice } from '../../hooks/narrationVoice';
import { useCalm, useViewerPrefs } from '../../store/useViewerPrefs';
import { calmPreset, captionMode } from '../../utils/viewerPrefs';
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
import { BoneMapper } from '../../utils/BoneMapper';
import { LipSyncController } from '../../controllers/LipSyncController';
import { injectSyntheticJaw } from '../../utils/syntheticJaw';
import { AnimationController } from '../../controllers/AnimationController';
import { applyPosePreset, pickAnimationClip } from '../../utils/posePresets';
import { loadClipsForPresets, presetMapFrom } from '../../utils/animationLibrary';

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
  const size = box.getSize(new THREE.Vector3());
  model.position.x -= center.x;
  model.position.z -= center.z;
  model.position.y -= box.min.y;
  const maxDimension = Math.max(size.x, size.y, size.z);
  if (maxDimension > 0) {
    const baseScale = 1 / maxDimension;
    model.scale.setScalar(baseScale * 2.2);
  }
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

  // subtitle (default)
  return (
    <div className="pointer-events-none absolute inset-x-0 bottom-44 z-20 flex justify-center px-4">
      <div className="max-w-lg rounded-lg bg-gray-900/70 px-4 py-2 text-center text-sm font-medium text-white backdrop-blur-sm">
        {text}
      </div>
    </div>
  );
}

// Lip sync for an AR avatar. Avatars with no mouth morphs and no jaw bone
// (Meshy and other AI-generated rigs) get the same runtime jaw the editor
// injects in SceneCanvas — without it the mouth moved in the preview but
// stayed shut in AR, because hasMouth was false and the analyser loop skipped.
// Call before posing the model, so the jaw is skinned against the rest pose.
export function createARLipSync(model, boneMapper) {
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

// Wraps an avatar's BoneMapper + AnimationController and applies pose presets,
// so an AR scene can animate/pose the avatar exactly like the editor 3D view.
// Host must call update(delta) each frame and dispose() on teardown.
export class ARPoseRig {
  constructor(gltf, model, motion = {}) {
    this.model = model;
    this.boneMapper = BoneMapper.fromGLTF(gltf);
    this.avatarClips = Array.isArray(gltf.animations) ? [...gltf.animations] : [];
    this.idleClip = this.avatarClips[0] || null;
    this.externalClips = {};
    this.controller = new AnimationController(model, this.avatarClips, this.boneMapper);
    this.preset = 'idle';
    this.setMotion(motion);
  }

  // How the person watching wants it to move — see useARViewer.
  setMotion({ pace = 1, calm = false }) {
    this.controller?.setPace(pace);
    this.controller?.setCalm(calm);
  }

  apply(preset) {
    this.preset = preset || 'idle';
    applyPosePreset(
      this.model,
      this.controller,
      this.idleClip,
      this.avatarClips,
      this.preset,
      this.boneMapper,
      this.externalClips,
    );
  }

  // Feeds the scene's narration text to the speaker gesture layer, so it can
  // accent sentences (see AnimationController.setNarrationText). Safe to call
  // on every render — it no-ops when the text hasn't changed.
  setNarrationText(text) {
    this.controller?.setNarrationText(text);
  }

  // Real per-sentence audio timing, when this scene has it — takes priority
  // over the text estimate above. See AnimationController.setNarrationTimeline.
  setNarrationTimeline(segments) {
    this.controller?.setNarrationTimeline(segments);
  }

  // Call every frame with the real <audio> element's currentTime while a
  // timeline is set (see setNarrationTimeline) — harmless no-op otherwise.
  setNarrationTime(sec) {
    this.controller?.setNarrationTime(sec);
  }

  // Fetches (or reuses) the clips a pose needs and adds them — never replaces
  // what the rig already has, so a scene that returns to an earlier pose finds
  // its clip still there. Re-applies the pose only if what it would play
  // changed. Returns a promise, for callers that want to wait.
  usePreset(preset) {
    const wanted = preset || 'idle';
    return loadClipsForPresets([wanted]).then((loaded) => {
      if (this.disposed) return;
      const before = pickAnimationClip(this.preset, this.idleClip, this.avatarClips, this.externalClips);
      presetMapFrom(loaded, this.externalClips);
      const fresh = loaded.map(({ clip }) => clip).filter((clip) => !this.avatarClips.some((c) => c.name === clip.name));
      if (!fresh.length) return;
      this.avatarClips.push(...fresh);
      this.controller.addClips(fresh);
      const after = pickAnimationClip(this.preset, this.idleClip, this.avatarClips, this.externalClips);
      if (after !== before) this.apply(this.preset);
    }).catch(() => {});
  }

  update(delta) {
    this.controller?.update(delta);
  }

  dispose() {
    this.disposed = true;
    this.controller?.dispose?.();
    this.controller = null;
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
  const playback = usePlayback(storyId, { voice, isReady: () => ready, language });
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
export function StoryOverlay({ story, storyId, compact = false, bare = false, barRef, onStart, container }) {
  const { t } = useTranslation();
  if (!storyId || !story.story) return null;

  if (!story.hasStarted) {
    return (
      <div className="pointer-events-auto absolute inset-0 z-30 flex items-center justify-center bg-gray-900/65 backdrop-blur-sm">
        <div className="mx-6 w-full max-w-sm rounded-2xl border border-white/10 bg-gray-900/90 p-6 text-center">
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
                  className="w-full py-3 flex items-center justify-center gap-2 rounded-xl bg-cyan-700 hover:bg-cyan-600 active:scale-[0.98] text-white font-semibold transition-all"
                >
                  <Icon name="play" className="w-4 h-4" />
                  {t('viewerListenIn', { language: languageName(lang) })}
                </button>
              ))}
            </div>
          ) : (
          <button
            onClick={() => onStart()}
            className="w-full py-3 flex items-center justify-center gap-2 rounded-xl bg-cyan-700 hover:bg-cyan-600 active:scale-[0.98] text-white font-semibold transition-all"
          >
            <Icon name="play" className="w-4 h-4" />
            {t('arStartStory')}
          </button>
          )}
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
