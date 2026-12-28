import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { VRMLoaderPlugin } from '@pixiv/three-vrm';
import { VRMAnimationLoaderPlugin, createVRMAnimationClip } from '@pixiv/three-vrm-animation';
import { capTexturesPlugin } from '../../utils/capTextures';

/** Reading a character's file, putting it on the stage, and letting it go. */

export function createAvatarLoader() {
  const draco = new DRACOLoader();
  draco.setDecoderPath('https://www.gstatic.com/draco/versioned/decoders/1.5.6/');
  const loader = new GLTFLoader();
  loader.setDRACOLoader(draco);
  loader.setMeshoptDecoder(MeshoptDecoder);
  loader.setCrossOrigin("anonymous");
  loader.register((parser) => new VRMLoaderPlugin(parser));
  loader.register(capTexturesPlugin);
  return loader;
}

export function createVRMALoader() {
  const loader = new GLTFLoader();
  loader.register((parser) => new VRMAnimationLoaderPlugin(parser));
  return loader;
}

export function loadVRMAAnimation(url, vrm, animController, vrmaLoader) {
  if (!url || !vrm || !animController || !vrmaLoader) return;
  vrmaLoader.load(
    url,
    (vrmaGltf) => {
      const vrmAnimations = vrmaGltf.userData.vrmAnimations;
      if (!Array.isArray(vrmAnimations) || !vrmAnimations.length) {
        console.warn("VRMA: nenhuma animação encontrada no arquivo");
        return;
      }
      const clip = createVRMAnimationClip(vrmAnimations[0], vrm);
      clip.name = "__vrma__";
      animController.play(clip, 0.4);
    },
    undefined,
    (err) => console.error("VRMA load error:", err),
  );
}

export function applyTransform(model, t, isVRM = false) {
  if (!model || !t) return;
  model.position.set(t.positionX ?? 0, t.positionY ?? 0, t.positionZ ?? 0);

  // Characters from VRM standard face +Z.
  // To make them face the camera (which looks down -Z), we apply Math.PI (180deg) base rotation.
  const baseRotY = isVRM ? Math.PI : 0;

  model.rotation.set(
    ((t.rotationX ?? 0) * Math.PI) / 180,
    ((t.rotationY ?? 0) * Math.PI) / 180 + baseRotY,
    ((t.rotationZ ?? 0) * Math.PI) / 180,
  );
  model.scale.setScalar(t.scale ?? 1);
}

export function disposeObject3D(object) {
  if (!object) return;

  object.traverse((node) => {
    if (!node?.isMesh) return;
    node.geometry?.dispose?.();

    const { material } = node;
    if (Array.isArray(material)) {
      material.forEach((mat) => mat?.dispose?.());
    } else {
      material?.dispose?.();
    }
  });
}
