import { useMemo, useCallback } from 'react';
import { CalendarX2, Plus, ChevronRight, MapPin } from 'lucide-react';
import { t } from '../../utils/i18n';
import { DAYS } from '../../constants/dateConstants';
import { isScheduleEntryActiveOnDate, formatCourseEndDateLabel } from '../../utils/courseEndDate';
import {
  DAY_SHORT_KEYS,
  resolveHexColor,
  timeToMinutes,
  filterOutExamConflicts,
} from './scheduleHelpers';

export default function DailyList({
  schedule, lang, todayKey, selectedDay, setSelectedDay, weekDates, onClickCard, onClickAdd
}) {
  const dayEntries = useMemo(() => {
    const dayExams = [];
    const dayRegular = [];
    const dayAssigns = [];
    const dayGoogleCalendar = [];
    const targetDate = weekDates[selectedDay]?.dateStr;

    schedule.forEach((e) => {
      if (e.day !== selectedDay) return;
      if (!targetDate || !isScheduleEntryActiveOnDate(e, targetDate)) return;
      if (e.isGoogleCalendar) {
        dayGoogleCalendar.push(e);
      } else if (e.isExam) {
        dayExams.push(e);
      } else if (e.isAssignment) {
        dayAssigns.push(e);
      } else {
        dayRegular.push(e);
      }
    });

    const filteredRegular = filterOutExamConflicts(dayRegular, dayExams);
    return [...filteredRegular, ...dayExams, ...dayAssigns, ...dayGoogleCalendar]
      .sort((a, b) => timeToMinutes(a.startTime) - timeToMinutes(b.startTime));
  }, [schedule, selectedDay, weekDates]);

  const countForDay = useCallback((day) => {
    const dateStr = weekDates[day]?.dateStr;
    if (!dateStr) return 0;
    return schedule.filter((e) => e.day === day && isScheduleEntryActiveOnDate(e, dateStr)).length;
  }, [schedule, weekDates]);

  return (
    <div className="space-y-4">
      {/* 7-Day Selector Strip */}
      <div className="grid grid-cols-7 gap-1.5 sm:gap-2">
        {DAYS.map((day) => {
          const isSelected = selectedDay === day;
          const isToday = day === todayKey;
          const count = countForDay(day);
          return (
            <button
              key={day}
              type="button"
              onClick={() => setSelectedDay(day)}
              className={`py-2 px-1 sm:py-2.5 sm:px-2 rounded-lg flex flex-col items-center justify-center transition-colors border cursor-pointer ${
                isSelected
                  ? 'bg-[var(--primary)] text-white border-[var(--primary)]'
                  : isToday
                    ? 'bg-[var(--surface-elevated)] text-[var(--primary-bright)] border-[var(--border-strong)]'
                    : 'bg-[var(--surface)] text-[var(--text-secondary)] border-[var(--border)] hover:text-[var(--text-heading)] hover:bg-[var(--surface-hover)]'
              }`}
            >
              <span className="text-[11px] font-medium">{t(DAY_SHORT_KEYS[day], lang)}</span>
              <span className="text-xs sm:text-sm font-medium font-mono tabular-nums mt-0.5">{weekDates[day].dayNum}</span>
              <span
                className={`w-1.5 h-1.5 rounded-full mt-1 ${
                  count > 0 ? (isSelected ? 'bg-white' : 'bg-[var(--primary-bright)]') : 'bg-transparent'
                }`}
              />
            </button>
          );
        })}
      </div>

      {/* Day Header */}
      <div className="flex items-center justify-between gap-2 px-1">
        <div className="flex items-center gap-2 min-w-0">
          <h2 className="text-sm font-medium text-[var(--text-heading)] truncate">{weekDates[selectedDay].dayName}</h2>
          <span className="text-xs text-[var(--text-muted)] font-mono shrink-0">{weekDates[selectedDay].formatted}</span>
        </div>
        <button
          type="button"
          onClick={() => onClickAdd(selectedDay, '09:00', '10:00', weekDates[selectedDay].dateStr)}
          className="text-xs text-[var(--primary-bright)] hover:underline font-medium inline-flex items-center gap-1 cursor-pointer shrink-0"
        >
          <Plus size={14} strokeWidth={1.5} />
          <span>{lang === 'th' ? 'เพิ่มคาบวันนี้' : 'Add to this day'}</span>
        </button>
      </div>

      {/* Vertical Ledger Timeline */}
      {dayEntries.length > 0 ? (
        <div className="space-y-2.5">
          {dayEntries.map((entry) => {
            const accentHex = resolveHexColor(entry.color);
            return (
              <button
                key={entry.id}
                type="button"
                onClick={() => onClickCard(entry, weekDates[selectedDay].dateStr)}
                className="w-full text-left bg-[var(--surface)] hover:bg-[var(--surface-elevated)] border border-[var(--border)] hover:border-[var(--border-strong)] rounded-xl p-3.5 sm:p-4 transition-colors flex items-center gap-3 sm:gap-4 group cursor-pointer"
              >
                {/* Time Column */}
                <div className="w-14 sm:w-16 shrink-0 text-right font-mono tabular-nums">
                  <div className="text-xs font-medium text-[var(--text-heading)]">{entry.startTime}</div>
                  <div className="text-[11px] text-[var(--text-muted)] mt-0.5">{entry.endTime}</div>
                </div>

                {/* Vertical Color Marker */}
                <div className="w-1 self-stretch rounded-full shrink-0" style={{ backgroundColor: accentHex }} />

                {/* Content */}
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-sm font-medium text-[var(--text-heading)] group-hover:text-[var(--primary-bright)] transition-colors truncate">
                      {entry.title}
                    </span>
                    {entry.courseCode && (
                      <span className="text-[11px] font-mono text-[var(--text-secondary)] bg-[var(--app-bg)] border border-[var(--border)] px-2 py-0.5 rounded">
                        {entry.courseCode}
                      </span>
                    )}
                    {entry.isExam && (
                      <span className="text-[11px] font-medium px-2 py-0.5 rounded bg-rose-500/12 text-rose-400 border border-rose-500/25">
                        {lang === 'th' ? 'สอบ' : 'Exam'}
                      </span>
                    )}
                    {entry.isGoogleCalendar && (
                      <span className="text-[11px] font-medium px-2 py-0.5 rounded bg-sky-500/12 text-sky-300 border border-sky-500/25">{entry.googleCalendarName || 'Google Calendar'}</span>
                    )}
                    {entry.isAssignment && (
                      <span className="text-[11px] font-medium px-2 py-0.5 rounded bg-violet-500/12 text-violet-300 border border-violet-500/25">
                        {lang === 'th' ? 'กำหนดส่ง' : 'Due'}
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-3 mt-1 text-xs text-[var(--text-secondary)] flex-wrap">
                    {entry.room && (
                      <span className="inline-flex items-center gap-1.5 text-[var(--text-primary)] font-mono">
                        <MapPin size={13} strokeWidth={1.5} className="text-[var(--text-muted)]" />
                        <span>{entry.room}</span>
                      </span>
                    )}
                    {!entry.isExam && !entry.isAssignment && !entry.date && (entry._effectiveEndDate || entry.endDate) && (
                      <span className="text-[11px] text-[var(--text-muted)]">
                        {lang === 'th'
                          ? `ปิดคอร์ส ${formatCourseEndDateLabel(entry._effectiveEndDate || entry.endDate, 'th')}`
                          : `Ends ${formatCourseEndDateLabel(entry._effectiveEndDate || entry.endDate, 'en')}`}
                      </span>
                    )}
                    {entry.notes && (
                      <span className="text-[11px] text-[var(--text-muted)] truncate max-w-md">{entry.notes}</span>
                    )}
                  </div>
                </div>

                {entry.isGoogleCalendar ? (
                  <span className="text-[10px] text-[var(--text-muted)] shrink-0">{lang === 'th' ? 'เปิด' : 'Open'}</span>
                ) : (
                  <ChevronRight size={15} strokeWidth={1.5} className="text-[var(--text-muted)] group-hover:text-[var(--primary-bright)] shrink-0" />
                )}
              </button>
            );
          })}
        </div>
      ) : (
        <div className="bg-[var(--surface)] border border-[var(--border)] border-dashed rounded-xl py-10 px-6 text-center space-y-2">
          <CalendarX2 size={24} strokeWidth={1.5} className="text-[var(--text-muted)] mx-auto" />
          <p className="text-xs text-[var(--text-secondary)] font-medium">{t('noClasses', lang)}</p>
        </div>
      )}
    </div>
  );
}
