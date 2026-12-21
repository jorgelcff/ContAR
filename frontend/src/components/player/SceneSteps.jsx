import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { sceneCoverUrl } from '../../api/sceneApi';
import './player.css';

/**
 * "Scene 2 of 5", with a picture of each: where the story is, how much is left
 * and what is coming. Knowing that beforehand is what makes a story
 * predictable. Each picture also goes to its scene.
 *
 * @param playback  what usePlayback returned.
 * @param slim  only the marks, for full screen, where the picture is the point.
 */
export default function SceneSteps({ playback, slim = false, className = '' }) {
  const { t } = useTranslation();
  const { scenes, index, progress, goTo } = playback;
  const listRef = useRef(null);
  const total = scenes.length;

  // A long story does not fit: keep the current scene in view. Scrolled by
  // hand, because scrollIntoView would move the page as well.
  useEffect(() => {
    const list = listRef.current;
    const item = list?.children[index];
    if (item) list.scrollLeft = item.offsetLeft - (list.clientWidth - item.clientWidth) / 2;
  }, [index, slim]);

  if (!total) return null;
  return (
    <nav
      aria-label={t('playerScenes')}
      className={`passos ${slim ? 'passos-finos' : ''} ${className}`}
      onClick={(e) => e.stopPropagation()}
    >
      <p>{t('playerSceneOf', { current: index + 1, total })}</p>
      <ol ref={listRef}>
        {scenes.map((scene, i) => (
          <li key={`${scene.sceneId}-${i}`}>
            <button
              type="button"
              aria-label={t('playerSceneOf', { current: i + 1, total })}
              aria-current={i === index ? 'step' : undefined}
              onClick={() => goTo(i)}
            >
              <Thumbnail number={i + 1} src={sceneCoverUrl(scene.sceneId, scene.thumbnailAt)} />
              <i><b style={{ transform: `scaleX(${i < index ? 1 : i === index ? progress / 100 : 0})` }} /></i>
            </button>
          </li>
        ))}
      </ol>
    </nav>
  );
}

// A scene never opened in the editor has no picture yet; its number will do.
function Thumbnail({ number, src }) {
  const [failed, setFailed] = useState(false);
  return (
    <span className="passo-foto">
      {src && !failed ? <img src={src} alt="" onError={() => setFailed(true)} /> : number}
    </span>
  );
}
