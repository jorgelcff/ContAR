const express = require('express');
const router = express.Router();
const {
  saveScene, listScenes, getScene, setThumbnail, getThumbnail, deleteScene, claimEditing,
} = require('../controllers/sceneController');
const { requireAuth, optionalAuth } = require('../middleware/authMiddleware');
const { readLimiter, writeLimiter } = require('../middleware/rateLimits');


router.post('/',       writeLimiter(), requireAuth, saveScene);
router.get('/',        readLimiter(),  requireAuth, listScenes);
router.get('/:id',     readLimiter(),  optionalAuth, getScene);
router.get('/:id/thumbnail', readLimiter(),  getThumbnail);
router.put('/:id/thumbnail', writeLimiter(), requireAuth, setThumbnail);
router.delete('/:id',  writeLimiter(), requireAuth, deleteScene);
// Renewed every few seconds while an editor is open, so it takes the read
// limiter's larger budget, not the write limiter's.
router.post('/:id/editing', readLimiter(), requireAuth, claimEditing);

module.exports = router;
