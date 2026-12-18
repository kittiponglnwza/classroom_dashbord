import { useEffect, useRef, useState } from 'react';
import { FastForward } from 'lucide-react';

const MIN_VISIBLE_MS = 700;
const FADE_OUT_MS = 320;
const SAFETY_TIMEOUT_MS = 12000;

/**
 * Minimal dual-ring loading overlay shown after login while Classroom sync runs.
 * Keeps the existing completion, skip, timeout, and Escape-key behavior.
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
    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        event.preventDefault();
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
      className={`fixed inset-0 z-[120] flex min-h-[100dvh] items-center justify-center overflow-hidden bg-[#090a0c] px-5 text-white select-none ${shouldLeave ? 'pointer-events-none' : 'pointer-events-auto'}`}
    >
      <div className="flex w-full max-w-md flex-col items-center text-center">
        <div className="relative mb-10 flex aspect-square w-[clamp(9rem,32vw,13rem)] items-center justify-center">
          <div
            aria-hidden="true"
            className="absolute inset-0 rounded-full border border-white/[0.07]"
          />
          <div
            aria-hidden="true"
            className="absolute inset-[7%] rounded-full border border-white/[0.12]"
          />
          <svg
            aria-hidden="true"
            viewBox="0 0 200 200"
            className="absolute inset-0 h-full w-full"
            fill="none"
          >
            <circle
              cx="100" cy="100" r="91"
              stroke="rgba(255,255,255,0.78)"
              strokeWidth="1.35"
              strokeLinecap="round"
              strokeDasharray="150 430"
              className="origin-center"
              style={{ animation: 'hub-dual-ring 2.8s cubic-bezier(0.65,0,0.35,1) infinite' }}
            />
            <circle
              cx="100" cy="100" r="76"
              stroke="rgba(190,198,210,0.48)"
              strokeWidth="1"
              strokeLinecap="round"
              strokeDasharray="88 390"
              className="origin-center"
              style={{ animation: 'hub-dual-ring-reverse 3.8s cubic-bezier(0.65,0,0.35,1) infinite' }}
            />
          </svg>
          <div className="flex h-[42%] w-[42%] items-center justify-center rounded-full border border-white/[0.09] bg-white/[0.025] shadow-[0_0_55px_rgba(255,255,255,0.045)]">
            <span className="h-1.5 w-1.5 rounded-full bg-white/80 shadow-[0_0_16px_rgba(255,255,255,0.55)]" />
          </div>
        </div>

        <p className="mb-2 text-[10px] font-medium uppercase tracking-[0.34em] text-white/35">
          Classroom Hub
        </p>
        <h1 className="text-lg font-medium tracking-[0.02em] text-white/90">
          {userName
            ? (isTh ? `ยินดีต้อนรับ, ${userName}` : `Welcome, ${userName}`)
            : (isTh ? 'กำลังเตรียมพื้นที่ทำงาน' : 'Preparing your workspace')}
        </h1>
        <p role="status" className="mt-3 text-xs tracking-wide text-white/45">
          {statusLabel}
        </p>
        <div className="mt-8 h-px w-20 overflow-hidden bg-white/[0.08]">
          <div
            className="h-full w-1/2 bg-white/55"
            style={{ animation: 'hub-loading-line 1.8s ease-in-out infinite' }}
          />
        </div>
        <button
          type="button"
          data-testid="skip-sync-skeleton-btn"
          onClick={() => setLeaving(true)}
          className="mt-10 inline-flex cursor-pointer items-center gap-2 rounded-full border border-white/[0.12] px-4 py-2 text-[11px] tracking-wide text-white/45 transition-colors hover:border-white/25 hover:text-white/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40"
        >
          <span>{isTh ? 'ข้าม' : 'Skip'}</span>
          <FastForward size={12} strokeWidth={1.6} aria-hidden="true" />
        </button>
      </div>

      <style>{`
        @keyframes hub-dual-ring {
          from { transform: rotate(-90deg); }
          to { transform: rotate(270deg); }
        }
        @keyframes hub-dual-ring-reverse {
          from { transform: rotate(90deg); }
          to { transform: rotate(-270deg); }
        }
        @keyframes hub-loading-line {
          0% { transform: translateX(-110%); opacity: .35; }
          50% { opacity: .9; }
          100% { transform: translateX(210%); opacity: .35; }
        }
        @media (prefers-reduced-motion: reduce) {
          [style*="hub-dual-ring"], [style*="hub-loading-line"] { animation-duration: 8s !important; }
        }
      `}</style>
    </div>
  );
}
