const express = require('express');
const sessions = require('../controllers/sessionController');
const consents = require('../controllers/consentController');
const { requireAuth } = require('../middleware/authMiddleware');
const { requireRecorder, noStore } = require('../middleware/recordingAccess');
const { perAccountLimiter, perAddressLimiter } = require('../middleware/rateLimits');

/** Per account: a class records from many devices behind one address. */
const reads = () => perAccountLimiter(600, 'SESSION_READ_RATE_LIMIT_MAX');
const writes = () => perAccountLimiter(300, 'SESSION_WRITE_RATE_LIMIT_MAX');

const sessionRoutes = express.Router();
sessionRoutes.use(noStore, requireAuth);
sessionRoutes.get('/access', reads(), sessions.getAccess);
sessionRoutes.get('/export', reads(), sessions.exportSessions);
sessionRoutes.get('/', reads(), sessions.listSessions);
sessionRoutes.get('/:id', reads(), sessions.getSession);
sessionRoutes.post('/', writes(), requireRecorder, sessions.createSession);
// A send every ten seconds is 90 per window for each device in the room.
sessionRoutes.post('/:id/events', perAccountLimiter(5000, 'SESSION_EVENTS_RATE_LIMIT_MAX'), requireRecorder, sessions.addEvents);
sessionRoutes.delete('/', writes(), sessions.deleteStorySessions);
sessionRoutes.delete('/:id', writes(), sessions.deleteSession);

const consentRoutes = express.Router();
consentRoutes.use(noStore, requireAuth);
consentRoutes.get('/term', reads(), requireRecorder, consents.getTerm);
consentRoutes.get('/', reads(), consents.listConsents);
consentRoutes.post('/', writes(), requireRecorder, consents.createConsent);
consentRoutes.get('/:id', reads(), consents.getConsent);
consentRoutes.post('/:id/revoke', writes(), consents.revokeConsent);

// No account here, only the code. One counter for all three, so trying codes
// on one does not leave the others fresh.
const guardianRoutes = express.Router();
guardianRoutes.use(noStore, perAddressLimiter(40, 'GUARDIAN_RATE_LIMIT_MAX'));
guardianRoutes.post('/view', consents.guardianView);
guardianRoutes.post('/export', consents.guardianView);
guardianRoutes.post('/revoke', consents.guardianRevoke);

module.exports = { sessionRoutes, consentRoutes, guardianRoutes };
