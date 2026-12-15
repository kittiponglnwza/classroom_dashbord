import { Component, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import HeroSnapStage from './HeroSnapStage';
import { SCENE_PHASES, useSnapTimeline } from './SnapController';
import SkipButton from './SkipButton';
import { detectCanvasSupport, prefersReducedMotion } from '../../utils/cinematicPrefs';

class StageErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  componentDidCatch() {
    this.props.onFailure?.();
  }

  render() {
    if (this.state.hasError) {
      return null;
    }
    return this.props.children;
  }
}

function LightweightFallbackStage({ phase, reducedMotion, userName, lang }) {
  const isTh = lang === 'th';
  const isBurst =
    phase === SCENE_PHASES.SNAP ||
    phase === SCENE_PHASES.EXPLOSION ||
    phase === SCENE_PHASES.REVEAL_DASHBOARD;

  return (
    <div
      data-testid="cinematic-fallback-stage"
      className="relative flex h-full w-full flex-col items-center justify-center overflow-hidden bg-[#050507] px-6 text-center"
    >
      {/* Radial Cosmic Multicolor Ambient Aura */}
      <div
        aria-hidden="true"
        className={`absolute h-72 w-72 rounded-full blur-3xl transition-all duration-700 ${
          isBurst
            ? 'scale-150 bg-gradient-to-tr from-purple-500/35 via-amber-400/35 to-emerald-400/30 opacity-95'
            : 'scale-100 bg-[#9b111e]/25 opacity-75'
        }`}
      />

      {/* Minimal Metallic Emblem Ring */}
      <div className="relative flex flex-col items-center space-y-5">
        <div
          className={`relative flex h-24 w-24 items-center justify-center rounded-full border border-[#eab949]/45 bg-[#120b0e]/80 shadow-[0_0_45px_rgba(234,185,73,0.25)] transition-transform duration-500 ${
            isBurst && !reducedMotion ? 'scale-110' : 'scale-100'
          }`}
        >
          <div
            aria-hidden="true"
            className={`absolute inset-1.5 rounded-full border border-[#c084fc]/55 ${
              !reducedMotion && !isBurst ? 'animate-spin' : ''
            }`}
            style={{ animationDuration: '6s' }}
          />
          <span className="h-4 w-4 rounded-full bg-gradient-to-br from-[#fff2c2] via-[#eab949] to-[#c084fc] shadow-[0_0_20px_rgba(234,185,73,0.9)]" />
        </div>

        <div className="space-y-1.5">
          <p className="text-[11px] font-mono uppercase tracking-[0.28em] text-[#eab949]/90">
            Classroom Hub
          </p>
          {userName && (
            <h2 className="text-lg font-medium tracking-tight text-[#f8f3e6]">
              {isTh ? `ยินดีต้อนรับ, ${userName}` : `Welcome, ${userName}`}
            </h2>
          )}
        </div>
      </div>
    </div>
  );
}

export default function CinematicIntro({
  isSyncReady = false,
  lang = 'th',
  userName = '',
  onComplete,
}) {
  const reducedMotion = useMemo(() => prefersReducedMotion(), []);
  const canvasAvailable = useMemo(() => detectCanvasSupport(), []);
  const [stageFailed, setStageFailed] = useState(false);

  const shouldRenderHeroCanvas = canvasAvailable && !stageFailed && !reducedMotion;

  const { phase, isWaitingForSync, timelineRef, skip } = useSnapTimeline({
    isSyncReady,
    reducedMotion,
    onComplete,
  });

  const overlayRef = useRef(null);
  const flashRef = useRef(null);
  const topBarRef = useRef(null);
  const bottomBarRef = useRef(null);

  // Sync overlay fade-out, white-gold impact flash, and anamorphic cinema bars at 60fps
  useEffect(() => {
    let rafId = null;
    const syncDom = () => {
      const tl = timelineRef.current;
      if (overlayRef.current) {
        overlayRef.current.style.opacity = String(tl.fadeOutOpacity);
      }
      if (flashRef.current) {
        flashRef.current.style.opacity = reducedMotion ? '0' : String(tl.flashOpacity);
      }
      if (topBarRef.current && bottomBarRef.current) {
        const barScale = reducedMotion ? 0 : tl.letterboxProgress;
        topBarRef.current.style.transform = `scaleY(${barScale})`;
        bottomBarRef.current.style.transform = `scaleY(${barScale})`;
      }
      if (!tl.done) {
        rafId = window.requestAnimationFrame(syncDom);
      }
    };
    rafId = window.requestAnimationFrame(syncDom);
    return () => {
      if (rafId !== null) window.cancelAnimationFrame(rafId);
    };
  }, [timelineRef, reducedMotion]);

  const handleStageFailure = useCallback(() => {
    setStageFailed(true);
  }, []);

  const isInteractivelyUnlocked =
    phase === SCENE_PHASES.REVEAL_DASHBOARD || phase === SCENE_PHASES.DONE;

  return (
    <div
      ref={overlayRef}
      role="dialog"
      aria-modal="true"
      aria-label={lang === 'th' ? 'กำลังซิงก์ข้อมูลเข้าสู่ระบบ' : 'Synchronizing workspace'}
      data-testid="cinematic-intro-overlay"
      className={`fixed inset-0 z-[120] overflow-hidden bg-[#050507] select-none ${
        isInteractivelyUnlocked ? 'pointer-events-none' : 'pointer-events-auto'
      }`}
    >
      {/* Photorealistic Widescreen Character & Real-Time Cosmic VFX Stage */}
      {shouldRenderHeroCanvas ? (
        <StageErrorBoundary onFailure={handleStageFailure}>
          <div className="h-full w-full">
            <HeroSnapStage timelineRef={timelineRef} onAssetError={handleStageFailure} />
          </div>
        </StageErrorBoundary>
      ) : (
        <LightweightFallbackStage
          phase={phase}
          reducedMotion={reducedMotion}
          userName={userName}
          lang={lang}
        />
      )}

      {/* Subtle Cinema Vignette */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 bg-[radial-gradient(circle_at_center,transparent_45%,rgba(5,5,7,0.72)_100%)]"
      />

      {/* Anamorphic Widescreen Cinema Letterbox Bars */}
      <div
        ref={topBarRef}
        aria-hidden="true"
        className="pointer-events-none fixed inset-x-0 top-0 z-20 h-[4.8vh] origin-top bg-black"
      />
      <div
        ref={bottomBarRef}
        aria-hidden="true"
        className="pointer-events-none fixed inset-x-0 bottom-0 z-20 h-[4.8vh] origin-bottom bg-black"
      />

      {/* Minimal Cinema Brand Watermark & User Welcome */}
      <div className="pointer-events-none fixed left-5 top-[max(1.1rem,5.6vh)] z-30 sm:left-8">
        <div className="flex items-center gap-2.5">
          <span className="h-2 w-2 rounded-full bg-[#eab949] shadow-[0_0_10px_rgba(234,185,73,0.9)]" />
          <span className="text-[11px] font-mono uppercase tracking-[0.26em] text-[#f6e7c1]/90 drop-shadow-[0_2px_8px_rgba(0,0,0,0.85)]">
            Classroom Hub
          </span>
          {userName && shouldRenderHeroCanvas && (
            <span className="hidden sm:inline text-[11px] font-mono text-white/65">
              • {userName}
            </span>
          )}
        </div>
      </div>

      {/* Synchronized White-Gold Impact Screen Flash */}
      <div
        ref={flashRef}
        aria-hidden="true"
        style={{ opacity: 0 }}
        className="pointer-events-none fixed inset-0 z-30 bg-[radial-gradient(circle_at_35%_38%,#ffffff_0%,#ffe69c_42%,rgba(192,132,252,0.35)_100%)]"
      />

      {/* Status Telemetry & Skip Control */}
      <SkipButton
        phase={phase}
        isWaitingForSync={isWaitingForSync}
        lang={lang}
        onSkip={skip}
      />
    </div>
  );
}
