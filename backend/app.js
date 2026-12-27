const express = require('express');
const cors = require('cors');
const path = require('path');

const sceneRoutes = require('./routes/sceneRoutes');
const avatarRoutes = require('./routes/avatarRoutes');
const storyRoutes = require('./routes/storyRoutes');
const characterRoutes = require('./routes/characterRoutes');
const pictogramRoutes = require('./routes/pictogramRoutes');
const authRoutes = require('./routes/authRoutes');
const ttsRoutes = require('./routes/ttsRoutes');
const mediaRoutes = require('./routes/mediaRoutes');
const boneMapRoutes = require('./routes/boneMapRoutes');
const storyScriptRoutes = require('./routes/storyScriptRoutes');
const { scriptEnabled } = require('./utils/storyScript');
const statsRoutes = require('./routes/statsRoutes');
const { sessionRoutes, consentRoutes, guardianRoutes } = require('./routes/sessionRoutes');
const { groupRoutes, inviteRoutes, adminRoutes } = require('./routes/groupRoutes');
const playRoutes = require('./routes/playRoutes');
const { dialogueEnabled } = require('./utils/dialogue');

const app = express();
const TRUST_PROXY = process.env.TRUST_PROXY || '1';
const CORS_ORIGIN = process.env.CORS_ORIGIN || 'http://localhost:5173';

// Render and other managed platforms sit behind reverse proxies.
// This allows rate limiters and request IP detection to use X-Forwarded-For safely.
app.set('trust proxy', TRUST_PROXY);

app.use(
  cors({
    origin: function (origin, callback) {
      // Allow requests with no origin (like mobile apps or curl requests)
      if (!origin) return callback(null, true);

      const allowedOrigins = CORS_ORIGIN.split(",").map((o) => o.trim());
      if (
        allowedOrigins.indexOf(origin) !== -1 ||
        origin.startsWith("http://localhost:")
      ) {
        callback(null, true);
      } else {
        callback(new Error("Not allowed by CORS"));
      }
    },
    credentials: true,
  }),
);
app.use(express.json({ limit: '2mb' }));

app.use('/api/scene', sceneRoutes);
app.use('/api/avatar', avatarRoutes);
app.use('/api/story', storyRoutes);
app.use('/api/characters', characterRoutes);
app.use('/api/pictograms', pictogramRoutes);
app.use('/api/auth', authRoutes);
app.use('/api/tts', ttsRoutes);
app.use('/api/media', mediaRoutes);
app.use('/api/bones', boneMapRoutes);
app.use('/api/story-script', storyScriptRoutes);
app.use('/api/stats', statsRoutes);
app.use('/api/sessions', sessionRoutes);
app.use('/api/consents', consentRoutes);
app.use('/api/guardian', guardianRoutes);
app.use('/api/groups', groupRoutes);
app.use('/api/play', playRoutes);
app.use('/api/invites', inviteRoutes);
app.use('/api/admin', adminRoutes);
app.use('/uploads', express.static(path.join(__dirname, 'uploads')));

app.get('/health', (_req, res) => res.json({ status: 'ok' }));
app.get('/api/health', (_req, res) => res.json({ status: 'ok' }));
// What this server offers the player and the editor, switchable without a
// rebuild: DIALOGUE_ENABLED=false plays a two-character scene with its first
// character saying every line (utils/dialogue.js).
app.get('/api/config', (_req, res) => res.json({ dialogue: dialogueEnabled(), storyScript: scriptEnabled() }));

// Whatever a handler did not catch itself: the reason stays in the log, and the
// caller gets JSON like everywhere else instead of Express's HTML page.
app.use('/api', (err, _req, res, next) => {
  if (res.headersSent) return next(err);
  const status = err.status || 500;
  if (status >= 500) console.error('unhandled error:', err.message);
  return res.status(status).json({ error: status >= 500 ? 'Something went wrong' : err.message });
});

module.exports = app;
