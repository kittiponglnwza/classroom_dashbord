import { useEffect } from 'react';
import { FastForward } from 'lucide-react';
import { SCENE_PHASES } from './SnapController';

function getPhaseLabel(phase, isWaitingForSync, mode, lang) {
  const isTh = lang === 'th';
  if (phase === SCENE_PHASES.LOADING) {
    return isTh ? 'กำลังเปิดฉากสนามรบ...' : 'Initializing workspace...';
  }
  if (phase === SCENE_PHASES.REVEAL) {
    return mode === 'preview'
      ? (isTh ? 'เตรียมถุงมืออัญมณี...' : 'Readying cosmic gauntlet...')
      : (isTh ? 'กำลังเชื่อมต่อบัญชีและรายวิชา...' : 'Connecting your courses...');
  }
  if (phase === SCENE_PHASES.CHARGING) {
    if (isWaitingForSync && mode !== 'preview') {
      return isTh
        ? 'กำลังชาร์จพลังงานรอซิงก์ Google Classroom...'
        : 'Charging gauntlet — syncing Google Classroom...';
    }
    return isTh ? 'กำลังชาร์จพลังงานอัญมณีทั้ง 6...' : 'Charging cosmic stones...';
  }
  if (phase === SCENE_PHASES.SLOW_MO) {
    return mode === 'preview'
      ? (isTh ? 'รวบรวมพลังงานสูงสุด — เตรียมดีดนิ้ว...' : 'Maximum power — bracing for snap...')
      : (isTh ? 'ซิงก์พร้อมแล้ว — เตรียมดีดนิ้ว...' : 'Sync ready — bracing for snap...');
  }
  if (phase === SCENE_PHASES.SNAP || phase === SCENE_PHASES.EXPLOSION) {
    return mode === 'preview'
      ? (isTh ? 'ปลดปล่อยพลังงาน!' : 'Cosmic snap unleashed!')
      : (isTh ? 'ซิงก์ข้อมูลเสร็จสมบูรณ์!' : 'Sync complete!');
  }
  if (phase === SCENE_PHASES.REVEAL_DASHBOARD) {
    return isTh ? 'กำลังเข้าสู่หน้าแดชบอร์ด...' : 'Entering Dashboard...';
  }
  return isTh ? 'พร้อมใช้งาน' : 'Ready';
}

export default function SkipButton({
  phase,
  isWaitingForSync,
  mode = 'login',
  lang = 'th',
  onSkip,
}) {
  const isTh = lang === 'th';
  const statusLabel = getPhaseLabel(phase, isWaitingForSync, mode, lang);

  const isCompleteBeat =
    phase === SCENE_PHASES.SNAP ||
    phase === SCENE_PHASES.EXPLOSION ||
    phase === SCENE_PHASES.REVEAL_DASHBOARD;

  const isSlowMoBeat = phase === SCENE_PHASES.SLOW_MO;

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
    <div className="pointer-events-none fixed inset-x-0 bottom-[max(1.25rem,5.8vh)] z-40 flex items-end justify-between gap-4 px-5 sm:px-8">
      {/* Subtle Cinema Status Telemetry */}
      <div className="flex items-center gap-2.5 rounded-full border border-[#eab949]/30 bg-black/65 px-3.5 py-2 backdrop-blur-md shadow-[0_4px_20px_rgba(0,0,0,0.55)]">
        <span
          aria-hidden="true"
          className={`h-2 w-2 rounded-full ${
            isCompleteBeat
              ? 'bg-emerald-400 shadow-[0_0_12px_rgba(52,211,153,0.95)]'
              : isSlowMoBeat
                ? 'bg-white shadow-[0_0_14px_rgba(255,255,255,1)]'
                : 'bg-[#eab949] animate-pulse shadow-[0_0_10px_rgba(234,185,73,0.9)]'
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
        className="pointer-events-auto inline-flex items-center gap-1.5 rounded-full border border-[#eab949]/35 bg-black/70 hover:bg-[#eab949]/15 px-3.5 py-2 text-[11px] sm:text-xs font-medium tracking-wide text-[#f6e7c1] hover:text-white backdrop-blur-md transition-colors cursor-pointer select-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#eab949]"
      >
        <span>{isTh ? 'ข้าม' : 'Skip Animation'}</span>
        <FastForward size={13} strokeWidth={1.75} aria-hidden="true" />
      </button>
    </div>
  );
}
