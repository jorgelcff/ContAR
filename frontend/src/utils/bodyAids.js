// A wheelchair, a cane or a white cane made in the character maker, and how the
// body keeps to it (/teste/avatar).
//
// The poses are recorded on people standing with both hands free. So the file is
// saved already seated or beside its cane, and after each pose is drawn this
// puts the legs back on the chair, or the hand back on the cane. It is told by
// the name of a node in the file, so it holds wherever the character is shown.

import * as THREE from 'three';

export const AIDS = ['wheelchair', 'cane', 'whitecane'];

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const LOWER = ['Hips', 'LeftUpLeg', 'RightUpLeg', 'LeftLeg', 'RightLeg', 'LeftFoot', 'RightFoot', 'LeftToeBase', 'RightToeBase'];
const FINGERS = ['Index', 'Middle', 'Ring', 'Pinky'];
const smooth = (t) => { const k = Math.min(1, Math.max(0, t)); return k * k * (3 - 2 * k); };

/** Which aid a model carries, from the node that holds it. */
export function aidOf(model) {
  let found = null;
  model?.traverse?.((node) => {
    const kind = /^aid_([a-z]+)/.exec(node.name || '')?.[1];
    if (!found && AIDS.includes(kind)) found = { kind, node };
  });
  return found;
}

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
 * Where the left hand holds a cane, on a body standing with its arms out: a
 * support cane reaches the wrist of an arm that hangs, a white cane is held in
 * front of the waist.
 */
export function gripOf(kind, { shoulder, elbow, wrist }) {
  const arm = shoulder.distanceTo(elbow) + elbow.distanceTo(wrist);
  return kind === 'cane'
    ? V(shoulder.x + 0.2 * arm, shoulder.y - 1.187 * arm, shoulder.z + 0.1 * arm)
    : V(shoulder.x - 0.02 * arm, shoulder.y - 0.86 * arm, shoulder.z + 0.62 * arm);
}

/** Holds a body to its aid. Made while the model is as it came in its file. */
export class AidHold {
  constructor(model) {
    const aid = aidOf(model);
    this.model = model;
    this.kind = aid?.kind || null;
    if (!aid) return;
    this.node = aid.node;
    this.bones = {};
    model.traverse((n) => { if (n.isBone) this.bones[n.name] = n; });
    if (!['LeftArm', 'LeftForeArm', 'LeftHand', 'RightArm', 'RightForeArm', 'RightHand', 'LeftUpLeg', 'LeftLeg'].every((n) => this.bones[n])) { this.kind = null; return; }
    model.updateMatrixWorld(true);
    this.rest = {};
    for (const [name, bone] of Object.entries(this.bones)) {
      this.rest[name] = { local: bone.quaternion.clone(), spot: bone.position.clone(), turn: this.turnOf(bone), at: this.placeOf(bone) };
    }
    this.stand = this.node.position.clone();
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
      this.handOnCane();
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

  handOnCane() {
    const at = (n) => this.rest[n].at;
    const grip = gripOf(this.kind, { shoulder: at('LeftArm'), elbow: at('LeftForeArm'), wrist: at('LeftHand') });
    // A cane goes with the opposite foot.
    if (this.kind === 'cane' && this.bones.RightFoot) {
      const step = this.placeOf(this.bones.RightFoot).sub(at('RightFoot'));
      const move = V(0, Math.max(0, step.y) * 0.4, THREE.MathUtils.clamp(step.z * 0.5, -0.12, 0.16));
      this.node.position.copy(this.stand).add(move);
      grip.add(move);
    }
    // A white cane sweeps the floor ahead of the foot that comes next, turning in the hand.
    if (this.kind === 'whitecane' && this.bones.RightFoot && this.bones.LeftFoot) {
      const step = this.placeOf(this.bones.RightFoot).z - this.placeOf(this.bones.LeftFoot).z;
      this.node.rotation.y = THREE.MathUtils.clamp(step * 0.8, -0.35, 0.35);
      this.node.position.copy(this.stand).add(grip).sub(grip.clone().applyEuler(this.node.rotation));
    }
    const hold = this.kind === 'cane'
      ? new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, -Math.PI / 2))
      : new THREE.Quaternion().setFromUnitVectors(V(0, -1, 0), V(0, -0.72, 0.69)).multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, -Math.PI / 2)));
    // The palm, not the wrist, is what is on it.
    const palm = this.rest.LeftHandMiddle1 ? this.rest.LeftHandMiddle1.at.clone().sub(at('LeftHand')) : V(0.08, 0, 0);
    const wrist = grip.clone().sub(palm.add(V(0, -0.02, 0)).applyQuaternion(hold));
    this.reach('Left', wrist, V(0.5, 0, -0.85), hold, 1);
    this.closeHand('Left');
  }

  closeHand(side) {
    const bend = new THREE.Quaternion();
    const turn = (name, axis, angle) => {
      const bone = this.bones[name];
      if (!bone) return;
      const { local, turn: rest } = this.rest[name];
      bend.setFromAxisAngle(axis, angle);
      bone.quaternion.copy(local).multiply(rest.clone().invert().multiply(bend).multiply(rest));
    };
    for (const finger of FINGERS) for (const [k, angle] of [[1, 1.15], [2, 1.35], [3, 0.8]]) turn(`${side}Hand${finger}${k}`, V(0, 0, 1), -angle);
    turn(`${side}HandThumb1`, V(0, 0, 1), -0.7);
    turn(`${side}HandThumb2`, V(0, 1, 0), 0.5);
  }
}
