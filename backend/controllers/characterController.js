const Character = require('../models/Character');
const Scene = require('../models/Scene');
const Story = require('../models/Story');
const { characterIdOf } = require('../utils/modelUrl');

const SOURCES = ['upload', 'avaturn', 'studio', 'valid', 'gallery', 'link', 'maker'];
const MAX_LOOK = 4000;
const MAX_CHARACTERS = 200;
// A scene has one character, or two in a dialogue (utils/dialogue.js).
const USES_A_MODEL = { $or: [{ 'content.avatar.modelUrl': /^https?:/i }, { 'content.avatar2.modelUrl': /^https?:/i }] };
const modelsOf = (scene) => [scene.content?.avatar?.modelUrl, scene.content?.avatar2?.modelUrl]
  // The default one is a button of its own in the editor.
  .filter((url) => /^https?:/i.test(url || '') && !/\/default_(?:avatar|model)\.glb$/i.test(url));
const webUrl = (value) => (typeof value === 'string' && value.length <= 2000 && /^https?:\/\/[^\s]+$/i.test(value) ? value : '');

const lookText = (look) => {
  if (!look || typeof look !== 'object' || Array.isArray(look)) return '';
  const text = JSON.stringify(look);
  return text.length <= MAX_LOOK ? text : '';
};
const readLook = (text) => { try { return text ? JSON.parse(text) : null; } catch { return null; } };

// GET /api/characters — what the caller kept, plus what their scenes use. The
// second part is worked out from the scenes each time, so it needed no
// migration and stories made before this existed are already in it.
async function listCharacters(req, res) {
  try {
    const ownerId = req.user.userId;
    const [kept, scenes] = await Promise.all([
      Character.find({ ownerId }).lean(),
      Scene.find({ ownerId, ...USES_A_MODEL })
        .select('sceneId metadata.title content.avatar.modelUrl content.avatar2.modelUrl thumbnailAt updatedAt')
        .sort({ updatedAt: -1 }).limit(1000).lean(),
    ]);

    const byId = new Map(kept.map((c) => [c.characterId, {
      id: c.characterId, url: c.url, name: c.name, source: c.source, thumbUrl: c.thumbUrl, look: readLook(c.look),
      hidden: c.hidden, usedAt: c.usedAt, scenes: 0, sceneTitle: '', cover: null,
    }]));
    // By id, so a character talking to a copy of itself is one scene, not two.
    const uses = scenes.flatMap((scene) => [...new Map(modelsOf(scene).map((url) => [characterIdOf(url), url]))]
      .map(([id, modelUrl]) => ({ scene, id, modelUrl })));
    for (const { scene, id, modelUrl } of uses) {
      const entry = byId.get(id) || {
        id, url: modelUrl, name: '', source: '', thumbUrl: '', look: null, hidden: false, usedAt: scene.updatedAt, scenes: 0, sceneTitle: '', cover: null,
      };
      // Newest first, so the first scene with a photo gives the latest one.
      if (!entry.scenes) entry.sceneTitle = scene.metadata?.title || '';
      if (!entry.cover && scene.thumbnailAt) entry.cover = { sceneId: scene.sceneId, thumbnailAt: scene.thumbnailAt };
      if (scene.updatedAt > entry.usedAt) entry.usedAt = scene.updatedAt;
      entry.scenes += 1;
      byId.set(id, entry);
    }

    const characters = [...byId.values()]
      .filter((c) => !c.hidden)
      .sort((a, b) => b.usedAt - a.usedAt)
      .slice(0, MAX_CHARACTERS)
      .map(({ hidden: _hidden, ...c }) => c);
    res.json({ characters });
  } catch (err) {
    console.error('listCharacters error:', err);
    res.status(500).json({ error: 'Failed to list characters' });
  }
}

// POST /api/characters { url, name, source, thumbUrl, look } — keep one, or
// bring a removed one back. What comes empty never erases what there is.
async function keepCharacter(req, res) {
  try {
    const url = webUrl(req.body?.url);
    if (!url) return res.status(400).json({ error: 'Invalid model address' });
    const name = typeof req.body.name === 'string' ? req.body.name.trim().slice(0, 80) : '';
    const thumbUrl = webUrl(req.body.thumbUrl);
    const source = SOURCES.includes(req.body.source) ? req.body.source : '';
    const look = lookText(req.body.look);
    const characterId = characterIdOf(url);
    const set = { url, hidden: false, usedAt: new Date(), ...(name && { name }), ...(thumbUrl && { thumbUrl }), ...(source && { source }), ...(look && { look }) };
    const save = () => Character.updateOne(
      { ownerId: req.user.userId, characterId },
      { $set: set },
      { upsert: true, setDefaultsOnInsert: true, runValidators: true },
    );
    // Two tabs keeping the same one at once: the loser of the insert updates.
    await save().catch((err) => { if (err?.code !== 11000) throw err; return save(); });
    return res.json({ id: characterId, url });
  } catch (err) {
    console.error('keepCharacter error:', err);
    return res.status(500).json({ error: 'Failed to keep the character' });
  }
}

// DELETE /api/characters/:id — off the list. The file stays, because scenes,
// and other accounts, may be using the same one.
async function removeCharacter(req, res) {
  try {
    const characterId = String(req.params.id || '');
    if (!/^[0-9a-f]{40}$/.test(characterId)) return res.status(400).json({ error: 'Invalid character ID' });
    const ownerId = req.user.userId;
    const { matchedCount } = await Character.updateOne({ ownerId, characterId }, { $set: { hidden: true } });
    if (!matchedCount) {
      // Known only from a scene: it needs an entry to carry the mark.
      const scenes = await Scene.find({ ownerId, ...USES_A_MODEL }).select('content.avatar.modelUrl content.avatar2.modelUrl').lean();
      const url = scenes.flatMap(modelsOf).find((model) => characterIdOf(model) === characterId);
      if (!url) return res.status(404).json({ error: 'Character not found' });
      await Character.updateOne(
        { ownerId, characterId },
        { $set: { url, hidden: true } },
        { upsert: true, setDefaultsOnInsert: true },
      );
    }
    return res.json({ removed: true });
  } catch (err) {
    console.error('removeCharacter error:', err);
    return res.status(500).json({ error: 'Failed to remove the character' });
  }
}

// POST /api/characters/:id/replace { url, storyId, exceptScene } — the same
// character, changed: `url` is its new file, already kept. The old one leaves
// the list, and the other scenes of this one story take the new one, or the
// author would have to open each. Other stories stay as they were watched.
// The open scene is left to the editor, which saves it by itself.
async function replaceCharacter(req, res) {
  try {
    const ownerId = req.user.userId;
    const characterId = String(req.params.id || '');
    const url = webUrl(req.body?.url);
    if (!/^[0-9a-f]{40}$/.test(characterId) || !url) return res.status(400).json({ error: 'Invalid character or address' });
    const newId = characterIdOf(url);
    // Only between two of the caller's own: an address from elsewhere cannot be put into scenes this way.
    const known = await Character.countDocuments({ ownerId, characterId: { $in: [characterId, newId] } });
    if (newId === characterId || known !== 2) return res.status(404).json({ error: 'Character not found' });

    let changed = 0;
    const { storyId, exceptScene } = req.body;
    const story = typeof storyId === 'string' && storyId ? await Story.findOne({ storyId, ownerId }).select('scenes.sceneId').lean() : null;
    if (story) {
      const ids = story.scenes.map((s) => s.sceneId).filter((id) => id !== exceptScene);
      const scenes = await Scene.find({ ownerId, sceneId: { $in: ids } }).select('sceneId content.avatar.modelUrl content.avatar2.modelUrl').lean();
      for (const scene of scenes) {
        const set = {};
        for (const key of ['avatar', 'avatar2']) {
          const model = scene.content?.[key]?.modelUrl;
          if (model && characterIdOf(model) === characterId) set[`content.${key}.modelUrl`] = url;
        }
        if (!Object.keys(set).length) continue;
        await Scene.updateOne({ ownerId, sceneId: scene.sceneId }, { $set: { ...set, updatedAt: new Date() } });
        changed += 1;
      }
    }
    // Last, so that a failure before it can simply be tried again.
    await Character.updateOne({ ownerId, characterId }, { $set: { hidden: true } });
    return res.json({ scenes: changed });
  } catch (err) {
    console.error('replaceCharacter error:', err);
    return res.status(500).json({ error: 'Failed to change the character' });
  }
}

module.exports = { listCharacters, keepCharacter, removeCharacter, replaceCharacter };
