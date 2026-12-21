/* Pose + animation presets, extracted from SceneCanvas so both the editor
 * 3D view and the AR scenes apply identical poses/animations to avatars.
 * These are pure functions over a THREE model + BoneMapper — no React. */
import * as THREE from 'three';
import { isSpeakerPreset } from './speakerStyles';

/**
 * Presets played from an animation clip. Everything else is posed from code
 * (static poses) or driven procedurally (the presenter styles), and needs no
 * clip at all — which is what lets a story download only the clips it uses.
 */
export const ANIMATED_PRESETS = [
  "idle", "walk", "walk_circle", "slow_run", "run", "dance",
  "dance_samba", "agree", "disagree", "sad", "sneak",
];

export function applyPosePreset(
  model,
  animationController,
  idleClip,
  avatarClips,
  posePreset,
  boneMapper = null,
  externalClips = {},
) {
  const raw = String(posePreset || "idle");
  animationController?.easeFromCurrentPose?.();

  // Direct selection of an animation embedded in the model: "clip:<exact name>".
  // Names are matched case-sensitively (they can contain dots/parens, e.g.
  // "IdleV4.2(maya_head)"), bypassing the keyword heuristic below.
  if (raw.startsWith("clip:")) {
    const ref = raw.slice(5).trim();
    if (animationController) {
      animationController.setProceduralMode("default");
      animationController.stopAll();
    }
    ensureRestPoseSnapshot(model);
    resetToRestPose(model);
    const clips = Array.isArray(avatarClips) ? avatarClips : [];
    // "clip:<index>" (preferred — unambiguous even with duplicate clip names)
    // or "clip:<name>" (legacy/saved scenes). avatarClips lists the model's
    // embedded clips first, so the index lines up with the panel's list.
    const clip = /^\d+$/.test(ref)
      ? clips[Number(ref)] || null
      : clips.find((c) => String(c?.name || "").trim() === ref) || null;
    if (animationController && clip) {
      // Play the model's native clip as-authored (no Mixamo retargeting), so
      // partial clips (hand/eye poses) don't get their tracks misrouted onto
      // the spine/hips and tip the character over.
      animationController.play(clip, 0.35, { retarget: false });
    } else if (animationController) {
      // Clip not found (e.g. avatar changed) — fall back to idle, never T-pose.
      const fallbackIdle = externalClips.idle || idleClip;
      if (fallbackIdle) animationController.play(fallbackIdle, 0.35);
    }
    model.updateMatrixWorld(true);
    return;
  }

  const normalized = raw.toLowerCase();

  if (animationController) {
    // The presenter variants all drive the same procedural gestures; the
    // controller reads the style off the preset name.
    animationController.setProceduralMode(
      isSpeakerPreset(normalized) ? normalized : "default",
    );
    animationController.stopAll();
  }

  ensureRestPoseSnapshot(model);
  resetToRestPose(model);

  // Presenter presets are deliberately absent: they are a procedural
  // animation, not a clip.
  //
  // They used to be in here, and the consequence was the bug. pickAnimationClip
  // falls back to idle so nothing ever shows a T-pose, so a clip was always
  // found, the function returned early, and applySpeakerPose — the whole
  // "arms down, held a little away from the body" stance — never ran at all.
  // Worse, the gesture layer writes bone.quaternion outright rather than
  // blending, so it overwrote the clip every frame using a rotation snapshotted
  // on the first one. That first frame lands mid-crossfade out of the bind
  // pose, which is a T-pose: the arms were pinned wide open for as long as the
  // preset was selected, wobbling slightly. Hence "it looks like it is about to
  // take off".
  if (ANIMATED_PRESETS.includes(normalized)) {
    if (animationController) {
      const clip = pickAnimationClip(normalized, idleClip, avatarClips, externalClips);
      if (clip) {
        animationController.play(clip, 0.35);
        model.updateMatrixWorld(true);
        return;
      }
    }

    model.updateMatrixWorld(true);
    return;
  }

  if (normalized === "neutral") {
    // Previously unhandled, which left the avatar in its bind pose — arms
    // straight out, i.e. a T-pose under the name "Neutra".
    relaxArms(model, getArmChain(model, boneMapper));
  } else if (isSpeakerPreset(normalized)) {
    applySpeakerPose(model, boneMapper);
  } else if (normalized === "wave") {
    applyWavePose(model, boneMapper);
  } else if (normalized === "hands_on_hips") {
    applyHandsOnHipsPose(model, boneMapper);
  } else if (normalized === "salute") {
    applySalutePose(model, boneMapper);
  } else if (normalized === "arms_crossed") {
    applyArmsCrossedPose(model, boneMapper);
  } else if (normalized === "t_pose") {
    applyTPose(model, boneMapper);
  } else if (normalized === "think") {
    applyThinkPose(model, boneMapper);
  } else if (normalized === "point") {
    applyPointPose(model, boneMapper);
  } else if (normalized === "bow") {
    applyBowPose(model, boneMapper);
  } else if (normalized === "pray") {
    applyPrayPose(model, boneMapper);
  } else if (normalized === "shrug") {
    applyShrugPose(model, boneMapper);
  } else if (normalized === "celebrate") {
    applyCelebratePose(model, boneMapper);
  } else if (normalized === "present") {
    applyPresentPose(model, boneMapper);
  }

  model.updateMatrixWorld(true);
}

const KEYWORDS_BY_PRESET = {
  idle:        [/idle/, /stand/],
  walk:        [/^walk$/],
  walk_circle: [/walk.?circle/, /circle.?walk/],
  slow_run:    [/slow.?run/, /slow.?jog/],
  run:         [/^run$/],
  dance:       [/dance/],
  dance_samba: [/samba/],
  speaker:     [/speak/, /talk/, /narrat/, /present/, /explain/, /lecture/],
  // Not /agree/: that also matches "disagree", so whichever of the two clips
  // happened to load first answered for both presets.
  agree:       [/(^|[^a-z])agree/, /\bnod\b/],
  disagree:    [/disagree/, /head.?shake/, /shake.?head/],
  sad:         [/sad/],
  sneak:       [/sneak/, /tiptoe/],
};

// A preset with no dedicated clip degrades to the next closest gait rather
// than jumping straight to idle — "Run" with no run clip looks like jogging
// (slow_run) or at worst walking, never like standing still.
export const ANIMATION_FALLBACK_CHAIN = {
  run: ['slow_run', 'walk'],
  slow_run: ['walk'],
  walk_circle: ['walk'],
};

function findClipForPreset(preset, avatarClips, externalClips) {
  const patterns = KEYWORDS_BY_PRESET[preset] || [];

  // 0. A clip named exactly for this preset beats any keyword match. The
  // manifest's clips are renamed to their preset and appended to avatarClips,
  // so without this the loose patterns below ran first over *every* loaded
  // clip — "dance" could answer with dance_samba, and "agree" with disagree —
  // and which one won depended on which file finished downloading first.
  const exact =
    avatarClips.find((clip) => String(clip?.name || "").toLowerCase() === preset) ||
    externalClips[preset];
  if (exact) return exact;

  // 1. Avatar's own embedded clips (highest priority — rig-matched)
  const fromAvatar = avatarClips.find((clip) => {
    const name = String(clip?.name || "").toLowerCase();
    return patterns.some((re) => re.test(name));
  });
  if (fromAvatar) return fromAvatar;

  // 2. External manifest clip for this exact preset
  if (externalClips[preset]) return externalClips[preset];

  // 3. Any external clip whose name matches the preset keywords
  for (const [, clip] of Object.entries(externalClips)) {
    const name = String(clip?.name || "").toLowerCase();
    if (patterns.some((re) => re.test(name))) return clip;
  }

  return null;
}

export function pickAnimationClip(preset, idleClip, avatarClips = [], externalClips = {}) {
  const clips = Array.isArray(avatarClips) ? avatarClips : [];

  for (const name of [preset, ...(ANIMATION_FALLBACK_CHAIN[preset] || [])]) {
    const found = findClipForPreset(name, clips, externalClips);
    if (found) return found;
  }

  // Last resort: idle (external or legacy) so we never show a T-pose
  const fallbackIdle = externalClips.idle || idleClip;
  if (fallbackIdle) return fallbackIdle;

  return null;
}

export function captureRestPoseSnapshot(model) {
  model.updateMatrixWorld(true);
  model.traverse((node) => {
    if (!node?.isBone) return;
    node.userData.__restQuat = node.quaternion.clone();
    node.userData.__restWorldQuat = new THREE.Quaternion();
    node.getWorldQuaternion(node.userData.__restWorldQuat);
  });
}

function ensureRestPoseSnapshot(model) {
  model.updateMatrixWorld(true);
  model.traverse((node) => {
    if (!node?.isBone) return;
    if (!node.userData.__restQuat) {
      node.userData.__restQuat = node.quaternion.clone();
      node.userData.__restWorldQuat = new THREE.Quaternion();
      node.getWorldQuaternion(node.userData.__restWorldQuat);
    }
  });
}

function resetToRestPose(model) {
  model.traverse((node) => {
    if (!node?.isBone || !node.userData.__restQuat) return;
    node.quaternion.copy(node.userData.__restQuat);
  });
}

const _aimFrom = new THREE.Vector3();
const _aimPivot = new THREE.Vector3();
const _aimTo = new THREE.Vector3();
const _aimDelta = new THREE.Quaternion();
const _aimParent = new THREE.Quaternion();
const _aimParentInv = new THREE.Quaternion();
const _aimModel = new THREE.Quaternion();

/**
 * Points the segment from `bone` to `childBone` along `dir`, wherever the bone
 * happens to rest.
 *
 * rotateBoneDeg() applies a fixed offset *relative to the rest pose*, which
 * only lands where intended if every avatar rests the same way. They don't:
 * these rigs bind in a T-pose (arms already horizontal), so offsets authored
 * against an arms-down rest overshoot — that is why "t_pose" raised the arms
 * overhead and "hands_on_hips" barely moved them. Aiming at an absolute
 * direction instead is rig-agnostic: the result is the same pose whether the
 * avatar binds in a T-pose, an A-pose or with its arms down.
 *
 * `dir` is given in the model's own frame, so the pose is unaffected by how
 * the model is rotated in the scene.
 */
function aimBone(model, bone, childBone, dir) {
  if (!bone || !childBone) return;

  bone.updateWorldMatrix(true, false);
  childBone.updateWorldMatrix(true, false);
  _aimFrom
    .setFromMatrixPosition(childBone.matrixWorld)
    .sub(_aimPivot.setFromMatrixPosition(bone.matrixWorld));
  // Nothing to aim when the bone sits on top of its child; three's normalize
  // hands back a zero vector there and the resulting rotation is meaningless.
  if (_aimFrom.lengthSq() < 1e-12) return;
  _aimFrom.normalize();

  model.getWorldQuaternion(_aimModel);
  _aimTo.copy(dir).normalize().applyQuaternion(_aimModel);

  // Shortest-arc rotation in world space, conjugated into the bone's parent
  // frame so it can be stored as a local rotation:
  //   q_local' = W_parent⁻¹ · delta · W_parent · q_local
  _aimDelta.setFromUnitVectors(_aimFrom, _aimTo);
  if (bone.parent) bone.parent.getWorldQuaternion(_aimParent);
  else _aimParent.identity();
  _aimParentInv.copy(_aimParent).invert();
  bone.quaternion.premultiply(
    _aimParentInv.multiply(_aimDelta).multiply(_aimParent),
  );

  // Children read their parent's world matrix on the next aim, so refresh now.
  bone.updateMatrixWorld(true);
}

function findBone(model, patterns) {
  let result = null;

  model.traverse((node) => {
    if (result || !node?.isBone) return;
    const name = String(node.name || "").toLowerCase();
    if (patterns.some((re) => re.test(name))) {
      result = node;
    }
  });

  return result;
}

function getBone(model, boneMapper, standardName, patterns) {
  return boneMapper?.get(standardName) ?? findBone(model, patterns);
}

/**
 * Lets an arm hang naturally at the side.
 *
 * Every rig here binds in a T-pose, so an arm a pose does not explicitly place
 * stays sticking straight out — which is why "neutral" looked like a T-pose and
 * why the idle arm in "wave" or "point" stuck out sideways.
 */
function relaxArm(model, arms, side) {
  const out = side === 'left' ? 1 : -1;
  aimBone(model, arms[`${side}UpperArm`], arms[`${side}ForeArm`],
    new THREE.Vector3(0.18 * out, -0.98, 0));
  aimBone(model, arms[`${side}ForeArm`], arms[`${side}Hand`],
    new THREE.Vector3(0.13 * out, -0.96, 0.14));
}

function relaxArms(model, arms) {
  relaxArm(model, arms, 'left');
  relaxArm(model, arms, 'right');
}

/** Both arm chains, resolved once — shoulder → elbow → hand on each side. */
function getArmChain(model, boneMapper) {
  return {
    leftUpperArm:  getBone(model, boneMapper, 'leftUpperArm',  [/leftarm/, /l_upperarm/, /upperarm_l/, /mixamorigleftarm/]),
    leftForeArm:   getBone(model, boneMapper, 'leftLowerArm',  [/leftforearm/, /l_forearm/, /lowerarm_l/, /mixamorigleftforearm/]),
    leftHand:      getBone(model, boneMapper, 'leftHand',      [/lefthand/, /hand_l/, /mixamoriglefthand/]),
    rightUpperArm: getBone(model, boneMapper, 'rightUpperArm', [/rightarm/, /r_upperarm/, /upperarm_r/, /mixamorigrightarm/]),
    rightForeArm:  getBone(model, boneMapper, 'rightLowerArm', [/rightforearm/, /r_forearm/, /lowerarm_r/, /mixamorigrightforearm/]),
    rightHand:     getBone(model, boneMapper, 'rightHand',     [/righthand/, /hand_r/, /mixamorigrighthand/]),
  };
}

function rotateBoneDeg(bone, x = 0, y = 0, z = 0) {
  if (!bone) return;
  // A abstração definitiva: converter offsets do Mixamo (World Aligned em T-pose)
  // para o sistema de coordenadas local real do osso exportado (Avaturn, CC3, etc)
  const qMixamo = new THREE.Quaternion().setFromEuler(
    new THREE.Euler(
      (x * Math.PI) / 180,
      (y * Math.PI) / 180,
      (z * Math.PI) / 180,
      "XYZ",
    ),
  );

  // Cache safeguard (garantido no ensureRestPoseSnapshot, mas checkamos)
  if (!bone.userData.__restWorldQuat) {
    bone.userData.__restWorldQuat = new THREE.Quaternion();
    bone.getWorldQuaternion(bone.userData.__restWorldQuat);
  }

  const Q_restWorld = bone.userData.__restWorldQuat;
  const Q_restWorldInv = Q_restWorld.clone().invert();

  // Conjuga a rotação Mixamo pelas coordenadas mundiais do osso
  const qLocal = Q_restWorldInv.multiply(qMixamo).multiply(Q_restWorld);

  // Aplica cumulativamente (nossas poses estáticas chamam isso na restPose resetada)
  bone.quaternion.multiply(qLocal);
}

/**
 * applyFingerPose — rotate finger phalanges on the given hand.
 *
 * side:  'left' | 'right'
 * shape: 'point'  — index extended, others curled
 *        'spread' — all fingers extended & fanned out (wave)
 *        'flat'   — all fingers straight together (salute)
 *        'pray'   — all fingers straight, slightly adducted inward
 *        'fist'   — all fingers curled (default curl)
 *
 * Supports VRM (J_Bip_[L/R]_Index1 …), Mixamo (LeftHandIndex1 …),
 * and CC3/generic (CC_Base_L_Index1 …) naming conventions.
 */
function applyFingerPose(model, side, shape) {
  const S = side === 'left' ? 'L' : 'R';
  const sLong = side === 'left' ? 'Left' : 'Right';
  const sign = side === 'left' ? 1 : -1; // abduction sign flips per side

  // Finger names in order: [index, middle, ring, pinky, thumb]
  const FINGER_DEFS = [
    {
      key: 'index',
      vrm:    [`J_Bip_${S}_Index1`,   `J_Bip_${S}_Index2`,   `J_Bip_${S}_Index3`],
      mixamo: [`${sLong}HandIndex1`,  `${sLong}HandIndex2`,  `${sLong}HandIndex3`],
      cc3:    [`CC_Base_${S}_Index1`, `CC_Base_${S}_Index2`, `CC_Base_${S}_Index3`],
    },
    {
      key: 'middle',
      vrm:    [`J_Bip_${S}_Middle1`,   `J_Bip_${S}_Middle2`,   `J_Bip_${S}_Middle3`],
      mixamo: [`${sLong}HandMiddle1`,  `${sLong}HandMiddle2`,  `${sLong}HandMiddle3`],
      cc3:    [`CC_Base_${S}_Mid1`,    `CC_Base_${S}_Mid2`,    `CC_Base_${S}_Mid3`],
    },
    {
      key: 'ring',
      vrm:    [`J_Bip_${S}_Ring1`,   `J_Bip_${S}_Ring2`,   `J_Bip_${S}_Ring3`],
      mixamo: [`${sLong}HandRing1`,  `${sLong}HandRing2`,  `${sLong}HandRing3`],
      cc3:    [`CC_Base_${S}_Ring1`, `CC_Base_${S}_Ring2`, `CC_Base_${S}_Ring3`],
    },
    {
      key: 'pinky',
      vrm:    [`J_Bip_${S}_Little1`,   `J_Bip_${S}_Little2`,   `J_Bip_${S}_Little3`],
      mixamo: [`${sLong}HandPinky1`,   `${sLong}HandPinky2`,   `${sLong}HandPinky3`],
      cc3:    [`CC_Base_${S}_Pinky1`,  `CC_Base_${S}_Pinky2`,  `CC_Base_${S}_Pinky3`],
    },
    {
      key: 'thumb',
      vrm:    [`J_Bip_${S}_Thumb1`,   `J_Bip_${S}_Thumb2`,   `J_Bip_${S}_Thumb3`],
      mixamo: [`${sLong}HandThumb1`,  `${sLong}HandThumb2`,  `${sLong}HandThumb3`],
      cc3:    [`CC_Base_${S}_Thumb1`, `CC_Base_${S}_Thumb2`, `CC_Base_${S}_Thumb3`],
    },
  ];

  // Build a lookup map: boneName (lowercase) → THREE.Bone
  const boneByName = {};
  model.traverse((node) => {
    if (node?.isBone && node.name) {
      boneByName[node.name.toLowerCase()] = node;
    }
  });

  const resolvePhalanges = (def) => {
    // Try each naming convention in order
    const sets = [def.vrm, def.mixamo, def.cc3];
    for (const names of sets) {
      const bones = names.map((n) => boneByName[n.toLowerCase()] || null);
      if (bones.some(Boolean)) return bones; // use this convention if any phalanx found
    }
    return [null, null, null];
  };

  // Rotation presets: [prox, mid, distal] in degrees (flexion = positive X)
  const SHAPES = {
    // index straight, others curled
    point: {
      index:  [0,   0,  0],
      middle: [60,  60, 40],
      ring:   [65,  65, 45],
      pinky:  [70,  70, 50],
      thumb:  [20,  10,  0],
    },
    // all fingers extended and slightly spread (abduction on prox)
    spread: {
      index:  [0, 0, 0],
      middle: [0, 0, 0],
      ring:   [0, 0, 0],
      pinky:  [0, 0, 0],
      thumb:  [0, 0, 0],
      // abduction applied separately below
      abduct: true,
    },
    // all straight, fingers close together
    flat: {
      index:  [0, 0, 0],
      middle: [0, 0, 0],
      ring:   [0, 0, 0],
      pinky:  [0, 0, 0],
      thumb:  [10, 5, 0],
    },
    // fingers straight, slightly pressed inward
    pray: {
      index:  [5,  0, 0],
      middle: [5,  0, 0],
      ring:   [5,  0, 0],
      pinky:  [10, 0, 0],
      thumb:  [15, 5, 0],
    },
    // full fist
    fist: {
      index:  [70, 70, 50],
      middle: [70, 70, 50],
      ring:   [70, 70, 50],
      pinky:  [75, 75, 55],
      thumb:  [40, 30, 20],
    },
  };

  const preset = SHAPES[shape] || SHAPES.fist;

  for (const def of FINGER_DEFS) {
    const [prox, mid, distal] = resolvePhalanges(def);
    const [rx1, rx2, rx3] = preset[def.key] || [0, 0, 0];

    if (prox) rotateBoneDeg(prox,   rx1, 0, 0);
    if (mid)  rotateBoneDeg(mid,    rx2, 0, 0);
    if (distal) rotateBoneDeg(distal, rx3, 0, 0);

    // For spread: abduct (fan out) the proximal phalanges
    if (preset.abduct && prox) {
      const ABDUCT = { index: 12, middle: 4, ring: -4, pinky: -12, thumb: 20 };
      const abductDeg = (ABDUCT[def.key] || 0) * sign;
      rotateBoneDeg(prox, 0, 0, abductDeg);
    }
  }
}

function applyWavePose(model, boneMapper = null) {

  const arms = getArmChain(model, boneMapper);
  relaxArm(model, arms, 'left');
  // Upper arm out and up, forearm raised so the hand sits beside the head.
  aimBone(model, arms.rightUpperArm, arms.rightForeArm, new THREE.Vector3(-0.72, 0.66, 0.22));
  aimBone(model, arms.rightForeArm, arms.rightHand, new THREE.Vector3(-0.30, 0.94, 0.16));

  // Spread fingers for wave
  applyFingerPose(model, 'right', 'spread');
}

function applySpeakerPose(model, boneMapper = null) {
  const spine         = getBone(model, boneMapper, 'spine',         [/spine(?:0?1)?/, /chest/, /mixamorigspine/]);
  const neck          = getBone(model, boneMapper, 'neck',          [/neck/, /mixamorigneck/]);

  rotateBoneDeg(spine, -4, 0, 0);
  rotateBoneDeg(neck, 2, 0, 0);

  const arms = getArmChain(model, boneMapper);
  // A presenter's ready stance: upper arms close to the ribs, elbows bent to
  // about seventy degrees so the hands sit in front of the waist, where talking
  // gestures happen. The stance used to hold the upper arms ~17° out and the
  // gesture layer added another ~14° on top, so the arms stood 31° off the body
  // whatever the style — measured on the default avatar — which read as arms
  // locked open rather than as someone about to gesture.
  aimBone(model, arms.leftUpperArm, arms.leftForeArm, new THREE.Vector3(0.14, -0.97, 0.18));
  aimBone(model, arms.leftForeArm, arms.leftHand, new THREE.Vector3(0.08, -0.15, 0.98));
  aimBone(model, arms.rightUpperArm, arms.rightForeArm, new THREE.Vector3(-0.14, -0.97, 0.18));
  aimBone(model, arms.rightForeArm, arms.rightHand, new THREE.Vector3(-0.08, -0.15, 0.98));
}

function applyHandsOnHipsPose(model, boneMapper = null) {
  const arms = getArmChain(model, boneMapper);
  // Elbows out and back, forearms angling down and in so the hands land on the
  // waist. These rigs face +Z — measured from the ankle-to-toe direction, 0.88
  // and 0.94 on Z for the two reference avatars — so +Z is forward and +X is
  // the character's left. Reading it the other way put every hand behind the
  // body: praying, pointing and thinking all aimed backwards.
  aimBone(model, arms.leftUpperArm, arms.leftForeArm, new THREE.Vector3(0.62, -0.72, -0.31));
  aimBone(model, arms.leftForeArm, arms.leftHand, new THREE.Vector3(-0.52, -0.72, 0.46));
  aimBone(model, arms.rightUpperArm, arms.rightForeArm, new THREE.Vector3(-0.62, -0.72, -0.31));
  aimBone(model, arms.rightForeArm, arms.rightHand, new THREE.Vector3(0.52, -0.72, 0.46));
}

function applySalutePose(model, boneMapper = null) {

  const arms = getArmChain(model, boneMapper);
  relaxArm(model, arms, 'left');
  // Elbow out at shoulder height, forearm angled up and inward to the brow.
  aimBone(model, arms.rightUpperArm, arms.rightForeArm, new THREE.Vector3(-0.82, 0.16, 0.55));
  aimBone(model, arms.rightForeArm, arms.rightHand, new THREE.Vector3(0.52, 0.74, 0.42));

  // Flat hand for salute — fingers extended and together
  applyFingerPose(model, 'right', 'flat');
}

function applyArmsCrossedPose(model, boneMapper = null) {
  const arms = getArmChain(model, boneMapper);
  // Upper arms hang close to the body and slightly forward; forearms run almost
  // horizontally across the chest, each toward the opposite shoulder.
  aimBone(model, arms.leftUpperArm, arms.leftForeArm, new THREE.Vector3(0.26, -0.93, 0.26));
  aimBone(model, arms.leftForeArm, arms.leftHand, new THREE.Vector3(-0.90, 0.16, 0.40));
  aimBone(model, arms.rightUpperArm, arms.rightForeArm, new THREE.Vector3(-0.26, -0.93, 0.26));
  aimBone(model, arms.rightForeArm, arms.rightHand, new THREE.Vector3(0.90, 0.16, 0.40));
}

function applyTPose(model, boneMapper = null) {
  const arms = getArmChain(model, boneMapper);
  // Straight out to the sides, level with the shoulders — the definition of a
  // T-pose, reached by aiming rather than by offsetting from the rest pose.
  aimBone(model, arms.leftUpperArm, arms.leftForeArm, new THREE.Vector3(1, 0, 0));
  aimBone(model, arms.leftForeArm, arms.leftHand, new THREE.Vector3(1, 0, 0));
  aimBone(model, arms.rightUpperArm, arms.rightForeArm, new THREE.Vector3(-1, 0, 0));
  aimBone(model, arms.rightForeArm, arms.rightHand, new THREE.Vector3(-1, 0, 0));
}

function applyThinkPose(model, boneMapper = null) {
  const neck          = getBone(model, boneMapper, 'neck',          [/neck/, /mixamorigneck/]);

  rotateBoneDeg(neck, 0, 8, 6);
  const arms = getArmChain(model, boneMapper);
  const head = getBone(model, boneMapper, 'head', [/\bhead\b/, /mixamorighead/]);
  const hips = getBone(model, boneMapper, 'hips', [/hips?/, /pelvis/, /mixamorigHips/i]);

  // Aimed at points on the body rather than along fixed directions. The fixed
  // version sent the left forearm almost straight sideways from an elbow held
  // at the ribs, so it crossed *through* the belly — on the default avatar
  // only the hand showed, in front of the chest, and from the side the forearm
  // vanished. The right hand stopped beside the face rather than at the chin.
  // Points on the skeleton adapt to the avatar's proportions; directions don't.
  //
  // Right: elbow forward and down, knuckles to the chin.
  aimBone(model, arms.rightUpperArm, arms.rightForeArm, new THREE.Vector3(-0.08, -0.48, 0.87));
  const chin = pointOnBody(model, head, hips, { up: -0.03, forward: 0.18 });
  if (chin) aimBone(model, arms.rightForeArm, arms.rightHand, directionTo(arms.rightForeArm, chin, model));
  // Left: elbow brought forward too, so the forearm crosses in *front* of the
  // body, ending under the right elbow to hold it up.
  aimBone(model, arms.leftUpperArm, arms.leftForeArm, new THREE.Vector3(0.06, -0.50, 0.86));
  const underElbow = arms.rightForeArm ? pointNear(model, arms.rightForeArm, hips, head, { up: -0.06, forward: 0.10 }) : null;
  if (underElbow) aimBone(model, arms.leftForeArm, arms.leftHand, directionTo(arms.leftForeArm, underElbow, model));
  applyFingerPose(model, 'right', 'fist');
}

/**
 * A point on the body, placed relative to `anchor` in units of the torso's
 * height (hips to head), along the character's own up and forward.
 */
function pointOnBody(model, anchor, hips, { up = 0, forward = 0 } = {}) {
  return anchor && hips ? pointNear(model, anchor, hips, anchor, { up, forward }) : null;
}

function pointNear(model, bone, hips, head, { up = 0, forward = 0 } = {}) {
  if (!bone || !hips || !head) return null;
  model.updateMatrixWorld(true);
  const at = new THREE.Vector3().setFromMatrixPosition(bone.matrixWorld);
  const hipsAt = new THREE.Vector3().setFromMatrixPosition(hips.matrixWorld);
  const headAt = new THREE.Vector3().setFromMatrixPosition(head.matrixWorld);
  const torso = headAt.distanceTo(hipsAt);
  const q = model.getWorldQuaternion(new THREE.Quaternion());
  const upDir = new THREE.Vector3(0, 1, 0).applyQuaternion(q);
  const fwdDir = new THREE.Vector3(0, 0, 1).applyQuaternion(q);
  return at.addScaledVector(upDir, up * torso).addScaledVector(fwdDir, forward * torso);
}

/** Model-space direction from `bone` to a world point — what aimBone takes. */
function directionTo(bone, worldPoint, model) {
  bone.updateWorldMatrix(true, false);
  const from = new THREE.Vector3().setFromMatrixPosition(bone.matrixWorld);
  const dir = worldPoint.clone().sub(from);
  const inv = model.getWorldQuaternion(new THREE.Quaternion()).invert();
  return dir.applyQuaternion(inv);
}

function applyPointPose(model, boneMapper = null) {
  const spine         = getBone(model, boneMapper, 'spine',         [/spine(?:0?1)?/, /chest/, /mixamorigspine/]);

  rotateBoneDeg(spine, -5, 12, 0);
  const arms = getArmChain(model, boneMapper);
  relaxArm(model, arms, 'left');
  // Whole arm extended forward and slightly across the body.
  aimBone(model, arms.rightUpperArm, arms.rightForeArm, new THREE.Vector3(-0.26, -0.22, 0.94));
  aimBone(model, arms.rightForeArm, arms.rightHand, new THREE.Vector3(-0.12, -0.06, 0.99));

  // Index extended, other fingers curled
  applyFingerPose(model, 'right', 'point');
}

function applyBowPose(model, boneMapper = null) {
  const hips  = getBone(model, boneMapper, 'hips',  [/hips?/, /pelvis/, /mixamorigHips/i]);
  const spine = getBone(model, boneMapper, 'spine',  [/spine(?:0?1)?/, /mixamorigspine/]);
  const chest = getBone(model, boneMapper, 'chest',  [/chest/, /spine_?2/, /mixamorigspine1/]);
  const neck  = getBone(model, boneMapper, 'neck',   [/neck/, /mixamorigneck/]);

  // A bow hinges at the hip joints: the pelvis tips forward and the thighs
  // stay where they were. Rotating the hips alone took the legs with it — they
  // are the hips' children — so the whole body tilted like a plank and the
  // feet swung back off the floor. Record where each thigh points, tip the
  // pelvis, then aim the thighs back; knees and feet follow unchanged.
  const thighs = [
    [getBone(model, boneMapper, 'leftUpperLeg', [/leftupleg/, /l_upperleg/, /upperleg_l/, /thigh_l/]),
      getBone(model, boneMapper, 'leftLowerLeg', [/leftleg$/, /l_lowerleg/, /lowerleg_l/, /calf_l/])],
    [getBone(model, boneMapper, 'rightUpperLeg', [/rightupleg/, /r_upperleg/, /upperleg_r/, /thigh_r/]),
      getBone(model, boneMapper, 'rightLowerLeg', [/rightleg$/, /r_lowerleg/, /lowerleg_r/, /calf_r/])],
  ].filter(([upper, lower]) => upper && lower);
  model.updateMatrixWorld(true);
  const standing = thighs.map(([upper, lower]) => directionTo(
    upper, new THREE.Vector3().setFromMatrixPosition(lower.matrixWorld), model,
  ));

  rotateBoneDeg(hips, 25, 0, 0);
  rotateBoneDeg(spine, 20, 0, 0);
  rotateBoneDeg(chest, 15, 0, 0);
  // The head goes down with the bow. -15 here held the face level, looking
  // out at the audience from a folded body, which reads as peering, not bowing.
  rotateBoneDeg(neck, 5, 0, 0);

  thighs.forEach(([upper, lower], i) => aimBone(model, upper, lower, standing[i]));

  // Without this the arms stay out sideways through the whole bow.
  relaxArms(model, getArmChain(model, boneMapper));
}

function applyPrayPose(model, boneMapper = null) {
  const spine         = getBone(model, boneMapper, 'spine',         [/spine(?:0?1)?/, /chest/, /mixamorigspine/]);
  const neck          = getBone(model, boneMapper, 'neck',          [/neck/, /mixamorigneck/]);

  rotateBoneDeg(spine, -8, 0, 0);
  rotateBoneDeg(neck, 10, 0, 0);

  const arms = getArmChain(model, boneMapper);
  // Upper arms tucked in at the sides, forearms angled up and inward so both
  // hands meet in front of the chest.
  aimBone(model, arms.leftUpperArm, arms.leftForeArm, new THREE.Vector3(0.22, -0.94, 0.26));
  aimBone(model, arms.leftForeArm, arms.leftHand, new THREE.Vector3(-0.34, 0.74, 0.58));
  aimBone(model, arms.rightUpperArm, arms.rightForeArm, new THREE.Vector3(-0.22, -0.94, 0.26));
  aimBone(model, arms.rightForeArm, arms.rightHand, new THREE.Vector3(0.34, 0.74, 0.58));

  // Fingers pressed together and extended upward for prayer
  applyFingerPose(model, 'left', 'pray');
  applyFingerPose(model, 'right', 'pray');
}

function applyShrugPose(model, boneMapper = null) {
  const neck          = getBone(model, boneMapper, 'neck',          [/neck/, /mixamorigneck/]);

  rotateBoneDeg(neck, 5, 0, 0);

  const arms = getArmChain(model, boneMapper);
  // Upper arms hang but angle out from the body; forearms turn forward and out
  // with the palms rolling up — the "who knows?" silhouette.
  aimBone(model, arms.leftUpperArm, arms.leftForeArm, new THREE.Vector3(0.46, -0.87, -0.16));
  aimBone(model, arms.leftForeArm, arms.leftHand, new THREE.Vector3(0.62, 0.16, 0.77));
  aimBone(model, arms.rightUpperArm, arms.rightForeArm, new THREE.Vector3(-0.46, -0.87, -0.16));
  aimBone(model, arms.rightForeArm, arms.rightHand, new THREE.Vector3(-0.62, 0.16, 0.77));
}

function applyCelebratePose(model, boneMapper = null) {
  const arms = getArmChain(model, boneMapper);
  // Both arms raised in a "V" above the head — a win/hooray moment, distinct
  // from t_pose by staying well short of horizontal and closing into fists.
  aimBone(model, arms.leftUpperArm, arms.leftForeArm, new THREE.Vector3(0.34, 0.88, -0.05));
  aimBone(model, arms.leftForeArm, arms.leftHand, new THREE.Vector3(0.20, 0.97, 0.05));
  aimBone(model, arms.rightUpperArm, arms.rightForeArm, new THREE.Vector3(-0.34, 0.88, -0.05));
  aimBone(model, arms.rightForeArm, arms.rightHand, new THREE.Vector3(-0.20, 0.97, 0.05));

  applyFingerPose(model, 'left', 'fist');
  applyFingerPose(model, 'right', 'fist');
}

function applyPresentPose(model, boneMapper = null) {
  const arms = getArmChain(model, boneMapper);
  // Arms open out to the sides and forward, near shoulder height — a
  // "here it is" / welcoming gesture for a narrator showcasing something,
  // more open than speaker's at-rest stance but lower and further forward
  // than a T-pose so it doesn't read as a bind-pose glitch.
  aimBone(model, arms.leftUpperArm, arms.leftForeArm, new THREE.Vector3(0.72, -0.05, 0.35));
  aimBone(model, arms.leftForeArm, arms.leftHand, new THREE.Vector3(0.80, 0.10, 0.45));
  aimBone(model, arms.rightUpperArm, arms.rightForeArm, new THREE.Vector3(-0.72, -0.05, 0.35));
  aimBone(model, arms.rightForeArm, arms.rightHand, new THREE.Vector3(-0.80, 0.10, 0.45));
}
