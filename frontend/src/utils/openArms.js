import * as THREE from 'three';

// Our T-pose avatars rest within a few degrees of level; an A pose is some 40 to 60 below.
const LEVEL = THREE.MathUtils.degToRad(15);
const SIDES = [['left', 'right'], ['right', 'left']];

/**
 * Opens the arms of a character whose file comes with them hanging diagonally
 * (an A pose), so that it rests like the skeletons our movements were made on.
 *
 * A clip is carried over as "how far each bone turned from its rest". The arms
 * of the recording come down from level by about 80°; the same turn applied to
 * arms that already hang by 50° puts them behind the back, palms up. Seen on 12
 * of 12 characters of MakeHuman and Rocketbox, and it happens to any avatar an
 * author uploads in that pose.
 *
 * Only the bones move: each vertex keeps its bind, so the shape is the file's.
 * Call it before anything reads the rest pose. Returns whether it changed something.
 */
export function openArms(model, boneMapper) {
  if (!model || !boneMapper || boneMapper.source === 'vrm') return false;
  // Whoever has already been posed is no longer at rest.
  let posed = false;
  model.traverse((node) => { posed ||= Boolean(node.isBone && node.userData.__restQuat); });
  if (posed) return false;

  model.updateWorldMatrix(true, true);
  const place = (name) => boneMapper.get(name)?.getWorldPosition(new THREE.Vector3());
  const up = new THREE.Vector3(0, 1, 0).applyQuaternion(model.getWorldQuaternion(new THREE.Quaternion()));
  // Each side is measured before any of them moves.
  const outward = SIDES.map(([side, other]) => {
    const [here, there] = [place(`${side}UpperArm`), place(`${other}UpperArm`)];
    if (!here || !there) return null;
    const out = here.sub(there).projectOnPlane(up);
    return out.lengthSq() > 1e-10 ? out.normalize() : null;
  });

  let changed = false;
  SIDES.forEach(([side], i) => {
    if (!outward[i]) return;
    const aim = (name, next) => {
      const [bone, from, to] = [boneMapper.get(name), place(name), place(next)];
      if (!bone?.parent || !to) return;
      const turn = new THREE.Quaternion().setFromUnitVectors(to.sub(from).normalize(), outward[i]);
      const above = bone.parent.getWorldQuaternion(new THREE.Quaternion());
      bone.quaternion.premultiply(above.clone().invert().multiply(turn).multiply(above));
      bone.updateWorldMatrix(false, true);
    };
    const [shoulder, elbow] = [place(`${side}UpperArm`), place(`${side}LowerArm`)];
    if (!shoulder || !elbow || elbow.sub(shoulder).angleTo(outward[i]) < LEVEL) return;
    aim(`${side}UpperArm`, `${side}LowerArm`);
    aim(`${side}LowerArm`, `${side}Hand`);
    changed = true;
  });
  return changed;
}
