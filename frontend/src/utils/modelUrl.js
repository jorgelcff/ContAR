/**
 * One address per model file.
 *
 * Caches go by address: the same character under two addresses is downloaded
 * twice, by the author and by everyone who watches. Until December 2026 every
 * pick from a gallery got a `_t=<now>` glued on, so a story that used one
 * character in two scenes made the visitor fetch it twice (measured with a
 * 1.9 MB model: one request for a repeated address, one more per `_t`).
 *
 * backend/utils/modelUrl.js groups an author's characters by the same rules.
 */

// VALID never changes under us, so it is pinned to a commit. jsDelivr serves a
// commit as immutable for a year, against a week for the branch (checked on
// 2026-12-24), and everyone who uses a character shares that one address.
export const VALID_BASE = 'https://cdn.jsdelivr.net/gh/c-frame/valid-avatars-glb@c4719df7a2b60a96cc7f56d67e247674b68c4ea7';
const VALID_ANY_VERSION = /^https:\/\/cdn\.jsdelivr\.net\/gh\/c-frame\/valid-avatars-glb(?:@[^/]+)?(?=\/)/i;

/** Avaturn may hand back the same address after an edit, so its `_t` stays. */
export function isAvaturnUrl(url) {
  try {
    return /(^|\.)avaturn\.(dev|me)$/i.test(new URL(url).hostname);
  } catch {
    return false;
  }
}

/** The address everything should use for this model. Safe on scenes already saved. */
export function canonicalModelUrl(url) {
  if (typeof url !== 'string') return '';
  const value = url.trim();
  if (!/^https?:\/\//i.test(value)) return value;
  const pinned = value.replace(VALID_ANY_VERSION, VALID_BASE);
  if (isAvaturnUrl(pinned)) return pinned;
  // By text, not through URLSearchParams: a signed address must come out byte
  // for byte as it went in.
  return pinned.replace(/([?&])_t=\d+(&|(?=#)|$)/, (_all, before, after) => (after === '&' ? before : ''));
}

/** Name and picture of a VALID character, which its address already tells. */
export function validCharacter(url) {
  const [, name] = /\/valid-avatars-glb(?:@[^/]+)?\/avatars\/[^/]+\/([^/?#]+)\.glb/.exec(String(url || '')) || [];
  return name ? { name: name.replace(/^X_/, '').replaceAll('_', ' '), thumbUrl: `${VALID_BASE}/images/${name}.jpg` } : null;
}

/** A scene as the API sent it, with its models under the one address. */
export function withCanonicalModel(scene) {
  let content = scene?.content;
  for (const key of ['avatar', 'avatar2']) {
    const url = content?.[key]?.modelUrl;
    const canonical = canonicalModelUrl(url);
    if (url && canonical !== url) content = { ...content, [key]: { ...content[key], modelUrl: canonical } };
  }
  return content === scene?.content ? scene : { ...scene, content };
}
