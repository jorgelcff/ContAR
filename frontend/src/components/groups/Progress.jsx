import React from 'react';
import { useTranslation } from 'react-i18next';

/**
 * What happened, never how well: no score, no goal, no other child. A pause can
 * be difficulty, interest or the doorbell, and nothing here knows which.
 */
export default function Progress({ progress }) {
  const { t } = useTranslation();
  if (!progress.sessions) return <p className="mt-1 text-gray-300">{t('progressNone')}</p>;
  const place = ({ storyTitle, scene, count }) => ({ story: storyTitle || t('storyUnavailable'), scene: scene + 1, count });
  return (
    <div className="mt-2 flex flex-col gap-1 text-gray-200">
      <p>{t('participantSessions', { count: progress.sessions })} · {t('progressCompleted', { count: progress.storiesCompleted })}</p>
      {progress.pausedMostAt && <p>{t('progressPaused', place(progress.pausedMostAt))}</p>}
      {progress.leftMostAt && <p>{t('progressLeft', place(progress.leftMostAt))}</p>}
      <p className="mt-1 max-w-2xl text-sm text-gray-400">{t('progressHint')}</p>
    </div>
  );
}
