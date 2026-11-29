export const CATEGORY_COLORS = [
  '#3B82F6', '#34D399', '#A78BFA', '#FBBF24', '#F97316', '#F87171', '#2DD4BF', '#60A5FA',
];

export function getGradeBadgeClass(grade) {
  const g = String(grade || '').toUpperCase();
  if (g === 'A' || g === 'S') return 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30';
  if (g === 'B+' || g === 'B') return 'bg-[var(--primary)]/15 text-[var(--primary-bright)] border-[var(--primary)]/35';
  if (g === 'C+' || g === 'C') return 'bg-amber-500/15 text-amber-400 border-amber-500/30';
  if (g === 'D+' || g === 'D') return 'bg-orange-500/15 text-orange-400 border-orange-500/30';
  if (g === 'F' || g === 'U' || g === 'FA' || g === 'FE') return 'bg-rose-500/15 text-rose-400 border-rose-500/30';
  return 'bg-[var(--app-bg)] text-[var(--text-secondary)] border-[var(--border)]';
}

export function getStandingBadge(standing, isTh) {
  switch (standing) {
    case 'first_honors':
      return {
        label: isTh ? 'เกณฑ์เกียรตินิยมอันดับ 1' : '1st Class Honors Track',
        cls: 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30',
      };
    case 'second_honors':
      return {
        label: isTh ? 'เกณฑ์เกียรตินิยมอันดับ 2' : '2nd Class Honors Track',
        cls: 'bg-[var(--primary)]/15 text-[var(--primary-bright)] border-[var(--primary)]/35',
      };
    case 'probation':
      return {
        label: isTh ? 'ระวังเกณฑ์จบ (< 2.00)' : 'Below Graduation Min (< 2.00)',
        cls: 'bg-amber-500/15 text-amber-400 border-amber-500/30',
      };
    case 'dismissal_risk':
      return {
        label: isTh ? 'เสี่ยงพ้นสภาพ (< 1.50)' : 'Critical Standing (< 1.50)',
        cls: 'bg-rose-500/15 text-rose-400 border-rose-500/30',
      };
    case 'normal':
      return {
        label: isTh ? 'สถานะปกติ (≥ 2.00)' : 'Good Standing (≥ 2.00)',
        cls: 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30',
      };
    default:
      return null;
  }
}

export function buildSmoothPath(points) {
  if (!points || points.length === 0) return '';
  if (points.length === 1) return `M ${points[0].x} ${points[0].y}`;
  let d = `M ${points[0].x.toFixed(1)} ${points[0].y.toFixed(1)}`;
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[i - 1] || points[i];
    const p1 = points[i];
    const p2 = points[i + 1];
    const p3 = points[i + 2] || p2;
    const cp1x = p1.x + (p2.x - p0.x) / 6;
    const cp1y = p1.y + (p2.y - p0.y) / 6;
    const cp2x = p2.x - (p3.x - p1.x) / 6;
    const cp2y = p2.y - (p3.y - p1.y) / 6;
    d += ` C ${cp1x.toFixed(1)} ${cp1y.toFixed(1)}, ${cp2x.toFixed(1)} ${cp2y.toFixed(1)}, ${p2.x.toFixed(1)} ${p2.y.toFixed(1)}`;
  }
  return d;
}
