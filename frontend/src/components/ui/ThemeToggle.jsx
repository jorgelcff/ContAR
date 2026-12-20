import React from 'react';
import { useTranslation } from 'react-i18next';
import useTheme from '../../context/useTheme';
import Icon from './Icon';

/** Cycles system → light → dark → system. Shared by Header and the public
 * pages (landing, login) that don't mount Header. */
export default function ThemeToggle({ className = 'inline-flex h-8 w-8 items-center justify-center rounded-full bg-gray-700 text-gray-200 transition-colors hover:bg-gray-600' }) {
  const { t } = useTranslation();
  const { theme, setTheme } = useTheme();
  const themeIcon = theme === 'dark' ? 'moon' : theme === 'light' ? 'sun' : 'monitor';
  const themeLabel =
    theme === 'dark' ? t('themeDark') : theme === 'light' ? t('themeLight') : t('themeSystem');
  const cycleTheme = () => {
    const nextTheme = { system: 'light', light: 'dark', dark: 'system' }[theme] || 'system';
    setTheme(nextTheme);
  };

  return (
    <button type="button" onClick={cycleTheme} title={themeLabel} aria-label={themeLabel} className={className}>
      <Icon name={themeIcon} className="h-4 w-4" />
    </button>
  );
}
