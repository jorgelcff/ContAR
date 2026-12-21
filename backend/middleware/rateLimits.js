const { rateLimit, ipKeyGenerator } = require('express-rate-limit');

const WINDOW_MS = 15 * 60 * 1000;

/**
 * Rate limits for the content routes.
 *
 * Each route file used to build one limiter and hand the same instance to every
 * route in it — and one instance is one counter. So /api/scene allowed 100
 * requests per IP per fifteen minutes across listing, reading, saving and
 * deleting *together*. Behind a single NAT — a conference hall, a lab, a school
 * — that is 100 for everybody at once, while the editor autosaves every five
 * idle seconds. Three or four people building scenes in the same room would
 * exhaust it and start seeing saves fail.
 *
 * Calling these returns a NEW limiter each time, so every route counts its own
 * traffic, and both ceilings are env-configurable for a deployment that needs
 * to tighten or loosen them on the day.
 */
function readLimiter() {
  return rateLimit({
    windowMs: WINDOW_MS,
    limit: Number(process.env.CONTENT_READ_RATE_LIMIT_MAX) || 600,
    standardHeaders: true,
    legacyHeaders: false,
  });
}

function writeLimiter() {
  return rateLimit({
    windowMs: WINDOW_MS,
    limit: Number(process.env.CONTENT_WRITE_RATE_LIMIT_MAX) || 300,
    standardHeaders: true,
    legacyHeaders: false,
  });
}

/**
 * Counts per signed-in account rather than per address.
 *
 * Everything here is behind requireAuth, so there is a better key available
 * than the IP — and the IP is the wrong one. Behind a single NAT (a conference
 * hall, a classroom) every visitor shares one address, so a per-IP budget is
 * one budget for the whole room: the first person to generate thirty voices
 * locks out everyone else from the feature they came to see. Per account, one
 * enthusiastic user only ever throttles themselves.
 *
 * MUST be mounted after requireAuth, or req.user is not populated yet and this
 * silently degrades back to counting by address.
 */
function perAccountLimiter(defaultMax, envVar, windowMs = WINDOW_MS) {
  return rateLimit({
    windowMs,
    limit: Number(process.env[envVar]) || defaultMax,
    standardHeaders: true,
    legacyHeaders: false,
    keyGenerator: (req) => (req.user?.userId ? `user:${req.user.userId}` : ipKeyGenerator(req.ip)),
  });
}

/** For what has no account to count by and must not be guessed at. */
function perAddressLimiter(defaultMax, envVar) {
  return rateLimit({
    windowMs: WINDOW_MS,
    limit: Number(process.env[envVar]) || defaultMax,
    standardHeaders: true,
    legacyHeaders: false,
  });
}

module.exports = { readLimiter, writeLimiter, perAccountLimiter, perAddressLimiter, WINDOW_MS };
