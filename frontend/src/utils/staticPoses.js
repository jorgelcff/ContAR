// The poses made in code: where each hand goes, how it is held, and how it moves.
//
// A pose is written against the body it lands on (its chest, its chin, the
// length of its arm), so that the same few lines fit an adult, a child, a wide
// belly and every library's skeleton. Clips and the choice among them are in
// utils/posePresets.js; what plays the movement, in AnimationController.
import * as THREE from 'three';
import { elbowFor } from './bodyAids';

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

export function applySpeakerPose(model, boneMapper = null) {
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

function applyTPose(model, boneMapper = null) {
  const arms = getArmChain(model, boneMapper);
  // Straight out to the sides, level with the shoulders — the definition of a
  // T-pose, reached by aiming rather than by offsetting from the rest pose.
  aimBone(model, arms.leftUpperArm, arms.leftForeArm, new THREE.Vector3(1, 0, 0));
  aimBone(model, arms.leftForeArm, arms.leftHand, new THREE.Vector3(1, 0, 0));
  aimBone(model, arms.rightUpperArm, arms.rightForeArm, new THREE.Vector3(-1, 0, 0));
  aimBone(model, arms.rightForeArm, arms.rightHand, new THREE.Vector3(-1, 0, 0));
}

// ── The body the hands have to meet ─────────────────────────────────────────

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const BANDS = 10;

/**
 * Where this body's surface is, in the model's own space, read once from its
 * skin at rest: how far the chest and belly come forward, how wide it is, where
 * the nose is. Arms crossed by angles alone went through a wide belly on one
 * character and floated in front of a child on another.
 */
// Beside the models, not in their userData, which is written into the files the
// character maker saves.
const bodies = new WeakMap();
const hands = new WeakMap();

function bodyOf(model, bones) {
  if (bodies.has(model)) return bodies.get(model);
  const at = (bone) => (bone ? model.worldToLocal(bone.getWorldPosition(V())) : null);
  const [head, hips] = [at(bones.head), at(bones.hips)];
  const shoulders = { left: at(bones.arms.leftUpperArm), right: at(bones.arms.rightUpperArm) };
  if (!head || !hips) return null;
  const top = ((shoulders.left || shoulders.right || head).y);
  const wide = Math.abs((shoulders.left || shoulders.right || V(0.17, 0, 0)).x) || 0.17;
  const torso = Math.max(1e-3, head.y - hips.y);
  const front = new Array(BANDS).fill(-Infinity);
  const beside = [];
  const face = { nose: V(0, head.y + 0.1 * torso, -Infinity), side: 0 };
  const p = V();
  model.traverse((mesh) => {
    if (!mesh.isSkinnedMesh || /^aid_/.test(mesh.name || '')) return;
    const { count } = mesh.geometry.attributes.position;
    const step = Math.max(1, Math.floor(count / 5000));
    for (let i = 0; i < count; i += step) {
      model.worldToLocal(mesh.getVertexPosition(i, p).applyMatrix4(mesh.matrixWorld));
      const band = Math.floor(((p.y - hips.y) / (top - hips.y)) * BANDS);
      if (band >= 0 && band < BANDS && Math.abs(p.x) < wide * 0.7) front[band] = Math.max(front[band], p.z);
      // Beside the thighs, where hands hang: a skirt can be wider than the shoulders.
      if (p.y < hips.y + 0.1 * torso) {
        const low = Math.floor((hips.y + 0.1 * torso - p.y) / (0.1 * torso));
        if (Math.abs(p.z - hips.z) < 0.15 * torso) beside[low] = Math.max(beside[low] || 0, Math.abs(p.x));
      }
      if (p.y > head.y && p.y < head.y + 0.35 * torso) {
        if (Math.abs(p.x) < 0.02 * torso && p.z > face.nose.z) face.nose.copy(p).setX(0);
      }
    }
  });
  const mid = (hips.z + head.z) / 2;
  for (let i = 0; i < BANDS; i += 1) if (!Number.isFinite(front[i])) front[i] = mid + 0.2 * torso;
  if (!Number.isFinite(face.nose.z)) face.nose.z = head.z + 0.2 * torso;
  const body = {
    head, hips, torso, top, wide,
    nose: face.nose,
    /** How far out the body, or its skirt, is where a hand hangs. */
    sideAt(y) { return beside[Math.floor((hips.y + 0.1 * torso - y) / (0.1 * torso))] || 0; },
    /** The front of the body at a height, and just around it. */
    frontAt(y) {
      const i = Math.min(BANDS - 1, Math.max(0, Math.round(((y - hips.y) / (top - hips.y)) * BANDS - 0.5)));
      return Math.max(front[i], front[Math.max(0, i - 1)], front[Math.min(BANDS - 1, i + 1)]);
    },
  };
  bodies.set(model, body);
  return body;
}

// ── Hands ───────────────────────────────────────────────────────────────────

const FINGERS = ['Index', 'Middle', 'Ring', 'Pinky'];
const named = (side, finger, k) => {
  const [S, long] = side === 'left' ? ['L', 'Left'] : ['R', 'Right'];
  return [
    `${long}Hand${finger}${k}`, `mixamorig${long}Hand${finger}${k}`, `mixamorig:${long}Hand${finger}${k}`,
    `J_Bip_${S}_${finger === 'Pinky' ? 'Little' : finger}${k}`,
    `CC_Base_${S}_${finger === 'Middle' ? 'Mid' : finger}${k}`,
  ].map((n) => n.toLowerCase());
};

function fingersOf(model, side) {
  const known = hands.get(model) || {};
  if (known[side]) return known[side];
  const byName = new Map();
  model.traverse((n) => { if (n.isBone) byName.set(String(n.name || '').toLowerCase(), n); });
  const out = {};
  for (const finger of [...FINGERS, 'Thumb']) {
    out[finger] = [1, 2, 3].map((k) => named(side, finger, k).map((n) => byName.get(n)).find(Boolean) || null);
  }
  hands.set(model, { ...known, [side]: out });
  return out;
}

/** Turns a bone by a rotation given in the world. */
function turnInWorld(bone, rotation) {
  const parent = bone.parent ? bone.parent.getWorldQuaternion(new THREE.Quaternion()) : new THREE.Quaternion();
  bone.quaternion.premultiply(parent.clone().invert().multiply(rotation).multiply(parent));
  bone.updateMatrixWorld(true);
}

/** Turns a bone about axes of the character: x to its left, y up, z ahead. In degrees. */
function lean(model, bone, x = 0, y = 0, z = 0) {
  if (!bone) return;
  const deg = THREE.MathUtils.degToRad;
  const m = model.getWorldQuaternion(new THREE.Quaternion());
  const turn = new THREE.Quaternion().setFromEuler(new THREE.Euler(deg(x), deg(y), deg(z)));
  turnInWorld(bone, m.clone().multiply(turn).multiply(m.clone().invert()));
}

/** Which way the fingers go, the thumb's side and the palm, in the world. */
function handFrame(model, hand, side) {
  const f = fingersOf(model, side);
  if (!f.Middle[0] || !f.Index[0] || !f.Pinky[0]) return null;
  const at = (b) => b.getWorldPosition(V());
  const ahead = at(f.Middle[0]).sub(at(hand)).normalize();
  const across = at(f.Index[0]).sub(at(f.Pinky[0]));
  across.addScaledVector(ahead, -across.dot(ahead)).normalize();
  const palm = across.clone().cross(ahead).multiplyScalar(side === 'left' ? -1 : 1);
  return { ahead, across, palm, turn: new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(ahead, palm, ahead.clone().cross(palm))) };
}

/** Turns the hand so its fingers go one way and its palm looks another (both in the character's space). */
function faceHand(model, arms, side, fingers, palm) {
  const hand = arms[`${side}Hand`];
  const fore = arms[`${side}ForeArm`];
  const now = hand && handFrame(model, hand, side);
  if (!now) return;
  const m = model.getWorldQuaternion(new THREE.Quaternion());
  const x = fingers.clone().normalize().applyQuaternion(m);
  const y = palm.clone().applyQuaternion(m);
  y.addScaledVector(x, -y.dot(x)).normalize();
  const goal = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, x.clone().cross(y)));
  const delta = goal.clone().multiply(now.turn.clone().invert());
  // Half of the twist is the forearm's, as in an arm: all of it at the wrist
  // wrung the sleeve like a cloth.
  const along = hand.getWorldPosition(V()).sub(fore.getWorldPosition(V())).normalize();
  const twist = new THREE.Quaternion(...along.clone().multiplyScalar(along.dot(V(delta.x, delta.y, delta.z))).toArray(), delta.w).normalize();
  if (Number.isFinite(twist.x)) turnInWorld(fore, new THREE.Quaternion().slerp(twist, 0.5));
  turnInWorld(hand, goal.multiply(handFrame(model, hand, side).turn.invert()));
}

// How far each joint of a finger closes, in degrees, by shape of the hand.
// Turned about the line of the knuckles: these used to turn about the arm,
// which twisted each finger in place, and a "fist" was an open hand.
const SHAPES = {
  open: { fan: 0 },
  spread: { fan: 9 },
  loose: { Index: [12, 18, 10], Middle: [16, 22, 12], Ring: [20, 25, 14], Pinky: [24, 28, 16] },
  fist: { Index: [72, 92, 55], Middle: [76, 95, 55], Ring: [78, 95, 55], Pinky: [80, 92, 55], thumb: 'in' },
  point: { Index: [4, 4, 2], Middle: [74, 95, 55], Ring: [78, 95, 55], Pinky: [80, 92, 55], thumb: 'in' },
  thumb: { Index: [74, 95, 55], Middle: [78, 95, 55], Ring: [80, 95, 55], Pinky: [82, 92, 55], thumb: 'up' },
};

function shapeHand(model, arms, side, shape) {
  const hand = arms[`${side}Hand`];
  const frame = hand && handFrame(model, hand, side);
  if (!frame) return;
  const want = SHAPES[shape];
  const deg = THREE.MathUtils.degToRad;
  const hinge = frame.ahead.clone().cross(frame.palm).normalize();
  const joints = fingersOf(model, side);
  for (const finger of FINGERS) {
    joints[finger].forEach((bone, i) => {
      if (bone && want[finger]) turnInWorld(bone, new THREE.Quaternion().setFromAxisAngle(hinge, deg(want[finger][i])));
    });
    const fan = { Index: 1, Middle: 0.3, Ring: -0.4, Pinky: -1.2 }[finger] * (want.fan || 0);
    if (fan && joints[finger][0]) turnInWorld(joints[finger][0], new THREE.Quaternion().setFromAxisAngle(frame.ahead.clone().cross(frame.across).normalize(), deg(fan)));
  }
  if (!want.thumb) return;
  const goals = want.thumb === 'up'
    ? [[0.25, 1, 0.1], [0.05, 1, 0], [-0.05, 1, 0]]
    : [[0.7, 0.35, 0.65], [0.5, -0.45, 0.75], [0.1, -1, 0.35]];
  const m = model.getWorldQuaternion(new THREE.Quaternion()).invert();
  const thumb = joints.Thumb;
  for (let i = 0; i < 2; i += 1) {
    const [a, b, c] = goals[i];
    const way = frame.ahead.clone().multiplyScalar(a).addScaledVector(frame.across, b).addScaledVector(frame.palm, c);
    aimBone(model, thumb[i], thumb[i + 1], way.applyQuaternion(m));
  }
}

// ── Poses ───────────────────────────────────────────────────────────────────

/**
 * The lowest bone of the back that does not carry the legs with it. In
 * Rocketbox's skeleton the thighs hang from the first one, and leaning it
 * lifted the feet off the floor.
 */
export function trunkOf(boneMapper, otherwise = null) {
  const thigh = boneMapper?.get('leftUpperLeg');
  const carriesLegs = (bone) => { let up = thigh; while (up) { if (up === bone) return true; up = up.parent; } return false; };
  return ['spine', 'chest', 'upperChest'].map((n) => boneMapper?.get(n)).find((b) => b && !carriesLegs(b)) || otherwise;
}

/** Everything a pose needs about one character, by name. */
function bodyParts(model, boneMapper) {
  const arms = getArmChain(model, boneMapper);
  const get = (name, patterns) => getBone(model, boneMapper, name, patterns);
  const bones = {
    arms,
    hips: get('hips', [/hips?/, /pelvis/]),
    chest: get('upperChest', [/spine_?2/, /chest/]) || get('chest', [/spine_?1/]),
    neck: get('neck', [/neck/]),
    head: get('head', [/^(?!.*(end|top)).*head/]),
    leftShoulder: get('leftShoulder', [/leftshoulder/, /l_clavicle/, /clavicle_l/]),
    rightShoulder: get('rightShoulder', [/rightshoulder/, /r_clavicle/, /clavicle_r/]),
  };
  bones.spine = trunkOf(boneMapper, bones.chest) || get('spine', [/spine(?:0?1)?/, /chest/]);
  return bones;
}

function stand(model, boneMapper) {
  const bones = bodyParts(model, boneMapper);
  const body = bodyOf(model, bones);
  const { arms } = bones;
  const at = (bone) => model.worldToLocal(bone.getWorldPosition(V()));
  const turn = (name, x, y, z) => lean(model, bones[name], x, y, z);
  /**
   * Puts a hand somewhere. `where` receives the shoulder as it is now, the
   * arm's length and the hand's, so a pose fits a child and an adult alike.
   */
  const hand = (side, where, { bend = [0, -1, -0.2], fingers, palm, shape = 'loose' }) => {
    const [upper, fore, wrist] = ['UpperArm', 'ForeArm', 'Hand'].map((n) => arms[side + n]);
    if (!upper || !fore || !wrist || !body) return;
    const s = side === 'left' ? 1 : -1;
    const [a, b, c] = [at(upper), at(fore), at(wrist)];
    const [up, low] = [a.distanceTo(b), b.distanceTo(c)];
    if (!(up > 1e-6 && low > 1e-6)) return;
    const middle = fingersOf(model, side).Middle[0];
    const size = middle ? c.distanceTo(at(middle)) : low * 0.38;
    const goal = V(...where({ shoulder: a, arm: up + low, size, s }));
    const { elbow, hand: reached } = elbowFor(a, goal, up, low, V(bend[0] * s, bend[1], bend[2]).normalize());
    aimBone(model, upper, fore, elbow.clone().sub(a));
    aimBone(model, fore, wrist, reached.clone().sub(elbow));
    if (fingers) faceHand(model, arms, side, V(fingers[0] * s, fingers[1], fingers[2]), V(palm[0] * s, palm[1], palm[2]));
    shapeHand(model, arms, side, shape);
  };
  const both = (where, how) => { hand('left', where, how); hand('right', where, how); };
  /** Shoulders up (or, below zero, let fall), in degrees. */
  const shoulders = (up) => { lean(model, bones.leftShoulder, 0, 0, up); lean(model, bones.rightShoulder, 0, 0, -up); };
  const rest = (side) => {
    relaxArm(model, arms, side);
    const wrist = arms[`${side}Hand`];
    const fore = arms[`${side}ForeArm`];
    const upper = arms[`${side}UpperArm`];
    if (body && wrist && fore && upper) {
      const [a, b, c] = [at(upper), at(fore), at(wrist)];
      const size = b.distanceTo(c) * 0.38;
      const s = side === 'left' ? 1 : -1;
      const short = Math.max(body.sideAt(c.y), body.sideAt(c.y - size)) + 0.45 * size - s * c.x;
      // A wide skirt pushes the hand out, or it hangs inside the cloth.
      if (short > 0) {
        const out = Math.min(0.6, short / a.distanceTo(c));
        aimBone(model, upper, fore, b.sub(a).normalize().add(V(s * out, 0, 0)));
        aimBone(model, fore, wrist, c.sub(at(fore)).normalize().add(V(s * out, 0, 0)));
      }
    }
    shapeHand(model, arms, side, 'loose');
  };
  return { model, boneMapper, bones, body, arms, at, turn, hand, both, shoulders, rest };
}

/**
 * Every pose made in code. `k` is where in its movement it is, between the ends
 * its beat names below; 0 for those that have none.
 *
 * Fingers and palm are written for the left hand: x is away from the body.
 */
const POSES = {
  neutral: ({ rest }) => { rest('left'); rest('right'); },

  hands_on_hips: ({ model, boneMapper }) => applyHandsOnHipsPose(model, boneMapper),

  t_pose: ({ model, boneMapper }) => applyTPose(model, boneMapper),

  wave: ({ rest, hand, turn }, k) => {
    turn('head', 0, -4, 2);
    rest('left');
    // From the elbow, palm to whoever it greets.
    hand('right', ({ shoulder: p, arm }) => [p.x - (0.36 + 0.15 * k) * arm, p.y + (0.3 - 0.03 * k * k) * arm, p.z + 0.24 * arm],
      { bend: [0.7, -1, -0.1], fingers: [0.1 + 0.45 * k, 1, 0.05], palm: [0, 0, 1], shape: 'spread' });
  },

  salute: ({ rest, hand, body }) => {
    rest('left');
    // The tips of the fingers beside the brow, the elbow out at the shoulder's height.
    const way = V(0.72, 0.62, 0.05).normalize();
    hand('right', ({ size }) => {
      const tip = V(-0.13 * body.torso, body.nose.y + 0.105 * body.torso, body.nose.z - 0.045 * body.torso);
      return tip.addScaledVector(way, -1.95 * size).toArray();
    }, { bend: [1, -0.25, 0.2], fingers: [-0.72, 0.62, 0.05], palm: [-0.35, -0.75, -0.45], shape: 'open' });
  },

  arms_crossed: ({ hand, body }) => {
    const y = body.top - 0.4 * (body.top - body.hips.y);
    const z = body.frontAt(y);
    // One forearm against the chest, its hand under the other arm; the other
    // over it, its hand on the arm.
    hand('right', ({ size }) => [0.26 * body.wide, y - 0.1 * size, z + 0.35 * size],
      { bend: [0.55, -1, 0.1], fingers: [-1, 0.12, -0.25], palm: [0, 0, -1], shape: 'open' });
    hand('left', ({ size }) => [-0.3 * body.wide, y + 0.25 * size, z + 0.95 * size],
      { bend: [0.55, -1, 0.35], fingers: [-1, 0.22, -0.42], palm: [-0.3, -0.1, -1], shape: 'loose' });
  },

  think: ({ hand, turn, body, arms, at }, k) => {
    turn('neck', 2, 6, 3);
    turn('head', 2 + 1.5 * k, 3 + 2 * k, 2);
    // The fist under the chin, and the other hand holding that elbow up.
    hand('right', ({ size }) => [-0.03 * body.torso, body.nose.y - 0.115 * body.torso - 1.2 * size, body.nose.z + 0.1 * size],
      { bend: [0.15, -1, 1.1], fingers: [-0.1, 1, -0.05], palm: [0, 0, -1], shape: 'fist' });
    if (!arms.rightForeArm) return;
    const elbow = at(arms.rightForeArm);
    hand('left', ({ size }) => [elbow.x + 0.75 * size, elbow.y - 0.5 * size, Math.max(elbow.z, body.frontAt(elbow.y) + 0.5 * size)],
      { bend: [0.35, -1, 0.9], fingers: [-1, 0.05, 0.05], palm: [0, 1, -0.2], shape: 'loose' });
  },

  point: ({ rest, hand, turn }, k) => {
    turn('spine', 0, -5, 0);
    turn('head', 0, -9, 0);
    rest('left');
    // Ahead and to its own side: straight at who watches, the finger hides
    // behind itself, and it is a gesture nobody likes to receive.
    hand('right', ({ shoulder: p, arm }) => [p.x - 0.5 * arm, p.y - 0.1 * arm, p.z + (0.8 + 0.05 * k) * arm],
      { bend: [0.4, -1, 0], fingers: [0.5, 0, 0.85], palm: [-0.35, -1, 0], shape: 'point' });
  },

  bow: ({ model, boneMapper, rest }, k) => { rest('left'); rest('right'); bend(model, boneMapper, k); },

  pray: ({ turn, both, body }, k) => {
    turn('neck', 6, 0, 0);
    turn('head', 7 + k, 0, 0);
    const y = body.top - 0.3 * (body.top - body.hips.y);
    both(({ size, s }) => [s * 0.17 * size, y - 0.8 * size, body.frontAt(y) + 0.95 * size],
      { bend: [0.8, -1, -0.1], fingers: [0, 1, 0.12], palm: [-1, 0, 0], shape: 'open' });
  },

  shrug: ({ turn, shoulders, both }, k) => {
    // Shoulders, head and open hands go up together, and part of the way back.
    shoulders(3 + 10 * k);
    turn('head', 0, 0, 3 + 5 * k);
    both(({ shoulder: p, arm, s }) => [p.x + s * (0.28 + 0.16 * k) * arm, p.y - (0.62 - 0.14 * k) * arm, p.z + 0.42 * arm],
      { bend: [0.5, -1, -0.25], fingers: [0.85, 0.05 + 0.1 * k, 0.5], palm: [0.05, 1, 0.12], shape: 'loose' });
  },

  celebrate: ({ turn, both }, k) => {
    turn('head', -4, 0, 0);
    both(({ shoulder: p, arm, s }) => [p.x + s * 0.26 * arm, p.y + (0.78 + 0.12 * k) * arm, p.z + 0.08 * arm],
      { bend: [1, -0.3, 0], fingers: [-0.05, 1, 0], palm: [-0.4, 0, 1], shape: 'fist' });
  },

  present: ({ both }, k) => {
    // Open to both sides at the waist, palms up. At the shoulders it was a T-pose.
    both(({ shoulder: p, arm, s }) => [p.x + s * (0.4 + 0.06 * k) * arm, p.y - 0.48 * arm, p.z + 0.5 * arm],
      { bend: [0.35, -1, -0.3], fingers: [0.62, 0.12, 0.75], palm: [-0.05, 1, 0.1], shape: 'loose' });
  },

  sad: ({ turn, shoulders, rest }, k) => {
    // Let go rather than bent double: the clip this replaces showed the top of
    // the head, and nobody reads a feeling from hair.
    turn('spine', 5, 0, 0);
    turn('chest', 6, 0, 0);
    turn('neck', 9, 0, 0);
    turn('head', 9, 5 * k, 2);
    shoulders(-5);
    rest('left');
    rest('right');
  },

  happy: ({ turn, both, body }, k) => {
    turn('head', -2, 0, 3 * k);
    both(({ shoulder: p, arm, s, size }) => [p.x - s * 0.1 * arm, p.y - (0.2 - 0.05 * k) * arm, Math.max(p.z + 0.4 * arm, body.frontAt(p.y - 0.2 * arm) + size)],
      { bend: [0.7, -1, -0.1], fingers: [-0.1, 1, 0.1], palm: [-1, 0, 0.25], shape: 'fist' });
  },

  surprised: ({ turn, shoulders, both }, k) => {
    turn('spine', -4, 0, 0);
    turn('head', -3 - k, 0, 0);
    shoulders(6);
    both(({ shoulder: p, arm, s }) => [p.x + s * (0.1 + 0.03 * k) * arm, p.y + 0.02 * arm, p.z + 0.42 * arm],
      { bend: [0.6, -1, -0.1], fingers: [0.18, 1, 0.1], palm: [-0.35, 0, 1], shape: 'spread' });
  },

  angry: ({ turn, shoulders, both }, k) => {
    turn('spine', 4, 0, 0);
    turn('neck', 6, 0, 0);
    turn('head', 1 + k, 0, 0);
    shoulders(5);
    both(({ shoulder: p, arm, s }) => [p.x + s * 0.3 * arm, p.y - 0.86 * arm, p.z + 0.14 * arm],
      { bend: [0.8, 0, -0.7], fingers: [0.05, -1, 0.15], palm: [-1, 0, 0], shape: 'fist' });
  },

  worried: ({ turn, shoulders, hand, body }, k) => {
    turn('chest', 4, 0, 0);
    turn('head', 5, 4 * k, 4);
    shoulders(7);
    const y = body.top - 0.42 * (body.top - body.hips.y);
    // One hand held in the other, close to the chest.
    hand('right', ({ size }) => [-0.6 * size, y - 0.1 * size, body.frontAt(y) + 0.55 * size],
      { bend: [0.5, -1, -0.1], fingers: [-0.85, 0.5, 0.1], palm: [0, -0.1, -1], shape: 'fist' });
    hand('left', ({ size }) => [0.55 * size, y - 0.2 * size, body.frontAt(y) + 1.05 * size],
      { bend: [0.5, -1, -0.1], fingers: [-0.85, 0.45, 0], palm: [-0.1, -0.1, -1], shape: 'loose' });
  },

  listen: ({ turn, hand, body }, k) => {
    turn('spine', 3, 0, 0);
    turn('head', 1 + 4 * k, 0, 6);
    const y = body.top - 0.78 * (body.top - body.hips.y);
    hand('right', ({ size }) => [-0.55 * size, y, body.frontAt(y) + 0.45 * size],
      { bend: [0.6, -1, -0.4], fingers: [-0.9, -0.35, 0.05], palm: [0, 0, -1], shape: 'loose' });
    hand('left', ({ size }) => [0.6 * size, y + 0.15 * size, body.frontAt(y) + 0.85 * size],
      { bend: [0.6, -1, -0.4], fingers: [-0.9, -0.35, 0], palm: [0, 0, -1], shape: 'loose' });
  },

  thumbs_up: ({ rest, hand, turn }, k) => {
    turn('head', 2, -3, 3);
    rest('left');
    hand('right', ({ shoulder: p, arm }) => [p.x - 0.02 * arm, p.y - (0.3 - 0.04 * k) * arm, p.z + 0.62 * arm],
      { bend: [0.5, -1, -0.2], fingers: [-0.45, 0.02, 0.9], palm: [-0.9, 0, -0.45], shape: 'thumb' });
  },

  clap: ({ both, body, turn }, k) => {
    turn('head', -1, 0, 0);
    const y = body.top - 0.3 * (body.top - body.hips.y);
    both(({ size, s, arm }) => [s * (0.2 * size + 0.17 * (1 - k) * arm), y - 0.2 * size, Math.max(body.frontAt(y) + 1.4 * size, body.hips.z + 0.42 * arm)],
      { bend: [0.7, -1, -0.1], fingers: [0.12 * (1 - k), 0.75, 0.65], palm: [-1, 0, 0], shape: 'open' });
  },
};

/** Bends at the hips, back straight: `k` from standing to fully bowed. */
function bend(model, boneMapper, k) {
  const hips = getBone(model, boneMapper, 'hips', [/hips?/, /pelvis/]);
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
  const inverse = model.getWorldQuaternion(new THREE.Quaternion()).invert();
  const standing = thighs.map(([upper, lower]) => lower.getWorldPosition(V()).sub(upper.getWorldPosition(V())).applyQuaternion(inverse));
  const { spine, chest, neck } = bodyParts(model, boneMapper);
  lean(model, hips, 24 * k, 0, 0);
  lean(model, spine, 9 * k, 0, 0);
  if (chest !== spine) lean(model, chest, 6 * k, 0, 0);
  // The head goes down with the bow: held level, the face looked out at the
  // audience from a folded body, which reads as peering, not bowing.
  lean(model, neck, 6 * k, 0, 0);
  thighs.forEach(([upper, lower], i) => aimBone(model, upper, lower, standing[i]));
}

const wavy = (t) => 0.5 - 0.5 * Math.cos(2 * Math.PI * t);
const ease = (t) => { const x = Math.min(1, Math.max(0, t)); return x * x * (3 - 2 * x); };
/** There, a while, and back: `up` and `down` last `slope` seconds. */
const hold = (t, from, to, slope) => Math.min(ease((t - from) / slope), 1 - ease((t - to) / slope));

/**
 * How each pose moves: `from` and `to` are the ends (`k` above), `at` how far
 * between them it is at a moment of its `period`, `rest` where it stays when
 * asked to be calm, or to play once. Every movement is slow or short and then
 * stops: nothing here may startle, and a hand that never stops waving would.
 */
const BEATS = {
  wave: { from: -1, to: 1, rest: 0.5, period: 5.5, at: (t) => 0.5 + 0.5 * Math.sin(2 * Math.PI * 1.1 * t) * hold(t, 0, 2.4, 0.35) },
  clap: { from: 0, to: 1, rest: 0, period: 5, at: (t) => (t < 2.6 ? wavy(t / 0.52) : 0) },
  bow: { from: 0, to: 1, rest: 1, period: 7, at: (t) => hold(t, 0.4, 3.6, 1.1) },
  shrug: { from: 0, to: 1, rest: 1, period: 5.5, at: (t) => 0.25 + 0.75 * hold(t, 0.2, 2.6, 0.5) },
  celebrate: { from: -1, to: 1, rest: 0.8, period: 5, at: (t) => 0.8 - 0.8 * wavy(t / 0.8) * (t < 2.4 ? 1 : 0) },
  happy: { from: -1, to: 1, rest: 0.6, period: 5.6, at: (t) => 0.6 - 0.6 * wavy(t / 1.4) * (t < 2.8 ? 1 : 0) },
  thumbs_up: { from: -1, to: 1, rest: 0.5, period: 5, at: (t) => 0.5 + 0.5 * Math.sin(2 * Math.PI * t) * hold(t, 0, 1.6, 0.4) },
  point: { from: -1, to: 1, rest: 0.5, period: 5, at: (t) => 0.5 + 0.5 * hold(t, 0.4, 1.6, 0.6) },
  present: { from: -1, to: 1, rest: 0.6, period: 6, at: (t) => wavy(t / 6) },
  think: { from: -1, to: 1, rest: 0.5, period: 8, at: (t) => wavy(t / 8) },
  pray: { from: -1, to: 1, rest: 0.5, period: 7, at: (t) => wavy(t / 7) },
  // Slow nods, two and a pause: what says "I am with you" to who speaks.
  listen: { from: 0, to: 1, rest: 0, period: 6.5, at: (t) => (t < 2.6 ? wavy(t / 1.3) : 0) },
  sad: { from: -1, to: 1, rest: 0.5, period: 9, at: (t) => wavy(t / 9) },
  surprised: { from: -1, to: 1, rest: 0.5, period: 5, at: (t) => wavy(t / 5) },
  angry: { from: -1, to: 1, rest: 0.5, period: 4, at: (t) => wavy(t / 4) },
  worried: { from: -1, to: 1, rest: 0.5, period: 5, at: (t) => wavy(t / 5) },
};

export const STATIC_POSES = Object.keys(POSES);
export const isStaticPose = (preset) => Object.prototype.hasOwnProperty.call(POSES, preset);
export const beatOf = (preset) => BEATS[preset] || null;

/** Poses the model, which must be at rest. @param {number} k see POSES */
export function applyStaticPose(model, boneMapper, preset, k = 0) {
  const on = stand(model, boneMapper);
  // A rig without a head or hips has no body to measure the poses against.
  if (!on.body && !['neutral', 't_pose', 'hands_on_hips', 'bow'].includes(preset)) { on.rest('left'); on.rest('right'); return; }
  POSES[preset](on, k);
}
