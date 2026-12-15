/**
 * Cinematic transition preferences & runtime capability detectors.
 */

export const CINEMATIC_PREF_KEY = 'classroom_hub_cinematic_intro';

/**
 * Returns whether the post-login 3D Golden Snap intro is enabled (defaults to true).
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
 * Persists the user's preference for the post-login 3D Golden Snap intro.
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
 * Safely checks whether WebGL2 or WebGL1 is available on this device.
 * Releases the probe context immediately to avoid leaking GPU contexts.
 */
export function detectWebGLSupport() {
  try {
    if (typeof document === 'undefined') return false;
    const canvas = document.createElement('canvas');
    if (!canvas || typeof canvas.getContext !== 'function') return false;
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl') || canvas.getContext('experimental-webgl');
    if (!gl) return false;
    try {
      const loseExt = gl.getExtension?.('WEBGL_lose_context');
      loseExt?.loseContext?.();
    } catch {
      // Ignore context release issues
    }
    return true;
  } catch {
    return false;
  }
}

/**
 * Returns true on narrow/mobile viewports so 3D particle counts can be scaled down.
 */
export function isMobileViewport() {
  try {
    if (typeof window === 'undefined') return false;
    return window.innerWidth < 768;
  } catch {
    return false;
  }
}
