import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { inOnePiece } from './humanBuild';
import { headSurface } from './hairShapes';

describe('hair from another head', () => {
  it('drops a lock left alone, and not what only a seam divides', () => {
    // A strip of twelve, its last two sharing spots but no vertices; and one far away.
    const points = [];
    const faces = [];
    for (let i = 0; i < 12; i += 1) { faces.push(points.length / 3, points.length / 3 + 1, points.length / 3 + 2); points.push(i, 0, 0, i + 1, 0, 0, i, 1, 0); }
    const strip = faces.length;
    faces.push(points.length / 3, points.length / 3 + 1, points.length / 3 + 2);
    points.push(50, 0, 0, 51, 0, 0, 50, 1, 0);
    expect(inOnePiece(faces, points)).toEqual(faces.slice(0, strip));
  });

  it('fills the hole of an ear from around it, not from the last place looked at', () => {
    const ball = new THREE.SphereGeometry(0.1, 48, 32);
    const { array } = ball.attributes.position;
    const hole = (i) => Math.hypot(array[i * 3 + 1], array[i * 3 + 2]) < 0.03 && array[i * 3] > 0;
    const index = [...ball.index.array];
    const dir = new THREE.Vector3(1, 0, 0);
    const filled = headSurface(array, index, new THREE.Vector3(), hole, true);
    expect(filled.reach(dir)).toBeCloseTo(0.1, 2);
    expect(filled.around(dir)).toBeCloseTo(0.1, 2);
  });
});
