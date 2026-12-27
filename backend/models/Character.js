const mongoose = require('mongoose');

/**
 * A character an author kept. The file is wherever `url` says; this is only
 * the entry in "Meus personagens". Characters that appear in the author's
 * scenes are listed without needing one of these.
 */
const CharacterSchema = new mongoose.Schema({
  ownerId:     { type: String, required: true },
  // sha1 of the address without what varies (utils/modelUrl.js), so keeping
  // the same character twice is one entry.
  characterId: { type: String, required: true },
  url:         { type: String, required: true },
  name:        { type: String, default: '' },
  source:      { type: String, enum: ['upload', 'avaturn', 'studio', 'valid', 'gallery', 'link', 'maker', ''], default: '' },
  thumbUrl:    { type: String, default: '' },
  // What was chosen in the maker, as text, so that it can be opened again and
  // changed: the file has only the result. As text because it is the browser's
  // to read (cleanLook), and nothing here ever looks inside.
  look:        { type: String, default: '' },
  // Taken off the list. A mark and not a deletion, or a character still used
  // in a scene would come straight back.
  hidden:      { type: Boolean, default: false },
  createdAt:   { type: Date, default: Date.now },
  usedAt:      { type: Date, default: Date.now },
});
CharacterSchema.index({ ownerId: 1, characterId: 1 }, { unique: true });

module.exports = mongoose.model('Character', CharacterSchema);
