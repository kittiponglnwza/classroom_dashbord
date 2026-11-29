import { useState, useMemo } from 'react';
import { RotateCw } from 'lucide-react';

const SEGMENT_LABELS = {
  en: {
    year: 'Entry YY',
    faculty: 'Faculty',
    department: 'Dept',
    program: 'Program',
    running: 'Running'
  },
  th: {
    year: 'ปีที่เข้า',
    faculty: 'รหัสคณะ',
    department: 'ภาควิชา',
    program: 'หลักสูตร',
    running: 'เลขลำดับ'
  }
};

function formatOfficialKmutnbId(raw) {
  const clean = String(raw || '').replace(/[\s-]/g, '').trim();
  if (/^\d{13}$/.test(clean)) {
    return `${clean.slice(0, 2)}-${clean.slice(2, 8)}-${clean.slice(8, 12)}-${clean.slice(12)}`;
  }
  return clean;
}

function buildVerticalBarcodeBars(seedStr) {
  const src = seedStr || '6704062611115';
  const bars = [];
  for (let i = 0; i < 16; i++) {
    const code = src.charCodeAt(i % src.length) + i * 19;
    const height = (code % 3) + 1;
    const gap = ((code >> 2) % 2) + 1.2;
    bars.push({ height, gap });
  }
  return bars;
}

function resolveAcademicRank(gpax) {
  const val = Number(gpax);
  if (!Number.isFinite(val) || val <= 0) {
    return { letter: 'S', sub: 'S-RANK' };
  }
  if (val >= 3.5) return { letter: 'S', sub: `GPAX ${val.toFixed(2)}` };
  if (val >= 3.25) return { letter: 'A', sub: `GPAX ${val.toFixed(2)}` };
  if (val >= 2.75) return { letter: 'B', sub: `GPAX ${val.toFixed(2)}` };
  if (val >= 2.25) return { letter: 'C', sub: `GPAX ${val.toFixed(2)}` };
  return { letter: 'D', sub: `GPAX ${val.toFixed(2)}` };
}

export default function KmutnbStudentCard({
  name = '',
  email = '',
  studentId = '',
  avatarUrl = '',
  decodedKmutnb = null,
  accountCtx = null,
  institution = '',
  major = '',
  gpax = null,
  isLoggedIn = false,
  cachedMode = false,
  lang = 'en'
}) {
  const [failedAvatarUrl, setFailedAvatarUrl] = useState(null);
  const [isFlipped, setIsFlipped] = useState(false);

  const isTh = lang === 'th';
  const langKey = isTh ? 'th' : 'en';
  const displayName = (name || '').trim() || (isTh ? 'นักศึกษา' : 'Student');
  const initial = displayName.charAt(0).toUpperCase();
  const isKmutnbCard = Boolean(decodedKmutnb || accountCtx?.isKmutnb);
  const normalizedId = isKmutnbCard
    ? String(studentId || '').replace(/[\s-]/g, '').trim()
    : String(studentId || '').trim();
  const formattedId = isKmutnbCard ? formatOfficialKmutnbId(normalizedId) : normalizedId;
  const showAvatar = Boolean(avatarUrl) && failedAvatarUrl !== avatarUrl;
  const rank = resolveAcademicRank(gpax);
  const resolvedInstitution = isKmutnbCard
    ? 'มหาวิทยาลัยเทคโนโลยีพระจอมเกล้าพระนครเหนือ'
    : (institution.trim() || accountCtx?.institutionName?.[langKey] || 'Classroom Hub Academic Pass');
  const issuerCode = isKmutnbCard
    ? 'KMUTNB'
    : (accountCtx?.issuerCode || 'CLASSROOM HUB');
  const cardTitle = isKmutnbCard || accountCtx?.accountType === 'university'
    ? "Official Student's License"
    : 'Official Member License';
  const resolvedMajor = major.trim();

  const verticalBars = useMemo(
    () => buildVerticalBarcodeBars(normalizedId || email || displayName),
    [normalizedId, email, displayName]
  );

  const statusDot = isLoggedIn
    ? 'bg-emerald-400'
    : cachedMode
      ? 'bg-amber-400'
      : 'bg-slate-400';

  const statusLabel = isLoggedIn
    ? (isTh ? 'ยืนยันแล้ว' : 'Verified')
    : cachedMode
      ? (isTh ? 'โหมดแคช' : 'Cached')
      : (isTh ? 'ออฟไลน์' : 'Local');

  const deptProgramText = decodedKmutnb?.department
    ? (decodedKmutnb.program
        ? `${decodedKmutnb.department[langKey]} · ${decodedKmutnb.program[langKey]}`
        : decodedKmutnb.department[langKey])
    : decodedKmutnb?.program?.[langKey] || '';

  return (
    <div className="space-y-2.5 select-none">
      {/* Locked Fixed-Height Card Stage (Zero vertical shift when flipping Front <-> Back) */}
      <div className="h-[282px]">
        {!isFlipped ? (
          /* ── FRONT: Hunter's License Style Official Student Card ── */
          <div className="relative h-full rounded-[16px] bg-[#F4F7FC] p-[7px] border border-white/80 shadow-[0_20px_44px_rgba(0,0,0,0.52),inset_0_1px_0_rgba(255,255,255,0.95)] overflow-hidden">
            {/* Inner Dark Carbon Tech Plate */}
            <div className="relative h-full w-full rounded-[10px] bg-[#181B22] text-white overflow-hidden">
              {/* Subtle Blueprint Grid Texture */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 opacity-[0.14]"
                style={{
                  backgroundImage:
                    'linear-gradient(to right, rgba(72,149,239,0.45) 1px, transparent 1px), linear-gradient(to bottom, rgba(72,149,239,0.45) 1px, transparent 1px)',
                  backgroundSize: '18px 18px'
                }}
              />

              {/* Tech Circuit Accent Traces */}
              <svg
                aria-hidden="true"
                viewBox="0 0 420 268"
                fill="none"
                className="pointer-events-none absolute inset-0 w-full h-full opacity-55"
              >
                <path d="M126 14 L150 14 L162 28 L190 28" stroke="#1F6FD5" strokeWidth="1.2" />
                <path d="M118 46 L142 46 L154 60 L178 60" stroke="#1F6FD5" strokeWidth="1" />
                <path d="M242 250 L264 232 L348 232" stroke="#1F6FD5" strokeWidth="1.4" />
                <path d="M268 258 L286 242 L352 242" stroke="#2D8CFF" strokeWidth="1" />
                <circle cx="190" cy="28" r="2" fill="#2D8CFF" />
                <circle cx="178" cy="60" r="1.8" fill="#2D8CFF" />
              </svg>

              {/* Signature White Angled Right-Side Cutout (Hunter's License Silhouette) */}
              <svg
                aria-hidden="true"
                viewBox="0 0 420 268"
                preserveAspectRatio="none"
                className="pointer-events-none absolute inset-0 w-full h-full"
              >
                <polygon points="396,0 420,0 420,268 370,268 370,152 318,96" fill="#F4F7FC" />
                <polygon points="0,192 14,206 14,268 0,268" fill="#F4F7FC" />
              </svg>

              {/* TOP SECTION: Chamfered Portrait (Left) + License Title (Right) */}
              <div className="relative z-10 flex items-start gap-3 px-3 pt-2.5 pr-10">
                {/* Chamfered White Portrait Frame */}
                <div
                  className="w-[86px] h-[106px] sm:w-[92px] sm:h-[112px] bg-[#F4F7FC] p-[2.5px] shrink-0 shadow-[0_6px_16px_rgba(0,0,0,0.45)]"
                  style={{ clipPath: 'polygon(14px 0, 100% 0, 100% 100%, 0 100%, 0 14px)' }}
                >
                  <div
                    className="w-full h-full bg-[#DCE6F5] overflow-hidden flex items-center justify-center relative"
                    style={{ clipPath: 'polygon(12px 0, 100% 0, 100% 100%, 0 100%, 0 12px)' }}
                  >
                    {showAvatar ? (
                      <img
                        src={avatarUrl}
                        alt="Avatar"
                        referrerPolicy="no-referrer"
                        onError={() => setFailedAvatarUrl(avatarUrl)}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <div className="w-full h-full flex flex-col items-center justify-end bg-[#E8EEF8] pt-3">
                        <span className="text-2xl font-bold text-[#142033] leading-none mb-1.5">
                          {initial}
                        </span>
                        <div className="w-14 h-8 rounded-t-full bg-[#1C2536]" />
                      </div>
                    )}
                  </div>
                </div>

                {/* Title + University + Triple Chevrons */}
                <div className="flex-1 min-w-0 pt-1 space-y-1">
                  <div className="text-[13px] sm:text-[14.5px] font-bold tracking-[-0.01em] text-white leading-tight truncate">
                    {cardTitle}
                  </div>
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span className="text-[10.5px] sm:text-[11px] font-medium text-[#DDE6F5] truncate">
                      {resolvedInstitution}
                    </span>
                    <span
                      aria-hidden="true"
                      className="text-[11px] font-bold tracking-[-0.14em] text-[#1D74E8] shrink-0"
                    >
                      &gt;&gt;&gt;
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5 pt-0.5">
                    <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-black/45 border border-white/10 text-[9px] font-medium text-[#C5D1E3]">
                      <span className={`w-1.5 h-1.5 rounded-full ${statusDot}`} />
                      <span>{statusLabel}</span>
                    </span>
                    {decodedKmutnb?.yearLevel && (
                      <span className="px-1.5 py-0.5 rounded bg-[#0B5CC8]/30 border border-[#3B8BF5]/40 text-[9px] font-mono font-semibold tabular-nums text-[#A9CEFF]">
                        {isTh ? `ปี ${decodedKmutnb.yearLevel}` : `YR ${decodedKmutnb.yearLevel}`}
                      </span>
                    )}
                  </div>
                </div>
              </div>

              {/* MID SECTION: Cobalt Blue Name Banner + Signature S-RANK Emblem */}
              <div className="relative z-20 -mt-[42px] ml-[98px] sm:ml-[104px] mr-0 flex items-center">
                {/* Cobalt Blue Horizontal Name Strip */}
                <div className="flex-1 min-w-0 bg-[#0B5CC8] py-1.5 pl-3 pr-14 shadow-[0_4px_14px_rgba(0,0,0,0.35)] border-y border-[#4F98FF]/45">
                  <h2 className="text-[13px] sm:text-[14px] font-bold text-white leading-tight truncate">
                    {displayName}
                  </h2>
                  <div className="text-[8.5px] font-semibold tracking-[0.22em] text-[#08244E] uppercase truncate mt-0.5">
                    CLASSROOM HUB · {issuerCode}
                  </div>
                </div>

                {/* Right-Side Hunter RANK Badge (S / A / B / C / D) */}
                <div
                  data-testid="student-card-rank"
                  className="absolute right-[4px] -top-[16px] flex flex-col items-center pointer-events-none"
                >
                  <div className="relative flex items-center">
                    {/* Sharp White Left Chevron Pointer */}
                    <svg
                      aria-hidden="true"
                      viewBox="0 0 26 44"
                      className="w-[18px] h-[34px] -mr-1.5 drop-shadow-[0_0_5px_rgba(255,255,255,0.65)]"
                      fill="none"
                    >
                      <polyline
                        points="23,4 4,22 23,40"
                        stroke="#FFFFFF"
                        strokeWidth="3.2"
                        strokeLinecap="square"
                        strokeLinejoin="miter"
                      />
                    </svg>

                    {/* Bold Outlined Cobalt Rank Letter */}
                    <div className="flex flex-col items-center leading-none">
                      <svg
                        viewBox="0 0 46 48"
                        className="w-[42px] h-[44px] sm:w-[46px] sm:h-[48px] overflow-visible"
                        aria-label={`Rank ${rank.letter}`}
                      >
                        <text
                          x="23"
                          y="39"
                          textAnchor="middle"
                          fontFamily="system-ui, -apple-system, sans-serif"
                          fontWeight="900"
                          fontSize="44"
                          fill="#0B5CC8"
                          stroke="#FFFFFF"
                          strokeWidth="4.5"
                          paintOrder="stroke fill"
                        >
                          {rank.letter}
                        </text>
                      </svg>
                      <span
                        className="-mt-1.5 px-1.5 py-[1px] rounded-[3px] bg-[#0B5CC8] text-[8.5px] font-extrabold tracking-[0.14em] text-white border border-white/80 leading-tight"
                      >
                        RANK
                      </span>
                    </div>
                  </div>
                  <span className="mt-1 text-[8px] font-mono font-bold tabular-nums text-[#141922] tracking-tight whitespace-nowrap">
                    {rank.sub}
                  </span>
                </div>
              </div>

              {/* LOWER SECTION: Gold EMV Smart Chip + Structured KMUTNB Details */}
              <div className="relative z-10 px-3 pt-2.5 pr-[58px] flex items-start gap-3">
                {/* Brushed Metallic Gold EMV Smart Chip */}
                <div
                  aria-hidden="true"
                  className="w-[40px] h-[30px] mt-0.5 rounded-[5px] bg-[#BFA476] border border-[#8A724B] relative overflow-hidden shadow-[inset_0_1px_0_rgba(255,255,255,0.5)] shrink-0"
                >
                  <div className="absolute inset-y-0 left-[31%] w-px bg-[#7B633E]/70" />
                  <div className="absolute inset-y-0 right-[31%] w-px bg-[#7B633E]/70" />
                  <div className="absolute inset-x-0 top-[34%] h-px bg-[#7B633E]/70" />
                  <div className="absolute inset-x-0 bottom-[34%] h-px bg-[#7B633E]/70" />
                  <div className="absolute inset-[7px] rounded-[2px] border border-[#7B633E]/65 bg-[#CBB285]/45" />
                </div>

                {/* Spec Grid (ID + Faculty + Dept/Campus) */}
                <div className="flex-1 min-w-0 space-y-1 text-[10.5px] leading-snug">
                  <div className="flex items-baseline gap-2 min-w-0">
                    <span className="text-[#8E9BB0] font-medium shrink-0 text-[9.5px]">
                      {isTh ? 'รหัส นศ.' : 'ID No.'}
                    </span>
                    <span className="font-mono font-semibold tabular-nums tracking-[0.03em] text-white truncate">
                      {formattedId || (isTh ? 'ยังไม่ระบุรหัสนักศึกษา' : 'ID NOT SET')}
                    </span>
                  </div>

                  {decodedKmutnb ? (
                    <div data-testid="kmutnb-profile-breakdown" className="space-y-0.5">
                      <div className="flex items-baseline gap-2 min-w-0">
                        <span className="text-[#8E9BB0] font-medium shrink-0 text-[9.5px]">
                          {isTh ? 'สังกัด' : 'Faculty'}
                        </span>
                        <span className="font-medium text-[#E5ECF7] truncate">
                          {decodedKmutnb.faculty[langKey]}
                        </span>
                      </div>
                      <div className="flex items-baseline gap-2 min-w-0">
                        <span className="text-[#8E9BB0] font-medium shrink-0 text-[9.5px]">
                          {isTh ? 'สาขา' : 'Class'}
                        </span>
                        <div className="text-[#B6C2D4] text-[10px] flex items-center gap-1 min-w-0">
                          {deptProgramText && <span className="truncate">{deptProgramText}</span>}
                          {deptProgramText && <span aria-hidden="true" className="shrink-0">·</span>}
                          <span className="shrink-0">{decodedKmutnb.campusLabel[langKey]}</span>
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-0.5">
                      {resolvedMajor && (
                        <div className="flex items-baseline gap-2 min-w-0">
                          <span className="text-[#8E9BB0] font-medium shrink-0 text-[9.5px]">
                            {isTh ? 'สาขา' : 'Major'}
                          </span>
                          <span className="font-medium text-[#E5ECF7] truncate">
                            {resolvedMajor}
                          </span>
                        </div>
                      )}
                      <div className="text-[10px] text-[#9AA6BA] truncate">
                        {email || (isTh ? 'เชื่อมต่อ Google เพื่อซิงก์ข้อมูลเรียน' : 'Connect Google Classroom to sync')}
                      </div>
                    </div>
                  )}
                </div>
              </div>

              {/* BOTTOM ISSUER STRIP (Black Left Pill + Crisp White Email Bar) */}
              <div className="absolute bottom-[8px] left-[18px] right-[48px] z-10 flex items-stretch h-[20px] rounded-[3px] overflow-hidden border border-white/15">
                <div className="bg-[#0B0D12] px-2 flex items-center gap-1.5 text-[9px] font-semibold text-white shrink-0">
                  <span className="text-[#7E8EA6]">{isTh ? 'ออกโดย' : 'ISSUER'}</span>
                  <span>{issuerCode}</span>
                </div>
                <div className="flex-1 min-w-0 bg-[#F4F7FC] px-2 flex items-center">
                  <span className="text-[9px] font-mono tabular-nums text-[#2A3242] truncate">
                    {email || (isKmutnbCard ? 'ICIT · CLASSROOM HUB' : 'GOOGLE CLASSROOM SYNC')}
                  </span>
                </div>
              </div>

              {/* VERTICAL BARCODE STRIP (Bottom-Right White Column, Exact Hunter's License Detail) */}
              <svg
                aria-hidden="true"
                viewBox="0 0 24 88"
                className="pointer-events-none absolute right-[8px] bottom-[8px] w-[20px] h-[72px] text-[#14171F] z-20"
                fill="currentColor"
              >
                {(() => {
                  let y = 0;
                  return verticalBars.map((b, idx) => {
                    const rectY = y;
                    y += b.height + b.gap;
                    if (rectY + b.height > 88) return null;
                    return <rect key={idx} x="2" y={rectY} width="20" height={b.height} rx="0.4" />;
                  });
                })()}
              </svg>
            </div>
          </div>
        ) : (
          /* ── BACK: Hunter Tech Magnetic Stripe + 13-Digit ID Structure Decoder (Identical 282px Height) ── */
          <div className="relative h-full rounded-[16px] bg-[#F4F7FC] p-[7px] border border-white/80 shadow-[0_20px_44px_rgba(0,0,0,0.52),inset_0_1px_0_rgba(255,255,255,0.95)] overflow-hidden">
            <div className="relative h-full w-full rounded-[10px] bg-[#181B22] text-white overflow-hidden flex flex-col justify-between pb-3">
              <div>
                {/* Magnetic Stripe + Cobalt Accent Line */}
                <div className="h-9 w-full bg-[#090B0F] mt-3 border-y border-[#0B5CC8]/55" />

                <div className="px-3.5 pt-3 space-y-3">
                  {/* Account Strip */}
                  <div className="flex items-center justify-between gap-2 bg-[#101319] border border-white/10 rounded-md px-3 py-1.5">
                    <span className="text-[11px] font-mono text-[#D5DFEE] truncate">
                      {email || (isKmutnbCard ? 'sXXXXXXXXXXXXX@email.kmutnb.ac.th' : 'student@university.edu')}
                    </span>
                    <span className="text-[10px] font-mono font-semibold text-[#4B96FF] shrink-0">
                      {isKmutnbCard ? 'ICIT SSO' : 'GOOGLE OAUTH'}
                    </span>
                  </div>

                  {/* 13-Digit Segment Breakdown (KMUTNB) or Member Credentials (External) */}
                  {decodedKmutnb ? (
                    <div data-testid="kmutnb-profile-breakdown" className="space-y-2 pt-0.5">
                      <div className="text-[10px] font-semibold text-[#94A3B8]">
                        {isTh ? 'โครงสร้างรหัสนักศึกษา 13 หลัก มจพ.' : 'KMUTNB 13-digit ID structure'}
                      </div>
                      <div className="grid grid-cols-5 gap-1.5">
                        {decodedKmutnb.segments.map((seg) => (
                          <div
                            key={seg.key}
                            className="rounded-md bg-[#11151E] border border-[#2C3648] px-1.5 py-2 text-center"
                          >
                            <div className="text-xs font-mono font-semibold tabular-nums text-white">
                              {seg.value}
                            </div>
                            <div className="text-[9px] text-[#8E9BB0] mt-0.5 truncate">
                              {SEGMENT_LABELS[langKey][seg.key]}
                            </div>
                          </div>
                        ))}
                      </div>
                      <div className="text-[10px] text-[#9AA6BA] flex items-center justify-between gap-2 pt-0.5">
                        <span className="truncate">{decodedKmutnb.faculty[langKey]}</span>
                        <span className="font-medium text-white shrink-0">{decodedKmutnb.campusLabel[langKey]}</span>
                      </div>
                    </div>
                  ) : isKmutnbCard ? (
                    <p className="text-xs text-[#9AA6BA] py-4">
                      {isTh
                        ? 'กรอกรหัสนักศึกษา 13 หลักด้านขวาเพื่อถอดรหัสคณะ ภาควิชา และชั้นปีอัตโนมัติ'
                        : 'Enter your 13-digit KMUTNB Student ID on the right to decode faculty and year'}
                    </p>
                  ) : (
                    <div className="space-y-2 pt-1 text-[11px]">
                      <div className="flex items-center justify-between gap-2 rounded-md bg-[#11151E] border border-[#2C3648] px-3 py-2">
                        <span className="text-[#8E9BB0] shrink-0">{isTh ? 'สถาบัน' : 'Institution'}</span>
                        <span className="font-medium text-white truncate">{resolvedInstitution}</span>
                      </div>
                      <div className="flex items-center justify-between gap-2 rounded-md bg-[#11151E] border border-[#2C3648] px-3 py-2">
                        <span className="text-[#8E9BB0] shrink-0">{isTh ? 'สาขาวิชา' : 'Major'}</span>
                        <span className="font-medium text-white truncate">
                          {resolvedMajor || (isTh ? 'ยังไม่ได้ระบุ' : 'Not specified')}
                        </span>
                      </div>
                    </div>
                  )}
                </div>
              </div>

              <div className="mx-3.5 pt-2 border-t border-white/10 flex items-center justify-between text-[9px] text-[#8E9BB0]">
                <span>
                  {isKmutnbCard
                    ? (isTh
                        ? 'ใช้ยืนยันตัวตนตารางเรียนและค้นหาผังที่นั่งสอบ'
                        : 'Used for timetable & exam seating lookup')
                    : (isTh
                        ? 'ซิงก์ข้อมูลเรียน ตารางสอน โน้ต และวันสอบบน Google Drive'
                        : 'Syncs coursework, schedule, notes & exams via Google Drive')}
                </span>
                <span className="font-mono text-[#4B96FF]">
                  {isKmutnbCard ? 'REG · SCIBASE' : 'CLASSROOM HUB'}
                </span>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Quiet Flip Card Button (Fixed position, zero shift) */}
      <div className="flex items-center justify-between px-1 h-5">
        <span className="text-[11px] text-[var(--text-muted)] truncate">
          {isFlipped
            ? (isKmutnbCard
                ? (isTh ? 'ด้านหลังบัตร (โครงสร้างรหัส 13 หลัก)' : 'Card back (13-digit breakdown)')
                : (isTh ? 'ด้านหลังบัตร (ข้อมูลสถาบัน)' : 'Card back (member credentials)'))
            : (isKmutnbCard
                ? (isTh ? 'บัตรประจำตัวนักศึกษา มจพ. (Hunter Edition)' : 'KMUTNB student license preview')
                : (isTh ? 'บัตรประจำตัวสมาชิก (Hunter Edition)' : 'Student license preview'))}
        </span>

        <button
          type="button"
          data-testid="flip-student-card-btn"
          onClick={() => setIsFlipped((prev) => !prev)}
          className="inline-flex items-center justify-end gap-1.5 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-heading)] transition-colors cursor-pointer shrink-0 min-w-[116px]"
        >
          <RotateCw size={12} strokeWidth={1.6} />
          <span>{isFlipped ? (isTh ? 'พลิกกลับด้านหน้า' : 'Show front') : (isTh ? 'พลิกดูหลังบัตร' : 'Flip card')}</span>
        </button>
      </div>
    </div>
  );
}
