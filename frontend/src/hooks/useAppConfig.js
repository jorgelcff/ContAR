import { useEffect, useState } from 'react';
import { getAppConfig } from '../api/sceneApi';

let known = null;

/**
 * Whether this server plays dialogue (GET /api/config, DIALOGUE_ENABLED on the
 * server). On until it says otherwise: a scene loads after the config does on
 * any connection, and a server that never answers should not take the second
 * character away from everyone.
 */
export function useDialogueEnabled() {
  const [enabled, setEnabled] = useState(() => (known ? known.dialogue !== false : true));
  useEffect(() => {
    let live = true;
    getAppConfig().then((config) => {
      known = config;
      if (live) setEnabled(config.dialogue !== false);
    });
    return () => { live = false; };
  }, []);
  return enabled;
}
