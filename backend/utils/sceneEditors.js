// Which open editor holds each scene, so that only one place edits it at a
// time. Two tabs autosaving the same scene used to take turns refusing each
// other with conflicts (see the 409 in saveScene); now the second sees that the
// scene is open elsewhere and can take it over, and the first stops.
//
// Kept in memory, not in the database: a claim lives for seconds and is
// renewed while the editor is open, so losing them all on a restart only means
// the next renewal claims again. That holds because production runs a single
// backend process; with several, this would have to move to shared storage.
//
// A claim expires instead of waiting to be released: a phone that closes a tab
// often sends nothing, and a hard lock would leave the scene stuck.

const CLAIM_MS = 30_000;
const holders = new Map(); // `${ownerId}:${sceneId}` -> { editorId, until }

const keyOf = (ownerId, sceneId) => `${ownerId}:${sceneId}`;

function current(ownerId, sceneId, now = Date.now()) {
  const key = keyOf(ownerId, sceneId);
  const holder = holders.get(key);
  if (holder && holder.until <= now) {
    holders.delete(key);
    return null;
  }
  return holder || null;
}

/** Claims or renews the scene for editorId. Answers whether it now holds it. */
function claim(ownerId, sceneId, editorId, { takeOver = false, now = Date.now() } = {}) {
  const holder = current(ownerId, sceneId, now);
  if (holder && holder.editorId !== editorId && !takeOver) return false;
  holders.set(keyOf(ownerId, sceneId), { editorId, until: now + CLAIM_MS });
  return true;
}

function release(ownerId, sceneId, editorId) {
  const holder = current(ownerId, sceneId);
  if (holder && holder.editorId === editorId) holders.delete(keyOf(ownerId, sceneId));
}

/** True when another editor holds the scene. A save without an editorId is never refused. */
function heldElsewhere(ownerId, sceneId, editorId, now = Date.now()) {
  if (!editorId) return false;
  const holder = current(ownerId, sceneId, now);
  return Boolean(holder && holder.editorId !== editorId);
}

function clearAll() { holders.clear(); }

module.exports = { CLAIM_MS, claim, release, heldElsewhere, clearAll };
