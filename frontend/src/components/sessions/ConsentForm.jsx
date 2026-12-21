import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../../auth/AuthContext';
import { createConsent, getConsentTerm } from '../../api/sessionsApi';
import ConsentTerm from './ConsentTerm';
import { ACTION, FIELD, PRIMARY } from './styles';
import './sessions.css';

const LANGUAGES = [['pt', 'Português'], ['en', 'English'], ['es', 'Español'], ['fr', 'Français']];
const RELATIONSHIPS = [['mother', 'consentMother'], ['father', 'consentFather'], ['guardian', 'consentGuardian']];

function Field({ label, hint, children }) {
  return (
    <label className="flex flex-col gap-1.5 text-sm font-medium text-gray-200">
      {label}
      {children}
      {hint && <span className="font-normal text-gray-400">{hint}</span>}
    </label>
  );
}

function Check({ checked, onChange, children, ...rest }) {
  return (
    <label className="flex min-h-11 items-start gap-3 py-2 text-gray-100" {...rest}>
      <input
        type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)}
        className="mt-0.5 h-5 w-5 shrink-0 accent-cyan-600"
      />
      <span>{children}</span>
    </label>
  );
}

/**
 * Registering a child: who is asking, the term, the guardian's answer, and the
 * code they leave with. There is no field for the child's name, on purpose.
 *
 * @param participantCode  set to ask again for a child already registered.
 */
export default function ConsentForm({ participantCode = '', onDone, onCancel }) {
  const { t, i18n } = useTranslation();
  const { user } = useAuth();
  const [who, setWho] = useState({
    conductor: user?.name || '',
    contact: user?.email || '',
    language: LANGUAGES.find(([code]) => i18n.language.startsWith(code))?.[0] || 'pt',
    method: 'screen',
  });
  const [term, setTerm] = useState(null);
  // Nothing comes ticked or chosen: a default is not an answer.
  const [answer, setAnswer] = useState({
    acceptsRecording: false, acceptsHealthData: false, guardianName: '', relationship: '', childAssent: '', guardianChecked: false,
  });
  const [created, setCreated] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const change = (next) => setAnswer((a) => ({ ...a, ...next }));
  const childSaidNo = answer.childAssent === 'no';
  const complete = answer.acceptsRecording && answer.acceptsHealthData && answer.guardianName.trim()
    && answer.relationship && answer.childAssent && !childSaidNo && answer.guardianChecked;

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
      setTerm((await getConsentTerm({ conductor, contact, language })).term);
    });
  };
  const submit = (e) => {
    e.preventDefault();
    attempt(async () => {
      setCreated(await createConsent({
        ...who, ...answer, termVersion: term.version, ...(participantCode && { participantCode }),
      }));
    });
  };

  if (created) {
    return (
      <section aria-labelledby="consent-done" className="flex max-w-2xl flex-col gap-4">
        <h2 id="consent-done" className="text-xl font-bold">{t('consentDoneTitle', { code: created.participantCode })}</h2>
        <p className="text-gray-300">{t('consentDoneConductor', { code: created.participantCode })}</p>
        <div className="imprimir flex flex-col gap-2 rounded-xl border-2 border-cyan-700 p-5">
          <p className="font-semibold">{t('consentGuardianCode')}</p>
          <p data-testid="guardian-code" className="font-mono text-2xl font-bold tracking-wider">{created.guardianCode}</p>
          <p className="text-sm text-gray-300">
            {t('consentGuardianCodeHint', { address: `${window.location.origin}/minha-autorizacao` })}
          </p>
        </div>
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
          <Field label={t('consentMethod')} hint={who.method === 'paper' ? t('consentPaperHint') : ''}>
            <select className={FIELD} value={who.method} onChange={(e) => setWho({ ...who, method: e.target.value })}>
              <option value="screen">{t('consentMethodScreen')}</option>
              <option value="paper">{t('consentMethodPaper')}</option>
            </select>
          </Field>
          <div className="flex flex-wrap gap-2">
            <button type="submit" disabled={busy} className={PRIMARY}>{t('consentShowTerm')}</button>
            <button type="button" onClick={onCancel} className={ACTION}>{t('cancel')}</button>
          </div>
        </form>
      ) : (
        <form onSubmit={submit} className="flex flex-col gap-5">
          <div className="imprimir flex flex-col gap-4">
            <ConsentTerm term={term} />
            <div lang={term.language} className="flex flex-col">
              <Check checked={answer.acceptsRecording} onChange={(v) => change({ acceptsRecording: v })}>{term.checks[0]}</Check>
              <Check checked={answer.acceptsHealthData} onChange={(v) => change({ acceptsHealthData: v })}>{term.checks[1]}</Check>
            </div>
            <p className="hidden pt-10 leading-[3] print:block">
              {t('consentGuardianName')}: ______________________________________<br />
              {t('consentRelationship')}: ____________________ {t('consentDate')}: ____ / ____ / ______<br />
              {t('consentSignature')}: ______________________________________
            </p>
          </div>
          {who.method === 'paper' && (
            <button type="button" onClick={() => window.print()} className={`${ACTION} self-start`}>{t('sessionsPrint')}</button>
          )}

          <Field label={t('consentGuardianName')} hint={t('consentGuardianNameHint')}>
            <input maxLength={120} autoComplete="off" className={FIELD} value={answer.guardianName}
              onChange={(e) => change({ guardianName: e.target.value })} />
          </Field>
          <Field label={t('consentRelationship')}>
            <select className={FIELD} value={answer.relationship} onChange={(e) => change({ relationship: e.target.value })}>
              <option value="" disabled>{t('consentChoose')}</option>
              {RELATIONSHIPS.map(([value, label]) => <option key={value} value={value}>{t(label)}</option>)}
            </select>
          </Field>

          <fieldset className="flex flex-col gap-2 rounded-xl border border-gray-700 p-5">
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
          </fieldset>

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
