import { CalendarDays, Clock3, ExternalLink, MapPin, RefreshCw } from 'lucide-react';
import { t } from '../../utils/i18n';

const TIMEZONE = 'Asia/Bangkok';

function dateFromEventValue(value, allDay = false) {
  if (!value) return null;
  return new Date(allDay ? `${value}T00:00:00+07:00` : value);
}

function formatEventDate(value, lang, allDay = false) {
  const date = dateFromEventValue(value, allDay);
  if (!date || Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat(lang === 'th' ? 'th-TH' : 'en-US', {
    timeZone: TIMEZONE,
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  }).format(date);
}

function formatEventTime(value) {
  const date = dateFromEventValue(value);
  if (!date || Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: TIMEZONE,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(date);
}

function formatEventWhen(event, lang) {
  const startDate = formatEventDate(event.start, lang, event.isAllDay);
  if (event.isAllDay) return `${startDate} · ${t('googleCalendarAllDay', lang)}`;

  const startTime = formatEventTime(event.start);
  const endTime = formatEventTime(event.end);
  const endDate = formatEventDate(event.end, lang);
  const timeRange = startTime && endTime
    ? `${startTime}–${endTime}`
    : startTime || endTime;
  const spansDays = endDate && startDate && endDate !== startDate;
  return [startDate, timeRange, spansDays ? endDate : ''].filter(Boolean).join(' · ');
}

export default function GoogleCalendarEventsPanel({
  events = [],
  calendars = [],
  warning = '',
  loading = false,
  error = '',
  connected = false,
  onRefresh,
  lang = 'en',
}) {
  return (
    <section className="overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--surface)]" aria-labelledby="google-calendar-events-title">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border)] px-4 py-3 sm:px-5">
        <div className="flex min-w-0 items-start gap-2.5">
          <CalendarDays size={16} strokeWidth={1.6} className="mt-0.5 shrink-0 text-[var(--primary-bright)]" aria-hidden="true" />
          <div className="min-w-0">
            <h2 id="google-calendar-events-title" className="text-sm font-semibold text-[var(--text-heading)]">
              {t('googleCalendarEventsTitle', lang)}
            </h2>
            <p className="mt-0.5 text-[11px] leading-snug text-[var(--text-muted)]">
              {t('googleCalendarEventsDescription', lang)}
              {calendars.length > 0 ? ` · ${calendars.length} ${lang === 'th' ? 'ปฏิทินในบัญชีนี้' : 'calendars in this account'}` : ''}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onRefresh}
          disabled={!connected || loading}
          className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface-elevated)] px-2.5 py-1.5 text-xs font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--surface-hover)] disabled:cursor-not-allowed disabled:opacity-50"
        >
          <RefreshCw size={12} className={loading ? 'animate-spin' : ''} aria-hidden="true" />
          <span>{t('refresh', lang)}</span>
        </button>
      </header>

      {warning && !loading && !error && (
        <p role="status" className="border-b border-amber-500/20 bg-amber-500/5 px-4 py-2 text-[11px] text-amber-200 sm:px-5">{warning}</p>
      )}
      <div aria-live="polite" className="divide-y divide-[var(--border)]">
        {!connected ? (
          <p className="px-4 py-5 text-center text-xs text-[var(--text-secondary)] sm:px-5">
            {t('googleCalendarEventsConnect', lang)}
          </p>
        ) : loading ? (
          <p className="px-4 py-5 text-center text-xs text-[var(--text-secondary)] sm:px-5">
            {t('googleCalendarEventsLoading', lang)}
          </p>
        ) : error ? (
          <p role="alert" className="px-4 py-5 text-center text-xs text-rose-300 sm:px-5">{error}</p>
        ) : events.length === 0 ? (
          <p className="px-4 py-5 text-center text-xs text-[var(--text-secondary)] sm:px-5">
            {t('googleCalendarEventsEmpty', lang)}
          </p>
        ) : (
          events.map((event) => (
            <article key={event.id} className="flex min-w-0 items-start justify-between gap-3 px-4 py-3 sm:px-5">
              <div className="min-w-0 flex-1">
                <div className="flex min-w-0 flex-wrap items-center gap-2">
                  <span className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: event.calendarColor || 'var(--primary-bright)' }} aria-hidden="true" />
                  <p className="min-w-0 break-words text-xs font-medium leading-snug text-[var(--text-heading)]">{event.title}</p>
                  <span className="rounded border border-[var(--border)] bg-[var(--app-bg)] px-1.5 py-0.5 text-[10px] text-[var(--text-muted)]">{event.calendarName || 'Google Calendar'}</span>
                </div>
                <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-[var(--text-secondary)]">
                  <span className="inline-flex items-center gap-1.5 tabular-nums">
                    <Clock3 size={12} className="shrink-0 text-[var(--text-muted)]" aria-hidden="true" />
                    {formatEventWhen(event, lang)}
                  </span>
                  {event.location && (
                    <span className="inline-flex min-w-0 items-center gap-1.5">
                      <MapPin size={12} className="shrink-0 text-[var(--text-muted)]" aria-hidden="true" />
                      <span className="break-words">{event.location}</span>
                    </span>
                  )}
                </div>
              </div>
              {event.htmlLink && (
                <a
                  href={event.htmlLink}
                  target="_blank"
                  rel="noreferrer"
                  aria-label={`${t('googleCalendarOpenEvent', lang)}: ${event.title}`}
                  className="inline-flex shrink-0 items-center justify-center rounded-md p-1.5 text-[var(--text-muted)] transition-colors hover:bg-[var(--surface-hover)] hover:text-[var(--primary-bright)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary-bright)]"
                >
                  <ExternalLink size={14} aria-hidden="true" />
                </a>
              )}
            </article>
          ))
        )}
      </div>
    </section>
  );
}
