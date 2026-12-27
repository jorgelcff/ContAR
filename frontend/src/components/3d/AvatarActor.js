import { AnimationController } from '../../controllers/AnimationController';
import { LipSyncController } from '../../controllers/LipSyncController';
import { BoneMapper } from '../../utils/BoneMapper';
import { applyPosePreset, pickAnimationClip } from '../../utils/posePresets';
import { loadClipsForPresets, presetMapFrom } from '../../utils/animationLibrary';
import { injectSyntheticJaw } from '../../utils/syntheticJaw';
import { MouthShapes } from '../../utils/mouthShapes';
import { FaceMood, moodFor } from '../../utils/faceMood';
import { injectMood } from '../../utils/syntheticMood';
import { headTurnToward } from '../../utils/dialogue';
import { openArms } from '../../utils/openArms';
import * as THREE from 'three';

const UP = new THREE.Vector3(0, 1, 0);
const scratch = {
  head: new THREE.Vector3(),
  parent: new THREE.Quaternion(),
  turn: new THREE.Quaternion(),
  model: new THREE.Quaternion(),
  euler: new THREE.Euler(0, 0, 0, 'YXZ'),
};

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
    // Before the jaw, the rest pose and the clips, which all count from it.
    openArms(model, this.boneMapper);

    // The mouth first, so a synthetic jaw is skinned against the rest pose,
    // before any clip has moved the head.
    injectMood(model, this.boneMapper);
    this.lipSync = new LipSyncController(model);
    this.mood = new FaceMood(this.lipSync._morphTargets, this.vrm);
    this.face = '';
    this.talking = false;
    this.syntheticJaw = null;
    this.shapes = null;
    this.saysSounds = false;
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
    // Listening (docs/historias-interativas.md, section 5): the head turns
    // toward whoever is speaking. Applied after the clips each frame and taken
    // back before the next, so a clip that leaves the head alone never adds
    // the turn up frame after frame.
    this.listenTarget = null;
    this.headYaw = 0;
    this.headSaved = null;
    this.still = false;
  }

  /**
   * Turn the head toward a point in the world, the speaker's head; null turns
   * it back. `still` (reduced motion, calm mode) turns at once instead of easing.
   */
  listenTo(target, { still = false } = {}) {
    this.listenTarget = target || null;
    this.still = still;
  }

  /** Where the head is, in the world: what a listener turns toward. */
  headPosition(out = new THREE.Vector3()) {
    const head = this.boneMapper?.get('head');
    if (head) return head.getWorldPosition(out);
    return this.model.getWorldPosition(out).setY(out.y + 1.6);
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

  /**
   * The face the author chose (utils/faceMood.js), or '' for the pose's own.
   * Called with the pose too, for a host that moves the body by itself.
   */
  feel(face = this.face, preset = this.preset) {
    this.face = face || '';
    this.preset = preset || 'idle';
    this.mood.set(moodFor(this.preset, this.face));
  }

  apply(preset) {
    this.preset = preset || 'idle';
    this.feel();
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

  /**
   * One frame of speech (utils/speechMouth.js): the shape of a sound, or with
   * sound null just how open. A change from one to the other starts from a
   * closed mouth, because each moves shapes the other never puts back.
   */
  say({ sound, level }, delta) {
    if (!this.lipSync?.hasMouth) return;
    this.talking = sound === null ? level > 0.02 : sound !== 'X';
    this.mood.lift();
    this._speak(sound, level, delta);
    this.mood.lay();
  }

  _speak(sound, level, delta) {
    const bySound = sound !== null;
    if (bySound !== this.saysSounds) {
      this.saysSounds = bySound;
      if (bySound) this.lipSync.resetMouth();
      else this.shapes?.reset();
    }
    if (!bySound) { this.setMouth(level); return; }
    if (!this.shapes) this.shapes = new MouthShapes(this.lipSync);
    this.shapes.update(delta, sound, level);
  }

  /** Whether a sound's shape is still on the face. */
  get mouthOpenBySound() { return Boolean(this.saysSounds && this.shapes?.isOpen); }

  update(delta) {
    const head = this.boneMapper?.get('head');
    if (head && this.headSaved) {
      head.quaternion.copy(this.headSaved);
      this.headSaved = null;
    }
    this.controller?.update(delta);
    this.mood.update(delta, this.talking);
    if (head) this._turnHead(head, delta);
  }

  _turnHead(head, delta) {
    let wanted = 0;
    if (this.listenTarget) {
      head.getWorldPosition(scratch.head);
      this.model.getWorldQuaternion(scratch.model);
      const facing = scratch.euler.setFromQuaternion(scratch.model, 'YXZ').y;
      wanted = headTurnToward(scratch.head, this.listenTarget, facing);
    }
    this.headYaw = this.still ? wanted : THREE.MathUtils.damp(this.headYaw, wanted, 4, delta || 0);
    if (Math.abs(this.headYaw) < 1e-4) { this.headYaw = 0; return; }
    this.headSaved = head.quaternion.clone();
    // A turn about the world's up axis, in the head's own parent space.
    (head.parent || this.model).getWorldQuaternion(scratch.parent);
    scratch.turn.setFromAxisAngle(UP, this.headYaw);
    const local = scratch.parent.clone().invert().multiply(scratch.turn).multiply(scratch.parent);
    head.quaternion.premultiply(local);
  }

  dispose() {
    this.disposed = true;
    this.controller?.dispose?.();
    this.controller = null;
    this.mood.lift();
    this.lipSync?.dispose?.();
    if (this.model?.userData?.__avatarActor === this) delete this.model.userData.__avatarActor;
  }
}
