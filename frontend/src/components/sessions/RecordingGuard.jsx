import { useEffect, useRef } from 'react';
import { useLocation } from 'react-router-dom';
import { recorder } from '../../store/useRecording';

/**
 * Ends a recording when its story leaves the screen.
 *
 * One place that watches the address, rather than each player cleaning up after
 * itself: the danger is a recording that outlives its child, and the next
 * person's visit being written down under the wrong code.
 */
export default function RecordingGuard() {
  const { pathname, search } = useLocation();
  const params = new URLSearchParams(search);
  const place = `${pathname}?${params.get('mode') || ''}`;
  const arStory = pathname === '/ar' ? params.get('storyId') : '';
  const cameFrom = useRef(place);

  useEffect(() => {
    const moved = cameFrom.current !== place;
    cameFrom.current = place;
    const { status, storyId } = recorder.state;
    if (status === 'off') return;
    const onStage = pathname === `/story/${storyId}` || arStory === storyId;
    // Arriving is how it begins; moving on from there is how it ends.
    if (!onStage || (moved && status !== 'armed')) recorder.leave();
  }, [place, pathname, arStory]);

  useEffect(() => {
    const leave = () => recorder.leave();
    window.addEventListener('pagehide', leave);
    return () => window.removeEventListener('pagehide', leave);
  }, []);

  return null;
}
