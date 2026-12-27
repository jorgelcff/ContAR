const { v4: uuidv4 } = require('uuid');
const Scene = require('../models/Scene');
const Story = require('../models/Story');
const { mayOpenThroughGroup } = require('../utils/groupStories');
const { releaseUnusedAudio } = require('../utils/audioCleanup');
const sceneEditors = require('../utils/sceneEditors');
const { mouthTrack } = require('../utils/mouthTrack');
const { cleanFace } = require('../utils/face');
const { sanitizeStage } = require('../utils/stageSet');
const { DialogueError, sanitizeDialogue, sanitizeVoices } = require('../utils/dialogue');

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function safeString(val) {
  return typeof val === 'string' ? val : undefined;
}

// The languages the interface itself speaks. Anything else is dropped rather
// than stored: the switcher can only offer what it has labels for, and an
// unbounded key space here is a map of arbitrary strings written straight into
// the document by whoever can save a scene.
const NARRATION_LANGUAGES = ['pt', 'en', 'es', 'fr'];
const MAX_NARRATION_CHARS = 5000;

/**
 * `content` is otherwise handed to mongoose whole, and translations is a Mixed
 * field — which means no schema is checking it. This is the check: known
 * language keys, string values, bounded length.
 */
function sanitizeTranslations(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const out = {};
  for (const key of Object.keys(raw)) {
    const lang = String(key).split('-')[0].toLowerCase();
    if (!NARRATION_LANGUAGES.includes(lang)) continue;
    const entry = raw[key];
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) continue;
    const text = String(entry.text || '').slice(0, MAX_NARRATION_CHARS);
    const audioUrl = String(entry.audioUrl || '').slice(0, 2000);
    // An entry with neither is not a translation, just an empty slot the
    // editor happened to open.
    if (!text.trim() && !audioUrl.trim()) continue;
    const mouth = audioUrl ? mouthTrack(entry.mouth) : '';
    out[lang] = { text, audioUrl, ...(mouth ? { mouth } : {}) };
  }
  return out;
}

// One entry per sentence in a scene's narration — generous, but bounded, so a
// crafted payload can't write an unbounded array into the document (the
// schema types each field, but does not cap the array length).
const MAX_SENTENCE_TIMELINE_ENTRIES = 500;

/**
 * Real per-sentence audio timing from Azure's synthesis (see
 * ttsController.buildSentenceTimeline). Schema-typed, unlike translations,
 * but still worth bounding here rather than trusting mongoose's cast to
 * either succeed perfectly or fail the whole save.
 */
function sanitizeSentenceTimeline(raw) {
  if (!Array.isArray(raw)) return [];
  const out = [];
  for (const entry of raw.slice(0, MAX_SENTENCE_TIMELINE_ENTRIES)) {
    if (!entry || typeof entry !== 'object') continue;
    const start = Number(entry.start);
    const end = Number(entry.end);
    if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) continue;
    out.push({ start, end, text: String(entry.text || '').slice(0, MAX_NARRATION_CHARS) });
  }
  return out;
}

function sanitizeNarrative(content) {
  const narrative =
    content.narrative && typeof content.narrative === 'object' && !Array.isArray(content.narrative)
      ? content.narrative : null;
  if (!narrative) return content;

  const language = String(narrative.language || '').split('-')[0].toLowerCase();
  return {
    ...content,
    narrative: {
      ...narrative,
      language: NARRATION_LANGUAGES.includes(language) ? language : '',
      mouth: narrative.audioUrl ? mouthTrack(narrative.mouth) : '',
      translations: sanitizeTranslations(narrative.translations),
      sentenceTimeline: sanitizeSentenceTimeline(narrative.sentenceTimeline),
    },
  };
}

// POST /api/scene — save or update a scene
async function saveScene(req, res) {
  try {
    const body = req.body || {};
    const rawId = safeString(body.sceneId);
    const id = rawId && UUID_RE.test(rawId) ? rawId : uuidv4();
    const ownerId = req.user?.userId || '';

    const metadata =
      body.metadata && typeof body.metadata === 'object' && !Array.isArray(body.metadata)
        ? body.metadata : {};
    const rawContent =
      body.content && typeof body.content === 'object' && !Array.isArray(body.content)
        ? body.content : {};
    const content = sanitizeNarrative(rawContent);
    // The second character and the lines in turns (utils/dialogue.js). Left
    // out of the document when there are none, so a scene of one narrator is
    // stored exactly as it always was.
    try {
      const { avatar2, dialogue } = sanitizeDialogue(rawContent);
      delete content.avatar3;
      delete content.characters;
      if (avatar2) content.avatar2 = avatar2; else delete content.avatar2;
      if (dialogue.length) content.dialogue = dialogue; else delete content.dialogue;
      if (content.avatar && typeof content.avatar === 'object' && content.avatar.voices !== undefined) {
        content.avatar = { ...content.avatar, voices: sanitizeVoices(content.avatar.voices) };
      }
    } catch (err) {
      if (err instanceof DialogueError) return res.status(400).json({ error: err.message, code: err.code });
      throw err;
    }
    if (content.avatar?.face !== undefined) content.avatar = { ...content.avatar, face: cleanFace(content.avatar.face) };
    const { place, props, shot } = sanitizeStage(rawContent);
    if (place) content.place = place; else delete content.place;
    if (props.length) content.props = props; else delete content.props;
    if (shot) content.shot = shot; else delete content.shot;

    // Refuse to write over someone else's scene. The upsert used to match on
    // sceneId alone *and* set ownerId to the caller, so anyone posting a
    // sceneId they had seen took the scene over outright: it vanished from the
    // owner's list and appeared in theirs. Scene ids are not secret — they sit
    // in the public /scene/:id link — so sharing a scene handed it away.
    //
    // An empty ownerId means the scene predates accounts and is unowned, so it
    // stays claimable.
    const existing = await Scene.findOne({ sceneId: id })
      .select('ownerId updatedAt content.narrative.audioUrl content.narrative.translations content.dialogue').lean();
    if (existing && existing.ownerId && existing.ownerId !== ownerId) {
      return res.status(403).json({ error: 'This scene belongs to another account' });
    }

    // Another open editor took the scene over (utils/sceneEditors.js). Its
    // copy is the one being worked on; this one would write an older state
    // over it.
    if (sceneEditors.heldElsewhere(ownerId, id, safeString(body.editorId))) {
      return res.status(409).json({ error: 'This scene is being edited elsewhere', code: 'editingElsewhere' });
    }

    // Optimistic concurrency. Saving is a 5-second autosave, so two tabs open on
    // the same scene otherwise take turns overwriting each other with whatever
    // each last had in memory, and the loser never finds out. Clients that send
    // the updatedAt they started from get told instead; ones that don't keep the
    // old last-write-wins behaviour.
    const baseUpdatedAt = body.baseUpdatedAt ? new Date(body.baseUpdatedAt) : null;
    if (
      existing && baseUpdatedAt && !Number.isNaN(baseUpdatedAt.getTime())
      && existing.updatedAt && existing.updatedAt.getTime() > baseUpdatedAt.getTime()
    ) {
      return res.status(409).json({
        error: 'This scene was changed somewhere else',
        updatedAt: existing.updatedAt,
      });
    }

    const scene = await Scene.findOneAndUpdate(
      { sceneId: id },
      { sceneId: id, ownerId, metadata, content, updatedAt: new Date() },
      { upsert: true, returnDocument: 'after', setDefaultsOnInsert: true }
    );

    // The client needs this to base its next save on.
    res.json({ sceneId: scene.sceneId, updatedAt: scene.updatedAt });

    // Already answered: a file left behind is harmless, an author waiting on
    // storage housekeeping is not.
    if (existing) {
      releaseUnusedAudio(existing.content, content)
        .catch((err) => console.error('Narration cleanup failed:', err?.message || err));
    }
  } catch (err) {
    console.error('saveScene error:', err);
    res.status(500).json({ error: 'Failed to save scene' });
  }
}

// GET /api/scene — list scenes owned by the authenticated user
async function listScenes(req, res) {
  try {
    const ownerId = req.user?.userId || '';
    const scenes = await Scene.find({ ownerId })
      .select('sceneId metadata content.avatar.modelUrl content.avatar.posePreset thumbnailAt createdAt updatedAt')
      .sort({ updatedAt: -1 })
      .limit(50);

    res.json({
      scenes: scenes.map((s) => ({
        sceneId: s.sceneId,
        metadata: s.metadata,
        avatarUrl: s.content?.avatar?.modelUrl || '',
        posePreset: s.content?.avatar?.posePreset || 'idle',
        thumbnailAt: s.thumbnailAt || null,
        updatedAt: s.updatedAt,
        createdAt: s.createdAt,
      })),
    });
  } catch (err) {
    console.error('listScenes error:', err);
    res.status(500).json({ error: 'Failed to list scenes' });
  }
}

/**
 * Who may read a scene: its owner, or anyone once its owner publishes a story
 * that uses it. The id alone used to be enough, so a draft was readable by
 * whoever had ever seen its address.
 *
 * The story has to belong to the scene's own owner. Any account can save a
 * story listing any scene id, so accepting just any public story would let a
 * stranger open a draft by publishing a story around it.
 *
 * And a mediator, while the story is assigned in a group they share with its
 * author.
 */
async function canReadScene(scene, userId) {
  if (!scene.ownerId) return false;
  if (userId && userId === scene.ownerId) return true;
  const stories = await Story.find({ ownerId: scene.ownerId, 'scenes.sceneId': scene.sceneId }).select('storyId isPublic').lean();
  if (stories.some((s) => s.isPublic)) return true;
  return mayOpenThroughGroup(userId, scene.ownerId, stories.map((s) => s.storyId));
}

// GET /api/scene/:id — the owner's, or part of a story they have published
async function getScene(req, res) {
  try {
    const id = safeString(req.params.id);
    if (!id || !UUID_RE.test(id)) {
      return res.status(400).json({ error: 'Invalid scene ID' });
    }

    const scene = await Scene.findOne({ sceneId: id });
    // The same answer for a private scene as for none, as with stories: a
    // stranger must not learn from it that the draft exists.
    if (!scene || !(await canReadScene(scene, req.user?.userId))) {
      return res.status(404).json({ error: 'Scene not found' });
    }
    res.json(scene);
  } catch (err) {
    console.error('getScene error:', err);
    res.status(500).json({ error: 'Failed to load scene' });
  }
}

// About 60 KB of picture once decoded; the editor sends 480x300, around 10 KB.
const MAX_THUMBNAIL_CHARS = 80000;
const THUMBNAIL_RE = /^data:(image\/(?:webp|jpeg));base64,([A-Za-z0-9+/]+={0,2})$/;

// PUT /api/scene/:id/thumbnail — the cover for the lists (owner only).
// Deliberately leaves updatedAt alone: it is not an edit, and touching it would
// reorder the list and trip the editor's own conflict check.
async function setThumbnail(req, res) {
  try {
    const id = safeString(req.params.id);
    const ownerId = req.user?.userId || '';
    if (!id || !UUID_RE.test(id)) return res.status(400).json({ error: 'Invalid scene ID' });
    const image = safeString(req.body?.image);
    if (!image || image.length > MAX_THUMBNAIL_CHARS || !THUMBNAIL_RE.test(image)) {
      return res.status(400).json({ error: 'Invalid thumbnail' });
    }
    const thumbnailAt = new Date();
    const result = await Scene.updateOne({ sceneId: id, ownerId }, { $set: { thumbnail: image, thumbnailAt } });
    if (!result.matchedCount) return res.status(404).json({ error: 'Scene not found or not yours' });
    return res.json({ thumbnailAt });
  } catch (err) {
    console.error('setThumbnail error:', err);
    return res.status(500).json({ error: 'Failed to save thumbnail' });
  }
}

// GET /api/scene/:id/thumbnail — as an image, so the browser caches it and only
// fetches the covers that scroll into view. Open to whoever has the id, unlike
// the scene: an <img> cannot send the owner's token, and the lists need these.
async function getThumbnail(req, res) {
  try {
    const id = safeString(req.params.id);
    if (!id || !UUID_RE.test(id)) return res.status(400).json({ error: 'Invalid scene ID' });
    const scene = await Scene.findOne({ sceneId: id }).select('+thumbnail').lean();
    const match = THUMBNAIL_RE.exec(scene?.thumbnail || '');
    if (!match) return res.status(404).json({ error: 'No thumbnail' });
    res.set({
      'Content-Type': match[1],
      'X-Content-Type-Options': 'nosniff',
      // The address carries ?v=<thumbnailAt>, so a new picture is a new address.
      'Cache-Control': 'public, max-age=31536000, immutable',
      // The site and the API can live on different origins.
      'Cross-Origin-Resource-Policy': 'cross-origin',
    });
    return res.send(Buffer.from(match[2], 'base64'));
  } catch (err) {
    console.error('getThumbnail error:', err);
    return res.status(500).json({ error: 'Failed to load thumbnail' });
  }
}

// POST /api/scene/:id/editing — claim or renew the scene for one open editor
// ({ editorId, takeOver }), or with { release: true } give it up. Answers
// { holder } — whether this editor holds it now. A scene not saved yet can be
// claimed too: the editor names new scenes before their first save.
async function claimEditing(req, res) {
  try {
    const id = safeString(req.params.id);
    const ownerId = req.user?.userId || '';
    const editorId = safeString(req.body?.editorId);
    if (!id || !UUID_RE.test(id)) return res.status(400).json({ error: 'Invalid scene ID' });
    if (!editorId || editorId.length > 64) return res.status(400).json({ error: 'Invalid editor ID' });

    const existing = await Scene.findOne({ sceneId: id }).select('ownerId').lean();
    if (existing && existing.ownerId && existing.ownerId !== ownerId) {
      return res.status(404).json({ error: 'Scene not found' });
    }
    if (req.body?.release === true) {
      sceneEditors.release(ownerId, id, editorId);
      return res.json({ holder: false });
    }
    const holder = sceneEditors.claim(ownerId, id, editorId, { takeOver: req.body?.takeOver === true });
    res.json({ holder });
  } catch (err) {
    console.error('claimEditing error:', err);
    res.status(500).json({ error: 'Failed to claim the scene' });
  }
}

// DELETE /api/scene/:id — delete a scene (owner only)
async function deleteScene(req, res) {
  try {
    const id      = safeString(req.params.id);
    const ownerId = req.user?.userId || '';
    if (!id || !UUID_RE.test(id)) return res.status(400).json({ error: 'Invalid scene ID' });

    const result = await Scene.deleteOne({ sceneId: id, ownerId });
    if (result.deletedCount === 0) return res.status(404).json({ error: 'Scene not found or not yours' });
    res.json({ deleted: true });
  } catch (err) {
    console.error('deleteScene error:', err);
    res.status(500).json({ error: 'Failed to delete scene' });
  }
}

module.exports = {
  NARRATION_LANGUAGES, saveScene, listScenes, getScene, setThumbnail, getThumbnail, deleteScene,
  claimEditing };
