/** Which bones open the mouth of a character whose face has no shapes for it. */

const JAW_BONE_PATTERNS = [
  /jaw/i,
  /lower.?jaw/i,
  /jaw.?bone/i,
  /jaw.?joint/i,
  /jaw.?jnt/i,
  /mandible/i,
  /chin.?joint/i,
  /chin/i,
  /mixamorigjaw/i,
  /cc_base_jawroot/i,
  /head_jaw/i,
  /^__synthetic_jaw$/,
];

export function resolveJawBones(model, manualJawBoneName, boneMapper = null) {
  if (!model) return [];

  const selected = String(manualJawBoneName || "")
    .trim()
    .toLowerCase();

  // BoneMapper provides an exact jaw bone — use it unless the user overrides manually
  if (!selected && boneMapper?.has("jaw")) {
    const jaw = boneMapper.get("jaw");
    jaw.userData.__jawRestQuat = jaw.quaternion.clone();
    return [jaw];
  }

  const jawBones = [];
  model.traverse((node) => {
    if (!node?.isBone) return;
    const boneName = String(node.name || "").trim();
    if (!boneName) return;

    const normalized = boneName.toLowerCase();
    const matchesManual = selected && normalized === selected;
    const matchesAuto = JAW_BONE_PATTERNS.some((pattern) =>
      pattern.test(boneName),
    );
    if (!matchesManual && (!matchesAuto || selected)) {
      return;
    }

    node.userData.__jawRestQuat = node.quaternion.clone();
    jawBones.push(node);
  });

  if (jawBones.length === 0 && !selected) {
    const pseudo = [];
    model.traverse((node) => {
      if (!node?.isBone) return;
      const name = String(node.name || "")
        .trim()
        .toLowerCase();
      if (name === "head" || name === "neck") {
        node.userData.__jawRestQuat = node.quaternion.clone();
        pseudo.push(node);
      }
    });

    // Keep Head first so the primary marker and motion anchor stay consistent.
    pseudo.sort((a, b) => {
      const an = String(a.name || "").toLowerCase();
      const bn = String(b.name || "").toLowerCase();
      if (an === "head") return -1;
      if (bn === "head") return 1;
      return an.localeCompare(bn);
    });

    return pseudo;
  }

  return jawBones;
}

export function isPseudoJawRig(jawBones) {
  if (!Array.isArray(jawBones) || !jawBones.length) return false;
  return jawBones.every((bone) => {
    const name = String(bone?.name || "").toLowerCase();
    return name === "head" || name === "neck";
  });
}

// `show` keeps the orange sphere itself out of the viewer and AR — it is a
// rigging aid, and was rendering on every avatar's face everywhere. The
// detection still runs regardless, because the rig report reads markerInfoRef
// to say where the mouth was found.
export function updateMouthDebugMarker(
  marker,
  jawBones,
  morphs,
  markerInfoRef,
  pseudoJawRig,
  show,
) {
  if (!marker) return;

  if (jawBones.length > 0) {
    jawBones[0].getWorldPosition(marker.position);
    marker.visible = show;
    markerInfoRef.current = {
      source: pseudoJawRig ? "pseudo-jaw" : "jaw-bone",
      name: String(jawBones[0].name || ""),
    };
    return;
  }

  if (morphs.length > 0) {
    morphs[0].mesh.getWorldPosition(marker.position);
    marker.position.y -= 0.03;
    marker.visible = show;
    markerInfoRef.current = {
      source: "mouth-morph-mesh",
      name: String(morphs[0].mesh?.name || ""),
    };
    return;
  }

  marker.visible = false;
  markerInfoRef.current = { source: "none", name: "" };
}
