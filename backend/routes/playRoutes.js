const express = require('express');
const play = require('../controllers/playController');
const { noStore } = require('../middleware/recordingAccess');
const { perAddressLimiter } = require('../middleware/rateLimits');

/**
 * A device in a mediated session, with no account: a code from the QR code
 * once, then the token it was traded for. See controllers/playController.js.
 */
const playRoutes = express.Router();
playRoutes.use(noStore);
// 256 bits are not guessed; the counter is for a device stuck in a loop.
playRoutes.post('/claim', perAddressLimiter(60, 'PLAY_CLAIM_RATE_LIMIT_MAX'), play.claim);
// A classroom of devices behind one address, each sending every ten seconds.
playRoutes.use(perAddressLimiter(20000, 'PLAY_RATE_LIMIT_MAX'), play.requirePass);
playRoutes.get('/story', play.getStory);
playRoutes.get('/scene/:sceneId', play.getScene);
playRoutes.post('/session', play.openSession);
playRoutes.post('/events', play.addEvents);
playRoutes.post('/leave', play.leave);

module.exports = playRoutes;
