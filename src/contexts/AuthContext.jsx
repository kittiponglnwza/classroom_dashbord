/* eslint-disable react-refresh/only-export-components */
import React, { createContext, useContext, useState, useEffect, useCallback, useRef } from 'react';
import { 
  getToken, saveToken, clearToken, getActiveEmail, setActiveEmail, 
  getProfile, saveProfile, getRememberMe, setRememberMe, clearAcademicLocalData, resetDatabase,
  setVerifiedTokenEmail, purgeAllLocalAccountCaches
} from '../utils/storage';
import { initGoogleClient } from '../services/googleClassroomClient';
import { StorageRepository } from '../repositories/StorageRepository';
import { STORAGE_CONFIG } from '../config/storage';
import { syncManager } from '../services/SyncManager';
import { calendarSyncManager } from '../services/CalendarSyncManager';
import { httpClient } from '../utils/httpClient';
import { logger } from '../utils/logger';

const SILENT_REFRESH_TIMEOUT_MS = 30 * 1000;

const hydrateProfileStudentId = (rawProfile, email) => {
  const safe = rawProfile && typeof rawProfile === 'object' ? rawProfile : {};
  const withEmail = email && !safe.email ? { ...safe, email } : safe;
  const existingId = withEmail.studentId === 'Google Sync User' ? '' : String(withEmail.studentId || '').trim();
  if (existingId) return withEmail;
  const derived = String(email || withEmail.email || '').match(/\d{13}/)?.[0] || '';
  return derived ? { ...withEmail, studentId: derived } : withEmail;
};

const buildRememberedAccount = (email) => {
  const stored = getProfile(email) || {};
  return { email, name: stored.name || '', picture: stored.avatarUrl || stored.picture || '' };
};

/**
 * @typedef {Object} AuthContextType
 * @property {string|null} accessToken
 * @property {boolean} isLoggedIn
 * @property {import('../types/models').UserProfile} profile
 * @property {{email: string, name: string, picture: string}|null} rememberedAccount
 * @property {(options?: {selectAccount?: boolean}) => void} login
 * @property {() => void} logout
 * @property {() => void} expireSession
 * @property {(profile: Partial<import('../types/models').UserProfile>) => void} handleProfileSave
 * @property {(profile: import('../types/models').UserProfile) => string} updateProfileFromGoogle
 * @property {(lang: string, onTokenSuccess?: (token: string) => void) => () => void} initClient
 * @property {() => Promise<string>} handleSilentRefresh
 */

/** @type {React.Context<AuthContextType | null>} */
export const AuthContext = createContext(null);

export const AuthProvider = ({ children }) => {
  const [accessToken, setAccessToken] = useState(null);
  const [isLoggedIn, setIsLoggedIn] = useState(false);
  const [profile, setProfile] = useState({});
  const [tokenClient, setTokenClient] = useState(null);
  // Account remembered across browser restarts (localStorage) so a returning user can resume
  // with one click and no account chooser. Cleared only by an explicit logout.
  const [rememberedAccount, setRememberedAccount] = useState(null);
  const [rememberMe, setRememberMeState] = useState(() => getRememberMe());
  const [authError, setAuthError] = useState(null);
  const [isLoggingIn, setIsLoggingIn] = useState(false);
  const [interactiveLoginCount, setInteractiveLoginCount] = useState(0);
  const pendingTokenRequestRef = useRef(null);
  const tokenClientRef = useRef(null);
  const onTokenSuccessRef = useRef(null);
  const pendingAccountSwitchRef = useRef(false);

  const clearAuthError = useCallback(() => setAuthError(null), []);

  const handleRememberMeChange = useCallback((enabled) => {
    const next = Boolean(enabled);
    const currentEmail = getActiveEmail();
    setRememberMe(next);
    setRememberMeState(next);
    if (!next) {
      setRememberedAccount(null);
      if (isLoggedIn) {
        // Relocate active session records from persistent localStorage to ephemeral sessionStorage
        StorageRepository.relocateAccountStorage(false);
      } else {
        if (currentEmail) {
          clearAcademicLocalData(currentEmail);
          resetDatabase(currentEmail);
        }
        purgeAllLocalAccountCaches();
        setActiveEmail('');
        setProfile({});
        if (typeof sessionStorage !== 'undefined') {
          sessionStorage.removeItem('lastExamSearch');
          sessionStorage.removeItem('lastExamSearchOwner');
        }
      }
    } else {
      if (isLoggedIn) {
        StorageRepository.relocateAccountStorage(true);
      }
      const email = getActiveEmail();
      if (email) {
        setRememberedAccount(buildRememberedAccount(email));
        setProfile(hydrateProfileStudentId(getProfile(email), email));
      }
    }
  }, [isLoggedIn]);

  const settlePendingRequest = useCallback((error, token) => {
    const pending = pendingTokenRequestRef.current;
    if (!pending) return false;
    pendingTokenRequestRef.current = null;
    clearTimeout(pending.timeoutId);
    if (error) pending.reject(error);
    else pending.resolve(token);
    return true;
  }, []);

  const handleSilentRefresh = useCallback(() => {
    if (pendingTokenRequestRef.current) {
      return pendingTokenRequestRef.current.promise;
    }
    if (!tokenClient) {
      return Promise.reject(new Error('Google Token Client is not initialized yet.'));
    }

    let resolveFn;
    let rejectFn;
    const promise = new Promise((resolve, reject) => {
      resolveFn = resolve;
      rejectFn = reject;
    });
    const timeoutId = setTimeout(() => {
      logger.warn('[Auth] Silent token refresh timed out.');
      settlePendingRequest(new Error('Silent OAuth refresh timed out.'));
    }, SILENT_REFRESH_TIMEOUT_MS);
    pendingTokenRequestRef.current = { promise, resolve: resolveFn, reject: rejectFn, timeoutId };

    try {
      const hint = getActiveEmail();
      tokenClient.requestAccessToken(hint ? { prompt: 'none', login_hint: hint } : { prompt: 'none' });
    } catch (err) {
      settlePendingRequest(err);
    }
    return promise;
  }, [tokenClient, settlePendingRequest]);

  const clearSessionState = useCallback(() => {
    syncManager.cancel();
    calendarSyncManager.cancel();
    clearToken();
    setAccessToken(null);
    setIsLoggedIn(false);
    setProfile({});
    StorageRepository.clearMemoryCache();
  }, []);

  // Session expired / could not be refreshed: drop the token but keep the remembered account
  // and cached profile so the user stays in Cached Mode when Remember Me is enabled.
  const expireSession = useCallback(() => {
    const previousEmail = getActiveEmail();
    clearSessionState();
    if (getRememberMe()) {
      const email = getActiveEmail();
      if (email) {
        setRememberedAccount(buildRememberedAccount(email));
        setProfile(hydrateProfileStudentId(getProfile(email), email));
      } else {
        setRememberedAccount(null);
      }
    } else {
      if (previousEmail) {
        clearAcademicLocalData(previousEmail);
        resetDatabase(previousEmail);
      }
      purgeAllLocalAccountCaches();
      setActiveEmail('');
      setRememberedAccount(null);
      if (typeof sessionStorage !== 'undefined') {
        sessionStorage.removeItem('lastExamSearch');
        sessionStorage.removeItem('lastExamSearchOwner');
      }
    }
  }, [clearSessionState]);

  // Explicit user logout: flush any pending profile/settings sync first, revoke OAuth token with Google,
  // forget the account on this device, and scrub all user-scoped local caches.
  const handleForceLogout = useCallback(() => {
    const previousEmail = getActiveEmail();
    const tokenToRevoke = accessToken || getToken();
    try {
      syncManager.flush({ keepalive: true });
    } catch {
      // Ignore best-effort flush errors on logout
    }
    if (tokenToRevoke && typeof window !== 'undefined' && typeof window.google?.accounts?.oauth2?.revoke === 'function') {
      try {
        window.google.accounts.oauth2.revoke(tokenToRevoke, () => {
          logger.info('[Auth] Google OAuth token revoked.');
        });
      } catch (err) {
        logger.warn('[Auth] Failed to revoke Google OAuth token:', err);
      }
    }
    clearSessionState();
    if (previousEmail) {
      clearAcademicLocalData(previousEmail);
      resetDatabase(previousEmail);
    }
    setAuthError(null);
    setActiveEmail('');
    setRememberedAccount(null);
    if (typeof sessionStorage !== 'undefined') {
      sessionStorage.removeItem('lastExamSearch');
      sessionStorage.removeItem('lastExamSearchOwner');
    }
    if (typeof window !== 'undefined' && typeof window.postMessage === 'function') {
      try {
        window.postMessage(
          {
            channel: 'CH_EXTENSION_BRIDGE',
            source: 'app',
            type: 'CLEAR_EXTENSION_CACHE'
          },
          window.location.origin
        );
      } catch {
        // Ignore postMessage errors in restricted environments
      }
    }
  }, [accessToken, clearSessionState]);

  useEffect(() => {
    const handleStorage = (e) => {
      if (e.key === STORAGE_CONFIG.keys.activeEmail && !e.newValue) {
        clearSessionState();
        setRememberedAccount(null);
      }
    };
    const refreshProfileFromStorage = (e) => {
      const activeEmail = (getActiveEmail() || e?.detail?.email || '').toLowerCase().trim();
      if (!activeEmail) return;
      const latest = hydrateProfileStudentId(getProfile(activeEmail), activeEmail);
      setProfile((prev) => (JSON.stringify(prev) === JSON.stringify(latest) ? prev : latest));
      if (getRememberMe()) {
        setRememberedAccount(buildRememberedAccount(activeEmail));
      }
    };
    const unsubSync = syncManager.subscribe((state) => {
      if (state === 'success') {
        refreshProfileFromStorage();
      }
    });
    window.addEventListener('storage', handleStorage);
    window.addEventListener('classroom_hub_remote_applied', refreshProfileFromStorage);
    return () => {
      unsubSync();
      window.removeEventListener('storage', handleStorage);
      window.removeEventListener('classroom_hub_remote_applied', refreshProfileFromStorage);
    };
  }, [clearSessionState]);

  useEffect(() => {
    httpClient.registerCallbacks(
      async () => {
        logger.info('[Auth] Interceptor triggered silent refresh.');
        return await handleSilentRefresh();
      },
      () => {
        logger.warn('[Auth] Interceptor could not refresh the session; marking it expired.');
        expireSession();
      }
    );
  }, [handleSilentRefresh, expireSession]);

  useEffect(() => {
    const sessionToken = getToken(); // null when missing or expired
    const activeEmail = getActiveEmail();
    if (sessionToken && activeEmail) {
      setVerifiedTokenEmail(activeEmail);
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setAccessToken(sessionToken);
      setIsLoggedIn(true);
      setProfile(hydrateProfileStudentId(getProfile(activeEmail), activeEmail));
    } else {
      clearToken();
      setIsLoggedIn(false);
      setAccessToken(null);
      if (getRememberMe() && activeEmail) {
        setRememberedAccount(buildRememberedAccount(activeEmail));
        setProfile(hydrateProfileStudentId(getProfile(activeEmail), activeEmail));
      } else {
        if (!getRememberMe()) {
          purgeAllLocalAccountCaches();
          setActiveEmail('');
        }
        setRememberedAccount(null);
      }
    }
  }, []);

  const initClient = useCallback((lang, onTokenSuccess) => {
    onTokenSuccessRef.current = typeof onTokenSuccess === 'function' ? onTokenSuccess : null;
    if (tokenClientRef.current) {
      return () => {};
    }

    const setupClient = () => {
      if (tokenClientRef.current) return true;
      if (!window.google?.accounts?.oauth2) return false;
      const client = initGoogleClient(
        (tokenResponse) => {
          const token = tokenResponse.access_token;
          const wasSilentRefresh = settlePendingRequest(null, token);
          if (wasSilentRefresh) {
            logger.info('[Auth] Silent token refresh succeeded.');
          } else {
            // Interactive OAuth grant: keep verified-email unset until ClassroomService.fetchProfile
            // confirms who owns this token, preventing cross-account Drive/Calendar flushes.
            setVerifiedTokenEmail('');
            if (pendingAccountSwitchRef.current) {
              pendingAccountSwitchRef.current = false;
              setActiveEmail('');
              setRememberedAccount(null);
              setProfile({});
              StorageRepository.clearMemoryCache();
              if (typeof sessionStorage !== 'undefined') {
                sessionStorage.removeItem('lastExamSearch');
                sessionStorage.removeItem('lastExamSearchOwner');
              }
            }
          }
          setAuthError(null);
          setIsLoggingIn(false);
          setAccessToken(token);
          saveToken(token, tokenResponse.expires_in);
          setIsLoggedIn(true);
          if (!wasSilentRefresh) {
            setInteractiveLoginCount((c) => c + 1);
          }
          if (onTokenSuccessRef.current) onTokenSuccessRef.current(token);
        },
        (err) => {
          pendingAccountSwitchRef.current = false;
          const code = err?.error || err?.type || 'unknown';
          const error = new Error(`OAuth error: ${code}`);
          setIsLoggingIn(false);
          if (settlePendingRequest(error)) {
            logger.error('[Auth] Silent token refresh failed:', code);
          } else {
            logger.error('Google authorization failed:', err);
            if (code !== 'popup_closed') {
              setAuthError(error.message);
            }
          }
        }
      );
      if (!client) {
        setAuthError('Google OAuth Client ID is not configured.');
        return true;
      }
      tokenClientRef.current = client;
      setTokenClient(client);
      return true;
    };

    if (setupClient()) {
      return () => {};
    }

    const checkGisLoaded = setInterval(() => {
      if (setupClient()) {
        clearInterval(checkGisLoaded);
      }
    }, 250);
    return () => clearInterval(checkGisLoaded);
  }, [settlePendingRequest]);

  const login = useCallback((options) => {
    const client = tokenClientRef.current || tokenClient;
    if (!client) {
      logger.error('Google OAuth client not initialized.');
      setAuthError('Google Sign-In is still loading or not configured. Please try again in a moment.');
      return;
    }
    setAuthError(null);
    setIsLoggingIn(true);
    if (pendingTokenRequestRef.current) {
      settlePendingRequest(new Error('Superseded by interactive sign-in'));
    }
    const selectAccount = typeof options === 'object' && options !== null && options.selectAccount === true;
    pendingAccountSwitchRef.current = selectAccount;
    const hint = (selectAccount || !getRememberMe()) ? '' : (rememberedAccount?.email || getActiveEmail() || '');
    // Returning user: pre-select the remembered account and let Google skip the chooser/consent
    // when the grant already exists. New user or "use another account": show the chooser.
    try {
      client.requestAccessToken(hint ? { prompt: '', login_hint: hint } : { prompt: 'select_account' });
    } catch (err) {
      pendingAccountSwitchRef.current = false;
      setIsLoggingIn(false);
      setAuthError(err?.message || 'Failed to open Google Sign-In.');
    }
  }, [tokenClient, rememberedAccount, settlePendingRequest]);

  const logout = useCallback(() => {
    handleForceLogout();
  }, [handleForceLogout]);

  const handleProfileSave = useCallback((updatedProfile) => {
    const email = getActiveEmail();
    if (!email) return;
    const profileToSave = { ...updatedProfile, isCustomized: true };
    saveProfile(profileToSave, email);
    setProfile(profileToSave);
    setRememberedAccount(getRememberMe() ? buildRememberedAccount(email) : null);
    syncManager.queueSync(getToken() || accessToken, email, { debounceMs: 250, reason: 'profile' });
  }, [accessToken]);

  const updateProfileFromGoogle = useCallback((userProfile) => {
    const userEmail = String(userProfile.email || '').toLowerCase().trim();
    const prevEmail = getActiveEmail();
    if (prevEmail && prevEmail !== userEmail) {
      StorageRepository.clearMemoryCache();
      if (typeof sessionStorage !== 'undefined') {
        sessionStorage.removeItem('lastExamSearch');
        sessionStorage.removeItem('lastExamSearchOwner');
      }
    }
    setActiveEmail(userEmail);
    setVerifiedTokenEmail(userEmail);
    const existingProfile = getProfile(userEmail);
    const rawMerged = existingProfile && existingProfile.isCustomized
      ? { ...userProfile, ...existingProfile, email: userEmail }
      : { ...userProfile, email: userEmail };
    const mergedProfile = hydrateProfileStudentId(rawMerged, userEmail);
    saveProfile(mergedProfile, userEmail);
    setProfile(mergedProfile);
    setRememberedAccount(getRememberMe() ? buildRememberedAccount(userEmail) : null);
    return userEmail;
  }, []);

  const isCachedSession = Boolean(!isLoggedIn && rememberedAccount?.email);

  const value = React.useMemo(() => ({
    accessToken, isLoggedIn, isCachedSession, profile, rememberedAccount,
    rememberMe, handleRememberMeChange,
    authError, clearAuthError, isAuthReady: Boolean(tokenClient), isLoggingIn,
    interactiveLoginCount,
    login, logout, expireSession,
    handleProfileSave, updateProfileFromGoogle, initClient,
    handleSilentRefresh
  }), [
    accessToken, isLoggedIn, isCachedSession, profile, rememberedAccount,
    rememberMe, handleRememberMeChange,
    authError, clearAuthError, tokenClient, isLoggingIn,
    interactiveLoginCount,
    login, logout, expireSession,
    handleProfileSave, updateProfileFromGoogle, initClient,
    handleSilentRefresh
  ]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

export const useAuth = () => useContext(AuthContext);
