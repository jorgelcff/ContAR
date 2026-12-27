import { useEffect, useState } from 'react';
import { listCharacters } from '../api/sceneApi';
import { useAuth } from '../auth/AuthContext';
import { canonicalModelUrl } from '../utils/modelUrl';
import { isOurCopy } from '../utils/modelSource';

/** The entry of "Meus personagens" for this model, when it came out of the maker and can go back to it. */
export function useMadeCharacter(url) {
  const { user } = useAuth();
  const [found, setFound] = useState(null);
  const wanted = user && isOurCopy(url) ? canonicalModelUrl(url) : '';
  useEffect(() => {
    if (!wanted) return undefined;
    let active = true;
    listCharacters()
      .then((list) => { if (active) setFound(list.find((c) => c.look && canonicalModelUrl(c.url) === wanted) || null); })
      // Without it the button is missing; the scene loses nothing.
      .catch(() => {});
    return () => { active = false; };
  }, [wanted]);
  return found && canonicalModelUrl(found.url) === wanted ? found : null;
}
