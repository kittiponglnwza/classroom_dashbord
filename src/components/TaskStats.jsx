import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { CheckCircle2, ListTodo, ClipboardList, Timer } from 'lucide-react';
import { t } from '../utils/i18n';
import { parseExamDate } from '../utils/examDate';

const getExamTimes = (exam) => {
  const examDate = parseExamDate(exam.rawIsoDate || exam.date);
  if (!examDate) return { start: null, end: null };

  const times = typeof exam.time === 'string'
    ? exam.time.match(/(\d{1,2})[:.](\d{2})/g) || []
    : [];
  const toDateTime = (time) => {
    if (!time) return null;
    const [hours, minutes] = time.split(/[:.]/).map(Number);
    if (hours > 23 || minutes > 59) return null;
    const result = new Date(examDate);
    result.setHours(hours, minutes, 0, 0);
    return result;
  };

  return { start: toDateTime(times[0]), end: toDateTime(times[1]) };
};

const getExamSortTime = (exam) => {
  const { start, end } = getExamTimes(exam);
  const examDate = parseExamDate(exam.rawIsoDate || exam.date);
  return (start || end || examDate)?.getTime() ?? Number.MAX_SAFE_INTEGER;
};

const isExamStillUpcoming = (exam, now) => {
  const parsedDate = parseExamDate(exam.rawIsoDate || exam.date);
  if (!parsedDate) return false;
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  if (parsedDate > today) return true;
  if (parsedDate < today) return false;
  // On exam day: check whether exam end time has already elapsed
  const { end } = getExamTimes(exam);
  if (end) return end >= now;
  return true;
};

const ExamCountdownCard = ({ exams = [], lang }) => {
  const [now, setNow] = useState(() => Date.now());
  const currentDate = new Date(now);
  const exam = exams
    .filter((candidate) => isExamStillUpcoming(candidate, currentDate))
    .sort((a, b) => getExamSortTime(a) - getExamSortTime(b))[0] || null;
  const examTimes = exam ? getExamTimes(exam) : { start: null, end: null };
  const isInProgress = Boolean(examTimes.start && examTimes.end
    && now >= examTimes.start.getTime() && now < examTimes.end.getTime());
  const targetTime = isInProgress
    ? examTimes.end?.getTime()
    : (examTimes.start || examTimes.end)?.getTime();
  const remainingSeconds = Number.isFinite(targetTime)
    ? Math.max(0, Math.floor((targetTime - now) / 1000))
    : null;

  useEffect(() => {
    const intervalId = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(intervalId);
  }, []);

  const weeks = remainingSeconds === null ? 0 : Math.floor(remainingSeconds / 604800);
  const days = remainingSeconds === null ? 0 : Math.floor((remainingSeconds % 604800) / 86400);
  const hours = remainingSeconds === null ? 0 : Math.floor((remainingSeconds % 86400) / 3600);
  const minutes = remainingSeconds === null ? 0 : Math.floor((remainingSeconds % 3600) / 60);
  const seconds = remainingSeconds === null ? 0 : remainingSeconds % 60;
  const unitLabels = lang === 'en'
    ? { weeks: 'weeks', days: 'days', hours: 'hours', minutes: 'min', seconds: 'sec' }
    : { weeks: 'สัปดาห์', days: 'วัน', hours: 'ชม.', minutes: 'นาที', seconds: 'วิ' };
  const timeUnits = [
    { value: hours, label: unitLabels.hours },
    { value: minutes, label: unitLabels.minutes },
    { value: seconds, label: unitLabels.seconds },
  ];
  const countdownDescription = remainingSeconds === null
    ? (lang === 'en' ? 'Exam time unavailable' : 'ยังไม่ระบุเวลาสอบ')
    : (isInProgress
      ? (lang === 'en' ? 'Exam ends in' : 'หมดเวลาสอบในอีก')
      : (lang === 'en' ? 'Time remaining' : 'เหลือเวลา'));
  const accessibleLabel = exam
    ? `${lang === 'en' ? 'Exam Countdown for' : 'นับถอยหลังสอบวิชา'} ${exam.courseName || ''}. ${countdownDescription}`
    : (lang === 'en' ? 'No upcoming exam' : 'ไม่มีสอบที่กำลังจะมาถึง');

  return (
    <Link
      to="/exam-room"
      aria-label={accessibleLabel}
      className="relative overflow-hidden bg-[var(--surface)] border border-[var(--border)] rounded-[14px] p-5 sm:p-6 flex flex-col justify-between gap-3 min-h-[160px] text-left transition-colors hover:border-[var(--border-strong)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary-bright)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--app-bg)]"
      style={{
        backgroundImage: "url('/exam-countdown-bg.jpg')",
        backgroundPosition: 'center 43%',
        backgroundSize: 'cover',
      }}
    >
      <span aria-hidden="true" className="absolute inset-0 bg-[rgba(13,16,23,0.78)]" />
      <div className="relative z-10 flex flex-1 flex-col justify-between gap-3">
        <div className="flex items-center justify-between gap-2">
          <p className="text-[12px] sm:text-[13px] text-white/85 font-medium truncate">
            {lang === 'en' ? 'Exam Countdown' : 'นับถอยหลังสอบ'}
          </p>
          <Timer size={16} strokeWidth={1.5} aria-hidden="true" className="text-white/75 shrink-0" />
        </div>

        {exam ? (
          <div className="min-w-0">
            <p className="text-[11px] text-white/75 mb-1">{countdownDescription}</p>
            {remainingSeconds === null ? (
              <p className="text-base font-semibold text-white leading-tight">
                {lang === 'en' ? 'Time not set' : 'ไม่มีเวลาสอบ'}
              </p>
            ) : (
              <>
                <div className="grid grid-cols-2 gap-4 max-w-[200px]">
                  <div className="min-w-0">
                    <p className="text-[30px] sm:text-[32px] font-semibold text-white leading-none tabular-nums">{weeks}</p>
                    <p className="text-[11px] text-white/75 mt-1">{unitLabels.weeks}</p>
                  </div>
                  <div className="min-w-0">
                    <p className="text-[30px] sm:text-[32px] font-semibold text-white leading-none tabular-nums">{days}</p>
                    <p className="text-[11px] text-white/75 mt-1">{unitLabels.days}</p>
                  </div>
                </div>
                <div className="grid grid-cols-3 gap-3 mt-3 pt-2 border-t border-white/15 max-w-[232px]">
                  {timeUnits.map((unit) => (
                    <div key={unit.label} className="min-w-0">
                      <p className="font-mono text-lg font-semibold text-white leading-none tabular-nums">
                        {String(unit.value).padStart(2, '0')}
                      </p>
                      <p className="text-[10px] text-white/75 mt-1">{unit.label}</p>
                    </div>
                  ))}
                </div>
              </>
            )}
            <p className="text-xs text-white/85 leading-snug mt-2 line-clamp-2 break-words" title={exam.courseName}>
              {exam.courseName}
            </p>
          </div>
        ) : (
          <p className="text-[30px] font-semibold text-white leading-none">
            {lang === 'en' ? 'No Exam' : 'ไม่มีสอบ'}
          </p>
        )}
      </div>
    </Link>
  );
};

const TaskStats = React.memo(function TaskStats({ assignments = [], lang = 'en', exams = [] }) {
  const actionable = assignments.filter(a => a.status !== 'read');
  const total = actionable.length;
  const todo = actionable.filter(a => a.status === 'todo').length;
  const done = actionable.filter(a => a.status === 'done').length;

  const percent = total > 0 ? Math.round((done / total) * 100) : 0;

  const stats = [
    {
      label: t('allAssignments', lang),
      value: total,
      subValue: lang === 'en' ? 'Tracked coursework' : 'งานที่กำลังติดตาม',
      to: '/dashboard',
      ariaLabel: lang === 'en' ? `View all ${total} assignments` : `ดูงานทั้งหมด ${total} รายการ`,
      icon: ClipboardList,
    },
    {
      label: t('todo', lang),
      value: todo,
      subValue: lang === 'en' ? 'Waiting to be started' : 'รอเริ่มทำ',
      to: '/dashboard?status=todo',
      ariaLabel: lang === 'en' ? `View To Do assignments (${todo})` : `ดูงานที่ต้องทำ ${todo} รายการ`,
      icon: ListTodo,
    },
    {
      label: t('completed', lang),
      value: done,
      subValue: lang === 'en' ? 'Marked as done' : 'ทำเครื่องหมายว่าเสร็จแล้ว',
      to: '/dashboard?status=done',
      ariaLabel: lang === 'en' ? `View completed assignments (${done})` : `ดูงานที่เสร็จแล้ว ${done} รายการ`,
      icon: CheckCircle2,
    }
  ];
  const renderStat = (stat) => {
    const Icon = stat.icon;
    return (
      <Link
        key={stat.label}
        to={stat.to}
        aria-label={stat.ariaLabel}
        className="group bg-[var(--surface)] border border-[var(--border)] hover:border-[var(--border-strong)] hover:bg-[var(--surface-elevated)] rounded-[14px] p-5 sm:p-6 flex flex-col justify-between gap-5 min-h-[160px] text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary-bright)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--app-bg)]"
      >
        <div className="flex items-center justify-between gap-2">
          <p className="text-[12px] sm:text-[13px] text-[var(--text-secondary)] group-hover:text-[var(--text-primary)] font-medium truncate">
            {stat.label}
          </p>
          <Icon
            size={16}
            strokeWidth={1.5}
            aria-hidden="true"
            className="text-[var(--text-muted)] shrink-0"
          />
        </div>
        <div className="min-w-0">
          <p className="text-[32px] sm:text-4xl font-semibold text-[var(--text-heading)] leading-none tabular-nums">
            {stat.value}
          </p>
          <p className="text-xs text-[var(--text-muted)] mt-2 leading-snug">
            {stat.subValue}
          </p>
        </div>
      </Link>
    );
  };

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3 sm:gap-4">
        {stats.slice(0, 2).map(renderStat)}
        <ExamCountdownCard exams={exams} lang={lang} />
        {stats.slice(2).map(renderStat)}
      </div>

      <div className="bg-[var(--surface)] border border-[var(--border)] rounded-[14px] p-5 sm:p-6">
        <div className="flex items-center justify-between text-xs mb-2.5">
          <span className="font-medium text-[var(--text-primary)]">{t('completionProgress', lang)}</span>
          <span className="font-mono font-medium text-[var(--primary-bright)] tabular-nums">
            {percent}% ({done}/{total} {t('doneStatus', lang)})
          </span>
        </div>
        <div className="w-full bg-[var(--app-bg)] border border-[var(--border)] rounded-full h-2 overflow-hidden">
          <div
            className="bg-[var(--primary)] h-full rounded-full transition-[width] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]"
            style={{ width: `${percent}%` }}
          />
        </div>
      </div>
    </div>
  );
});

export default TaskStats;
