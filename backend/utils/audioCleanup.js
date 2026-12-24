const Scene = require('../models/Scene');
// Kept as a module object, not destructured, so tests can stand in for it.
const storage = require('../config/cloudinary');
const { dialogueAudio } = require('./dialogue');

// Must match NARRATION_LANGUAGES in sceneController: the keys a scene can store.
const LANGUAGES = ['pt', 'en', 'es', 'fr'];

// Only narration files this app uploaded, named by the sha1 of their content.
const AUDIO_RE = /^https:\/\/res\.cloudinary\.com\/[^/]+\/video\/upload\/(?:v\d+\/)?contar\/audio\/([0-9a-f]{40})\.\w+$/;

/** Map of content hash → url for every narration file a scene's content uses. */
function narrationFiles(content) {
  const narrative = content?.narrative || {};
  const files = new Map();
  for (const url of [
    narrative.audioUrl,
    ...Object.values(narrative.translations || {}).map((entry) => entry?.audioUrl),
    // A line of a dialogue is a narration file too, and can be the very same
    // recording: moving a narration into a line must not delete it.
    ...dialogueAudio(content),
  ]) {
    const hash = AUDIO_RE.exec(String(url || ''))?.[1];
    if (hash) files.set(hash, url);
  }
  return files;
}

/**
 * Deletes the narration files a scene just stopped using, unless another scene
 * still plays them.
 *
 * Files are named by content, so scenes with the same narration — every
 * duplicated scene — share one. The editor used to delete the old file itself
 * whenever a line was re-recorded, without asking: by December 2026 that had
 * silenced 24 scenes. Matching is by hash because the same file can be stored
 * under URLs that differ in their version segment.
 *
 * Call it after the save, so the scene's own old reference no longer counts and
 * a failed save never costs the recording.
 */
async function releaseUnusedAudio(before, after) {
  if (!storage.cloudinaryConfigured) return;
  const kept = narrationFiles(after);
  for (const [hash, url] of narrationFiles(before)) {
    if (kept.has(hash)) continue;
    const pattern = new RegExp(hash);
    const inUse = await Scene.exists({
      $or: [
        { 'content.narrative.audioUrl': pattern },
        ...LANGUAGES.map((lang) => ({ [`content.narrative.translations.${lang}.audioUrl`]: pattern })),
        ...LANGUAGES.map((lang) => ({ [`content.dialogue.line.${lang}.audioUrl`]: pattern })),
      ],
    });
    if (!inUse) await storage.destroyByUrl(url, 'video');
  }
}

module.exports = { releaseUnusedAudio };
