import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { claimPlay } from '../api/playApi';
import Header from '../components/ui/Header';
import { playCodeFrom, playerPath } from '../utils/playAccess';

// Once per code for the life of the page: in development React runs an effect
// twice, and the second claim of a single-use code would be refused.
const claims = new Map();
const claimOnce = (code) => {
  if (!claims.has(code)) claims.set(code, claimPlay(code));
  return claims.get(code);
};

/**
 * Where the QR code of a mediated session lands (/m#code). The code is taken
 * off the address before anything else, and the device goes straight to the
 * story: nothing here says whose session it is.
 */
export default function PlayClaimPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  // Read once, from the address as it arrived, and then taken out of it.
  const [code] = useState(() => playCodeFrom(window.location.hash));
  const [failed, setFailed] = useState(!code);

  useEffect(() => {
    window.history.replaceState(window.history.state, '', window.location.pathname);
    if (!code) return undefined;
    let current = true;
    claimOnce(code)
      .then((access) => { if (current) navigate(playerPath(access.storyId, access.mode), { replace: true }); })
      .catch(() => { if (current) setFailed(true); });
    return () => { current = false; };
  }, [code, navigate]);

  return (
    <div className="flex min-h-dvh flex-col bg-gray-900 text-white">
      <Header />
      <main className="mx-auto flex w-full max-w-xl flex-1 flex-col justify-center gap-4 px-4 py-8">
        {failed ? (
          <>
            <h1 className="text-2xl font-bold">{t('playGoneTitle')}</h1>
            <p role="alert" className="text-gray-300">{t('playGoneText')}</p>
          </>
        ) : (
          <p role="status" className="text-lg text-gray-300">{t('playOpening')}</p>
        )}
      </main>
    </div>
  );
}
