const request = require('supertest');
const app = require('../app');

/**
 * A child's session the only way one is recorded now: a code from the
 * mediator's panel, claimed by a device, which opens the session and sends.
 *
 * @param as  the test's (user, method, path, body) => request
 */
async function throughQr(as, user, childPath, storyId, { mode = 'browser', childAssent = 'yes' } = {}) {
  const made = await as(user, 'post', `${childPath}/passes`, { storyId, mode, childAssent });
  if (made.status !== 201) return { made };
  const { token } = (await request(app).post('/api/play/claim').send({ code: made.body.code }).expect(200)).body;
  const post = (path, body = {}) => request(app).post(`/api/play${path}`).set('Authorization', `Pass ${token}`).send(body);
  const opened = await post('/session', { appVersion: '2026.12.23' }).expect(201);
  return {
    made, token, post, sessionId: opened.body.sessionId, recordsChoices: opened.body.recordsChoices,
    send: (from, events) => post('/events', { from, events }),
  };
}

module.exports = { throughQr };
