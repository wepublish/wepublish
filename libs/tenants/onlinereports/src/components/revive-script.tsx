import { useEffect } from 'react';

import { useAdsContext } from '../context/ads-context';
import { flushReviveRefresh, isReviveAvailable } from './revive-ad';

export const REVIVE_SCRIPT_URL =
  'https://servedby.revive-adserver.net/asyncjs.php';

const appendReviveScript = () => {
  const script = document.createElement('script');
  script.src = REVIVE_SCRIPT_URL;
  script.async = true;
  script.addEventListener('load', () => {
    script.dataset.loaded = 'true';
  });
  document.body.appendChild(script);

  return script;
};

export const ReviveScript = () => {
  const { setReviveStatus } = useAdsContext();

  useEffect(() => {
    const ready = () => {
      if (!isReviveAvailable()) {
        setReviveStatus('blocked');
        return;
      }
      setReviveStatus('ready');
      flushReviveRefresh();
    };
    const blocked = () => setReviveStatus('blocked');

    const existing = document.querySelector<HTMLScriptElement>(
      `script[src="${REVIVE_SCRIPT_URL}"]`
    );

    // next/script's onReady also fired on a remount once the script had loaded.
    if (existing?.dataset.loaded) {
      ready();
      return;
    }

    const script = existing ?? appendReviveScript();
    script.addEventListener('load', ready);
    script.addEventListener('error', blocked);

    return () => {
      script.removeEventListener('load', ready);
      script.removeEventListener('error', blocked);
    };
  }, [setReviveStatus]);

  return null;
};
