import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { injectSyntheticJaw, repositionSyntheticJaw } from './syntheticJaw';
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
});
