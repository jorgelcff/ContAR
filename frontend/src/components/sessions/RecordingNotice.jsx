import React from 'react';
import { useTranslation } from 'react-i18next';
import { recorder, useIsGuided, useRecording } from '../../store/useRecording';

/**
 * Says that this is being recorded, for as long as it is, with the way out
 * right beside it. Nothing at all for everyone else, which is nearly everyone.
 */
export default function RecordingNotice({ storyId, className = '' }) {
  const { t } = useTranslation();
  const guided = useIsGuided(storyId);
  const { status, participantCode, offline } = useRecording();
  if (!guided) return null;

  const live = status === 'armed' || status === 'recording';
  const text = live
    ? t(offline ? 'recordingOffline' : status === 'armed' ? 'recordingArmed' : 'recordingOn', { code: participantCode })
    : t({ stopped: 'recordingStopped', ended: 'recordingEnded', refused: 'recordingRefused' }[status]);

  return (
    <div
      className={`pointer-events-auto flex min-h-11 items-center justify-between gap-3 bg-gray-950 px-4 text-sm text-gray-100 ${className}`}
      // Over the stage a tap moves the story on; this one is not for the story.
      onClick={(e) => e.stopPropagation()}
    >
      <p role="status" className="flex items-center gap-2 py-1.5">
        {live && <span aria-hidden="true" className={`h-2.5 w-2.5 shrink-0 rounded-full ${offline ? 'bg-amber-400' : 'bg-red-500'}`} />}
        {text}
      </p>
      {live && (
        <button
          type="button"
          onClick={() => recorder.stop()}
          className="min-h-11 shrink-0 font-semibold text-white underline underline-offset-4"
        >
          {t('recordingStop')}
        </button>
      )}
    </div>
  );
}
