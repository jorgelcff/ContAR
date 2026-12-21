import React, { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import Header from '../components/ui/Header';
import ConsentForm from '../components/sessions/ConsentForm';
import ConsentTerm from '../components/sessions/ConsentTerm';
import SessionTimeline from '../components/sessions/SessionTimeline';
import WithdrawConsent from '../components/sessions/WithdrawConsent';
import { ACTION, DANGER, PRIMARY } from '../components/sessions/styles';
import { getStory } from '../api/sceneApi';
import {
  deleteSession, deleteStorySessions, exportSessions, getConsent, getSession, getSessionAccess, listParticipants,
  listSessions, revokeConsent,
} from '../api/sessionsApi';
import { recorder } from '../store/useRecording';
import { stripEmojis } from '../utils/text';
import { OUTCOME_LABELS, approximateTime, clock, download } from '../utils/sessionView';

const RELATIONSHIP = { mother: 'consentMother', father: 'consentFather', guardian: 'consentGuardian' };

function Participant({ participant, canRecord, playable, onStart, onRenew, onChanged }) {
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
          {canRecord && (active ? (
            <>
              <button type="button" disabled={!playable} onClick={() => onStart(participant, 'browser')} className={PRIMARY}>{t('sessionStartBrowser')}</button>
              <button type="button" disabled={!playable} onClick={() => onStart(participant, 'ar')} className={ACTION}>{t('sessionStartAr')}</button>
            </>
          ) : (
            <button type="button" onClick={() => onRenew(code)} className={ACTION}>{t('consentAskAgain')}</button>
          ))}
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
              relationship: consent.relationship ? t(RELATIONSHIP[consent.relationship]) : '—',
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

function SessionRow({ session, onDeleted }) {
  const { t, i18n } = useTranslation();
  const [events, setEvents] = useState(null);
  const [error, setError] = useState('');
  const when = approximateTime(session.startedAt, i18n.language);

  const toggle = async () => {
    if (events) { setEvents(null); return; }
    setError('');
    try { setEvents((await getSession(session.sessionId)).events); } catch { setError(t('sessionsErrorGeneric')); }
  };
  const remove = async () => {
    if (!window.confirm(t('sessionDeleteConfirm'))) return;
    setError('');
    try { await deleteSession(session.sessionId); onDeleted(); } catch { setError(t('sessionsErrorGeneric')); }
  };

  return (
    <li className="flex flex-col gap-3 border-t border-gray-700 py-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="font-semibold"><span className="font-mono">{session.participantCode}</span> · {when}</p>
          <p className="text-sm text-gray-400">
            {t(OUTCOME_LABELS[session.outcome])}
            {' · '}{clock(session.durationSeconds)}
            {' · '}{t('sessionScenesCompleted', { count: session.scenesCompleted })}
            {' · '}{t(session.mode === 'ar' ? 'sessionModeAr' : 'sessionModeBrowser')}
          </p>
        </div>
        <div className="flex gap-2">
          <button type="button" aria-expanded={Boolean(events)} onClick={toggle} className={ACTION}>{t('sessionTimeline')}</button>
          <button type="button" onClick={remove} className={DANGER}>{t('delete')}</button>
        </div>
      </div>
      {error && <p role="alert" className="text-sm text-red-300">{error}</p>}
      {events && <SessionTimeline events={events} />}
    </li>
  );
}

/** The recorded sessions of one story, and the children who may have them recorded. */
export default function SessionsPage() {
  const { storyId } = useParams();
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  // null: no form. '': a new child. A code: asking again for that one.
  const [asking, setAsking] = useState(null);

  const load = useCallback(() => Promise.race([
    // Coming back from a session, its last events may still be on their way,
    // and it would be listed as if it had never ended. Offline, they never are.
    recorder.settled, new Promise((resolve) => { setTimeout(resolve, 3000); }),
  ]).then(() => Promise.all([
    getStory(storyId), getSessionAccess(), listParticipants(), listSessions(storyId),
  ])).then(([story, access, { participants }, { sessions, total }]) => {
    setData({ story, canRecord: access.enabled, participants, sessions, total });
    setError('');
  }).catch(() => setError(t('sessionsErrorLoad'))), [storyId, t]);
  useEffect(() => { load(); }, [load]);

  const start = ({ consentId, participantCode }, mode) => {
    recorder.arm({ storyId, consentId, participantCode, mode });
    // Replaced, so the browser's "back" does not bring the child to this list.
    navigate(mode === 'ar' ? `/ar?mode=pseudo&storyId=${storyId}` : `/story/${storyId}`, { replace: true });
  };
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

        {asking !== null ? (
          <ConsentForm participantCode={asking} onDone={() => { setAsking(null); load(); }} onCancel={() => setAsking(null)} />
        ) : data && (
          <>
            <section aria-labelledby="participants">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 id="participants" className="text-xl font-bold">{t('participantsTitle')}</h2>
                {data.canRecord && (
                  <button type="button" onClick={() => setAsking('')} className={ACTION}>{t('participantNew')}</button>
                )}
              </div>
              <p className="mt-1 max-w-2xl text-sm text-gray-400">{t(data.canRecord ? 'participantsHint' : 'sessionsNotEnabled')}</p>
              {data.canRecord && !data.story.scenes?.length && <p className="mt-2 text-sm text-amber-300">{t('sessionsStoryEmpty')}</p>}
              <ul className="mt-4">
                {data.participants.map((p) => (
                  <Participant
                    key={p.consentId} participant={p} canRecord={data.canRecord} playable={data.story.scenes?.length > 0}
                    onStart={start} onRenew={setAsking} onChanged={load}
                  />
                ))}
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
                {data.sessions.map((s) => <SessionRow key={s.sessionId} session={s} onDeleted={load} />)}
              </ul>
            </section>
          </>
        )}
      </main>
    </div>
  );
}
