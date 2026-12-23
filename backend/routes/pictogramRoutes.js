const express = require('express');
const { readLimiter } = require('../middleware/rateLimits');
const { ARASAAC, arasaacEnabled } = require('../utils/storyGraph');

const router = express.Router();

// GET /api/pictograms/config: may the editor offer ARASAAC, and what must it credit.
router.get('/config', readLimiter(), (_req, res) => {
  res.json({ arasaac: arasaacEnabled() ? ARASAAC : null });
});

module.exports = router;
