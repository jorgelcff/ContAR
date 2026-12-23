import React, { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import Header from '../components/ui/Header';
import ConsentTerm from '../components/sessions/ConsentTerm';
import SessionRow from '../components/sessions/SessionRow';
import WithdrawConsent from '../components/sessions/WithdrawConsent';
import { RELATIONSHIPS } from '../components/sessions/fields';
import { ACTION, DANGER } from '../components/sessions/styles';
import { getStory } from '../api/sceneApi';
import {
  deleteSession, deleteStorySessions, exportSessions, getConsent, getSession, listParticipants, listSessions, revokeConsent,
} from '../api/sessionsApi';
import { stripEmojis } from '../utils/text';
import { download } from '../utils/sessionView';

function Participant({ participant, onChanged }) {
  const { t, i18n } = useTranslation();
  const [consent, setConsent] = useState(null);
  const [withdrawing, setWithdrawing] = useState(false);
  const [error, setError] = useState('');
  const { participantCode: code, consentId, active, revokedAt, sessionCount } = participant;

  const toggleConsent = async () => {
    if (consent) { setConsent(null); return; }
    setError('');
    try { setConsent(await getConsent(consentId)); } catch { setError(t('sessionsErrorGeneric')); }
  };

  return (
    <li aria-label={code} className="flex flex-col gap-3 border-t border-gray-700 py-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="font-mono text-xl font-bold">{code}</p>
          <p className="text-sm text-gray-400">
            {t(active ? 'participantActive' : revokedAt ? 'participantStopped' : 'participantOldTerm')}
            {' · '}{t('participantSessions', { count: sessionCount })}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" aria-expanded={Boolean(consent)} onClick={toggleConsent} className={ACTION}>{t('consentView')}</button>
          <button type="button" aria-expanded={withdrawing} onClick={() => setWithdrawing((v) => !v)} className={DANGER}>
            {t(revokedAt ? 'consentErase' : 'consentWithdraw')}
          </button>
        </div>
      </div>
      {error && <p role="alert" className="text-sm text-red-300">{error}</p>}
      {withdrawing && (
        <WithdrawConsent
          alreadyStopped={Boolean(revokedAt)}
          onWithdraw={async (keep) => { await revokeConsent(consentId, keep); setWithdrawing(false); setConsent(null); onChanged(); }}
          onCancel={() => setWithdrawing(false)}
        />
      )}
      {consent && (
        <div className="flex max-w-2xl flex-col gap-3">
          <p className="text-sm text-gray-200">
            {t('consentGivenBy', {
              name: consent.guardianName || '—',
              relationship: consent.relationship ? t(RELATIONSHIPS[consent.relationship]) : '—',
              date: new Date(consent.acceptedAt).toLocaleDateString(i18n.language),
              method: t(consent.method === 'paper' ? 'consentMethodPaper' : 'consentMethodScreen'),
            })}
          </p>
          <ConsentTerm term={consent.term} />
        </div>
      )}
    </li>
  );
}

/**
 * The sessions of one story recorded before the groups, and the children they
 * were recorded for (docs/sessoes-lgpd.md). Nothing is added here any more: a
 * child's session is now a group's, started from the child's page. What was
 * kept can still be read, exported, erased and withdrawn.
 */
export default function SessionsPage() {
  const { storyId } = useParams();
  const { t } = useTranslation();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');

  const load = useCallback(() => Promise.all([
    getStory(storyId), listParticipants(), listSessions(storyId),
  ]).then(([story, { participants }, { sessions, total }]) => {
    setData({ story, participants, sessions, total });
    setError('');
  }).catch(() => setError(t('sessionsErrorLoad'))), [storyId, t]);
  useEffect(() => { load(); }, [load]);

  const exportAs = async (format) => {
    try {
      const content = await exportSessions(storyId, format);
      if (format === 'csv') download('contar-sessoes.csv', content, 'text/csv');
      else download('contar-sessoes.json', JSON.stringify(content, null, 2), 'application/json');
    } catch { setError(t('sessionsErrorGeneric')); }
  };
  const removeAll = async () => {
    if (!window.confirm(t('sessionsDeleteAllConfirm', { count: data.total }))) return;
    try { await deleteStorySessions(storyId); await load(); } catch { setError(t('sessionsErrorGeneric')); }
  };

  return (
    <div className="flex min-h-dvh flex-col bg-gray-900 text-white">
      <Header />
      <main className="mx-auto flex w-full max-w-4xl flex-1 flex-col gap-8 px-4 py-8 md:px-8">
        <div>
          <Link to="/stories" className="text-sm font-medium text-cyan-300 underline-offset-4 hover:underline">{t('sessionsBack')}</Link>
          <h1 className="mt-2 text-3xl font-bold">{t('sessionsTitle')}</h1>
          <p className="mt-1 text-gray-400">{data ? stripEmojis(data.story.metadata?.title) : '…'}</p>
        </div>
        {error && <p role="alert" className="text-red-300">{error}</p>}

        {data && (
          <>
            <section aria-labelledby="participants">
              <h2 id="participants" className="text-xl font-bold">{t('participantsTitle')}</h2>
              <p className="mt-1 max-w-2xl text-sm text-gray-400">{t('sessionsLegacyHint')}</p>
              <ul className="mt-4">
                {data.participants.map((p) => <Participant key={p.consentId} participant={p} onChanged={load} />)}
              </ul>
            </section>

            <section aria-labelledby="sessions">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 id="sessions" className="text-xl font-bold">{t('sessionsOfStory')}</h2>
                {data.total > 0 && (
                  <div className="flex flex-wrap gap-2">
                    <button type="button" onClick={() => exportAs('csv')} className={ACTION}>{t('sessionsExport', { format: 'CSV' })}</button>
                    <button type="button" onClick={() => exportAs('json')} className={ACTION}>{t('sessionsExport', { format: 'JSON' })}</button>
                    <button type="button" onClick={removeAll} className={DANGER}>{t('sessionsDeleteAll')}</button>
                  </div>
                )}
              </div>
              <p className="mt-1 max-w-2xl text-sm text-gray-400">{t(data.total ? 'sessionsHint' : 'sessionsEmpty')}</p>
              {data.total > data.sessions.length && (
                <p className="mt-1 text-sm text-amber-300">{t('sessionsPartial', { shown: data.sessions.length, total: data.total })}</p>
              )}
              <ul className="mt-4">
                {data.sessions.map((s) => (
                  <SessionRow
                    key={s.sessionId} session={s} label={<span className="font-mono">{s.participantCode}</span>}
                    loadOne={() => getSession(s.sessionId)} onDelete={async () => { await deleteSession(s.sessionId); await load(); }}
                  />
                ))}
              </ul>
            </section>
          </>
        )}
      </main>
    </div>
  );
}
