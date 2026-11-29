/**
 * Adaptive Account Mode resolver (KMUTNB vs External University vs Personal Gmail).
 * Single source of truth for gating KMUTNB-specific integrations (SciBase exam lookup,
 * KMUTNB Reg import, Chrome extension bridge, Academic & GPA page, and 13-digit ID decoder)
 * while presenting a clean, tailored workspace for students from other institutions or personal accounts.
 */

export type AccountType = 'kmutnb' | 'university' | 'personal';

export interface LocalizedLabel {
  th: string;
  en: string;
}

export interface AccountFeatureFlags {
  kmutnbIdDecoder: boolean;
  scibaseExamLookup: boolean;
  regImport: boolean;
  regExtension: boolean;
  academicGpa: boolean;
}

export interface AccountContext {
  accountType: AccountType;
  isKmutnb: boolean;
  domain: string;
  issuerCode: string;
  institutionName: LocalizedLabel;
  workspaceLabel: LocalizedLabel;
  features: AccountFeatureFlags;
}

export interface AccountProfileHint {
  email?: string;
  institution?: string;
}

interface KnownUniversity {
  match: string[];
  accountType: Exclude<AccountType, 'personal'>;
  issuerCode: string;
  name: LocalizedLabel;
  workspaceLabel: LocalizedLabel;
}

const KNOWN_UNIVERSITIES: KnownUniversity[] = [
  {
    match: ['kmutnb.ac.th'],
    accountType: 'kmutnb',
    issuerCode: 'KMUTNB',
    name: {
      th: 'มหาวิทยาลัยเทคโนโลยีพระจอมเกล้าพระนครเหนือ',
      en: "King Mongkut's University of Technology North Bangkok",
    },
    workspaceLabel: {
      th: 'ระบบจัดการการเรียน มจพ.',
      en: 'KMUTNB Workspace',
    },
  },
  {
    match: ['kmitl.ac.th'],
    accountType: 'university',
    issuerCode: 'KMITL',
    name: {
      th: 'สถาบันเทคโนโลยีพระจอมเกล้าเจ้าคุณทหารลาดกระบัง',
      en: "King Mongkut's Institute of Technology Ladkrabang",
    },
    workspaceLabel: {
      th: 'พื้นที่จัดการการเรียน สจล.',
      en: 'KMITL Workspace',
    },
  },
  {
    match: ['kmutt.ac.th'],
    accountType: 'university',
    issuerCode: 'KMUTT',
    name: {
      th: 'มหาวิทยาลัยเทคโนโลยีพระจอมเกล้าธนบุรี',
      en: "King Mongkut's University of Technology Thonburi",
    },
    workspaceLabel: {
      th: 'พื้นที่จัดการการเรียน มจธ.',
      en: 'KMUTT Workspace',
    },
  },
  {
    match: ['chula.ac.th'],
    accountType: 'university',
    issuerCode: 'CHULA',
    name: {
      th: 'จุฬาลงกรณ์มหาวิทยาลัย',
      en: 'Chulalongkorn University',
    },
    workspaceLabel: {
      th: 'พื้นที่จัดการการเรียน จุฬาฯ',
      en: 'CHULA Workspace',
    },
  },
  {
    match: ['ku.th', 'ku.ac.th'],
    accountType: 'university',
    issuerCode: 'KU',
    name: {
      th: 'มหาวิทยาลัยเกษตรศาสตร์',
      en: 'Kasetsart University',
    },
    workspaceLabel: {
      th: 'พื้นที่จัดการการเรียน มก.',
      en: 'KU Workspace',
    },
  },
  {
    match: ['mahidol.edu', 'mahidol.ac.th'],
    accountType: 'university',
    issuerCode: 'MAHIDOL',
    name: {
      th: 'มหาวิทยาลัยมหิดล',
      en: 'Mahidol University',
    },
    workspaceLabel: {
      th: 'พื้นที่จัดการการเรียน มหิดล',
      en: 'MAHIDOL Workspace',
    },
  },
  {
    match: ['tu.ac.th'],
    accountType: 'university',
    issuerCode: 'TU',
    name: {
      th: 'มหาวิทยาลัยธรรมศาสตร์',
      en: 'Thammasat University',
    },
    workspaceLabel: {
      th: 'พื้นที่จัดการการเรียน มธ.',
      en: 'TU Workspace',
    },
  },
  {
    match: ['cmu.ac.th'],
    accountType: 'university',
    issuerCode: 'CMU',
    name: {
      th: 'มหาวิทยาลัยเชียงใหม่',
      en: 'Chiang Mai University',
    },
    workspaceLabel: {
      th: 'พื้นที่จัดการการเรียน มช.',
      en: 'CMU Workspace',
    },
  },
  {
    match: ['kku.ac.th'],
    accountType: 'university',
    issuerCode: 'KKU',
    name: {
      th: 'มหาวิทยาลัยขอนแก่น',
      en: 'Khon Kaen University',
    },
    workspaceLabel: {
      th: 'พื้นที่จัดการการเรียน มข.',
      en: 'KKU Workspace',
    },
  },
  {
    match: ['psu.ac.th'],
    accountType: 'university',
    issuerCode: 'PSU',
    name: {
      th: 'มหาวิทยาลัยสงขลานครินทร์',
      en: 'Prince of Songkla University',
    },
    workspaceLabel: {
      th: 'พื้นที่จัดการการเรียน มอ.',
      en: 'PSU Workspace',
    },
  },
  {
    match: ['swu.ac.th'],
    accountType: 'university',
    issuerCode: 'SWU',
    name: {
      th: 'มหาวิทยาลัยศรีนครินทรวิโรฒ',
      en: 'Srinakharinwirot University',
    },
    workspaceLabel: {
      th: 'พื้นที่จัดการการเรียน มศว',
      en: 'SWU Workspace',
    },
  },
  {
    match: ['buu.ac.th'],
    accountType: 'university',
    issuerCode: 'BUU',
    name: {
      th: 'มหาวิทยาลัยบูรพา',
      en: 'Burapha University',
    },
    workspaceLabel: {
      th: 'พื้นที่จัดการการเรียน มบ.',
      en: 'BUU Workspace',
    },
  },
  {
    match: ['su.ac.th'],
    accountType: 'university',
    issuerCode: 'SU',
    name: {
      th: 'มหาวิทยาลัยศิลปากร',
      en: 'Silpakorn University',
    },
    workspaceLabel: {
      th: 'พื้นที่จัดการการเรียน มศก.',
      en: 'SU Workspace',
    },
  },
  {
    match: ['rmutt.ac.th'],
    accountType: 'university',
    issuerCode: 'RMUTT',
    name: {
      th: 'มหาวิทยาลัยเทคโนโลยีราชมงคลธัญบุรี',
      en: 'Rajamangala University of Technology Thanyaburi',
    },
    workspaceLabel: {
      th: 'พื้นที่จัดการการเรียน มทร.ธัญบุรี',
      en: 'RMUTT Workspace',
    },
  },
];

export function extractEmailDomain(email: string = ''): string {
  const clean = String(email || '').trim().toLowerCase();
  const atIdx = clean.lastIndexOf('@');
  if (atIdx <= 0 || atIdx === clean.length - 1) return '';
  return clean.slice(atIdx + 1);
}

function matchesDomainSuffix(domain: string, rootDomain: string): boolean {
  if (!domain || !rootDomain) return false;
  return domain === rootDomain || domain.endsWith(`.${rootDomain}`);
}

/**
 * Strictly checks whether an email belongs to KMUTNB (`@kmutnb.ac.th` or `@*.kmutnb.ac.th`).
 * Rejects spoofed domains such as `evil-kmutnb.ac.th` or `kmutnb.ac.th.attacker.com`.
 */
export function isKmutnbEmail(email: string = ''): boolean {
  const domain = extractEmailDomain(email);
  return matchesDomainSuffix(domain, 'kmutnb.ac.th');
}

function deriveGenericAcademicIssuer(domain: string): string | null {
  if (!domain) return null;
  const acMatch = domain.match(/(?:^|\.)([a-z0-9-]+)\.ac\.[a-z]{2,}$/i);
  if (acMatch) {
    return acMatch[1].toUpperCase();
  }
  const eduMatch = domain.match(/(?:^|\.)([a-z0-9-]+)\.edu(?:\.[a-z]{2,})?$/i);
  if (eduMatch) {
    return eduMatch[1].toUpperCase();
  }
  return null;
}

/**
 * Resolves the full account mode, branding labels, and feature flags for an email + optional profile.
 */
export function resolveAccountContext(
  email: string = '',
  profile: AccountProfileHint | null = null
): AccountContext {
  const domain = extractEmailDomain(email || profile?.email || '');
  const customInstitution = String(profile?.institution || '').trim();

  const known = KNOWN_UNIVERSITIES.find((uni) =>
    uni.match.some((root) => matchesDomainSuffix(domain, root))
  );

  if (known) {
    const isKmutnb = known.accountType === 'kmutnb';
    const institutionName: LocalizedLabel = customInstitution && !isKmutnb
      ? { th: customInstitution, en: customInstitution }
      : known.name;

    return {
      accountType: known.accountType,
      isKmutnb,
      domain,
      issuerCode: known.issuerCode,
      institutionName,
      workspaceLabel: known.workspaceLabel,
      features: {
        kmutnbIdDecoder: isKmutnb,
        scibaseExamLookup: isKmutnb,
        regImport: isKmutnb,
        regExtension: isKmutnb,
        academicGpa: isKmutnb,
      },
    };
  }

  const genericIssuer = deriveGenericAcademicIssuer(domain);
  if (genericIssuer) {
    const fallbackName = customInstitution || `${genericIssuer} Academic`;
    return {
      accountType: 'university',
      isKmutnb: false,
      domain,
      issuerCode: genericIssuer,
      institutionName: { th: fallbackName, en: fallbackName },
      workspaceLabel: {
        th: `พื้นที่จัดการการเรียน ${genericIssuer}`,
        en: `${genericIssuer} Workspace`,
      },
      features: {
        kmutnbIdDecoder: false,
        scibaseExamLookup: false,
        regImport: false,
        regExtension: false,
        academicGpa: false,
      },
    };
  }

  return {
    accountType: 'personal',
    isKmutnb: false,
    domain,
    issuerCode: 'CLASSROOM HUB',
    institutionName: {
      th: customInstitution || 'Classroom Hub',
      en: customInstitution || 'Classroom Hub',
    },
    workspaceLabel: {
      th: 'พื้นที่จัดการการเรียน',
      en: 'Student Workspace',
    },
    features: {
      kmutnbIdDecoder: false,
      scibaseExamLookup: false,
      regImport: false,
      regExtension: false,
      academicGpa: false,
    },
  };
}
