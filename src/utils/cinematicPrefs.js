/**
 * Cinematic transition preferences & runtime capability detectors.
 */

export const CINEMATIC_PREF_KEY = 'classroom_hub_cinematic_intro';

/**
 * Returns whether the post-login Cosmic Gauntlet Snap intro is enabled (defaults to true).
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
 * Persists the user's preference for the post-login Cosmic Gauntlet Snap intro.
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
 * Safely checks whether a real HTML5 2D Canvas renderer is available (returns false in jsdom).
 */
export function detectCanvasSupport() {
  try {
    if (typeof document === 'undefined' || typeof window === 'undefined') return false;
    if (typeof navigator !== 'undefined' && /jsdom/i.test(navigator.userAgent || '')) {
      return false;
    }
    const canvas = document.createElement('canvas');
    if (!canvas || typeof canvas.getContext !== 'function') return false;
    const ctx = canvas.getContext('2d');
    return Boolean(ctx && typeof ctx.drawImage === 'function');
  } catch {
    return false;
  }
}

export const detectWebGLSupport = detectCanvasSupport;

/**
 * Returns true on narrow/mobile viewports so VFX particle counts can be scaled adaptively.
 */
export function isMobileViewport() {
  try {
    if (typeof window === 'undefined') return false;
    return window.innerWidth < 768;
  } catch {
    return false;
  }
}
