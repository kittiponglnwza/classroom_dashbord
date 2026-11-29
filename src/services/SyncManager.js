import { syncSettingsWithDrive } from './driveSync';
import { StorageRepository } from '../repositories/StorageRepository';
import { STORAGE_CONFIG } from '../config/storage';
import { SYNC_CONFIG } from '../config/sync';
import { getToken, getActiveEmail, getVerifiedTokenEmail } from '../utils/storage';
import { compareHlc, hlcTimestampMs, receiveHlc } from '../utils/hlc';
import { logger } from '../utils/logger';

const KEYS = STORAGE_CONFIG.keys;
const DIRTY_KEY_PREFIX = 'classroom_hub_drive_dirty_';
const BACKOFF_SCHEDULE_MS = [2000, 4000, 8000, 30000, 60000];
const VISIBILITY_WAKE_DEDUPE_MS = 1500;
const SYNC_CHANNEL_NAME = 'classroom_hub_sync_channel';

/**
 * Acquires a per-account cross-tab Web Lock (navigator.locks) when supported by the browser,
 * falling back to an in-process promise queue in environments without navigator.locks (e.g. jsdom).
 */
const inProcessLocks = new Map();

async function withAccountSyncLock(email, task) {
  const lower = String(email || '').toLowerCase().trim() || 'default';
  const lockName = `classroom_hub_drive_sync_${lower}`;

  if (typeof navigator !== 'undefined' && navigator.locks && typeof navigator.locks.request === 'function') {
    return navigator.locks.request(lockName, { mode: 'exclusive' }, async () => await task());
  }

  const prev = inProcessLocks.get(lockName) || Promise.resolve();
  let release;
  const current = new Promise(resolve => {
    release = resolve;
  });
  const chained = prev.then(() => current);
  inProcessLocks.set(lockName, chained);

  await prev;
  try {
    return await task();
  } finally {
    release();
    if (inProcessLocks.get(lockName) === chained) {
      inProcessLocks.delete(lockName);
    }
  }
}

class SyncManager {
  constructor() {
    this.state = 'idle'; // idle | queued | uploading | success | failed | retry
    this.lastError = null;
    this.subscribers = new Set();
    this.debounceTimer = null;
    this.stateResetTimer = null;
    this.retryTimer = null;
    this.retryAttempt = 0;
    this.lastVisibilityWakeAt = 0;
    this.activePromise = null;
    this.queuedArgs = null;
    this.pendingSyncArgs = null;
    this.lifecycleBound = false;
    this.broadcastChannel = null;
    this.bindLifecycleFlush();
  }

  getDirtyKey(email = '') {
    const lower = String(email || '').toLowerCase().trim();
    return lower ? `${DIRTY_KEY_PREFIX}${lower}` : '';
  }

  markDirty(email = '', baseKey = 'manual') {
    const lower = String(email || '').toLowerCase().trim();
    const key = this.getDirtyKey(lower);
    if (!key) return;
    try {
      const store = StorageRepository.getScopedStorage();
      const nowIso = new Date().toISOString();
      store.setItem(key, nowIso);
      StorageRepository.recordOutboxChange(baseKey, lower, nowIso);
      // Clean legacy localStorage leak when operating in Public PC (sessionStorage) mode
      if (typeof localStorage !== 'undefined' && store !== localStorage) {
        localStorage.removeItem(key);
      }
    } catch {
      // Ignore storage errors for dirty marker
    }
  }

  clearDirty(email = '') {
    const lower = String(email || '').toLowerCase().trim();
    if (!lower) return;
    StorageRepository.clearOutboxChanges(lower);
  }

  isDirty(email = '') {
    const lower = String(email || '').toLowerCase().trim();
    const key = this.getDirtyKey(lower);
    if (!key) return false;
    try {
      const store = StorageRepository.getScopedStorage();
      if (store.getItem(key)) return true;
      const outbox = StorageRepository.getOutboxChanges(lower);
      return Object.keys(outbox).length > 0;
    } catch {
      return false;
    }
  }

  getPendingOutbox(email = '') {
    return StorageRepository.getOutboxChanges(email);
  }

  getPendingCount(email = '') {
    const outbox = this.getPendingOutbox(email);
    const count = Object.keys(outbox).length;
    if (count > 0) return count;
    return this.isDirty(email) ? 1 : 0;
  }

  broadcastSyncEvent(type, email = '') {
    if (!this.broadcastChannel) return;
    try {
      this.broadcastChannel.postMessage({
        type,
        email: String(email || '').toLowerCase().trim(),
        timestamp: Date.now()
      });
    } catch {
      // Ignore BroadcastChannel post errors
    }
  }

  handleVisibilityWake(token, email) {
    const lower = String(email || '').toLowerCase().trim();
    const liveToken = getToken() || token;
    const verifiedEmail = getVerifiedTokenEmail();
    if (!lower || !liveToken || !verifiedEmail || verifiedEmail !== lower) {
      return null;
    }
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      return null;
    }
    const now = Date.now();
    if (now - this.lastVisibilityWakeAt < VISIBILITY_WAKE_DEDUPE_MS || this.state === 'uploading') {
      return this.activePromise;
    }
    this.lastVisibilityWakeAt = now;
    return this.executeSync(liveToken, lower).catch((err) => {
      logger.debug('[SyncManager] Visibility wake sync failed:', err?.message || err);
      return false;
    });
  }

  bindLifecycleFlush() {
    if (this.lifecycleBound || typeof window === 'undefined' || typeof document === 'undefined') {
      return;
    }
    this.lifecycleBound = true;

    if (typeof BroadcastChannel !== 'undefined') {
      try {
        this.broadcastChannel = new BroadcastChannel(SYNC_CHANNEL_NAME);
        this.broadcastChannel.onmessage = (event) => {
          try {
            if (typeof window === 'undefined') return;
            const msg = event?.data;
            if (!msg || !msg.type) return;
            const activeEmail = getActiveEmail();
            if (msg.email && activeEmail && msg.email !== activeEmail) return;
            if (msg.type === 'remote_applied' || msg.type === 'sync_completed') {
              StorageRepository.clearMemoryCache();
              window.dispatchEvent(new CustomEvent('classroom_hub_remote_applied', {
                detail: { email: msg.email || activeEmail, fromBroadcast: true }
              }));
            }
          } catch {
            // Ignore cross-tab events arriving during tab teardown or restricted storage contexts
          }
        };
      } catch {
        this.broadcastChannel = null;
      }
    }

    const handleVisibility = () => {
      try {
        if (document.visibilityState === 'hidden') {
          this.flush({ keepalive: true });
        } else if (document.visibilityState === 'visible') {
          const email = getActiveEmail();
          const token = getToken();
          if (email && token && this.isDirty(email)) {
            this.handleVisibilityWake(token, email);
          }
        }
      } catch {
        // Ignore lifecycle visibility errors during unload/private storage restriction
      }
    };

    const handleOnline = () => {
      try {
        const email = getActiveEmail();
        const token = getToken();
        const verifiedEmail = getVerifiedTokenEmail();
        if (!email || !token || !verifiedEmail || verifiedEmail !== email) return;
        if (this.isDirty(email) && this.state !== 'uploading') {
          logger.info('[SyncManager] Network restored; flushing pending offline outbox.');
          this.clearRetryTimer();
          this.retryAttempt = 0;
          this.executeSync(token, email).catch((err) => {
            logger.debug('[SyncManager] Online flush failed:', err?.message || err);
          });
        }
      } catch {
        // Ignore network restore handler errors in restricted environments
      }
    };

    const handlePageHide = () => {
      try {
        this.flush({ keepalive: true });
      } catch {
        // Ignore pagehide flush errors
      }
    };

    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('online', handleOnline);
    window.addEventListener('pagehide', handlePageHide);
  }

  subscribe(callback) {
    this.subscribers.add(callback);
    callback(this.state); // Initial emission
    return () => this.subscribers.delete(callback);
  }

  setState(newState) {
    if (this.state !== newState) {
      logger.info(`SyncManager State Transition: ${this.state} -> ${newState}`);
      this.state = newState;
      this.subscribers.forEach(cb => cb(this.state));
    }
  }

  clearResetTimer() {
    if (this.stateResetTimer) {
      clearTimeout(this.stateResetTimer);
      this.stateResetTimer = null;
    }
  }

  clearRetryTimer() {
    if (this.retryTimer) {
      clearTimeout(this.retryTimer);
      this.retryTimer = null;
    }
  }

  scheduleBackoffRetry(email) {
    if (!email || typeof navigator !== 'undefined' && navigator.onLine === false) return;
    this.clearRetryTimer();
    const delayMs = BACKOFF_SCHEDULE_MS[Math.min(this.retryAttempt, BACKOFF_SCHEDULE_MS.length - 1)];
    this.retryAttempt = Math.min(this.retryAttempt + 1, BACKOFF_SCHEDULE_MS.length - 1);
    logger.info(`[SyncManager] Scheduling backoff retry in ${delayMs}ms for ${email}`);
    this.retryTimer = setTimeout(() => {
      this.retryTimer = null;
      const liveToken = getToken();
      const activeEmail = getActiveEmail();
      const verifiedEmail = getVerifiedTokenEmail();
      if (!liveToken || !activeEmail || activeEmail !== email || (verifiedEmail && verifiedEmail !== activeEmail)) {
        return;
      }
      if (!this.isDirty(activeEmail) || this.state === 'uploading') return;
      this.executeSync(liveToken, activeEmail).catch((err) => {
        logger.debug('[SyncManager] Backoff retry failed:', err?.message || err);
      });
    }, delayMs);
  }

  cancel() {
    if (this.debounceTimer) {
      clearTimeout(this.debounceTimer);
      this.debounceTimer = null;
    }
    this.clearResetTimer();
    this.clearRetryTimer();
    this.retryAttempt = 0;
    this.queuedArgs = null;
    this.pendingSyncArgs = null;
    this.lastError = null;
    this.setState('idle');
  }

  flush(options = {}) {
    if (!this.debounceTimer || !this.queuedArgs) {
      return null;
    }
    clearTimeout(this.debounceTimer);
    this.debounceTimer = null;
    const { accessToken, email } = this.queuedArgs;
    this.queuedArgs = null;
    const liveToken = getToken() || accessToken;
    if (!liveToken || !email) {
      return null;
    }
    return this.executeSync(liveToken, email, options).catch(err => {
      logger.error('Flushed background sync failed:', err);
      return false;
    });
  }

  /**
   * Queue a sync operation with debouncing, persistent offline outbox recording,
   * and lifecycle flush protection.
   */
  queueSync(accessToken, email, options = {}) {
    const cleanEmail = String(email || '').toLowerCase().trim();
    if (cleanEmail) {
      // ALWAYS mark dirty in scoped persistent outbox — even while offline or in cached mode!
      this.markDirty(cleanEmail, options.reason || 'mutation');
    }

    const liveToken = getToken() || accessToken;
    if (!liveToken || !cleanEmail) {
      logger.debug('Sync deferred to offline outbox: Missing token or email');
      return;
    }
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      logger.debug('Sync deferred to offline outbox: Browser is offline');
      return;
    }

    if (this.state === 'uploading') {
      this.pendingSyncArgs = { accessToken: liveToken, email: cleanEmail };
      return;
    }

    this.clearResetTimer();
    this.clearRetryTimer();
    this.queuedArgs = { accessToken: liveToken, email: cleanEmail };
    this.setState('queued');
    if (this.debounceTimer) {
      clearTimeout(this.debounceTimer);
    }

    const delayMs = Number.isFinite(options.debounceMs) ? Math.max(0, options.debounceMs) : SYNC_CONFIG.debounceDelayMs;
    this.debounceTimer = setTimeout(() => {
      this.debounceTimer = null;
      const queued = this.queuedArgs || { accessToken: liveToken, email: cleanEmail };
      this.queuedArgs = null;
      const tokenForRun = getToken() || queued.accessToken;
      this.executeSync(tokenForRun, queued.email).catch(err => {
        logger.error('Background sync execution failed:', err);
      });
    }, delayMs);
  }

  /**
   * Execution wrapper with State Machine transitions and bounded retry scheduling
   */
  async executeSync(accessToken, email, options = {}) {
    const cleanEmail = String(email || '').toLowerCase().trim();
    const liveToken = getToken() || accessToken;
    if (!liveToken || !cleanEmail) {
      return false;
    }

    if (this.state === 'uploading') {
      logger.debug('Sync already in progress. Scheduling follow-up run.');
      this.pendingSyncArgs = { accessToken: liveToken, email: cleanEmail };
      return this.activePromise;
    }

    if (this.debounceTimer) {
      clearTimeout(this.debounceTimer);
      this.debounceTimer = null;
    }
    this.queuedArgs = null;
    this.clearResetTimer();
    this.clearRetryTimer();
    this.lastError = null;
    this.setState('uploading');
    this.activePromise = this.performSync(liveToken, cleanEmail, options);

    try {
      const remoteModified = await this.activePromise;
      this.retryAttempt = 0;
      this.setState('success');
      if (remoteModified) {
        this.broadcastSyncEvent('remote_applied', cleanEmail);
      } else {
        this.broadcastSyncEvent('sync_completed', cleanEmail);
      }
      this.stateResetTimer = setTimeout(() => {
        this.stateResetTimer = null;
        if (this.state === 'success') this.setState('idle');
      }, 3000);
      return remoteModified;
    } catch (err) {
      this.lastError = err?.message || String(err);
      this.setState('failed');
      const isNonRetryable =
        err?.message === 'UNAUTHORIZED' ||
        err?.code === 401 ||
        err?.code === 'DRIVE_CORRUPTED_JSON' ||
        err?.code === 'SCHEMA_TOO_NEW';
      if (!isNonRetryable && !options.keepalive && this.isDirty(cleanEmail)) {
        this.scheduleBackoffRetry(cleanEmail);
      }
      this.stateResetTimer = setTimeout(() => {
        this.stateResetTimer = null;
        if (this.state === 'failed') this.setState('idle');
      }, 5000);
      throw err;
    } finally {
      this.activePromise = null;
      const queued = this.pendingSyncArgs;
      if (queued) {
        this.pendingSyncArgs = null;
        setTimeout(() => {
          const nextToken = getToken() || queued.accessToken;
          if (!nextToken || !queued.email) return;
          this.executeSync(nextToken, queued.email).catch(err => {
            logger.error('Queued follow-up sync failed:', err);
          });
        }, 0);
      }
    }
  }

  /**
   * High-fidelity merging & conflict resolution algorithm serialized under a cross-tab Web Lock
   */
  async performSync(accessToken, email, options = {}) {
    const lowerEmail = email.toLowerCase().trim();
    return withAccountSyncLock(lowerEmail, async () => {
      const result = await syncSettingsWithDrive(accessToken, lowerEmail, this.mergePayloads.bind(this), options);
      this.clearDirty(lowerEmail);
      return result;
    });
  }

  /**
   * Merges remote and local payloads deterministically (CRDT / per-field HLC + tombstones)
   * so any order of multi-device syncs converges to identical state with zero lost updates.
   * Preserves existing collection wrappers when merged `.data` is unchanged so background
   * polling does not create endless Drive PATCH upload loops.
   */
  mergePayloads(localPayload, remotePayload, email) {
    logger.info(`SyncManager merging remote and local payloads for ${email}`);
    const merged = {};
    const lowerEmail = (email || '').toLowerCase().trim();

    const deletedIdsKey = `classroom_hub_deleted_ids_${lowerEmail}`;
    let mergedTombstones = [];
    if (localPayload?.[deletedIdsKey] || remotePayload?.[deletedIdsKey]) {
      const localTombs = this.safeParseDataArray(localPayload?.[deletedIdsKey]);
      const remoteTombs = this.safeParseDataArray(remotePayload?.[deletedIdsKey]);
      remoteTombs.forEach(t => {
        if (t?.deletedHlc) receiveHlc(t.deletedHlc);
      });
      mergedTombstones = this.mergeDeletedIds(localTombs, remoteTombs);
    }

    const prefHlcKey = `classroom_hub_pref_hlc_${lowerEmail}`;
    const localPrefHlc = this.safeParseDataObject(localPayload?.[prefHlcKey]);
    const remotePrefHlc = this.safeParseDataObject(remotePayload?.[prefHlcKey]);
    const hasLocalPrefHlc = Boolean(localPayload?.[prefHlcKey]);
    const hasRemotePrefHlc = Boolean(remotePayload?.[prefHlcKey]);
    const mergedPrefHlc = (hasLocalPrefHlc || hasRemotePrefHlc)
      ? this.mergePrefHlc(localPrefHlc, remotePrefHlc)
      : null;

    const getTombstoneMap = (entityType) => {
      const map = new Map();
      mergedTombstones.forEach(t => {
        if (t?.entityType === entityType && t.id) {
          const clock = t.deletedHlc || t.deletedAt;
          if (clock) {
            map.set(String(t.id), clock);
          }
        }
      });
      return map;
    };

    const resolveCollectionResult = (localStr, remoteStr, localParsed, remoteParsed, mergedData) => {
      const mergedDataStr = JSON.stringify(mergedData);
      const localDataStr = JSON.stringify(localParsed.data);
      const remoteDataStr = JSON.stringify(remoteParsed.data);

      const localMatches = mergedDataStr === localDataStr;
      const remoteMatches = mergedDataStr === remoteDataStr;

      if (localMatches && remoteMatches) {
        const localTime = new Date(localParsed.timestamp || 0).getTime();
        const remoteTime = new Date(remoteParsed.timestamp || 0).getTime();
        return remoteTime >= localTime ? remoteStr : localStr;
      }
      if (localMatches) return localStr;
      if (remoteMatches) return remoteStr;

      return JSON.stringify({
        version: STORAGE_CONFIG.schemaVersion,
        timestamp: new Date().toISOString(),
        data: mergedData
      });
    };

    const allKeys = new Set([
      ...Object.keys(localPayload || {}),
      ...Object.keys(remotePayload || {})
    ]);

    allKeys.forEach(fullKey => {
      const localStr = localPayload?.[fullKey];
      const remoteStr = remotePayload?.[fullKey];

      if (!localStr) {
        merged[fullKey] = remoteStr;
        return;
      }
      if (!remoteStr) {
        merged[fullKey] = localStr;
        return;
      }

      // Check key base name
      const isAssignments = fullKey.startsWith(KEYS.assignments);
      const isSchedule = fullKey.startsWith(KEYS.schedule);
      const isCourseNotes = fullKey.startsWith(KEYS.courseNotes);
      const isExams = fullKey.startsWith(KEYS.exams);
      const isAcademic = fullKey.startsWith(KEYS.academic);
      const isHiddenCourses = fullKey.startsWith(KEYS.hiddenCourses);
      const isPinnedItems = fullKey.startsWith(KEYS.pinnedItems);
      const isPrefHlc = fullKey.startsWith('classroom_hub_pref_hlc');
      const isAlertSettings = fullKey.startsWith('classroom_hub_alert_settings');
      const isProfile = fullKey.startsWith(KEYS.profile);
      const isDeletedIds = fullKey.startsWith('classroom_hub_deleted_ids');
      const isSentNotifications = fullKey.startsWith('classroom_hub_sent_notifications');
      const isNotificationLedger = fullKey.startsWith('classroom_hub_notification_ledger');
      const isNotificationHistory = fullKey.startsWith('classroom_hub_notification_history');
      const isDailyEmailLimit = fullKey.startsWith('classroom_hub_daily_email_limit');

      try {
        if (isDeletedIds) {
          const localParsed = JSON.parse(localStr);
          const remoteParsed = JSON.parse(remoteStr);
          const mergedArr = this.mergeDeletedIds(localParsed.data || [], remoteParsed.data || []);
          merged[fullKey] = resolveCollectionResult(localStr, remoteStr, localParsed, remoteParsed, mergedArr);
        } else if (isPrefHlc) {
          const localParsed = JSON.parse(localStr);
          const remoteParsed = JSON.parse(remoteStr);
          const mergedObj = this.mergePrefHlc(localParsed.data || {}, remoteParsed.data || {});
          merged[fullKey] = resolveCollectionResult(localStr, remoteStr, localParsed, remoteParsed, mergedObj);
        } else if (isHiddenCourses || isPinnedItems) {
          const localParsed = JSON.parse(localStr);
          const remoteParsed = JSON.parse(remoteStr);
          const bucket = isHiddenCourses ? 'hiddenCourses' : 'pinnedItems';
          const bucketMap = mergedPrefHlc?.[bucket];
          const localArr = Array.isArray(localParsed.data) ? localParsed.data.map(String) : [];
          const remoteArr = Array.isArray(remoteParsed.data) ? remoteParsed.data.map(String) : [];
          if (bucketMap && Object.keys(bucketMap).length > 0) {
            const mergedArr = this.mergePrefSetArray(
              localArr,
              remoteArr,
              bucketMap,
              hasLocalPrefHlc,
              hasRemotePrefHlc
            );
            merged[fullKey] = resolveCollectionResult(localStr, remoteStr, localParsed, remoteParsed, mergedArr);
          } else {
            const localTime = new Date(localParsed.timestamp || 0).getTime();
            const remoteTime = new Date(remoteParsed.timestamp || 0).getTime();
            merged[fullKey] = remoteTime > localTime ? remoteStr : localStr;
          }
        } else if (isAlertSettings) {
          const localParsed = JSON.parse(localStr);
          const remoteParsed = JSON.parse(remoteStr);
          const localData = localParsed.data && typeof localParsed.data === 'object' ? localParsed.data : {};
          const remoteData = remoteParsed.data && typeof remoteParsed.data === 'object' ? remoteParsed.data : {};
          const mergedObj = this.mergeFieldHlcObject(
            localData,
            remoteData,
            localParsed.timestamp || '',
            remoteParsed.timestamp || ''
          );
          merged[fullKey] = resolveCollectionResult(localStr, remoteStr, localParsed, remoteParsed, mergedObj);
        } else if (isProfile) {
          const localParsed = JSON.parse(localStr);
          const remoteParsed = JSON.parse(remoteStr);
          const localData = localParsed.data && typeof localParsed.data === 'object' ? localParsed.data : {};
          const remoteData = remoteParsed.data && typeof remoteParsed.data === 'object' ? remoteParsed.data : {};
          let mergedObj;
          if (remoteData.isCustomized && !localData.isCustomized) {
            // Preserve user's saved custom profile from Drive over freshly-fetched Google OAuth defaults on re-login
            mergedObj = {
              ...localData,
              ...remoteData,
              email: localData.email || remoteData.email || '',
              avatarUrl: localData.avatarUrl || remoteData.avatarUrl || '',
              isCustomized: true
            };
          } else if (localData.isCustomized && !remoteData.isCustomized) {
            mergedObj = {
              ...remoteData,
              ...localData,
              email: localData.email || remoteData.email || '',
              avatarUrl: localData.avatarUrl || remoteData.avatarUrl || '',
              isCustomized: true
            };
          } else {
            mergedObj = this.mergeFieldHlcObject(
              localData,
              remoteData,
              localParsed.timestamp || '',
              remoteParsed.timestamp || ''
            );
          }
          merged[fullKey] = resolveCollectionResult(localStr, remoteStr, localParsed, remoteParsed, mergedObj);
        } else if (isAssignments) {
          const localParsed = JSON.parse(localStr);
          const remoteParsed = JSON.parse(remoteStr);
          const localArr = localParsed.data || [];
          const remoteArr = remoteParsed.data || [];
          const localIsNewer = new Date(localParsed.timestamp || 0) >= new Date(remoteParsed.timestamp || 0);
          const mergedArr = this.mergeEntitiesById(localArr, remoteArr, localIsNewer, getTombstoneMap('assignments'));
          merged[fullKey] = resolveCollectionResult(localStr, remoteStr, localParsed, remoteParsed, mergedArr);
        } else if (isSchedule) {
          const localParsed = JSON.parse(localStr);
          const remoteParsed = JSON.parse(remoteStr);
          const localArr = localParsed.data || [];
          const remoteArr = remoteParsed.data || [];
          const localIsNewer = new Date(localParsed.timestamp || 0) >= new Date(remoteParsed.timestamp || 0);
          const mergedArr = this.mergeEntitiesById(localArr, remoteArr, localIsNewer, getTombstoneMap('schedule'));
          merged[fullKey] = resolveCollectionResult(localStr, remoteStr, localParsed, remoteParsed, mergedArr);
        } else if (isCourseNotes) {
          const localParsed = JSON.parse(localStr);
          const remoteParsed = JSON.parse(remoteStr);
          const localArr = localParsed.data || [];
          const remoteArr = remoteParsed.data || [];
          const localIsNewer = new Date(localParsed.timestamp || 0) >= new Date(remoteParsed.timestamp || 0);
          const mergedArr = this.mergeEntitiesById(localArr, remoteArr, localIsNewer, getTombstoneMap('courseNotes'));
          merged[fullKey] = resolveCollectionResult(localStr, remoteStr, localParsed, remoteParsed, mergedArr);
        } else if (isExams) {
          const localParsed = JSON.parse(localStr);
          const remoteParsed = JSON.parse(remoteStr);
          const localObj = localParsed.data || { exams: [], manualExams: [], unlisted: null };
          const remoteObj = remoteParsed.data || { exams: [], manualExams: [], unlisted: null };
          const localIsNewer = new Date(localParsed.timestamp || 0) >= new Date(remoteParsed.timestamp || 0);
          
          const mergedManual = this.mergeEntitiesById(
            localObj.manualExams || [],
            remoteObj.manualExams || [],
            localIsNewer,
            getTombstoneMap('manualExams')
          );
          
          let mergedExams;
          let mergedUnlisted;
          
          if (localIsNewer) {
            mergedExams = (localObj.exams && localObj.exams.length > 0) ? localObj.exams : (remoteObj.exams || []);
            mergedUnlisted = localObj.unlisted !== undefined ? localObj.unlisted : remoteObj.unlisted;
          } else {
            mergedExams = (remoteObj.exams && remoteObj.exams.length > 0) ? remoteObj.exams : (localObj.exams || []);
            mergedUnlisted = remoteObj.unlisted !== undefined ? remoteObj.unlisted : localObj.unlisted;
          }

          const mergedExamData = {
            exams: mergedExams,
            manualExams: mergedManual,
            unlisted: mergedUnlisted
          };
          merged[fullKey] = resolveCollectionResult(localStr, remoteStr, localParsed, remoteParsed, mergedExamData);
        } else if (isAcademic) {
          const localParsed = JSON.parse(localStr);
          const remoteParsed = JSON.parse(remoteStr);
          const localTime = new Date(localParsed.data?.updatedAt || localParsed.timestamp || 0).getTime();
          const remoteTime = new Date(remoteParsed.data?.updatedAt || remoteParsed.timestamp || 0).getTime();
          const localData = localParsed.data || {};
          const remoteData = remoteParsed.data || {};
          const mergedAcademic = remoteTime > localTime
            ? {
                ...localData,
                ...remoteData,
                courseCategoryMap: { ...(localData.courseCategoryMap || {}), ...(remoteData.courseCategoryMap || {}) }
              }
            : {
                ...remoteData,
                ...localData,
                courseCategoryMap: { ...(remoteData.courseCategoryMap || {}), ...(localData.courseCategoryMap || {}) }
              };
          merged[fullKey] = resolveCollectionResult(localStr, remoteStr, localParsed, remoteParsed, mergedAcademic);
        } else if (isSentNotifications) {
          const localParsed = JSON.parse(localStr);
          const remoteParsed = JSON.parse(remoteStr);
          const mergedArr = this.mergeSentNotifications(localParsed.data || [], remoteParsed.data || []);
          merged[fullKey] = resolveCollectionResult(localStr, remoteStr, localParsed, remoteParsed, mergedArr);
        } else if (isNotificationLedger) {
          const localParsed = JSON.parse(localStr);
          const remoteParsed = JSON.parse(remoteStr);
          const mergedObj = this.mergeNotificationLedger(localParsed.data || {}, remoteParsed.data || {});
          merged[fullKey] = resolveCollectionResult(localStr, remoteStr, localParsed, remoteParsed, mergedObj);
        } else if (isNotificationHistory) {
          const localParsed = JSON.parse(localStr);
          const remoteParsed = JSON.parse(remoteStr);
          const mergedArr = this.mergeNotificationHistory(localParsed.data || [], remoteParsed.data || []);
          merged[fullKey] = resolveCollectionResult(localStr, remoteStr, localParsed, remoteParsed, mergedArr);
        } else if (isDailyEmailLimit) {
          const localParsed = JSON.parse(localStr);
          const remoteParsed = JSON.parse(remoteStr);
          const mergedLimit = this.mergeDailyEmailLimit(localParsed.data || {}, remoteParsed.data || {});
          merged[fullKey] = resolveCollectionResult(localStr, remoteStr, localParsed, remoteParsed, mergedLimit);
        } else {
          // General scalar settings & lastSync metadata: LWW based on numeric timestamp
          let localObj, remoteObj;
          try { localObj = JSON.parse(localStr); } catch { localObj = null; }
          try { remoteObj = JSON.parse(remoteStr); } catch { remoteObj = null; }

          if (!localObj && remoteObj) {
            merged[fullKey] = remoteStr;
          } else if (!remoteObj || localObj.timestamp === undefined || remoteObj.timestamp === undefined) {
            merged[fullKey] = localStr;
          } else {
            const localTime = new Date(localObj.timestamp).getTime();
            const remoteTime = new Date(remoteObj.timestamp).getTime();
            if (!Number.isFinite(localTime) && Number.isFinite(remoteTime)) {
              merged[fullKey] = remoteStr;
            } else if (Number.isFinite(localTime) && !Number.isFinite(remoteTime)) {
              merged[fullKey] = localStr;
            } else {
              merged[fullKey] = remoteTime > localTime ? remoteStr : localStr;
            }
          }
        }
      } catch (err) {
        logger.error(`Error merging payload key: ${fullKey}. Falling back to local.`, err);
        merged[fullKey] = localStr;
      }
    });

    return merged;
  }

  safeParseDataArray(rawStr) {
    if (!rawStr) return [];
    try {
      const parsed = JSON.parse(rawStr);
      return Array.isArray(parsed?.data) ? parsed.data : [];
    } catch {
      return [];
    }
  }

  safeParseDataObject(rawStr) {
    if (!rawStr) return {};
    try {
      const parsed = JSON.parse(rawStr);
      return parsed?.data && typeof parsed.data === 'object' && !Array.isArray(parsed.data) ? parsed.data : {};
    } catch {
      return {};
    }
  }

  mergePrefHlc(localPref = {}, remotePref = {}) {
    const mergeBucket = (localBucket = {}, remoteBucket = {}) => {
      const merged = {};
      const allIds = new Set([
        ...Object.keys(localBucket && typeof localBucket === 'object' ? localBucket : {}),
        ...Object.keys(remoteBucket && typeof remoteBucket === 'object' ? remoteBucket : {})
      ]);
      Array.from(allIds).sort().forEach((id) => {
        const a = localBucket?.[id];
        const b = remoteBucket?.[id];
        if (b?.hlc) receiveHlc(b.hlc);
        if (!a && b) {
          merged[id] = b;
        } else if (a && !b) {
          merged[id] = a;
        } else if (a && b) {
          merged[id] = compareHlc(b.hlc, a.hlc) > 0 ? b : a;
        }
      });
      return merged;
    };

    return {
      hiddenCourses: mergeBucket(localPref.hiddenCourses, remotePref.hiddenCourses),
      pinnedItems: mergeBucket(localPref.pinnedItems, remotePref.pinnedItems)
    };
  }

  mergePrefSetArray(localArr, remoteArr, bucketMap, hasLocalPrefHlc, hasRemotePrefHlc) {
    const activeSet = new Set();
    Object.entries(bucketMap || {}).forEach(([id, entry]) => {
      if (entry && entry.active === true) {
        activeSet.add(String(id));
      }
    });
    // Preserve items from a legacy v2 peer that lacked pref_hlc if not explicitly deactivated
    if (!hasLocalPrefHlc) {
      localArr.forEach((id) => {
        if (!bucketMap[id]) activeSet.add(String(id));
      });
    }
    if (!hasRemotePrefHlc) {
      remoteArr.forEach((id) => {
        if (!bucketMap[id]) activeSet.add(String(id));
      });
    }

    const sameElements = (arr) => arr.length === activeSet.size && arr.every((id) => activeSet.has(id));
    if (sameElements(localArr)) return localArr;
    if (sameElements(remoteArr)) return remoteArr;
    return Array.from(activeSet).sort();
  }

  mergeFieldHlcObject(localData = {}, remoteData = {}, localWrapperTs = '', remoteWrapperTs = '') {
    const localFieldHlc = localData._fieldHlc && typeof localData._fieldHlc === 'object' ? localData._fieldHlc : null;
    const remoteFieldHlc = remoteData._fieldHlc && typeof remoteData._fieldHlc === 'object' ? remoteData._fieldHlc : null;

    if (remoteFieldHlc) {
      Object.values(remoteFieldHlc).forEach((hlc) => {
        if (hlc) receiveHlc(hlc);
      });
    }

    if (!localFieldHlc && !remoteFieldHlc) {
      const cmp = compareHlc(remoteWrapperTs, localWrapperTs);
      return cmp > 0 ? { ...localData, ...remoteData } : { ...remoteData, ...localData };
    }

    const allFieldKeys = new Set([
      ...Object.keys(localData),
      ...Object.keys(remoteData)
    ]);
    allFieldKeys.delete('_fieldHlc');

    const mergedObj = {};
    const mergedFieldHlc = {};

    Array.from(allFieldKeys).sort().forEach((field) => {
      const hasLocal = Object.prototype.hasOwnProperty.call(localData, field);
      const hasRemote = Object.prototype.hasOwnProperty.call(remoteData, field);
      const lClock = localFieldHlc?.[field] || (hasLocal ? localWrapperTs : '');
      const rClock = remoteFieldHlc?.[field] || (hasRemote ? remoteWrapperTs : '');

      if (hasLocal && !hasRemote) {
        mergedObj[field] = localData[field];
        if (lClock) mergedFieldHlc[field] = lClock;
      } else if (!hasLocal && hasRemote) {
        mergedObj[field] = remoteData[field];
        if (rClock) mergedFieldHlc[field] = rClock;
      } else {
        const cmp = compareHlc(rClock, lClock);
        if (cmp > 0) {
          mergedObj[field] = remoteData[field];
          if (rClock) mergedFieldHlc[field] = rClock;
        } else {
          mergedObj[field] = localData[field];
          if (lClock) mergedFieldHlc[field] = lClock;
        }
      }
    });

    mergedObj._fieldHlc = mergedFieldHlc;
    return mergedObj;
  }

  mergeDeletedIds(localList = [], remoteList = []) {
    const cutoff = Date.now() - 180 * 24 * 60 * 60 * 1000; // 180-day retention
    const map = new Map();
    [...(remoteList || []), ...(localList || [])].forEach(entry => {
      if (!entry || !entry.id || !entry.entityType) return;
      const clock = entry.deletedHlc || entry.deletedAt || 0;
      const t = hlcTimestampMs(clock);
      if (!Number.isFinite(t) || t < cutoff) return;
      const key = `${entry.entityType}::${entry.id}`;
      const prev = map.get(key);
      const prevClock = prev ? (prev.deletedHlc || prev.deletedAt || 0) : 0;
      if (!prev || compareHlc(clock, prevClock) > 0) {
        map.set(key, entry);
      }
    });
    return Array.from(map.values())
      .sort((a, b) => compareHlc(a.deletedHlc || a.deletedAt, b.deletedHlc || b.deletedAt))
      .slice(-2000);
  }

  /**
   * Helper to merge arrays of entities using Hybrid Logical Clocks (HLC),
   * per-field CRDT resolution (`status`, `notes`, `dueDate`), and cross-device tombstones.
   */
  mergeEntitiesById(localList, remoteList, localIsNewer = false, tombstones = new Map()) {
    void localIsNewer;
    const mergedMap = new Map();

    const getEntityClock = (item) => item?.updatedHlc || item?.updatedAt || item?.timestamp || 0;

    const resolveStatusField = (localItem, remoteItem) => {
      const localClock = localItem.statusHlc || localItem.statusUpdatedAt || '';
      const remoteClock = remoteItem.statusHlc || remoteItem.statusUpdatedAt || '';
      if (localClock || remoteClock) {
        if (compareHlc(remoteClock, localClock) > 0) {
          return {
            status: remoteItem.status || localItem.status,
            ...(remoteItem.statusUpdatedAt !== undefined ? { statusUpdatedAt: remoteItem.statusUpdatedAt } : {}),
            ...(remoteItem.statusHlc !== undefined ? { statusHlc: remoteItem.statusHlc } : {})
          };
        }
        return {
          status: localItem.status || remoteItem.status,
          ...(localItem.statusUpdatedAt !== undefined ? { statusUpdatedAt: localItem.statusUpdatedAt } : {}),
          ...(localItem.statusHlc !== undefined ? { statusHlc: localItem.statusHlc } : {})
        };
      }
      return {
        status: (localItem.status === 'done' || localItem.status === 'read') ? localItem.status : (remoteItem.status || localItem.status),
        statusUpdatedAt: undefined
      };
    };

    const resolveNotesField = (localItem, remoteItem, remoteWinsBase) => {
      const localClock = localItem.notesHlc || localItem.notesUpdatedAt || '';
      const remoteClock = remoteItem.notesHlc || remoteItem.notesUpdatedAt || '';
      if (localClock || remoteClock) {
        if (compareHlc(remoteClock, localClock) > 0) {
          return {
            notes: remoteItem.notes ?? '',
            ...(remoteItem.notesUpdatedAt !== undefined ? { notesUpdatedAt: remoteItem.notesUpdatedAt } : {}),
            ...(remoteItem.notesHlc !== undefined ? { notesHlc: remoteItem.notesHlc } : {})
          };
        }
        return {
          notes: localItem.notes ?? '',
          ...(localItem.notesUpdatedAt !== undefined ? { notesUpdatedAt: localItem.notesUpdatedAt } : {}),
          ...(localItem.notesHlc !== undefined ? { notesHlc: localItem.notesHlc } : {})
        };
      }
      if (remoteWinsBase) {
        if (!remoteItem.notes && localItem.notes) {
          return { notes: localItem.notes };
        }
        return remoteItem.notes !== undefined ? { notes: remoteItem.notes } : {};
      }
      if (!localItem.notes && remoteItem.notes) {
        return { notes: remoteItem.notes };
      }
      return localItem.notes !== undefined ? { notes: localItem.notes } : {};
    };

    const resolveDueDateField = (localItem, remoteItem) => {
      const localClock = localItem.dueDateHlc || localItem.dueDateUpdatedAt || '';
      const remoteClock = remoteItem.dueDateHlc || remoteItem.dueDateUpdatedAt || '';
      if (!localClock && !remoteClock) return {};
      if (compareHlc(remoteClock, localClock) > 0) {
        return {
          dueDate: remoteItem.dueDate,
          ...(remoteItem.customDueDate !== undefined ? { customDueDate: remoteItem.customDueDate } : {}),
          ...(remoteItem.dueDateUpdatedAt !== undefined ? { dueDateUpdatedAt: remoteItem.dueDateUpdatedAt } : {}),
          ...(remoteItem.dueDateHlc !== undefined ? { dueDateHlc: remoteItem.dueDateHlc } : {})
        };
      }
      return {
        dueDate: localItem.dueDate,
        ...(localItem.customDueDate !== undefined ? { customDueDate: localItem.customDueDate } : {}),
        ...(localItem.dueDateUpdatedAt !== undefined ? { dueDateUpdatedAt: localItem.dueDateUpdatedAt } : {}),
        ...(localItem.dueDateHlc !== undefined ? { dueDateHlc: localItem.dueDateHlc } : {})
      };
    };

    // Map local items unless invalidated by a strictly newer cross-device tombstone
    (localList || []).forEach(item => {
      if (!item || !item.id) return;
      const idStr = String(item.id);
      const tombClock = tombstones?.get(idStr);
      if (tombClock !== undefined && compareHlc(tombClock, getEntityClock(item)) > 0) return;
      mergedMap.set(idStr, item);
    });

    let addedRemoteItem = false;

    // Merge remote items (pure LWW-Element-Set union + HLC tombstones; never drop unseen remote items)
    (remoteList || []).forEach(remoteItem => {
      if (!remoteItem || !remoteItem.id) return;
      if (remoteItem.updatedHlc) receiveHlc(remoteItem.updatedHlc);
      if (remoteItem.statusHlc) receiveHlc(remoteItem.statusHlc);
      if (remoteItem.notesHlc) receiveHlc(remoteItem.notesHlc);
      if (remoteItem.dueDateHlc) receiveHlc(remoteItem.dueDateHlc);

      const idStr = String(remoteItem.id);
      const tombClock = tombstones?.get(idStr);
      const remoteClock = getEntityClock(remoteItem);
      if (tombClock !== undefined && compareHlc(tombClock, remoteClock) > 0) return;

      const localItem = mergedMap.get(idStr);

      if (!localItem) {
        mergedMap.set(idStr, remoteItem);
        addedRemoteItem = true;
      } else {
        const localClock = getEntityClock(localItem);
        const remoteWinsBase = compareHlc(remoteClock, localClock) > 0;
        const statusFields = resolveStatusField(localItem, remoteItem);
        const notesFields = resolveNotesField(localItem, remoteItem, remoteWinsBase);
        const dueDateFields = resolveDueDateField(localItem, remoteItem);

        if (remoteWinsBase) {
          mergedMap.set(idStr, {
            ...localItem,
            ...remoteItem,
            ...dueDateFields,
            ...notesFields,
            ...statusFields
          });
        } else {
          const nextItem = {
            ...localItem,
            ...dueDateFields,
            ...notesFields,
            ...statusFields
          };
          if (JSON.stringify(nextItem) !== JSON.stringify(localItem)) {
            mergedMap.set(idStr, nextItem);
          }
        }
      }
    });

    const result = Array.from(mergedMap.values());
    // When combining distinct items from both non-empty sides, sort deterministically by id
    // so multi-device merges in any order converge to byte-identical arrays.
    if (addedRemoteItem && (localList || []).length > 0 && (remoteList || []).length > 0) {
      result.sort((a, b) => String(a.id).localeCompare(String(b.id)));
    }
    return result;
  }

  mergeSentNotifications(localList, remoteList) {
    const map = new Map();
    [...(remoteList || []), ...(localList || [])].forEach(item => {
      if (!item || !item.assignmentId || !item.type) return;
      const key = `${item.assignmentId}::${item.type}`;
      const existing = map.get(key);
      if (!existing) {
        map.set(key, item);
      } else {
        const existingTime = new Date(existing.sentAt || 0).getTime();
        const candidateTime = new Date(item.sentAt || 0).getTime();
        if (candidateTime < existingTime) {
          map.set(key, item);
        }
      }
    });
    return Array.from(map.values());
  }

  mergeNotificationLedger(localObj = {}, remoteObj = {}) {
    const statusPrecedence = {
      DELIVERED: 5,
      AMBIGUOUS_TIMEOUT: 4,
      FAILED_PERMANENT: 3,
      FAILED_RETRYABLE: 2,
      CLAIMED: 1
    };
    const merged = {};
    const keys = new Set([
      ...Object.keys(remoteObj && typeof remoteObj === 'object' ? remoteObj : {}),
      ...Object.keys(localObj && typeof localObj === 'object' ? localObj : {})
    ]);

    keys.forEach(eventKey => {
      const a = localObj?.[eventKey];
      const b = remoteObj?.[eventKey];
      if (!a && b) {
        merged[eventKey] = b;
        return;
      }
      if (a && !b) {
        merged[eventKey] = a;
        return;
      }
      if (!a || !b) return;

      const rankA = statusPrecedence[a.status] || 0;
      const rankB = statusPrecedence[b.status] || 0;
      let winner;
      if (rankA !== rankB) {
        winner = rankA > rankB ? { ...b, ...a } : { ...a, ...b };
      } else {
        const timeA = new Date(a.updatedAt || a.deliveredAt || a.lastAttemptAt || 0).getTime() || 0;
        const timeB = new Date(b.updatedAt || b.deliveredAt || b.lastAttemptAt || 0).getTime() || 0;
        winner = timeB > timeA ? { ...a, ...b } : { ...b, ...a };
      }
      winner.attemptCount = Math.max(Number(a.attemptCount) || 0, Number(b.attemptCount) || 0);
      merged[eventKey] = winner;
    });

    return merged;
  }

  mergeNotificationHistory(localList, remoteList) {
    const map = new Map();
    [...(remoteList || []), ...(localList || [])].forEach(item => {
      if (!item || !item.id) return;
      const idStr = String(item.id);
      const existing = map.get(idStr);
      if (!existing) {
        map.set(idStr, item);
      } else {
        const existingTime = new Date(existing.updatedAt || existing.sentAt || 0).getTime();
        const candidateTime = new Date(item.updatedAt || item.sentAt || 0).getTime();
        const winner = candidateTime >= existingTime ? { ...existing, ...item } : { ...item, ...existing };
        // Once read on any device, keep read unless explicitly marked unread with a newer timestamp.
        if (candidateTime === existingTime && (existing.read === true || item.read === true)) {
          winner.read = true;
        }
        map.set(idStr, winner);
      }
    });
    return Array.from(map.values())
      .sort((a, b) => new Date(b.sentAt || 0).getTime() - new Date(a.sentAt || 0).getTime())
      .slice(0, 100);
  }

  mergeDailyEmailLimit(localLimit, remoteLimit) {
    const localDate = localLimit?.lastSentDate || '';
    const remoteDate = remoteLimit?.lastSentDate || '';
    if (localDate === remoteDate) {
      return {
        lastSentDate: localDate,
        count: Math.max(Number(localLimit?.count) || 0, Number(remoteLimit?.count) || 0)
      };
    }
    return remoteDate > localDate
      ? { lastSentDate: remoteDate, count: Number(remoteLimit?.count) || 0 }
      : { lastSentDate: localDate, count: Number(localLimit?.count) || 0 };
  }
}

export const syncManager = new SyncManager();
