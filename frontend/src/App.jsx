import React, { lazy, Suspense } from 'react';
import PrivacyPage from './pages/PrivacyPage';
import ErrorBoundary from './components/ui/ErrorBoundary';
import { GuestProvider } from './auth/GuestContext';
import RecordingGuard from './components/sessions/RecordingGuard';
import ReconnectingScreen from './components/ui/ReconnectingScreen';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
// Landing and login stay eager: they are the first thing an anonymous visitor
// paints, and they are light. Every other route is split out — between them
// they pull in three.js and its loaders, which anyone opening the landing page
// was downloading before seeing a single 3D scene.
import LandingPage from './pages/LandingPage';
import LoginPage from './pages/LoginPage';
import { useAuth } from './auth/AuthContext';
import { ToastProvider } from './context/ToastContext';
import './i18n';

const EditorPage        = lazy(() => import('./pages/EditorPage'));
const ViewerPage        = lazy(() => import('./pages/ViewerPage'));
const StoriesPage       = lazy(() => import('./pages/StoriesPage'));
const ScenesPage        = lazy(() => import('./pages/ScenesPage'));
const ResetPasswordPage = lazy(() => import('./pages/ResetPasswordPage'));
const VerifyEmailPage   = lazy(() => import('./pages/VerifyEmailPage'));
const AccountPage       = lazy(() => import('./pages/AccountPage'));
const StoryViewerPage   = lazy(() => import('./pages/StoryViewerPage'));
const ARPage            = lazy(() => import('./pages/ARPage'));
const WelcomePage       = lazy(() => import('./pages/WelcomePage'));
const SessionsPage      = lazy(() => import('./pages/SessionsPage'));
const GuardianPage      = lazy(() => import('./pages/GuardianPage'));
const PlayClaimPage     = lazy(() => import('./pages/PlayClaimPage'));
const InvitePage        = lazy(() => import('./pages/InvitePage'));
const GroupsPage        = lazy(() => import('./pages/GroupsPage'));
const GroupPage         = lazy(() => import('./pages/GroupPage'));
const ChildPage         = lazy(() => import('./pages/ChildPage'));
// Off the menu: frames per second with one and two characters (section 5 of
// docs/historias-interativas.md).
const MouthTestPage     = lazy(() => import('./pages/MouthTestPage'));
const AvatarMakerPage   = lazy(() => import('./pages/AvatarMakerPage'));
const FpsTestPage       = lazy(() => import('./pages/FpsTestPage'));

function RouteFallback() {
  return (
    <div className="min-h-dvh bg-gray-950 flex items-center justify-center">
      <div className="h-10 w-10 animate-spin rounded-full border-4 border-cyan-400 border-t-transparent" />
    </div>
  );
}

// Derives React Router's basename from Vite's own BASE_URL (set by the
// VITE_BASE_PATH env var / vite.config.js — see there), so the two never
// drift apart. BASE_URL is always trailing-slashed and "/" at the root;
// React Router wants no trailing slash, and undefined (not "") at the root.
const routerBasename = (() => {
  const base = import.meta.env.BASE_URL;
  return base === '/' ? undefined : base.replace(/\/$/, '');
})();

function ProtectedRoute({ children }) {
  const { isAuthenticated, isLoading, isReconnecting, sessionExpired } = useAuth();

  if (isLoading) {
    return <div className="min-h-dvh bg-gray-950 text-gray-300 flex items-center justify-center">Loading...</div>;
  }

  // Not signed out — unheard. A suspended host takes the better part of a
  // minute to come back, and bouncing someone to the login screen for it loses
  // whatever they were doing over a server that is merely waking up.
  if (!isAuthenticated && isReconnecting) {
    return <ReconnectingScreen />;
  }

  if (!isAuthenticated) {
    // The query tells the login page to explain itself rather than appearing
    // for no visible reason.
    return <Navigate to={sessionExpired ? '/login?expired=1' : '/login'} replace />;
  }

  return children;
}


export default function App() {
  return (
    <ToastProvider>
      {/* Moving to another page is what the visitor just asked for, so it does
          not wait for a quiet moment. As a React transition — the router's
          default — it did: with the 3D stage taking every frame of a slow
          device, the address changed and the screen did not follow. Measured
          without a GPU at 12-15 fps: 3 s, 10 s, or not at all within 10 s. */}
      <BrowserRouter basename={routerBasename} useTransitions={false}>
        {/* Inside the router, so the fallback's "back to start" is a real
            navigation and not a full page load. */}
        <RecordingGuard />
        <ErrorBoundary>
        <Suspense fallback={<RouteFallback />}>
        <Routes>
          <Route path="/" element={<LandingPage />} />
          <Route path="/login" element={<LoginPage />} />
          <Route
            path="/stories"
            element={
              <ProtectedRoute>
                <StoriesPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/stories/:storyId/sessions"
            element={
              <ProtectedRoute>
                <SessionsPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/scenes"
            element={
              <ProtectedRoute>
                <ScenesPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/editor"
            element={
              <ProtectedRoute>
                <GuestProvider>
                  <EditorPage />
                </GuestProvider>
              </ProtectedRoute>
            }
          />
          {/* The same editor with no account behind it. Someone who has just
              watched a story can change the words and hear the character say
              them before being asked for anything. */}
          <Route
            path="/experimentar"
            element={
              <GuestProvider isGuest>
                <EditorPage />
              </GuestProvider>
            }
          />
          {/* Public on purpose: someone deciding whether to sign up needs to
              read it before they have an account. */}
          <Route path="/privacidade" element={<PrivacyPage />} />
          <Route path="/groups" element={<ProtectedRoute><GroupsPage /></ProtectedRoute>} />
          <Route path="/groups/:groupId" element={<ProtectedRoute><GroupPage /></ProtectedRoute>} />
          <Route path="/groups/:groupId/:participantId" element={<ProtectedRoute><ChildPage /></ProtectedRoute>} />
          {/* A guardian has a code, not an account. */}
          <Route path="/convite" element={<InvitePage />} />
          <Route path="/minha-autorizacao" element={<GuardianPage />} />
          <Route path="/reset-password" element={<ResetPasswordPage />} />
          <Route path="/verify-email" element={<VerifyEmailPage />} />
          <Route
            path="/account"
            element={
              <ProtectedRoute>
                <AccountPage />
              </ProtectedRoute>
            }
          />
          <Route path="/scene/:id" element={<ViewerPage />} />
          <Route path="/story/:id" element={<StoryViewerPage />} />
          <Route path="/story" element={<Navigate to="/" replace />} />
          <Route path="/scene" element={<Navigate to="/" replace />} />
          <Route path="/ar" element={<ARPage />} />
          <Route path="/teste/fps" element={<FpsTestPage />} />
          <Route path="/teste/boca" element={<MouthTestPage />} />
          <Route path="/teste/avatar" element={<AvatarMakerPage />} />
          {/* A mediated session's QR code: the code after the #, nothing else. */}
          <Route path="/m" element={<PlayClaimPage />} />
          <Route
            path="/welcome"
            element={
              <ProtectedRoute>
                <WelcomePage />
              </ProtectedRoute>
            }
          />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
        </Suspense>
        </ErrorBoundary>
      </BrowserRouter>
    </ToastProvider>
  );
}
