import * as THREE from 'three';
import { BODY_ACCESSORIES, HAIR_STYLES, hairSizes, hexToRgb, isEar } from './avatarMaker';
import { giveAid, dressedCloud, growHair, headCloud, onHead, replaceLimb, turnEye, wearAccessory, wearGarments, wearOnBody, wearOnHead } from './avatarBuild';
import { cloudOf } from './garments';
import { COMBS, drawLock, hairLocks, twoBraids } from './hairLocks';
import { BARE, LAID, filesOf, isStrip, finerSheet, take, waved } from './hairLaid';
import { drawBraid, drawCoils, hairTint, headSurface, shouldersUnder } from './hairShapes';
import { HAIR, SIZE, skinPainter } from './humanPaint';
import { readPack } from './humanPack';
import { dyeOf, measuresOf, mixOf, movePiece, placePiece, shapeOf, skinsOf, takesCoat, wardrobe } from './human';
import { clothSpots, layPrint } from './prints';

/** Puts together the measured body (utils/human.js), in 3D. */

const FROM = `${import.meta.env?.BASE_URL || '/'}characters/human/`;
const files = new Map();
/** Each file once: moving a slider builds the body again, from what is already here. */
const once = (name, get) => {
  if (!files.has(name)) files.set(name, get().catch((err) => { files.delete(name); throw err; }));
  return files.get(name);
};
const pack = (name) => once(name, async () => {
  const answer = await fetch(`${FROM}${name}.bin`);
  if (!answer.ok) throw new Error(`${name}: ${answer.status}`);
  const bytes = new Uint8Array(await answer.arrayBuffer());
  // A server that answers every address with the page would be read as a broken file.
  if (bytes[0] !== 0x1f || bytes[1] !== 0x8b) throw new Error(`${name}: not a pack`);
  return readPack(bytes);
});
const picture = (name, loadImage) => once(`${name}.webp`, () => loadImage(`${FROM}${name}.webp`));

const V = (list, i) => new THREE.Vector3(list[i * 3], list[i * 3 + 1], list[i * 3 + 2]);

/**
 * The bones of this body, and how to bring it from the pose it was modelled in,
 * arms half down and legs apart, to the one all else here is measured in: arms
 * level, legs straight down.
 */
function frame(body, points, eyes) {
  const spot = (list) => list.reduce((s, i) => s.add(V(points, i)), new THREE.Vector3()).divideScalar(list.length);
  const list = body.more.bones.map((b) => ({ name: b.name, parent: b.parent, from: spot(b.head), end: spot(b.tail) }));
  const head = list.findIndex((b) => b.name === 'Head');
  for (const [name, at] of Object.entries(eyes)) list.push({ name, parent: head, from: at, end: at.clone().add(new THREE.Vector3(0, 0, 0.02)), rigid: true });
  const named = Object.fromEntries(list.map((b) => [b.name, b]));
  const still = new THREE.Quaternion();
  for (const b of list) {
    const up = list[b.parent];
    b.turn = up ? up.turn.clone() : still.clone();
    b.to = up ? up.to.clone().add(b.from.clone().sub(up.from).applyQuaternion(up.turn)) : b.from.clone();
    const [, side, part] = /^(Left|Right)(Arm|ForeArm|Hand|UpLeg|Leg|Foot)$/.exec(b.name) || [];
    if (!part) continue;
    if (part === 'Foot') { b.turn.identity(); continue; }
    const next = named[side + { Arm: 'ForeArm', ForeArm: 'Hand', Hand: 'HandMiddle1', UpLeg: 'Leg', Leg: 'Foot' }[part]];
    const now = next.from.clone().sub(b.from).normalize();
    const want = /Leg/.test(part) ? now.clone().setX(0).normalize() : new THREE.Vector3(side === 'Left' ? 1 : -1, 0, 0);
    b.turn.setFromUnitVectors(now, want);
  }
  const lowest = Math.min(...list.filter((b) => /Foot/.test(b.name)).map((b) => b.to.y - b.from.y));
  for (const b of list) b.to.y -= lowest;
  // Each bone points along itself, as Mixamo's do.
  list.forEach((b, i) => {
    b.way = b.rigid ? still.clone() : new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.end.clone().sub(b.from).applyQuaternion(b.turn).normalize());
    b.bone = new THREE.Bone();
    b.bone.name = b.name;
    b.index = i;
  });
  for (const b of list) {
    const up = list[b.parent];
    if (up) up.bone.add(b.bone);
    const back = up ? up.way.clone().invert() : still.clone();
    b.bone.position.copy(up ? b.to.clone().sub(up.to).applyQuaternion(back) : b.to);
    b.bone.quaternion.copy(back.multiply(b.way));
  }
  // Kept as modelled, and brought to the new pose by the bones alone: written
  // into the mesh, the folds that raising an arm makes at a collar would stay
  // there when the arm comes down.
  const matrix = () => new THREE.Matrix4();
  const inverses = list.map((b) => matrix().compose(b.to, b.way, new THREE.Vector3(1, 1, 1)).invert()
    .multiply(matrix().makeTranslation(b.to)).multiply(matrix().makeRotationFromQuaternion(b.turn)).multiply(matrix().makeTranslation(b.from.clone().negate())));
  return { list, inverses };
}

/** Normals, one for all the vertices at the same place: a seam of the picture is no edge. */
function facing(points, index, same) {
  const sums = new Map();
  const [a, b, c] = [0, 0, 0].map(() => new THREE.Vector3());
  const key = same ? (i) => same[i] : (i) => `${Math.round(points[i * 3] * 2e4)},${Math.round(points[i * 3 + 1] * 2e4)},${Math.round(points[i * 3 + 2] * 2e4)}`;
  const keys = Array.from({ length: points.length / 3 }, (_, i) => key(i));
  for (let f = 0; f < index.length; f += 3) {
    a.fromArray(points, index[f] * 3);
    b.fromArray(points, index[f + 1] * 3).sub(a);
    c.fromArray(points, index[f + 2] * 3).sub(a);
    b.cross(c);
    for (let k = 0; k < 3; k += 1) {
      const at = keys[index[f + k]];
      if (sums.has(at)) sums.get(at).add(b); else sums.set(at, b.clone());
    }
  }
  const out = new Float32Array(points.length);
  for (const n of sums.values()) n.normalize();
  keys.forEach((k, i) => sums.get(k)?.toArray(out, i * 3));
  return out;
}

const cloth = (image, { repeat = false, color = '#ffffff', ...rest } = {}) => {
  const map = new THREE.Texture(image);
  map.colorSpace = THREE.SRGBColorSpace;
  map.flipY = false;
  if (repeat) { map.wrapS = THREE.RepeatWrapping; map.wrapT = THREE.RepeatWrapping; }
  map.needsUpdate = true;
  return new THREE.MeshStandardMaterial({ map, color, roughness: 0.85, ...rest });
};

const canvasOf = (image, size = SIZE) => {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (image) ctx.drawImage(image, 0, 0, size, size);
  return { canvas, ctx };
};

/** What each vertex moves for each shape of the mouth and lids, before any pose. */
function movesOf(body) {
  const out = {};
  for (const [unit, names] of Object.entries(body.more.shapes)) {
    const at = body.get(`unit.${unit}.i`);
    const by = body.get(`unit.${unit}`);
    names.forEach((name, side) => {
      const moves = new Map();
      at.forEach((i, n) => moves.set(i, [by[n * 3], by[n * 3 + 1], by[n * 3 + 2]]));
      // A smile is one shape there and two here: a side each, meeting in the middle.
      out[name] = { moves, side: names.length === 1 || /Roll/.test(name) ? 0 : side ? -1 : 1 };
    });
  }
  return out;
}
const shareOf = (x, side) => (side ? Math.min(1, Math.max(0, 0.5 + (side * x) / 0.04)) : 1);

/**
 * @param {object} look  see NEW_LOOK of utils/avatarMaker.js
 * @returns {Promise<{gltf: object, paint: (colors: object) => void}>}
 */
export async function buildHuman(look, { loadImage }) {
  const ages = Object.keys(mixOf(look));
  const { files: worn, skirt } = wardrobe(look);
  const skins = skinsOf(look);
  const [body, packs, clothes, youngSkin, oldSkin, eyeSkin, lashSkin, teethSkin, tongueSkin] = await Promise.all([
    pack('body'), Promise.all(ages.map((a) => pack(`age-${a}`))),
    Promise.all(worn.map(async (id) => {
      const wear = await pack(`wear-${id}`);
      return { id, wear, pictures: await Promise.all(wear.more.pieces.map((_, n) => picture(`${id}-${n}`, loadImage))) };
    })),
    picture(`skin-${skins.young}`, loadImage), skins.old ? picture(`skin-${skins.old}`, loadImage) : null,
    ...['eye', 'lashes', 'teeth', 'tongue'].map((n) => picture(n, loadImage)),
  ]);
  const brow = body.more.brows[measuresOf(look).brows];
  const style = look.headwear ? null : HAIR_STYLES.find((h) => h.id === look.hairStyle);
  const [browSkin, combed, laid, edge] = await Promise.all([
    picture(brow, loadImage), style?.wig || style?.painted ? Promise.all([pack(`hair-${style.cap || style.id}`), picture(`hair-${style.cap || style.id}`, loadImage)]) : null,
    style?.laid ? Promise.all([Promise.all(filesOf(style.id).packs.map((n) => pack(`hair-${n}`))), Promise.all(filesOf(style.id).pictures.map((n) => n && picture(`hair-${n}`, loadImage)))]) : null,
    // Where the hair of any short style ends, for the roots of what is left of it.
    BARE[style?.id] ? pack('hair-peak') : null,
  ]);

  const points = shapeOf(look, body, Object.fromEntries(ages.map((a, i) => [a, packs[i]])));
  const { scales } = body.more;
  const eyeSpots = placePiece(body, 'eyes', scales.eyes, points);
  const boxes = { LeftEye: new THREE.Box3(), RightEye: new THREE.Box3() };
  for (let i = 0; i < eyeSpots.length / 3; i += 1) boxes[eyeSpots[i * 3] > 0 ? 'LeftEye' : 'RightEye'].expandByPoint(V(eyeSpots, i));
  const { list, inverses } = frame(body, points, Object.fromEntries(Object.entries(boxes).map(([n, b]) => [n, b.getCenter(new THREE.Vector3())])));

  const scene = new THREE.Group();
  scene.name = 'human';
  scene.add(list[0].bone);
  scene.updateMatrixWorld(true);
  const skeleton = new THREE.Skeleton(list.map((b) => b.bone), inverses);
  const shapes = movesOf(body);
  const add = (name, geometry, material) => {
    const mesh = new THREE.SkinnedMesh(geometry, material);
    mesh.name = name;
    scene.add(mesh);
    mesh.bind(skeleton, new THREE.Matrix4());
    return mesh;
  };
  const geometryOf = ({ from, uv, index, joints, weights, same, morphs }) => {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(from, 3));
    geometry.setAttribute('normal', new THREE.BufferAttribute(facing(from, index, same), 3));
    geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    geometry.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(joints, 4));
    geometry.setAttribute('skinWeight', new THREE.Float32BufferAttribute(weights, 4));
    geometry.setIndex(Array.from(index));
    if (morphs) {
      geometry.morphTargetsRelative = true;
      geometry.morphAttributes.position = morphs.map(([name, list3]) => { const a = new THREE.BufferAttribute(list3, 3); a.name = name; return a; });
    }
    return geometry;
  };
  const speaks = (mesh, names) => { mesh.morphTargetDictionary = Object.fromEntries(names.map((n, i) => [n, i])); mesh.morphTargetInfluences = names.map(() => 0); return mesh; };
  const names = Object.keys(shapes);

  // The body, without what its clothes cover.
  const of = body.get('body.of');
  const hidden = new Uint8Array(body.more.count);
  for (const { wear } of clothes) for (const i of wear.get('hides')) hidden[i] = 1;
  for (const { wear } of clothes) wear.more.pieces.forEach(({ dye, scale }, n) => { if (dye === 'top') underCloth(points, hidden, placePiece(wear, `p${n}`, scale, points), wear.get(`p${n}.index`)); });
  const from = new Float32Array(of.length * 3);
  of.forEach((k, i) => { for (let c = 0; c < 3; c += 1) from[i * 3 + c] = points[k * 3 + c]; });
  const morphs = names.map((name) => {
    const { moves, side } = shapes[name];
    const out = new Float32Array(from.length);
    of.forEach((k, i) => { const m = moves.get(k); if (m) for (let c = 0; c < 3; c += 1) out[i * 3 + c] = m[c] * shareOf(from[i * 3], side); });
    return [name, out];
  });
  const all = body.get('body.index');
  const seen = [];
  for (let f = 0; f < all.length; f += 3) if (!hidden[of[all[f]]] && !hidden[of[all[f + 1]]] && !hidden[of[all[f + 2]]]) seen.push(all[f], all[f + 1], all[f + 2]);
  const whole = geometryOf({ from, uv: body.get('body.uv').slice(), index: all, joints: body.get('body.joints'), weights: body.get('body.weights'), same: of, morphs });
  const face = body.get('body.face');
  whole.userData.face = face;
  whole.userData.whole = all;
  whole.userData.scalp = body.get('body.scalp');
  const sheet = canvasOf();
  const skinMap = new THREE.CanvasTexture(sheet.canvas);
  skinMap.colorSpace = THREE.SRGBColorSpace;
  skinMap.flipY = false;
  const skin = speaks(add('human_body', whole, new THREE.MeshStandardMaterial({ map: skinMap, roughness: 0.62 })), names);

  // Eyes, each on a bone of its own, so that one can be turned.
  const eyeIndex = body.get('eyes.index');
  const eyeMaterial = cloth(eyeSkin, { roughness: 0.15 });
  for (const [name, bone] of [['human_L_eye', 'LeftEye'], ['human_R_eye', 'RightEye']]) {
    const left = bone === 'LeftEye';
    const faces = [];
    for (let f = 0; f < eyeIndex.length; f += 3) if ((eyeSpots[eyeIndex[f] * 3] > 0) === left) faces.push(eyeIndex[f], eyeIndex[f + 1], eyeIndex[f + 2]);
    const which = [...new Set(faces)];
    const now = new Map(which.map((i, n) => [i, n]));
    const k = list.findIndex((b) => b.name === bone);
    const uv = body.get('eyes.uv');
    add(name, geometryOf({
      from: Float32Array.from(which.flatMap((i) => [...eyeSpots.subarray(i * 3, i * 3 + 3)])), uv: Float32Array.from(which.flatMap((i) => [uv[i * 2], uv[i * 2 + 1]])),
      index: faces.map((i) => now.get(i)), joints: which.flatMap(() => [k, 0, 0, 0]), weights: which.flatMap(() => [1, 0, 0, 0]),
    }), eyeMaterial);
  }
  // Lids take their lashes with them, and the jaw its teeth and tongue.
  const hairs = { transparent: true, depthWrite: false, alphaTest: 0.02, side: THREE.DoubleSide, roughness: 0.9 };
  const { drop } = body.more;
  const small = (points[of[0] * 3 + 1], skull(points, of, from)) / 0.21;
  const browMaterial = cloth(browSkin, hairs);
  for (const [name, id, material] of [['lashes', 'lashes', cloth(lashSkin, { ...hairs, color: '#1b1412' })], ['brows', brow, browMaterial], ['teeth', 'teeth', cloth(teethSkin, { roughness: 0.35 })], ['tongue', 'tongue', cloth(tongueSkin, { roughness: 0.5, color: '#a8605c' })]]) {
    const spots = placePiece(body, id, scales[id], points);
    // Lips at rest do not quite meet: a white line of teeth showed between them.
    // So at rest each row is back and away from the other, and there is only dark behind them.
    const row = [];
    if (name === 'teeth') {
      const ys = spots.filter((_, i) => i % 3 === 1);
      const half = (Math.min(...ys) + Math.max(...ys)) / 2;
      for (let i = 0; i < spots.length; i += 3) { row.push(spots[i + 1] > half ? 0.0024 : -0.002); spots[i + 1] += row.at(-1) * small; spots[i + 2] -= 0.006 * small; }
    }
    if (name === 'tongue') for (let i = 0; i < spots.length; i += 3) { spots[i + 1] -= 0.004 * small; spots[i + 2] -= 0.007 * small; }
    const list3 = names.map((n) => {
      const { moves, side } = shapes[n];
      let out = movePiece(body, id, moves) || new Float32Array(spots.length);
      for (let i = 0; i < out.length; i += 3) { const k = shareOf(spots[i], side); for (let c = 0; c < 3; c += 1) out[i + c] *= k; }
      if (n === 'jawOpen' && name === 'tongue') out = out.map((_, i) => drop[i % 3] * 1.35);
      // Back to their place as it opens: left behind, only the ones at the corners showed.
      if (n === 'jawOpen' && name === 'teeth') out = out.map((v, i) => v * 1.45 + [0, -0.0008 - 2 * (row[(i - 1) / 3] || 0), 0.0078][i % 3] * small);
      return [n, out];
    });
    const used = list3.filter(([, a]) => a.some((v) => Math.abs(v) > 1e-5));
    const mesh = add(`human_${name}`, geometryOf({ from: spots, uv: body.get(`${id}.uv`).slice(), index: body.get(`${id}.index`), joints: body.get(`${id}.joints`), weights: body.get(`${id}.weights`), morphs: used }), material);
    speaks(mesh, used.map(([n]) => n));
    if (name === 'teeth') {
      // The mouth is dark inside. Lit like the front ones, a back tooth stood out
      // alone at the corner of the lips.
      let front = -Infinity;
      for (let i = 2; i < spots.length; i += 3) front = Math.max(front, spots[i]);
      const shade = Float32Array.from(spots, (_, i) => 0.1 + 0.9 * smooth(1 - (front - spots[i - (i % 3) + 2] - 0.007 * small) / (0.014 * small)));
      mesh.geometry.setAttribute('color', new THREE.BufferAttribute(shade, 3));
      material.vertexColors = true;
    }
  }

  // Clothes: pieces held by the body, so they fit whoever it is.
  const dyed = [];
  for (const { id, wear, pictures } of clothes) {
    wear.more.pieces.forEach(({ dye, scale, tiled }, n) => {
      const material = cloth(pictures[n], { repeat: tiled, side: THREE.DoubleSide, roughness: dye === 'shoes' ? 0.7 : 0.9 });
      const mesh = add(`human_wear_${id}_${n}`, geometryOf({
        from: placePiece(wear, `p${n}`, scale, points), uv: wear.get(`p${n}.uv`).slice(), index: wear.get(`p${n}.index`), joints: wear.get(`p${n}.joints`), weights: wear.get(`p${n}.weights`),
      }), material);
      dyed.push({ mesh, material, dye, image: pictures[n], tiled });
    });
  }
  /**
   * Hair made for this body, held by it like a garment. What is below the jaw
   * goes less and less with the head: nodding, long hair left the back in one plate.
   */
  const wearHair = ([hair, knot], [image, knotImage]) => {
    const { long: own = 1, full: wide = 1, waves, shells = 0, apart = 0, drawn, longest = 2 } = LAID[style.id] || {};
    const sizes = hairSizes(look, style);
    const [long, full] = [Math.min(longest, own * sizes.long), wide * sizes.full];
    const [head, neck, chest] = ['Head', 'Neck', 'Spine2'].map((n) => list.findIndex((b) => b.name === n));
    const size = small;
    const jaw = list[head].from.y - 0.005 * size;
    const heart = list[head].from.clone().add(new THREE.Vector3(0, 0.1, 0.01).multiplyScalar(size));
    const top = heart.y + 0.11 * size;
    const hangs = heart.y - 0.06 * size;
    const pieceOf = (pack) => ({ from: placePiece(pack, 'p0', pack.more.scale, points), uv: pack.get('p0.uv').slice(), index: pack.get('p0.index') });
    const p = new THREE.Vector3();
    const shaped = (from) => {
      for (let i = 0; i < from.length; i += 3) {
        p.fromArray(from, i).sub(heart);
        // Fuller to the sides and back; over the brow it stays where it was cut.
        const free = smooth((0.05 * size - p.z) / (0.08 * size));
        // Less full, only what hangs: over the skull there is nothing to take, and it went under the scalp.
        const low = full < 1 ? 1.5 * smooth(-p.y / (0.13 * size)) : 1 + 0.5 * smooth(-p.y / (0.15 * size));
        p.x *= 1 + (full - 1) * 0.24 * low; p.z *= 1 + (full - 1) * 0.24 * low * free; if (p.y > 0 && full > 1) p.y *= 1 + (full - 1) * 0.13;
        p.add(heart);
        if (p.y < hangs) p.y = hangs + (p.y - hangs) * long;
        p.toArray(from, i);
      }
      return from;
    };
    const tops = dyed.filter((d) => d.dye === 'top').map((d) => d.mesh.geometry.attributes);
    const materials = [];
    const put = ({ from, uv, index }, material, name, gap = 0) => {
      offCloth(from, jaw + 0.03 * size, tops, whole.attributes, (look.over ? 0.02 : 0.007) + gap + 0.018 * Math.max(0, 1 - sizes.long)); // cut short, its points are few for the back
      const joints = [];
      const weights = [];
      for (let i = 0; i < from.length; i += 3) {
        const down = Math.max(0, (jaw - from[i + 1]) / size);
        const [a, b] = [smooth(down / 0.09), smooth((down - 0.05) / 0.12)];
        joints.push(head, neck, chest, 0); weights.push(1 - a, a * (1 - b), a * b, 0);
      }
      add(name, geometryOf({ from, uv, index, joints, weights }), material);
      if (!materials.includes(material)) materials.push(material);
    };
    const strands = image && cloth(image, { alphaTest: 0.35, side: THREE.DoubleSide, roughness: 0.62 });
    let piece = pieceOf(hair);
    // Of a head going bald, no loose strip over the bare part: only those at the nape.
    if (BARE[style.id]) piece = take(piece, (i) => piece.from[i * 3 + 1] < heart.y || !isStrip(piece.uv[i * 2], piece.uv[i * 2 + 1]));
    if (!waves) { shaped(piece.from); put(piece, strands, 'h_wig'); }
    else {
      // The outer sheet alone; its loose strips would not follow the waves.
      // Under tight coils the few faces do not show, and in four each they weighed 93 thousand triangles.
      if (drawn !== 'coils') piece = finerSheet(take(piece, (i) => piece.uv[i * 2] < 0.62));
      shaped(piece.from);
      const normals = facing(piece.from, piece.index);
      if (!drawn) put({ ...piece, from: waved(piece.from, normals, waves, { top, size }) }, strands, 'h_wig');
      else {
        const { draw, across, along } = { curls: { draw: drawCoils, across: 3.4, along: 4 * long }, coils: { draw: drawCoils, across: 9, along: 9 * long } }[drawn];
        const made = (gaps) => {
          const map = new THREE.CanvasTexture(draw(1024, gaps));
          map.wrapS = map.wrapT = THREE.RepeatWrapping;
          map.colorSpace = THREE.SRGBColorSpace;
          map.flipY = false;
          const material = new THREE.MeshStandardMaterial({ map, side: THREE.DoubleSide, roughness: 0.85, ...(gaps ? { alphaTest: 0.5 } : {}) });
          material.userData.tint = drawn === 'coils';
          return material;
        };
        const [solid, loose] = [made(false), made(true)];
        for (let k = 0; k <= shells; k += 1) {
          const uv = piece.uv.map((v, i) => (i % 2 ? v * along + k * 0.37 : v * across + k * 0.61));
          put({ from: waved(piece.from, normals, waves, { top, size, apart: apart * k, beat: k * 0.9 }), uv, index: piece.index }, k ? loose : solid, `h_wig_${k}`, apart * k);
        }
      }
    }
    if (knot) {
      const whole2 = pieceOf(knot);
      const bun = take(whole2, (i) => whole2.uv[i * 2 + 1] > (whole2.uv[i * 2] > 0.66 ? 0.64 : 0.74));
      put(bun, cloth(knotImage, { side: THREE.DoubleSide, roughness: 0.62 }), 'h_wig_knot');
    }
    return materials;
  };
  scene.updateMatrixWorld(true);
  const stands = cloudOf(skin);
  // Everything measured on the head must see all of it, and what is worn hides the rest later.
  const sizes = hairSizes(look, style || {});
  const { partings = null, dyed: grown = [] } = style?.made ? growHair(scene, style.made, sizes) : {};
  const locks = style?.laid ? wearHair(...laid) : combed ? layHair(scene, ...combed, style, sizes) : [];
  skin.geometry.setIndex(seen);
  const { aid, accessories = [], gaze } = look;
  const over = takesCoat(look.top) ? look.over : '';
  const dyeMade = wearGarments(scene, { skirt, over, seated: aid === 'wheelchair', belly: measuresOf(look).measures.belly || 0 });
  const dyeHead = wearOnHead(scene, look.headwear);
  const dataOf = (image) => image && canvasOf(image).ctx.getImageData(0, 0, SIZE, SIZE).data;
  const paintSkin = skinPainter(body, { young: dataOf(youngSkin), old: dataOf(oldSkin), share: skins.share }, { shaded: Boolean(style?.made) && !partings, partings, points: stands, line: (combed?.[0] || edge)?.more.line, bare: BARE[style?.id], thin: style?.id === 'thinning' ? 0.55 : 1 });

  const printed = printer(dyed, list);
  const paint = (colors) => {
    const now = { ...look, ...colors };
    const px = sheet.ctx.createImageData(SIZE, SIZE);
    paintSkin(px.data, now);
    sheet.ctx.putImageData(px, 0, 0);
    skinMap.needsUpdate = true;
    browMaterial.color.set(now.hair || HAIR).multiplyScalar(0.8);
    const [asIs, lit] = [new THREE.Color(now.hair || HAIR), hairTint(now.hair || HAIR)];
    for (const material of locks) material.color.copy(asIs).multiplyScalar(material.userData.drawnDark ? 2 : 1);
    for (const material of locks) if (material.userData.tint) material.color.copy(lit);
    for (const material of grown) material.color.copy(lit);
    for (const { material, dye } of dyed) material.color.set(dyeOf(dye, now));
    printed(now);
    dyeMade({ ...now, trousers: dyeOf('skirt', now) });
    dyeHead(now);
  };
  paint(look);
  turnEye(scene, gaze);
  for (const kind of accessories) if (BODY_ACCESSORIES.includes(kind)) wearOnBody(scene, kind, { ...look, over }); else wearAccessory(scene, kind);
  replaceLimb(scene, look);
  const dyeAid = giveAid(scene, look);
  dyeAid(look);
  return { gltf: { scene, animations: [] }, paint: (colors) => { paint(colors); dyeAid(colors); } };
}

/** The character as a file, like one that was picked from the computer. */
export async function lookToFile(look, tools, name) {
  const [{ GLTFExporter }, { gltf }] = await Promise.all([
    import('three/examples/jsm/exporters/GLTFExporter.js'),
    // Built again, not taken from the screen: there it is mid-pose, mouth open.
    buildHuman(look, tools),
  ]);
  // Lists this file works by, such as where each spot of the face is on another
  // head: written out as text, they were two thirds of the file.
  gltf.scene.traverse((node) => { if (node.isMesh) { node.userData = {}; node.geometry.userData = {}; } });
  const data = await new GLTFExporter().parseAsync(gltf.scene, { binary: true, onlyVisible: false });
  return new File([data], `${name}.glb`, { type: 'model/gltf-binary' });
}

/**
 * Lays hair that was on another head (scripts/hairFromValid.mjs) on this one:
 * what is close to the skin keeps how far it stood off it, and what hangs or
 * stands out grows with the head.
 */
function layHair(model, hair, image, style, { long, full }) {
  const { body, head, points, mid, size } = headCloud(model);
  const heart = new THREE.Vector3(0, 0.025, -0.085);
  const centre = mid.clone().addScaledVector(heart, size);
  const { face } = body.geometry.userData;
  const surface = headSurface(points, body.geometry.index.array, centre, (i) => isEar(face[i * 2], face[i * 2 + 1]) || points[i * 3 + 1] < centre.y - 0.15 * size);
  const place = hair.get('place');
  // Of a head tied back, only the hair on it: something else is tied from there.
  const lift = style.tied ? hair.get('lift').map((v) => Math.min(v, 0.005)) : hair.get('lift');
  const out = new Float32Array(place.length);
  const clear = hair.more.painted ? 0.0018 : 0.0013;
  const [p, d, near] = [0, 0, 0].map(() => new THREE.Vector3());
  const heights = hair.more.painted ? lift.map((v) => v * full) : lift;
  // How much wider or longer than the other head this one is, over its hair.
  const reach = (x, y, z) => surface.around(new THREE.Vector3(x, y, z).normalize());
  const scale = new THREE.Vector3((reach(1, 0.5, 0) + reach(-1, 0.5, 0)) / 0.163, reach(0, 1, 0) / 0.093, (reach(0, 0.3, 1) + reach(0, 0.3, -1)) / 0.203);
  for (let i = 0; i < lift.length; i += 1) {
    p.fromArray(place, i * 3).sub(heart);
    d.copy(p).normalize();
    // Longer or shorter from the ears down, where it only hangs.
    if (long !== 1 && p.y < -0.05) p.y = -0.05 + (p.y + 0.05) * long;
    p.multiply(scale);
    const skin = surface.around(d);
    near.copy(d).multiplyScalar(skin + Math.max(clear, heights[i] * size));
    // Down the neck there is no head to keep to.
    const t = Math.min(1, Math.max(0, (lift[i] - 0.012) / 0.03, (-0.085 - place[i * 3 + 1]) / 0.03));
    near.lerp(p, t * t * (3 - 2 * t));
    // Never under the skin, however it was carried.
    if (near.y > -0.09 * size && near.length() < 0.16) { d.copy(near).normalize(); near.setLength(Math.max(near.length(), surface.around(d) + clear)); }
    near.add(centre).toArray(out, i * 3);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(out, 3));
  geometry.setAttribute('uv', new THREE.BufferAttribute(hair.get('uv').slice(), 2));
  const locks = hair.get('index');
  let kept = Array.from(locks);
  if (hair.more.painted) {
    // Where that head's ears were there is none of this one's: hair came through them.
    const ears = [];
    for (let i = 0; i < face.length / 2; i += 1) if (isEar(face[i * 2], face[i * 2 + 1])) ears.push(i * 3);
    const over = new Uint8Array(lift.length);
    for (let i = 0; i < over.length; i += 1) over[i] = Number(ears.some((e) => (points[e] - out[i * 3]) ** 2 + (points[e + 1] - out[i * 3 + 1]) ** 2 + (points[e + 2] - out[i * 3 + 2]) ** 2 < 0.0032 ** 2));
    // Nor sideburns, which came loose from the hair and lay on the cheek.
    const [top, ahead] = [Math.max(...ears.map((e) => points[e + 1])) - 0.006, Math.max(...ears.map((e) => points[e + 2])) - 0.026];
    for (let i = 0; i < over.length; i += 1) if (out[i * 3 + 1] < top && out[i * 3 + 2] > ahead) over[i] = 1;
    kept = [];
    for (let f = 0; f < locks.length; f += 3) if (!over[locks[f]] && !over[locks[f + 1]] && !over[locks[f + 2]]) kept.push(locks[f], locks[f + 1], locks[f + 2]);
  }
  kept = hair.more.painted ? inOnePiece(kept, out) : kept;
  const comb = COMBS[style.id];
  geometry.setIndex(kept);
  geometry.computeVertexNormals();
  const material = cloth(image, { alphaTest: hair.more.painted ? 0.4 : 0.3, side: THREE.DoubleSide, roughness: 0.75 });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = 'h_wig';
  model.add(mesh);
  mesh.updateMatrixWorld(true);
  head.attach(mesh);

  const dyed = [material];
  const pieces = [];
  const lock = () => {
    const map = new THREE.CanvasTexture(drawLock(256));
    map.colorSpace = THREE.SRGBColorSpace;
    map.flipY = false;
    dyed.push(new THREE.MeshStandardMaterial({ map, alphaTest: 0.4, side: THREE.DoubleSide, roughness: 0.7, vertexColors: true }));
    return dyed.at(-1);
  };
  const band = new THREE.MeshStandardMaterial({ color: '#c0476b', roughness: 0.7 });
  if (comb) {
    const { line } = hair.more;
    const above = Float32Array.from(lift, (_, i) => {
      const at = Math.min(line.length - 1.001, Math.abs(Math.atan2(place[i * 3], place[i * 3 + 2] + 0.075)) / (Math.PI / 36));
      const k = Math.floor(at);
      return place[i * 3 + 1] - line[k] - (line[k + 1] - line[k]) * (at - k);
    });
    pieces.push([hairLocks({ points: out, index: kept, above }, surface, { ...comb, length: comb.length * long, lift: comb.lift * full, stand: (e) => Math.min(1, comb.stand(e) * full) }, size), lock()]);
  }
  if (style.tied === 'braids') {
    const two = twoBraids(surface, shouldersUnder(dressedCloud(model, points), centre), size, long);
    const map = new THREE.CanvasTexture(drawBraid(256));
    map.wrapS = map.wrapT = THREE.RepeatWrapping;
    map.colorSpace = THREE.SRGBColorSpace;
    map.flipY = false;
    const plait = new THREE.MeshStandardMaterial({ map, roughness: 0.75 });
    // So that it is no lighter than the hair it comes from.
    plait.userData.drawnDark = true;
    dyed.push(plait);
    pieces.push([two.braids, plait], [two.bands, band]);
  }
  onHead(model, head, pieces, 'h_wig_lock_');
  return dyed;
}

/** Only what hangs together: a lock cut off by the ear floated beside it. */
export function inOnePiece(faces, points) {
  const up = new Map();
  const top = (k) => { let at = k; while (up.get(at) !== at) { up.set(at, up.get(up.get(at))); at = up.get(at); } return at; };
  // A seam in the picture is not a cut: what is at one spot is one.
  const names = faces.map((i) => [0, 1, 2].map((c) => Math.round(points[i * 3 + c] * 1e4)).join());
  for (const k of names) if (!up.has(k)) up.set(k, k);
  for (let f = 0; f < faces.length; f += 3) { up.set(top(names[f]), top(names[f + 1])); up.set(top(names[f + 1]), top(names[f + 2])); }
  const many = new Map();
  for (let f = 0; f < faces.length; f += 3) many.set(top(names[f]), (many.get(top(names[f])) || 0) + 1);
  const least = 0.1 * Math.max(0, ...many.values());
  return faces.filter((_, n) => many.get(top(names[n - (n % 3)])) > least);
}

/**
 * Hides the skin of the shoulders that is under a top, well inside its edge.
 * What each garment covers was worked out on one body; on others specks of skin
 * came through beside the collar.
 */
export function underCloth(points, hidden, cloth, faces) {
  const names = Array.from({ length: cloth.length / 3 }, (_, i) => [0, 1, 2].map((c) => Math.round(cloth[i * 3 + c] * 1e4)).join());
  const uses = new Map();
  for (let f = 0; f < faces.length; f += 3) for (const [i, j] of [[0, 1], [1, 2], [2, 0]]) {
    const key = [names[faces[f + i]], names[faces[f + j]]].sort().join('|');
    uses.set(key, uses.has(key) ? -1 : faces[f + i]);
  }
  const far = (i, k) => (points[i * 3] - cloth[k * 3]) ** 2 + (points[i * 3 + 1] - cloth[k * 3 + 1]) ** 2 + (points[i * 3 + 2] - cloth[k * 3 + 2]) ** 2;
  let top = -Infinity;
  for (let k = 1; k < cloth.length; k += 3) top = Math.max(top, cloth[k]);
  const high = [...names.keys()].filter((k) => cloth[k * 3 + 1] > top - 0.16);
  const edge = [...uses.values()].filter((k) => k >= 0 && cloth[k * 3 + 1] > top - 0.16);
  for (let i = 0; i < hidden.length; i += 1) {
    if (hidden[i] || points[i * 3 + 1] > top || points[i * 3 + 1] < top - 0.13) continue;
    if (high.some((k) => far(i, k) < 0.013 ** 2) && !edge.some((k) => far(i, k) < 0.026 ** 2)) hidden[i] = 1;
  }
}

/**
 * Moves what is under `top` out of the clothes and the body: hair made to lie on
 * skin went into the shirt.
 */
export function offCloth(spots, top, clothes, body, gap) {
  const CELL = 0.03;
  const cells = new Map();
  const key = (x, y, z) => `${Math.floor(x / CELL)},${Math.floor(y / CELL)},${Math.floor(z / CELL)}`;
  for (const { position, normal } of [...clothes, body]) for (let i = 0; i < position.count; i += 1) {
    if (position.getY(i) > top + CELL || position.getY(i) < top - 0.6) continue;
    const k = key(position.getX(i), position.getY(i), position.getZ(i));
    if (!cells.has(k)) cells.set(k, []);
    cells.get(k).push([position.getX(i), position.getY(i), position.getZ(i), normal.getX(i), normal.getY(i), normal.getZ(i)]);
  }
  for (let i = 0; i < spots.length; i += 3) {
    if (spots[i + 1] > top) continue;
    for (let turn = 0; turn < 3; turn += 1) {
      const [x, y, z] = [spots[i], spots[i + 1], spots[i + 2]];
      let near = null;
      let least = 0.045 ** 2;
      for (let a = -1; a <= 1; a += 1) for (let b = -1; b <= 1; b += 1) for (let c = -1; c <= 1; c += 1) {
        for (const s of cells.get(key(x + a * CELL, y + b * CELL, z + c * CELL)) || []) {
          const d = (s[0] - x) ** 2 + (s[1] - y) ** 2 + (s[2] - z) ** 2;
          if (d < least) { least = d; near = s; }
        }
      }
      if (!near) break;
      const out = (x - near[0]) * near[3] + (y - near[1]) * near[4] + (z - near[2]) * near[5];
      if (out >= gap) break;
      for (let c = 0; c < 3; c += 1) spots[i + c] += near[3 + c] * (gap - out);
    }
  }
}

/** How tall the head is, chin to crown, near enough. */
function skull(points, of, from) {
  let top = -Infinity;
  for (let i = 1; i < from.length; i += 3) top = Math.max(top, from[i]);
  return top * 0.125;
}

const smooth = (t) => { const x = Math.min(1, Math.max(0, t)); return x * x * (3 - 2 * x); };

/** Lays a print on the top, in a picture of its own: the cloth's is shared by everyone who wears it. */
function printer(dyed, list) {
  const at = Object.fromEntries(list.map((b) => [b.name, b.to]));
  const [arm, elbow] = [at.LeftArm, at.LeftForeArm];
  const span = arm.x * 0.52;
  const high = arm.y - 0.7 * arm.x;
  const tops = dyed.filter((d) => d.dye === 'top').map((d) => ({ ...d, plain: d.material.map, spots: null }));
  return ({ print, printColor, ...look }) => {
    for (const top of tops) {
      if (!print) { top.material.map = top.plain; continue; }
      const { geometry } = top.mesh;
      // A woven cloth repeats: there is nowhere on it for one drawing.
      if (top.tiled) continue;
      const points = cloudOf(top.mesh);
      // Around the body as it is, wider than deep: about the bone of the chest,
      // which is near the back, a dot there came out a third as wide as in front.
      const trunk = { x: 0.01, front: -1, back: 1 };
      for (let i = 0; i < points.length; i += 3) {
        if (Math.abs(points[i]) > arm.x * 0.8 || points[i + 1] > arm.y - 0.1) continue;
        trunk.x = Math.max(trunk.x, Math.abs(points[i]));
        trunk.front = Math.max(trunk.front, points[i + 2]);
        trunk.back = Math.min(trunk.back, points[i + 2]);
      }
      const [middle, deep] = [(trunk.front + trunk.back) / 2, Math.max(0.01, (trunk.front - trunk.back) / 2)];
      const round = (trunk.x + deep) / 2;
      top.spots ||= clothSpots({
        index: geometry.index.array, uv: geometry.attributes.uv.array, around: Math.PI * 2 * round, takes: () => true,
        // The sleeve, or which half of the body: they meet on the shoulder, at its seam.
        sleeve: (a, b, c) => {
          const mid = (k) => (points[a * 3 + k] + points[b * 3 + k] + points[c * 3 + k]) / 3;
          // Wide hips stand out past the shoulder too, but far below the arm.
          const out = Math.abs(mid(0));
          if (out > arm.x * 1.04 && mid(1) > arm.y - 1.2 * out) return 1;
          return mid(1) > arm.y - 0.04 && mid(2) < arm.z ? 2 : 0;
        },
        spot: (i, sleeve) => {
          const [x, y, z] = [points[i * 3], points[i * 3 + 1], points[i * 3 + 2]];
          const front = !sleeve && z > middle ? 1 : 0;
          if (sleeve === 1) {
            // Around the arm where it is, the way around starting again underneath.
            const along = (Math.abs(x) - arm.x) / (elbow.x - arm.x);
            const [cy, cz] = [arm.y + (elbow.y - arm.y) * along, arm.z + (elbow.z - arm.z) * along];
            return [Math.atan2(z - cz, y - cy) * 0.06, Math.abs(x), 0, 0, 0];
          }
          // On top of the shoulders height stops growing, and a stripe measured
          // by it spread into one wide smear: there the cloth is measured along
          // the way it runs, from the chest (or the back) up to the seam.
          const flat = smooth((y - arm.y + 0.05) / 0.07);
          const back = sleeve === 2 || (!front && z < arm.z);
          const turn = Math.atan2(x / trunk.x, (z - middle) / deep) * round;
          const u = back ? (x < 0 ? -1 : 1) * Math.PI * round - x : x;
          const run = Math.max(0, back ? z - arm.z + 0.08 : arm.z + 0.08 - z);
          return [turn + (u - turn) * flat, y + run * flat, x / span, (y - high) / span, front];
        },
      }, SIZE);
      const { canvas, ctx } = canvasOf(top.image);
      const px = ctx.getImageData(0, 0, SIZE, SIZE);
      const dye = new THREE.Color(dyeOf('top', look)).getStyle().match(/\d+/g).map(Number);
      for (let i = 0; i < px.data.length; i += 4) for (let c = 0; c < 3; c += 1) px.data[i + c] = (px.data[i + c] * dye[c]) / 255;
      layPrint(px.data, new Uint8Array(SIZE * SIZE).fill(1), 1, top.spots, print, printColor ? hexToRgb(printColor) : undefined);
      ctx.putImageData(px, 0, 0);
      const map = new THREE.CanvasTexture(canvas);
      map.colorSpace = THREE.SRGBColorSpace;
      map.flipY = false;
      top.material.map = map;
      top.material.color.set('#ffffff');
      top.material.needsUpdate = true;
    }
  };
}
