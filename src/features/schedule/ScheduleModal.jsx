import { useState, useRef, useMemo, useId } from 'react';
import { X, AlertTriangle, Trash2 } from 'lucide-react';
import { t } from '../../utils/i18n';
import { useDialogFocusTrap } from '../../hooks/useDialogFocusTrap';
import { DAYS, JS_DAY_MAP } from '../../constants/dateConstants';
import {
  resolveCourseExamInfo,
  resolveEntryPauseRanges,
  formatCourseEndDateLabel,
} from '../../utils/courseEndDate';
import {
  DAY_KEYS,
  PRESET_COLORS,
  resolveHexColor,
  addHoursToTime,
  toLocalDateStr,
  timeToMinutes,
  hasConflict,
} from './scheduleHelpers';

export default function ScheduleModal({
  isOpen, entry, visibleCourses, schedule, allExams = [], lang, onSave, onDelete, onClose
}) {
  const isEdit = Boolean(entry?.id);
  const titleId = useId();
  const codeId = useId();
  const dateId = useId();
  const endDateId = useId();
  const dayId = useId();
  const startTimeId = useId();
  const endTimeId = useId();
  const roomId = useId();
  const notesId = useId();

  const initialEndDate = entry?.noAutoEndDate ? '' : (entry?.endDate || entry?._effectiveEndDate || '');

  const [formData, setFormData] = useState({
    title: entry?.title || '',
    courseCode: entry?.courseCode || '',
    courseId: entry?.courseId || '',
    day: entry?.day || 'mon',
    date: entry?.date || '',
    endDate: initialEndDate,
    startTime: entry?.startTime || '09:00',
    endTime: entry?.endTime || '10:00',
    room: entry?.room || '',
    color: entry?.color || PRESET_COLORS[0],
    notes: entry?.notes || '',
  });

  const [classType, setClassType] = useState(entry?.id && entry?.date ? 'one-off' : 'recurring');
  const [userClearedEndDate, setUserClearedEndDate] = useState(Boolean(entry?.noAutoEndDate));
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [timeError, setTimeError] = useState('');
  const dialogRef = useRef(null);

  useDialogFocusTrap(isOpen, dialogRef, { onClose });

  const update = (key, value) => setFormData((prev) => ({ ...prev, [key]: value }));

  const autoEndInfo = useMemo(() => {
    if (classType !== 'recurring') return { endDate: '', source: 'none', examDate: '' };
    return resolveCourseExamInfo(
      {
        ...entry,
        courseCode: formData.courseCode,
        date: '',
        endDate: '',
        noAutoEndDate: false,
      },
      allExams
    );
  }, [classType, entry, formData.courseCode, allExams]);

  const modalPauseRanges = useMemo(() => {
    if (classType !== 'recurring') return [];
    return resolveEntryPauseRanges(
      {
        ...entry,
        courseCode: formData.courseCode,
        date: '',
        _pauseRangesResolved: false,
      },
      allExams
    );
  }, [classType, entry, formData.courseCode, allExams]);

  const handleEndDateChange = (nextVal) => {
    update('endDate', nextVal);
    if (!nextVal) {
      setUserClearedEndDate(true);
    } else {
      setUserClearedEndDate(false);
    }
  };

  const handleCourseSelect = (e) => {
    const val = e.target.value;
    if (val === '__custom__') {
      setFormData((prev) => ({ ...prev, title: '', courseCode: '', courseId: '' }));
    } else {
      const course = visibleCourses.find((c) => c.id === val);
      if (course) {
        setFormData((prev) => ({
          ...prev,
          title: course.name,
          courseCode: course.code || '',
          courseId: course.id,
          color: resolveHexColor(course.color || prev.color),
        }));
      }
    }
  };

  const handleDateChange = (dateVal) => {
    update('date', dateVal);
    if (dateVal) {
      const [yy, mm, dd] = dateVal.split('-').map(Number);
      const d = new Date(yy, mm - 1, dd);
      update('day', JS_DAY_MAP[d.getDay()]);
    }
  };

  const handleTypeChange = (type) => {
    setClassType(type);
    if (type === 'recurring') {
      update('date', '');
    } else {
      handleDateChange(toLocalDateStr(new Date()));
    }
  };

  const conflict = useMemo(() => {
    if (!formData.startTime || !formData.endTime) return false;
    if (timeToMinutes(formData.endTime) <= timeToMinutes(formData.startTime)) return false;
    return hasConflict(formData, schedule, entry?.id || null);
  }, [formData, schedule, entry?.id]);

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!formData.title.trim()) return;
    if (timeToMinutes(formData.endTime) <= timeToMinutes(formData.startTime)) {
      setTimeError(t('invalidTimeRange', lang));
      return;
    }
    setTimeError('');
    const trimmedEndDate = classType === 'recurring' ? (formData.endDate || '').trim() : '';
    const disableAutoEnd = classType === 'recurring' && !trimmedEndDate && userClearedEndDate;
    onSave({
      ...(entry?.id ? { id: entry.id } : {}),
      ...(entry?.source ? { source: entry.source } : {}),
      title: formData.title.trim(),
      courseCode: formData.courseCode.trim(),
      courseId: formData.courseId || '',
      day: formData.day,
      date: classType === 'one-off' ? formData.date : '',
      endDate: trimmedEndDate,
      ...(disableAutoEnd ? { noAutoEndDate: true } : { noAutoEndDate: false }),
      startTime: formData.startTime,
      endTime: formData.endTime,
      room: formData.room.trim(),
      color: formData.color,
      notes: formData.notes.trim(),
    });
  };

  if (!isOpen) return null;

  return (
    <div
      ref={dialogRef}
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label={isEdit ? t('editSchedule', lang) : t('addSchedule', lang)}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="bg-[var(--surface)] border border-[var(--border-strong)] rounded-2xl w-full max-w-md max-h-[90dvh] overflow-y-auto">
        <div className="px-5 py-4 border-b border-[var(--border)] flex items-center justify-between">
          <h2 className="text-sm font-medium text-[var(--text-heading)]">
            {isEdit ? t('editSchedule', lang) : t('addSchedule', lang)}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('cancelBtn', lang)}
            className="w-11 h-11 sm:w-9 sm:h-9 -mr-2 sm:mr-0 flex items-center justify-center rounded-lg text-[var(--text-secondary)] hover:text-[var(--text-heading)] hover:bg-[var(--surface-hover)] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary)]"
          >
            <X aria-hidden="true" size={16} strokeWidth={1.5} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          {visibleCourses.length > 0 && (
            <div>
              <label htmlFor={`${titleId}-course`} className="block text-[11px] font-medium text-[var(--text-secondary)] mb-1">
                {t('selectCourse', lang)}
              </label>
              <select
                id={`${titleId}-course`}
                value={formData.courseId || '__custom__'}
                onChange={handleCourseSelect}
                className="w-full min-h-11 sm:min-h-0 bg-[var(--app-bg)] border border-[var(--border)] rounded-lg px-3 py-2 text-base sm:text-xs text-[var(--text-primary)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary)]"
              >
                <option value="__custom__">{t('customEntry', lang)}</option>
                {visibleCourses.map((c) => (
                  <option key={c.id} value={c.id}>{c.code ? `${c.code} — ${c.name}` : c.name}</option>
                ))}
              </select>
            </div>
          )}

          <div className="grid grid-cols-3 gap-2.5">
            <div className="col-span-2">
              <label htmlFor={titleId} className="block text-[11px] font-medium text-[var(--text-secondary)] mb-1">
                {t('courseName', lang)} *
              </label>
              <input
                id={titleId}
                type="text"
                required
                value={formData.title}
                onChange={(e) => update('title', e.target.value)}
                placeholder={lang === 'th' ? 'เช่น Data Structure' : 'e.g. Data Structure'}
                className="w-full min-h-11 sm:min-h-0 bg-[var(--app-bg)] border border-[var(--border)] rounded-lg px-3 py-2 text-base sm:text-xs text-[var(--text-heading)] placeholder-[var(--text-muted)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary)]"
              />
            </div>
            <div>
              <label htmlFor={codeId} className="block text-[11px] font-medium text-[var(--text-secondary)] mb-1">
                {t('courseCodeLabel', lang)}
              </label>
              <input
                id={codeId}
                type="text"
                value={formData.courseCode}
                onChange={(e) => update('courseCode', e.target.value)}
                placeholder="040613..."
                className="w-full min-h-11 sm:min-h-0 bg-[var(--app-bg)] border border-[var(--border)] rounded-lg px-3 py-2 text-base sm:text-xs text-[var(--text-heading)] placeholder-[var(--text-muted)] font-mono tabular-nums focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary)]"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <span className="block text-[11px] font-medium text-[var(--text-secondary)] mb-1">{t('classType', lang)}</span>
              <div className="grid grid-cols-2 bg-[var(--app-bg)] border border-[var(--border)] p-0.5 rounded-lg">
                <button
                  type="button"
                  onClick={() => handleTypeChange('recurring')}
                  className={`min-h-10 sm:min-h-0 py-1.5 rounded-md text-[11px] font-medium cursor-pointer transition-colors ${
                    classType === 'recurring' ? 'bg-[var(--primary)] text-white' : 'text-[var(--text-secondary)]'
                  }`}
                >
                  {lang === 'th' ? 'ทุกสัปดาห์' : 'Weekly'}
                </button>
                <button
                  type="button"
                  onClick={() => handleTypeChange('one-off')}
                  className={`min-h-10 sm:min-h-0 py-1.5 rounded-md text-[11px] font-medium cursor-pointer transition-colors ${
                    classType === 'one-off' ? 'bg-[var(--primary)] text-white' : 'text-[var(--text-secondary)]'
                  }`}
                >
                  {lang === 'th' ? 'ระบุวัน' : 'Once'}
                </button>
              </div>
            </div>

            {classType === 'recurring' ? (
              <div>
                <label htmlFor={dayId} className="block text-[11px] font-medium text-[var(--text-secondary)] mb-1">
                  {lang === 'th' ? 'วันเรียน' : 'Day'}
                </label>
                <select
                  id={dayId}
                  value={formData.day}
                  onChange={(e) => update('day', e.target.value)}
                  className="w-full min-h-11 sm:min-h-0 bg-[var(--app-bg)] border border-[var(--border)] rounded-lg px-3 py-2 text-base sm:text-xs text-[var(--text-heading)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary)]"
                >
                  {DAYS.map((d) => (
                    <option key={d} value={d}>{t(DAY_KEYS[d], lang)}</option>
                  ))}
                </select>
              </div>
            ) : (
              <div>
                <label htmlFor={dateId} className="block text-[11px] font-medium text-[var(--text-secondary)] mb-1">
                  {t('selectDate', lang)}
                </label>
                <input
                  id={dateId}
                  type="date"
                  value={formData.date}
                  onChange={(e) => handleDateChange(e.target.value)}
                  className="w-full min-h-11 sm:min-h-0 bg-[var(--app-bg)] border border-[var(--border)] rounded-lg px-3 py-2 text-base sm:text-xs text-[var(--text-heading)] font-mono focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary)]"
                />
              </div>
            )}
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label htmlFor={startTimeId} className="block text-[11px] font-medium text-[var(--text-secondary)] mb-1">
                {t('startTime', lang)}
              </label>
              <input
                id={startTimeId}
                type="time"
                required
                value={formData.startTime}
                onChange={(e) => {
                  setTimeError('');
                  update('startTime', e.target.value);
                }}
                className="w-full min-h-11 sm:min-h-0 bg-[var(--app-bg)] border border-[var(--border)] rounded-lg px-3 py-2 text-base sm:text-xs text-[var(--text-heading)] font-mono tabular-nums focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary)]"
              />
            </div>
            <div>
              <label htmlFor={endTimeId} className="block text-[11px] font-medium text-[var(--text-secondary)] mb-1">
                {t('endTime', lang)}
              </label>
              <input
                id={endTimeId}
                type="time"
                required
                value={formData.endTime}
                onChange={(e) => {
                  setTimeError('');
                  update('endTime', e.target.value);
                }}
                className="w-full min-h-11 sm:min-h-0 bg-[var(--app-bg)] border border-[var(--border)] rounded-lg px-3 py-2 text-base sm:text-xs text-[var(--text-heading)] font-mono tabular-nums focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary)]"
              />
            </div>
          </div>

          {/* Quick Duration Chips */}
          <div className="flex items-center gap-1.5 text-[11px]">
            <span className="text-[var(--text-muted)]">{lang === 'th' ? 'ระยะเวลา:' : 'Duration:'}</span>
            {[1, 2, 3].map((hrs) => (
              <button
                key={hrs}
                type="button"
                onClick={() => {
                  setTimeError('');
                  update('endTime', addHoursToTime(formData.startTime, hrs));
                }}
                className="px-2.5 min-h-9 sm:min-h-0 sm:py-0.5 rounded-md bg-[var(--app-bg)] border border-[var(--border)] text-[var(--text-primary)] hover:border-[var(--primary)] font-mono tabular-nums cursor-pointer transition-colors"
              >
                +{hrs}h
              </button>
            ))}
          </div>

          {classType === 'recurring' && (
            <div>
              <div className="flex items-center justify-between gap-2 mb-1">
                <label htmlFor={endDateId} className="block text-[11px] font-medium text-[var(--text-secondary)]">
                  {lang === 'th' ? 'วันปิดคอร์ส (ไม่บังคับ)' : 'Course End Date (Optional)'}
                </label>
                <div className="flex items-center gap-2 text-[11px]">
                  {autoEndInfo.endDate && formData.endDate !== autoEndInfo.endDate && (
                    <button
                      type="button"
                      onClick={() => handleEndDateChange(autoEndInfo.endDate)}
                      className="text-[var(--primary-bright)] hover:underline cursor-pointer"
                    >
                      {lang === 'th' ? 'ก่อนสอบ 1 สัปดาห์' : '1w before exam'}
                    </button>
                  )}
                  {formData.endDate && (
                    <button
                      type="button"
                      onClick={() => handleEndDateChange('')}
                      className="text-[var(--text-muted)] hover:text-rose-400 cursor-pointer"
                    >
                      {lang === 'th' ? 'ล้าง' : 'Clear'}
                    </button>
                  )}
                </div>
              </div>
              <input
                id={endDateId}
                type="date"
                value={formData.endDate}
                onChange={(e) => handleEndDateChange(e.target.value)}
                className="w-full min-h-11 sm:min-h-0 bg-[var(--app-bg)] border border-[var(--border)] rounded-lg px-3 py-2 text-base sm:text-xs text-[var(--text-heading)] font-mono focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary)]"
              />
              <p className="text-[11px] text-[var(--text-muted)] mt-1">
                {autoEndInfo.source === 'course-exam' && autoEndInfo.examDate
                  ? (lang === 'th'
                      ? `ปิดคอร์สอัตโนมัติก่อนสอบปลายภาค 1 สัปดาห์ (สอบ ${formatCourseEndDateLabel(autoEndInfo.examDate, 'th', { withYear: true })})`
                      : `Auto-closes 1 week before final exam (Exam ${formatCourseEndDateLabel(autoEndInfo.examDate, 'en', { withYear: true })})`)
                  : autoEndInfo.source === 'semester-finals' && autoEndInfo.examDate
                    ? (lang === 'th'
                        ? `ปิดคอร์สอัตโนมัติก่อนช่วงสอบปลายภาค 1 สัปดาห์ (เริ่มสอบ ${formatCourseEndDateLabel(autoEndInfo.examDate, 'th', { withYear: true })})`
                        : `Auto-closes 1 week before finals week (Starts ${formatCourseEndDateLabel(autoEndInfo.examDate, 'en', { withYear: true })})`)
                    : (lang === 'th'
                        ? 'หยุดแสดงวิชานี้หลังวันปิดคอร์สทั้งในเว็บและ Google Calendar'
                        : 'Stops repeating after this date in both app & Google Calendar')}
              </p>
              {modalPauseRanges.length > 0 && (
                <p className="text-[11px] text-amber-300/80 mt-0.5">
                  {lang === 'th'
                    ? `งดเรียนช่วงสอบกลางภาค ${formatCourseEndDateLabel(modalPauseRanges[0].start, 'th')} – ${formatCourseEndDateLabel(modalPauseRanges[0].end, 'th', { withYear: true })} แล้วกลับมาเรียนต่อปกติ`
                    : `Pauses for Midterm week (${formatCourseEndDateLabel(modalPauseRanges[0].start, 'en')} – ${formatCourseEndDateLabel(modalPauseRanges[0].end, 'en', { withYear: true })}), then resumes normally`}
                </p>
              )}
            </div>
          )}

          {timeError && (
            <div role="alert" className="text-xs text-rose-400 bg-rose-500/10 border border-rose-500/30 rounded-lg px-3 py-2 flex items-center gap-2">
              <AlertTriangle size={14} strokeWidth={1.5} className="shrink-0" />
              <span>{timeError}</span>
            </div>
          )}

          {conflict && !timeError && (
            <div className="text-xs text-amber-300 bg-amber-500/10 border border-amber-500/30 rounded-lg px-3 py-2 flex items-center gap-2">
              <AlertTriangle size={14} strokeWidth={1.5} className="shrink-0" />
              <span>{t('timeConflict', lang)}</span>
            </div>
          )}

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label htmlFor={roomId} className="block text-[11px] font-medium text-[var(--text-secondary)] mb-1">
                {t('classRoomLabel', lang)}
              </label>
              <input
                id={roomId}
                type="text"
                value={formData.room}
                onChange={(e) => update('room', e.target.value)}
                placeholder="78-621"
                className="w-full min-h-11 sm:min-h-0 bg-[var(--app-bg)] border border-[var(--border)] rounded-lg px-3 py-2 text-base sm:text-xs text-[var(--text-heading)] placeholder-[var(--text-muted)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary)]"
              />
            </div>
            <div>
              <span className="block text-[11px] font-medium text-[var(--text-secondary)] mb-1.5">{t('colorLabel', lang)}</span>
              <div className="flex flex-wrap gap-1.5">
                {PRESET_COLORS.slice(0, 6).map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => update('color', c)}
                    aria-label={`Select color ${c}`}
                    className={`w-7 h-7 sm:w-6 sm:h-6 rounded-full cursor-pointer transition-opacity ${
                      formData.color === c ? 'ring-2 ring-[var(--text-heading)] ring-offset-2 ring-offset-[var(--surface)] opacity-100' : 'opacity-70 hover:opacity-100'
                    }`}
                    style={{ backgroundColor: c }}
                  />
                ))}
              </div>
            </div>
          </div>

          <div>
            <label htmlFor={notesId} className="block text-[11px] font-medium text-[var(--text-secondary)] mb-1">
              {t('scheduleNotes', lang)}
            </label>
            <input
              id={notesId}
              type="text"
              value={formData.notes}
              onChange={(e) => update('notes', e.target.value)}
              placeholder={lang === 'th' ? 'ชื่ออาจารย์ / หมายเหตุเพิ่มเติม...' : 'Instructor or notes...'}
              className="w-full min-h-11 sm:min-h-0 bg-[var(--app-bg)] border border-[var(--border)] rounded-lg px-3 py-2 text-base sm:text-xs text-[var(--text-primary)] placeholder-[var(--text-muted)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary)]"
            />
          </div>

          <div className="pt-2 border-t border-[var(--border)] flex items-center justify-between gap-2">
            {isEdit ? (
              showDeleteConfirm ? (
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => onDelete(entry.id)}
                    className="px-3 py-2 rounded-lg text-xs font-medium bg-rose-600 hover:bg-rose-500 text-white cursor-pointer transition-colors"
                  >
                    {t('confirmBtn', lang)}
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowDeleteConfirm(false)}
                    className="px-2.5 py-2 rounded-lg text-xs bg-[var(--app-bg)] border border-[var(--border)] text-[var(--text-primary)] hover:bg-[var(--surface-hover)] cursor-pointer transition-colors"
                  >
                    {t('cancelBtn', lang)}
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setShowDeleteConfirm(true)}
                  className="text-xs text-rose-400 hover:underline inline-flex items-center gap-1 cursor-pointer"
                >
                  <Trash2 size={13} strokeWidth={1.5} />
                  <span>{t('deleteSchedule', lang)}</span>
                </button>
              )
            ) : (
              <div />
            )}

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-3.5 py-2 rounded-lg text-xs font-medium bg-[var(--app-bg)] border border-[var(--border)] text-[var(--text-primary)] hover:bg-[var(--surface-hover)] cursor-pointer transition-colors"
              >
                {t('cancelBtn', lang)}
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-lg text-xs font-medium bg-[var(--primary)] hover:bg-[var(--primary-hover)] text-white cursor-pointer transition-colors"
              >
                {t('saveBtn', lang)}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
