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
      className="relative overflow-hidden bg-[var(--surface)] border border-[var(--border)] rounded-xl p-4 sm:p-5 flex flex-col justify-between gap-3 min-h-[152px] text-left transition-[border-color,transform] hover:border-[var(--primary-bright)] hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary-bright)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--app-bg)]"
      style={{
        backgroundImage: "linear-gradient(105deg, rgba(13, 16, 23, 0.95) 0%, rgba(13, 16, 23, 0.84) 58%, rgba(13, 16, 23, 0.74) 100%), url('/exam-countdown-bg.jpg')",
        backgroundPosition: 'center 43%',
        backgroundSize: 'cover',
      }}
    >
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs text-white/80 font-normal truncate">
          {lang === 'en' ? 'Exam Countdown' : 'นับถอยหลังสอบ'}
        </p>
        <Timer size={16} strokeWidth={1.5} className="text-[var(--primary-bright)] shrink-0" />
      </div>

      {exam ? (
        <div className="min-w-0">
          <p className="text-[10px] text-white/65 mb-1">{countdownDescription}</p>
          {remainingSeconds === null ? (
            <p className="text-xl font-medium text-white leading-tight">
              {lang === 'en' ? 'Time not set' : 'ไม่มีเวลาสอบ'}
            </p>
          ) : (
            <>
              <div className="grid grid-cols-2 gap-4 max-w-[188px]">
                <div className="min-w-0">
                  <p className="text-[26px] sm:text-[28px] font-semibold text-white leading-none tabular-nums">{weeks}</p>
                  <p className="text-[10px] text-white/70 mt-1">{unitLabels.weeks}</p>
                </div>
                <div className="min-w-0">
                  <p className="text-[26px] sm:text-[28px] font-semibold text-white leading-none tabular-nums">{days}</p>
                  <p className="text-[10px] text-white/70 mt-1">{unitLabels.days}</p>
                </div>
              </div>
              <div className="grid grid-cols-3 gap-3 mt-2.5 pt-2 border-t border-white/15 max-w-[216px]">
                {timeUnits.map((unit) => (
                  <div key={unit.label} className="min-w-0">
                    <p className="font-mono text-[15px] sm:text-base font-medium text-white leading-none tabular-nums">
                      {String(unit.value).padStart(2, '0')}
                    </p>
                    <p className="text-[9px] text-white/65 mt-1">{unit.label}</p>
                  </div>
                ))}
              </div>
            </>
          )}
          <p className="text-[11px] text-white/75 truncate mt-1.5" title={exam.courseName}>
            {exam.courseName}
          </p>
        </div>
      ) : (
        <p className="text-2xl font-medium text-white leading-none">
          {lang === 'en' ? 'No Exam' : 'ไม่มีสอบ'}
        </p>
      )}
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
      icon: ClipboardList,
      accent: false,
    },
    {
      label: t('todo', lang),
      value: todo,
      icon: ListTodo,
      accent: false,
    },
    {
      label: t('completed', lang),
      value: done,
      icon: CheckCircle2,
      accent: false,
    }
  ];
  const renderStat = (stat) => {
    const Icon = stat.icon;
    return (
      <div
        key={stat.label}
        className="bg-[var(--surface)] border border-[var(--border)] rounded-xl p-4 sm:p-5 flex flex-col justify-between gap-3"
      >
        <div className="flex items-center justify-between gap-2">
          <p className="text-xs text-[var(--text-secondary)] font-normal truncate">{stat.label}</p>
          <Icon
            size={16}
            strokeWidth={1.5}
            className={stat.accent ? 'text-[var(--primary-bright)] shrink-0' : 'text-[var(--text-muted)] shrink-0'}
          />
        </div>
        <div className="min-w-0">
          <h4
            className="text-2xl sm:text-[28px] font-medium text-[var(--text-heading)] leading-none tabular-nums truncate"
            title={String(stat.value)}
          >
            {stat.value}
          </h4>
          {stat.subValue && (
            <p className="text-[11px] text-[var(--text-muted)] truncate mt-2" title={stat.subValue}>
              {stat.subValue}
            </p>
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3 sm:gap-4">
        {stats.slice(0, 2).map(renderStat)}
        <ExamCountdownCard exams={exams} lang={lang} />
        {stats.slice(2).map(renderStat)}
      </div>

      <div className="bg-[var(--surface)] border border-[var(--border)] rounded-xl p-4 sm:p-5">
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
