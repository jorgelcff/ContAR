const bcrypt = require('bcrypt');
const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');
const User = require('../models/User');
const Scene = require('../models/Scene');
const Character = require('../models/Character');
const Story = require('../models/Story');
const Session = require('../models/Session');
const Consent = require('../models/Consent');
const DataAccess = require('../models/DataAccess');
const Group = require('../models/Group');
const Invite = require('../models/Invite');
const { eraseGroup } = require('../utils/groupRetention');
const { mayMediate, mayAdminister } = require('../config/roles');
const { getAuthSecret } = require('../config/auth');
const { verificationEmail, passwordResetEmail } = require('../emails/templates');
const { sendMail, emailConfigured } = require('../emails/send');

// bcrypt's cost factor is deliberately CPU-expensive (that's what makes it
// brute-force resistant) — fine for real traffic, but the E2E suite creates
// a fresh user per test and was overwhelming the single-threaded dev backend
// under parallelism, causing slow/reset connections. Configurable so the E2E
// backend can run cheaper hashing (see backend/scripts/serve-e2e.js) without
// touching the production cost factor.
const BCRYPT_COST = Number(process.env.BCRYPT_COST) || 10;

function signToken(user) {
  return jwt.sign(
    { userId: String(user._id), email: user.email },
    getAuthSecret(),
    { expiresIn: '7d' }
  );
}

// Email confirmation switched off: every account reads as confirmed and no
// confirmation mail goes out. Used by the disposable E2E backend (no mailbox
// to click a link in — see scripts/serve-e2e.js) and at events, where accounts
// made before the switch would otherwise keep nagging about a mail that the
// server is not sending. Removing the flag brings the stored state back.
function autoVerifyEmail() {
  return process.env.AUTO_VERIFY_EMAIL === '1';
}

function sanitizeUser(user) {
  return {
    id: String(user._id),
    name: user.name || '',
    email: user.email,
    emailVerified: autoVerifyEmail() || Boolean(user.emailVerified),
    avaturnUserId: user.avaturnUserId || '',
    // What to show in the menus. Every route asks again.
    isMediator: mayMediate(user),
    isAdmin: mayAdminister(user),
    createdAt: user.createdAt,
  };
}

/**
 * Why a send failed, in the two words that decide what to do about it.
 *
 * Every failure looked the same from outside — one 502 and a sentence telling
 * the user to try again — so diagnosing it meant guessing between a blocked
 * port, a slow handshake and bad credentials. The transport already knows
 * which; it just was not being written down.
 */
function describeMailError(err) {
  const code = err?.code || err?.responseCode || 'UNKNOWN';
  const hints = {
    ETIMEDOUT: 'nao houve resposta a tempo — porta SMTP bloqueada pela hospedagem, ou handshake mais lento que o timeout',
    ESOCKET: 'a conexao caiu — normalmente TLS ou porta bloqueada',
    ECONNECTION: 'nao foi possivel abrir a conexao — host/porta errados ou saida bloqueada',
    ECONNREFUSED: 'a conexao foi recusada — saida SMTP bloqueada pela hospedagem',
    EAUTH: 'as credenciais foram recusadas — usuario, senha de app ou chave de API invalidos',
    EENVELOPE: 'o endereco de destino foi recusado pelo servidor',
    EHTTP: 'a API de email respondeu com erro',
  };
  return { code, hint: hints[code] || err?.message || 'sem detalhe' };
}

async function sendVerificationEmail(user, language) {
  const frontendUrl = (process.env.FRONTEND_URL || 'http://localhost:5173').replace(/\/$/, '');
  const link = `${frontendUrl}/verify-email?token=${user.emailVerificationToken}`;
  const { subject, html } = verificationEmail(language, link);

  console.log(`[Email] Enviando verificação para: ${user.email} (${language || 'fallback'})`);
  const startedAt = Date.now();
  try {
    const { transport } = await sendMail({ to: user.email, subject, html });
    console.log(`[Email] Verificação enviada para ${user.email} via ${transport} (${Date.now() - startedAt}ms)`);
  } catch (err) {
    // Elapsed time is half the diagnosis: a failure at exactly the timeout is
    // a different problem from one refused immediately.
    const { code, hint } = describeMailError(err);
    console.error(`[Email] FALHOU após ${Date.now() - startedAt}ms — ${code}: ${hint}`);
    err.mailCode = code;
    throw err;
  }
}

function ensureDatabaseReady(res) {
  if (mongoose.connection.readyState === 1) return true;
  res
    .status(503)
    .json({ error: "Database unavailable. Try again in a few seconds." });
  return false;
}

async function register(req, res) {
  try {
    if (!ensureDatabaseReady(res)) return;
    const name = String(req.body?.name || "").trim();
    const email = String(req.body?.email || "")
      .trim()
      .toLowerCase();
    const password = String(req.body?.password || "");

    if (!email || !password)
      return res.status(400).json({ error: "email and password are required" });
    if (password.length < 6)
      return res
        .status(400)
        .json({ error: "password must be at least 6 characters" });

    const existing = await User.findOne({ email });
    if (existing)
      return res.status(409).json({ error: "Email already registered" });

    const passwordHash = await bcrypt.hash(password, BCRYPT_COST);
    const emailVerificationToken = crypto.randomBytes(32).toString("hex");
    const user = await User.create({
      name,
      email,
      passwordHash,
      emailVerificationToken,
      emailVerified: autoVerifyEmail(),
    });

    // Send verification email — non-blocking: registration succeeds even if email fails
    if (emailConfigured() && !autoVerifyEmail()) {
      sendVerificationEmail(user, String(req.body?.language || '')).catch((err) =>
        console.error("Failed to send verification email:", err.message),
      );
    }

    const token = signToken(user);
    return res.status(201).json({ token, user: sanitizeUser(user) });
  } catch (err) {
    console.error("register error:", err);
    return res.status(500).json({ error: "Failed to register user" });
  }
}

async function login(req, res) {
  try {
    if (!ensureDatabaseReady(res)) return;
    const email = String(req.body?.email || "")
      .trim()
      .toLowerCase();
    const password = String(req.body?.password || "");

    if (!email || !password)
      return res.status(400).json({ error: "email and password are required" });

    const user = await User.findOne({ email });
    if (!user || typeof user.passwordHash !== "string" || !user.passwordHash) {
      return res.status(401).json({ error: "Invalid credentials" });
    }

    const ok = await bcrypt.compare(password, user.passwordHash);
    if (!ok) return res.status(401).json({ error: "Invalid credentials" });

    const token = signToken(user);
    return res.json({ token, user: sanitizeUser(user) });
  } catch (err) {
    console.error("login error:", err);
    return res.status(500).json({ error: "Failed to login" });
  }
}

async function me(req, res) {
  try {
    if (!ensureDatabaseReady(res)) return;
    const user = await User.findById(req.user.userId);
    if (!user) return res.status(404).json({ error: "User not found" });
    return res.json({ user: sanitizeUser(user) });
  } catch (err) {
    console.error("me error:", err);
    return res.status(500).json({ error: "Failed to load user" });
  }
}

async function forgotPassword(req, res) {
  try {
    if (!ensureDatabaseReady(res)) return;
    const email = String(req.body?.email || "")
      .trim()
      .toLowerCase();
    if (!email) return res.status(400).json({ error: "email is required" });

    // Always return the same message to prevent email enumeration
    const SUCCESS_MSG =
      "Se esse email estiver cadastrado, você receberá as instruções em breve.";

    const user = await User.findOne({ email });
    if (!user) return res.json({ message: SUCCESS_MSG });

    const token = crypto.randomBytes(32).toString("hex");
    const expiry = new Date(Date.now() + 60 * 60 * 1000); // 1 hour
    user.resetToken = token;
    user.resetTokenExpiry = expiry;
    await user.save();

    const frontendUrl = (
      process.env.FRONTEND_URL || "http://localhost:5173"
    ).replace(/\/$/, "");
    if (!emailConfigured()) {
      return res.status(503).json({ error: 'Envio de email não configurado neste servidor.' });
    }

    const resetUrl = `${frontendUrl}/reset-password?token=${token}`;
    const language = String(req.body?.language || '');
    const { subject, html } = passwordResetEmail(language, resetUrl);
    console.log(`[Email] Enviando redefinição de senha para: ${email} (${language || 'fallback'})`);
    const { transport } = await sendMail({ to: email, subject, html });
    console.log(`[Email] Redefinição enviada para ${email} via ${transport}`);

    return res.json({ message: SUCCESS_MSG });
  } catch (err) {
    console.error("forgotPassword error:", err);
    return res
      .status(500)
      .json({ error: "Não foi possível enviar o email. Tente novamente." });
  }
}

async function resetPassword(req, res) {
  try {
    if (!ensureDatabaseReady(res)) return;
    const token    = String(req.body?.token    || '').trim();
    const password = String(req.body?.password || '');

    if (!token || !password) return res.status(400).json({ error: 'token and password are required' });
    if (password.length < 6)  return res.status(400).json({ error: 'A senha deve ter ao menos 6 caracteres' });

    const user = await User.findOne({
      resetToken:       token,
      resetTokenExpiry: { $gt: new Date() },
    });

    if (!user) return res.status(400).json({ error: 'Link inválido ou expirado. Solicite um novo.' });

    user.passwordHash      = await bcrypt.hash(password, BCRYPT_COST);
    user.resetToken        = null;
    user.resetTokenExpiry  = null;
    await user.save();

    return res.json({ message: 'Senha redefinida com sucesso. Faça login com a nova senha.' });
  } catch (err) {
    console.error('resetPassword error:', err);
    return res.status(500).json({ error: 'Não foi possível redefinir a senha.' });
  }
}

async function verifyEmail(req, res) {
  try {
    if (!ensureDatabaseReady(res)) return;
    const token = String(req.body?.token || '').trim();
    if (!token) return res.status(400).json({ error: 'token is required' });

    const user = await User.findOne({ emailVerificationToken: token });
    if (!user) return res.status(400).json({ error: 'Token inválido ou já utilizado.' });

    user.emailVerified          = true;
    user.emailVerificationToken = null;
    await user.save();

    return res.json({ message: 'Email confirmado com sucesso!', user: sanitizeUser(user) });
  } catch (err) {
    console.error('verifyEmail error:', err);
    return res.status(500).json({ error: 'Não foi possível confirmar o email.' });
  }
}

async function resendVerification(req, res) {
  try {
    if (!ensureDatabaseReady(res)) return;
    const userId = req.user?.userId;
    const user   = await User.findById(userId);
    if (!user) return res.status(404).json({ error: 'User not found' });
    if (user.emailVerified || autoVerifyEmail()) return res.json({ message: 'Email já verificado.' });

    if (!user.emailVerificationToken) {
      user.emailVerificationToken = crypto.randomBytes(32).toString('hex');
      await user.save();
    }

    // Unlike register, this one waits on the send so it can report what
    // happened — which is why it needs the guard and the bounded timeouts
    // above. Without the guard, a deployment whose SMTP is unset or blocked
    // hangs here until the platform gives up on the request.
    if (!emailConfigured()) {
      return res.status(503).json({ error: 'Envio de email não configurado neste servidor.' });
    }

    await sendVerificationEmail(user, String(req.body?.language || ''));
    return res.json({ message: 'Email de confirmação reenviado.' });
  } catch (err) {
    console.error('resendVerification error:', err);
    // The code travels to the caller too. Reading it from a browser's network
    // tab is the difference between knowing and redeploying to find out, and
    // "ETIMEDOUT" gives away nothing a port scan would not.
    return res.status(502).json({
      error: 'Não foi possível reenviar o email. Tente novamente em instantes.',
      code: err?.mailCode || 'UNKNOWN',
    });
  }
}

async function updateAccount(req, res) {
  try {
    if (!ensureDatabaseReady(res)) return;
    const name = String(req.body?.name || '').trim();
    if (!name) return res.status(400).json({ error: 'name is required' });

    const user = await User.findByIdAndUpdate(
      req.user.userId,
      { name },
      { new: true }
    );
    if (!user) return res.status(404).json({ error: 'User not found' });
    return res.json({ user: sanitizeUser(user) });
  } catch (err) {
    console.error('updateAccount error:', err);
    return res.status(500).json({ error: 'Failed to update account' });
  }
}

async function changePassword(req, res) {
  try {
    if (!ensureDatabaseReady(res)) return;
    const currentPassword = String(req.body?.currentPassword || '');
    const newPassword     = String(req.body?.newPassword     || '');

    if (!currentPassword || !newPassword) return res.status(400).json({ error: 'currentPassword and newPassword are required' });
    if (newPassword.length < 6) return res.status(400).json({ error: 'A nova senha deve ter ao menos 6 caracteres' });

    const user = await User.findById(req.user.userId);
    if (!user) return res.status(404).json({ error: 'User not found' });

    const ok = await bcrypt.compare(currentPassword, user.passwordHash);
    if (!ok) return res.status(401).json({ error: 'Senha atual incorreta' });

    user.passwordHash = await bcrypt.hash(newPassword, BCRYPT_COST);
    await user.save();
    return res.json({ message: 'Senha alterada com sucesso' });
  } catch (err) {
    console.error('changePassword error:', err);
    return res.status(500).json({ error: 'Failed to change password' });
  }
}

/**
 * DELETE /api/auth/account — remove the account and everything it owns.
 *
 * Someone who signed up at a stand had no way back out: there was no route for
 * this at all, so erasing a person meant an administrator running a script
 * against the database. That is not a reasonable answer to give someone who
 * asks, and under the LGPD it is not an optional feature either.
 *
 * The current password is required. A session is enough to change things; it
 * should not be enough to erase someone, because a borrowed or forgotten
 * browser is exactly the case this protects against.
 */
async function deleteAccount(req, res) {
  try {
    if (!ensureDatabaseReady(res)) return;
    const password = String(req.body?.password || '');
    if (!password) return res.status(400).json({ error: 'password is required' });

    const user = await User.findById(req.user.userId);
    if (!user) return res.status(404).json({ error: 'User not found' });

    const ok = await bcrypt.compare(password, user.passwordHash);
    if (!ok) return res.status(401).json({ error: 'Senha incorreta' });

    const ownerId = String(user._id);
    const groups = await Group.find({ ownerId }).lean();
    // Closing them erases children other people are working with, so it is asked
    // for by name and not a side effect.
    const shared = groups.filter((g) => g.mediators.length > 1).length;
    if (shared && req.body.closeGroups !== true) {
      return res.status(409).json({ error: 'Passe seus grupos a outro mediador ou confirme que quer encerrá-los.', sharedGroups: shared });
    }
    for (const group of groups) await eraseGroup(group, 'owner', ownerId);
    const groupIds = groups.map((g) => g.groupId);
    // With the account goes also what closing a group leaves: the proofs name
    // whoever asked for the permission.
    await Consent.deleteMany({ groupId: { $in: groupIds } });
    await DataAccess.deleteMany({ groupId: { $in: groupIds } });
    await Group.updateMany({ 'mediators.userId': ownerId }, { $pull: { mediators: { userId: ownerId } } });
    await Group.updateMany({ transferTo: ownerId }, { $set: { transferTo: '' } });
    await Invite.deleteMany({ invitedBy: ownerId });
    // Content first: an account removed before its rows would leave them
    // ownerless and no longer reachable by owner.
    //
    // Consents before sessions: a story still playing asks for one on every
    // send, and must not write another session after they were erased.
    await Consent.deleteMany({ ownerId });
    const [scenes, stories] = await Promise.all([
      Scene.deleteMany({ ownerId }),
      Story.deleteMany({ ownerId }),
      Session.deleteMany({ ownerId }),
      Character.deleteMany({ ownerId }),
      DataAccess.deleteMany({ ownerId }),
    ]);
    await User.deleteOne({ _id: user._id });

    console.log(`[Account] Conta removida (${scenes.deletedCount} cenas, ${stories.deletedCount} histórias)`);
    return res.json({
      deleted: true,
      scenes: scenes.deletedCount,
      stories: stories.deletedCount,
    });
  } catch (err) {
    console.error('deleteAccount error:', err);
    return res.status(500).json({ error: 'Não foi possível apagar a conta.' });
  }
}

module.exports = {
  deleteAccount, register, login, me, forgotPassword, resetPassword, verifyEmail, resendVerification, updateAccount, changePassword };
