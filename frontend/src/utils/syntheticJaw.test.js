import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { estimateMouthPosition, faceFrame, injectSyntheticJaw, repositionSyntheticJaw } from './syntheticJaw';
import { BoneMapper } from './BoneMapper';
import { rigged } from '../components/3d/testRig';

/** Every vertex where the mesh draws it, in the world. */
function drawn(scene) {
  scene.updateMatrixWorld(true);
  let mesh;
  scene.traverse((n) => { if (n.isSkinnedMesh) mesh = n; });
  return Array.from({ length: mesh.geometry.attributes.position.count },
    (_, i) => mesh.localToWorld(mesh.getVertexPosition(i, new THREE.Vector3())));
}
const furthest = (a, b) => Math.max(...a.map((v, i) => v.distanceTo(b[i])));

describe('the synthetic jaw', () => {
  const placed = () => {
    const gltf = rigged();
    gltf.scene.position.set(0.8, 0, 0.2);
    gltf.scene.rotation.y = -Math.PI / 6;
    gltf.scene.scale.setScalar(1.2);
    gltf.scene.getObjectByName('Head').rotation.x = 0.2; // nor in its bind pose
    return gltf;
  };

  // A dialogue's second character is stood in its place before it gets a jaw:
  // part of its head was drawn out into a spike toward the origin.
  it('leaves a shut mouth as it was, wherever the character stands', () => {
    const gltf = placed();
    const before = drawn(gltf.scene);
    const { jawBone } = injectSyntheticJaw(gltf.scene, BoneMapper.fromGLTF(gltf));
    expect(furthest(before, drawn(gltf.scene))).toBeLessThan(1e-4);
    jawBone.rotation.x = 0.4;
    expect(furthest(before, drawn(gltf.scene))).toBeGreaterThan(0.001);
  });

  it('and when the author moves it', () => {
    const gltf = placed();
    const mapper = BoneMapper.fromGLTF(gltf);
    const before = drawn(gltf.scene);
    const { jawBone } = injectSyntheticJaw(gltf.scene, mapper);
    const chin = before.reduce((low, v) => (v.y < low.y ? v : low));
    repositionSyntheticJaw(gltf.scene, jawBone, chin.clone(), mapper);
    expect(furthest(before, drawn(gltf.scene))).toBeLessThan(1e-4);
  });

  // The default avatar's jaw was at the back of its head, level with the eyes.
  it.each([0, Math.PI, -0.6])('finds the mouth below the nose, on the side the face looks to (turned %s)', (turn) => {
    const head = new THREE.Bone();
    const height = 0.24;
    const points = [];
    for (let y = 0; y <= 1.001; y += 0.05) {
      const nose = Math.abs(y - 0.4) < 0.03 ? 0.03 : 0;
      // The back of the head is further from the middle than the face.
      for (const x of [-0.07, 0, 0.07]) points.push(x, 1.6 + y * height, (x ? 0.05 : 0.08) + (x ? 0 : nose), x, 1.6 + y * height, -0.12);
    }
    const geometry = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
    const count = points.length / 3;
    geometry.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(new Array(count * 4).fill(0), 4));
    geometry.setAttribute('skinWeight', new THREE.Float32BufferAttribute(Array.from({ length: count * 4 }, (_, i) => (i % 4 ? 0 : 1)), 4));
    const mesh = new THREE.SkinnedMesh(geometry, new THREE.MeshBasicMaterial());
    const model = new THREE.Group().add(head, mesh);
    model.updateMatrixWorld(true);
    mesh.bind(new THREE.Skeleton([head]));
    model.rotation.y = turn;
    model.updateMatrixWorld(true);
    const mouth = model.worldToLocal(estimateMouthPosition(mesh, head, mesh.skeleton, faceFrame(model, null)));
    expect(mouth.z).toBeCloseTo(0.08, 2);
    expect(mouth.x).toBeCloseTo(0, 2);
    expect(mouth.y).toBeGreaterThan(1.6 + height * 0.18);
    expect(mouth.y).toBeLessThan(1.6 + height * 0.3);
  });
});
