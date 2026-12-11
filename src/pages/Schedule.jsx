import { useState, useEffect, useRef, useMemo, useCallback, useContext } from 'react';
import { useSearchParams, useNavigate, useLocation } from 'react-router-dom';
import {
  CalendarDays, CalendarX2, Plus, Clock,
  ChevronLeft, ChevronRight, Upload, RefreshCw, MoreHorizontal,
  Trash2, Calendar as CalendarIcon, BookOpen, ClipboardCheck
} from 'lucide-react';
import { t } from '../utils/i18n';
import { useSettings } from '../contexts/SettingsContext';
import { useClassroom } from '../contexts/ClassroomContext';
import { useClassroomUI } from '../contexts/ClassroomUIContext';
import { useAuth } from '../contexts/AuthContext';
import { ToastContext } from '../contexts/ToastContext';
import { useExams } from '../hooks/useExams';
import { calendarSyncManager } from '../services/CalendarSyncManager';
import { getToken, getActiveEmail } from '../utils/storage';
import { fetchAccountCalendarEvents, filterPersonalCalendarEvents } from '../services/calendarSync';
import { resolveAccountContext } from '../utils/accountMode';
import { parseExamDate } from '../utils/examDate';
import { parseLocalDateInput } from '../utils/dateUtils';
import {
  resolveCourseEndDate,
  resolveEntryPauseRanges,
  isEntryPausedOnDate,
  isScheduleEntryActiveOnDate,
} from '../utils/courseEndDate';
import RegImportModal from '../components/RegImportModal';
import PageHeader from '../components/PageHeader';
import { DAYS, JS_DAY_MAP } from '../constants/dateConstants';
import {
  WEEKDAYS,
  PRESET_COLORS,
  getTodayKey,
  toLocalDateStr,
  normalizeClockTime,
  timeToMinutes,
  getWeekDates,
  getMonthHeaderLabel,
  filterOutExamConflicts,
} from '../features/schedule/scheduleHelpers';
import MiniCalendarPopover from '../features/schedule/MiniCalendarPopover';
import WeeklyGrid from '../features/schedule/WeeklyGrid';
import DailyList from '../features/schedule/DailyList';
import ScheduleModal from '../features/schedule/ScheduleModal';

const GOOGLE_CALENDAR_COLOR = '#60A5FA';
const BANGKOK_TIME_FORMATTER = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Bangkok', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
});

function toBangkokDateAndTime(value, isAllDay) {
  if (isAllDay) return { date: value, time: '00:00' };
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Bangkok', year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(date).reduce((acc, part) => {
    if (part.type !== 'literal') acc[part.type] = part.value;
    return acc;
  }, {});
  return { date: `${parts.year}-${parts.month}-${parts.day}`, time: BANGKOK_TIME_FORMATTER.format(date) };
}

function mapGoogleCalendarEvent(event) {
  const start = toBangkokDateAndTime(event.start, event.isAllDay);
  const end = toBangkokDateAndTime(event.end, event.isAllDay);
  if (!start || !end || !/^\\d{4}-\\d{2}-\\d{2}$/.test(start.date)) return null;
  const [year, month, day] = start.date.split('-').map(Number);
  return {
    id: `google-calendar-${event.id}`,
    googleCalendarEventId: event.sourceEventId || event.id,
    googleCalendarId: event.calendarId || '',
    googleCalendarName: event.calendarName || 'Google Calendar',
    googleCalendarUrl: event.htmlLink || '',
    title: event.title || '(No title)',
    day: JS_DAY_MAP[new Date(year, month - 1, day).getDay()],
    date: start.date,
    startTime: event.isAllDay ? '09:00' : start.time,
    endTime: event.isAllDay ? '10:00' : end.time,
    room: event.location || '',
    color: event.calendarColor || GOOGLE_CALENDAR_COLOR,
    notes: '',
    isGoogleCalendar: true,
    isAllDay: Boolean(event.isAllDay),
  };
}


const SCHEDULE_VIEW_STORAGE_KEY = 'classroom_hub_schedule_view';

function getSavedScheduleView() {
  try {
    const saved = window.localStorage.getItem(SCHEDULE_VIEW_STORAGE_KEY);
    return saved === 'weekly' || saved === 'daily' ? saved : null;
  } catch {
    return null;
  }
}

function saveScheduleView(view) {
  if (view !== 'weekly' && view !== 'daily') return;
  try {
    window.localStorage.setItem(SCHEDULE_VIEW_STORAGE_KEY, view);
  } catch {
    // Keep URL state working when browser storage is unavailable.
  }
}

// ─── MAIN MINIMALIST SCHEDULE PAGE ─────────────────────────────────
export default function Schedule() {
  const { lang } = useSettings();
  const { profile, accessToken } = useAuth();
  const toast = useContext(ToastContext);
  const {
    schedule, handleSaveScheduleEntry, handleDeleteScheduleEntry,
    handleClearSchedule, extensionStatus, requestExtensionSync
  } = useClassroom();
  const ui = useClassroomUI();
  const visibleCourses = useMemo(() => ui?.visibleCourses || [], [ui?.visibleCourses]);
  const visibleAssignments = useMemo(() => ui?.visibleAssignments || [], [ui?.visibleAssignments]);

  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const location = useLocation();

  const isTh = lang === 'th';
  const accountCtx = useMemo(
    () => resolveAccountContext(profile?.email || getActiveEmail(), profile),
    [profile]
  );
  const todayKey = getTodayKey();
  const isCompactViewport = typeof window !== 'undefined' && window.innerWidth < 768;
  const responsiveDefaultViewType = isCompactViewport ? 'daily' : 'weekly';
  const savedScheduleView = getSavedScheduleView();
  const defaultViewType = savedScheduleView || responsiveDefaultViewType;
  const viewTypeParam = searchParams.get('view');
  const viewType = viewTypeParam === 'weekly' || viewTypeParam === 'daily'
    ? viewTypeParam
    : defaultViewType;
  const rawSelectedDay = searchParams.get('day') || todayKey;
  const selectedDay = DAYS.includes(rawSelectedDay) ? rawSelectedDay : todayKey;
  const weekOffset = parseInt(searchParams.get('week') || '0', 10) || 0;

  const updateScheduleParams = useCallback((updates) => {
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      Object.entries(updates).forEach(([k, v]) => {
        if (v === null || v === undefined || (k === 'view' && v === defaultViewType) || (k === 'week' && Number(v) === 0)) {
          next.delete(k);
        } else {
          next.set(k, String(v));
        }
      });
      return next;
    }, { replace: true });
  }, [setSearchParams, defaultViewType]);

  const setViewType = useCallback((v) => {
    saveScheduleView(v);
    updateScheduleParams({ view: v });
  }, [updateScheduleParams]);
  const setSelectedDay = useCallback((d) => updateScheduleParams({ day: d }), [updateScheduleParams]);
  const setWeekOffset = useCallback((updater) => {
    const nextVal = typeof updater === 'function' ? updater(weekOffset) : updater;
    updateScheduleParams({ week: nextVal });
  }, [updateScheduleParams, weekOffset]);

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isRegImportOpen, setIsRegImportOpen] = useState(false);
  const [isMiniCalOpen, setIsMiniCalOpen] = useState(false);
  const [isMoreMenuOpen, setIsMoreMenuOpen] = useState(false);
  const [editingEntry, setEditingEntry] = useState(null);
  const [prefillData, setPrefillData] = useState(null);
  const [showClearConfirm, setShowClearConfirm] = useState(false);
  const [showExamsLayer, setShowExamsLayer] = useState(true);
  const [showAssignmentsLayer, setShowAssignmentsLayer] = useState(true);
  const [showWeekendOverride, setShowWeekendOverride] = useState(false);
  const [calSyncState, setCalSyncState] = useState(calendarSyncManager.state);
  const [googleCalendarEvents, setGoogleCalendarEvents] = useState([]);

  const miniCalRef = useRef(null);
  const moreMenuRef = useRef(null);

  const [currentMinutes, setCurrentMinutes] = useState(() => {
    const now = new Date();
    return now.getHours() * 60 + now.getMinutes();
  });

  useEffect(() => {
    const interval = setInterval(() => {
      const now = new Date();
      setCurrentMinutes(now.getHours() * 60 + now.getMinutes());
    }, 60000);
    return () => clearInterval(interval);
  }, []);

  useEffect(() => calendarSyncManager.subscribe((st) => setCalSyncState(st)), []);

  useEffect(() => {
    const handleOutside = (e) => {
      if (miniCalRef.current && !miniCalRef.current.contains(e.target)) setIsMiniCalOpen(false);
      if (moreMenuRef.current && !moreMenuRef.current.contains(e.target)) {
        setIsMoreMenuOpen(false);
        setShowClearConfirm(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  const activeEmail = (profile?.email || '').toLowerCase().trim();
  const { allExams } = useExams(activeEmail, lang, schedule, profile?.studentId);

  const examScheduleEntries = useMemo(() => {
    return allExams.map((ex) => {
      let startTime = '09:00';
      let endTime = '12:00';
      if (ex.time && typeof ex.time === 'string') {
        const parts = ex.time.split(/[-–]/).map((s) => normalizeClockTime(s));
        if (parts.length === 2 && parts[0] && parts[1]) {
          startTime = parts[0];
          endTime = parts[1];
        }
      }
      let dateVal = '';
      if (typeof ex.rawIsoDate === 'string') {
        const isoPrefix = ex.rawIsoDate.split('T')[0];
        if (/^\d{4}-\d{2}-\d{2}$/.test(isoPrefix)) dateVal = isoPrefix;
      }
      if (!dateVal && ex.date) {
        const parsed = parseExamDate(ex.date);
        if (parsed) dateVal = toLocalDateStr(parsed);
      }
      if (!dateVal) return null;
      const [ey, em, ed] = dateVal.split('-').map(Number);
      const d = new Date(ey, em - 1, ed);
      if (Number.isNaN(d.getTime()) || d.getFullYear() !== ey || d.getMonth() !== em - 1 || d.getDate() !== ed) {
        return null;
      }
      return {
        id: `exam-${ex.id}`,
        title: ex.subjectName || ex.courseName || 'Exam',
        courseCode: ex.subjectCode || ex.courseCode || '',
        day: JS_DAY_MAP[d.getDay()],
        date: dateVal,
        startTime,
        endTime,
        room: ex.room ? `${ex.room}${ex.seat ? ` (${ex.seat})` : ''}` : '',
        color: '#F14C4C',
        notes: ex.seat ? `Seat/Row: ${ex.seat}` : '',
        isExam: true,
      };
    }).filter(Boolean);
  }, [allExams]);

  const assignmentScheduleEntries = useMemo(() => {
    return visibleAssignments
      .filter((a) => a.status !== 'done' && a.status !== 'read' && a.dueDate)
      .map((a) => {
        let dateVal;
        let startTime;
        let endTime;
        if (typeof a.dueDate === 'string' && a.dueDate.includes('T')) {
          const dObj = parseLocalDateInput(a.dueDate);
          if (!dObj) return null;
          dateVal = toLocalDateStr(dObj);
          const endMins = Math.max(60, dObj.getHours() * 60 + dObj.getMinutes());
          const startMins = Math.max(0, endMins - 90);
          startTime = `${String(Math.floor(startMins / 60)).padStart(2, '0')}:${String(startMins % 60).padStart(2, '0')}`;
          endTime = `${String(Math.floor(endMins / 60)).padStart(2, '0')}:${String(endMins % 60).padStart(2, '0')}`;
        } else {
          dateVal = a.dueDate;
          startTime = '08:00';
          endTime = '09:30';
        }
        if (!dateVal) return null;
        const [ay, am, ad] = dateVal.split('-').map(Number);
        const d = new Date(ay, am - 1, ad);
        return {
          id: `assignment-${a.id}`,
          rawAssignmentId: a.id,
          title: a.title,
          courseCode: a.course || '',
          day: JS_DAY_MAP[d.getDay()],
          date: dateVal,
          startTime,
          endTime,
          room: '',
          color: a.courseColor || '#C586C0',
          notes: a.description || '',
          isAssignment: true,
        };
      }).filter(Boolean);
  }, [visibleAssignments]);

  const resolvedSchedule = useMemo(() => {
    return schedule.map((entry) => {
      if (entry.date || entry.isExam || entry.isAssignment) return entry;
      const effectiveEnd = resolveCourseEndDate(entry, allExams);
      const pauseRanges = resolveEntryPauseRanges(entry, allExams);
      return {
        ...entry,
        _effectiveEndDate: effectiveEnd,
        _endDateResolved: true,
        _pauseRanges: pauseRanges,
        _pauseRangesResolved: true,
      };
    });
  }, [schedule, allExams]);

  const weekDates = useMemo(() => getWeekDates(weekOffset, lang), [weekOffset, lang]);
  const googleCalendarScheduleEntries = useMemo(
    () => googleCalendarEvents.map(mapGoogleCalendarEvent).filter(Boolean),
    [googleCalendarEvents]
  );
  const combinedSchedule = useMemo(() => [
    ...resolvedSchedule,
    ...(showExamsLayer ? examScheduleEntries : []),
    ...(showAssignmentsLayer ? assignmentScheduleEntries : []),
    ...googleCalendarScheduleEntries,
  ], [resolvedSchedule, examScheduleEntries, assignmentScheduleEntries, googleCalendarScheduleEntries, showExamsLayer, showAssignmentsLayer]);
  const monthHeader = useMemo(() => getMonthHeaderLabel(weekDates, lang), [weekDates, lang]);
  const weekRangeStr = weekDates?.mon && weekDates?.sun ? `${weekDates.mon.formatted} – ${weekDates.sun.formatted}` : '';

  const loadGoogleCalendarEvents = useCallback(async () => {
    const activeToken = getToken() || accessToken;
    if (!activeToken || !weekDates?.mon?.dateStr || !weekDates?.sun?.dateStr) {
      setGoogleCalendarEvents([]);
      setGoogleCalendars([]);
      setGoogleCalendarWarning('');
      setGoogleCalendarError('');
      setGoogleCalendarLoading(false);
      return;
    }
    setGoogleCalendarLoading(true);
    setGoogleCalendarError('');
    try {
      const timeMin = new Date(`${weekDates.mon.dateStr}T00:00:00+07:00`).toISOString();
      const timeMax = new Date(Date.parse(`${weekDates.sun.dateStr}T00:00:00+07:00`) + 86400000).toISOString();
      const result = await fetchAccountCalendarEvents(activeToken, { timeMin, timeMax });
      setGoogleCalendars(result.calendars || []);
      setGoogleCalendarEvents(filterPersonalCalendarEvents(result.events || [], activeEmail));
      setGoogleCalendarWarning(result.failedCalendars?.length
        ? (isTh ? `โหลดบางปฏิทินไม่สำเร็จ: ${result.failedCalendars.join(', ')}` : `Some calendars could not be loaded: ${result.failedCalendars.join(', ')}`)
        : '');
    } catch (err) {
      setGoogleCalendarEvents([]);
      setGoogleCalendars([]);
      setGoogleCalendarWarning('');
      const message = err?.message || '';
      const needsCalendarPermission = message.includes('403') || message.toLowerCase().includes('insufficient') || message.toLowerCase().includes('forbidden');
      setGoogleCalendarError(needsCalendarPermission
        ? (isTh ? 'Google ยังไม่ได้อนุญาตให้อ่านรายชื่อปฏิทิน กรุณาออกจากระบบแล้วเข้าสู่ระบบบัญชี Google เดิมอีกครั้งเพื่ออนุมัติสิทธิ์ Calendar' : 'Google has not granted calendar-list access yet. Sign out and sign back in to this same Google account to approve the Calendar permission.')
        : (err?.message || (isTh ? 'โหลดปฏิทิน Google ไม่สำเร็จ' : 'Could not load Google Calendar events.')));
    } finally {
      setGoogleCalendarLoading(false);
    }
  }, [accessToken, activeEmail, isTh, weekDates]);

  useEffect(() => {
    let active = true;
    const load = async () => { if (active) await loadGoogleCalendarEvents(); };
    const onFocus = () => { if (document.visibilityState === 'visible') load(); };
    load();
    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onFocus);
    window.addEventListener('classroom_hub_calendar_updated', load);
    return () => {
      active = false;
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onFocus);
      window.removeEventListener('classroom_hub_calendar_updated', load);
    };
  }, [loadGoogleCalendarEvents]);

  const weekStatusInfo = useMemo(() => {
    let totalRecurring = 0;
    let pausedCount = 0;
    let endedCount = 0;
    resolvedSchedule.forEach((entry) => {
      if (entry.date || entry.isExam || entry.isAssignment) return;
      const dStr = weekDates[entry.day]?.dateStr;
      if (!dStr) return;
      if (entry.deletedAt && dStr >= entry.deletedAt) return;
      totalRecurring++;
      if (entry._effectiveEndDate && dStr > entry._effectiveEndDate) {
        endedCount++;
      } else if (isEntryPausedOnDate(entry, dStr)) {
        pausedCount++;
      }
    });
    return { totalRecurring, pausedCount, endedCount };
  }, [resolvedSchedule, weekDates]);

  const { startHour, endHour } = useMemo(() => {
    let minH = 8;
    let maxH = 18;
    combinedSchedule.forEach((e) => {
      if (e.isAssignment) return;
      const s = Math.floor(timeToMinutes(e.startTime) / 60);
      const en = Math.ceil(timeToMinutes(e.endTime) / 60);
      if (s > 0 && s < minH) minH = Math.max(6, s);
      if (en > maxH) maxH = Math.min(23, en);
    });
    return { startHour: minH, endHour: maxH };
  }, [combinedSchedule]);

  const hasWeekendItems = useMemo(() => {
    return combinedSchedule.some((e) => {
      if (e.day !== 'sat' && e.day !== 'sun') return false;
      const dStr = weekDates[e.day]?.dateStr;
      if (!dStr) return false;
      return isScheduleEntryActiveOnDate(e, dStr);
    });
  }, [combinedSchedule, weekDates]);

  const visibleDays = (showWeekendOverride || hasWeekendItems) ? DAYS : WEEKDAYS;

  const todayClasses = useMemo(() => {
    const today = new Date();
    const tKey = JS_DAY_MAP[today.getDay()];
    const tStr = toLocalDateStr(today);
    const activeEx = [];
    const activeReg = [];
    combinedSchedule.forEach((e) => {
      if (e.isAssignment) return;
      if (!isScheduleEntryActiveOnDate(e, tStr)) return;
      if (e.isExam) {
        activeEx.push(e);
      } else if (e.day === tKey) {
        activeReg.push(e);
      }
    });
    return [...filterOutExamConflicts(activeReg, activeEx), ...activeEx]
      .sort((a, b) => timeToMinutes(a.startTime) - timeToMinutes(b.startTime));
  }, [combinedSchedule]);

  const nextTodayClass = useMemo(() => {
    return todayClasses.find((c) => timeToMinutes(c.endTime) > currentMinutes) || null;
  }, [todayClasses, currentMinutes]);

  const handleSyncCalendarNow = async () => {
    const activeToken = getToken() || accessToken;
    const email = (profile?.email || '').toLowerCase().trim();
    if (!activeToken || !email) {
      toast?.addToast?.(
        isTh ? 'กรุณาเชื่อมต่อบัญชี Google ก่อนซิงค์ปฏิทิน' : 'Please connect Google account first.',
        'warning'
      );
      return;
    }
    try {
      await calendarSyncManager.runSync(activeToken, email);
      toast?.addToast?.(
        isTh ? 'ซิงค์ตารางเรียนและวันสอบเข้า Google Calendar แล้ว' : 'Synced to Google Calendar!',
        'success'
      );
    } catch (err) {
      const msg = err?.message || '';
      const isPermErr = err?.code === 403 || msg.includes('403') || msg.toLowerCase().includes('insufficient');
      toast?.addToast?.(
        isPermErr
          ? (isTh
              ? 'ไม่มีสิทธิ์ Google Calendar (403): กรุณาออกจากระบบแล้วล็อกอิน Google ใหม่'
              : 'Calendar permission missing (403): Please log out and sign in again.')
          : (isTh ? `ซิงค์ปฏิทินไม่สำเร็จ: ${msg || 'เกิดข้อผิดพลาด'}` : `Calendar sync failed: ${msg || 'Error'}`),
        'error'
      );
    }
  };

  const openAddModal = useCallback((day, startTime, endTime, dateVal = '') => {
    setEditingEntry(null);
    setPrefillData({ day, startTime, endTime, date: dateVal });
    setIsModalOpen(true);
  }, []);

  const openEditModal = useCallback((entry, clickedDateStr) => {
    const currentFrom = `${location.pathname}${location.search}`;
    if (entry.isAssignment && entry.rawAssignmentId) {
      navigate(`/assignments/${entry.rawAssignmentId}`, { state: { from: currentFrom } });
      return;
    }
    if (entry.isExam) {
      navigate('/exam-room', { state: { from: currentFrom } });
      return;
    }
    if (entry.isGoogleCalendar) {
      if (entry.googleCalendarUrl && typeof window !== 'undefined') {
        window.open(entry.googleCalendarUrl, '_blank', 'noopener,noreferrer');
      }
      return;
    }
    setEditingEntry({ ...entry, _clickedDateStr: clickedDateStr });
    setPrefillData(null);
    setIsModalOpen(true);
  }, [location.pathname, location.search, navigate]);

  const openBlankAdd = useCallback(() => {
    setEditingEntry(null);
    setPrefillData(null);
    setIsModalOpen(true);
  }, []);

  const handleSave = useCallback((entryData) => {
    handleSaveScheduleEntry(entryData);
    setIsModalOpen(false);
    setEditingEntry(null);
    setPrefillData(null);
  }, [handleSaveScheduleEntry]);

  const handleDelete = useCallback((id) => {
    handleDeleteScheduleEntry(id, editingEntry?._clickedDateStr);
    setIsModalOpen(false);
    setEditingEntry(null);
  }, [handleDeleteScheduleEntry, editingEntry]);

  const modalEntry = editingEntry || (prefillData ? {
    title: '', courseCode: '', courseId: '',
    day: prefillData.day, date: prefillData.date,
    startTime: prefillData.startTime, endTime: prefillData.endTime,
    room: '', color: PRESET_COLORS[0], notes: '',
  } : null);

  return (
    <div className="space-y-4 sm:space-y-6">
      <PageHeader
        title={t('schedule', lang)}
        description={t('scheduleDesc', lang)}
        icon={CalendarDays}
        actions={
          <>
            <div className="flex items-center bg-[var(--surface)] border border-[var(--border)] rounded-xl p-0.5 text-xs">
              <button
                type="button"
                onClick={() => setViewType('weekly')}
                aria-label={t('weeklyView', lang)}
                className={`px-3 py-1.5 rounded-lg font-medium transition-colors cursor-pointer ${
                  viewType === 'weekly' ? 'bg-[var(--primary-active)] text-white' : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {isTh ? 'สัปดาห์' : 'Week'}
              </button>
              <button
                type="button"
                onClick={() => setViewType('daily')}
                aria-label={t('dailyView', lang)}
                className={`px-3 py-1.5 rounded-lg font-medium transition-colors cursor-pointer ${
                  viewType === 'daily' ? 'bg-[var(--primary-active)] text-white' : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {isTh ? 'รายวัน' : 'Day'}
              </button>
            </div>

            {accountCtx.features.regImport && (
              <button
                type="button"
                onClick={() => setIsRegImportOpen(true)}
                className="inline-flex items-center gap-1.5 bg-[var(--surface)] hover:bg-[var(--surface-hover)] text-[var(--text-primary)] border border-[var(--border)] text-xs font-medium px-3 py-2.5 rounded-xl transition-colors cursor-pointer"
              >
                <Upload size={13} className="text-[var(--primary-bright)]" />
                <span>{t('importReg', lang)}</span>
              </button>
            )}

            <button
              type="button"
              onClick={openBlankAdd}
              className="inline-flex items-center gap-1.5 bg-[var(--primary)] hover:bg-[var(--primary-hover)] text-white text-xs font-medium px-3.5 py-2.5 rounded-xl transition-colors cursor-pointer"
            >
              <Plus size={14} />
              <span>{t('addSchedule', lang)}</span>
            </button>

            <div className="relative" ref={moreMenuRef}>
              <button
                type="button"
                onClick={() => setIsMoreMenuOpen((prev) => !prev)}
                aria-label={isTh ? 'ตัวเลือกเพิ่มเติม' : 'More options'}
                className="p-2.5 rounded-xl bg-[var(--surface)] hover:bg-[var(--surface-hover)] border border-[var(--border)] text-[var(--text-secondary)] hover:text-[var(--text-heading)] transition-colors cursor-pointer"
              >
                <MoreHorizontal size={16} />
              </button>

              {isMoreMenuOpen && (
                <div className="absolute right-0 top-full mt-2 z-40 w-56 bg-[var(--surface)] border border-[var(--border-strong)] rounded-xl p-1.5 space-y-0.5 text-xs">
                  {accountCtx.features.regExtension && extensionStatus?.connected && (
                    <button
                      type="button"
                      onClick={() => {
                        requestExtensionSync?.();
                        setIsMoreMenuOpen(false);
                      }}
                      className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-emerald-300 hover:bg-[var(--surface-hover)] cursor-pointer text-left"
                    >
                      <span className="w-2 h-2 rounded-full bg-emerald-400 shrink-0" />
                      <span>{isTh ? 'ซิงค์จาก Extension เดี๋ยวนี้' : 'Sync from Extension'}</span>
                    </button>
                  )}

                  {profile?.email && (
                    <button
                      type="button"
                      onClick={() => {
                        handleSyncCalendarNow();
                        setIsMoreMenuOpen(false);
                      }}
                      disabled={calSyncState === 'syncing'}
                      className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-[var(--text-primary)] hover:bg-[var(--surface-hover)] cursor-pointer text-left disabled:opacity-50"
                    >
                      <RefreshCw size={13} className={`text-[var(--primary-bright)] shrink-0 ${calSyncState === 'syncing' ? 'animate-spin' : ''}`} />
                      <span>
                        {calSyncState === 'syncing'
                          ? (isTh ? 'กำลังซิงค์ปฏิทิน...' : 'Syncing Calendar...')
                          : (isTh ? 'ซิงค์ขึ้น Google Calendar' : 'Sync Google Calendar')}
                      </span>
                    </button>
                  )}

                  {viewType === 'weekly' && !hasWeekendItems && (
                    <button
                      type="button"
                      onClick={() => {
                        setShowWeekendOverride((prev) => !prev);
                        setIsMoreMenuOpen(false);
                      }}
                      className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-[var(--text-primary)] hover:bg-[var(--surface-hover)] cursor-pointer text-left"
                    >
                      <CalendarDays size={13} className="text-[var(--text-muted)] shrink-0" />
                      <span>
                        {showWeekendOverride
                          ? (isTh ? 'แสดงเฉพาะ จ.–ศ.' : 'Show Mon–Fri only')
                          : (isTh ? 'แสดง เสาร์–อาทิตย์ ด้วย' : 'Show Sat–Sun')}
                      </span>
                    </button>
                  )}

                  {schedule.length > 0 && (
                    <div className="pt-1 mt-1 border-t border-[var(--border)]">
                      {showClearConfirm ? (
                        <div className="flex items-center gap-1 px-2 py-1">
                          <button
                            type="button"
                            onClick={() => {
                              handleClearSchedule();
                              setShowClearConfirm(false);
                              setIsMoreMenuOpen(false);
                            }}
                            className="flex-1 py-1.5 rounded-lg bg-rose-600 text-white font-medium cursor-pointer"
                          >
                            {t('confirmBtn', lang)}
                          </button>
                          <button
                            type="button"
                            onClick={() => setShowClearConfirm(false)}
                            className="px-2.5 py-1.5 rounded-lg bg-[var(--app-bg)] text-[var(--text-primary)] cursor-pointer"
                          >
                            {t('cancelBtn', lang)}
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setShowClearConfirm(true)}
                          className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-rose-400 hover:bg-rose-500/10 cursor-pointer text-left"
                        >
                          <Trash2 size={13} className="shrink-0" />
                          <span>{t('clearAllSchedule', lang)}</span>
                        </button>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          </>
        }
      />

      {/* Contextual Date & Week Navigation Strip */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 sm:gap-3 bg-[var(--surface)] border border-[var(--border)] rounded-2xl px-3 py-2.5 sm:px-4 sm:py-3">
        <div className="relative flex items-center gap-3 flex-wrap" ref={miniCalRef}>
          <button
            type="button"
            onClick={() => setIsMiniCalOpen((prev) => !prev)}
            className="inline-flex items-center gap-2 text-left group cursor-pointer px-2.5 py-1.5 rounded-lg bg-[var(--app-bg)] border border-[var(--border)] hover:border-[var(--primary)]/60 transition-colors"
            title={isTh ? 'เลือกวันที่จากปฏิทิน' : 'Pick date from calendar'}
          >
            <CalendarIcon size={14} strokeWidth={1.5} className="text-[var(--primary-bright)] shrink-0" />
            <span className="text-sm font-medium text-[var(--text-heading)] group-hover:text-[var(--primary-bright)] transition-colors">
              {monthHeader || t('scheduleTitle', lang)}
            </span>
          </button>

          <span className="text-xs text-[var(--text-secondary)] font-medium font-mono tabular-nums">
            {weekRangeStr}
          </span>

          {isMiniCalOpen && (
            <MiniCalendarPopover
              schedule={combinedSchedule}
              lang={lang}
              weekOffset={weekOffset}
              setWeekOffset={setWeekOffset}
              weekDates={weekDates}
              onClose={() => setIsMiniCalOpen(false)}
            />
          )}
        </div>

        <div className="flex items-center bg-[var(--app-bg)] border border-[var(--border)] rounded-lg p-0.5">
          <button
            type="button"
            onClick={() => setWeekOffset((prev) => prev - 1)}
            aria-label={t('prevWeek', lang)}
            className="p-1.5 rounded-md text-[var(--text-secondary)] hover:text-[var(--text-heading)] hover:bg-[var(--surface-hover)] cursor-pointer transition-colors"
          >
            <ChevronLeft size={14} strokeWidth={1.5} />
          </button>
          <button
            type="button"
            onClick={() => setWeekOffset(0)}
            className={`px-3 py-1 rounded-md text-xs font-medium cursor-pointer transition-colors ${
              weekOffset === 0 ? 'text-[var(--primary-bright)]' : 'text-[var(--text-secondary)] hover:text-[var(--text-heading)]'
            }`}
          >
            {isTh ? 'วันนี้' : 'Today'}
          </button>
          <button
            type="button"
            onClick={() => setWeekOffset((prev) => prev + 1)}
            aria-label={t('nextWeek', lang)}
            className="p-1.5 rounded-md text-[var(--text-secondary)] hover:text-[var(--text-heading)] hover:bg-[var(--surface-hover)] cursor-pointer transition-colors"
          >
            <ChevronRight size={14} strokeWidth={1.5} />
          </button>
        </div>
      </div>

      {/* ── CALM SUMMARY STRIP + LAYER TOGGLES ─────────────────────── */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 bg-[var(--surface)] border border-[var(--border)] rounded-xl px-3.5 py-3 sm:px-4 text-xs">
        <div className="flex items-start sm:items-center gap-2.5 min-w-0">
          <Clock size={14} strokeWidth={1.5} className="text-[var(--primary-bright)] shrink-0 mt-0.5 sm:mt-0" />
          {todayClasses.length > 0 ? (
            <div className="line-clamp-2 sm:line-clamp-none sm:truncate text-[var(--text-primary)]">
              <span className="font-medium text-[var(--text-heading)]">
                {isTh ? `วันนี้ ${todayClasses.length} คาบ` : `Today: ${todayClasses.length} classes`}
              </span>
              {nextTodayClass && (
                <span className="text-[var(--text-secondary)]">
                  {' · '}
                  {isTh ? 'ถัดไป' : 'Next'}{' '}
                  <span className="font-mono tabular-nums text-[var(--primary-bright)]">{nextTodayClass.startTime}</span>{' '}
                  <span className="text-[var(--text-heading)]">{nextTodayClass.title}</span>
                  {nextTodayClass.room ? ` (${nextTodayClass.room})` : ''}
                </span>
              )}
            </div>
          ) : (
            <span className="text-[var(--text-secondary)]">
              {schedule.length === 0
                ? (isTh ? 'ยังไม่มีตารางเรียน — กด "นำเข้า Reg" หรือคลิกช่องว่างบนตารางเพื่อเพิ่ม' : 'No classes yet — click "Import Reg" or any slot to add')
                : (isTh ? 'วันนี้ไม่มีคาบเรียน' : 'No classes scheduled today')}
            </span>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0 text-[11px]">
          <button
            type="button"
            onClick={() => setShowExamsLayer((p) => !p)}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border transition-colors cursor-pointer ${
              showExamsLayer
                ? 'bg-rose-500/15 border-rose-500/35 text-rose-300'
                : 'bg-[var(--app-bg)] border-[var(--border)] text-[var(--text-muted)]'
            }`}
          >
            <ClipboardCheck size={12} strokeWidth={1.5} />
            <span>{isTh ? 'วันสอบ' : 'Exams'}</span>
          </button>
          <button
            type="button"
            onClick={() => setShowAssignmentsLayer((p) => !p)}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border transition-colors cursor-pointer ${
              showAssignmentsLayer
                ? 'bg-[var(--primary)]/15 border-[var(--primary)]/35 text-[var(--primary-bright)]'
                : 'bg-[var(--app-bg)] border-[var(--border)] text-[var(--text-muted)]'
            }`}
          >
            <BookOpen size={12} strokeWidth={1.5} />
            <span>{isTh ? 'งานส่ง' : 'Tasks'}</span>
          </button>
        </div>
      </div>

      {weekStatusInfo.pausedCount > 0 && (
        <div className="flex items-center gap-2 text-xs text-amber-200/90 bg-amber-500/10 border border-amber-500/25 rounded-lg px-3.5 py-2">
          <CalendarDays size={14} strokeWidth={1.5} className="text-amber-300 shrink-0" />
          <span>
            {weekStatusInfo.pausedCount === weekStatusInfo.totalRecurring
              ? (isTh
                  ? 'งดเรียนช่วงสอบกลางภาคทุกวิชาในสัปดาห์นี้ — หลังสอบกลางภาคจะกลับมาเรียนปกติ'
                  : 'All recurring classes are paused for Midterm week — resuming normally afterward')
              : (isTh
                  ? `งดเรียนช่วงสอบกลางภาค ${weekStatusInfo.pausedCount} คาบในสัปดาห์นี้ — หลังสอบจะกลับมาเรียนปกติ`
                  : `${weekStatusInfo.pausedCount} recurring slots paused for Midterm week — resuming normally afterward`)}
          </span>
        </div>
      )}

      {weekStatusInfo.endedCount > 0 && (
        <div className="flex items-center gap-2 text-xs text-[var(--text-secondary)] bg-[var(--surface)]/70 border border-[var(--border)] rounded-lg px-3.5 py-2">
          <CalendarX2 size={14} strokeWidth={1.5} className="text-[var(--text-muted)] shrink-0" />
          <span>
            {weekStatusInfo.endedCount === weekStatusInfo.totalRecurring
              ? (isTh
                  ? 'วิชาเรียนประจำปิดคอร์สครบแล้วในสัปดาห์นี้ (หยุดเรียนก่อนสอบปลายภาค 1 สัปดาห์)'
                  : 'All recurring courses have ended for this week (closed 1 week before finals)')
              : (isTh
                  ? `ปิดคอร์สแล้ว ${weekStatusInfo.endedCount} คาบในสัปดาห์นี้ (หยุดเรียนก่อนสอบ 1 สัปดาห์)`
                  : `${weekStatusInfo.endedCount} recurring slots ended this week (closed 1 week before exam)`)}
          </span>
        </div>
      )}

      {viewType === 'weekly' ? (
        <WeeklyGrid
          schedule={combinedSchedule}
          lang={lang}
          todayKey={todayKey}
          currentMinutes={currentMinutes}
          weekDates={weekDates}
          weekOffset={weekOffset}
          visibleDays={visibleDays}
          startHour={startHour}
          endHour={endHour}
          onClickBlock={openEditModal}
          onClickEmpty={openAddModal}
        />
      ) : (
        <DailyList
          schedule={combinedSchedule}
          lang={lang}
          todayKey={todayKey}
          selectedDay={selectedDay}
          setSelectedDay={setSelectedDay}
          weekDates={weekDates}
          onClickCard={openEditModal}
          onClickAdd={openAddModal}
        />
      )}

      <p className="text-[11px] text-[var(--text-muted)] px-1">
        {isTh
          ? 'คลิกที่ช่องว่างเพื่อเพิ่มคาบเรียน · คลิกวิชาเรียนเพื่อแก้ไขหรือดูวันปิดคอร์ส · งดเรียนช่วงสอบกลางภาคอัตโนมัติ และปิดคอร์สก่อนสอบปลายภาค 1 สัปดาห์'
          : 'Click an empty slot to add · Click any class to edit · Auto-pauses during Midterm week and closes 1 week before Finals'}
      </p>

      {isModalOpen && (
        <ScheduleModal
          key={editingEntry?.id || 'new'}
          isOpen={isModalOpen}
          entry={editingEntry || modalEntry}
          visibleCourses={visibleCourses}
          schedule={resolvedSchedule}
          allExams={allExams}
          lang={lang}
          onSave={handleSave}
          onDelete={handleDelete}
          onClose={() => {
            setIsModalOpen(false);
            setEditingEntry(null);
            setPrefillData(null);
          }}
        />
      )}

      {accountCtx.features.regImport && isRegImportOpen && (
        <RegImportModal
          isOpen={isRegImportOpen}
          defaultFocus="schedule"
          lang={lang}
          onClose={() => setIsRegImportOpen(false)}
          onImported={(parsed) => {
            const parts = [];
            if (parsed.meta.totalScheduleSlots > 0) {
              parts.push(isTh ? `ตารางเรียน ${parsed.meta.totalScheduleSlots} คาบ` : `${parsed.meta.totalScheduleSlots} classes`);
            }
            if (parsed.meta.totalExams > 0) {
              parts.push(isTh ? `วันสอบ ${parsed.meta.totalExams} รายการ` : `${parsed.meta.totalExams} exams`);
            }
            toast?.addToast?.(
              isTh ? `นำเข้าสำเร็จ: ${parts.join(', ')}` : `Imported: ${parts.join(', ')}`,
              'success'
            );
          }}
        />
      )}
    </div>
  );
}
