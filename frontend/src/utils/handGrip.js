// How a hand closes on a bar: the handle of a cane, or the grip of a white one
// (utils/bodyAids.js). Worked out on the bones of each hand, not from angles
// chosen by eye: those left the handle beside the fist, the thumb in the air
// and a white cane through the wrist, and did worse on the hand of a child.

import * as THREE from 'three';

const FINGERS = ['Index', 'Middle', 'Ring', 'Pinky'];
const STEP = THREE.MathUtils.degToRad(2);
const deg = THREE.MathUtils.degToRad;

/** From wrist to knuckle: what everything else is in proportion to. */
export const handSize = (wrist, knuckle) => wrist.distanceTo(knuckle);
/** The bar a hand of that size closes on: 12 mm for an adult's. */
export const barFor = (size) => Math.min(0.0135, Math.max(0.008, size * 0.13));

/** How near a stretch between two joints comes to the middle of the bar. */
function gapTo(a, b, centre, along) {
  const flat = (p) => p.clone().sub(centre).addScaledVector(along, -p.clone().sub(centre).dot(along));
  const [p, q] = [flat(a), flat(b)];
  const way = q.clone().sub(p);
  const t = way.lengthSq() ? THREE.MathUtils.clamp(-p.dot(way) / way.lengthSq(), 0, 1) : 0;
  return p.addScaledVector(way, t).length();
}

/**
 * @param {Record<string, THREE.Vector3>} at  the joints of one hand at rest, by
 *   short name: Hand, Index1…Index3, …, Thumb1…Thumb3 (and …4, the tips, if any)
 * @param {{slant?: number, thumb?: 'around'|'along'}} how  `slant`: how far the
 *   bar crosses the palm toward the fingers, in radians
 * @returns {{centre, along, palm, radius, turns: Record<string, THREE.Quaternion>}|null}
 *   where the middle of the bar goes, toward the thumb's side, and which way the
 *   palm looks, all with the hand at rest; and how each joint turns, in the same space
 */
export function gripOn(at, { slant = 0, thumb = 'around' } = {}) {
  if (!at.Hand || !FINGERS.every((f) => at[`${f}1`] && at[`${f}2`] && at[`${f}3`])) return null;
  const size = handSize(at.Hand, at.Middle1);
  const radius = barFor(size);
  const thick = size * 0.095; // half of a finger
  const reach = radius + thick;

  const ahead = at.Middle1.clone().sub(at.Hand).normalize();
  const across = at.Index1.clone().sub(at.Pinky1);
  across.addScaledVector(ahead, -across.dot(ahead)).normalize();
  // The palm is on the side the fingers bend to; at rest they already do, a little.
  const palm = across.clone().cross(ahead).normalize();
  const drop = at.Middle3.clone().sub(at.Middle1);
  const thumbSide = at.Thumb2 ? at.Thumb2.clone().sub(at.Hand).dot(palm) : 0;
  if (drop.dot(palm) + thumbSide < 0) palm.negate();

  const along = across.clone().multiplyScalar(Math.cos(slant)).addScaledVector(ahead, Math.sin(slant)).normalize();
  const centre = at.Middle1.clone().lerp(at.Ring1, 0.5).addScaledVector(ahead, -size * 0.12).addScaledVector(palm, reach);

  const turns = {};
  // Each joint closes until its own stretch of finger touches the bar.
  // On a bar held aslant, knuckles give a little toward it.
  const bend = across.clone().add(along).normalize().multiplyScalar(ahead.clone().applyAxisAngle(across, 0.1).dot(palm) > 0 ? 1 : -1);
  for (const finger of FINGERS) {
    const names = [1, 2, 3].map((k) => `${finger}${k}`);
    const p = names.map((n) => at[n].clone());
    p.push(at[`${finger}4`]?.clone() || p[2].clone().addScaledVector(p[2].clone().sub(p[1]), 0.85));
    const whole = new THREE.Quaternion();
    names.forEach((name, j) => {
      const limit = [deg(88), deg(105), deg(70)][j];
      let angle = 0;
      const next = (a) => p[j + 1].clone().sub(p[j]).applyAxisAngle(bend, a).add(p[j]);
      while (angle < limit && gapTo(p[j], next(angle + STEP), centre, along) >= reach - 1e-4) angle += STEP;
      const q = new THREE.Quaternion().setFromAxisAngle(bend, angle);
      for (let k = j + 1; k < p.length; k += 1) p[k].sub(p[j]).applyQuaternion(q).add(p[j]);
      whole.premultiply(q);
      turns[name] = whole.clone();
    });
  }

  if (at.Thumb1 && at.Thumb2 && at.Thumb3) {
    const p = [1, 2, 3].map((k) => at[`Thumb${k}`].clone());
    p.push(at.Thumb4?.clone() || p[2].clone().addScaledVector(p[2].clone().sub(p[1]), 0.85));
    const front = at.Index1.clone().sub(centre).dot(along);
    const goal = centre.clone().addScaledVector(along, front + size * (thumb === 'along' ? 0.5 : 0.24))
      .add((thumb === 'along' ? palm.clone().multiplyScalar(0.8).addScaledVector(ahead, -0.6) : palm.clone().addScaledVector(ahead, 0.25)).normalize().multiplyScalar(reach));
    const whole = [0, 1, 2].map(() => new THREE.Quaternion());
    const own = [0, 1, 2].map(() => new THREE.Quaternion());
    const limits = [deg(55), deg(45), deg(55)];
    const still = new THREE.Quaternion();
    const draw = () => {
      const q = [at.Thumb1.clone(), at.Thumb2.clone(), at.Thumb3.clone(), p[3]];
      const rest = [...q.slice(0, 3), at.Thumb4 || at.Thumb3.clone().addScaledVector(at.Thumb3.clone().sub(at.Thumb2), 0.85)];
      const sum = new THREE.Quaternion();
      for (let j = 0; j < 3; j += 1) {
        sum.multiply(own[j]);
        whole[j].copy(sum);
        p[j + 1].copy(rest[j + 1]).sub(rest[j]).applyQuaternion(sum).add(p[j]);
      }
    };
    for (let pass = 0; pass < 24; pass += 1) {
      for (let j = 2; j >= 0; j -= 1) {
        const [from, to] = [p[3].clone().sub(p[j]).normalize(), goal.clone().sub(p[j]).normalize()];
        const q = new THREE.Quaternion().setFromUnitVectors(from, to);
        // As a turn of this joint alone, with what the ones before it did taken out.
        const before = j ? whole[j - 1] : still;
        own[j].premultiply(before.clone().invert().multiply(q).multiply(before));
        const angle = own[j].angleTo(still);
        if (angle > limits[j]) own[j].slerp(still, 1 - limits[j] / angle);
        draw();
      }
    }
    [1, 2, 3].forEach((k, j) => { turns[`Thumb${k}`] = whole[j].clone(); });
  }
  return { centre, along, palm, radius, turns };
}

/** The turn that brings a hand at rest to hold a bar that runs `along`, the palm toward `palm`. */
export function turnTo(grip, along, palm) {
  const frame = (u, n) => {
    const x = u.clone().normalize();
    const y = n.clone().addScaledVector(x, -n.dot(x)).normalize();
    return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, x.clone().cross(y)));
  };
  return frame(along, palm).multiply(frame(grip.along, grip.palm).invert());
}
