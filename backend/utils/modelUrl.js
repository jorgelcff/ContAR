const crypto = require('crypto');

/**
 * What a model address is grouped by. The same file has been saved under
 * several: with a `_t=<now>` from the old gallery code, from VALID's branch or
 * from a commit of it, and under different version segments in Cloudinary.
 *
 * Only for comparing. What is stored and served is the address itself.
 * frontend/src/utils/modelUrl.js cleans addresses by the same rules.
 */
function modelKey(url) {
  return String(url || '').trim()
    .replace(/([?&])_t=\d+(&|(?=#)|$)/, (_all, before, after) => (after === '&' ? before : ''))
    .replace(/^(https:\/\/cdn\.jsdelivr\.net\/gh\/c-frame\/valid-avatars-glb)@[^/]+/i, '$1')
    .replace(/^(https:\/\/res\.cloudinary\.com\/[^/]+\/raw\/upload\/)v\d+\//, '$1');
}

const characterIdOf = (url) => crypto.createHash('sha1').update(modelKey(url)).digest('hex');

module.exports = { modelKey, characterIdOf };
