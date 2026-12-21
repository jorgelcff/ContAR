import React, { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { acceptInvite, declineInvite, viewInvite } from '../api/groupsApi';
import { useAction } from '../components/groups/useAction';
import ConsentTerm from '../components/sessions/ConsentTerm';
import { AcceptanceFields, Field, GuardianCode, LANGUAGES, NO_ANSWER, answered, termLanguage } from '../components/sessions/fields';
import { ACTION, FIELD, PRIMARY } from '../components/sessions/styles';
import Header from '../components/ui/Header';
import { codeFromHash } from '../utils/groupView';
import '../components/sessions/sessions.css';

const GONE = { 404: 'invitePageGone', 409: 'invitePageChanged', 429: 'guardianTooMany' };

/**
 * Where a guardian reads and answers, on their own phone and with no account.
 * Saying no is as close at hand as saying yes, and costs nothing.
 *
 * The code arrives after the #, is taken off the address at once — the phone may
 * be shared, and the history stays — and lives only in this page.
 */
export default function InvitePage() {
  const { t, i18n } = useTranslation();
  const { hash, pathname } = useLocation();
  const navigate = useNavigate();
  const [code, setCode] = useState(() => codeFromHash(hash));
  const [typed, setTyped] = useState('');
  const [invite, setInvite] = useState(null);
  const [answer, setAnswer] = useState(NO_ANSWER);
  // 'declined', or what came back from accepting: the guardian's code is in it.
  const [done, setDone] = useState(null);
  const { busy, error, run } = useAction();
  const language = termLanguage(i18n.language);

  useEffect(() => { if (hash) navigate(pathname, { replace: true }); }, [hash, pathname, navigate]);
  useEffect(() => {
    // Once answered the invite is gone, and changing the language must not say so.
    if (!code || done) return undefined;
    let current = true;
    run(async () => {
      const found = await viewInvite(code, language);
      if (!current) return;
      setInvite(found);
      // Another language is another text: what was ticked was the one before.
      setAnswer((a) => ({ ...a, acceptsRecording: false, acceptsHealthData: false }));
    }, GONE).then((ok) => {
      // Back to typing the code: it may have been cut short on its way.
      if (!ok && current) { setTyped(code); setCode(''); setInvite(null); }
    });
    return () => { current = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `run` is new every time; this is about the code and the language
  }, [code, language]);

  const change = (next) => setAnswer((a) => ({ ...a, ...next }));
  const accept = (e) => {
    e.preventDefault();
    run(async () => setDone(await acceptInvite({ code, ...answer, language: invite.term.language, termVersion: invite.term.version })), GONE);
  };
  const decline = () => window.confirm(t('invitePageDeclineConfirm'))
    && run(async () => { await declineInvite(code); setDone('declined'); }, GONE);

  const body = () => {
    if (done === 'declined') return <p role="status" className="text-lg">{t('invitePageDeclined')}</p>;
    if (done) {
      return (
        <section aria-labelledby="accepted" className="flex flex-col gap-4">
          <h2 id="accepted" className="text-xl font-bold">{t('invitePageAccepted')}</h2>
          <p className="text-gray-300">{t('invitePageNext')}</p>
          <GuardianCode code={done.guardianCode} />
          <p className="text-amber-300">{t('invitePageKeepCode')}</p>
          <div className="flex flex-wrap items-center gap-4">
            <button type="button" onClick={() => window.print()} className={ACTION}>{t('sessionsPrint')}</button>
            <Link to="/minha-autorizacao" className="font-medium text-cyan-300 underline">{t('guardianTitle')}</Link>
          </div>
        </section>
      );
    }
    if (!invite) {
      if (code) return <p role="status">{t('invitePageOpening')}</p>;
      return (
        <form onSubmit={(e) => { e.preventDefault(); setCode(typed.trim()); }} className="flex flex-col gap-3">
          <Field label={t('invitePageCode')} hint={t('invitePageCodeHint')}>
            <input
              required autoComplete="off" autoCapitalize="characters" spellCheck="false" placeholder="XXXX-XXXX-XXXX"
              value={typed} onChange={(e) => setTyped(e.target.value)} className={`${FIELD} font-mono text-lg uppercase tracking-wider`}
            />
          </Field>
          <button type="submit" className={`${PRIMARY} self-start`}>{t('guardianOpen')}</button>
        </form>
      );
    }
    return (
      <form onSubmit={accept} className="flex flex-col gap-6">
        <p>{t('invitePageIntro', { code: invite.participantCode })}</p>
        <Field label={t('consentLanguage')}>
          <select className={FIELD} value={language} onChange={(e) => i18n.changeLanguage(e.target.value)}>
            {LANGUAGES.map(([value, name]) => <option key={value} value={value} lang={value}>{name}</option>)}
          </select>
        </Field>
        <ConsentTerm term={invite.term} />
        <AcceptanceFields.Checks term={invite.term} answer={answer} change={change} />
        <AcceptanceFields.Who answer={answer} change={change} />
        <div className="flex flex-wrap gap-3">
          <button type="submit" disabled={busy || !answered(answer)} className={PRIMARY}>{t('invitePageAccept')}</button>
          <button type="button" disabled={busy} onClick={decline} className={ACTION}>{t('invitePageDecline')}</button>
        </div>
        <p className="text-sm text-gray-400">{t('invitePageDeclineHint')}</p>
      </form>
    );
  };

  return (
    <div className="flex min-h-dvh flex-col bg-gray-900 text-white">
      <Header />
      <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col gap-6 px-4 py-8 md:px-6">
        <h1 className="text-3xl font-bold">{t('invitePageTitle')}</h1>
        {error && <p role="alert" className="text-red-300">{error}</p>}
        {body()}
      </main>
    </div>
  );
}
