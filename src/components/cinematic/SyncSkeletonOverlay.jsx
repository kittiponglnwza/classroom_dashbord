import { useEffect, useRef, useState } from 'react';
import { FastForward } from 'lucide-react';

const MIN_VISIBLE_MS = 700;
const FADE_OUT_MS = 320;
const SAFETY_TIMEOUT_MS = 12000;

function Bar({ className = '' }) {
  return <div className={`animate-pulse rounded-md bg-[var(--surface-elevated)] ${className}`} />;
}

function SkeletonCard({ lines = 3 }) {
  return (
    <div className="space-y-3 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4">
      <div className="flex items-center gap-2">
        <Bar className="h-2.5 w-2.5 rounded-full" />
        <Bar className="h-3 w-1/3" />
      </div>
      {Array.from({ length: lines }).map((_, i) => (
        <Bar key={i} className={`h-3 ${i === lines - 1 ? 'w-2/3' : 'w-full'}`} />
      ))}
      <Bar className="h-8 w-24 rounded-lg" />
    </div>
  );
}

/**
 * Post-login loading overlay: dashboard-shaped skeleton that stays up until the
 * Google Classroom sync finishes, then fades out. Replaces the 3D gauntlet snap
 * as the "waiting for sync" screen.
 */
export default function SyncSkeletonOverlay({
  isSyncReady = false,
  lang = 'th',
  userName = '',
  onComplete,
}) {
  const isTh = lang === 'th';
  const [leaving, setLeaving] = useState(false);
  const [minElapsed, setMinElapsed] = useState(false);
  const [timedOut, setTimedOut] = useState(false);
  const onCompleteRef = useRef(onComplete);
  const doneRef = useRef(false);

  useEffect(() => {
    onCompleteRef.current = onComplete;
  }, [onComplete]);

  useEffect(() => {
    const minTimer = window.setTimeout(() => setMinElapsed(true), MIN_VISIBLE_MS);
    const safetyTimer = window.setTimeout(() => setTimedOut(true), SAFETY_TIMEOUT_MS);
    return () => {
      window.clearTimeout(minTimer);
      window.clearTimeout(safetyTimer);
    };
  }, []);

  const shouldLeave = leaving || (minElapsed && isSyncReady) || timedOut;

  useEffect(() => {
    if (!shouldLeave || doneRef.current) return undefined;
    const timer = window.setTimeout(() => {
      if (doneRef.current) return;
      doneRef.current = true;
      onCompleteRef.current?.();
    }, FADE_OUT_MS);
    return () => window.clearTimeout(timer);
  }, [shouldLeave]);

  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setLeaving(true);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  const statusLabel = isSyncReady
    ? (isTh ? 'ซิงก์เสร็จแล้ว' : 'Sync complete')
    : (isTh ? 'กำลังซิงก์ Google Classroom...' : 'Syncing Google Classroom...');

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-busy={!isSyncReady}
      aria-label={isTh ? 'กำลังซิงก์ข้อมูลเข้าสู่ระบบ' : 'Synchronizing workspace'}
      data-testid="sync-skeleton-overlay"
      style={{ opacity: shouldLeave ? 0 : 1, transition: `opacity ${FADE_OUT_MS}ms ease-out` }}
      className={`fixed inset-0 z-[120] overflow-y-auto bg-[var(--app-bg)] text-[var(--text-primary)] select-none ${
        shouldLeave ? 'pointer-events-none' : 'pointer-events-auto'
      }`}
    >
      <div className="mx-auto w-full max-w-5xl space-y-6 px-4 py-8 sm:px-8">
        <div className="space-y-2">
          <p className="text-sm font-medium text-[var(--text-heading)]">
            {userName
              ? (isTh ? `ยินดีต้อนรับ, ${userName}` : `Welcome, ${userName}`)
              : 'Classroom Hub'}
          </p>
          <Bar className="h-3 w-56" />
        </div>

        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {[0, 1, 2, 3].map((i) => (
            <div
              key={i}
              className="space-y-3 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4"
            >
              <Bar className="h-3 w-1/2" />
              <Bar className="h-7 w-1/3" />
            </div>
          ))}
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
          <SkeletonCard />
          <SkeletonCard lines={4} />
          <SkeletonCard lines={2} />
          <SkeletonCard />
          <SkeletonCard lines={4} />
          <SkeletonCard lines={2} />
        </div>
      </div>

      <div className="pointer-events-none fixed inset-x-0 bottom-[max(1.25rem,env(safe-area-inset-bottom))] z-10 flex items-center justify-between gap-4 px-5 sm:px-8">
        <div
          role="status"
          className="flex items-center gap-2.5 rounded-full border border-[var(--border-strong)] bg-[var(--surface)] px-3.5 py-2"
        >
          <span
            aria-hidden="true"
            className={`h-2 w-2 rounded-full ${
              isSyncReady ? 'bg-[var(--success)]' : 'animate-pulse bg-[var(--primary-bright)]'
            }`}
          />
          <span className="text-xs font-mono text-[var(--text-secondary)]">{statusLabel}</span>
        </div>

        <button
          type="button"
          data-testid="skip-sync-skeleton-btn"
          onClick={() => setLeaving(true)}
          className="pointer-events-auto inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-[var(--border-strong)] bg-[var(--surface)] px-3.5 py-2 text-xs font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--surface-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary)]"
        >
          <span>{isTh ? 'ข้าม' : 'Skip'}</span>
          <FastForward size={13} strokeWidth={1.75} aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
