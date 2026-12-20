import React, { Suspense, lazy, useCallback, useEffect, useState } from 'react';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../auth/AuthContext';
import { forgotPassword } from '../api/sceneApi';
import Icon from '../components/ui/Icon';
import { canRunStage } from '../utils/canRunStage';

// three.js arrives after the form is usable; until then, and wherever it would
// not run well, the photo stands in for it.
const LoginNarrator = lazy(() => import('../components/landing/LoginNarrator'));

// ── Map backend/network errors to friendly PT messages ──────────────────────
function friendlyError(err, t) {
  const code   = err?.code || '';
  const status = err?.response?.status;
  const msg    = String(err?.response?.data?.error || err?.message || '').toLowerCase();

  if (code === 'ERR_NETWORK' || code === 'ERR_FAILED' || msg.includes('network') || msg.includes('failed to fetch')) {
    return 'Não foi possível conectar ao servidor. Verifique se o backend está rodando.';
  }
  if (status === 503 || msg.includes('database unavailable')) {
    return 'Servidor temporariamente indisponível. Tente novamente em instantes.';
  }
  if (status === 401 || msg.includes('invalid credentials')) {
    return 'Email ou senha incorretos. Verifique os dados e tente novamente.';
  }
  if (status === 409 || msg.includes('already registered')) {
    return 'Este email já está cadastrado. Faça login ou use outro email.';
  }
  if (msg.includes('password must be at least')) {
    return 'A senha deve ter ao menos 6 caracteres.';
  }
  if (msg.includes('email and password are required')) {
    return 'Email e senha são obrigatórios.';
  }
  if (msg.includes('token inválido') || msg.includes('invalid or expired')) {
    return 'Link inválido ou expirado. Solicite um novo link de redefinição.';
  }

  // Return original message if not mapped (might already be in PT from backend)
  return err?.response?.data?.error || t('loginAuthError');
}

// ── Eye icons ────────────────────────────────────────────────────────────────
function EyeIcon({ open }) {
  return open ? (
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="w-4 h-4">
      <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  ) : (
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="w-4 h-4">
      <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24" />
      <line x1="1" y1="1" x2="23" y2="23" />
    </svg>
  );
}

// ── Input field ───────────────────────────────────────────────────────────────
function Field({ type, value, onChange, placeholder, autoComplete, required, minLength, hasError, children }) {
  const { t } = useTranslation();
  const [showPw, setShowPw] = useState(false);
  const isPw = type === 'password';
  const effectiveType = isPw ? (showPw ? 'text' : 'password') : type;

  return (
    <div className="relative">
      <input
        type={effectiveType}
        value={value}
        onChange={onChange}
        placeholder={placeholder}
        autoComplete={autoComplete}
        required={required}
        minLength={minLength}
        className={`w-full rounded-lg bg-gray-800 border text-white px-4 py-3 ${isPw ? 'pr-10' : 'pr-4'} placeholder-gray-400 focus:outline-none transition-colors ${
          hasError
            ? 'border-red-500/70 focus:border-red-400'
            : 'border-gray-600 focus:border-cyan-500'
        }`}
      />
      {isPw && (
        // The padding is the tap target: the icon itself is 16px square, which
        // on a phone is a coin toss. Sitting flush right with p-3 keeps the
        // icon exactly where right-3 put it, inside the input's pr-10 gutter.
        <button
          type="button"
          tabIndex={-1}
          // Keeps the caret in the password, where the visitor left it.
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => setShowPw((v) => !v)}
          className="absolute right-0 top-1/2 -translate-y-1/2 p-3 text-gray-500 hover:text-gray-300 transition-colors"
          aria-label={showPw ? t('loginHidePassword') : t('loginShowPassword')}
        >
          <EyeIcon open={showPw} />
        </button>
      )}
      {children}
    </div>
  );
}

// ── Spinner ───────────────────────────────────────────────────────────────────
function Spinner() {
  const { t } = useTranslation();
  return (
    <span className="inline-flex items-center gap-2">
      <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
      <span>{t('pleaseWait')}</span>
    </span>
  );
}

// ── Narrator ──────────────────────────────────────────────────────────────────
function Narrator({ refusals }) {
  const [live, setLive] = useState('waiting'); // waiting | loading | ready | still
  useEffect(() => {
    const still = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const id = setTimeout(() => setLive(!still && canRunStage() ? 'loading' : 'still'), 0);
    return () => clearTimeout(id);
  }, []);
  const onReady = useCallback(() => setLive('ready'), []);
  const onError = useCallback(() => setLive('still'), []);
  const base = `${import.meta.env.BASE_URL}landing/`;

  return (
    // Off-centre on a phone, where the logo takes the left of the strip.
    <div className="absolute inset-y-0 left-[28%] right-0 overflow-hidden lg:left-0" data-narrator={live}>
      {/* Sized by height alone, like the camera's field of view, so the photo
          and the live scene line up in a panel of any width. */}
      <picture>
        <source media="(min-width: 1024px)" srcSet={`${base}login-alto.webp`} />
        <img
          src={`${base}login-faixa.webp`}
          alt=""
          className={`absolute left-1/2 top-0 h-full w-auto max-w-none -translate-x-1/2 ${live === 'ready' ? 'opacity-0 transition-opacity delay-500 duration-200' : ''}`}
        />
      </picture>
      {(live === 'loading' || live === 'ready') && (
        <div className={`absolute inset-0 transition-opacity duration-500 ${live === 'ready' ? 'opacity-100' : 'opacity-0'}`}>
          <Suspense fallback={null}>
            <LoginNarrator refusals={refusals} onReady={onReady} onError={onError} />
          </Suspense>
        </div>
      )}
    </div>
  );
}

// ── Main page ─────────────────────────────────────────────────────────────────
export default function LoginPage() {
  const { t }      = useTranslation();
  const navigate   = useNavigate();
  const { isAuthenticated, isLoading, login, register } = useAuth();

  const [view, setView]           = useState('login');
  const [name, setName]           = useState('');
  const [email, setEmail]         = useState('');
  const [password, setPassword]   = useState('');
  const [error, setError]         = useState('');
  // Set by ProtectedRoute when the server rejected the stored token. Without
  // it this page appears for no visible reason, which reads as a bug.
  const [searchParams] = useSearchParams();
  const [expiredNotice, setExpiredNotice] = useState(() => searchParams.get('expired') === '1');
  const [shake, setShake]         = useState(false);
  const [refusals, setRefusals]   = useState(0);
  const [submitting, setSubmitting] = useState(false);

  if (!isLoading && isAuthenticated) return <Navigate to="/stories" replace />;

  const triggerShake = () => {
    setShake(true);
    setRefusals((n) => n + 1);
    setTimeout(() => setShake(false), 500);
  };

  const clearError = () => { if (error) setError(''); };

  const switchView = (v) => { setView(v); setError(''); setPassword(''); };

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      if (view === 'register') {
        await register(name, email, password);
      } else {
        await login(email, password);
      }
      navigate('/stories', { replace: true });
    } catch (err) {
      setError(friendlyError(err, t));
      triggerShake();
    } finally {
      setSubmitting(false);
    }
  };

  const submitForgot = async (e) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      await forgotPassword(email);
      setView('forgot-sent');
    } catch (err) {
      setError(friendlyError(err, t));
      triggerShake();
    } finally {
      setSubmitting(false);
    }
  };

  const viewTitles    = { login: t('loginTitle'), register: t('registerTitle'), forgot: t('forgotTitle'), 'forgot-sent': t('forgotSentTitle') };
  const viewSubtitles = {
    login:        t('loginSubtitle'),
    register:     t('registerSubtitle'),
    forgot:       t('forgotSubtitle'),
    'forgot-sent': t('forgotSentSubtitle', { email }),
  };

  return (
    <div className="grid min-h-dvh grid-rows-[auto_1fr] bg-gray-900 text-white lg:grid-cols-2 lg:grid-rows-1">
      {/* The narrator from the landing page, so signing in is still the same
          place. A strip of it on a phone, where the form is what matters. */}
      <div className="relative h-60 overflow-hidden bg-[var(--contar-nanquim)] lg:h-auto">
        <Narrator refusals={refusals} />
        <Link to="/" aria-label="ContAR" className="absolute left-5 top-5 lg:left-10 lg:top-8">
          <img src={`${import.meta.env.BASE_URL}logo/contar-logo-negativo.svg`} alt="ContAR" className="h-8 w-auto" />
        </Link>
      </div>

      <div
        className="mx-auto flex w-full max-w-md flex-col gap-5 px-5 py-8 lg:justify-center lg:px-8"
        style={{ animation: shake ? 'shake 0.4s ease-in-out' : undefined }}
      >
        {expiredNotice && (
          <div className="flex items-start gap-2 rounded-xl border border-amber-700/50 bg-amber-950/40 px-3 py-2.5 text-xs text-amber-100">
            <Icon name="info" className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span className="flex-1">{t('loginSessionExpired')}</span>
            <button
              onClick={() => setExpiredNotice(false)}
              aria-label={t('close')}
              className="shrink-0 rounded p-0.5 text-amber-200/70 transition-colors hover:text-amber-100"
            >
              <Icon name="close" className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {/* Title + subtitle */}
        <div>
          <h1 className="text-3xl font-bold text-white">{viewTitles[view]}</h1>
          <p className="mt-2 leading-relaxed text-gray-400">{viewSubtitles[view]}</p>
        </div>

        {/* Error banner */}
        {error && (
          <div className="flex items-start gap-2.5 rounded-xl border border-red-500/30 bg-red-950/60 px-4 py-3 text-sm text-red-200">
            <Icon name="warning" className="w-4 h-4 shrink-0 mt-0.5 text-red-300" />
            <span>{error}</span>
          </div>
        )}

        {/* ── Login / Register form ─────────────────── */}
        {(view === 'login' || view === 'register') && (
          <form onSubmit={submit} className="flex flex-col gap-3">
            {view === 'register' && (
              <Field
                type="text" value={name}
                onChange={(e) => { setName(e.target.value); clearError(); }}
                placeholder={t('loginName')} autoComplete="name"
                hasError={false}
              />
            )}
            <Field
              type="email" value={email}
              onChange={(e) => { setEmail(e.target.value); clearError(); }}
              placeholder={t('loginEmail')} required autoComplete="email"
              hasError={!!error && view === 'login'}
            />
            <Field
              type="password" value={password}
              onChange={(e) => { setPassword(e.target.value); clearError(); }}
              placeholder={t('loginPassword')} required minLength={6}
              autoComplete={view === 'register' ? 'new-password' : 'current-password'}
              hasError={!!error}
            />

            <button
              type="submit"
              disabled={submitting}
              className="mt-1 w-full min-h-12 rounded-lg bg-cyan-700 hover:bg-cyan-600 disabled:opacity-60 text-white font-semibold transition-colors"
            >
              {submitting ? <Spinner /> : view === 'register' ? t('registerSubmit') : t('loginSubmit')}
            </button>
          </form>
        )}

        {/* ── Forgot password form ──────────────────── */}
        {view === 'forgot' && (
          <form onSubmit={submitForgot} className="flex flex-col gap-3">
            <Field
              type="email" value={email}
              onChange={(e) => { setEmail(e.target.value); clearError(); }}
              placeholder={t('loginEmail')} required autoComplete="email"
              hasError={!!error}
            />
            <button
              type="submit"
              disabled={submitting}
              className="w-full min-h-12 rounded-lg bg-cyan-700 hover:bg-cyan-600 disabled:opacity-60 text-white font-semibold transition-colors"
            >
              {submitting ? <Spinner /> : t('forgotSubmit')}
            </button>
          </form>
        )}

        {/* ── Sent confirmation ────────────────────── */}
        {view === 'forgot-sent' && (
          <div className="flex items-start gap-3 rounded-xl border border-emerald-700/40 bg-emerald-950/40 px-4 py-4">
            <Icon name="mail" className="w-6 h-6 shrink-0 text-emerald-300" />
            <p className="text-sm text-emerald-200 leading-relaxed">{t('loginForgotSentMsg')}</p>
          </div>
        )}

        {/* ── Footer links ─────────────────────────── */}
        <div className="flex flex-col gap-2 border-t border-gray-700 pt-4">
          {view === 'login' && (
            <>
              <button onClick={() => switchView('register')}
                className="text-sm text-gray-300 hover:text-white transition-colors text-left py-1">
                {t('loginToggleToRegister')}
              </button>
              <button onClick={() => switchView('forgot')}
                className="text-sm text-gray-400 hover:text-gray-300 transition-colors text-left py-1">
                {t('loginForgotLink')}
              </button>
            </>
          )}
          {view === 'register' && (
            <button onClick={() => switchView('login')}
              className="text-sm text-gray-300 hover:text-white transition-colors text-left py-1">
              {t('loginToggleToLogin')}
            </button>
          )}
          {(view === 'forgot' || view === 'forgot-sent') && (
            <button onClick={() => switchView('login')}
              className="text-sm text-gray-300 hover:text-white transition-colors text-left py-1">
              {t('loginBackToLogin')}
            </button>
          )}
        </div>
      </div>

      {/* Shake keyframes via inline style tag */}
      <style>{`
        @keyframes shake {
          0%, 100% { transform: translateX(0); }
          15%       { transform: translateX(-6px); }
          30%       { transform: translateX(6px); }
          45%       { transform: translateX(-4px); }
          60%       { transform: translateX(4px); }
          75%       { transform: translateX(-2px); }
          90%       { transform: translateX(2px); }
        }
      `}</style>
    </div>
  );
}
