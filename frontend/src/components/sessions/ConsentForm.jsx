import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../../auth/AuthContext';
import { createConsent, getConsentTerm } from '../../api/sessionsApi';
import ConsentTerm from './ConsentTerm';
import { AcceptanceFields, Check, Field, GuardianCode, LANGUAGES, NO_ANSWER, answered, termLanguage } from './fields';
import { ACTION, FIELD, PRIMARY } from './styles';
import './sessions.css';

/**
 * Registering a child: who is asking, the term, the guardian's answer, and the
 * code they leave with. There is no field for the child's name, on purpose.
 *
 * @param participantCode  set to ask again for a child already registered.
 * @param paper  { getTerm, submit }: for a child in a group, where the screen is
 *   the guardian's own (InvitePage) and this is only for what was signed.
 */
export default function ConsentForm({ participantCode = '', paper, onDone, onCancel }) {
  const { t, i18n } = useTranslation();
  const { user } = useAuth();
  const [who, setWho] = useState({
    conductor: user?.name || '',
    contact: user?.email || '',
    language: termLanguage(i18n.language),
    method: paper ? 'paper' : 'screen',
  });
  const [term, setTerm] = useState(null);
  // Nothing comes ticked or chosen: a default is not an answer.
  const [answer, setAnswer] = useState({
    ...NO_ANSWER, childAssent: '', guardianChecked: false,
  });
  const [created, setCreated] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const change = (next) => setAnswer((a) => ({ ...a, ...next }));
  const childSaidNo = answer.childAssent === 'no';
  const complete = answered(answer) && answer.guardianChecked && (paper || (answer.childAssent && !childSaidNo));

  const attempt = async (what) => {
    setBusy(true);
    setError('');
    try {
      await what();
    } catch (err) {
      setError(t(err?.response?.status === 409 ? 'consentTermChanged' : 'sessionsErrorGeneric'));
    } finally {
      setBusy(false);
    }
  };
  const readTerm = (e) => {
    e.preventDefault();
    attempt(async () => {
      const { conductor, contact, language } = who;
      setTerm((await (paper?.getTerm || getConsentTerm)({ conductor, contact, language })).term);
    });
  };
  const submit = (e) => {
    e.preventDefault();
    attempt(async () => {
      setCreated(await (paper?.submit || createConsent)({
        ...who, ...answer, termVersion: term.version, ...(participantCode && { participantCode }),
      }));
    });
  };

  if (created) {
    return (
      <section aria-labelledby="consent-done" className="flex max-w-2xl flex-col gap-4">
        <h2 id="consent-done" className="text-xl font-bold">{t('consentDoneTitle', { code: participantCode || created.participantCode })}</h2>
        <p className="text-gray-300">{t('consentDoneConductor', { code: participantCode || created.participantCode })}</p>
        <GuardianCode code={created.guardianCode} />
        <p className="text-sm text-amber-300">{t('consentCodeOnce')}</p>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => window.print()} className={ACTION}>{t('sessionsPrint')}</button>
          <button type="button" onClick={onDone} className={PRIMARY}>{t('consentCodeDelivered')}</button>
        </div>
      </section>
    );
  }

  return (
    <section aria-labelledby="consent-title" className="flex max-w-2xl flex-col gap-5">
      <h2 id="consent-title" className="text-xl font-bold">
        {participantCode ? t('consentRenewTitle', { code: participantCode }) : t('consentNewTitle')}
      </h2>

      {!term ? (
        <form onSubmit={readTerm} className="flex flex-col gap-4">
          <p className="text-gray-300">{t('consentBefore')}</p>
          <p className="border-l-4 border-amber-500 pl-4 text-sm text-gray-200">{t('consentResearch')}</p>
          <Field label={t('consentConductor')} hint={t('consentConductorHint')}>
            <input required maxLength={120} className={FIELD} value={who.conductor}
              onChange={(e) => setWho({ ...who, conductor: e.target.value })} />
          </Field>
          <Field label={t('consentContact')}>
            <input required maxLength={120} className={FIELD} value={who.contact}
              onChange={(e) => setWho({ ...who, contact: e.target.value })} />
          </Field>
          <Field label={t('consentLanguage')}>
            <select className={FIELD} value={who.language} onChange={(e) => setWho({ ...who, language: e.target.value })}>
              {LANGUAGES.map(([code, name]) => <option key={code} value={code} lang={code}>{name}</option>)}
            </select>
          </Field>
          {paper ? <p className="text-sm text-gray-300">{t('consentPaperHint')}</p> : <Field label={t('consentMethod')} hint={who.method === 'paper' ? t('consentPaperHint') : ''}>
            <select className={FIELD} value={who.method} onChange={(e) => setWho({ ...who, method: e.target.value })}>
              <option value="screen">{t('consentMethodScreen')}</option>
              <option value="paper">{t('consentMethodPaper')}</option>
            </select>
          </Field>}
          <div className="flex flex-wrap gap-2">
            <button type="submit" disabled={busy} className={PRIMARY}>{t('consentShowTerm')}</button>
            <button type="button" onClick={onCancel} className={ACTION}>{t('cancel')}</button>
          </div>
        </form>
      ) : (
        <form onSubmit={submit} className="flex flex-col gap-5">
          <div className="imprimir flex flex-col gap-4">
            <ConsentTerm term={term} />
            <AcceptanceFields.Checks term={term} answer={answer} change={change} />
            <p className="hidden pt-10 leading-[3] print:block">
              {t('consentGuardianName')}: ______________________________________<br />
              {t('consentRelationship')}: ____________________ {t('consentDate')}: ____ / ____ / ______<br />
              {t('consentSignature')}: ______________________________________
            </p>
          </div>
          {who.method === 'paper' && (
            <button type="button" onClick={() => window.print()} className={`${ACTION} self-start`}>{t('sessionsPrint')}</button>
          )}

          <AcceptanceFields.Who answer={answer} change={change} />

          {!paper && <fieldset className="flex flex-col gap-2 rounded-xl border border-gray-700 p-5">
            <legend className="px-2 font-semibold">{t('consentChildTitle')}</legend>
            <p lang={term.language} className="text-lg leading-relaxed text-white">{term.child}</p>
            {[['yes', 'consentChildYes'], ['no', 'consentChildNo'], ['not_possible', 'consentChildNotPossible']].map(([value, label]) => (
              <label key={value} className="flex min-h-11 items-center gap-3">
                <input type="radio" name="child-assent" checked={answer.childAssent === value}
                  onChange={() => change({ childAssent: value })} className="h-5 w-5 accent-cyan-600" />
                {t(label)}
              </label>
            ))}
            {childSaidNo && <p role="status" className="text-amber-300">{t('consentChildSaidNo')}</p>}
          </fieldset>}

          <Check checked={answer.guardianChecked} onChange={(v) => change({ guardianChecked: v })}>{t('consentGuardianChecked')}</Check>

          <div className="flex flex-wrap gap-2">
            <button type="submit" disabled={busy || !complete} className={PRIMARY}>{t('consentSubmit')}</button>
            <button type="button" onClick={onCancel} className={ACTION}>{t('cancel')}</button>
          </div>
        </form>
      )}
      {error && <p role="alert" className="text-red-300">{error}</p>}
    </section>
  );
}
