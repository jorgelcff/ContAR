const Character = require('../models/Character');
const Scene = require('../models/Scene');
const { characterIdOf } = require('../utils/modelUrl');

const SOURCES = ['upload', 'avaturn', 'studio', 'valid', 'gallery', 'link'];
const MAX_CHARACTERS = 200;
// A scene has one character, or two in a dialogue (utils/dialogue.js).
const USES_A_MODEL = { $or: [{ 'content.avatar.modelUrl': /^https?:/i }, { 'content.avatar2.modelUrl': /^https?:/i }] };
const modelsOf = (scene) => [scene.content?.avatar?.modelUrl, scene.content?.avatar2?.modelUrl]
  // The default one is a button of its own in the editor.
  .filter((url) => /^https?:/i.test(url || '') && !/\/default_(?:avatar|model)\.glb$/i.test(url));
const webUrl = (value) => (typeof value === 'string' && value.length <= 2000 && /^https?:\/\/[^\s]+$/i.test(value) ? value : '');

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
      id: c.characterId, url: c.url, name: c.name, source: c.source, thumbUrl: c.thumbUrl,
      hidden: c.hidden, usedAt: c.usedAt, scenes: 0, sceneTitle: '', cover: null,
    }]));
    // By id, so a character talking to a copy of itself is one scene, not two.
    const uses = scenes.flatMap((scene) => [...new Map(modelsOf(scene).map((url) => [characterIdOf(url), url]))]
      .map(([id, modelUrl]) => ({ scene, id, modelUrl })));
    for (const { scene, id, modelUrl } of uses) {
      const entry = byId.get(id) || {
        id, url: modelUrl, name: '', source: '', thumbUrl: '', hidden: false, usedAt: scene.updatedAt, scenes: 0, sceneTitle: '', cover: null,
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

// POST /api/characters { url, name, source, thumbUrl } — keep one, or bring a
// removed one back. An empty name or picture never erases the one there is.
async function keepCharacter(req, res) {
  try {
    const url = webUrl(req.body?.url);
    if (!url) return res.status(400).json({ error: 'Invalid model address' });
    const name = typeof req.body.name === 'string' ? req.body.name.trim().slice(0, 80) : '';
    const thumbUrl = webUrl(req.body.thumbUrl);
    const source = SOURCES.includes(req.body.source) ? req.body.source : '';
    const characterId = characterIdOf(url);
    const set = { url, hidden: false, usedAt: new Date(), ...(name && { name }), ...(thumbUrl && { thumbUrl }), ...(source && { source }) };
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

module.exports = { listCharacters, keepCharacter, removeCharacter };
