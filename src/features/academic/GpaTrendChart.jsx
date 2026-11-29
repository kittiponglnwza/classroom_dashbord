import { TrendingUp } from 'lucide-react';
import { formatGpa } from '../../utils/academicUtils';
import { buildSmoothPath } from './academicHelpers';

export default function GpaTrendChart({ gradedSemesters, blur, isTh }) {
  if (!gradedSemesters || gradedSemesters.length === 0) return null;

  const width = 680;
  const height = 240;
  const padLeft = 42;
  const padRight = 24;
  const padTop = 28;
  const padBottom = 36;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  const xAt = (idx) => {
    if (gradedSemesters.length === 1) return padLeft + plotW / 2;
    return padLeft + (idx / (gradedSemesters.length - 1)) * plotW;
  };
  const yAt = (val) => {
    const clamped = Math.min(4, Math.max(0, Number(val) || 0));
    return padTop + plotH - (clamped / 4) * plotH;
  };

  const gpaPoints = gradedSemesters.map((s, idx) => ({
    x: xAt(idx),
    y: yAt(s.computedStats.gpa),
    val: s.computedStats.gpa,
    label: s.semesterId,
  }));
  const gpaxPoints = gradedSemesters.map((s, idx) => ({
    x: xAt(idx),
    y: yAt(s.computedCumulative.gpax),
    val: s.computedCumulative.gpax,
    label: s.semesterId,
  }));

  const gpaPath = buildSmoothPath(gpaPoints);
  const gpaxPath = buildSmoothPath(gpaxPoints);
  const areaPath = gpaPoints.length > 1
    ? `${gpaPath} L ${gpaPoints[gpaPoints.length - 1].x.toFixed(1)} ${yAt(0).toFixed(1)} L ${gpaPoints[0].x.toFixed(1)} ${yAt(0).toFixed(1)} Z`
    : '';

  const latestIdx = gpaPoints.length - 1;
  const chartSummaryLabel = latestIdx >= 0
    ? isTh
      ? `กราฟแนวโน้มเกรด (GPA Trend Chart): ${gpaPoints.length} เทอม ล่าสุดเทอม ${gpaPoints[latestIdx].label} GPA ${formatGpa(gpaPoints[latestIdx].val)} และ GPAX สะสม ${formatGpa(gpaxPoints[latestIdx].val)}`
      : `GPA Trend Chart: ${gpaPoints.length} semesters, latest ${gpaPoints[latestIdx].label} Term GPA ${formatGpa(gpaPoints[latestIdx].val)}, Cumulative GPAX ${formatGpa(gpaxPoints[latestIdx].val)}`
    : 'GPA Trend Chart';

  return (
    <div className="bg-[var(--surface)] border border-[var(--border)] rounded-xl p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-medium text-[var(--text-heading)] flex items-center gap-2">
          <TrendingUp aria-hidden="true" size={16} strokeWidth={1.5} className="text-[var(--primary-bright)]" />
          <span>{isTh ? 'แนวโน้มเกรดรายเทอม (GPA & GPAX)' : 'Semester GPA & GPAX Trend'}</span>
        </h3>
        <div className="flex items-center gap-4 text-xs text-[var(--text-secondary)]">
          <span className="inline-flex items-center gap-2">
            <span aria-hidden="true" className="w-3 h-0.5 bg-[var(--primary-bright)] inline-block rounded" />
            <span>GPA {isTh ? 'รายเทอม' : 'Term'}</span>
          </span>
          <span className="inline-flex items-center gap-2">
            <span aria-hidden="true" className="w-3 h-0.5 border-t border-dashed border-[var(--text-secondary)] inline-block" />
            <span>GPAX {isTh ? 'สะสม' : 'Cumulative'}</span>
          </span>
          <span className="inline-flex items-center gap-2">
            <span aria-hidden="true" className="w-3 h-0.5 border-t border-dotted border-amber-400/70 inline-block" />
            <span className="font-mono">{isTh ? 'เกณฑ์ 2.00' : 'Min 2.00'}</span>
          </span>
        </div>
      </div>

      <div className={`w-full overflow-x-auto transition-[filter,opacity] duration-200 ${blur ? 'blur-sm select-none pointer-events-none' : ''}`}>
        <svg viewBox={`0 0 ${width} ${height}`} className="w-full min-w-[440px] h-auto" role="img" aria-label={chartSummaryLabel}>
          <defs>
            <linearGradient id="gpaAreaFill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#3B82F6" stopOpacity="0.16" />
              <stop offset="100%" stopColor="#3B82F6" stopOpacity="0" />
            </linearGradient>
          </defs>

          {[0, 1, 2, 3, 4].map((tick) => {
            const y = yAt(tick);
            const isMinLine = tick === 2;
            return (
              <g key={tick}>
                <line
                  x1={padLeft}
                  y1={y}
                  x2={width - padRight}
                  y2={y}
                  stroke={isMinLine ? 'rgba(229, 169, 59, 0.45)' : 'rgba(238, 240, 245, 0.08)'}
                  strokeDasharray={isMinLine ? '4 4' : undefined}
                  strokeWidth={1}
                />
                <text
                  x={padLeft - 10}
                  y={y + 4}
                  textAnchor="end"
                  fontSize="11"
                  fontFamily="'IBM Plex Mono', monospace"
                  fill={isMinLine ? '#E5A93B' : '#8E98AA'}
                >
                  {tick.toFixed(1)}
                </text>
              </g>
            );
          })}

          {areaPath && <path d={areaPath} fill="url(#gpaAreaFill)" />}

          {gpaxPoints.length > 1 && (
            <path d={gpaxPath} fill="none" stroke="#A1AAB9" strokeWidth={1.5} strokeDasharray="4 4" />
          )}

          {gpaPoints.length > 1 && (
            <path d={gpaPath} fill="none" stroke="#60A5FA" strokeWidth={2.25} strokeLinecap="round" strokeLinejoin="round" />
          )}

          {gpaPoints.map((p, idx) => {
            const pointSummary = isTh
              ? `เทอม ${p.label}: GPA รายเทอม ${formatGpa(p.val)}, GPAX สะสม ${formatGpa(gpaxPoints[idx].val)}`
              : `Term ${p.label}: Term GPA ${formatGpa(p.val)}, Cumulative GPAX ${formatGpa(gpaxPoints[idx].val)}`;
            return (
              <g
                key={p.label}
                tabIndex={blur ? undefined : 0}
                role="group"
                aria-label={pointSummary}
                className="focus:outline-none"
              >
                <title>{pointSummary}</title>
                <circle cx={p.x} cy={p.y} r={14} fill="transparent" />
                <circle cx={gpaxPoints[idx].x} cy={gpaxPoints[idx].y} r={3.5} fill="#A1AAB9" stroke="#171B24" strokeWidth={1.5} />
                <circle cx={p.x} cy={p.y} r={4.5} fill="#60A5FA" stroke="#171B24" strokeWidth={1.5} />
                <text
                  x={p.x}
                  y={Math.max(14, p.y - 10)}
                  textAnchor="middle"
                  fontSize="11"
                  fontWeight="500"
                  fontFamily="'IBM Plex Mono', monospace"
                  fill="#F3F5F8"
                >
                  {formatGpa(p.val)}
                </text>
                <text
                  x={p.x}
                  y={height - 10}
                  textAnchor="middle"
                  fontSize="11"
                  fontFamily="'IBM Plex Mono', monospace"
                  fill="#8E98AA"
                >
                  {p.label}
                </text>
              </g>
            );
          })}
        </svg>
      </div>
    </div>
  );
}
