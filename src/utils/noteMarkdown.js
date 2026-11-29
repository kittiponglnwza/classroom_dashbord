/**
 * Toggles a Markdown checklist line (`- [ ]` <-> `- [x]`) at `targetLineIndex`
 * and returns the updated Markdown string.
 */
export function toggleMarkdownChecklistLine(content, targetLineIndex) {
  const lines = String(content || '').split(/\r?\n/);
  if (targetLineIndex < 0 || targetLineIndex >= lines.length) return content;
  const line = lines[targetLineIndex];
  if (/^(\s*[-*•]\s*)\[\s\]/.test(line)) {
    lines[targetLineIndex] = line.replace(/^(\s*[-*•]\s*)\[\s\]/, '$1[x]');
  } else if (/^(\s*[-*•]\s*)\[[xX]\]/.test(line)) {
    lines[targetLineIndex] = line.replace(/^(\s*[-*•]\s*)\[[xX]\]/, '$1[ ]');
  }
  return lines.join('\n');
}
