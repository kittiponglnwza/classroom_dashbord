import { useEffect } from 'react';
import { FastForward } from 'lucide-react';
import { SCENE_PHASES } from './SnapController';

function getPhaseLabel(phase, isWaitingForSync, lang) {
  const isTh = lang === 'th';
  if (phase === SCENE_PHASES.LOADING) {
    return isTh ? 'กำลังเตรียมพื้นที่ทำงาน...' : 'Initializing workspace...';
  }
  if (phase === SCENE_PHASES.REVEAL) {
    return isTh ? 'กำลังเชื่อมต่อบัญชีและรายวิชา...' : 'Connecting your courses...';
  }
  if (phase === SCENE_PHASES.CHARGING) {
    if (isWaitingForSync) {
      return isTh
        ? 'กำลังซิงก์ข้อมูล Google Classroom...'
        : 'Syncing Google Classroom data...';
    }
    return isTh ? 'กำลังรวบรวมข้อมูลล่าสุด...' : 'Synchronizing Classroom...';
  }
  if (phase === SCENE_PHASES.SNAP || phase === SCENE_PHASES.EXPLOSION) {
    return isTh ? 'ซิงก์ข้อมูลเสร็จสมบูรณ์' : 'Sync complete';
  }
  if (phase === SCENE_PHASES.REVEAL_DASHBOARD) {
    return isTh ? 'กำลังเปิดหน้าแดชบอร์ด...' : 'Entering Dashboard...';
  }
  return isTh ? 'พร้อมใช้งาน' : 'Ready';
}

export default function SkipButton({ phase, isWaitingForSync, lang = 'th', onSkip }) {
  const isTh = lang === 'th';
  const statusLabel = getPhaseLabel(phase, isWaitingForSync, lang);

  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onSkip?.();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onSkip]);

  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-0 z-20 flex items-end justify-between gap-4 px-5 pb-5 sm:px-8 sm:pb-7">
      {/* Subtle Cinema Status Telemetry */}
      <div className="flex items-center gap-2.5 rounded-full border border-[#eab949]/25 bg-black/55 px-3.5 py-2 backdrop-blur-md">
        <span
          aria-hidden="true"
          className={`h-2 w-2 rounded-full ${
            phase === SCENE_PHASES.SNAP ||
            phase === SCENE_PHASES.EXPLOSION ||
            phase === SCENE_PHASES.REVEAL_DASHBOARD
              ? 'bg-emerald-400 shadow-[0_0_10px_rgba(52,211,153,0.9)]'
              : 'bg-[#eab949] animate-pulse shadow-[0_0_10px_rgba(234,185,73,0.85)]'
          }`}
        />
        <span className="text-[11px] sm:text-xs font-mono tracking-wide text-[#f6e7c1]">
          {statusLabel}
        </span>
      </div>

      {/* Skip Animation Action */}
      <button
        type="button"
        data-testid="skip-cinematic-btn"
        onClick={() => onSkip?.()}
        className="pointer-events-auto inline-flex items-center gap-1.5 rounded-full border border-[#eab949]/35 bg-black/65 hover:bg-[#eab949]/15 px-3.5 py-2 text-[11px] sm:text-xs font-medium tracking-wide text-[#f6e7c1] hover:text-white backdrop-blur-md transition-colors cursor-pointer select-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#eab949]"
      >
        <span>{isTh ? 'ข้าม' : 'Skip Animation'}</span>
        <FastForward size={13} strokeWidth={1.75} aria-hidden="true" />
      </button>
    </div>
  );
}
