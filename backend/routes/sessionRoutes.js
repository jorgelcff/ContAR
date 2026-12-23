const express = require('express');
const sessions = require('../controllers/sessionController');
const consents = require('../controllers/consentController');
const { requireAuth } = require('../middleware/authMiddleware');
const { noStore } = require('../middleware/recordingAccess');
const { perAccountLimiter, perAddressLimiter } = require('../middleware/rateLimits');

/**
 * The sessions and consents of one account, from before the groups
 * (docs/sessoes-lgpd.md). Nothing is added here any more: a child's session is
 * now a group's, through a mediated session (routes/playRoutes.js). What was
 * kept can still be read, exported, erased and withdrawn, by its owner and by
 * the guardian.
 */
const reads = () => perAccountLimiter(600, 'SESSION_READ_RATE_LIMIT_MAX');
const writes = () => perAccountLimiter(300, 'SESSION_WRITE_RATE_LIMIT_MAX');

const sessionRoutes = express.Router();
sessionRoutes.use(noStore, requireAuth);
sessionRoutes.get('/access', reads(), sessions.getAccess);
sessionRoutes.get('/export', reads(), sessions.exportSessions);
sessionRoutes.get('/', reads(), sessions.listSessions);
sessionRoutes.get('/:id', reads(), sessions.getSession);
sessionRoutes.delete('/', writes(), sessions.deleteStorySessions);
sessionRoutes.delete('/:id', writes(), sessions.deleteSession);

const consentRoutes = express.Router();
consentRoutes.use(noStore, requireAuth);
consentRoutes.get('/', reads(), consents.listConsents);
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
