import { AnimationController } from '../../controllers/AnimationController';
import { LipSyncController } from '../../controllers/LipSyncController';
import { BoneMapper } from '../../utils/BoneMapper';
import { applyPosePreset, pickAnimationClip } from '../../utils/posePresets';
import { loadClipsForPresets, presetMapFrom } from '../../utils/animationLibrary';
import { injectSyntheticJaw } from '../../utils/syntheticJaw';

/**
 * One character on stage: its model, skeleton, mouth, pose and movement.
 *
 * The editor's 3D view (components/3d/SceneCanvas.jsx), surface AR and quick AR
 * each set a model up on their own, and they had drifted: AR made the jaw after
 * the animation controller, the editor before; AR loaded clips per pose, the
 * editor through its own effect. A scene with two characters needs the same
 * setup twice in each of the three, so it lives here once
 * (docs/historias-interativas.md, section 5).
 *
 * What stays with the host: the renderer and scene, where the model stands,
 * and where the mouth's loudness comes from (an analyser, a decoded file).
 * Call update(delta) every frame and dispose() when the model leaves.
 */
export class AvatarActor {
  /**
   * @param {object} gltf   what GLTFLoader gave, for the bone map and clips
   * @param {object} [options]
   * @param {THREE.Object3D} [options.model]  defaults to gltf.scene
   * @param {{pace?: number, calm?: boolean}} [options.motion]
   * @param {THREE.AnimationClip[]} [options.extraClips]  added after the model's own
   * @param {THREE.AnimationClip|null} [options.idleClip]  defaults to the model's first clip
   * @param {object} [options.externalClips]  preset → clip, shared with the host
   * @param {(model: THREE.Object3D) => void} [options.beforeController]  runs
   *   once the mouth is in place and before any clip is bound (the editor
   *   photographs the rest pose there)
   */
  constructor(gltf, {
    model = gltf?.scene, motion = {}, extraClips = [], idleClip, externalClips = {}, beforeController,
  } = {}) {
    this.model = model;
    this.gltf = gltf;
    this.vrm = gltf?.userData?.vrm || null;
    this.boneMapper = BoneMapper.fromGLTF(gltf);

    // The mouth first, so a synthetic jaw is skinned against the rest pose,
    // before any clip has moved the head.
    this.lipSync = new LipSyncController(model);
    this.syntheticJaw = null;
    if (!this.lipSync.hasMouth) {
      const result = injectSyntheticJaw(model, this.boneMapper);
      if (result) {
        this.syntheticJaw = result;
        this.lipSync._jawBone = result.jawBone;
        this.lipSync._jawRestQuat = result.jawBone.quaternion.clone();
      }
    }
    // Lets a host that still asks for a lip sync of its own get this one
    // instead of a second jaw (see createARLipSync in pages/ar/arShared.jsx).
    model.userData.__avatarActor = this;
    beforeController?.(model);

    const own = Array.isArray(gltf?.animations) ? gltf.animations : [];
    this.ownClips = own;
    this.avatarClips = [...own, ...extraClips.filter((c) => !own.some((o) => o.name === c.name))];
    this.idleClip = idleClip === undefined ? (own[0] || null) : idleClip;
    this.externalClips = externalClips;
    this.controller = new AnimationController(model, this.avatarClips, this.boneMapper);
    if (this.idleClip && !this.avatarClips.includes(this.idleClip)) this.controller.addClips([this.idleClip]);
    this.preset = 'idle';
    this.setMotion(motion);
  }

  /** How the person watching wants it to move: see AnimationController.setPace and setCalm. */
  setMotion({ pace = 1, calm = false, timeScale, loopOnce } = {}) {
    const c = this.controller;
    if (!c) return;
    if (timeScale !== undefined) c.setTimeScale(timeScale);
    if (loopOnce !== undefined) c.setLoopOnce(loopOnce);
    c.setPace(pace);
    c.setCalm(calm);
  }

  apply(preset) {
    this.preset = preset || 'idle';
    applyPosePreset(this.model, this.controller, this.idleClip, this.avatarClips, this.preset, this.boneMapper, this.externalClips);
  }

  /**
   * Fetches (or reuses) the clips a pose needs and adds them, never replacing
   * what the actor already has, so a scene that returns to an earlier pose
   * finds its clip still there. Re-applies the pose only if what it would play
   * changed.
   */
  usePreset(preset) {
    const wanted = preset || 'idle';
    return loadClipsForPresets([wanted]).then((loaded) => {
      if (this.disposed) return;
      const before = pickAnimationClip(this.preset, this.idleClip, this.avatarClips, this.externalClips);
      presetMapFrom(loaded, this.externalClips);
      const fresh = loaded.map(({ clip }) => clip).filter((clip) => !this.avatarClips.some((c) => c.name === clip.name));
      if (fresh.length) {
        this.avatarClips.push(...fresh);
        this.controller.addClips(fresh);
      }
      const after = pickAnimationClip(this.preset, this.idleClip, this.avatarClips, this.externalClips);
      if (after !== before) this.apply(this.preset);
    }).catch(() => {});
  }

  /** The words being said, for the speaker gestures (AnimationController.setNarrationText). */
  setNarrationText(text) { this.controller?.setNarrationText(text); }

  /** Real per-sentence timing, when the recording has it. */
  setNarrationTimeline(segments) { this.controller?.setNarrationTimeline(segments); }

  /** The audio's position, every frame, while a timeline is set. */
  setNarrationTime(sec) { this.controller?.setNarrationTime(sec); }

  /** How open the mouth is, 0 to 1; 0 closes it. */
  setMouth(level) {
    if (!this.lipSync?.hasMouth) return;
    if (level > 0) this.lipSync.setMouthOpen(level);
    else this.lipSync.resetMouth();
  }

  update(delta) {
    this.controller?.update(delta);
  }

  dispose() {
    this.disposed = true;
    this.controller?.dispose?.();
    this.controller = null;
    this.lipSync?.dispose?.();
    if (this.model?.userData?.__avatarActor === this) delete this.model.userData.__avatarActor;
  }
}
