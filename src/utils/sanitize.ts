const HTML_ESCAPE_MAP: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#039;',
};

/**
 * Safely escape plain text so it cannot be interpreted as HTML.
 */
export const escapeHtml = (text: unknown): string => {
  if (text === null || text === undefined) return '';
  return String(text).replace(/[&<>"']/g, (m) => HTML_ESCAPE_MAP[m] ?? m);
};

/**
 * Allows only safe http(s) external links, rejecting javascript:, data:, vbscript:, etc.
 */
export const sanitizeExternalUrl = (rawUrl: unknown): string | null => {
  if (!rawUrl || typeof rawUrl !== 'string') return null;
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.href;
    }
    return null;
  } catch {
    return null;
  }
};
