const express = require('express');
const { requireAuth } = require('../middleware/authMiddleware');
const { readLimiter, writeLimiter } = require('../middleware/rateLimits');
const { listCharacters, keepCharacter, removeCharacter } = require('../controllers/characterController');

const router = express.Router();
router.get('/', readLimiter(), requireAuth, listCharacters);
router.post('/', writeLimiter(), requireAuth, keepCharacter);
router.delete('/:id', writeLimiter(), requireAuth, removeCharacter);

module.exports = router;
