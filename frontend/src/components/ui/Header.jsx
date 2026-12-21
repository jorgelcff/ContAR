import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useLocation } from 'react-router-dom';
import { useAuth } from '../../auth/AuthContext';
import HelpModal from './HelpModal';
import VerifyEmailBanner from './VerifyEmailBanner';
import HeaderMenu from './HeaderMenu';
import BrandMark from './BrandMark';
import ThemeToggle from './ThemeToggle';

/** Top navigation bar. `onTour`: the editor's guided tour, which takes the
 * place of the general help there — the two used to sit on screen together. */
export default function Header({ onTour }) {
  const { t, i18n } = useTranslation();
  const { isAuthenticated, user, logout } = useAuth();
  const location = useLocation();
  const [showHelp, setShowHelp] = useState(false);
  const isActive = (path) => location.pathname === path || location.pathname.startsWith(path + '/');
  const languageLabel =
    {
      pt: t("langPt"),
      en: t("langEn"),
      es: t("langEs"),
      fr: t("langFr"),
    }[i18n.language] || t("langPt");

  // The same destinations the desktop row shows, for the phone menu — kept
  // here so the two can never drift into offering different things.
  const navItems = [
    ...(isAuthenticated ? [
      { to: '/scenes', label: t('headerScenes'), icon: 'scene' },
      { to: '/stories', label: t('headerStories'), icon: 'story' },
      ...(user?.isMediator ? [{ to: '/groups', label: t('headerGroups'), icon: 'user' }] : []),
    ] : []),
    { to: '/ar', label: t('ar'), icon: 'cube' },
    ...(isAuthenticated ? [{ to: '/account', label: t('headerAccount'), icon: 'user' }] : []),
  ].map((item) => ({ ...item, active: isActive(item.to) }));
  const openHelp = onTour || (() => setShowHelp(true));
  const helpLabel = onTour ? t('headerTour') : t('headerHelp');
  const navClass = (active) => `hidden items-center rounded-md px-2.5 py-1.5 text-sm transition-colors sm:inline-flex ${
    active ? 'font-semibold text-white underline decoration-cyan-400 decoration-2 underline-offset-8' : 'font-medium text-gray-300 hover:text-white'
  }`;

  return (
    <>
      {showHelp && <HelpModal onClose={() => setShowHelp(false)} />}
      <header className="flex items-center justify-between px-4 py-3 bg-gray-900 border-b border-gray-700 shrink-0">
        <Link
          to={isAuthenticated ? "/stories" : "/login"}
          className="flex items-center gap-2 text-white font-bold text-lg tracking-tight"
        >
          <BrandMark className="w-6 h-6" />
          {t("appTitle")}
        </Link>
        <div className="flex items-center justify-end gap-1.5 sm:gap-2">
          {isAuthenticated && (
            <>
              <Link
                to="/scenes"
                className={navClass(isActive("/scenes"))}
              >
                {t("headerScenes")}
              </Link>
              <Link
                to="/stories"
                className={navClass(isActive("/stories"))}
              >
                {t("headerStories")}
              </Link>
              {user?.isMediator && (
                <Link
                  to="/groups"
                  className={navClass(isActive("/groups"))}
                >
                  {t("headerGroups")}
                </Link>
              )}
            </>
          )}
          <Link
            to="/ar"
            className={navClass(isActive("/ar"))}
          >
            {t("ar")}
          </Link>
          <select
            value={i18n.language}
            onChange={(e) => i18n.changeLanguage(e.target.value)}
            aria-label={languageLabel}
            title={languageLabel}
            className="h-9 cursor-pointer rounded-md border border-gray-600 bg-gray-900 px-1.5 text-sm font-medium text-gray-200 transition-colors hover:border-gray-400"
          >
            <option value="pt">PT</option>
            <option value="en">EN</option>
            <option value="es">ES</option>
            <option value="fr">FR</option>
          </select>
          <ThemeToggle className="inline-flex h-9 w-9 items-center justify-center rounded-md text-gray-300 transition-colors hover:bg-gray-700 hover:text-white" />
          <HeaderMenu items={navItems} helpLabel={helpLabel} onHelp={openHelp} />
          <button
            onClick={openHelp}
            title={onTour ? undefined : t("helpTitle")}
            className={navClass(false)}
          >
            {helpLabel}
          </button>
          {isAuthenticated && (
            <>
              <Link
                to="/account"
                className={navClass(isActive("/account"))}
              >
                {t("headerAccount")}
              </Link>
              <button
                onClick={logout}
                className="rounded-md border border-gray-600 px-3 py-1.5 text-sm font-medium text-gray-200 transition-colors hover:bg-gray-700"
              >
                {t("headerLogout")}
              </button>
            </>
          )}
        </div>
      </header>
      <VerifyEmailBanner />
    </>
  );
}
