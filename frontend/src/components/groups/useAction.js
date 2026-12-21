import { useState } from 'react';
import { useTranslation } from 'react-i18next';

/**
 * One thing at a time, and what went wrong with it. `messages` names what a
 * given status means there; anything else is "did not work, try again".
 */
export function useAction() {
  const { t } = useTranslation();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const run = async (what, messages = {}) => {
    setBusy(true);
    setError('');
    try {
      await what();
      return true;
    } catch (err) {
      setError(t(messages[err?.response?.status] || 'sessionsErrorGeneric'));
      return false;
    } finally {
      setBusy(false);
    }
  };
  return { busy, error, run };
}
