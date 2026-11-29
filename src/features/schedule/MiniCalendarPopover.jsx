import { useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { JS_DAY_MAP } from '../../constants/dateConstants';
import { isScheduleEntryActiveOnDate } from '../../utils/courseEndDate';
import { toLocalDateStr } from './scheduleHelpers';

export default function MiniCalendarPopover({ schedule, lang, weekOffset, setWeekOffset, weekDates, onClose }) {
  const [currentDate, setCurrentDate] = useState(() => {
    if (weekDates?.mon?.dateStr) {
      const [yy, mm] = weekDates.mon.dateStr.split('-').map(Number);
      return new Date(yy, mm - 1, 1);
    }
    return new Date();
  });

  const year = currentDate.getFullYear();
  const month = currentDate.getMonth();
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const firstDay = (() => {
    const d = new Date(year, month, 1).getDay();
    return d === 0 ? 6 : d - 1;
  })();

  const monthNames = lang === 'en'
    ? ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
    : ['มกราคม', 'กุมภาพันธ์', 'มีนาคม', 'เมษายน', 'พฤษภาคม', 'มิถุนายน', 'กรกฎาคม', 'สิงหาคม', 'กันยายน', 'ตุลาคม', 'พฤศจิกายน', 'ธันวาคม'];
  const dayNames = lang === 'en' ? ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'] : ['จ', 'อ', 'พ', 'พฤ', 'ศ', 'ส', 'อา'];
  const todayStr = toLocalDateStr(new Date());

  const handleDayClick = (dayNum) => {
    const clickedDate = new Date(year, month, dayNum);
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const getMon = (d) => {
      const diff = d.getDay() === 0 ? -6 : 1 - d.getDay();
      const res = new Date(d);
      res.setDate(d.getDate() + diff);
      return res;
    };
    const diffWeeks = Math.round((getMon(clickedDate).getTime() - getMon(today).getTime()) / (7 * 86400000));
    setWeekOffset(diffWeeks);
    onClose?.();
  };

  const hasEntriesOnDay = (dayNum) => {
    const dObj = new Date(year, month, dayNum);
    const dateStr = toLocalDateStr(dObj);
    const dayKey = JS_DAY_MAP[dObj.getDay()];
    return schedule.some((e) => {
      if (e.isExam || e.isAssignment || e.date) {
        return e.date === dateStr && !(e.deletedAt && dateStr >= e.deletedAt);
      }
      return e.day === dayKey && isScheduleEntryActiveOnDate(e, dateStr);
    });
  };

  return (
    <div className="absolute left-0 top-full mt-2 z-40 w-72 bg-[var(--surface)] border border-[var(--border-strong)] rounded-xl p-4">
      <div className="flex justify-between items-center mb-3">
        <span className="text-xs font-medium text-[var(--text-heading)]">
          {monthNames[month]} {lang === 'th' ? year + 543 : year}
        </span>
        <div className="flex gap-1">
          <button
            type="button"
            onClick={() => setCurrentDate(new Date(year, month - 1, 1))}
            aria-label="Previous month"
            className="p-1 rounded-lg hover:bg-[var(--surface-hover)] text-[var(--text-secondary)] hover:text-[var(--text-heading)] cursor-pointer"
          >
            <ChevronLeft size={14} strokeWidth={1.5} />
          </button>
          <button
            type="button"
            onClick={() => setCurrentDate(new Date(year, month + 1, 1))}
            aria-label="Next month"
            className="p-1 rounded-lg hover:bg-[var(--surface-hover)] text-[var(--text-secondary)] hover:text-[var(--text-heading)] cursor-pointer"
          >
            <ChevronRight size={14} strokeWidth={1.5} />
          </button>
        </div>
      </div>

      <div className="grid grid-cols-7 gap-1 mb-1">
        {dayNames.map((d) => (
          <div key={d} className="text-center text-[11px] font-medium text-[var(--text-muted)] py-0.5">{d}</div>
        ))}
      </div>

      <div className="grid grid-cols-7 gap-1">
        {Array.from({ length: firstDay }).map((_, i) => <div key={`e-${i}`} />)}
        {Array.from({ length: daysInMonth }).map((_, i) => {
          const dayNum = i + 1;
          const dateStr = toLocalDateStr(new Date(year, month, dayNum));
          const isToday = dateStr === todayStr;
          const isSelectedWeek = weekDates && Object.values(weekDates).some((w) => w.dateStr === dateStr);
          const hasDot = hasEntriesOnDay(dayNum);

          return (
            <button
              key={dayNum}
              type="button"
              onClick={() => handleDayClick(dayNum)}
              className={`relative h-8 rounded-lg flex items-center justify-center text-xs font-mono tabular-nums transition-colors cursor-pointer ${
                isToday
                  ? 'bg-[var(--primary)] text-white font-medium'
                  : isSelectedWeek
                    ? 'bg-[var(--surface-elevated)] text-[var(--text-heading)] font-medium'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-heading)] hover:bg-[var(--surface-hover)]'
              }`}
            >
              <span>{dayNum}</span>
              {hasDot && !isToday && (
                <span className="w-1 h-1 rounded-full bg-[var(--primary-bright)] absolute bottom-1" />
              )}
            </button>
          );
        })}
      </div>

      {weekOffset !== 0 && (
        <button
          type="button"
          onClick={() => {
            setWeekOffset(0);
            onClose?.();
          }}
          className="mt-3 w-full h-8 rounded-lg text-[11px] font-medium bg-[var(--app-bg)] border border-[var(--border)] text-[var(--primary-bright)] hover:bg-[var(--surface-hover)] cursor-pointer"
        >
          {lang === 'th' ? 'กลับไปสัปดาห์นี้' : 'Jump to Today'}
        </button>
      )}
    </div>
  );
}
