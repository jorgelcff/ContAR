/**
 * syntheticJaw — generates a runtime jaw bone + skinning for avatars that have
 * no jaw bone and no mouth blendshapes. Enables jaw-rotation lip sync on
 * AI-generated avatars (Meshy, etc.) without manual Blender editing.
 */
import * as THREE from 'three';
import { bodyFrame } from './retarget';

const SYNTHETIC_JAW_NAME = '__synthetic_jaw';
const _dbg = () => import.meta.env.DEV;

// ── Mouth position estimation ───────────────────────────────────────────────

/**
 * Where a vertex actually is, in world space, as the mesh draws it.
 *
 * Reading the raw position attribute and applying the mesh's matrix is only
 * right when the geometry is stored at its real size. A compressed (quantized,
 * KHR_mesh_quantization) avatar stores positions in a small integer range and
 * puts the scale back through the skin's inverse bind matrices — so the raw
 * read placed the default avatar's mouth at 0.91 m, its waist, instead of
 * 1.76 m once the model was compressed, and the jaw hinged the wrong vertices.
 * Applying the skin is right for both, and changes nothing for a model that
 * was never compressed.
 */
function worldVertex(mesh, index, target = new THREE.Vector3()) {
  if (mesh.isSkinnedMesh && typeof mesh.getVertexPosition === 'function') {
    mesh.getVertexPosition(index, target);
  } else {
    target.fromBufferAttribute(mesh.geometry.attributes.position, index);
  }
  return mesh.localToWorld(target);
}


/**
 * Estimate the world-space position of the mouth from the mesh geometry.
 *
 * Strategy (by priority):
 *   1. Head vertex-group bounding box — filters vertices weighted to the head
 *      bone and reads the profile of the face from them.
 *   2. Global bbox fallback — uses the top ~13% of the full mesh height as an
 *      approximation for the head region.
 *
 * @param {THREE.SkinnedMesh} mesh
 * @param {THREE.Bone} headBone
 * @param {THREE.Skeleton} skeleton
 * @param {{left: THREE.Vector3, forward: THREE.Vector3}} frame  see faceFrame
 * @returns {THREE.Vector3} world-space mouth position
 */
export function estimateMouthPosition(mesh, headBone, skeleton, frame) {
  const geom = mesh.geometry;
  const posAttr = geom.attributes.position;
  const skinIdx = geom.attributes.skinIndex;
  const skinWt = geom.attributes.skinWeight;

  const headBoneIndex = skeleton.bones.indexOf(headBone);

  const headVerts = [];
  const MIN_WEIGHT = 0.3;

  if (headBoneIndex >= 0 && skinIdx && skinWt) {
    for (let i = 0; i < posAttr.count; i++) {
      let weightOnHead = 0;
      for (let s = 0; s < skinIdx.itemSize; s++) {
        if (skinIdx.getComponent(i, s) === headBoneIndex) {
          weightOnHead += skinWt.getComponent(i, s);
        }
      }
      if (weightOnHead >= MIN_WEIGHT) {
        headVerts.push(worldVertex(mesh, i));
      }
    }
  }

  if (_dbg()) console.log(`[SyntheticJaw] head verts found: ${headVerts.length}`);

  if (headVerts.length >= 8) {
    return _mouthFromHeadVerts(headVerts, frame);
  }

  if (_dbg()) console.log('[SyntheticJaw] head verts too few, using global bbox fallback');
  return _mouthFromGlobalBbox(mesh);
}

/**
 * Mouth position from head-weighted vertices, found by the profile of the
 * face: the nose is what sticks out furthest on the midline, and the mouth is
 * a little below it.
 *
 * It used to be "a third down from the crown, along the head bone's -Z". On the
 * default avatar that was 11 cm too high, level with the eyes, and at the back
 * of the head, because that rig's face looks along +Z: the jaw moved the nape.
 */
function _mouthFromHeadVerts(verts, frame) {
  const { left, forward } = frame;
  const bbox = new THREE.Box3();
  for (const v of verts) bbox.expandByPoint(v);
  const height = bbox.max.y - bbox.min.y;
  const center = bbox.getCenter(new THREE.Vector3());

  const side = (v) => Math.abs((v.x - center.x) * left.x + (v.z - center.z) * left.z);
  const depth = (v) => (v.x - center.x) * forward.x + (v.z - center.z) * forward.z;
  // Neither the brim of a hat nor the Adam's apple.
  const inFace = verts.filter((v) => v.y > bbox.min.y + height * 0.22 && v.y < bbox.min.y + height * 0.7);
  const midline = inFace.filter((v) => side(v) < height * 0.08);
  const profile = midline.length ? midline : (inFace.length ? inFace : verts);
  const nose = profile.reduce((a, v) => (depth(v) > depth(a) ? v : a));

  const mouthY = nose.y - height * 0.16;
  const lips = profile.filter((v) => Math.abs(v.y - mouthY) < height * 0.05);
  const front = lips.length ? Math.max(...lips.map(depth)) : depth(nose);
  const mouth = new THREE.Vector3(center.x + forward.x * front, mouthY, center.z + forward.z * front);

  if (_dbg()) console.log('[SyntheticJaw] estimated mouth (world):', mouth.toArray().map(n => n.toFixed(4)));
  return mouth;
}

/**
 * Which way the character faces, from where its joints are (utils/retarget.js),
 * never from a bone's own axes: rigs disagree on those. Without legs to tell
 * left from right, the model's own +Z, where glTF says the front is.
 */
export function faceFrame(model, boneMapper) {
  const at = (name) => {
    const bone = boneMapper?.get(name);
    return bone ? new THREE.Vector3().setFromMatrixPosition(bone.matrixWorld) : null;
  };
  const q = bodyFrame({ hips: at('hips'), head: at('head'), leftUpLeg: at('leftUpperLeg'), rightUpLeg: at('rightUpperLeg') })
    || model.getWorldQuaternion(new THREE.Quaternion());
  // Upright: the lean of a pose is not where the face is.
  const forward = new THREE.Vector3(0, 0, 1).applyQuaternion(q).setY(0).normalize();
  const up = new THREE.Vector3(0, 1, 0);
  const left = new THREE.Vector3().crossVectors(up, forward);
  return { left, up, forward };
}

/**
 * Fallback: top 13% of total mesh height as head region, mouth at 30% within.
 */
function _mouthFromGlobalBbox(mesh) {
  const geom = mesh.geometry;
  geom.computeBoundingBox();
  const bbox = geom.boundingBox.clone();
  bbox.applyMatrix4(mesh.matrixWorld);

  const totalH = bbox.max.y - bbox.min.y;
  const headH = totalH * 0.13;

  const center = new THREE.Vector3();
  bbox.getCenter(center);

  return new THREE.Vector3(
    center.x,
    bbox.max.y - headH * 0.30,
    bbox.min.z + (bbox.max.z - bbox.min.z) * 0.35,
  );
}

// ── Skeleton surgery: add bone + inverse ────────────────────────────────────

/**
 * The jaw's inverse bind matrix: whatever leaves the skin exactly where the
 * head puts it, for as long as the jaw is shut.
 *
 * The inverse of the jaw's own world matrix alone is only that for a model
 * standing at the origin, unturned and in its bind pose. A dialogue's second
 * character is put in its place first, and part of its head was drawn out into
 * a spike toward the origin.
 */
function jawInverse(jawBone, headBone, headInverse, target = new THREE.Matrix4()) {
  return target.copy(jawBone.matrixWorld).invert().multiply(headBone.matrixWorld).multiply(headInverse);
}

function _addBoneToSkeleton(skeleton, newBone, headBone) {
  const newIndex = skeleton.bones.length;

  skeleton.bones.push(newBone);

  newBone.updateWorldMatrix(true, false);
  skeleton.boneInverses.push(jawInverse(newBone, headBone, skeleton.boneInverses[skeleton.bones.indexOf(headBone)]));

  skeleton.boneMatrices = new Float32Array(skeleton.bones.length * 16);

  if (skeleton.boneTexture) {
    skeleton.boneTexture.dispose();
    skeleton.boneTexture = null;
  }
  if (typeof skeleton.computeBoneTexture === 'function') {
    skeleton.computeBoneTexture();
  } else if (typeof skeleton.init === 'function') {
    skeleton.init();
  }

  return newIndex;
}

// ── Skin weight assignment ──────────────────────────────────────────────────

/**
 * Hangs the jaw from where jaws hang, well behind the lips and level with
 * them, turned the way the face looks. With the hinge on the lips themselves
 * they turned in place and hardly opened.
 */
function hangJaw(jawBone, headBone, mouthWorldPos, frame, headHeight) {
  const hinge = mouthWorldPos.clone().addScaledVector(frame.forward, -headHeight * 0.32);
  const world = new THREE.Matrix4().makeBasis(frame.left, frame.up, frame.forward).setPosition(hinge);
  // In the head's space, without its scale, which the jaw inherits anyway.
  const at = new THREE.Vector3();
  const q = new THREE.Quaternion();
  const headQ = headBone.getWorldQuaternion(new THREE.Quaternion());
  world.decompose(at, q, new THREE.Vector3());
  jawBone.position.copy(headBone.worldToLocal(at));
  jawBone.quaternion.copy(headQ.invert().multiply(q));
  jawBone.updateWorldMatrix(true, false);
}

const smooth = (edge0, edge1, x) => {
  const t = Math.min(1, Math.max(0, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
};

function _assignSkinWeights(mesh, mouthWorldPos, jawBoneIndex, headBoneIndex, radius, headHeight) {
  const geom = mesh.geometry;
  const posAttr = geom.attributes.position;
  const skinIdx = geom.attributes.skinIndex;
  const skinWt = geom.attributes.skinWeight;
  if (!skinIdx || !skinWt) return 0;

  const radiusSq = radius * radius;
  let affected = 0;

  for (let i = 0; i < posAttr.count; i++) {
    const v = worldVertex(mesh, i);

    const distSq = v.distanceToSquared(mouthWorldPos);
    if (distSq > radiusSq) continue;

    const dist = Math.sqrt(distSq);
    // Only from the lower lip down: an upper lip that goes with it is a face
    // sliding, not a mouth opening.
    const below = smooth(headHeight * 0.01, -headHeight * 0.03, v.y - mouthWorldPos.y);
    const jawWeight = below * Math.max(0, 1 - (dist / radius) ** 2) * 0.8;
    if (jawWeight < 0.01) continue;

    _insertJawWeight(skinIdx, skinWt, i, jawBoneIndex, headBoneIndex, jawWeight);
    affected++;
  }

  skinIdx.needsUpdate = true;
  skinWt.needsUpdate = true;

  return affected;
}

function _insertJawWeight(skinIdx, skinWt, vertexIndex, jawBoneIndex, headBoneIndex, jawWeight) {
  const slots = skinIdx.itemSize;

  const indices = [];
  const weights = [];
  for (let s = 0; s < slots; s++) {
    indices.push(skinIdx.getComponent(vertexIndex, s));
    weights.push(skinWt.getComponent(vertexIndex, s));
  }

  for (let s = 0; s < slots; s++) {
    if (indices[s] === jawBoneIndex && weights[s] > 0) return;
  }

  // Find a free slot or the one with minimum weight
  let targetSlot = -1;
  let minWeight = Infinity;
  let minSlot = 0;
  for (let s = 0; s < slots; s++) {
    if (weights[s] < 0.001) { targetSlot = s; break; }
    if (weights[s] < minWeight) { minWeight = weights[s]; minSlot = s; }
  }
  if (targetSlot < 0) targetSlot = minSlot;

  // Reduce head bone weight to make room
  let headSlot = -1;
  for (let s = 0; s < slots; s++) {
    if (indices[s] === headBoneIndex && weights[s] > 0) { headSlot = s; break; }
  }

  const effectiveJawWeight = Math.min(jawWeight, headSlot >= 0 ? weights[headSlot] * 0.8 : jawWeight);

  if (headSlot >= 0) weights[headSlot] -= effectiveJawWeight;

  indices[targetSlot] = jawBoneIndex;
  weights[targetSlot] = effectiveJawWeight;

  // Normalize
  let total = 0;
  for (let s = 0; s < slots; s++) total += weights[s];
  if (total > 0) {
    for (let s = 0; s < slots; s++) weights[s] /= total;
  }

  for (let s = 0; s < slots; s++) {
    skinIdx.setComponent(vertexIndex, s, indices[s]);
    skinWt.setComponent(vertexIndex, s, weights[s]);
  }
}

// ── Debug visualization ─────────────────────────────────────────────────────

/**
 * Create a small sphere marker at the jaw bone position and a wireframe sphere
 * showing the influence radius — helps verify placement visually.
 * Call from SceneCanvas after injectSyntheticJaw when in dev mode.
 *
 * @param {THREE.Scene} scene
 * @param {THREE.Bone} jawBone
 * @param {number} radius  influence radius used for skinning
 * @returns {{ marker: THREE.Mesh, radiusSphere: THREE.Mesh, dispose: () => void }}
 */
export function createJawDebugVisuals(scene, jawBone, radius) {
  // Jaw bone position marker (red sphere)
  const markerGeo = new THREE.SphereGeometry(0.006, 8, 8);
  const markerMat = new THREE.MeshBasicMaterial({ color: 0xff0000, depthTest: false });
  const marker = new THREE.Mesh(markerGeo, markerMat);
  marker.renderOrder = 9999;
  jawBone.add(marker);

  // Influence radius (wireframe sphere, yellow)
  const radiusGeo = new THREE.SphereGeometry(radius, 16, 12);
  const radiusMat = new THREE.MeshBasicMaterial({
    color: 0xffff00,
    wireframe: true,
    transparent: true,
    opacity: 0.3,
    depthTest: false,
  });
  const radiusSphere = new THREE.Mesh(radiusGeo, radiusMat);
  radiusSphere.renderOrder = 9998;
  jawBone.add(radiusSphere);

  return {
    marker,
    radiusSphere,
    dispose() {
      jawBone.remove(marker);
      jawBone.remove(radiusSphere);
      markerGeo.dispose();
      markerMat.dispose();
      radiusGeo.dispose();
      radiusMat.dispose();
    },
  };
}

/** How far from the mouth the jaw reaches, in head heights: down to the chin. */
const JAW_RADIUS = 0.28;

function headHeightOf(mesh, headBoneIndex) {
  const { position, skinIndex, skinWeight } = mesh.geometry.attributes;
  if (!skinIndex || !skinWeight) return 0.2;
  const box = new THREE.Box3();
  for (let i = 0; i < position.count; i++) {
    let wt = 0;
    for (let s = 0; s < skinIndex.itemSize; s++) {
      if (skinIndex.getComponent(i, s) === headBoneIndex) wt += skinWeight.getComponent(i, s);
    }
    if (wt >= 0.3) box.expandByPoint(worldVertex(mesh, i));
  }
  return box.isEmpty() ? 0.2 : box.max.y - box.min.y;
}

// ── Main entry point ────────────────────────────────────────────────────────

/**
 * @param {THREE.Object3D} model
 * @param {import('./BoneMapper').BoneMapper} boneMapper
 * @returns {{ jawBone: THREE.Bone, radius: number } | null}
 */
export function injectSyntheticJaw(model, boneMapper) {
  // Skinned vertex positions read the bones' world matrices.
  model.updateMatrixWorld(true);
  const headBone = boneMapper?.get('head');
  if (!headBone) {
    if (_dbg()) console.log('[SyntheticJaw] no head bone found — skipping');
    return null;
  }

  let skinnedMesh = null;
  model.traverse((node) => {
    if (!skinnedMesh && node.isSkinnedMesh && node.skeleton) {
      skinnedMesh = node;
    }
  });
  if (!skinnedMesh) {
    if (_dbg()) console.log('[SyntheticJaw] no SkinnedMesh found — skipping');
    return null;
  }

  const skeleton = skinnedMesh.skeleton;
  const headBoneIndex = skeleton.bones.indexOf(headBone);
  if (headBoneIndex < 0) {
    if (_dbg()) console.log('[SyntheticJaw] head bone not in skeleton — skipping');
    return null;
  }

  model.updateMatrixWorld(true);
  const frame = faceFrame(model, boneMapper);
  const mouthWorldPos = estimateMouthPosition(skinnedMesh, headBone, skeleton, frame);

  // Create synthetic jaw bone as child of head
  const jawBone = new THREE.Bone();
  jawBone.name = SYNTHETIC_JAW_NAME;
  headBone.add(jawBone);

  const headHeight = headHeightOf(skinnedMesh, headBoneIndex);
  const radius = headHeight * JAW_RADIUS;
  hangJaw(jawBone, headBone, mouthWorldPos, frame, headHeight);

  const jawBoneIndex = _addBoneToSkeleton(skeleton, jawBone, headBone);

  const affectedCount = _assignSkinWeights(
    skinnedMesh, mouthWorldPos, jawBoneIndex, headBoneIndex, radius, headHeight,
  );

  if (_dbg()) {
    console.log(`[SyntheticJaw] created "${SYNTHETIC_JAW_NAME}" as child of "${headBone.name}"`);
    console.log(`[SyntheticJaw] mouth pos (world): [${mouthWorldPos.toArray().map(n => n.toFixed(4)).join(', ')}]`);
    console.log(`[SyntheticJaw] head height: ${headHeight.toFixed(4)}, radius: ${radius.toFixed(4)}`);
    console.log(`[SyntheticJaw] affected vertices: ${affectedCount}`);
    console.log(`[SyntheticJaw] skeleton now has ${skeleton.bones.length} bones`);
  }

  if (affectedCount === 0 && _dbg()) {
    console.warn('[SyntheticJaw] no vertices affected — jaw may not visually move');
  }

  return { jawBone, radius };
}

/**
 * Reposition an existing synthetic jaw bone to a new world-space point and
 * recalculate skin weights around it.
 *
 * @param {THREE.Object3D} model
 * @param {THREE.Bone} jawBone        the existing synthetic jaw bone
 * @param {THREE.Vector3} worldPos    new mouth position in world space
 * @param {import('./BoneMapper').BoneMapper} boneMapper
 * @returns {{ radius: number, affected: number }}
 */
export function repositionSyntheticJaw(model, jawBone, worldPos, boneMapper, customRadius) {
  model.updateMatrixWorld(true);
  const headBone = boneMapper?.get('head');
  if (!headBone) return { radius: 0, affected: 0 };

  let skinnedMesh = null;
  model.traverse((node) => {
    if (!skinnedMesh && node.isSkinnedMesh && node.skeleton) skinnedMesh = node;
  });
  if (!skinnedMesh) return { radius: 0, affected: 0 };

  const skeleton = skinnedMesh.skeleton;
  const headBoneIndex = skeleton.bones.indexOf(headBone);
  const jawBoneIndex = skeleton.bones.indexOf(jawBone);
  if (headBoneIndex < 0 || jawBoneIndex < 0) return { radius: 0, affected: 0 };

  // Hang the jaw behind the new mouth position
  model.updateMatrixWorld(true);
  const headHeight = headHeightOf(skinnedMesh, headBoneIndex);
  hangJaw(jawBone, headBone, worldPos, faceFrame(model, boneMapper), headHeight);

  // Recompute bone inverse
  jawInverse(jawBone, headBone, skeleton.boneInverses[headBoneIndex], skeleton.boneInverses[jawBoneIndex]);

  // Clear old jaw weights from all vertices
  const geom = skinnedMesh.geometry;
  const skinIdx = geom.attributes.skinIndex;
  const skinWt = geom.attributes.skinWeight;
  for (let i = 0; i < skinIdx.count; i++) {
    for (let s = 0; s < skinIdx.itemSize; s++) {
      if (skinIdx.getComponent(i, s) === jawBoneIndex) {
        const wt = skinWt.getComponent(i, s);
        skinIdx.setComponent(i, s, 0);
        skinWt.setComponent(i, s, 0);
        // Return weight to head bone if present
        for (let h = 0; h < skinIdx.itemSize; h++) {
          if (skinIdx.getComponent(i, h) === headBoneIndex) {
            skinWt.setComponent(i, h, skinWt.getComponent(i, h) + wt);
            break;
          }
        }
      }
    }
  }

  const radius = customRadius != null ? customRadius : headHeight * JAW_RADIUS;

  const affected = _assignSkinWeights(skinnedMesh, worldPos, jawBoneIndex, headBoneIndex, radius, headHeight);

  skinIdx.needsUpdate = true;
  skinWt.needsUpdate = true;

  if (_dbg()) {
    console.log(`[SyntheticJaw] repositioned to [${worldPos.toArray().map(n => n.toFixed(4)).join(', ')}]`);
    console.log(`[SyntheticJaw] affected vertices: ${affected}, radius: ${radius.toFixed(4)}`);
  }

  return { radius, affected };
}

export { SYNTHETIC_JAW_NAME };
