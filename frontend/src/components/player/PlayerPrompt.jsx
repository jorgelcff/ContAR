import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import Icon from '../ui/Icon';
import './player.css';

/**
 * Between one scene and the next: the author's note about what comes, and the
 * choice to go on or hear the scene again. For a visitor who asked to decide,
 * nothing here runs out — that is the point of it.
 *
 * @param playback  what usePlayback returned.
 * @param inRow  side by side, for a control bar, where a tall pair of buttons
 *   would cover the narrator's face.
 */
export default function PlayerPrompt({ playback, inRow = false, className = '' }) {
  const { t } = useTranslation();
  const { isWaiting, isLastScene, transitionNote, next, togglePlay } = playback;
  const goOnRef = useRef(null);
  // So a keyboard, or a switch that acts as one, can answer straight away.
  useEffect(() => {
    if (isWaiting) goOnRef.current?.focus({ preventScroll: true });
  }, [isWaiting]);
  if (!isWaiting) return null;

  const buttons = (
    <div className={`decisao ${inRow && !transitionNote ? 'decisao-linha' : ''} ${transitionNote ? '' : className}`} role="group" onClick={(e) => e.stopPropagation()}>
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
  if (!transitionNote) return buttons;
  return (
    <div className={`passagem ${className}`} onClick={(e) => e.stopPropagation()}>
      <p role="status">{transitionNote}</p>
      {buttons}
    </div>
  );
}
