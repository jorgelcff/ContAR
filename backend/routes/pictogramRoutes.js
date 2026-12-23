const express = require('express');
const { readLimiter, perAccountLimiter } = require('../middleware/rateLimits');
const { requireAuth } = require('../middleware/authMiddleware');
const { ARASAAC, arasaacEnabled } = require('../utils/storyGraph');
const { searchArasaac } = require('../utils/arasaac');

const router = express.Router();

// GET /api/pictograms/config: may the editor offer ARASAAC, and what must it credit.
router.get('/config', readLimiter(), (_req, res) => {
  res.json({ arasaac: arasaacEnabled() ? ARASAAC : null });
});

// GET /api/pictograms/search?q=praia&lang=pt: for an author choosing a picture.
// Through here rather than from the browser, so the terms and the switch are
// the server's; the previews the author sees are ARASAAC's own images.
router.get('/search', requireAuth, perAccountLimiter(240, 'PICTOGRAM_SEARCH_RATE_LIMIT_MAX'), async (req, res) => {
  if (!arasaacEnabled()) return res.status(403).json({ error: 'ARASAAC desligado neste servidor' });
  const q = String(req.query.q || '').trim().slice(0, 60);
  if (!q) return res.json({ results: [] });
  try {
    return res.json({ results: await searchArasaac(q, req.query.lang) });
  } catch (err) {
    console.error('ARASAAC search failed', err.message);
    return res.status(502).json({ error: 'A busca do ARASAAC não respondeu. Tente de novo.' });
  }
});

module.exports = router;
