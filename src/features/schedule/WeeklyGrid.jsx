import { useMemo, useCallback } from 'react';
import { t } from '../../utils/i18n';
import { DAYS } from '../../constants/dateConstants';
import { isScheduleEntryActiveOnDate, formatCourseEndDateLabel } from '../../utils/courseEndDate';
import {
  DAY_KEYS,
  DAY_SHORT_KEYS,
  resolveHexColor,
  timeToMinutes,
  assignVerticalLanes,
  filterOutExamConflicts,
} from './scheduleHelpers';

export default function WeeklyGrid({
  schedule, lang, todayKey, currentMinutes, weekDates, weekOffset,
  visibleDays, startHour, endHour, onClickBlock, onClickEmpty
}) {
  const totalHours = Math.max(1, endHour - startHour);
  const timeLabels = [];
  for (let h = startHour; h < endHour; h++) {
    timeLabels.push(`${String(h).padStart(2, '0')}:00`);
  }

  const timeToPct = useCallback((timeStr) => {
    if (!timeStr) return 0;
    const mins = timeToMinutes(timeStr);
    return Math.min(Math.max(((mins - startHour * 60) / (totalHours * 60)) * 100, 0), 100);
  }, [startHour, totalHours]);

  const entriesByDay = useMemo(() => {
    const map = {};
    DAYS.forEach((d) => { map[d] = []; });

    const activeExams = [];
    const activeRegular = [];
    const activeAssigns = [];
    const activeGoogleCalendar = [];

    schedule.forEach((entry) => {
      const dayDateStr = weekDates[entry.day]?.dateStr;
      if (!dayDateStr) return;
      if (!isScheduleEntryActiveOnDate(entry, dayDateStr)) return;
      if (entry.isGoogleCalendar) {
        activeGoogleCalendar.push(entry);
      } else if (entry.isExam) {
        activeExams.push(entry);
      } else if (entry.isAssignment) {
        activeAssigns.push(entry);
      } else {
        activeRegular.push(entry);
      }
    });

    const filteredRegular = filterOutExamConflicts(activeRegular, activeExams);
    [...filteredRegular, ...activeExams, ...activeAssigns, ...activeGoogleCalendar].forEach((entry) => {
      if (map[entry.day]) map[entry.day].push(entry);
    });
    return map;
  }, [schedule, weekDates]);

  const handleRowClick = useCallback((day, e) => {
    if (e.target.closest?.('[data-schedule-block]')) return;
    const rect = e.currentTarget.getBoundingClientRect();
    let startTime = '09:00';
    let endTime = '10:00';
    if (rect && rect.width > 0 && e.detail > 0 && Number.isFinite(e.clientX)) {
      const x = Math.min(rect.width, Math.max(0, e.clientX - rect.left));
      const minutes = startHour * 60 + (x / rect.width) * (totalHours * 60);
      const rounded = Math.min(22 * 60 + 30, Math.max(startHour * 60, Math.round(minutes / 30) * 30));
      startTime = `${String(Math.floor(rounded / 60)).padStart(2, '0')}:${String(rounded % 60).padStart(2, '0')}`;
      const endMins = Math.min(23 * 60 + 59, rounded + 60);
      endTime = `${String(Math.floor(endMins / 60)).padStart(2, '0')}:${String(endMins % 60).padStart(2, '0')}`;
    }
    onClickEmpty(day, startTime, endTime, weekDates[day]?.dateStr || '');
  }, [onClickEmpty, weekDates, startHour, totalHours]);

  const nowPct = currentMinutes !== null && weekOffset === 0
    ? ((currentMinutes - startHour * 60) / (totalHours * 60)) * 100
    : null;
  const showNowLine = nowPct !== null && nowPct >= 0 && nowPct <= 100;

  return (
    <div className="bg-[var(--surface)] border border-[var(--border)] rounded-xl overflow-hidden">
      <div className="overflow-x-auto">
        <div className="min-w-[740px] w-full">
          {/* Time Header */}
          <div className="grid grid-cols-[96px_1fr] border-b border-[var(--border)] bg-[var(--app-bg)]">
            <div className="px-3 py-2.5 text-[11px] font-medium text-[var(--text-muted)] flex items-center justify-center border-r border-[var(--border)] select-none">
              {lang === 'en' ? 'Day' : 'วัน'}
            </div>
            <div className="grid" style={{ gridTemplateColumns: `repeat(${totalHours}, minmax(0, 1fr))` }}>
              {timeLabels.map((label) => (
                <div
                  key={label}
                  className="py-2.5 px-2 text-left border-l border-[var(--border-subtle)] text-[11px] font-mono text-[var(--text-muted)] tabular-nums select-none"
                >
                  {label}
                </div>
              ))}
            </div>
          </div>

          {/* Day Rows */}
          <div className="divide-y divide-[var(--border)]">
            {visibleDays.map((day) => {
              const isToday = day === todayKey && weekOffset === 0;
              const { items: laneEntries, laneCount } = assignVerticalLanes(entriesByDay[day] || []);
              const rowMinHeight = Math.max(84, laneCount * 60);

              return (
                <div
                  key={day}
                  className="grid grid-cols-[96px_1fr]"
                  style={{ minHeight: `${rowMinHeight}px` }}
                >
                  {/* Day Label Cell */}
                  <div
                    className={`px-3 py-3 border-r border-[var(--border)] flex flex-col items-center justify-center select-none ${
                      isToday ? 'bg-[var(--primary-active)]/50' : 'bg-[var(--surface)]'
                    }`}
                  >
                    <span className={`text-xs font-medium ${isToday ? 'text-[var(--primary-bright)]' : 'text-[var(--text-primary)]'}`}>
                      {t(DAY_SHORT_KEYS[day], lang)}
                    </span>
                    <span
                      className={`mt-1 text-[11px] font-mono tabular-nums px-2 py-0.5 rounded-md ${
                        isToday ? 'bg-[var(--primary)] text-white font-medium' : 'text-[var(--text-muted)]'
                      }`}
                    >
                      {weekDates[day].dayNum}
                    </span>
                  </div>

                  {/* Interactive Timeline Track */}
                  <div
                    className={`relative transition-colors ${
                      isToday ? 'bg-[var(--primary)]/[0.04] hover:bg-[var(--primary)]/[0.07]' : 'bg-[var(--app-bg)] hover:bg-[var(--surface)]'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={(e) => handleRowClick(day, e)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          onClickEmpty(day, '09:00', '10:00', weekDates[day].dateStr);
                        }
                      }}
                      aria-label={`${t(DAY_KEYS[day], lang)} timetable row - add class`}
                      className="absolute inset-0 z-0 w-full h-full cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--primary)]"
                    />

                    {/* Hourly vertical gridlines */}
                    <div
                      aria-hidden="true"
                      className="absolute inset-0 grid pointer-events-none"
                      style={{ gridTemplateColumns: `repeat(${totalHours}, minmax(0, 1fr))` }}
                    >
                      {Array.from({ length: totalHours }).map((_, idx) => (
                        <div key={idx} className="border-l border-[var(--border-subtle)] h-full" />
                      ))}
                    </div>

                    {/* Class / Exam / Assignment Blocks */}
                    {laneEntries.map((entry) => {
                      const rawStart = timeToPct(entry.startTime);
                      const rawEnd = timeToPct(entry.endTime);
                      const left = Math.min(Math.max(rawStart, 0), 96);
                      const right = Math.min(Math.max(rawEnd, left + 3), 100);
                      const width = Math.max(right - left, 3);

                      const accentHex = resolveHexColor(entry.color);
                      const isAssign = Boolean(entry.isAssignment);
                      const isExam = Boolean(entry.isExam);
                      const isGoogleCalendar = Boolean(entry.isGoogleCalendar);
                      const topPct = (entry._lane / laneCount) * 100 + 8 / laneCount;
                      const heightPct = 100 / laneCount - 16 / laneCount;

                      const effectiveEnd = !isExam && !isAssign && !entry.date
                        ? (entry._effectiveEndDate || entry.endDate || '')
                        : '';
                      const endDateNote = effectiveEnd
                        ? (lang === 'th'
                            ? `ปิดคอร์ส ${formatCourseEndDateLabel(effectiveEnd, 'th', { withYear: true })}`
                            : `Ends ${formatCourseEndDateLabel(effectiveEnd, 'en', { withYear: true })}`)
                        : '';

                      const tooltipText = [
                        entry.title,
                        entry.courseCode,
                        `${entry.startTime}–${entry.endTime}`,
                        entry.room,
                        endDateNote,
                        entry.notes,
                        isGoogleCalendar ? (lang === 'th' ? `${entry.googleCalendarName || 'Google Calendar'} · เปิดในปฏิทิน` : `${entry.googleCalendarName || 'Google Calendar'} · Open in Calendar`) : '',
                      ].filter(Boolean).join(' • ');

                      return (
                        <button
                          type="button"
                          key={entry.id}
                          data-schedule-block
                          title={tooltipText}
                          aria-label={tooltipText}
                          onClick={(e) => {
                            e.stopPropagation();
                            onClickBlock(entry, weekDates[day].dateStr);
                          }}
                          className="absolute rounded-lg overflow-hidden cursor-pointer transition-[filter] hover:brightness-115 flex flex-col justify-center px-2.5 py-1.5 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary-bright)]"
                          style={{
                            left: `calc(${left}% + 2px)`,
                            width: `calc(${width}% - 4px)`,
                            top: `${topPct}%`,
                            height: `${heightPct}%`,
                            backgroundColor: `${accentHex}2A`,
                            border: `1px solid ${accentHex}A6`,
                            borderLeft: `4px solid ${accentHex}`,
                            zIndex: isAssign ? 20 : isExam ? 15 : 10,
                          }}
                        >
                          <div className="flex items-center gap-1.5 min-w-0">
                            {isExam && (
                              <span className="text-[11px] font-medium px-1.5 py-0.5 rounded bg-rose-500/20 text-rose-300 shrink-0 leading-none">
                                {lang === 'th' ? 'สอบ' : 'Exam'}
                              </span>
                            )}
                            {isAssign && (
                              <span className="text-[11px] font-medium px-1.5 py-0.5 rounded bg-violet-500/20 text-violet-300 shrink-0 leading-none">
                                {lang === 'th' ? 'งาน' : 'Due'}
                              </span>
                            )}
                            <span className="text-xs font-medium text-[var(--text-heading)] truncate leading-tight">
                              {entry.title || entry.courseCode}
                            </span>
                          </div>
                          <div className="flex items-center gap-1.5 text-[11px] text-[var(--text-primary)]/80 mt-0.5 truncate font-mono tabular-nums">
                            <span className="shrink-0">
                              {isAssign ? `${entry.endTime}` : `${entry.startTime}–${entry.endTime}`}
                            </span>
                            {entry.room && !isAssign && (
                              <>
                                <span className="text-[var(--text-muted)]">•</span>
                                <span className="truncate font-sans text-[var(--text-primary)]">{entry.room}</span>
                              </>
                            )}
                          </div>
                        </button>
                      );
                    })}

                    {/* Current Time Indicator */}
                    {isToday && showNowLine && (
                      <div
                        className="absolute top-0 bottom-0 z-25 pointer-events-none flex flex-col items-center"
                        style={{ left: `${nowPct}%` }}
                      >
                        <div className="w-2 h-2 rounded-full bg-rose-500 -mt-1 shrink-0" />
                        <div className="flex-1 w-[1.5px] bg-rose-500/85" />
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
