// The wheelchair, the canes and the artificial leg themselves, made by code to
// the measure of the body (/teste/avatar). What keeps a body to them in every
// pose is in bodyAids.js.

import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { caneWay, CUFF, elbowFor, gripOf, POLE } from './bodyAids';
import { barFor, handSize } from './handGrip';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const plain = (g) => (g.index ? g.toNonIndexed() : g);
const join = (list) => mergeGeometries(list.map(plain));
const tube = (points, r, bend = true) => new THREE.TubeGeometry(bend ? new THREE.CatmullRomCurve3(points, false, 'catmullrom', 0.25) : new THREE.LineCurve3(...points), bend ? 28 : 1, r, 8);
const PAINT = { frame: '#c8432f', tyre: '#1d1e21', cloth: '#2b2d33', metal: '#b9bec6', wood: '#6b4227', white: '#f3f4f5', red: '#c62828' };
const matte = (color, roughness = 0.6, metalness = 0) => new THREE.MeshStandardMaterial({ color, roughness, metalness });

function group(name, parts) {
  const g = new THREE.Group();
  g.name = name;
  for (const [key, geometry, material] of parts) {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = `${name.replace('aid_', 'h_')}_${key}`;
    g.add(mesh);
  }
  return g;
}

/**
 * Sits a body that stands with its arms out: thighs level, feet on a footrest.
 * Only the joints change, so clothes and mouth follow as in any pose.
 */
export function sit(model, bones, lift = 0.09) {
  const spot = (n) => bones[n].getWorldPosition(new THREE.Vector3());
  const aim = (name, child, to) => {
    const turn = new THREE.Quaternion().setFromUnitVectors(spot(child).sub(spot(name)).normalize(), to.normalize());
    const parent = bones[name].parent.getWorldQuaternion(new THREE.Quaternion());
    const world = bones[name].getWorldQuaternion(new THREE.Quaternion());
    bones[name].quaternion.copy(parent.invert().multiply(turn.multiply(world)));
    bones[name].updateMatrixWorld(true);
  };
  const ankle = spot('LeftFoot').y;
  for (const [side, s] of [['Left', 1], ['Right', -1]]) {
    const foot = bones[`${side}Foot`].getWorldQuaternion(new THREE.Quaternion());
    aim(`${side}UpLeg`, `${side}Leg`, V(s * 0.06, 0.02, 1));
    aim(`${side}Leg`, `${side}Foot`, V(-s * 0.05, -1, 0.22));
    bones[`${side}Foot`].quaternion.copy(bones[`${side}Leg`].getWorldQuaternion(new THREE.Quaternion()).invert().multiply(foot));
  }
  bones.Hips.position.y += ankle + lift - spot('LeftFoot').y;
  model.updateMatrixWorld(true);
}

/**
 * A light chair without armrests, the kind its user pushes: nothing in the way
 * of the arms, and the person is seen before the chair.
 * @param {object} at    the joints, seated
 * @param {{half: number, back: number, thigh: number}} body  half its width at the hips, how far
 *   behind the hip joint its back is, and how thick a thigh is below the bone
 */
export function wheelchair(at, { half, back, thigh }) {
  const hip = at.LeftUpLeg;
  const knee = at.LeftLeg;
  const foot = at.LeftFoot;
  const seat = hip.y - thigh;
  const long = knee.z - hip.z;
  const w = half + 0.015;
  const rear = hip.z - back - 0.015;
  const front = knee.z - 0.2 * long;
  const wheel = Math.min(0.305, seat * 0.66);
  const axle = rear + 0.1;
  const top = seat + 0.62 * (at.Neck.y - hip.y);
  const plate = foot.y - 0.09;
  const frame = [];
  const tyres = [];
  const metal = [];
  const place = (g, x, y, z, turn) => { if (turn) g.rotateZ(turn); g.rotateY(Math.PI / 2); return g.translate(x, y, z); };
  for (const s of [-1, 1]) {
    const x = s * w;
    // One bent tube each side: back, seat, and down to the footrest.
    frame.push(tube([V(x, top, rear - 0.04), V(x, seat + 0.05, rear - 0.005), V(x, seat - 0.015, rear + 0.05), V(x, seat - 0.012, front), V(x * 0.96, seat - 0.05, knee.z - 0.03), V(x * 0.72, plate + 0.05, foot.z + 0.03), V(x * 0.7, plate, foot.z + 0.05)], 0.013));
    frame.push(tube([V(x, seat - 0.02, axle), V(x, wheel, axle)], 0.012, false), tube([V(x, wheel, axle), V(x, plate + 0.17, front), V(x, seat - 0.02, front)], 0.011));
    const out = s * (w + 0.045);
    tyres.push(place(new THREE.TorusGeometry(wheel - 0.014, 0.014, 8, 48), out, wheel, axle));
    metal.push(place(new THREE.TorusGeometry(wheel - 0.034, 0.007, 6, 48), out, wheel, axle));
    metal.push(place(new THREE.TorusGeometry(wheel - 0.05, 0.008, 6, 48), out + s * 0.026, wheel, axle));
    metal.push(new THREE.CylinderGeometry(0.024, 0.024, 0.06, 14).rotateZ(Math.PI / 2).translate(out, wheel, axle));
    metal.push(tube([V(x, wheel, axle), V(out, wheel, axle)], 0.01, false));
    for (let k = 0; k < 16; k += 1) {
      const a = (k / 16) * Math.PI * 2;
      metal.push(new THREE.CylinderGeometry(0.0016, 0.0016, wheel - 0.03, 4).translate(0, (wheel - 0.03) / 2, 0).rotateX(a).translate(out, wheel, axle));
    }
    const small = 0.055;
    tyres.push(place(new THREE.TorusGeometry(small - 0.013, 0.013, 8, 24), x, small, front - 0.03));
    metal.push(new THREE.CylinderGeometry(small - 0.02, small - 0.02, 0.012, 16).rotateZ(Math.PI / 2).translate(x, small, front - 0.03));
    metal.push(tube([V(x + s * 0.02, small, front - 0.03), V(x + s * 0.02, small * 2 + 0.02, front), V(x, plate + 0.17, front)], 0.007));
  }
  frame.push(tube([V(-w, wheel, axle), V(w, wheel, axle)], 0.013, false));
  frame.push(tube([V(-w * 0.7, plate, foot.z + 0.05), V(w * 0.7, plate, foot.z + 0.05)], 0.011, false));
  const cloth = [
    new THREE.BoxGeometry(w * 2 - 0.01, 0.045, front - rear - 0.02).translate(0, seat - 0.022, (front + rear) / 2),
    new THREE.BoxGeometry(w * 2 - 0.01, top - seat - 0.07, 0.022).rotateX(-0.055).translate(0, (top + seat) / 2 + 0.03, rear - 0.024),
  ];
  const rest = new THREE.BoxGeometry(w * 1.4, 0.012, 0.2).translate(0, plate, foot.z + 0.08);
  return group('aid_wheelchair', [
    ['colour', join(frame), matte(PAINT.frame, 0.35, 0.3)], ['tyres', join(tyres), matte(PAINT.tyre, 0.9)],
    ['metal', join(metal), matte(PAINT.metal, 0.35, 0.6)], ['cloth', join([...cloth, rest]), matte(PAINT.cloth, 0.9)],
  ]);
}

/** One arm's joints, and how large its hand is. */
const armOf = (at, side) => ({
  joints: { shoulder: at[`${side}Arm`], elbow: at[`${side}ForeArm`], wrist: at[`${side}Hand`] },
  size: at[`${side}HandMiddle1`] ? handSize(at[`${side}Hand`], at[`${side}HandMiddle1`]) : 0.09,
});
// Only the right-hand one says so: characters saved before have it on the left.
const named = (kind, side) => `aid_${kind}${side === 'Right' ? '_right' : ''}`;

/** A support cane, or the long white one of a blind person, where that hand holds it. */
export function cane(kind, at, side = 'Left') {
  const { joints, size } = armOf(at, side);
  const grip = gripOf(kind, joints);
  const r = barFor(size);
  const ball = (p, k = r) => new THREE.SphereGeometry(k, 14, 10).translate(p.x, p.y, p.z);
  if (kind === 'cane') {
    const { x, y, z } = grip;
    // Straight where the hand is, with rounded ends; the shaft comes out between two fingers.
    const ends = [V(x, y - 0.12 * size, z - 0.72 * size), V(x, y - 0.1 * size, z + 0.78 * size)];
    const foot = z + 0.21 * size;
    return group(named('cane', side), [
      ['colour', join([tube([ends[0], V(x, y, z - 0.4 * size), V(x, y, z), V(x, y, z + 0.45 * size), ends[1]], r), ...ends.map((p) => ball(p)), tube([V(x, y - r * 0.4, foot), V(x, 0.02, foot)], r * 0.72, false)]), matte(PAINT.wood, 0.5)],
      ['tip', new THREE.CylinderGeometry(0.012, 0.017, 0.035, 14).translate(x, 0.0175, foot), matte(PAINT.tyre, 0.9)],
    ]);
  }
  const way = caneWay(grip);
  const on = (t) => grip.clone().addScaledVector(way, t);
  // The grip ends just past the hand: longer, it went through the wrist.
  const [top, low] = [-0.75 * size / way.length(), 1.7 * size / way.length()];
  return group(named('whitecane', side), [
    ['white', tube([on(low), on(0.74)], 0.0075, false), matte(PAINT.white, 0.45)],
    ['red', tube([on(0.74), on(0.97)], 0.0076, false), matte(PAINT.red, 0.5)],
    ['tip', join([ball(on(0.985), 0.017), ball(on(top)), tube([on(top), on(low)], r, false)]), matte(PAINT.tyre, 0.9)],
  ]);
}

/**
 * An elbow crutch: a handle in front of the shaft, and a cuff open to the front
 * around the forearm, which keeps hold of it when the hand lets go.
 */
export function crutch(at, side) {
  const { joints, size } = armOf(at, side);
  const s = side === 'Left' ? 1 : -1;
  const grip = gripOf('crutch', joints);
  const r = barFor(size);
  const [upper, fore] = [joints.shoulder.distanceTo(joints.elbow), joints.elbow.distanceTo(joints.wrist)];
  const { elbow, hand } = elbowFor(joints.shoulder, grip.clone().add(V(0, 0.45 * size, -0.7 * size)), upper, fore, POLE(s));
  const arm = elbow.clone().lerp(hand, CUFF);
  const way = hand.clone().sub(elbow).normalize();
  const behind = grip.z - 0.72 * size;
  const wide = 0.42 * size + 0.008;
  const cuff = arm.clone().addScaledVector(V(0, 0, -1).addScaledVector(way, way.z).normalize(), wide);
  const { x } = grip;
  // Around the arm from behind, open ahead, as wide as a finger is long.
  const back = V(0, 0, -1).addScaledVector(way, way.z).normalize();
  const beside = way.clone().cross(back);
  const bend = Array.from({ length: 9 }, (_, i) => ((i / 8) * 2 - 1) * 2.05);
  const hoops = [-0.012, -0.004, 0.004, 0.012].map((up) => tube(bend.map((a) => arm.clone().addScaledVector(back, wide * Math.cos(a)).addScaledVector(beside, wide * Math.sin(a)).addScaledVector(way, up)), 0.0048));
  return group(named('crutch', side), [
    ['colour', join([tube([V(x, 0.03, behind + 0.02), V(x, grip.y, behind)], 0.011, false), tube([V(x, grip.y, behind), V(x, grip.y + 0.03, behind - 0.002), cuff], 0.0095)]), matte(PAINT.metal, 0.35, 0.5)],
    ['grip', join([tube([V(x, grip.y, behind), V(x, grip.y, grip.z + 0.75 * size)], r, false), new THREE.SphereGeometry(r, 14, 10).translate(x, grip.y, grip.z + 0.75 * size), ...hoops, new THREE.CylinderGeometry(0.0125, 0.019, 0.04, 14).translate(x, 0.02, behind + 0.02)]), matte(PAINT.cloth, 0.8)],
  ]);
}

/** A frame with wheels in front, pushed with both hands. */
export function walker(at) {
  const { joints, size } = armOf(at, 'Left');
  const grip = gripOf('walker', joints);
  const r = barFor(size);
  const { x, y, z } = grip;
  const out = x * 1.12;
  const [front, rear] = [z + 0.24 * y, z - 0.2 * y];
  const wheel = 0.055 * y;
  const frame = [];
  const dark = [];
  const metal = [];
  for (const s of [-1, 1]) {
    frame.push(tube([V(s * out, wheel, front), V(s * x, y - 0.1 * y, z + 0.13 * y), V(s * x, y, z + 0.09 * y), V(s * x, y, z - 0.09 * y), V(s * x, y - 0.1 * y, z - 0.12 * y), V(s * out, 0.03, rear)], 0.0115));
    frame.push(tube([V(s * out * 0.97, y * 0.42, z + 0.19 * y), V(s * out * 0.97, y * 0.42, z - 0.165 * y)], 0.0095, false));
    dark.push(tube([V(s * x, y, z - 0.8 * size), V(s * x, y, z + 0.8 * size)], Math.max(r, 0.0125), false));
    dark.push(new THREE.CylinderGeometry(0.0125, 0.018, 0.04, 14).translate(s * out, 0.02, rear));
    dark.push(new THREE.TorusGeometry(wheel - 0.011, 0.011, 8, 24).rotateY(Math.PI / 2).translate(s * (out + 0.022), wheel, front));
    metal.push(new THREE.CylinderGeometry(wheel - 0.014, wheel - 0.014, 0.01, 18).rotateZ(Math.PI / 2).translate(s * (out + 0.022), wheel, front));
  }
  for (const h of [0.86, 0.5]) frame.push(tube([V(-out * (1.06 - 0.12 * h), y * h, z + (0.235 - 0.13 * h) * y), V(out * (1.06 - 0.12 * h), y * h, z + (0.235 - 0.13 * h) * y)], 0.0095, false));
  return group('aid_walker', [['colour', join(frame), matte(PAINT.metal, 0.35, 0.5)], ['dark', join(dark), matte(PAINT.cloth, 0.8)], ['metal', join(metal), matte(PAINT.metal, 0.4, 0.5)]]);
}

/** An artificial leg below the knee: the cup that holds the leg, and the tube down to the shoe. */
export function artificialLeg(knee, foot, r) {
  const down = foot.clone().sub(knee);
  const on = (t) => knee.clone().addScaledVector(down, t);
  const turn = new THREE.Quaternion().setFromUnitVectors(V(0, -1, 0), down.clone().normalize());
  const long = down.length();
  const cup = new THREE.LatheGeometry([[r * 1.03, 0.1], [r * 1.07, 0.11], [r * 1.05, 0.2], [r * 0.95, 0.36], [r * 0.7, 0.48], [0.026, 0.54], [0, 0.545]].map(([x, t]) => new THREE.Vector2(x, -t * long)), 28)
    .applyQuaternion(turn).translate(...knee);
  const ring = (t, size, h) => new THREE.CylinderGeometry(size, size, h, 18).applyQuaternion(turn).translate(...on(t));
  return group('h_leg', [
    ['cup', cup, Object.assign(matte(PAINT.cloth, 0.4, 0.1), { side: THREE.DoubleSide })],
    ['sock', ring(1.02, 0.034, 0.05), matte(PAINT.tyre, 0.9)],
    ['tube', join([tube([on(0.53), on(1.02)], 0.0145, false), ring(0.57, 0.022, 0.035), ring(0.93, 0.022, 0.035)]), matte(PAINT.metal, 0.3, 0.7)],
  ]);
}
