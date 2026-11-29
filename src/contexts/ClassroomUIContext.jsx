/* eslint-disable react-refresh/only-export-components */
import { createContext, useContext, useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { getHiddenCourses, saveHiddenCourses, getPinnedItems, savePinnedItems, getActiveEmail, getToken } from '../utils/storage';
import { useClassroom } from './ClassroomContext';
import { useAuth } from './AuthContext';
import { SettingsContext } from './SettingsContext';
import { ToastContext } from './ToastContext';
import { syncManager } from '../services/SyncManager';
import { calendarSyncManager } from '../services/CalendarSyncManager';

export const ClassroomUIContext = createContext(null);

export const ClassroomUIProvider = ({ children }) => {
  const { accessToken, isLoggedIn, profile } = useAuth();
  const settingsCtx = useContext(SettingsContext);
  const toastCtx = useContext(ToastContext);
  const lang = settingsCtx?.lang || 'en';
  const addToast = toastCtx?.addToast;
  const { courses, assignments, resources, syncCourses } = useClassroom();
  
  const [hiddenCourseIds, setHiddenCourseIds] = useState([]);
  const hiddenCourseIdsRef = useRef(hiddenCourseIds);
  const [pinnedItemIds, setPinnedItemIds] = useState([]);
  const pinnedItemIdsRef = useRef(pinnedItemIds);
  const langRef = useRef(lang);

  useEffect(() => {
    langRef.current = lang;
  }, [lang]);

  useEffect(() => {
    hiddenCourseIdsRef.current = hiddenCourseIds;
  }, [hiddenCourseIds]);

  useEffect(() => {
    pinnedItemIdsRef.current = pinnedItemIds;
  }, [pinnedItemIds]);

  const loadHiddenCourses = useCallback((email = '') => {
    setHiddenCourseIds(getHiddenCourses(email));
    setPinnedItemIds(getPinnedItems(email));
  }, []);

  useEffect(() => {
    const activeEmail = profile?.email || getActiveEmail();
    if (isLoggedIn && activeEmail) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      loadHiddenCourses(activeEmail);
    } else {
      loadHiddenCourses('');
    }
  }, [isLoggedIn, profile?.email, loadHiddenCourses]);

  useEffect(() => {
    const unsub = syncManager.subscribe((newState) => {
      if (newState === 'success') {
        const activeEmail = profile?.email || getActiveEmail();
        if (activeEmail) loadHiddenCourses(activeEmail);
      }
    });
    const handleStorage = (e) => {
      if (e.key && (e.key.startsWith('classroom_hub_hidden_courses') || e.key.startsWith('classroom_hub_pinned_items'))) {
        const activeEmail = profile?.email || getActiveEmail();
        if (activeEmail) loadHiddenCourses(activeEmail);
      }
    };
    const handleRemoteApplied = (e) => {
      const activeEmail = (profile?.email || getActiveEmail() || e?.detail?.email || '').toLowerCase().trim();
      if (activeEmail) loadHiddenCourses(activeEmail);
    };
    window.addEventListener('storage', handleStorage);
    window.addEventListener('classroom_hub_remote_applied', handleRemoteApplied);
    return () => {
      unsub();
      window.removeEventListener('storage', handleStorage);
      window.removeEventListener('classroom_hub_remote_applied', handleRemoteApplied);
    };
  }, [profile?.email, loadHiddenCourses]);

  const triggerDrivePreferenceSync = useCallback((email) => {
    const liveToken = getToken() || accessToken;
    if (!email) return;
    syncManager.markDirty(email);
    if (!liveToken) {
      addToast?.(
        langRef.current === 'th'
          ? 'บันทึกไว้ในเครื่องนี้แล้ว แต่เซสชัน Google หมดอายุ — กดซิงค์หรือเข้าสู่ระบบใหม่เพื่ออัปเดตไปยังอุปกรณ์อื่น'
          : 'Saved locally, but Google session expired — please sync or sign in again to update other devices.',
        'warning'
      );
      return;
    }
    syncManager.queueSync(liveToken, email, { debounceMs: 250 });
  }, [accessToken, addToast]);

  const handleToggleCourseVisibility = useCallback((courseId) => {
    const email = profile?.email || getActiveEmail();
    const targetId = String(courseId);
    const current = hiddenCourseIdsRef.current;
    const isUnhiding = current.some(id => String(id) === targetId);
    const updated = isUnhiding
      ? current.filter(id => String(id) !== targetId)
      : [...current, courseId];
    hiddenCourseIdsRef.current = updated;
    setHiddenCourseIds(updated);
    saveHiddenCourses(updated, email);
    triggerDrivePreferenceSync(email);
    const liveToken = getToken() || accessToken;
    calendarSyncManager.queueSync(liveToken, email);
    if (isUnhiding && liveToken) {
      syncCourses?.([courseId]);
    }
  }, [accessToken, profile?.email, syncCourses, triggerDrivePreferenceSync]);

  const handleToggleBulkCourses = useCallback((courseIds, shouldHideAll) => {
    const email = profile?.email || getActiveEmail();
    const prevHidden = hiddenCourseIdsRef.current;
    const updated = shouldHideAll ? [...courseIds] : [];
    hiddenCourseIdsRef.current = updated;
    setHiddenCourseIds(updated);
    saveHiddenCourses(updated, email);
    triggerDrivePreferenceSync(email);
    const liveToken = getToken() || accessToken;
    calendarSyncManager.queueSync(liveToken, email);
    if (!shouldHideAll && liveToken) {
      const unhiddenIds = prevHidden.filter(id => courseIds.includes(id));
      if (unhiddenIds.length > 0) {
        syncCourses?.(unhiddenIds);
      }
    }
  }, [accessToken, profile?.email, syncCourses, triggerDrivePreferenceSync]);

  const handleTogglePinItem = useCallback((itemId) => {
    if (!itemId) return;
    const key = String(itemId);
    const email = profile?.email || getActiveEmail();
    const current = pinnedItemIdsRef.current;
    const updated = current.includes(key)
      ? current.filter(id => id !== key)
      : [key, ...current];
    pinnedItemIdsRef.current = updated;
    setPinnedItemIds(updated);
    savePinnedItems(updated, email);
    if (email) {
      triggerDrivePreferenceSync(email);
    }
  }, [profile?.email, triggerDrivePreferenceSync]);

  const isItemPinned = useCallback((itemId) => {
    if (!itemId) return false;
    return pinnedItemIds.includes(String(itemId));
  }, [pinnedItemIds]);

  const hiddenCourseIdSet = useMemo(
    () => new Set((hiddenCourseIds || []).map((id) => String(id))),
    [hiddenCourseIds]
  );

  const activeCourseIdSet = useMemo(
    () => new Set((courses || []).map((c) => String(c.id))),
    [courses]
  );

  const courseNameMap = useMemo(
    () => new Map((courses || []).map((c) => [String(c.name || '').trim().toLowerCase(), c])),
    [courses]
  );

  const visibleCourses = useMemo(
    () => (courses || []).filter((c) => !hiddenCourseIdSet.has(String(c.id))),
    [courses, hiddenCourseIdSet]
  );

  const isCourseItemVisible = useCallback((item) => {
    if (!item) return false;
    const itemCourseId = item.courseId !== undefined && item.courseId !== null && item.courseId !== ''
      ? String(item.courseId)
      : '';

    if (itemCourseId && hiddenCourseIdSet.has(itemCourseId)) {
      return false;
    }

    const normalizedCourseName = String(item.course || '').trim().toLowerCase();
    const matchedCourse = normalizedCourseName ? courseNameMap.get(normalizedCourseName) : null;
    if (matchedCourse && hiddenCourseIdSet.has(String(matchedCourse.id))) {
      return false;
    }

    // When active Google Classroom courses are loaded, hide orphan items from archived/unenrolled courses
    if (activeCourseIdSet.size > 0) {
      if (itemCourseId && !activeCourseIdSet.has(itemCourseId)) {
        return false;
      }
      const isManualTask = String(item.id || '').startsWith('assign-') && !item.parentResourceId;
      if (!itemCourseId && !isManualTask && normalizedCourseName && !matchedCourse) {
        return false;
      }
    }

    return true;
  }, [hiddenCourseIdSet, activeCourseIdSet, courseNameMap]);

  const visibleAssignments = useMemo(
    () => (assignments || []).filter(isCourseItemVisible),
    [assignments, isCourseItemVisible]
  );

  const visibleResources = useMemo(
    () => (resources || []).filter(isCourseItemVisible),
    [resources, isCourseItemVisible]
  );

  const value = useMemo(() => ({
    hiddenCourseIds,
    pinnedItemIds,
    isItemPinned,
    handleTogglePinItem,
    visibleCourses,
    visibleAssignments,
    visibleResources,
    handleToggleCourseVisibility,
    handleToggleBulkCourses
  }), [
    hiddenCourseIds, pinnedItemIds, isItemPinned, handleTogglePinItem,
    visibleCourses, visibleAssignments, visibleResources,
    handleToggleCourseVisibility, handleToggleBulkCourses
  ]);

  return <ClassroomUIContext.Provider value={value}>{children}</ClassroomUIContext.Provider>;
};

export const useClassroomUI = () => useContext(ClassroomUIContext);
