import * as THREE from 'three';

/** A small rig with the bone names the mappers look for, skinned to one mesh. */
export function rigged({ clips = [] } = {}) {
  const scene = new THREE.Group();
  const bones = [];
  const make = (name, parent, y) => {
    const bone = new THREE.Bone();
    bone.name = name;
    bone.position.set(0, y, 0);
    if (parent) parent.add(bone);
    bones.push(bone);
    return bone;
  };
  const hips = make('Hips', null, 1);
  const spine = make('Spine', hips, 0.2);
  const neck = make('Neck', spine, 0.3);
  make('Head', neck, 0.15);
  // A head-sized box around the head bone, all of it weighted to the head.
  const geometry = new THREE.BoxGeometry(0.2, 0.25, 0.2, 4, 8, 4).translate(0, 1.75, 0);
  const count = geometry.attributes.position.count;
  geometry.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(new Array(count * 4).fill(0).map((_, i) => (i % 4 === 0 ? 3 : 0)), 4));
  geometry.setAttribute('skinWeight', new THREE.Float32BufferAttribute(new Array(count * 4).fill(0).map((_, i) => (i % 4 === 0 ? 1 : 0)), 4));
  const mesh = new THREE.SkinnedMesh(geometry, new THREE.MeshBasicMaterial());
  scene.add(hips, mesh);
  scene.updateMatrixWorld(true);
  mesh.bind(new THREE.Skeleton(bones));
  return { scene, animations: clips, userData: {} };
}
