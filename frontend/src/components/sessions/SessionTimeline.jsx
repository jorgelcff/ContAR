import React from 'react';
import { useTranslation } from 'react-i18next';
import { EVENT_LABELS, clock, describeSettings } from '../../utils/sessionView';

/** What happened in one session, in order, by the time since it began. */
export default function SessionTimeline({ events }) {
  const { t, i18n } = useTranslation();
  if (!events.length) return <p className="text-sm text-gray-400">{t('sessionNoEvents')}</p>;

  return (
    <ol className="flex flex-col border-l-2 border-gray-700">
      {events.map((event, i) => {
        const before = events.slice(0, i).findLast((e) => e.type === 'settings')?.settings;
        const changes = event.type === 'settings' ? describeSettings(event.settings, before, t, i18n.language) : [];
        return (
          // By position: two events can be equal in every way, the second included.
          <li key={i} className="grid grid-cols-[4rem_1fr] gap-2 py-1.5 pl-4 text-sm">
            <span className="tabular-nums text-gray-400">{clock(event.t)}</span>
            <span className="text-gray-200">
              {t(EVENT_LABELS[event.type], { scene: event.scene + 1 })}
              {event.type === 'settings' && (
                <span className="text-gray-400"> {changes.length ? changes.join(', ') : t('sessionSettingsUsual')}</span>
              )}
            </span>
          </li>
        );
      })}
    </ol>
  );
}
