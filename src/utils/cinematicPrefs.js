/**
 * Cinematic transition preferences & runtime capability detectors.
 */

export const CINEMATIC_PREF_KEY = 'classroom_hub_cinematic_intro';

let cachedWebGLSupport = null;

/**
 * Returns whether the post-login 3D Gauntlet Snap intro is enabled (defaults to true).
 */
export function getCinematicIntroEnabled() {
  try {
    if (typeof localStorage === 'undefined') return true;
    const raw = localStorage.getItem(CINEMATIC_PREF_KEY);
    return raw !== 'false';
  } catch {
    return true;
  }
}

/**
 * Persists the user's preference for the post-login 3D Gauntlet Snap intro.
 */
export function setCinematicIntroEnabled(enabled) {
  const normalized = Boolean(enabled);
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(CINEMATIC_PREF_KEY, normalized ? 'true' : 'false');
    }
  } catch {
    // Ignore storage quota or private-browsing errors
  }
  return normalized;
}

/**
 * Checks whether the OS/browser prefers reduced motion.
 * Note: On Windows 10/11, disabling OS window animations sets this true globally;
 * we use this only to soften full-screen flash intensity, NEVER to block the 3D Gauntlet.
 */
export function prefersReducedMotion() {
  try {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return false;
    }
    return Boolean(window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  } catch {
    return false;
  }
}

/**
 * Safely checks whether WebGL2 or WebGL1 is available on this device (returns false in jsdom).
 * Cached after first probe so we never churn GPU contexts right before <Canvas> mounts on Windows PCs.
 */
export function detectWebGLSupport() {
  if (cachedWebGLSupport !== null) return cachedWebGLSupport;
  try {
    if (typeof document === 'undefined' || typeof window === 'undefined') {
      return false;
    }
    if (typeof navigator !== 'undefined' && /jsdom/i.test(navigator.userAgent || '')) {
      return false;
    }
    const canvas = document.createElement('canvas');
    if (!canvas || typeof canvas.getContext !== 'function') {
      cachedWebGLSupport = false;
      return false;
    }
    const gl =
      canvas.getContext('webgl2') ||
      canvas.getContext('webgl') ||
      canvas.getContext('experimental-webgl');
    cachedWebGLSupport = Boolean(gl);
    return cachedWebGLSupport;
  } catch {
    cachedWebGLSupport = false;
    return false;
  }
}

/**
 * Resets cached WebGL probe (used by unit tests when mocking canvas contexts).
 */
export function resetWebGLSupportCache() {
  cachedWebGLSupport = null;
}

/**
 * Returns true on narrow/mobile viewports so 3D particle counts can be scaled adaptively.
 */
export function isMobileViewport() {
  try {
    if (typeof window === 'undefined') return false;
    return window.innerWidth < 768;
  } catch {
    return false;
  }
}
