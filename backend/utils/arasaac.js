/**
 * ARASAAC's public API, for an author choosing pictures
 * (docs/historias-interativas.md, 2.2). Checked on 2026-12-23:
 *   search  https://api.arasaac.org/v1/pictograms/{lang}/search/{term}
 *   image   https://static.arasaac.org/pictograms/{id}/{id}_{300|500}.png
 * Only the server and the author's browser ever talk to ARASAAC: what a child
 * sees is ContAR's own copy (routes/mediaRoutes.js).
 */
const API = 'https://api.arasaac.org/v1/pictograms';
const STATIC = 'https://static.arasaac.org/pictograms';
const LANGUAGES = ['pt', 'en', 'es', 'fr'];
const MAX_RESULTS = 30;
const MAX_BYTES = 1024 * 1024;
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

const image = (ref, size) => `${STATIC}/${ref}/${ref}_${size}.png`;

async function get(url) {
  const response = await fetch(url, { signal: AbortSignal.timeout(10000) });
  return response;
}

/** [{ref, keyword, preview}], best first, as ARASAAC orders them. */
async function searchArasaac(term, lang) {
  const language = LANGUAGES.includes(lang) ? lang : 'pt';
  const response = await get(`${API}/${language}/search/${encodeURIComponent(term)}`);
  // ARASAAC answers 404 for a word it has no picture for.
  if (response.status === 404) return [];
  if (!response.ok) throw new Error(`ARASAAC search ${response.status}`);
  const found = await response.json();
  return (Array.isArray(found) ? found : [])
    .filter((p) => Number.isInteger(p?._id))
    .slice(0, MAX_RESULTS)
    .map((p) => ({
      ref: String(p._id),
      keyword: String(p.keywords?.[0]?.keyword || term).slice(0, 60),
      preview: image(p._id, 300),
    }));
}

/** The 500 px PNG, checked to be one. */
async function downloadArasaac(ref) {
  const response = await get(image(ref, 500));
  if (!response.ok) throw new Error(`ARASAAC image ${response.status}`);
  const buffer = Buffer.from(await response.arrayBuffer());
  if (buffer.length > MAX_BYTES || !buffer.subarray(0, 8).equals(PNG)) throw new Error('not a small PNG');
  return buffer;
}

module.exports = { searchArasaac, downloadArasaac };
