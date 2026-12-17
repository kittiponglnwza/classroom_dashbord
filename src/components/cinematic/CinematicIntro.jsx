import { Component, useCallback, useEffect, useMemo, useRef, useState } from 'react';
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
      className="relative flex h-full w-full flex-col items-center justify-center overflow-hidden bg-[#07070c] px-6 text-center"
    >
      <div
        aria-hidden="true"
        className={`absolute h-72 w-72 rounded-full blur-3xl transition-all duration-700 ${
          isBurst
            ? 'scale-150 bg-gradient-to-tr from-purple-500/35 via-amber-400/35 to-emerald-400/30 opacity-95'
            : 'scale-100 bg-[#9b111e]/25 opacity-75'
        }`}
      />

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
  mode = 'login',
  onComplete,
}) {
  const reducedMotion = useMemo(() => prefersReducedMotion(), []);
  const webglAvailable = useMemo(() => detectWebGLSupport(), []);
  const [webglFailed, setWebglFailed] = useState(false);

  // CRITICAL PC FIX: Never block the 3D Gauntlet when prefers-reduced-motion is true!
  // On Windows 10/11 PCs with OS window animations disabled, Chromium sets prefers-reduced-motion=true,
  // which previously hid the 3D Gauntlet on PC while showing it on iPad.
  const shouldRender3D = webglAvailable && !webglFailed;
  const [assetReady, setAssetReady] = useState(() => !shouldRender3D);

  const handleAssetReady = useCallback(() => {
    setAssetReady(true);
  }, []);

  const { phase, isWaitingForSync, timelineRef, skip } = useSnapTimeline({
    isSyncReady,
    isAssetReady: !shouldRender3D || assetReady,
    reducedMotion: reducedMotion && mode !== 'preview',
    onComplete,
  });

  const overlayRef = useRef(null);
  const flashRef = useRef(null);
  const topBarRef = useRef(null);
  const bottomBarRef = useRef(null);

  useEffect(() => {
    let rafId = null;
    const syncDom = () => {
      const tl = timelineRef.current;
      if (overlayRef.current) {
        overlayRef.current.style.opacity = String(tl.fadeOutOpacity);
      }
      if (flashRef.current) {
        flashRef.current.style.opacity = String(tl.flashOpacity);
      }
      if (topBarRef.current && bottomBarRef.current) {
        topBarRef.current.style.transform = `scaleY(${tl.letterboxProgress})`;
        bottomBarRef.current.style.transform = `scaleY(${tl.letterboxProgress})`;
      }
      if (!tl.done) {
        rafId = window.requestAnimationFrame(syncDom);
      }
    };
    rafId = window.requestAnimationFrame(syncDom);
    return () => {
      if (rafId !== null) window.cancelAnimationFrame(rafId);
    };
  }, [timelineRef]);

  const handleWebGLFailure = useCallback(() => {
    setWebglFailed(true);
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
      className={`fixed inset-0 z-[120] overflow-hidden bg-[#07070c] select-none ${
        isInteractivelyUnlocked ? 'pointer-events-none' : 'pointer-events-auto'
      }`}
    >
      {/* Stylized 3D Cel-Metallic Crimson-Gold Gauntlet Scene */}
      {shouldRender3D ? (
        <CanvasErrorBoundary onFailure={handleWebGLFailure}>
          <div data-testid="gauntlet-3d-stage" className="h-full w-full">
            <GauntletScene
              timelineRef={timelineRef}
              onAssetReady={handleAssetReady}
              onWebGLFailure={handleWebGLFailure}
            />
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
        className="pointer-events-none fixed inset-0 bg-[radial-gradient(circle_at_center,transparent_40%,rgba(5,5,9,0.8)_100%)]"
      />

      {/* Anamorphic Cinema Letterbox Bars */}
      <div
        ref={topBarRef}
        aria-hidden="true"
        className="pointer-events-none fixed inset-x-0 top-0 z-20 h-[4.5vh] origin-top bg-black"
      />
      <div
        ref={bottomBarRef}
        aria-hidden="true"
        className="pointer-events-none fixed inset-x-0 bottom-0 z-20 h-[4.5vh] origin-bottom bg-black"
      />

      {/* Minimal Cinema Brand Watermark */}
      <div className="pointer-events-none fixed left-5 top-[max(1.1rem,5.4vh)] z-30 sm:left-8">
        <div className="flex items-center gap-2.5">
          <span className="h-2 w-2 rounded-full bg-[#eab949] shadow-[0_0_10px_rgba(234,185,73,0.9)]" />
          <span className="text-[11px] font-mono uppercase tracking-[0.26em] text-[#f6e7c1]/90">
            Classroom Hub
          </span>
        </div>
      </div>

      {/* Synchronized White-Gold Impact Screen Flash */}
      <div
        ref={flashRef}
        aria-hidden="true"
        style={{ opacity: 0 }}
        className="pointer-events-none fixed inset-0 z-30 bg-[radial-gradient(circle_at_center,#ffffff_0%,#ffe69c_45%,rgba(192,132,252,0.38)_100%)]"
      />

      {/* Status Telemetry & Skip Control */}
      <SkipButton
        phase={phase}
        isWaitingForSync={isWaitingForSync}
        mode={mode}
        lang={lang}
        onSkip={skip}
      />
    </div>
  );
}
