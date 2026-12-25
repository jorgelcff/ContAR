/* Pose + animation presets, extracted from SceneCanvas so both the editor
 * 3D view and the AR scenes apply identical poses/animations to avatars.
 * These are pure functions over a THREE model + BoneMapper — no React. */
import * as THREE from 'three';
import { isSpeakerPreset } from './speakerStyles';
import { applySpeakerPose, applyStaticPose, beatOf, isStaticPose } from './staticPoses';

/**
 * Presets played from an animation clip. Everything else is posed from code
 * (static poses) or driven procedurally (the presenter styles), and needs no
 * clip at all — which is what lets a story download only the clips it uses.
 */
export const ANIMATED_PRESETS = [
  "idle", "walk", "walk_circle", "slow_run", "run", "dance",
  "dance_samba", "agree", "disagree", "sneak",
];

export function applyPosePreset(
  model,
  animationController,
  idleClip,
  avatarClips,
  posePreset,
  boneMapper = null,
  externalClips = {},
) {
  const raw = String(posePreset || "idle");
  animationController?.easeFromCurrentPose?.();

  // Direct selection of an animation embedded in the model: "clip:<exact name>".
  // Names are matched case-sensitively (they can contain dots/parens, e.g.
  // "IdleV4.2(maya_head)"), bypassing the keyword heuristic below.
  if (raw.startsWith("clip:")) {
    const ref = raw.slice(5).trim();
    if (animationController) {
      animationController.setProceduralMode("default");
      animationController.stopAll();
    }
    ensureRestPoseSnapshot(model);
    resetToRestPose(model);
    const clips = Array.isArray(avatarClips) ? avatarClips : [];
    // "clip:<index>" (preferred — unambiguous even with duplicate clip names)
    // or "clip:<name>" (legacy/saved scenes). avatarClips lists the model's
    // embedded clips first, so the index lines up with the panel's list.
    const clip = /^\d+$/.test(ref)
      ? clips[Number(ref)] || null
      : clips.find((c) => String(c?.name || "").trim() === ref) || null;
    if (animationController && clip) {
      // Play the model's native clip as-authored (no Mixamo retargeting), so
      // partial clips (hand/eye poses) don't get their tracks misrouted onto
      // the spine/hips and tip the character over.
      animationController.play(clip, 0.35, { retarget: false });
    } else if (animationController) {
      // Clip not found (e.g. avatar changed) — fall back to idle, never T-pose.
      const fallbackIdle = externalClips.idle || idleClip;
      if (fallbackIdle) animationController.play(fallbackIdle, 0.35);
    }
    model.updateMatrixWorld(true);
    return;
  }

  const normalized = raw.toLowerCase();

  if (animationController) {
    // The presenter variants all drive the same procedural gestures; the
    // controller reads the style off the preset name.
    animationController.setProceduralMode(
      isSpeakerPreset(normalized) ? normalized : "default",
    );
    animationController.stopAll();
  }

  ensureRestPoseSnapshot(model);
  resetToRestPose(model);

  // Presenter presets are deliberately absent: they are a procedural
  // animation, not a clip.
  //
  // They used to be in here, and the consequence was the bug. pickAnimationClip
  // falls back to idle so nothing ever shows a T-pose, so a clip was always
  // found, the function returned early, and applySpeakerPose — the whole
  // "arms down, held a little away from the body" stance — never ran at all.
  // Worse, the gesture layer writes bone.quaternion outright rather than
  // blending, so it overwrote the clip every frame using a rotation snapshotted
  // on the first one. That first frame lands mid-crossfade out of the bind
  // pose, which is a T-pose: the arms were pinned wide open for as long as the
  // preset was selected, wobbling slightly. Hence "it looks like it is about to
  // take off".
  if (ANIMATED_PRESETS.includes(normalized)) {
    if (animationController) {
      const clip = pickAnimationClip(normalized, idleClip, avatarClips, externalClips);
      if (clip) {
        animationController.play(clip, 0.35);
        model.updateMatrixWorld(true);
        return;
      }
    }

    model.updateMatrixWorld(true);
    return;
  }

  poseFromCode(model, animationController, boneMapper, normalized);

  model.updateMatrixWorld(true);
}

const KEYWORDS_BY_PRESET = {
  idle:        [/idle/, /stand/],
  walk:        [/^walk$/],
  walk_circle: [/walk.?circle/, /circle.?walk/],
  slow_run:    [/slow.?run/, /slow.?jog/],
  run:         [/^run$/],
  dance:       [/dance/],
  dance_samba: [/samba/],
  speaker:     [/speak/, /talk/, /narrat/, /present/, /explain/, /lecture/],
  // Not /agree/: that also matches "disagree", so whichever of the two clips
  // happened to load first answered for both presets.
  agree:       [/(^|[^a-z])agree/, /\bnod\b/],
  disagree:    [/disagree/, /head.?shake/, /shake.?head/],
  sneak:       [/sneak/, /tiptoe/],
};

// A preset with no dedicated clip degrades to the next closest gait rather
// than jumping straight to idle — "Run" with no run clip looks like jogging
// (slow_run) or at worst walking, never like standing still.
export const ANIMATION_FALLBACK_CHAIN = {
  run: ['slow_run', 'walk'],
  slow_run: ['walk'],
  walk_circle: ['walk'],
};

function findClipForPreset(preset, avatarClips, externalClips) {
  const patterns = KEYWORDS_BY_PRESET[preset] || [];

  // 0. A clip named exactly for this preset beats any keyword match. The
  // manifest's clips are renamed to their preset and appended to avatarClips,
  // so without this the loose patterns below ran first over *every* loaded
  // clip — "dance" could answer with dance_samba, and "agree" with disagree —
  // and which one won depended on which file finished downloading first.
  const exact =
    avatarClips.find((clip) => String(clip?.name || "").toLowerCase() === preset) ||
    externalClips[preset];
  if (exact) return exact;

  // 1. Avatar's own embedded clips (highest priority — rig-matched)
  const fromAvatar = avatarClips.find((clip) => {
    const name = String(clip?.name || "").toLowerCase();
    return patterns.some((re) => re.test(name));
  });
  if (fromAvatar) return fromAvatar;

  // 2. External manifest clip for this exact preset
  if (externalClips[preset]) return externalClips[preset];

  // 3. Any external clip whose name matches the preset keywords
  for (const [, clip] of Object.entries(externalClips)) {
    const name = String(clip?.name || "").toLowerCase();
    if (patterns.some((re) => re.test(name))) return clip;
  }

  return null;
}

export function pickAnimationClip(preset, idleClip, avatarClips = [], externalClips = {}) {
  const clips = Array.isArray(avatarClips) ? avatarClips : [];

  for (const name of [preset, ...(ANIMATION_FALLBACK_CHAIN[preset] || [])]) {
    const found = findClipForPreset(name, clips, externalClips);
    if (found) return found;
  }

  // Last resort: idle (external or legacy) so we never show a T-pose
  const fallbackIdle = externalClips.idle || idleClip;
  if (fallbackIdle) return fallbackIdle;

  return null;
}

export function captureRestPoseSnapshot(model) {
  model.updateMatrixWorld(true);
  model.traverse((node) => {
    if (!node?.isBone) return;
    node.userData.__restQuat = node.quaternion.clone();
    node.userData.__restWorldQuat = new THREE.Quaternion();
    node.getWorldQuaternion(node.userData.__restWorldQuat);
  });
}

function ensureRestPoseSnapshot(model) {
  model.updateMatrixWorld(true);
  model.traverse((node) => {
    if (!node?.isBone) return;
    if (!node.userData.__restQuat) {
      node.userData.__restQuat = node.quaternion.clone();
      node.userData.__restWorldQuat = new THREE.Quaternion();
      node.getWorldQuaternion(node.userData.__restWorldQuat);
    }
  });
}

function resetToRestPose(model) {
  model.traverse((node) => {
    if (!node?.isBone || !node.userData.__restQuat) return;
    node.quaternion.copy(node.userData.__restQuat);
  });
}


/**
 * A pose made in code, and what keeps it alive: the two ends of its movement,
 * between which the controller goes back and forth. A wave used to be a hand in
 * the air that never waved, and fourteen poses stood as still as a photograph.
 */
function poseFromCode(model, controller, boneMapper, preset) {
  if (isSpeakerPreset(preset)) { applySpeakerPose(model, boneMapper); return; }
  if (!isStaticPose(preset)) return;
  const beat = beatOf(preset);
  const at = (k) => {
    resetToRestPose(model);
    model.updateMatrixWorld(true);
    applyStaticPose(model, boneMapper, preset, k);
    const turns = new Map();
    model.traverse((node) => { if (node.isBone) turns.set(node, node.quaternion.clone()); });
    return turns;
  };
  const from = at(beat ? beat.from : 0);
  const to = beat ? at(beat.to) : from;
  for (const [bone, a] of from) bone.quaternion.copy(a).slerp(to.get(bone), beat?.rest ?? 0);
  // The T-pose is for checking a skeleton, not for a story.
  if (preset !== 't_pose') controller?.setLiving?.({ from, to, beat });
}
