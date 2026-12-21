import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { OUTCOME_LABELS, approximateTime, clock } from '../../utils/sessionView';
import SessionTimeline from './SessionTimeline';
import { ACTION, DANGER } from './styles';

/**
 * @param label     what sets it apart in its list: the child's code, or the story.
 * @param loadOne   () => the session with its events.
 * @param onDelete  left out for whoever may not.
 */
export default function SessionRow({ session, label, loadOne, onDelete }) {
  const { t, i18n } = useTranslation();
  const [events, setEvents] = useState(null);
  const [error, setError] = useState('');

  const toggle = async () => {
    if (events) { setEvents(null); return; }
    setError('');
    try { setEvents((await loadOne()).events); } catch { setError(t('sessionsErrorGeneric')); }
  };
  const remove = async () => {
    if (!window.confirm(t('sessionDeleteConfirm'))) return;
    setError('');
    try { await onDelete(); } catch { setError(t('sessionsErrorGeneric')); }
  };

  return (
    <li className="flex flex-col gap-3 border-t border-gray-700 py-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="font-semibold">{label} · {approximateTime(session.startedAt, i18n.language)}</p>
          <p className="text-sm text-gray-400">
            {t(OUTCOME_LABELS[session.outcome])}
            {' · '}{clock(session.durationSeconds)}
            {' · '}{t('sessionScenesCompleted', { count: session.scenesCompleted })}
            {' · '}{t(session.mode === 'ar' ? 'sessionModeAr' : 'sessionModeBrowser')}
          </p>
        </div>
        <div className="flex gap-2">
          <button type="button" aria-expanded={Boolean(events)} onClick={toggle} className={ACTION}>{t('sessionTimeline')}</button>
          {onDelete && <button type="button" onClick={remove} className={DANGER}>{t('delete')}</button>}
        </div>
      </div>
      {error && <p role="alert" className="text-sm text-red-300">{error}</p>}
      {events && <SessionTimeline events={events} />}
    </li>
  );
}
