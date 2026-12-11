/* eslint-disable react-refresh/only-export-components */
import React, { createContext, useContext, useState, useEffect, useCallback, useRef } from 'react';
import {
  getEnableEmailAlerts, setEnableEmailAlerts, getAlertSettings,
  saveAlertSettings, getSundayDigestTime, setSundayDigestTime,
  getNotificationHistory, getDailyEmailLimit, addNotificationHistoryLog,
  markNotificationRead, markAllNotificationsRead,
  getActiveEmail
} from '../utils/storage';
import { useAuth } from './AuthContext';
import { StorageRepository } from '../repositories/StorageRepository';
import { syncManager } from '../services/SyncManager';
import { calendarSyncManager } from '../services/CalendarSyncManager';
import { NotificationService } from '../services/NotificationService';
import { DiscordService } from '../services/DiscordService';
import { NotificationLedger } from '../services/notifications/NotificationLedger';
import { getCookieConsent } from '../utils/cookieConsent';
import { DISCORD_NOTIFICATIONS_ENABLED } from '../config/notificationChannels';

export const SettingsContext = createContext(null);

const CALENDAR_SETTING_FIELDS = new Set([
  'calendarReminderEnabled',
  'calendarReminderValue',
  'calendarReminderUnit'
]);

function normalizeCalendarSettings(settings) {
  const unit = settings.calendarReminderUnit || 'minutes';
  const maxByUnit = unit === 'days' ? 28 : unit === 'hours' ? 672 : 40320;
  const parsed = parseInt(settings.calendarReminderValue, 10);
  const clamped = Number.isFinite(parsed)
    ? Math.min(Math.max(parsed, 0), maxByUnit)
    : 10;
  return {
    ...settings,
    calendarReminderUnit: unit,
    calendarReminderValue: clamped
  };
}

function normalizeTodayLimit(limitData) {
  const todayStamp = NotificationService.localDateStamp();
  if (!limitData || limitData.lastSentDate !== todayStamp) {
    return { lastSentDate: limitData?.lastSentDate || todayStamp, count: 0 };
  }
  return { ...limitData, count: Number(limitData.count) || 0 };
}

export const SettingsProvider = ({ children }) => {
  const auth = useAuth() || {};
  const { isLoggedIn = false, isCachedSession = false, rememberedAccount = null, accessToken = null } = auth;
  const hasWorkspaceSession = Boolean(isLoggedIn || isCachedSession || rememberedAccount?.email);
  const [lang, setLang] = useState(() => localStorage.getItem('classroom_hub_language') || 'en');
  const userEmail = rememberedAccount?.email || getActiveEmail();

  const [emailAlerts, setEmailAlerts] = useState(false);
  const [alertSettings, setAlertSettingsState] = useState(() => getAlertSettings(getActiveEmail()));
  const alertSettingsRef = useRef(alertSettings);
  const [sundayTime, setSundayTimeState] = useState('18:00');
  const [historyLogs, setHistoryLogs] = useState([]);
  const [dailyLimit, setDailyLimit] = useState({ count: 0 });
  const [discordTelemetry, setDiscordTelemetry] = useState(() => NotificationLedger.getTelemetry(getActiveEmail()));

  useEffect(() => {
    alertSettingsRef.current = alertSettings;
  }, [alertSettings]);

  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.documentElement.lang = lang === 'th' ? 'th' : 'en';
    }
  }, [lang]);

  const reloadSettings = useCallback(() => {
    const email = getActiveEmail();
    if (!email) {
      const fallbackSettings = getAlertSettings('');
      setEmailAlerts(false);
      setAlertSettingsState(fallbackSettings);
      alertSettingsRef.current = fallbackSettings;
      setSundayTimeState('18:00');
      setHistoryLogs([]);
      setDailyLimit({ count: 0 });
      setDiscordTelemetry(NotificationLedger.getTelemetry(''));
      return;
    }
    const store = StorageRepository.getScopedStorage();
    const userLangKey = `classroom_hub_${email}_language`;
    let savedUserLang = store.getItem(userLangKey);
    if (!savedUserLang && typeof localStorage !== 'undefined' && store !== localStorage) {
      const legacyLang = localStorage.getItem(userLangKey);
      if (legacyLang) {
        try { store.setItem(userLangKey, legacyLang); } catch { /* ignore */ }
        localStorage.removeItem(userLangKey);
        savedUserLang = legacyLang;
      }
    }
    if (savedUserLang) {
      setLang(savedUserLang);
      const consent = getCookieConsent();
      if (!consent || consent.preferences !== false) {
        localStorage.setItem('classroom_hub_language', savedUserLang);
      }
    }
    const nextAlertSettings = getAlertSettings(email);
    setEmailAlerts(getEnableEmailAlerts(email));
    setAlertSettingsState(nextAlertSettings);
    alertSettingsRef.current = nextAlertSettings;
    setSundayTimeState(getSundayDigestTime(email));
    setHistoryLogs(getNotificationHistory(email));
    setDailyLimit(normalizeTodayLimit(getDailyEmailLimit(email)));
    setDiscordTelemetry(NotificationLedger.getTelemetry(email));
  }, []);

  useEffect(() => {
    if (userEmail && hasWorkspaceSession) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      reloadSettings();
    } else if (!hasWorkspaceSession) {
      const fallbackSettings = getAlertSettings(userEmail);
      setEmailAlerts(false);
      setAlertSettingsState(fallbackSettings);
      alertSettingsRef.current = fallbackSettings;
      setSundayTimeState('18:00');
      setHistoryLogs([]);
      setDailyLimit({ count: 0 });
    }
  }, [userEmail, hasWorkspaceSession, reloadSettings]);

  const toggleLang = useCallback(() => {
    const email = getActiveEmail() || userEmail;
    const nextLang = lang === 'en' ? 'th' : 'en';
    setLang(nextLang);
    const consent = getCookieConsent();
    if (!consent || consent.preferences !== false) {
      localStorage.setItem('classroom_hub_language', nextLang);
      if (email) {
        const store = StorageRepository.getScopedStorage();
        const userLangKey = `classroom_hub_${email}_language`;
        store.setItem(userLangKey, nextLang);
        if (typeof localStorage !== 'undefined' && store !== localStorage) {
          localStorage.removeItem(userLangKey);
        }
        StorageRepository.recordOutboxChange('language', email);
        syncManager.queueSync(accessToken, email);
      }
    }
  }, [lang, userEmail, accessToken]);

  const handleToggleAlerts = useCallback((val) => {
    const email = getActiveEmail() || userEmail;
    setEmailAlerts(val);
    setEnableEmailAlerts(val, email);
    addNotificationHistoryLog({
      title: val
        ? (lang === 'en' ? 'Enabled Gmail Notification System' : 'เปิดใช้งานระบบแจ้งเตือนทาง Gmail')
        : (lang === 'en' ? 'Disabled Gmail Notification System' : 'ปิดใช้งานระบบแจ้งเตือนทาง Gmail'),
      type: 'settings_change',
      read: true
    }, email);
    setHistoryLogs(getNotificationHistory(email));
    syncManager.queueSync(accessToken, email);
  }, [userEmail, lang, accessToken]);

  const handleToggleSetting = useCallback((field) => {
    const email = getActiveEmail() || userEmail;
    const current = alertSettingsRef.current || {};
    const updated = normalizeCalendarSettings({ ...current, [field]: !current[field] });
    alertSettingsRef.current = updated;
    setAlertSettingsState(updated);
    saveAlertSettings(updated, email);
    syncManager.queueSync(accessToken, email);
    if (CALENDAR_SETTING_FIELDS.has(field)) {
      calendarSyncManager.queueSync(accessToken, email);
    } else if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
      window.dispatchEvent(new CustomEvent('classroom_hub_alert_settings_changed', { detail: { email, field } }));
    }
  }, [userEmail, accessToken]);

  const handleUpdateSetting = useCallback((field, value) => {
    const email = getActiveEmail() || userEmail;
    const current = alertSettingsRef.current || {};
    const patch = { [field]: value };
    if (field === 'discordWebhookUrl') {
      const prevCheck = DiscordService.validateWebhookUrl(current.discordWebhookUrl || '');
      const nextCheck = DiscordService.validateWebhookUrl(value || '');
      if (DISCORD_NOTIFICATIONS_ENABLED && !prevCheck.valid && nextCheck.valid && !current.discordEnabled) {
        // Auto-enable Discord alerts when a valid webhook URL is configured for the first time
        patch.discordEnabled = true;
      }
      if (nextCheck.valid && nextCheck.url !== prevCheck.url && email) {
        // Switching to a new webhook URL clears previously permanently-failed ledger entries
        NotificationLedger.clearFailedEntries(email);
      }
    }
    const updated = normalizeCalendarSettings({ ...current, ...patch });
    alertSettingsRef.current = updated;
    setAlertSettingsState(updated);
    saveAlertSettings(updated, email);
    syncManager.queueSync(accessToken, email);
    if (CALENDAR_SETTING_FIELDS.has(field)) {
      calendarSyncManager.queueSync(accessToken, email);
    } else if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
      window.dispatchEvent(new CustomEvent('classroom_hub_alert_settings_changed', { detail: { email, field } }));
    }
  }, [userEmail, accessToken]);

  const handleTimeChange = useCallback((time) => {
    const email = getActiveEmail() || userEmail;
    setSundayTimeState(time);
    setSundayDigestTime(time, email);
    syncManager.queueSync(accessToken, email);
  }, [userEmail, accessToken]);

  const refreshNotificationData = useCallback(() => {
    const email = getActiveEmail() || userEmail;
    if (email) {
      setHistoryLogs(getNotificationHistory(email));
      setDailyLimit(normalizeTodayLimit(getDailyEmailLimit(email)));
      setDiscordTelemetry(NotificationLedger.getTelemetry(email));
    }
  }, [userEmail]);

  const handleMarkNotificationRead = useCallback((id, read = true) => {
    const email = getActiveEmail() || userEmail;
    if (!email) return;
    const updated = markNotificationRead(id, email, read);
    setHistoryLogs(updated);
    syncManager.queueSync(accessToken, email);
  }, [userEmail, accessToken]);

  const handleMarkAllNotificationsRead = useCallback(() => {
    const email = getActiveEmail() || userEmail;
    if (!email) return;
    const updated = markAllNotificationsRead(email);
    setHistoryLogs(updated);
    syncManager.queueSync(accessToken, email);
  }, [userEmail, accessToken]);

  useEffect(() => {
    const handleSameTabNotificationUpdate = () => {
      refreshNotificationData();
    };
    const handleCrossTabStorage = (e) => {
      if (!e.key) return;
      if (e.key.startsWith('classroom_hub_')) {
        reloadSettings();
      }
    };
    window.addEventListener('classroom_hub_notifications_updated', handleSameTabNotificationUpdate);
    window.addEventListener('storage', handleCrossTabStorage);
    return () => {
      window.removeEventListener('classroom_hub_notifications_updated', handleSameTabNotificationUpdate);
      window.removeEventListener('storage', handleCrossTabStorage);
    };
  }, [refreshNotificationData, reloadSettings]);

  const unreadCount = React.useMemo(
    () => historyLogs.filter(log => !log.read).length,
    [historyLogs]
  );

  const value = React.useMemo(() => ({
    lang, toggleLang, setLang,
    emailAlerts, handleToggleAlerts,
    alertSettings, handleToggleSetting, handleUpdateSetting,
    sundayTime, handleTimeChange,
    historyLogs, unreadCount, dailyLimit, discordTelemetry, refreshNotificationData,
    handleMarkNotificationRead, handleMarkAllNotificationsRead,
    reloadSettings
  }), [
    lang, toggleLang,
    emailAlerts, handleToggleAlerts,
    alertSettings, handleToggleSetting, handleUpdateSetting,
    sundayTime, handleTimeChange,
    historyLogs, unreadCount, dailyLimit, discordTelemetry, refreshNotificationData,
    handleMarkNotificationRead, handleMarkAllNotificationsRead,
    reloadSettings
  ]);

  return <SettingsContext.Provider value={value}>{children}</SettingsContext.Provider>;
};

export const useSettings = () => useContext(SettingsContext);
