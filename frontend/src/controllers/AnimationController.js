import * as THREE from 'three';
import { AidHold } from '../utils/bodyAids';
import { trunkOf } from '../utils/staticPoses';
import { isSpeakerPreset, resolveSpeakerStyle, SPEAKER_STYLES } from '../utils/speakerStyles';
import { retargetRotationTracks, bodyFrame, squaredUp } from '../utils/retarget';
import {
  buildNarrationPlan, buildNarrationPlanFromTimeline, variationAt, NEUTRAL_VARIATION,
} from '../utils/narrationGestures';

// A rig only gets full world-space retargeting when its bones genuinely rest in
// a different frame from the animation's own skeleton. Rigs on the Mixamo
// convention sit a few degrees apart (the bundled default_model's worst
// non-hips bone is 33°, both thumb knuckles), while FBX-converted libraries are
// off by 90–180° across most of the body — so these thresholds cleanly separate
// "already compatible, leave alone" from "needs rebuilding".
const FULL_RETARGET_MIN_ANGLE = THREE.MathUtils.degToRad(45);
const FULL_RETARGET_MIN_BONES = 3;

// Calm mode. Slow enough that an idle sway stops drawing the eye, not so slow
// that it looks frozen; gestures at a third of the neutral presenter's.
const CALM_PACE = 0.6;
const CALM_GESTURE_GAIN = 0.35;
const CALM_EASE_SECONDS = 1.5;
const CALM_LIFE = 0.4;

/**
 * The little that anyone moves while standing still, in degrees at a moment in
 * seconds: the chest breathes, the weight shifts, the head is never fixed. The
 * periods share no multiple, so it does not read as a loop. It used to be a
 * quarter of a degree of chest alone, and measured on the hands over four
 * seconds that came to nothing.
 */
const swing = (t, period, phase = 0) => Math.sin((2 * Math.PI * t) / period + phase);
const LIFE = {
  spine: (t) => [0, 1.1 * swing(t, 9.1, 1), 0.8 * swing(t, 7.3)],
  chest: (t) => [-1.1 * swing(t, 4.6), 0, 0],
  leftShoulder: (t) => [0, 0, 1.1 * swing(t, 4.6)],
  rightShoulder: (t) => [0, 0, -1.1 * swing(t, 4.6)],
  head: (t) => [0.8 * swing(t, 4.6) + 0.7 * swing(t, 6.1, 2), 1.7 * swing(t, 11.3, 0.5) - 1.1 * swing(t, 9.1, 1), 0.9 * swing(t, 8.2, 4)],
};

const getBoneName = (trackName) => trackName.split('.')[0];
const getProperty = (trackName) => trackName.split('.')[1];

/**
 * Records the rest rotation of every node in an animation GLB's own skeleton
 * onto the clip, so retargeting can tell how the clip's author oriented each
 * bone. Mixamo "without skin" exports carry the skeleton but no SkinnedMesh,
 * so the joints load as plain Object3D — hence traversing every node, not
 * just `isBone` ones.
 *
 * @param {THREE.AnimationClip|null} clip
 * @param {THREE.Object3D|null} sourceRoot  the loaded gltf.scene the clip came from
 */
export function attachSourceRestPose(clip, sourceRoot) {
  if (!clip || !sourceRoot) return clip;
  const rest = new Map();
  sourceRoot.traverse((node) => {
    if (!node.name) return;
    // Skip the wrapper Object3Ds above the skeleton (Scene, Armature): their
    // transforms apply to the whole rig, so they cancel out of every
    // rest-relative delta, and including them only risks pairing them with
    // unrelated nodes on the target side.
    const parent = node.parent?.name && node.parent.parent ? node.parent.name : null;
    rest.set(node.name, { quaternion: node.quaternion.clone(), parent });
  });
  clip.userData = clip.userData || {};
  clip.userData.sourceRestPose = rest;

  // Which way the clip's own character stands, so retargeting can rotate its
  // motion into the avatar's orientation (see bodyFrame in utils/retarget).
  // Measured in the loaded scene's space, which is the space the rest
  // rotations above accumulate into: the top-level wrappers are recorded with
  // no parent, and gltf.scene itself carries no transform.
  sourceRoot.updateMatrixWorld(true);
  const joint = (re) => {
    let found = null;
    sourceRoot.traverse((node) => { if (!found && re.test(node.name || '')) found = node; });
    return found ? new THREE.Vector3().setFromMatrixPosition(found.matrixWorld) : null;
  };
  clip.userData.sourceFrame = bodyFrame({
    hips: joint(/Hips$/),
    head: joint(/Head$/),
    leftUpLeg: joint(/LeftUpLeg$/),
    rightUpLeg: joint(/RightUpLeg$/),
  });
  return clip;
}

/** Shorter than this, a "clip" is really a pose exported as an animation. */
export const POSE_CLIP_MAX_SECONDS = 0.2;

/**
 * Turns a pose that was exported as a two-frame animation into a held pose.
 *
 * sad_pose.glb (since replaced) and sneak_pose.glb are 0.07 seconds long, and their two frames
 * sit 40° and 54° apart at the arm. The mixer loops every clip, so the
 * character snapped between the two about fourteen times a second — which read
 * as "moving much too fast" rather than as a pose. Holding the last frame is
 * what the file was for.
 *
 * Mutates and returns the clip. Real animations are left alone.
 */
export function holdPoseClip(clip) {
  if (!clip || !(clip.duration > 0) || clip.duration >= POSE_CLIP_MAX_SECONDS) return clip;
  clip.tracks = clip.tracks.map((track) => {
    const size = track.getValueSize();
    const last = track.values.slice(track.values.length - size);
    const values = new track.values.constructor(size * 2);
    values.set(last, 0);
    values.set(last, size);
    // Two identical keys a second apart: a still pose that loops harmlessly,
    // where a single key would leave the clip with no duration to loop over.
    return new track.constructor(track.name, [0, 1], values, track.getInterpolation());
  });
  clip.resetDuration();
  clip.userData = { ...(clip.userData || {}), heldPose: true };
  return clip;
}

/**
 * AnimationController — manages Three.js AnimationMixer with smooth crossfade,
 * idle animation looping, and procedural micro-animations (blink, breathing,
 * idle sway, speaker gestures).
 */
export class AnimationController {
  /**
   * @param {THREE.Object3D} model
   * @param {THREE.AnimationClip[]} clips
   * @param {import('../utils/BoneMapper').BoneMapper|null} boneMapper
   */
  constructor(model, clips = [], boneMapper = null) {
    this._model = model;
    this._boneMapper = boneMapper;
    this._mixer = new THREE.AnimationMixer(model);
    this._actions = new Map();
    this._boneNameSet = null; // lazily built, used to drop non-bone animation tracks
    this._boneByName = null;  // name → Bone, built alongside _boneNameSet
    this._currentAction = null;

    this._timeScale = 1;
    this._loopOnce = false;

    // Lazily computed correction for avatars whose hips bone has a non-identity
    // non-bone parent (e.g. Blender armature with pre-rotation). undefined = not
    // yet computed; null = no correction needed; Quaternion = correction to apply.
    this._hipsParentCorrection = undefined;

    // Ground clamping: keeps feet on the floor after Mixamo retargeting (position
    // tracks are dropped, so the hips Y oscillation that walk/run animations rely
    // on is missing — without correction the feet float above the ground plane).
    // undefined = not yet captured; null = no hips bone found; number = bind-pose Y.
    this._hipsRestY = undefined;
    // Bind-pose height of the lowest toe/foot bone above the model root (world Y).
    // The toe bone sits above the visual sole; using this offset makes the clamp
    // land the sole — not the toe joint — exactly on the ground plane.
    this._toeRestY = undefined;
    this._groundClampVec = new THREE.Vector3();

    // ── Circular motion (walk_circle) ────────────────────────
    // Procedural orbit applied on top of the in-place animation: the model
    // moves around a fixed center point and its Y rotation tracks the tangent.
    this._circularMotion = false;
    this._circleAngle    = 0;
    this._circleCenter   = new THREE.Vector3();
    this._circleBaseRotY = 0;
    this._circleRadius   = 0.8;              // metres — diameter ≈ 1.6 m
    this._circleSpeed    = Math.PI / 7;      // rad/s → full loop ≈ 14 s

    this._mixer.addEventListener('finished', () => {
      if (this._circularMotion) {
        this._model.position.x = this._circleCenter.x;
        this._model.position.z = this._circleCenter.z;
        this._model.rotation.y = this._circleBaseRotY;
        this._circularMotion = false;
      }
    });

    // ── Blink ────────────────────────────────────────────────
    this._blinkTimer = 0;
    this._blinkInterval = 2.5 + Math.random() * 4;
    this._blinkDuration = 0.1;
    this._blinkActive = false;
    this._blinkElapsed = 0;
    this._doubleBlink = false;   // flag: blink again shortly after
    this._doubleBlinkDelay = 0;
    this._blinkSetters = null;

    // ── Breathing ────────────────────────────────────────────
    this._breathTimer = 0;
    this._chestBase = null;
    this._living = null;
    this._lifeBones = null;

    // ── Speaker gestures ─────────────────────────────────────
    this._proceduralMode = 'default';
    this._speakerTime = 0;
    this._speakerBones = undefined;
    this._speakerStyle = SPEAKER_STYLES.speaker;

    // ── Narration-driven variation ────────────────────────────
    // A text-only accent layered on top of whichever speaker style is
    // active: setNarrationText() builds a per-sentence plan (see
    // narrationGestures.js), and _updateSpeakerGestures walks it using its
    // own clock — no audio wiring needed, just the scene's speech text.
    this._narrationText = '';
    this._narrationPlan = null;
    this._narrationClock = 0;
    this._narrationVariation = { gainMul: 1, tempoMul: 1, lateralBias: 0 };
    // Real per-sentence audio timing (e.g. Azure SentenceBoundary events),
    // when a scene has it — takes priority over the word-count estimate
    // above. Fed frame-by-frame from actual playback position rather than an
    // internal clock, via setNarrationTime(). See setNarrationTimeline().
    this._narrationRealPlan = null;
    this._narrationRealTime = 0;

    // ── What the person watching asked for ────────────────────
    // Apart from _timeScale, which is the author's and only reaches clips.
    this._pace = 1;
    this._calm = false;
    this._posed = false;
    this._easing = null;

    // Bind-pose local rotation of every bone, snapshotted before a single clip
    // has run. Retargeting needs it: Mixamo quaternions are authored against
    // Mixamo's own bone axes, so a rig whose bones rest in a different
    // orientation needs them rebased (see _retargetClip). Must be captured
    // before addClips() below, which retargets immediately.
    this._restPose = new Map();
    model.traverse((node) => {
      if (!node.isBone) return;
      let parent = node.parent;
      while (parent && !parent.isBone) parent = parent.parent;
      this._restPose.set(node.name, {
        quaternion: node.quaternion.clone(),
        parent: parent ? parent.name : null,
      });
    });
    this._targetFrame = this._computeTargetFrame();
    this._aid = new AidHold(model);

    this.addClips(clips);
  }

  get mixer() { return this._mixer; }

  addClips(clips = []) {
    for (let clip of clips) {
      if (!clip?.name) continue;
      clip = this._retargetClip(clip);
      const action = this._mixer.clipAction(clip);
      action.enabled = true;
      this._actions.set(clip.name.toLowerCase(), action);
    }
  }

  /**
   * Someone standing still faces the viewer, whichever way the recording was
   * turned (see turnedBy in utils/retarget). Only for standing: a walk in
   * circles or a dance turns on purpose.
   */
  _squareStance(clip) {
    if (!/idle|stand/i.test(clip?.name || '')) return clip;
    const at = clip.tracks.findIndex((t) => /hips\.quaternion$/i.test(t.name));
    if (at < 0) return clip;
    const name = getBoneName(clip.tracks[at].name);
    const from = clip.userData?.sourceRestPose;
    let rest = from?.get(name)?.quaternion;
    const above = new THREE.Quaternion();
    if (rest) {
      for (let up = from.get(name).parent; up && from.has(up); up = from.get(up).parent) above.premultiply(from.get(up).quaternion);
    } else {
      // The model's own clip: its skeleton is the one here.
      const hips = this._model.getObjectByName(name);
      rest = this._restPose?.get(name)?.quaternion;
      if (!hips || !rest) return clip;
      for (let up = hips.parent; up && up !== this._model; up = up.parent) above.premultiply(up.quaternion);
    }
    const values = squaredUp(clip.tracks[at].values, rest, above, clip.userData?.sourceFrame || (from ? null : this._targetFrame));
    if (values === clip.tracks[at].values) return clip;
    const squared = clip.clone();
    squared.userData = clip.userData;
    squared.tracks[at] = new THREE.QuaternionKeyframeTrack(clip.tracks[at].name, clip.tracks[at].times, values);
    return squared;
  }

  _retargetClip(clip) {
    clip = this._squareStance(clip);
    if (!this._boneMapper) return clip;

    // Create a copy of the clip so we don't mutate the original shared GLB data
    const retargetedClip = clip.clone();
    const _dbg = import.meta.env.DEV;


    // Build bone name set eagerly — needed both for remapping and for the filter below.
    if (!this._boneNameSet) {
      this._boneNameSet = new Set();
      this._boneByName = new Map();
      this._model.traverse((n) => {
        if (n?.isBone && n.name) {
          this._boneNameSet.add(n.name);
          this._boneByName.set(n.name, n);
        }
      });
      // Capture hips bind-pose local Y here, before any animation modifies it.
      if (this._hipsRestY === undefined) {
        const hipsBone = this._boneMapper?.get('hips');
        this._hipsRestY = hipsBone ? hipsBone.position.y : null;
      }
      // Capture bind-pose toe/foot height above the model root.
      // getWorldPosition works here because the hierarchy is complete even before
      // the model is added to the scene (updateWorldMatrix traverses up correctly).
      if (this._toeRestY === undefined) {
        const lToe = this._boneMapper?.get('leftToes')  ?? this._boneMapper?.get('leftFoot');
        const rToe = this._boneMapper?.get('rightToes') ?? this._boneMapper?.get('rightFoot');
        const mPos = new THREE.Vector3();
        const bPos = new THREE.Vector3();
        this._model.getWorldPosition(mPos);
        let minOff = Infinity;
        if (lToe) { lToe.getWorldPosition(bPos); minOff = Math.min(minOff, bPos.y - mPos.y); }
        if (rToe) { rToe.getWorldPosition(bPos); minOff = Math.min(minOff, bPos.y - mPos.y); }
        this._toeRestY = isFinite(minOff) ? minOff : 0;
      }
    }
    const boneNameSet = this._boneNameSet;
    const boneByName = this._boneByName;

    // Keep only quaternion tracks — position tracks encode Mixamo's skeleton proportions
    // (causes the "just a line" collapse bug) and scale tracks fight bind-pose scales.
    const trackCountBefore = retargetedClip.tracks.length;
    retargetedClip.tracks = retargetedClip.tracks.filter(
      (track) => getProperty(track.name) === 'quaternion',
    );

    // Remembers which source bone each renamed track came from, so the
    // rest-pose rebasing below can compare the two rigs bone by bone.
    const sourceBoneByTrack = new Map();

    retargetedClip.tracks.forEach((track) => {
      const oldBoneName = getBoneName(track.name);
      const property = getProperty(track.name);
      const lower = oldBoneName.toLowerCase();

      let standardName = null;

      // VRM standard: J_Bip_C_Hips, J_Bip_L_UpperArm, J_Bip_R_LowerLeg, etc.
      const VRM_MAP = {
        'j_bip_c_hips': 'hips',       'j_bip_c_spine': 'spine',
        'j_bip_c_chest': 'chest',      'j_bip_c_upperchest': 'chest',
        'j_bip_c_neck': 'neck',        'j_bip_c_head': 'head',
        'j_bip_l_shoulder': 'leftShoulder',  'j_bip_r_shoulder': 'rightShoulder',
        'j_bip_l_upperarm': 'leftUpperArm',  'j_bip_r_upperarm': 'rightUpperArm',
        'j_bip_l_lowerarm': 'leftLowerArm',  'j_bip_r_lowerarm': 'rightLowerArm',
        'j_bip_l_hand': 'leftHand',          'j_bip_r_hand': 'rightHand',
        'j_bip_l_upperleg': 'leftUpperLeg',  'j_bip_r_upperleg': 'rightUpperLeg',
        'j_bip_l_lowerleg': 'leftLowerLeg',  'j_bip_r_lowerleg': 'rightLowerLeg',
        'j_bip_l_foot': 'leftFoot',          'j_bip_r_foot': 'rightFoot',
        'j_bip_l_toebase': 'leftToes',       'j_bip_r_toebase': 'rightToes',
      };

      if (VRM_MAP[lower]) {
        standardName = VRM_MAP[lower];
      } else if (lower.includes('hips') || lower.includes('pelvis')) standardName = 'hips';
      // Mixamo spine hierarchy: Spine=lower, Spine1=chest, Spine2=upperChest.
      // Check most-specific suffixes first so 'spine1'/'spine2' don't fall into 'spine'.
      else if (lower.includes('spine2') || lower.includes('upperchest')) standardName = 'upperChest';
      else if (lower.includes('spine1') || lower.includes('chest')) standardName = 'chest';
      else if (lower.includes('spine')) standardName = 'spine';
      else if (lower.includes('neck')) standardName = 'neck';
      // Use word boundary so 'HeadTop_End' doesn't match here and falls through to direct matching.
      else if (/\bhead\b/.test(lower)) standardName = 'head';
      else if (lower.includes('leftshoulder') || lower.includes('l_shoulder')) standardName = 'leftShoulder';
      else if (lower.includes('leftarm') || lower.includes('left_arm') || lower.includes('l_upperarm')) standardName = 'leftUpperArm';
      else if (lower.includes('leftforearm') || lower.includes('left_forearm') || lower.includes('l_lowerarm')) standardName = 'leftLowerArm';
      // Word boundary: 'lefthand' must not match 'lefthandindex1' etc. (finger tracks).
      // Finger bones without a standard name fall through to direct matching below.
      else if (/\blefthand\b/.test(lower) || lower.includes('left_hand') || lower.includes('l_hand')) standardName = 'leftHand';
      else if (lower.includes('rightshoulder') || lower.includes('r_shoulder')) standardName = 'rightShoulder';
      else if (lower.includes('rightarm') || lower.includes('right_arm') || lower.includes('r_upperarm')) standardName = 'rightUpperArm';
      else if (lower.includes('rightforearm') || lower.includes('right_forearm') || lower.includes('r_lowerarm')) standardName = 'rightLowerArm';
      else if (/\brighthand\b/.test(lower) || lower.includes('right_hand') || lower.includes('r_hand')) standardName = 'rightHand';
      else if (lower.includes('leftupleg') || lower.includes('leftthigh') || lower.includes('l_upperleg')) standardName = 'leftUpperLeg';
      else if (lower.includes('leftleg') || lower.includes('leftcalf') || lower.includes('l_lowerleg')) standardName = 'leftLowerLeg';
      else if (lower.includes('leftfoot') || lower.includes('l_foot')) standardName = 'leftFoot';
      else if (lower.includes('lefttoebase') || lower.includes('lefttoe')) standardName = 'leftToes';
      else if (lower.includes('rightupleg') || lower.includes('rightthigh') || lower.includes('r_upperleg')) standardName = 'rightUpperLeg';
      else if (lower.includes('rightleg') || lower.includes('rightcalf') || lower.includes('r_lowerleg')) standardName = 'rightLowerLeg';
      else if (lower.includes('rightfoot') || lower.includes('r_foot')) standardName = 'rightFoot';
      else if (lower.includes('righttoebase') || lower.includes('righttoe')) standardName = 'rightToes';

      if (standardName) {
        const mappedBone = this._boneMapper.get(standardName);
        if (mappedBone) {
          track.name = `${mappedBone.name}.${property}`;
          sourceBoneByTrack.set(track.name, oldBoneName);
        }
      } else {
        // No standard-name match — try direct bone-name lookup by stripping the Mixamo prefix.
        // This correctly routes finger bones (LeftHandIndex1…4), toe ends, and any extras
        // without collapsing them all onto the nearest parent bone.
        //
        // IMPORTANT: only apply when the matched avatar bone has a bone parent.
        // Root / Armature bones sit at the top of the hierarchy (non-bone parent) and
        // must NOT be targeted here — doing so routes Root.quaternion tracks to the
        // avatar's Root bone and rotates the entire character sideways.
        const stripped = oldBoneName.replace(/^mixamorig:?/i, '');
        const directName = boneNameSet.has(`mixamorig${stripped}`)
          ? `mixamorig${stripped}`
          : boneNameSet.has(stripped) ? stripped : null;

        if (directName && boneByName.get(directName)?.parent?.isBone) {
          track.name = `${directName}.${property}`;
          sourceBoneByTrack.set(track.name, oldBoneName);
        }
        // Otherwise leave unchanged — the boneNameSet filter below will drop it.
      }
    });

    // Drop tracks targeting non-bone nodes (e.g. 'Armature.quaternion' in some exports).
    retargetedClip.tracks = retargetedClip.tracks.filter(
      (track) => boneNameSet.has(getBoneName(track.name)),
    );

    // FIX FOR VRM: Mixamo animations often contain a 90-degree X-axis rotation on the Hips 
    // to compensate for their Armature export rotation. VRM models do not have this armature, 
    // so applying Mixamo Hips quaternions directly makes the VRM character lie face down or float horizontally.
    // Safest strategy: for VRM, drop the Hips track. The character stays perfectly upright 
    // anchored to its native rest pose, while the spine and all limbs animate correctly.
    if (this._boneMapper && this._boneMapper.source === 'vrm') {
      const hipsBone = this._boneMapper.get('hips');
      if (hipsBone) {
        retargetedClip.tracks = retargetedClip.tracks.filter(
          (track) => track.name !== `${hipsBone.name}.quaternion`
        );
      }
    }

    // ── Full hierarchical retargeting (rigs off the Mixamo convention) ───────
    // Everything above only *renames* tracks, which copies Mixamo's quaternions
    // onto the avatar verbatim. That is correct only while the avatar rests the
    // way Mixamo does — Avaturn and Ready Player Me do, FBX-converted libraries
    // (VALID, many CC0 packs) do not: their bones rest 90–180° away, so the
    // copied rotations land in the wrong frame and the character folds up.
    //
    // For those rigs, transfer each bone's world-space motion instead of its raw
    // local value (see utils/retarget.js). Rigs that already match keep the
    // legacy path below untouched, so their behaviour is unchanged by
    // construction rather than by luck.
    const usedFullRetarget = this._applyFullRetarget(
      clip, retargetedClip, sourceBoneByTrack, _dbg,
    );

    // ── Hips parent-rotation correction ──────────────────────────────────────
    // Gallery/Studio avatars (Blender-exported) often have a non-bone Armature
    // Object3D sitting above mixamorigHips with a non-identity local rotation.
    // Mixamo animation quaternions assume that parent = identity, so in a rotated
    // parent space the entire skeleton plays in the wrong coordinate frame —
    // visible as the torso pitching forward and legs appearing to go upward.
    //
    // Fix: for every keyframe Q in the hips quaternion track, apply:
    //   Q_corrected = R_parent^-1 * Q
    // so that the resulting world rotation matches the animation's intent.
    if (!usedFullRetarget && this._hipsParentCorrection === undefined) {
      this._hipsParentCorrection = this._computeHipsParentCorrection();
    }
    if (!usedFullRetarget && this._hipsParentCorrection) {
      const hipsBone = this._boneMapper.get('hips');
      if (hipsBone) {
        const hipsTrackName = `${hipsBone.name}.quaternion`;
        const corr = this._hipsParentCorrection;
        retargetedClip.tracks.forEach((track) => {
          if (track.name !== hipsTrackName) return;
          const vals = track.values;
          const q = new THREE.Quaternion();
          for (let i = 0; i < vals.length; i += 4) {
            q.set(vals[i], vals[i + 1], vals[i + 2], vals[i + 3]);
            q.premultiply(corr); // R_parent^-1 * Q
            vals[i] = q.x; vals[i + 1] = q.y; vals[i + 2] = q.z; vals[i + 3] = q.w;
          }
        });
      }
    }

    // ── Blender-convention hips rotation detection (non-VRM) ─────────────────
    // Some Mixamo GLB exports bake a ~90° X rotation into the hips quaternion
    // track to compensate for Blender's Y↑→Z↑ axis convention. When the avatar's
    // armature parent has an identity rotation (so _hipsParentCorrection = null),
    // this rotation goes uncorrected and the character lies flat on its side.
    // Detection: if the majority of sampled keyframes have |euler.x| > 45°
    // AFTER any parent correction, the track is incompatible → drop it so the
    // character keeps its upright bind-pose hips orientation.
    // Skipped after a full retarget — that path drops the hips track itself.
    if (!usedFullRetarget && this._boneMapper && this._boneMapper.source !== 'vrm') {
      const hipsBone = this._boneMapper.get('hips');
      if (hipsBone) {
        const hipsTrackName = `${hipsBone.name}.quaternion`;
        const hipsTrack = retargetedClip.tracks.find((t) => t.name === hipsTrackName);
        if (hipsTrack && hipsTrack.values.length >= 4) {
          const keyCount = hipsTrack.values.length / 4;
          const step = Math.max(1, Math.floor(keyCount / 6));
          const _tmpQ = new THREE.Quaternion();
          const _tmpE = new THREE.Euler();
          let largeX = 0, total = 0;
          for (let k = 0; k < keyCount; k += step) {
            const i = k * 4;
            _tmpQ.set(hipsTrack.values[i], hipsTrack.values[i + 1], hipsTrack.values[i + 2], hipsTrack.values[i + 3]).normalize();
            _tmpE.setFromQuaternion(_tmpQ, 'XYZ');
            if (Math.abs(_tmpE.x) > Math.PI / 4) largeX++;
            total++;
          }
          if (largeX > total * 0.5) {
            retargetedClip.tracks = retargetedClip.tracks.filter((t) => t.name !== hipsTrackName);
            if (_dbg) console.log(`[AnimCtrl] "${clip.name}": dropped hips.quaternion — Blender-convention ~90° X rotation detected`);
          }
        }
      }
    }

    if (_dbg) {

      console.groupCollapsed(`[AnimCtrl] retarget "${clip.name}" — mapper: ${this._boneMapper.source} (${this._boneMapper.resolvedCount} bones)`);
       
      console.log(`tracks: ${trackCountBefore} total → ${retargetedClip.tracks.length} surviving`);
       
      console.log('surviving tracks:', retargetedClip.tracks.map((t) => t.name));
       
      console.log('avatar bones:', [...boneNameSet].sort().join(', '));
       
      console.groupEnd();
    }

    return retargetedClip;
  }

  /**
   * Rewrites `retargetedClip`'s tracks by transferring world-space motion from
   * the clip's own skeleton onto this avatar — but only for rigs that actually
   * need it. Returns true when it ran, so the caller can skip the legacy hips
   * workarounds it supersedes.
   */
  /**
   * The avatar's body orientation in the space its rest rotations accumulate
   * into. _restPose records bones only, so the hips' non-bone parent (the
   * Armature, and whatever transform the author gave the model in the scene)
   * is outside it — joint positions are brought into that parent's frame for
   * the two sides to be compared like for like.
   */
  _computeTargetFrame() {
    const bm = this._boneMapper;
    const hips = bm?.get('hips');
    if (!hips) return null;
    this._model.updateMatrixWorld(true);
    let base = hips.parent;
    while (base && base.isBone) base = base.parent;
    const toBase = base ? new THREE.Matrix4().copy(base.matrixWorld).invert() : new THREE.Matrix4();
    const at = (name) => {
      const bone = bm.get(name);
      return bone ? new THREE.Vector3().setFromMatrixPosition(bone.matrixWorld).applyMatrix4(toBase) : null;
    };
    return bodyFrame({
      hips: at('hips'),
      head: at('head'),
      leftUpLeg: at('leftUpperLeg'),
      rightUpLeg: at('rightUpperLeg'),
    });
  }

  _applyFullRetarget(clip, retargetedClip, sourceBoneByTrack, _dbg) {
    const sourceRest = clip.userData?.sourceRestPose;
    if (!sourceRest?.size || !this._restPose?.size) return false;
    // VRM rigs have their own tuned path (hips dropped, native rest preserved);
    // leave them on it.
    if (this._boneMapper?.source === 'vrm') return false;

    const sourceOf = new Map();
    for (const track of retargetedClip.tracks) {
      const source = sourceBoneByTrack.get(track.name);
      if (source) sourceOf.set(getBoneName(track.name), source);
    }
    if (!sourceOf.size) return false;

    // Decide from the bones themselves, not the file's provenance: how many
    // rest orientations genuinely disagree? Hips is excluded because Mixamo
    // bakes a ~90° X offset into it on every export, so it differs even for
    // rigs that are otherwise a perfect match.
    const hipsName = this._boneMapper?.get('hips')?.name;
    let diverging = 0;
    for (const [targetName, sourceName] of sourceOf) {
      if (targetName === hipsName) continue;
      const source = sourceRest.get(sourceName);
      const target = this._restPose.get(targetName);
      if (!source || !target) continue;
      const dot = Math.min(1, Math.abs(source.quaternion.dot(target.quaternion)));
      if (2 * Math.acos(dot) > FULL_RETARGET_MIN_ANGLE) diverging++;
    }
    if (diverging < FULL_RETARGET_MIN_BONES) return false;

    const retargeted = retargetRotationTracks({
      tracks: retargetedClip.tracks.map((t) => ({
        name: getBoneName(t.name), times: t.times, values: t.values,
      })),
      sourceOf,
      sourceRest,
      targetRest: this._restPose,
      sourceFrame: clip.userData?.sourceFrame || null,
      targetFrame: this._targetFrame || null,
      anchored: hipsName || null,
    });
    if (!retargeted) return false;

    // Anchor the hips at the avatar's own rest, exactly as the legacy path
    // already does for every other rig. Retargeting the hips faithfully is
    // technically more correct — it reproduces the clip's weight shift — but a
    // Mixamo idle pitches the pelvis forward, which cascades into a stooped
    // head and a stance with the feet drawn together. Verified by forcing the
    // bundled default_model down this path: with the hips track kept it
    // stooped just like the FBX rigs did, and dropping it restored the upright
    // stance the legacy path produces.
    const hipsTrack = hipsName ? `${hipsName}.quaternion` : null;
    if (hipsTrack) {
      retargetedClip.tracks = retargetedClip.tracks.filter((t) => t.name !== hipsTrack);
    }

    const byName = new Map(retargeted.map((t) => [t.name, t]));
    retargetedClip.tracks.forEach((track) => {
      const next = byName.get(getBoneName(track.name));
      if (!next) return;
      track.times = next.times;
      track.values = next.values;
    });
    retargetedClip.resetDuration();

    if (_dbg) {
      console.log(`[AnimCtrl] "${clip.name}": full retarget — ${diverging} bone(s) rest off the source convention`);
    }
    return true;
  }

  play(clipOrName, fadeDuration = 0.4, { retarget = true } = {}) {
    // Determine the clip name before resolving the action so we can toggle
    // circular motion even when the same action is already current.
    const nameHint = (clipOrName instanceof THREE.AnimationClip)
      ? (clipOrName.name ?? '')
      : String(clipOrName ?? '');

    let action;
    if (clipOrName instanceof THREE.AnimationClip) {
      // retarget=false plays the clip exactly as authored — used for a model's
      // OWN embedded animations (finger/eye poses, etc.), which already target
      // its skeleton. Running them through _retargetClip (built for foreign
      // Mixamo clips) drops/misroutes tracks and mangles the body.
      const clip = retarget ? this._retargetClip(clipOrName) : clipOrName;
      action = this._mixer.clipAction(clip);
      action.enabled = true;
      this._actions.set(clip.name.toLowerCase(), action);
    } else {
      action = this._findAction(nameHint.toLowerCase());
    }
    if (!action) return false;

    // ── Circular motion: enable for walk_circle, disable for everything else ──
    const wantsCircle = /walk.?circle|circle.?walk/i.test(nameHint);
    if (wantsCircle && !this._circularMotion) {
      this._circularMotion = true;
      this._circleAngle    = 0;
      this._circleCenter.copy(this._model.position);
      this._circleBaseRotY = this._model.rotation.y;
    } else if (!wantsCircle) {
      if (this._circularMotion) {
        // Restore model to the circle's conceptual center so it doesn't
        // snap to an arbitrary orbit position when switching to another pose.
        this._model.position.x = this._circleCenter.x;
        this._model.position.z = this._circleCenter.z;
        this._model.rotation.y = this._circleBaseRotY;
      }
      this._circularMotion = false;
    }

    if (action === this._currentAction) return true;
    action.reset();
    action.enabled = true;
    action.setEffectiveTimeScale(this._timeScale);
    action.setEffectiveWeight(1);
    action.setLoop(
      this._loopOnce ? THREE.LoopOnce : THREE.LoopRepeat,
      Infinity,
    );
    action.clampWhenFinished = this._loopOnce;
    if (this._currentAction) {
      this._currentAction.crossFadeTo(action, fadeDuration, true);
    } else {
      action.fadeIn(fadeDuration);
    }
    action.play();
    this._currentAction = action;
    return true;
  }

  /** Set playback speed for current and future actions (0.1 – 4). */
  setTimeScale(scale) {
    this._timeScale = Math.max(0.1, Math.min(4, Number(scale) || 1));
    if (this._currentAction) {
      this._currentAction.setEffectiveTimeScale(this._timeScale);
    }
  }

  /** Toggle between looping forever (false) and playing once (true). */
  setLoopOnce(loopOnce) {
    this._loopOnce = Boolean(loopOnce);
    if (this._currentAction) {
      this._currentAction.setLoop(
        this._loopOnce ? THREE.LoopOnce : THREE.LoopRepeat,
        Infinity,
      );
      this._currentAction.clampWhenFinished = this._loopOnce;
      if (!this._loopOnce) {
        // Restart if the one-shot had already finished
        this._currentAction.reset().play();
      }
    }
  }

  stopAll() {
    this._mixer.stopAllAction();
    this._living = null;
    this._chestBase = null;
    this._currentAction = null;
    // Restore hips bind-pose Y so static poses display correctly after animation stops.
    if (typeof this._hipsRestY === 'number') {
      const hipsBone = this._boneMapper?.get('hips');
      if (hipsBone) hipsBone.position.y = this._hipsRestY;
    }
    // Restore model to orbit center and disable circular motion.
    if (this._circularMotion) {
      this._model.position.x = this._circleCenter.x;
      this._model.position.z = this._circleCenter.z;
      this._model.rotation.y = this._circleBaseRotY;
      this._circularMotion = false;
    }
  }

  /**
   * @param {string} mode 'default', or any presenter preset (see
   *   utils/speakerStyles) — 'speaker', 'speaker_wide', 'speaker_left',
   *   'speaker_right'. The variants share one gesture routine and differ only
   *   in how broadly and which way it plays.
   */
  setProceduralMode(mode = 'default') {
    const speaker = isSpeakerPreset(mode);
    const normalized = speaker ? String(mode).toLowerCase() : 'default';
    if (this._proceduralMode === normalized) return;
    // Switching between two presenter styles still has to put the bones back
    // where the base pose left them, or the offsets compound.
    if (isSpeakerPreset(this._proceduralMode)) {
      this._resetSpeakerBones();
      this._speakerTime = 0;
    }
    this._proceduralMode = normalized;
    this._speakerStyle = resolveSpeakerStyle(normalized);
    if (speaker) this._speakerBones = undefined;
  }

  /**
   * Feeds the current scene's speech text in so the speaker gesture layer can
   * accent it (see narrationGestures.js) — bigger/quicker on an exclamation,
   * calmer on a short line, and so on across the narration. A no-op when the
   * text hasn't actually changed, so callers can invoke this on every render
   * without resetting the narration clock mid-speech.
   */
  setNarrationText(text) {
    const next = String(text || '');
    if (next === this._narrationText) return;
    this._narrationText = next;
    this._narrationPlan = next ? buildNarrationPlan(next) : null;
    this._narrationClock = 0;
  }

  /**
   * Real per-sentence audio timing for the current narration (e.g. Azure's
   * SentenceBoundary events, persisted per scene — see backend
   * ttsController.buildSentenceTimeline). Takes priority over the
   * setNarrationText() word-count estimate whenever present; pass an empty
   * array/undefined to fall back to that estimate (e.g. a translation with no
   * timing of its own, or a scene recorded before this existed).
   * @param {Array<{start: number, end: number, text: string}>} segments
   */
  setNarrationTimeline(segments) {
    const plan = buildNarrationPlanFromTimeline(segments);
    this._narrationRealPlan = plan.length ? plan : null;
  }

  /**
   * The real playback position (seconds) that setNarrationTimeline's segments
   * are indexed against — call every frame with the actual <audio> element's
   * currentTime while a real timeline is set. Ignored (harmlessly) when it
   * isn't — see setNarrationText's own self-advancing clock for that case.
   */
  setNarrationTime(sec) {
    this._narrationRealTime = Number.isFinite(sec) ? sec : 0;
  }

  /** How fast everything moves — clips and gestures alike — for this viewer. */
  setPace(pace) {
    this._pace = Math.max(0.1, Math.min(4, Number(pace) || 1));
  }

  /**
   * Calm mode: the least movement that still reads as someone alive, and no
   * pose that snaps into the next. For viewers who find motion overwhelming,
   * or whose device asks for less of it.
   */
  setCalm(calm) {
    this._calm = Boolean(calm);
  }

  /**
   * Called before a pose replaces another. In calm mode the change is spread
   * over a second and a half; otherwise it lands at once, as it always has.
   * The first pose never eases: it would start from the bind pose, arms out.
   */
  easeFromCurrentPose() {
    const ease = this._calm && this._posed;
    this._posed = true;
    this._easing = ease ? { from: this._readPose(), target: null, elapsed: 0 } : null;
  }

  _readPose() {
    const bones = [];
    this._model.traverse((node) => {
      if (node.isBone) bones.push({ node, quaternion: node.quaternion.clone(), y: node.position.y });
    });
    return bones;
  }

  update(delta) {
    // The layers below build each frame on the one before, so they must find
    // the pose they left, not the blend that was drawn from it.
    const easing = this._easing;
    easing?.target?.forEach(({ node, quaternion, y }) => {
      node.quaternion.copy(quaternion);
      node.position.y = y;
    });

    // An author's fast-forward is exactly what calm mode is there to undo.
    const calming = this._calm ? CALM_PACE / Math.max(1, this._timeScale) : 1;
    const paced = delta * this._pace * calming;
    this._mixer.update(paced);
    this._groundClamp();
    this._updateCircularMotion(paced);
    this._updateBlink(delta);
    this._updateLiving(paced);
    this._updateBreathing(delta);
    this._updateSpeakerGestures(paced);
    // Last, so no layer above moves a hand off its cane or a leg off its chair.
    this._aid.update();

    if (easing) this._drawEasing(easing, delta);
  }

  _drawEasing(easing, delta) {
    easing.elapsed += delta;
    const t = Math.min(1, easing.elapsed / CALM_EASE_SECONDS);
    if (t >= 1) {
      this._easing = null;
      return;
    }
    easing.target = this._readPose();
    const k = t * t * (3 - 2 * t);
    easing.from.forEach(({ node, quaternion, y }, i) => {
      const target = easing.target[i];
      node.quaternion.copy(quaternion).slerp(target.quaternion, k);
      node.position.y = y + (target.y - y) * k;
    });
  }

  dispose() {
    this._mixer.stopAllAction();
    this._mixer.uncacheRoot(this._model);
  }

  // ── Private ───────────────────────────────────────────────────────────────

  /**
   * Procedural orbit for the walk_circle pose.
   * Moves the model along a circle of radius _circleRadius centred on _circleCenter,
   * and rotates it to always face the direction of travel (tangent to the circle).
   * Y position is intentionally left untouched — _groundClamp handles it.
   */
  _updateCircularMotion(delta) {
    if (!this._circularMotion || !this._currentAction) return;
    this._circleAngle += this._circleSpeed * delta;
    const r = this._circleRadius;
    const a = this._circleAngle;
    this._model.position.x = this._circleCenter.x + r * Math.sin(a);
    this._model.position.z = this._circleCenter.z + r * Math.cos(a);
    // Tangent direction: d/dθ (sin θ, cos θ) = (cos θ, -sin θ)
    // atan2(vx, vz) gives the Y-axis rotation that makes +Z face the velocity.
    this._model.rotation.y = this._circleBaseRotY + Math.atan2(Math.cos(a), -Math.sin(a));
  }

  /**
   * After the mixer updates quaternions (position tracks are dropped for Mixamo
   * retargeting), the hips Y no longer oscillates as the animation intended.
   * This causes feet to float above the ground plane during walk/run/dance clips.
   *
   * Fix: each frame, find the lowest foot world-Y and translate the hips bone so
   * the foot touches the model's ground (model root world-Y). Pure translation —
   * no IK solver needed.
   */
  _groundClamp() {
    // Whoever is seated is held up by the chair, not by their feet.
    if (!this._currentAction || !this._boneMapper || this._aid.seated) return;

    const hipsBone = this._boneMapper.get('hips');
    if (!hipsBone) { this._hipsRestY = null; return; }

    // Capture bind-pose local Y once, before any clamp offset accumulates.
    if (this._hipsRestY === undefined) {
      this._hipsRestY = hipsBone.position.y;
    }

    // Prefer toe bones (closer to the actual ground contact point) over ankle
    // bones. The ankle (leftFoot) sits ~8–12 cm above the sole; clamping the
    // ankle to groundY would push the sole that far below the floor.
    const lRef = this._boneMapper.get('leftToes')  ?? this._boneMapper.get('leftFoot');
    const rRef = this._boneMapper.get('rightToes') ?? this._boneMapper.get('rightFoot');
    if (!lRef && !rRef) return;

    const pos = this._groundClampVec;
    let minFootY = Infinity;
    if (lRef) { lRef.getWorldPosition(pos); minFootY = Math.min(minFootY, pos.y); }
    if (rRef) { rRef.getWorldPosition(pos); minFootY = Math.min(minFootY, pos.y); }
    if (!isFinite(minFootY)) return;

    // Ground level = model root world-Y (the container sits on the scene floor).
    this._model.getWorldPosition(pos);
    const groundY = pos.y;

    // _toeRestY is the bind-pose height of the toe/foot bone above the model root.
    // In bind pose the sole is at groundY while the toe bone is at groundY + _toeRestY,
    // so that is the correct target — not groundY itself.
    const toeRestY = this._toeRestY ?? 0;
    const floatDelta = minFootY - (groundY + toeRestY);
    if (Math.abs(floatDelta) > 0.0005) {
      hipsBone.position.y -= floatDelta;
    }
  }

  /**
   * Compute the inverse world quaternion of the first non-bone ancestor of the
   * hips bone. Gallery/Studio avatars exported from Blender often have an
   * Armature Object3D above the skeleton with a non-identity rotation. Mixamo
   * animation tracks assume parent=identity, so without correction the whole
   * skeleton plays in a rotated frame (torso forward, legs upward).
   * Returns a THREE.Quaternion correction or null if no correction is needed.
   */
  _computeHipsParentCorrection() {
    const hipsBone = this._boneMapper?.get('hips');
    if (!hipsBone) return null;

    // Walk up until we find a non-bone ancestor (the armature Object3D or scene root)
    let node = hipsBone.parent;
    while (node && node.isBone) node = node.parent;
    if (!node) return null;

    // We want the rotation of 'node' relative to this._model, NOT the world.
    // If we use getWorldQuaternion, we'll accidentally invert the user's manual 
    // container rotation (model.rotation, Math.PI VRM corrections, etc), which
    // would bake incorrect opposite rotations into every animation clip!
    if (node === this._model) return null;

    const offsetQ = new THREE.Quaternion();
    let current = node;
    while (current && current !== this._model) {
      offsetQ.premultiply(current.quaternion);
      current = current.parent;
    }

    const eps = 1e-4;
    const isIdentity =
      Math.abs(offsetQ.x) < eps &&
      Math.abs(offsetQ.y) < eps &&
      Math.abs(offsetQ.z) < eps; // w ≈ 1 follows automatically
    if (isIdentity) return null;

    if (import.meta.env.DEV) {
       
      console.log(
        `[AnimCtrl] hips parent "${node.name}" has non-identity internal rotation`,
        offsetQ,
        "→ applying correction",
      );
    }
    return offsetQ.invert();
  }

  _findAction(key) {
    if (this._actions.has(key)) return this._actions.get(key);
    for (const [name, action] of this._actions) {
      if (name.includes(key) || key.includes(name)) return action;
    }
    return null;
  }

  // ── Blink ─────────────────────────────────────────────────────────────────

  _updateBlink(delta) {
    const setters = this._getBlinkSetters();
    if (!setters.length) return;

    this._blinkTimer += delta;

    // Handle double-blink countdown
    if (this._doubleBlink) {
      this._doubleBlinkDelay -= delta;
      if (this._doubleBlinkDelay <= 0) {
        this._doubleBlink = false;
        this._blinkActive = true;
        this._blinkElapsed = 0;
      }
    }

    // Trigger new blink
    if (!this._blinkActive && !this._doubleBlink && this._blinkTimer >= this._blinkInterval) {
      this._blinkActive = true;
      this._blinkElapsed = 0;
      this._blinkTimer = 0;
      this._blinkInterval = 2.5 + Math.random() * 4;

      // 25% chance of a double blink
      if (Math.random() < 0.25) {
        this._doubleBlink = true;
        this._doubleBlinkDelay = 0.18 + Math.random() * 0.1;
      }
    }

    if (this._blinkActive) {
      this._blinkElapsed += delta;
      const t = this._blinkElapsed / this._blinkDuration;
      // Fast close, slow open (more natural than symmetric triangle)
      const closePhase = Math.min(1, t / 0.35);
      const openPhase = Math.max(0, (t - 0.35) / 0.65);
      const weight = closePhase < 1 ? closePhase : 1 - openPhase;
      for (const set of setters) set(Math.min(1, Math.max(0, weight)));
      if (this._blinkElapsed >= this._blinkDuration) {
        for (const set of setters) set(0);
        this._blinkActive = false;
      }
    }
  }

  _getBlinkSetters() {
    if (this._blinkSetters !== null) return this._blinkSetters;
    const setters = [];
    this._model.traverse((node) => {
      if (!node.isMesh || !node.morphTargetDictionary) return;
      for (const k of Object.keys(node.morphTargetDictionary).filter((n) => /blink/i.test(n))) {
        const idx = node.morphTargetDictionary[k];
        setters.push((v) => { node.morphTargetInfluences[idx] = v; });
      }
    });
    this._blinkSetters = setters;
    return setters;
  }

  // ── Breathing ─────────────────────────────────────────────────────────────

  /**
   * What a pose made in code needs to be more than a photograph: the two ends
   * of its movement and how it goes between them (utils/staticPoses.js).
   */
  setLiving({ from, to, beat }) {
    const moving = [...from].filter(([bone, a]) => Math.abs(a.dot(to.get(bone))) < 0.9999999);
    const bones = new Map(moving.map(([bone, a]) => [bone, { a, b: to.get(bone) }]));
    // Read before any breath is added, so a pose never inherits the last one's
    // chest: it did, and a bow after another pose came out upright.
    for (const { bone } of this._alive()) {
      if (!bones.has(bone)) bones.set(bone, { a: bone.quaternion.clone(), b: null });
    }
    this._living = { bones: [...bones].map(([bone, ends]) => ({ bone, ...ends })), beat, time: 0 };
  }

  /** The bones LIFE moves, on this skeleton: see trunkOf. */
  _alive() {
    if (!this._lifeBones) {
      const trunk = trunkOf(this._boneMapper);
      this._lifeBones = Object.entries(LIFE)
        .map(([name, move]) => ({ bone: name === 'spine' ? trunk : this._boneMapper?.get(name), move }))
        .filter(({ bone, move }) => bone?.parent && (move === LIFE.spine || bone !== trunk));
    }
    return this._lifeBones;
  }

  _updateLiving(delta) {
    const live = this._living;
    if (!live) return;
    live.time += delta * this._timeScale;
    this._breathTimer += delta;
    const { beat } = live;
    let share = 0;
    if (beat) {
      const over = this._loopOnce && live.time >= beat.period;
      share = this._calm || over ? beat.rest : THREE.MathUtils.clamp(beat.at(live.time % beat.period), 0, 1);
      if (live.share !== undefined) {
        // From wherever it was: calm mode turned on halfway through a wave.
        share = live.share + (share - live.share) * (1 - Math.exp(-delta / 0.05));
      }
      live.share = share;
    }
    for (const { bone, a, b } of live.bones) {
      bone.quaternion.copy(a);
      if (b) bone.quaternion.slerp(b, share);
    }

    const t = this._breathTimer;
    const amount = this._calm ? CALM_LIFE : 1;
    const model = this._model.getWorldQuaternion(new THREE.Quaternion());
    const parent = new THREE.Quaternion();
    const turn = new THREE.Quaternion();
    for (const { bone, move } of this._alive()) {
      const [x, y, z] = move(t).map((deg) => THREE.MathUtils.degToRad(deg * amount));
      turn.setFromEuler(new THREE.Euler(x, y, z)).premultiply(model).multiply(model.clone().invert());
      bone.parent.getWorldQuaternion(parent);
      bone.quaternion.premultiply(parent.clone().invert().multiply(turn).multiply(parent));
    }
  }

  _updateBreathing(delta) {
    // Clips already move the chest, and a pose made in code breathes in
    // _updateLiving: this is for the presenter, whose gestures leave it alone.
    if (this._currentAction !== null || this._living) return;
    const chest = this._boneMapper?.get('chest');
    if (!chest || chest === this._boneMapper?.get('spine')) return;
    if (!this._chestBase) this._chestBase = chest.quaternion.clone();
    this._breathTimer += delta;
    const breath = Math.sin(this._breathTimer * 0.44 * Math.PI) * 0.009;
    chest.quaternion.copy(this._chestBase).multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(breath, 0, 0)));
  }

  // ── Speaker gestures ──────────────────────────────────────────────────────

  _updateSpeakerGestures(delta) {
    if (!isSpeakerPreset(this._proceduralMode)) return;
    const bones = this._getSpeakerBones();
    if (!bones) return;

    // Narration clock only advances while actually gesturing as a speaker —
    // switching to another pose pauses it rather than losing the sentence
    // position. Smoothed (not snapped) so a sentence boundary nudges the
    // gesture rather than popping it. Only used as a fallback: real audio
    // timing (setNarrationTimeline + setNarrationTime), when present, takes
    // priority and needs no clock of its own — it's told the actual time.
    this._narrationClock += delta;
    const target = this._calm
      ? NEUTRAL_VARIATION
      : this._narrationRealPlan
      ? variationAt(this._narrationRealPlan, this._narrationRealTime)
      : this._narrationPlan
        ? variationAt(this._narrationPlan, this._narrationClock)
        : NEUTRAL_VARIATION;
    const smoothing = 1 - Math.exp(-delta / 0.6);
    this._narrationVariation.gainMul += (target.gainMul - this._narrationVariation.gainMul) * smoothing;
    this._narrationVariation.tempoMul += (target.tempoMul - this._narrationVariation.tempoMul) * smoothing;
    this._narrationVariation.lateralBias += (target.lateralBias - this._narrationVariation.lateralBias) * smoothing;

    const style = this._calm
      ? { ...this._speakerStyle, gain: Math.min(this._speakerStyle.gain, CALM_GESTURE_GAIN), lateral: 0 }
      : this._speakerStyle;
    // Hard ceiling regardless of inputs: keeps the gesture layer inside the
    // "arms never reach full span" bound the presenter-stance tests pin for
    // every style, even when a narration accent stacks on top of speaker_wide
    // or speaker_excited's own already-elevated gain.
    const g = Math.min(style.gain * this._narrationVariation.gainMul, 1.9);
    const tempo = style.tempo * this._narrationVariation.tempoMul;
    const lateral = THREE.MathUtils.clamp(
      style.lateral + this._narrationVariation.lateralBias, -1.5, 1.5,
    );
    this._speakerTime += delta * tempo;
    const t = this._speakerTime;

    // Addressing one side: the head and torso turn that way and the near arm
    // opens out. An arm moving on its own does not read as gesturing in a
    // direction — the turn is what sells it, so both happen together.
    const turn = 0.20 * lateral;
    const openLeft = 0.18 * Math.max(0, lateral);   // character's left
    const openRight = 0.18 * Math.max(0, -lateral);

    // Helper: layered organic sine using golden ratio (φ) and silver ratio (δ)
    // φ = 1.618…  δ = 2.414…   These are incommensurable with each other and with 1.
    const φ = 1.6180339887;
    const δ = 2.4142135623;

    const organic = (base, a1 = 0.5, a2 = 0.35, a3 = 0.15, phase = 0) =>
      a1 * Math.sin(t * base + phase) +
      a2 * Math.sin(t * base * φ + phase * 1.3) +
      a3 * Math.sin(t * base * δ + phase * 0.7);
    // The same, folded into [0, a1+a2+a3]: for motion that must only go one
    // way — an arm opening out, never swinging in through the body.
    const outward = (base, a1, a2, a3, phase) =>
      0.5 * ((a1 + a2 + a3) + organic(base, a1, a2, a3, phase));

    const applyOffset = (entry, x = 0, y = 0, z = 0) => {
      if (!entry?.bone) return;

      const qMixamo = new THREE.Quaternion().setFromEuler(
        new THREE.Euler(x, y, z, "XYZ"),
      );

      if (!entry.bone.userData.__restWorldQuat) {
        entry.bone.userData.__restWorldQuat = new THREE.Quaternion();
        entry.bone.getWorldQuaternion(entry.bone.userData.__restWorldQuat);
      }

      const Q_restWorld = entry.bone.userData.__restWorldQuat;
      const Q_restWorldInv = Q_restWorld.clone().invert();
      const qLocal = Q_restWorldInv.multiply(qMixamo).multiply(Q_restWorld);

      entry.bone.quaternion.copy(entry.baseQuat).multiply(qLocal);
    };

    // Amplitudes are what make the styles legible. They used to be 2–3° per
    // component, so the arms barely moved and "calm" and "excited" — which only
    // scale these — looked the same. Measured on the default avatar the hand
    // travelled 4, 10 and 17 cm over four seconds for calm, speaker and
    // excited. The beat now lives mostly in the forearms, where talking hands
    // actually move, and energy also lifts the hands: an excited speaker
    // gestures higher, a calm one lets them settle.
    // Head: nod + turn, asymmetric
    applyOffset(bones.head,
      organic(1.1, 0.030 * g, 0.018 * g, 0.010 * g, 0.0),        // nod
      turn + organic(0.7, 0.030 * g, 0.020 * g, 0.010 * g, 0.5), // turn
      organic(0.5, 0.012 * g, 0.006 * g, 0.006 * g, 1.2)         // tilt
    );

    // Neck: follows head slightly, offset phase
    applyOffset(bones.neck,
      organic(0.9, 0.012 * g, 0.007 * g, 0.004 * g, 0.3),
      turn * 0.35 + organic(0.6, 0.020 * g, 0.012 * g, 0.006 * g, 0.8),
      0
    );

    // Spine / torso sway — gives sense of weight and breath
    applyOffset(bones.spine,
      organic(0.4, 0.014 * g, 0.008 * g, 0.004 * g, 1.5),
      turn * 0.55 + organic(0.3, 0.010 * g, 0.006 * g, 0.003 * g, 2.0),
      organic(0.35, 0.006 * g, 0.003 * g, 0.002 * g, 0.4)
    );

    // ── Arms ────────────────────────────────────────────────────────────────
    // applyOffset rotates about the *rest* frame's world axes, and these rigs
    // rest in a T-pose, where the arm lies along X. So its "x" never bent the
    // elbow: it twisted the forearm about its own length, and the hand barely
    // moved — on the default avatar the elbow read a constant 70° and the hand
    // covered a few centimetres however large the number. The arms are instead
    // rotated about axes taken from the bones as they stand now: forward swing
    // about (bone × forward), opening about (bone × outward), and the elbow
    // about its own hinge (upper arm × forearm). None of that depends on how
    // the rig was bound.
    //
    // Rhythm: talking gestures land about once a second, so the arms beat far
    // faster than the head's slow drift above.
    const modelQuat = this._model.getWorldQuaternion(new THREE.Quaternion());
    const forwardDir = new THREE.Vector3(0, 0, 1).applyQuaternion(modelQuat);
    const leftDir = new THREE.Vector3(1, 0, 0).applyQuaternion(modelQuat);
    const worldDir = (bone, child) => {
      const a = bone.getWorldPosition(new THREE.Vector3());
      const b = child.getWorldPosition(new THREE.Vector3());
      const d = b.sub(a);
      return d.lengthSq() > 1e-12 ? d.normalize() : null;
    };
    // Rotates `entry` in world space by `rotation`, applied on top of its base
    // pose, and writes the result back as a local rotation.
    const rotateWorld = (entry, rotation) => {
      const parentWorld = entry.bone.parent.getWorldQuaternion(new THREE.Quaternion());
      const baseWorld = parentWorld.clone().multiply(entry.baseQuat);
      entry.bone.quaternion.copy(parentWorld.invert().multiply(rotation.multiply(baseWorld)));
    };
    const about = (axis, angle) => {
      if (!axis || axis.lengthSq() < 1e-10 || !angle) return new THREE.Quaternion();
      return new THREE.Quaternion().setFromAxisAngle(axis.normalize(), angle);
    };

    const gestureArm = (upper, fore, hand, side, phase, open) => {
      if (!upper?.bone?.parent || !fore?.bone || !hand?.bone) return;
      // Base pose first, so the axes come from where the arm rests, not from
      // wherever last frame's gesture left it.
      upper.bone.quaternion.copy(upper.baseQuat);
      fore.bone.quaternion.copy(fore.baseQuat);

      const upperDir = worldDir(upper.bone, fore.bone);
      if (!upperDir) return;
      const outwardDir = leftDir.clone().multiplyScalar(side);
      const swing = organic(3.2, 0.080 * g, 0.045 * g, 0.020 * g, phase);
      const spread = open + outward(2.6, 0.060 * g, 0.035 * g, 0.015 * g, phase + 0.3);
      rotateWorld(upper,
        about(new THREE.Vector3().crossVectors(upperDir, outwardDir), spread)
          .multiply(about(new THREE.Vector3().crossVectors(upperDir, forwardDir), swing)));

      // Elbow: flex about the hinge the two segments define. Positive bends
      // further, raising the hand.
      const u = worldDir(upper.bone, fore.bone);
      const d = worldDir(fore.bone, hand.bone);
      if (!u || !d) return;
      const hinge = new THREE.Vector3().crossVectors(u, d);
      const flex = lift + organic(5.0, 0.180 * g, 0.090 * g, 0.040 * g, phase + 0.6);
      rotateWorld(fore, about(hinge, flex));
    };

    // Energy also lifts the hands: an excited speaker gestures higher, a calm
    // one lets them settle.
    const lift = 0.10 * (g - 1);
    gestureArm(bones.leftUpperArm, bones.leftForeArm, bones.leftHand, 1, 0.0, openLeft);
    gestureArm(bones.rightUpperArm, bones.rightForeArm, bones.rightHand, -1, 1.4, openRight);

    // Wrists: the open-palm turn that goes with each beat
    applyOffset(bones.leftHand,
      0,
      organic(5.5, 0.060 * g, 0.030 * g, 0.015 * g, 0.0),
      organic(6.3, 0.040 * g, 0.020 * g, 0.010 * g, 0.5)
    );
    applyOffset(bones.rightHand,
      0,
      organic(5.5, 0.060 * g, 0.030 * g, 0.015 * g, 2.3),
      organic(6.3, 0.040 * g, 0.020 * g, 0.010 * g, 1.9)
    );
  }

  _getSpeakerBones() {
    if (this._speakerBones !== undefined) return this._speakerBones;

    const findBone = (patterns) => {
      let found = null;
      this._model.traverse((node) => {
        if (found || !node?.isBone) return;
        const name = String(node.name || '').toLowerCase();
        if (patterns.some((re) => re.test(name))) found = node;
      });
      return found;
    };

    const resolve = (standardName, patterns) =>
      this._boneMapper?.get(standardName) ?? findBone(patterns);

    const capture = (bone) => (bone ? { bone, baseQuat: bone.quaternion.clone() } : null);

    const bones = {
      head:          capture(resolve('head',          [/\bhead\b/, /mixamorighead/])),
      neck:          capture(resolve('neck',          [/\bneck\b/, /mixamorigneck/])),
      spine:         capture(resolve('spine',         [/spine(?:0?1)?$/, /mixamorigspine/])),
      leftUpperArm:  capture(resolve('leftUpperArm',  [/leftarm/, /l_upperarm/, /upperarm_l/, /mixamorigleftarm/])),
      rightUpperArm: capture(resolve('rightUpperArm', [/rightarm/, /r_upperarm/, /upperarm_r/, /mixamorigrightarm/])),
      leftForeArm:   capture(resolve('leftLowerArm',  [/leftforearm/, /l_forearm/, /lowerarm_l/, /mixamorigleftforearm/])),
      rightForeArm:  capture(resolve('rightLowerArm', [/rightforearm/, /r_forearm/, /lowerarm_r/, /mixamorigrightforearm/])),
      leftHand:      capture(resolve('leftHand',      [/lefthand/, /hand_l/, /mixamoriglefthand/])),
      rightHand:     capture(resolve('rightHand',     [/righthand/, /hand_r/, /mixamorigrighthand/])),
    };

    this._speakerBones = Object.values(bones).some(Boolean) ? bones : null;
    return this._speakerBones;
  }

  _resetSpeakerBones() {
    if (!this._speakerBones) return;
    Object.values(this._speakerBones).forEach((entry) => {
      if (!entry?.bone || !entry?.baseQuat) return;
      entry.bone.quaternion.copy(entry.baseQuat);
    });
  }
}
