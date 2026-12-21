import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import Header from '../components/ui/Header';
import ConsentTerm from '../components/sessions/ConsentTerm';
import Progress from '../components/groups/Progress';
import SessionTimeline from '../components/sessions/SessionTimeline';
import WithdrawConsent from '../components/sessions/WithdrawConsent';
import { ACTION, DANGER, FIELD, PRIMARY } from '../components/sessions/styles';
import { guardianExport, guardianRevoke, guardianView } from '../api/sessionsApi';
import { approximateTime, clock, describeSettings, download } from '../utils/sessionView';
import '../components/sessions/sessions.css';

/**
 * Where a guardian sees, takes away and withdraws, with the code they were
 * given and no account — so that none of it depends on asking whoever collects.
 *
 * The code stays in this page's memory: not in the address, not on the device.
 */
export default function GuardianPage() {
  const { t, i18n } = useTranslation();
  // In a group there is more to see: who the mediators are, settings, stories.
  const say = (fields) => describeSettings(fields, null, t, i18n.language);
  const [code, setCode] = useState('');
  const [data, setData] = useState(null);
  const [withdrawing, setWithdrawing] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const open = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    setMessage('');
    try {
      setData(await guardianView(code));
    } catch (err) {
      const status = err?.response?.status;
      setError(t(status === 404 ? 'guardianWrongCode' : status === 429 ? 'guardianTooMany' : 'sessionsErrorGeneric'));
    } finally {
      setBusy(false);
    }
  };
  const takeAway = async () => {
    setError('');
    try {
      download('contar-registros.json', JSON.stringify(await guardianExport(code), null, 2), 'application/json');
    } catch { setError(t('sessionsErrorGeneric')); }
  };
  const withdraw = async (keep) => {
    await guardianRevoke(code, keep);
    setWithdrawing(false);
    if (keep) {
      setData(await guardianView(code));
      setMessage(t('guardianStopped'));
    } else {
      setData(null);
      setCode('');
      setMessage(t('guardianErased'));
    }
  };

  return (
    <div className="flex min-h-dvh flex-col bg-gray-900 text-white">
      <Header />
      <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col gap-6 px-4 py-8 md:px-6">
        <div>
          <h1 className="text-3xl font-bold">{t('guardianTitle')}</h1>
          <p className="mt-2 text-gray-300">{t('guardianIntro')}</p>
        </div>
        {message && <p role="status" className="text-emerald-400">{message}</p>}
        {error && <p role="alert" className="text-red-300">{error}</p>}

        {!data ? (
          <form onSubmit={open} className="flex flex-col gap-3">
            <label className="flex flex-col gap-1.5 font-medium">
              {t('consentGuardianCode')}
              <input
                required autoComplete="off" autoCapitalize="characters" spellCheck="false" placeholder="XXXX-XXXX-XXXX"
                value={code} onChange={(e) => setCode(e.target.value)} className={`${FIELD} font-mono text-lg uppercase tracking-wider`}
              />
            </label>
            <button type="submit" disabled={busy} className={`${PRIMARY} self-start`}>{t('guardianOpen')}</button>
            <p className="text-sm text-gray-400">{t('guardianLost')}</p>
          </form>
        ) : (
          <>
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={takeAway} className={ACTION}>{t('guardianDownload')}</button>
              <button type="button" onClick={() => window.print()} className={ACTION}>{t('sessionsPrint')}</button>
              <button type="button" aria-expanded={withdrawing} onClick={() => setWithdrawing((v) => !v)} className={DANGER}>
                {t(data.revokedAt ? 'consentErase' : 'consentWithdraw')}
              </button>
            </div>
            {withdrawing && (
              <WithdrawConsent alreadyStopped={Boolean(data.revokedAt)} onWithdraw={withdraw} onCancel={() => setWithdrawing(false)} />
            )}
            <div className="imprimir flex flex-col gap-6">
              <section>
                <h2 className="text-xl font-bold">{t('guardianChild', { code: data.participantCode })}</h2>
                <p className="mt-1 text-gray-300">
                  {t(data.pending ? 'guardianPending' : data.active ? 'participantActive' : data.revokedAt ? 'participantStopped' : 'participantOldTerm')}
                  {' · '}{data.guardianName}{', '}{new Date(data.acceptedAt).toLocaleDateString(i18n.language)}
                </p>
              </section>
              {data.mediators && (
                <section>
                  <h2 className="text-xl font-bold">{t('guardianMediators')}</h2>
                  <p className="mt-1 text-gray-300">{t('guardianMediatorsHint')}</p>
                  <ul className="mt-3 flex flex-col gap-2">
                    {data.mediators.map((m) => (
                      <li key={`${m.name}${m.joinedAt}`} className={m.isNew ? 'border-l-4 border-amber-500 pl-3' : ''}>
                        <b>{m.name}</b>
                        {m.isNew && <span className="text-amber-300"> · {t('guardianMediatorNew', { date: new Date(m.joinedAt).toLocaleDateString(i18n.language) })}</span>}
                      </li>
                    ))}
                  </ul>
                </section>
              )}
              {data.progress && (
                <section>
                  <h2 className="text-xl font-bold">{t('progressTitle')}</h2>
                  <Progress progress={data.progress} />
                </section>
              )}
              {data.active && data.stories && (
                <section>
                  <h2 className="text-xl font-bold">{t('profileTitle')}</h2>
                  <p className="mt-1 text-gray-300">{data.settings && say(data.settings).join(', ') || t('profileNone')}</p>
                  <h2 className="mt-6 text-xl font-bold">{t('groupStories')}</h2>
                  {data.stories.length
                    ? <ul className="mt-1 list-disc pl-5 text-gray-300">{data.stories.map((title, i) => <li key={i}>{title || '—'}</li>)}</ul>
                    : <p className="mt-1 text-gray-300">{t('groupStoriesNone')}</p>}
                </section>
              )}
              {!data.pending && <section>
                <h2 className="text-xl font-bold">{t('sessionsTitle')}</h2>
                {!data.sessions.length && <p className="mt-1 text-gray-300">{t('guardianNoSessions')}</p>}
                {data.sessions.map((s) => (
                  <article key={s.sessionId} className="mt-4 flex flex-col gap-2 border-t border-gray-700 pt-4">
                    <h3 className="font-semibold">
                      {s.storyTitle || '—'} · {approximateTime(s.startedAt, i18n.language)} · {clock(s.durationSeconds)}
                    </h3>
                    <SessionTimeline events={s.events} />
                  </article>
                ))}
              </section>}
              <section className="flex flex-col gap-3">
                <h2 className="text-xl font-bold">{t('guardianTerm')}</h2>
                <ConsentTerm term={data.term} />
              </section>
            </div>
          </>
        )}
      </main>
    </div>
  );
}
