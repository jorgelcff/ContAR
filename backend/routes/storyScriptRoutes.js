const express = require('express');
const { requireAuth } = require('../middleware/authMiddleware');
const { perAccountLimiter } = require('../middleware/rateLimits');
const { makeStoryScript } = require('../controllers/storyScriptController');

const router = express.Router();

// Pays an external API: an account, and a ceiling per account.
router.post('/', requireAuth, perAccountLimiter(20, 'STORY_SCRIPT_RATE_LIMIT_MAX'), makeStoryScript());

module.exports = router;
