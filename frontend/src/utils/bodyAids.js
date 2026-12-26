// A wheelchair, a cane, crutches or a walker made in the character maker, and how the
// body keeps to it (/teste/avatar).
//
// The poses are recorded on people standing with both hands free. So the file is
// saved already seated or beside its cane, and after each pose is drawn this
// puts the legs back on the chair, or the hand back on the cane. It is told by
// the name of a node in the file, so it holds wherever the character is shown.

import * as THREE from 'three';
import { gripOn, turnTo } from './handGrip';

export const AIDS = ['wheelchair', 'walker', 'crutches', 'cane', 'whitecane'];
const NODES = ['wheelchair', 'walker', 'crutch', 'cane', 'whitecane'];
/** Which way an elbow points when the hand is on something. */
export const POLE = (s) => new THREE.Vector3(s * 0.5, 0, -0.85);
/** How far down the forearm the cuff of a crutch is. */
export const CUFF = 0.36;

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const LOWER = ['Hips', 'LeftUpLeg', 'RightUpLeg', 'LeftLeg', 'RightLeg', 'LeftFoot', 'RightFoot', 'LeftToeBase', 'RightToeBase'];
const smooth = (t) => { const k = Math.min(1, Math.max(0, t)); return k * k * (3 - 2 * k); };

/** What a model carries, from the nodes that hold it: two, with a pair of crutches. */
export function aidsOf(model) {
  const found = [];
  model?.traverse?.((node) => {
    const [, kind, right] = /^aid_([a-z]+)(_right)?/.exec(node.name || '') || [];
    if (NODES.includes(kind)) found.push({ kind, node, sides: kind === 'walker' ? ['Left', 'Right'] : [right ? 'Right' : 'Left'] });
  });
  return found;
}
export const aidOf = (model) => aidsOf(model)[0] || null;

/**
 * Where the elbow goes when the hand must be at `hand`, bending toward `pole`.
 * A hand out of reach is brought in to where the arm can get.
 */
export function elbowFor(shoulder, hand, upper, fore, pole) {
  const way = hand.clone().sub(shoulder);
  const far = Math.min(Math.max(way.length(), Math.abs(upper - fore) + 1e-4), (upper + fore) * 0.999);
  way.normalize();
  const along = (upper * upper - fore * fore + far * far) / (2 * far);
  const out = pole.clone().addScaledVector(way, -pole.dot(way)).normalize();
  return {
    elbow: shoulder.clone().addScaledVector(way, along).addScaledVector(out, Math.sqrt(Math.max(0, upper * upper - along * along))),
    hand: shoulder.clone().addScaledVector(way, far),
  };
}

/**
 * Where a hand holds what it leans on, on a body standing with its arms out: a
 * support cane reaches the wrist of an arm that hangs, a white cane is held in
 * front of the waist, and a walker ahead of both hips.
 */
export function gripOf(kind, { shoulder, elbow, wrist }) {
  const arm = shoulder.distanceTo(elbow) + elbow.distanceTo(wrist);
  const s = Math.sign(shoulder.x) || 1;
  const [x, y, z] = { cane: [0.2, 1.187, 0.1], crutch: [0.24, 1.13, 0.16], walker: [0.1, 1.1, 0.42], whitecane: [-0.02, 0.98, 0.5] }[kind];
  return V(shoulder.x + s * x * arm, shoulder.y - y * arm, shoulder.z + z * arm);
}

/** Which way a white cane goes from the hand: ahead, down, and to the middle. */
export const caneWay = (grip) => V(-grip.x * 0.9, -grip.y + 0.015, grip.y * 0.95);

// A handle is held across the palm; a white cane, aslant, the thumb along it.
const BAR = { slant: 0, thumb: 'around' };
const HOLDS = { cane: BAR, crutch: BAR, walker: BAR, whitecane: { slant: 1, thumb: 'along' } };

/** Holds a body to its aid. Made while the model is as it came in its file. */
export class AidHold {
  constructor(model) {
    const aids = aidsOf(model);
    this.model = model;
    this.kind = aids[0]?.kind || null;
    if (!aids.length) return;
    this.bones = {};
    model.traverse((n) => { if (n.isBone) this.bones[n.name] = n; });
    if (!['LeftArm', 'LeftForeArm', 'LeftHand', 'RightArm', 'RightForeArm', 'RightHand', 'LeftUpLeg', 'LeftLeg'].every((n) => this.bones[n])) { this.kind = null; return; }
    model.updateMatrixWorld(true);
    this.rest = {};
    for (const [name, bone] of Object.entries(this.bones)) {
      this.rest[name] = { local: bone.quaternion.clone(), spot: bone.position.clone(), turn: this.turnOf(bone), at: this.placeOf(bone) };
    }
    this.hands = this.seated ? [] : aids.flatMap(({ kind, node, sides }) => sides.map((side) => {
      const own = `${side}Hand`;
      const hand = Object.fromEntries(Object.entries(this.rest).filter(([n]) => n.startsWith(own)).map(([n, r]) => [n.slice(own.length) || 'Hand', r.at]));
      return { kind, node, side, s: side === 'Left' ? 1 : -1, stand: node.position.clone(), grip: gripOn(hand, HOLDS[kind]) };
    }));
  }

  get seated() { return this.kind === 'wheelchair'; }

  turnOf(bone) { return this.model.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(bone.getWorldQuaternion(new THREE.Quaternion())); }

  placeOf(bone) { return this.model.worldToLocal(bone.getWorldPosition(new THREE.Vector3())); }

  /** Turns a bone, by how much `share` says, to stand as `turn` (in the model's own space). */
  face(bone, turn, share) {
    const parent = this.turnOf(bone.parent).invert();
    bone.quaternion.slerp(parent.multiply(turn), share);
    bone.updateMatrixWorld(true);
  }

  /** Brings a hand to a place, the elbow out of the way, the hand turned by `hold` from how it rests. */
  reach(side, target, pole, hold, share) {
    const [arm, fore, wrist] = ['Arm', 'ForeArm', 'Hand'].map((n) => this.bones[side + n]);
    const at = [arm, fore, wrist].map((b, i) => this.rest[side + ['Arm', 'ForeArm', 'Hand'][i]].at);
    const shoulder = this.placeOf(arm);
    const { elbow, hand } = elbowFor(shoulder, target, at[0].distanceTo(at[1]), at[1].distanceTo(at[2]), pole);
    const swing = (from, to, a, b) => new THREE.Quaternion().setFromUnitVectors(b.clone().sub(a).normalize(), to.clone().sub(from).normalize());
    this.face(arm, swing(shoulder, elbow, at[0], at[1]).multiply(this.rest[`${side}Arm`].turn), share);
    this.face(fore, swing(elbow, hand, at[1], at[2]).multiply(this.rest[`${side}ForeArm`].turn), share);
    this.face(wrist, hold.clone().multiply(this.rest[`${side}Hand`].turn), share);
  }

  /** After the pose, each frame. */
  update() {
    if (!this.kind) return;
    if (this.seated) {
      for (const name of LOWER) {
        if (!this.bones[name]) continue;
        this.bones[name].quaternion.copy(this.rest[name].local);
        this.bones[name].position.copy(this.rest[name].spot);
      }
      this.model.updateMatrixWorld(true);
      for (const side of ['Left', 'Right']) this.handOnLap(side);
    } else {
      this.model.updateMatrixWorld(true);
      for (const hand of this.hands) this.handOn(hand);
    }
  }

  /** Arms that hang would go through the seat and the wheels, so those hands rest on the thighs. */
  handOnLap(side) {
    const s = side === 'Left' ? 1 : -1;
    const hip = this.rest[`${side}UpLeg`].at;
    const knee = this.rest[`${side}Leg`].at;
    const arm = this.rest[`${side}Arm`].at.distanceTo(this.rest[`${side}ForeArm`].at);
    const lap = hip.clone().lerp(knee, 0.5);
    lap.x += s * 0.04 * arm;
    lap.y += 0.46 * arm;
    const now = this.placeOf(this.bones[`${side}Hand`]);
    const share = 1 - smooth((now.y - lap.y - 0.15 * arm) / (0.8 * arm));
    if (!share) return;
    const hold = new THREE.Quaternion().setFromEuler(new THREE.Euler(0.2, -s * 1.75, 0, 'YXZ'));
    this.reach(side, lap, V(s * 0.75, -0.5, -0.6), hold, share);
  }

  handOn({ kind, node, side, s, stand, grip: held }) {
    const at = (n) => this.rest[n].at;
    const bone = (n) => this.bones[side + n];
    const grip = gripOf(kind, { shoulder: at(`${side}Arm`), elbow: at(`${side}ForeArm`), wrist: at(`${side}Hand`) });
    // With a crutch or a walker both hands are taken: one that a pose raises is
    // let go, or whoever uses them could neither wave nor clap.
    const long = at(`${side}Arm`).distanceTo(at(`${side}ForeArm`)) * 2;
    const share = kind === 'crutch' || kind === 'walker' ? 1 - smooth((this.placeOf(bone('Hand')).y - grip.y - 0.2 * long) / (0.4 * long)) : 1;
    // A cane goes with the opposite foot.
    const other = side === 'Left' ? 'RightFoot' : 'LeftFoot';
    if ((kind === 'cane' || kind === 'crutch') && this.bones[other]) {
      const step = this.placeOf(this.bones[other]).sub(at(other));
      const move = V(0, Math.max(0, step.y) * 0.4, THREE.MathUtils.clamp(step.z * 0.5, -0.12, 0.16)).multiplyScalar(share);
      node.position.copy(stand).add(move);
      grip.add(move);
    }
    // A white cane sweeps the floor ahead of the foot that comes next, turning in the hand.
    if (kind === 'whitecane' && this.bones.RightFoot && this.bones.LeftFoot) {
      const step = this.placeOf(this.bones.RightFoot).z - this.placeOf(this.bones.LeftFoot).z;
      node.rotation.y = THREE.MathUtils.clamp(step * 0.8, -0.35, 0.35);
      node.position.copy(stand).add(grip).sub(grip.clone().applyEuler(node.rotation));
    }
    // The palm comes down on a handle from the outside, and is beside a white cane.
    // Without fingers to close, the hand itself goes there.
    let hold = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, (-s * Math.PI) / 2));
    if (held && kind === 'whitecane') hold = turnTo(held, caneWay(grip).applyEuler(node.rotation), V(-0.9 * s, -0.3, 0));
    else if (held) hold = turnTo(held, V(0, 0, 1), kind === 'walker' ? V(-0.35 * s, -0.94, 0) : V(-0.77 * s, -0.64, 0));
    // The bar goes where the hand closes, not where the wrist is.
    const wrist = held ? grip.clone().sub(held.centre.clone().sub(at(`${side}Hand`)).applyQuaternion(hold)) : grip;
    const { elbow, hand } = elbowFor(this.placeOf(bone('Arm')), wrist, at(`${side}Arm`).distanceTo(at(`${side}ForeArm`)), at(`${side}ForeArm`).distanceTo(at(`${side}Hand`)), POLE(s));
    this.reach(side, wrist, POLE(s), hold, share);
    // Let go, a crutch hangs from its cuff on the forearm.
    if (kind === 'crutch' && share < 1) node.position.add(this.placeOf(bone('ForeArm')).lerp(this.placeOf(bone('Hand')), CUFF).sub(elbow.lerp(hand, CUFF)));
    if (held) this.closeHand(side, held, share);
  }

  /** Each joint as worked out in utils/handGrip.js, whatever the pose did with the fingers. */
  closeHand(side, grip, share = 1) {
    const still = new THREE.Quaternion();
    for (const finger of ['Index', 'Middle', 'Ring', 'Pinky', 'Thumb']) {
      for (const k of [1, 2, 3]) {
        const name = `${side}Hand${finger}${k}`;
        const turn = grip.turns[`${finger}${k}`];
        const bone = this.bones[name];
        if (!bone || !turn) continue;
        const above = k > 1 ? grip.turns[`${finger}${k - 1}`] : still;
        const parent = above.clone().multiply(this.rest[bone.parent.name]?.turn || this.turnOf(bone.parent));
        bone.quaternion.slerp(parent.invert().multiply(turn.clone().multiply(this.rest[name].turn)), share);
      }
    }
  }
}
