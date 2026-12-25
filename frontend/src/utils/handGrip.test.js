import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { barFor, gripOn, handSize, turnTo } from './handGrip';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
/** A left hand, palm down, fingers along +X, as the characters rest; `k` for a child's. */
function hand(k = 1) {
  const at = { Hand: V(0, 0, 0) };
  const lengths = { Index: 0.04, Middle: 0.044, Ring: 0.04, Pinky: 0.032 };
  Object.entries(lengths).forEach(([name, l], i) => {
    [0, l, l + 0.026, l + 0.048].forEach((x, j) => { at[`${name}${j + 1}`] = V((0.09 - Math.abs(i - 1) * 0.004 + x) * k, -0.002 * j * k, (0.03 - i * 0.02) * k); });
  });
  [[0.025, -0.012, 0.03], [0.055, -0.022, 0.052], [0.08, -0.028, 0.064], [0.1, -0.032, 0.072]].forEach((p, j) => { at[`Thumb${j + 1}`] = V(...p).multiplyScalar(k); });
  return at;
}
/** The joints of a finger once closed. */
function closed(at, turns, name) {
  const p = [at[`${name}1`].clone()];
  for (let j = 1; j < 4; j += 1) p.push(at[`${name}${j + 1}`].clone().sub(at[`${name}${j}`]).applyQuaternion(turns[`${name}${j}`]).add(p[j - 1]));
  return p;
}
const toLine = (p, centre, along) => { const d = p.clone().sub(centre); return d.addScaledVector(along, -d.dot(along)).length(); };

describe('gripOn', () => {
  it.each([['an adult', 1], ['a child', 0.72]])('closes the fingers of %s around the bar, not through it', (_, k) => {
    const at = hand(k);
    const { centre, along, radius, turns, palm } = gripOn(at);
    expect(palm.y).toBeLessThan(-0.9);
    for (const name of ['Index', 'Middle', 'Ring', 'Pinky']) {
      const p = closed(at, turns, name);
      for (let j = 0; j < 3; j += 1) for (const t of [0, 0.25, 0.5, 0.75, 1]) expect(toLine(p[j].clone().lerp(p[j + 1], t), centre, along)).toBeGreaterThan(radius);
      // The tip came back under the palm, near the bar.
      expect(p[3].y).toBeLessThan(centre.y);
      expect(toLine(p[3], centre, along)).toBeLessThan(radius + 0.03 * k);
    }
  });

  it('brings the thumb to the bar', () => {
    const at = hand();
    for (const thumb of ['around', 'along']) {
      const { centre, along, radius, turns } = gripOn(at, { thumb, slant: thumb === 'along' ? 1 : 0 });
      const tip = closed(at, turns, 'Thumb')[3];
      expect(toLine(tip, centre, along)).toBeLessThan(radius + 0.03);
    }
  });

  it('has nothing to say of a hand without fingers', () => {
    expect(gripOn({ Hand: V(0, 0, 0) })).toBe(null);
  });
});

describe('the bar', () => {
  it('goes with the size of the hand, within what a cane has', () => {
    expect(barFor(handSize(hand().Hand, hand().Middle1))).toBeCloseTo(0.0117, 3);
    expect(barFor(0.04)).toBe(0.008);
    expect(barFor(0.3)).toBe(0.0135);
  });

  it('ends up where it is asked to, whatever the hand was at rest', () => {
    const grip = gripOn(hand(), { slant: 0.6 });
    const q = turnTo(grip, V(0, -1, 1), V(-1, 0, 0));
    expect(grip.along.clone().applyQuaternion(q).distanceTo(V(0, -1, 1).normalize())).toBeLessThan(1e-6);
    expect(grip.palm.clone().applyQuaternion(q).x).toBeLessThan(-0.99);
  });
});
