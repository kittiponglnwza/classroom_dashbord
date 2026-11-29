import { useEffect } from 'react';
import { getActiveEmail, getToken, getVerifiedTokenEmail } from '../utils/storage';
import { syncManager } from '../services/SyncManager';
import { logger } from '../utils/logger';

export function useBackgroundSync(isLoggedIn, accessToken) {
  useEffect(() => {
    if (!isLoggedIn || !accessToken) return;

    let intervalId = null;
    let isVisible = !document.hidden;

    const runPollSync = (isVisibilityWake = false) => {
      const email = getActiveEmail();
      const liveToken = getToken() || accessToken;
      const verifiedEmail = getVerifiedTokenEmail();
      // Never poll or push Drive state for an unverified or mismatched OAuth session
      if (!email || !liveToken || !verifiedEmail || verifiedEmail !== email) return;
      if (typeof navigator !== 'undefined' && navigator.onLine === false) return;

      const runner = isVisibilityWake
        ? syncManager.handleVisibilityWake(liveToken, email)
        : syncManager.executeSync(liveToken, email);

      Promise.resolve(runner).catch((err) => {
        logger.debug('[Auto-Poll] Background Drive poll failed (non-critical):', err?.message || err);
      });
    };

    const startPolling = () => {
      if (intervalId) return;
      intervalId = setInterval(() => runPollSync(false), 60000); // Poll every 60 seconds
    };

    const stopPolling = () => {
      if (intervalId) {
        clearInterval(intervalId);
        intervalId = null;
      }
    };

    const handleVisibility = () => {
      isVisible = !document.hidden;
      if (isVisible) {
        // Deduplicated visibility wake through SyncManager + restart polling
        runPollSync(true);
        startPolling();
      } else {
        stopPolling();
      }
    };

    document.addEventListener('visibilitychange', handleVisibility);
    if (isVisible) startPolling();

    return () => {
      stopPolling();
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [isLoggedIn, accessToken]);
}
