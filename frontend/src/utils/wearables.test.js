import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { cloudAt, lanyard, pump, sensorSpot } from './wearables';

// A trunk: 15 cm to each side, 10 cm deep, and a neck of 6 cm on it.
const points = [];
for (let y = 0.8; y < 1.5; y += 0.008) for (let a = 0; a < 6.28; a += 0.06) {
  const neck = y > 1.44;
  points.push(Math.sin(a) * (neck ? 0.06 : 0.15), y, Math.cos(a) * (neck ? 0.06 : 0.1));
}
const front = cloudAt([Float32Array.from(points)]);
const spotsOf = (g) => Array.from({ length: g.attributes.position.count }, (_, i) => new THREE.Vector3().fromBufferAttribute(g.attributes.position, i));

describe('what is worn on the body', () => {
  it('knows how far forward and back a body goes, and where there is none', () => {
    expect(front(0, 1.1)).toBeCloseTo(0.1, 2);
    expect(front(0, 1.1, -1)).toBeCloseTo(-0.1, 2);
    expect(front(0.4, 1.1)).toBe(null);
  });

  it('lays the lanyard on the chest, not in it, the same on both sides', () => {
    const { band, card } = lanyard(front, { neck: new THREE.Vector3(0, 1.45, 0), low: 1.18, size: 1 });
    const on = spotsOf(band);
    for (const p of on.filter((q) => q.y < 1.4)) expect(p.z).toBeGreaterThan(0.075);
    expect(on.every((p) => Number.isFinite(p.x + p.y + p.z))).toBe(true);
    const [left, right] = [Math.max(...on.map((p) => p.x)), -Math.min(...on.map((p) => p.x))];
    expect(left).toBeCloseTo(right, 3);
    for (const p of spotsOf(card)) expect(p.z).toBeGreaterThan(0.098);
  });

  it('clips the pump outside of the waist', () => {
    const pieces = pump(front, 1.0, 0.15);
    const body = spotsOf(pieces[0][1]);
    expect(Math.min(...body.map((p) => p.z))).toBeGreaterThan(0.06);
    expect(Math.max(...body.map((p) => p.x)) - Math.min(...body.map((p) => p.x))).toBeLessThan(0.07);
  });

  it('puts the sensor on bare skin, below a short sleeve, and nowhere under a long one', () => {
    const arm = (hem) => Array.from({ length: 1200 }, (_, i) => { const a = i * 0.7; const x = 0.18 + (i / 1200) * 0.28; return { x, y: 1.4 + Math.sin(a) * 0.045, z: Math.cos(a) * 0.045, bare: x > hem }; });
    const [shoulder, elbow] = [new THREE.Vector3(0.18, 1.4, 0), new THREE.Vector3(0.46, 1.4, 0)];
    const { at, out } = sensorSpot(arm(0.33), shoulder, elbow);
    expect(at.x).toBeGreaterThan(0.34);
    expect(Math.hypot(at.y - 1.4, at.z)).toBeCloseTo(0.046, 2);
    expect(out.z).toBeLessThan(0);
    expect(sensorSpot(arm(1), shoulder, elbow)).toBe(null);
  });
});
