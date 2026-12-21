import React from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import Header from '../ui/Header';

/** What the mediator's pages have around them. */
export default function Page({ back, title, error, children }) {
  const { t } = useTranslation();
  return (
    <div className="flex min-h-dvh flex-col bg-gray-900 text-white">
      <Header />
      <main className="mx-auto flex w-full max-w-4xl flex-1 flex-col gap-10 px-4 py-8 md:px-8">
        <div>
          {back && <Link to={back.to} className="text-sm font-medium text-cyan-300 underline-offset-4 hover:underline">{back.label}</Link>}
          <h1 className="mt-2 break-words text-3xl font-bold">{title}</h1>
          {error && <p role="alert" className="mt-3 text-red-300">{error}</p>}
        </div>
        {children}
        {/* Professions have rules of their own about records, and this follows none of them. */}
        <p className="mt-auto border-t border-gray-700 pt-4 text-sm text-gray-400">{t('groupsNotARecord')}</p>
      </main>
    </div>
  );
}
