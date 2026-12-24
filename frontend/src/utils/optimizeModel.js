/**
 * Compresses a character once, in the author's browser, before it is uploaded:
 * every visitor then downloads the small one.
 *
 * Same recipe as the default avatar (a98da30: 2.5 MB to 0.66 MB): meshopt for
 * the shape, WebP at 1024 at most for the textures. Nothing is simplified,
 * merged or renamed, because bones, meshes and expressions are found by name.
 *
 * Whatever it does not fully understand is uploaded as it came.
 */
export const MAX_TEXTURE = 1024;
// What the server takes, and what may be picked: a bigger file often fits once
// compressed. Shared by both characters of a scene.
export const MAX_MODEL_MB = 10;
export const MAX_PICKED_MB = 60;
export const fileTitle = (file) => file.name.replace(/\.[^.]+$/, '');

/** The JSON inside a .glb, or null. */
export function glbJson(buffer) {
  const view = new DataView(buffer);
  if (buffer.byteLength < 20 || view.getUint32(0, true) !== 0x46546c67 || view.getUint32(16, true) !== 0x4e4f534a) return null;
  try {
    return JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 20, view.getUint32(12, true))));
  } catch {
    return null;
  }
}

/** Why a model must not be rewritten, or ''. */
export function whyNotOptimize(json, known) {
  if (!json) return 'not-glb';
  const used = json.extensionsUsed || [];
  // The rewriter drops extensions it does not know. In a VRM those are the
  // face, the bones' names and the licence.
  if (used.some((name) => /^VRM/i.test(name))) return 'vrm';
  if (used.some((name) => !known.includes(name))) return 'unknown-extension';
  if (used.includes('KHR_draco_mesh_compression')) return 'draco';
  if (used.includes('KHR_texture_basisu')) return 'ktx2';
  return '';
}

/**
 * One image as WebP, no larger than MAX_TEXTURE, or null to keep the one there
 * is. Written here because the library ignores quality in a browser: with it,
 * the normal map of our own avatar came out four times larger.
 */
async function smallerImage(bytes, mimeType, quality) {
  const bitmap = await createImageBitmap(new Blob([bytes], { type: mimeType }), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
  const scale = Math.min(1, MAX_TEXTURE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  const context = canvas.getContext('2d');
  context.imageSmoothingQuality = 'high';
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const blob = await new Promise((resolve) => { canvas.toBlob(resolve, 'image/webp', quality); });
  // Safari cannot write WebP and hands back a PNG.
  if (blob?.type !== 'image/webp' || blob.size >= bytes.byteLength) return null;
  return new Uint8Array(await blob.arrayBuffer());
}

/** Every texture through smallerImage. Normal maps show their losses sooner. */
const shrinkTextures = (webpExtension) => async (doc) => {
  const normals = new Set(doc.getRoot().listMaterials().map((m) => m.getNormalTexture()));
  for (const texture of doc.getRoot().listTextures()) {
    const before = texture.getImage();
    const image = before && await smallerImage(before, texture.getMimeType(), normals.has(texture) ? 0.85 : 0.75);
    if (!image) continue;
    texture.setImage(image).setMimeType('image/webp');
    doc.createExtension(webpExtension).setRequired(true);
  }
};

/** The file to upload: a smaller one, or the very same. Never throws. */
export async function optimizeModel(file) {
  try {
    const buffer = await file.arrayBuffer();
    const json = glbJson(buffer);
    // Before the libraries are downloaded: most refusals are plain here.
    if (!json || (json.extensionsUsed || []).some((name) => /^VRM/i.test(name))) return file;

    const [{ WebIO }, { ALL_EXTENSIONS, EXTTextureWebP }, fn, { MeshoptDecoder, MeshoptEncoder }] = await Promise.all([
      import('@gltf-transform/core'),
      import('@gltf-transform/extensions'),
      import('@gltf-transform/functions'),
      import('meshoptimizer'),
    ]);
    if (whyNotOptimize(json, ALL_EXTENSIONS.map((e) => e.EXTENSION_NAME))) return file;
    await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready]);

    const io = new WebIO().registerExtensions(ALL_EXTENSIONS)
      .registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });
    const doc = await io.readBinary(new Uint8Array(buffer));
    await doc.transform(
      fn.dedup({ keepUniqueNames: true }),
      shrinkTextures(EXTTextureWebP),
      fn.meshopt({ encoder: MeshoptEncoder, level: 'medium' }),
    );

    const out = await io.writeBinary(doc);
    // Already compressed files come out about the same: not worth touching.
    if (out.byteLength > file.size * 0.9) return file;
    return new File([out], file.name, { type: 'model/gltf-binary' });
  } catch (err) {
    console.warn('Model kept as it came:', err?.message || err);
    return file;
  }
}
