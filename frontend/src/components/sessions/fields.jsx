/* eslint-disable react-refresh/only-export-components */
import React from 'react';
import { useTranslation } from 'react-i18next';
import { FIELD } from './styles';

/** What the two ways of accepting share: on the mediator's screen or on the guardian's own. */
export const LANGUAGES = [['pt', 'Português'], ['en', 'English'], ['es', 'Español'], ['fr', 'Français']];
export const RELATIONSHIPS = { mother: 'consentMother', father: 'consentFather', guardian: 'consentGuardian' };

/** The app's language when the term exists in it. */
export const termLanguage = (language) => LANGUAGES.find(([code]) => String(language).startsWith(code))?.[0] || 'pt';

/** Nothing comes ticked or chosen: a default is not an answer. */
export const NO_ANSWER = { acceptsRecording: false, acceptsHealthData: false, guardianName: '', relationship: '' };
export const answered = (a) => Boolean(a.acceptsRecording && a.acceptsHealthData && a.guardianName.trim() && a.relationship);

export function Field({ label, hint, children }) {
  return (
    <label className="flex flex-col gap-1.5 text-sm font-medium text-gray-200">
      {label}
      {children}
      {hint && <span className="font-normal text-gray-400">{hint}</span>}
    </label>
  );
}

export function Check({ checked, onChange, children, ...rest }) {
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

/** Apart, because the boxes are printed with the term and the rest is not. */
export const AcceptanceFields = {
  Checks({ term, answer, change }) {
    return (
      <div lang={term.language} className="flex flex-col">
        <Check checked={answer.acceptsRecording} onChange={(v) => change({ acceptsRecording: v })}>{term.checks[0]}</Check>
        <Check checked={answer.acceptsHealthData} onChange={(v) => change({ acceptsHealthData: v })}>{term.checks[1]}</Check>
      </div>
    );
  },
  Who({ answer, change }) {
    const { t } = useTranslation();
    return (
      <>
        <Field label={t('consentGuardianName')} hint={t('consentGuardianNameHint')}>
          <input maxLength={120} autoComplete="off" className={FIELD} value={answer.guardianName}
            onChange={(e) => change({ guardianName: e.target.value })} />
        </Field>
        <Field label={t('consentRelationship')}>
          <select className={FIELD} value={answer.relationship} onChange={(e) => change({ relationship: e.target.value })}>
            <option value="" disabled>{t('consentChoose')}</option>
            {Object.entries(RELATIONSHIPS).map(([value, label]) => <option key={value} value={value}>{t(label)}</option>)}
          </select>
        </Field>
      </>
    );
  },
};

/** The one time the guardian's code is on a screen. */
export function GuardianCode({ code }) {
  const { t } = useTranslation();
  return (
    <div className="imprimir flex flex-col gap-2 rounded-xl border-2 border-cyan-700 p-5">
      <p className="font-semibold">{t('consentGuardianCode')}</p>
      <p data-testid="guardian-code" className="font-mono text-2xl font-bold tracking-wider">{code}</p>
      <p className="text-sm text-gray-300">
        {t('consentGuardianCodeHint', { address: `${window.location.origin}/minha-autorizacao` })}
      </p>
    </div>
  );
}
