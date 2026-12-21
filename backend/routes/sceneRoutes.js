const express = require('express');
const router = express.Router();
const {
  saveScene, listScenes, getScene, setThumbnail, getThumbnail, deleteScene,
} = require('../controllers/sceneController');
const { requireAuth, optionalAuth } = require('../middleware/authMiddleware');
const { readLimiter, writeLimiter } = require('../middleware/rateLimits');


router.post('/',       writeLimiter(), requireAuth, saveScene);
router.get('/',        readLimiter(),  requireAuth, listScenes);
router.get('/:id',     readLimiter(),  optionalAuth, getScene);
router.get('/:id/thumbnail', readLimiter(),  getThumbnail);
router.put('/:id/thumbnail', writeLimiter(), requireAuth, setThumbnail);
router.delete('/:id',  writeLimiter(), requireAuth, deleteScene);

module.exports = router;
