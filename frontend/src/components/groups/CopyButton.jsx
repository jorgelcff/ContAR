import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ACTION } from '../sessions/styles';

export default function CopyButton({ text, children }) {
  const { t } = useTranslation();
  const [result, setResult] = useState('');
  const copy = async () => {
    // Refused without a permission or outside https; the text is on screen anyway.
    try { await navigator.clipboard.writeText(text); setResult('groupCopied'); } catch { setResult('groupCopyFailed'); }
    setTimeout(() => setResult(''), 4000);
  };
  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      <button type="button" onClick={copy} className={ACTION}>{children}</button>
      <span role="status" className="text-sm text-gray-300">{result && t(result)}</span>
    </span>
  );
}
