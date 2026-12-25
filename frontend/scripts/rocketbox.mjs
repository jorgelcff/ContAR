/**
 * Prepares Microsoft Rocketbox characters for ContAR. Run by hand, once, when
 * one is added:
 *
 *   node scripts/rocketbox.mjs <folder with the .mid.glb files>
 *
 * The files come from github.com/ch-bas/rocketbox-threejs (rocketbox-threejs-mid.zip),
 * already compressed. Only names change here: the bones carry 3ds Max's ("Bip01 L
 * Thigh") and the face shapes a numbered form ("AK_25_JawOpen"), and ContAR finds
 * them by the names of Mixamo and of ARKit. Meshes and textures are not touched,
 * and the copyright line inside the file stays.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { ROCKETBOX } from '../src/utils/rocketbox.js';

const BONES = { Pelvis: 'Hips', Spine: 'Spine', Spine1: 'Spine1', Spine2: 'Spine2', Neck: 'Neck', Head: 'Head' };
const LIMBS = { Clavicle: 'Shoulder', UpperArm: 'Arm', Forearm: 'ForeArm', Hand: 'Hand', Thigh: 'UpLeg', Calf: 'Leg', Foot: 'Foot', Toe0: 'ToeBase' };
for (const [short, side] of [['L', 'Left'], ['R', 'Right']]) {
  for (const [theirs, ours] of Object.entries(LIMBS)) BONES[`${short} ${theirs}`] = side + ours;
  ['Thumb', 'Index', 'Middle', 'Ring', 'Pinky'].forEach((finger, i) => {
    ['', '1', '2'].forEach((joint, k) => { BONES[`${short} Finger${i}${joint}`] = `${side}Hand${finger}${k + 1}`; });
  });
}
/** 'AK_25_JawOpen' is ARKit's jawOpen. The sounds ('AA_VI_10_aa') stay: utils/mouthShapes.js knows them. */
const shapeName = (name) => name.replace(/^AK_\d+_(.)/, (_, c) => c.toLowerCase());

for (const [id, source] of Object.entries(ROCKETBOX)) {
  const file = readFileSync(join(process.argv[2], `${source}.mid.glb`));
  const length = file.readUInt32LE(12);
  const json = JSON.parse(file.subarray(20, 20 + length).toString());
  for (const node of json.nodes) node.name = BONES[node.name?.replace(/^Bip01 /, '')] || node.name;
  for (const { extras } of json.meshes) if (extras?.targetNames) extras.targetNames = extras.targetNames.map(shapeName);
  let text = Buffer.from(JSON.stringify(json));
  text = Buffer.concat([text, Buffer.alloc((4 - (text.length % 4)) % 4, ' ')]);
  const rest = file.subarray(20 + length);
  const head = Buffer.from(file.subarray(0, 20));
  head.writeUInt32LE(20 + text.length + rest.length, 8);
  head.writeUInt32LE(text.length, 12);
  writeFileSync(`public/characters/rocketbox/${id}.glb`, Buffer.concat([head, text, rest]));
  console.log(id, source, ((20 + text.length + rest.length) / 1048576).toFixed(2), 'MB');
}
