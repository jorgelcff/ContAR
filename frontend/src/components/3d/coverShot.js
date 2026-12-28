import * as THREE from 'three';

const COVER_WIDTH = 480;
const COVER_ASPECT = 8 / 5;

/**
 * Photographs the narrator from the chest up for the story's cover. Drawn and
 * copied in one go, before the browser clears the drawing buffer, and the next
 * frame paints the normal view back.
 */
export function captureCover({ renderer, scene, camera, ground, disc, set, model, boneMapper }) {
  const { width, height } = renderer.domElement;
  if (!model || !width || !height) return null;
  const head = new THREE.Vector3();
  const headBone = boneMapper?.get("head");
  if (headBone) headBone.getWorldPosition(head);
  else {
    const box = new THREE.Box3().setFromObject(model);
    box.getCenter(head);
    head.y = box.max.y - 0.15;
  }
  const cropW = Math.min(width, height * COVER_ASPECT);
  const cropH = cropW / COVER_ASPECT;
  const size = THREE.MathUtils.clamp(model.scale.y || 1, 0.2, 5);
  const coverCamera = new THREE.PerspectiveCamera(30, width / height, 0.05, 50);
  const distance = (0.86 * size * (height / cropH)) / 2 / Math.tan(Math.PI / 12);
  coverCamera.position.set(head.x, head.y - 0.1 * size, head.z + distance);
  const kept = {
    ground: ground.visible,
    disc: disc.visible,
    position: disc.position.clone(),
    scale: disc.scale.x,
    set: set.shown,
  };
  ground.visible = false;
  // A cover is the narrator on the disc, wherever the scene happens.
  set.fade(0);
  disc.visible = true;
  disc.position.set(head.x, head.y + 0.02 * size, head.z - 0.7 * size);
  disc.scale.setScalar(0.42 * size);
  renderer.render(scene, coverCamera);
  const still = document.createElement("canvas");
  still.width = COVER_WIDTH;
  still.height = Math.round(COVER_WIDTH / COVER_ASPECT);
  still.getContext("2d").drawImage(
    renderer.domElement,
    (width - cropW) / 2, (height - cropH) / 2, cropW, cropH,
    0, 0, still.width, still.height,
  );
  ground.visible = kept.ground;
  set.fade(kept.set);
  disc.visible = kept.disc;
  disc.position.copy(kept.position);
  disc.scale.setScalar(kept.scale);
  renderer.render(scene, camera);
  const webp = still.toDataURL("image/webp", 0.82);
  // Older Safari cannot write WebP and hands back a PNG several times the size.
  return webp.startsWith("data:image/webp") ? webp : still.toDataURL("image/jpeg", 0.8);
}
