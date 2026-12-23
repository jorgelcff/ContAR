import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../../auth/AuthContext';
import ConsentTerm from './ConsentTerm';
import { AcceptanceFields, Check, Field, GuardianCode, LANGUAGES, NO_ANSWER, answered, termLanguage } from './fields';
import { ACTION, FIELD, PRIMARY } from './styles';
import './sessions.css';

/**
 * Registering what a guardian signed on paper for a child in a group: who is
 * asking, the term, the guardian's answer, and the code they leave with. There
 * is no field for the child's name, on purpose. On a screen the guardian
 * answers on their own (InvitePage); consents of one account, outside a group,
 * are no longer taken (docs/mediacao.md).
 *
 * @param participantCode  the child's code in the group.
 * @param paper  { getTerm, submit }
 */
export default function ConsentForm({ participantCode = '', paper, onDone, onCancel }) {
  const { t, i18n } = useTranslation();
  const { user } = useAuth();
  const [who, setWho] = useState({
    conductor: user?.name || '',
    contact: user?.email || '',
    language: termLanguage(i18n.language),
    method: 'paper',
  });
  const [term, setTerm] = useState(null);
  // Nothing comes ticked or chosen: a default is not an answer.
  const [answer, setAnswer] = useState({
    ...NO_ANSWER, guardianChecked: false,
  });
  const [created, setCreated] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const change = (next) => setAnswer((a) => ({ ...a, ...next }));
  // The child is asked later, before their first session (components/groups/MediatedSession.jsx).
  const complete = answered(answer) && answer.guardianChecked;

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
      setTerm((await paper.getTerm({ conductor, contact, language })).term);
    });
  };
  const submit = (e) => {
    e.preventDefault();
    attempt(async () => {
      setCreated(await paper.submit({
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
          <p className="text-sm text-gray-300">{t('consentPaperHint')}</p>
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
          <button type="button" onClick={() => window.print()} className={`${ACTION} self-start`}>{t('sessionsPrint')}</button>

          <AcceptanceFields.Who answer={answer} change={change} />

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
