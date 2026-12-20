import * as THREE from 'three';
import { HDRLoader } from 'three/examples/jsm/loaders/HDRLoader.js';

const base = import.meta.env.BASE_URL;

// Models are cached for a week (nginx.conf) while the photos are checked on
// every visit, so a returning visitor saw the new photo turn into the old
// avatar. Raise the number whenever the file changes.
export const NARRATOR_URL = `${base}landing/narrador.glb?v=2`;

/**
 * Three-point lighting in the brand's own colours: warm ivory key, ochre rim
 * that cuts the avatar out of the dark, cool ink fill. `onEnvironment` gets the
 * reflections' texture, or null if they could not be fetched.
 */
export function lightNarrator(scene, onEnvironment) {
  const key = new THREE.DirectionalLight(0xfff1dc, 2.4);
  const rim = new THREE.DirectionalLight(0xffb45c, 3.2);
  const fill = new THREE.HemisphereLight(0xc9c6ff, 0x3a1a12, 0.55);
  key.position.set(2.2, 3, 3.2);
  rim.position.set(-2.6, 2.6, -2.6);
  scene.add(key, rim, fill);
  scene.environmentIntensity = 0.55;
  new HDRLoader().load(`${base}brown_photostudio_01.hdr`, (texture) => {
    texture.mapping = THREE.EquirectangularReflectionMapping;
    onEnvironment(texture);
  }, undefined, () => onEnvironment(null));
}

/** Unlit and outside tone mapping, so it stays exactly the brand's urucum. */
export function createDisc() {
  return new THREE.Mesh(
    new THREE.CircleGeometry(1, 96),
    new THREE.MeshBasicMaterial({ color: 0xc8472b, toneMapped: false, side: THREE.DoubleSide }),
  );
}
