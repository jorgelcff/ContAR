import React from 'react';
import { useTranslation } from 'react-i18next';

/** Over the stage while the character downloads. `progress` is 0 to 100, or null when unknown. */
export function LoadingNotice({ progress }) {
  const { t } = useTranslation();
  return (
    <div className="absolute inset-0 z-30 flex items-center justify-center bg-gray-900/75 pointer-events-none">
      <div className="flex flex-col items-center gap-4">
        <div className="relative">
          <div className="h-16 w-16 animate-spin rounded-full border-4 border-cyan-400 border-t-transparent" />
          <span className="absolute inset-0 flex items-center justify-center text-cyan-400 select-none">
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeLinejoin="round"
              className="w-7 h-7"
            >
              <path d="M12 12a4 4 0 1 0-4-4 4 4 0 0 0 4 4Zm-7 7a7 7 0 0 1 14 0" />
            </svg>
          </span>
        </div>
        <p className="text-sm text-cyan-200 font-medium">
          {t('viewerLoadingAvatar')}
        </p>
        <p className="text-xs tabular-nums text-gray-400">
          {progress === null ? t('loadingTakesSeconds') : `${progress}%`}
        </p>
      </div>
    </div>
  );
}

export function LoadErrorNotice({ error }) {
  const { t } = useTranslation();
  return (
    <div className="absolute top-3 left-3 right-3 z-20 rounded-xl border border-red-700/60 bg-red-950/90 px-4 py-3 text-sm text-red-200 flex items-start gap-2">
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
        className="w-5 h-5 shrink-0 text-red-400"
      >
        <path d="M12 3 2 20h20L12 3Z" />
        <path d="M12 9v5m0 3h.01" />
      </svg>
      <div>
        <p className="font-medium">{t('canvasAvatarFailed')}</p>
        <p className="text-xs text-red-300/80 mt-0.5">{error}</p>
      </div>
    </div>
  );
}
