const crypto = require('crypto');

/** 256 random bits, for a link or a header: never guessed, and only a hash is kept. */
const drawSecret = () => crypto.randomBytes(32).toString('base64url');
const hashSecret = (secret) => crypto.createHash('sha256').update(String(secret)).digest('hex');
const SECRET_RE = /^[A-Za-z0-9_-]{43}$/;

/** What the mediator's panel is told: where the pass is, never the code again. */
function passStatus(pass, now = Date.now()) {
  let status;
  if (pass.endedAt) status = 'ended';
  else if (!pass.claimedAt) status = pass.claimBy.getTime() > now ? 'waiting' : 'expired';
  else if (pass.endsAt.getTime() <= now) status = 'expired';
  else status = 'playing';
  return {
    passId: pass._id,
    storyId: pass.storyId,
    mode: pass.mode,
    status,
    claimBy: pass.claimBy,
    claimedAt: pass.claimedAt,
    endsAt: pass.endsAt,
    endedAt: pass.endedAt,
    endReason: pass.endReason || null,
    sessionId: pass.sessionId,
  };
}

module.exports = { drawSecret, hashSecret, SECRET_RE, passStatus };
