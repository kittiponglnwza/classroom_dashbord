import { DAYS, JS_DAY_MAP } from '../../constants/dateConstants';

export const WEEKDAYS = ['mon', 'tue', 'wed', 'thu', 'fri'];

export const DAY_KEYS = {
  mon: 'dayMon', tue: 'dayTue', wed: 'dayWed', thu: 'dayThu',
  fri: 'dayFri', sat: 'daySat', sun: 'daySun',
};

export const DAY_SHORT_KEYS = {
  mon: 'dayMonShort', tue: 'dayTueShort', wed: 'dayWedShort', thu: 'dayThuShort',
  fri: 'dayFriShort', sat: 'daySatShort', sun: 'daySunShort',
};

export const PRESET_COLORS = [
  '#3B82F6', '#34D399', '#FBBF24', '#F87171', '#A78BFA',
  '#2563EB', '#F97316', '#60A5FA', '#2DD4BF', '#6B7280',
];

const COLOR_MAP = {
  emerald: '#34D399',
  blue: '#3B82F6',
  amber: '#FBBF24',
  rose: '#F87171',
  purple: '#A78BFA',
  zinc: '#6B7280',
  gray: '#6B7280',
  red: '#F87171',
  green: '#34D399',
  orange: '#F97316',
};

export function resolveHexColor(colorStr) {
  if (!colorStr) return '#3B82F6';
  if (colorStr.startsWith('#')) return colorStr;
  return COLOR_MAP[colorStr.toLowerCase()] || '#3B82F6';
}

export function addHoursToTime(timeStr, hours) {
  if (!timeStr || typeof timeStr !== 'string') return '';
  const parts = timeStr.split(/[:.]/).map(Number);
  if (parts.length < 2 || Number.isNaN(parts[0]) || Number.isNaN(parts[1])) return '';
  const totalMinutes = Math.min(23 * 60 + 59, Math.max(0, parts[0] * 60 + parts[1] + Math.round(hours * 60)));
  return `${String(Math.floor(totalMinutes / 60)).padStart(2, '0')}:${String(totalMinutes % 60).padStart(2, '0')}`;
}

export function getTodayKey() {
  return JS_DAY_MAP[new Date().getDay()];
}

export function toLocalDateStr(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function normalizeClockTime(raw, fallback = null) {
  if (!raw || typeof raw !== 'string') return fallback;
  const match = raw.trim().match(/^(\d{1,2})[:.](\d{2})$/);
  if (!match) return fallback;
  const h = parseInt(match[1], 10);
  const m = parseInt(match[2], 10);
  if (h < 0 || h > 24 || m < 0 || m > 59 || (h === 24 && m > 0)) return fallback;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function timeToMinutes(tStr) {
  if (!tStr || typeof tStr !== 'string') return 0;
  const parts = tStr.trim().split(/[:.]/).map(Number);
  if (parts.length < 2 || Number.isNaN(parts[0]) || Number.isNaN(parts[1])) return 0;
  return parts[0] * 60 + parts[1];
}

export function assignVerticalLanes(dayEntries) {
  const sorted = [...dayEntries].sort((a, b) => timeToMinutes(a.startTime) - timeToMinutes(b.startTime));
  const laneEndMinutes = [];
  const withLanes = sorted.map((entry) => {
    const startM = timeToMinutes(entry.startTime);
    const endM = Math.max(startM + 30, timeToMinutes(entry.endTime));
    let lane = laneEndMinutes.findIndex((end) => end <= startM);
    if (lane === -1) {
      lane = laneEndMinutes.length;
      laneEndMinutes.push(endM);
    } else {
      laneEndMinutes[lane] = endM;
    }
    return { ...entry, _lane: lane };
  });
  return { items: withLanes, laneCount: Math.max(1, laneEndMinutes.length) };
}

export function hasConflict(entry, allEntries, excludeId = null) {
  const start = timeToMinutes(entry.startTime);
  const end = timeToMinutes(entry.endTime);
  return allEntries.some((e) => {
    if (e.id === excludeId || e.deletedAt || e.day !== entry.day) return false;
    if (e.date && entry.date && e.date !== entry.date) return false;
    const eEnd = e._effectiveEndDate || e.endDate;
    if (entry.date && !e.date && eEnd && entry.date > eEnd) return false;
    return start < timeToMinutes(e.endTime) && end > timeToMinutes(e.startTime);
  });
}

export function getWeekDates(offset, lang) {
  const today = new Date();
  today.setDate(today.getDate() + offset * 7);
  const currentDay = today.getDay();
  const mondayDiff = currentDay === 0 ? -6 : 1 - currentDay;
  const monday = new Date(today);
  monday.setDate(today.getDate() + mondayDiff);

  const map = {};
  for (let i = 0; i < 7; i++) {
    const d = new Date(monday);
    d.setDate(monday.getDate() + i);
    map[DAYS[i]] = {
      dateStr: toLocalDateStr(d),
      dayNum: d.getDate(),
      month: d.getMonth(),
      year: d.getFullYear(),
      formatted: d.toLocaleDateString(lang === 'th' ? 'th-TH' : 'en-US', { day: 'numeric', month: 'short' }),
      dayName: d.toLocaleDateString(lang === 'th' ? 'th-TH' : 'en-US', { weekday: 'long' }),
    };
  }
  return map;
}

export function getMonthHeaderLabel(weekDates, lang) {
  const mon = weekDates?.mon;
  const sun = weekDates?.sun;
  if (!mon || !sun) return '';
  const monthsTh = ['มกราคม', 'กุมภาพันธ์', 'มีนาคม', 'เมษายน', 'พฤษภาคม', 'มิถุนายน', 'กรกฎาคม', 'สิงหาคม', 'กันยายน', 'ตุลาคม', 'พฤศจิกายน', 'ธันวาคม'];
  const monthsEn = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  const list = lang === 'th' ? monthsTh : monthsEn;
  const yr = lang === 'th' ? mon.year + 543 : mon.year;
  if (mon.month === sun.month) {
    return `${list[mon.month]} ${yr}`;
  }
  return `${list[mon.month].slice(0, 3)} – ${list[sun.month].slice(0, 3)} ${yr}`;
}

export function filterOutExamConflicts(regularEntries, examEntries) {
  if (!examEntries.length) return regularEntries;
  return regularEntries.filter((reg) => {
    return !examEntries.some((exam) => {
      if (exam.day !== reg.day) return false;
      const codeMatch = reg.courseCode && exam.courseCode &&
        reg.courseCode.toLowerCase().trim() === exam.courseCode.toLowerCase().trim();
      const titleMatch = reg.title && exam.title &&
        reg.title.toLowerCase().trim() === exam.title.toLowerCase().trim();
      if (codeMatch || titleMatch) return true;
      return timeToMinutes(reg.startTime) < timeToMinutes(exam.endTime) &&
        timeToMinutes(reg.endTime) > timeToMinutes(exam.startTime);
    });
  });
}
