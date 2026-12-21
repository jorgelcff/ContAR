import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import Icon from '../ui/Icon';
import './player.css';

/**
 * What a story shows when it has stopped for the visitor to decide: go on, or
 * hear the scene again. Nothing here runs out — that is the point of it.
 *
 * @param playback  what usePlayback returned.
 * @param inRow  side by side, for a control bar, where a tall pair of buttons
 *   would cover the narrator's face.
 */
export default function PlayerPrompt({ playback, inRow = false, className = '' }) {
  const { t } = useTranslation();
  const { isWaiting, isLastScene, next, togglePlay } = playback;
  const goOnRef = useRef(null);
  // So a keyboard, or a switch that acts as one, can answer straight away.
  useEffect(() => {
    if (isWaiting) goOnRef.current?.focus({ preventScroll: true });
  }, [isWaiting]);
  if (!isWaiting) return null;

  return (
    <div className={`decisao ${inRow ? 'decisao-linha' : ''} ${className}`} role="group" onClick={(e) => e.stopPropagation()}>
      <button type="button" ref={goOnRef} onClick={next} className="decisao-seguir">
        {t(isLastScene ? 'playerFinish' : 'playerNextScene')}
        <Icon name="arrow-right" className="h-6 w-6" />
      </button>
      <button type="button" onClick={togglePlay} title={t('playerHearAgain')} className="decisao-repetir">
        <Icon name="refresh" className="h-5 w-5" />
        <span>{t('playerHearAgain')}</span>
      </button>
    </div>
  );
}
