import { Component, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useGLTF } from '@react-three/drei';
import GauntletScene from './GauntletScene';
import { SCENE_PHASES, useSnapTimeline } from './SnapController';
import SkipButton from './SkipButton';
import { detectWebGLSupport, prefersReducedMotion } from '../../utils/cinematicPrefs';

class CanvasErrorBoundary extends Component {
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
      {/* Radial Crimson-Gold Ambient Aura */}
      <div
        aria-hidden="true"
        className={`absolute h-72 w-72 rounded-full blur-3xl transition-all duration-700 ${
          isBurst
            ? 'scale-150 bg-[#eab949]/30 opacity-90'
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
            className={`absolute inset-1.5 rounded-full border border-[#9b111e]/60 ${
              !reducedMotion && !isBurst ? 'animate-spin' : ''
            }`}
            style={{ animationDuration: '6s' }}
          />
          <span className="h-4 w-4 rounded-full bg-gradient-to-br from-[#fff2c2] via-[#eab949] to-[#9b111e] shadow-[0_0_20px_rgba(234,185,73,0.9)]" />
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
  const webglAvailable = useMemo(() => detectWebGLSupport(), []);
  const [webglFailed, setWebglFailed] = useState(false);

  const shouldRender3D = webglAvailable && !webglFailed && !reducedMotion;

  useEffect(() => {
    if (shouldRender3D) {
      try {
        useGLTF.preload('/models/crimson-gold-gauntlet.glb');
      } catch {
        // Ignore preload errors; CanvasErrorBoundary handles fallback
      }
    }
  }, [shouldRender3D]);

  const { phase, isWaitingForSync, timelineRef, skip } = useSnapTimeline({
    isSyncReady,
    reducedMotion,
    onComplete,
  });

  const overlayRef = useRef(null);
  const flashRef = useRef(null);

  // Sync overlay fade-out and white-gold flash at 60fps without React re-renders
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
      if (!tl.done) {
        rafId = window.requestAnimationFrame(syncDom);
      }
    };
    rafId = window.requestAnimationFrame(syncDom);
    return () => {
      if (rafId !== null) window.cancelAnimationFrame(rafId);
    };
  }, [timelineRef, reducedMotion]);

  const handleWebGLFailure = useCallback(() => {
    setWebglFailed(true);
  }, []);

  const isInteractivelyUnlocked = phase === SCENE_PHASES.REVEAL_DASHBOARD || phase === SCENE_PHASES.DONE;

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
      {/* 3D Crimson Gold Gauntlet Scene or Lightweight Fallback */}
      {shouldRender3D ? (
        <CanvasErrorBoundary onFailure={handleWebGLFailure}>
          <div className="h-full w-full">
            <GauntletScene timelineRef={timelineRef} onWebGLFailure={handleWebGLFailure} />
          </div>
        </CanvasErrorBoundary>
      ) : (
        <LightweightFallbackStage
          phase={phase}
          reducedMotion={reducedMotion}
          userName={userName}
          lang={lang}
        />
      )}

      {/* Cinema Vignette */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 bg-[radial-gradient(circle_at_center,transparent_38%,rgba(5,5,7,0.82)_100%)]"
      />

      {/* Minimal Cinema Brand Watermark */}
      <div className="pointer-events-none fixed left-5 top-5 z-20 sm:left-8 sm:top-7">
        <div className="flex items-center gap-2.5">
          <span className="h-2 w-2 rounded-full bg-[#eab949] shadow-[0_0_10px_rgba(234,185,73,0.9)]" />
          <span className="text-[11px] font-mono uppercase tracking-[0.26em] text-[#f6e7c1]/85">
            Classroom Hub
          </span>
        </div>
      </div>

      {/* Synchronized White-Gold Screen Flash (Scene 04) */}
      <div
        ref={flashRef}
        aria-hidden="true"
        style={{ opacity: 0 }}
        className="pointer-events-none fixed inset-0 z-30 bg-[radial-gradient(circle_at_center,#ffffff_0%,#ffe69c_45%,rgba(234,185,73,0.45)_100%)]"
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
