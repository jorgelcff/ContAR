/**
 * Takes the hair off the VALID characters, for scripts/makehuman.py to pack for
 * the measured body. Run by hand with `npm run dev` on:
 *
 *   node scripts/hairFromValid.mjs <address of the dev server> <out folder>
 *
 * A piece of hair of its own comes whole; hair modelled on a head is what of
 * that head its areas picture calls hair. Each spot is given from the middle of
 * the eyes, with how far it stands off a bald head, so that it can be laid on a
 * head of another shape. VALID is MIT: its notice is in public/licenses.txt.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT || 'playwright');
const [, , site, out] = process.argv;
const browser = await chromium.launch();
const page = await browser.newPage();
await page.goto(`${site}/ajuda`);
// The dev server loads the page again when it first meets a new dependency.
await page.waitForTimeout(4000);
const HEADS = {
  curly: 'Black/Black_F_2', fringe: 'Asian/Asian_F_2', straight: 'AIAN/AIAN_F_2',
  bun: 'Asian/Asian_F_1', pinned: 'Hispanic/Hispanic_F_1', bowl: 'Asian/Asian_M_2', fade: 'NHPI/NHPI_M_1', slick: 'Black/Black_M_3',
  quiff: 'Hispanic/Hispanic_M_2', peak: 'Hispanic/Hispanic_M_3', short: '@short', wavy: '@wavy',
};
const { styles, models, bare } = await page.evaluate(async () => {
  const { HAIR_STYLES } = await import('/src/utils/avatarMaker.js');
  const { READY_CHARACTERS } = await import('/src/utils/readyCharacters.js');
  const { VALID_BASE } = await import('/src/utils/modelUrl.js');
  const of = (id) => READY_CHARACTERS.find((c) => c.id === id).model;
  return { styles: HAIR_STYLES.filter((h) => h.wig || h.painted), models: { '@short': of('gray-polo'), '@wavy': of('floral-shirt'), base: VALID_BASE }, bare: of('gray-tshirt') };
});
for (const { id, painted } of styles) {
  const file = HEADS[id];
  // Where its hair is on its picture, marked by hand once: a colour for each area.
  const areas = painted ? `data:image/png;base64,${readFileSync(new URL(`hair-areas/${id}.png`, import.meta.url)).toString('base64')}` : '';
  const style = { id, wig: !painted, areas, bare, model: models[file] || `${models.base}/avatars/${file}_Casual.glb` };
  const made = await page.evaluate(async (hair) => {
    const THREE = await import('/@id/three');
    const { createAvatarGLTFLoader } = await import('/src/pages/ar/arShared.jsx');
    const { AREA, isEar } = await import('/src/utils/avatarMaker.js');
    const { headSurface } = await import('/src/utils/hairShapes.js');
    const AREA_OF = { 0x3c3c3c: 0, 0xf0b48c: 1, 0x3c8cff: 2, 0x3cc85a: 3, 0xfa3cc8: 4 };
    const readAreas = (img) => {
      const c = document.createElement('canvas'); c.width = 1024; c.height = 1024;
      const x = c.getContext('2d'); x.imageSmoothingEnabled = false; x.drawImage(img, 0, 0, 1024, 1024);
      const { data } = x.getImageData(0, 0, 1024, 1024);
      return Uint8Array.from({ length: 1024 * 1024 }, (_, i) => AREA_OF[(data[i * 4] << 16) | (data[i * 4 + 1] << 8) | data[i * 4 + 2]] || 0);
    };
    const cloud = (mesh) => {
      const map = mesh.material.map;
      map.updateMatrix();
      const { position, uv } = mesh.geometry.attributes;
      const [points, spots, v, w] = [[], [], new THREE.Vector3(), new THREE.Vector2()];
      for (let i = 0; i < position.count; i += 1) { points.push(...mesh.getVertexPosition(i, v).applyMatrix4(mesh.matrixWorld)); spots.push(...w.fromBufferAttribute(uv, i).applyMatrix3(map.matrix)); }
      return { points, spots, index: [...mesh.geometry.index.array], image: map.image };
    };
    const open = async (model) => {
      const { scene } = await createAvatarGLTFLoader().loadAsync(model);
      scene.updateMatrixWorld(true);
      const found = {};
      const eyes = [];
      scene.traverse((o) => { if (o.isMesh && /H_DDS/i.test(o.name)) found.body = o; if (o.isMesh && /wig/i.test(o.name)) found.wig = o; if (o.isBone && /^(Left|Right)Eye$/.test(o.name)) eyes.push(o.getWorldPosition(new THREE.Vector3())); });
      return { ...found, mid: eyes[0].add(eyes[1]).multiplyScalar(0.5) };
    };
    const [bald, from] = [await open(hair.bare), await open(hair.model)];
    const under = cloud(bald.body);
    const heart = new THREE.Vector3(0, 0.025, -0.085);
    const surface = headSurface(Float32Array.from(under.points), under.index, bald.mid.clone().add(heart), (i) => isEar(under.spots[i * 2], under.spots[i * 2 + 1]) || under.points[i * 3 + 1] < bald.mid.y - 0.125);
    const { points, spots, index, image } = cloud(hair.wig ? from.wig : from.body);
    let faces = index;
    let mask = null;
    if (!hair.wig) {
      mask = readAreas(await new THREE.ImageLoader().loadAsync(hair.areas));
      const isHair = (i) => mask[Math.min(1023, Math.floor(spots[i * 2 + 1] * 1024)) * 1024 + Math.min(1023, Math.floor(spots[i * 2] * 1024))] === AREA.hair;
      faces = [];
      // One triangle further than the hair goes: the picture ends it, not the mesh.
      const wide = new Set();
      for (let f = 0; f < index.length; f += 3) if (index.slice(f, f + 3).some(isHair)) index.slice(f, f + 3).forEach((i) => wide.add(i));
      for (let f = 0; f < index.length; f += 3) if (index.slice(f, f + 3).some((i) => wide.has(i)) && !index.slice(f, f + 3).some((i) => isEar(spots[i * 2], spots[i * 2 + 1]))) faces.push(...index.slice(f, f + 3));
    }
    const used = [...new Set(faces)];
    const now = new Map(used.map((i, n) => [i, n]));
    const p = new THREE.Vector3();
    const places = [];
    const lift = [];
    for (const i of used) {
      p.fromArray(points, i * 3).sub(from.mid);
      places.push(...p);
      const d = p.sub(heart);
      const far = d.length();
      lift.push(far - surface.around(d.normalize()));
    }
    const canvas = document.createElement('canvas');
    canvas.width = 1024; canvas.height = 1024;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(image, 0, 0, 1024, 1024);
    if (mask) { const px = ctx.getImageData(0, 0, 1024, 1024); mask.forEach((a, i) => { px.data[i * 4 + 3] = a === AREA.hair ? 255 : 1; }); ctx.putImageData(px, 0, 0); }
    return { painted: !hair.wig, places, lift, uv: used.flatMap((i) => [spots[i * 2], spots[i * 2 + 1]]), index: faces.map((i) => now.get(i)), picture: canvas.toDataURL('image/png').split(',')[1] };
  }, style);
  const { picture, ...rest } = made;
  writeFileSync(`${out}/${style.id}.json`, JSON.stringify(rest));
  writeFileSync(`${out}/${style.id}.png`, Buffer.from(picture, 'base64'));
  console.log(style.id, rest.lift.length, 'spots,', rest.index.length / 3, 'triangles, up to', (Math.max(...rest.lift) * 100).toFixed(1), 'cm off the head');
}
await browser.close();
