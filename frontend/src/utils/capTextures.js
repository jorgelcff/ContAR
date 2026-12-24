/**
 * Smaller textures on phones, at load time.
 *
 * A 2048 texture takes 22 MB of video memory however small its file is, and a
 * VALID character has three: 67 MB. At 1024 that is 17 MB. The files come from
 * someone else's CDN and are the same for everybody, so they are shrunk here,
 * once decoded, instead of being copied and re-encoded.
 */
export const PHONE_TEXTURE_SIZE = 1024;

/** What to shrink to on this device; 0 leaves textures alone. */
export function textureCap(win = globalThis.window) {
  const phone = win?.matchMedia?.('(pointer: coarse)')?.matches && Math.min(win.screen?.width || 0, win.screen?.height || 0) < 600;
  return phone ? PHONE_TEXTURE_SIZE : 0;
}

/** Same shape, longest side at most `cap`. Null when it already fits. */
export function cappedSize(width, height, cap) {
  const longest = Math.max(width, height);
  if (!cap || !(longest > cap)) return null;
  return { width: Math.max(1, Math.round((width * cap) / longest)), height: Math.max(1, Math.round((height * cap) / longest)) };
}

function texturesOf(root) {
  const found = new Set();
  root?.traverse?.((node) => {
    for (const material of [node.material].flat()) {
      if (!material) continue;
      for (const value of Object.values(material)) if (value?.isTexture) found.add(value);
      // VRM's MToon keeps its textures in uniforms.
      for (const uniform of Object.values(material.uniforms || {})) if (uniform?.value?.isTexture) found.add(uniform.value);
    }
  });
  return found;
}

/** Shrinks every texture under `root` in place. One that fails stays as it was. */
export async function capTextures(root, cap, resize = globalThis.createImageBitmap) {
  if (!cap || typeof resize !== 'function') return 0;
  // Several textures can share one image: shrink each image once.
  const sources = new Set([...texturesOf(root)].map((texture) => texture.source));
  const bySource = [...sources].filter((source) => source?.data);
  const done = await Promise.all(bySource.map(async (source) => {
    const size = cappedSize(source.data.width, source.data.height, cap);
    if (!size) return 0;
    try {
      const before = source.data;
      source.data = await resize(before, {
        resizeWidth: size.width, resizeHeight: size.height, resizeQuality: 'high',
        // What GLTFLoader asks for: colours untouched by the page or by alpha.
        premultiplyAlpha: 'none', colorSpaceConversion: 'none',
      });
      source.needsUpdate = true;
      before.close?.();
      return 1;
    } catch {
      return 0;
    }
  }));
  return done.reduce((sum, n) => sum + n, 0);
}

/** For GLTFLoader.register: runs before the model reaches the video card. */
export const capTexturesPlugin = () => ({
  name: 'CONTAR_cap_textures',
  afterRoot: async (gltf) => { await capTextures(gltf.scene, textureCap()); },
});
