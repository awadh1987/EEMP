import JSZip from 'jszip';
import type {
  BrandLogoMarkStyle,
  ClientInvoiceRecord,
  PortalClientAccount,
  TenantBrandIdentity,
} from '../types/enterpriseStudio';
import { buildBrandBoardZipAssets, type BrandBoardThemeId } from './brandBoardExport';

export type { BrandLogoMarkStyle };

/**
 * Strips parenthetical/bracketed qualifiers such as "(Events YE)" or "[KSA]"
 * so primary wordmarks and monograms reflect the clean brand name.
 */
export function cleanBrandWordmark(raw: string | undefined | null): string {
  const base = String(raw ?? '')
    .replace(/\s*\([^)]*\)\s*/g, ' ')
    .replace(/\s*\[[^\]]*\]\s*/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return base || String(raw ?? '').trim();
}

/**
 * Derives a crisp 2-letter monogram from the cleaned brand name.
 * Handles CamelCase compound names (e.g. "EventLedger (Events YE)" -> "EL")
 * as well as multi-word Latin and Arabic brand names.
 */
export function deriveSmartMonogram(nameEn?: string, nameAr?: string): string {
  const cleanedEn = cleanBrandWordmark(nameEn);
  const cleanedAr = cleanBrandWordmark(nameAr);
  const primary = cleanedEn || cleanedAr || 'BR';

  // Split CamelCase boundaries first (e.g. EventLedger -> Event Ledger)
  const splitCamel = primary.replace(/([a-z0-9])([A-Z])/g, '$1 $2');
  const latinTokens = splitCamel
    .replace(/[^A-Za-z0-9\s]/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean);

  if (latinTokens.length >= 2) {
    return `${latinTokens[0][0]}${latinTokens[1][0]}`.toUpperCase();
  }
  if (latinTokens.length === 1) {
    return latinTokens[0].slice(0, 2).toUpperCase();
  }

  // Arabic or non-Latin fallback
  const words = primary.split(/\s+/).filter(Boolean);
  if (words.length >= 2) {
    return `${words[0][0]}${words[1][0]}`;
  }
  return primary.replace(/\s+/g, '').slice(0, 2) || 'BR';
}

function escHtml(raw: string): string {
  return String(raw ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function safeHexColor(hex: string | undefined, fallback: string): string {
  if (typeof hex === 'string' && /^#[0-9A-Fa-f]{6}$/.test(hex.trim())) {
    return hex.trim();
  }
  return fallback;
}

/**
 * RTL/Bidi Fix #1: Balanced Parentheses Around LTR Codes in RTL Text.
 */
export function formatRtlBalancedCodes(raw: string | number | null | undefined): string {
  const text = String(raw ?? '');
  const parts: string[] = [];
  const re = /\(([A-Za-z0-9×x+\-._/:,\s]{1,48})\)/g;
  let last = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text)) !== null) {
    if (m.index > last) parts.push(escHtml(text.slice(last, m.index)));
    if (/[A-Za-z0-9]/.test(m[1])) {
      parts.push(`<bdi dir="ltr">${escHtml(m[0])}</bdi>`);
    } else {
      parts.push(escHtml(m[0]));
    }
    last = m.index + m[0].length;
  }
  if (last < text.length) parts.push(escHtml(text.slice(last)));
  return parts.join('');
}

/**
 * RTL/Bidi Fix #2: Non-Splitting Bilingual Pill Badges.
 */
export function renderBilingualPill(labelAr: string, labelEn: string): string {
  return `<bdi dir="rtl">${escHtml(labelAr)}</bdi> &nbsp;•&nbsp; <bdi dir="ltr">${escHtml(labelEn)}</bdi>`;
}

/**
 * RTL/Bidi Fix #3: Proper RTL Label-Before-Value Timestamp & Code Order.
 */
export function formatRtlLabelValue(labelAr: string, value: string | number | null | undefined): string {
  return `<span dir="rtl">${escHtml(labelAr)}: <bdi dir="ltr">${escHtml(String(value ?? ''))}</bdi></span>`;
}

function humanizeStatusPillHtml(rawStatus: string | undefined): string {
  const key = String(rawStatus || 'DRAFT').trim().toUpperCase();
  const map: Record<string, { ar: string; en: string }> = {
    PAID: { ar: 'مدفوعة', en: 'Paid' },
    SENT: { ar: 'مرسلة', en: 'Sent' },
    DRAFT: { ar: 'مسودة', en: 'Draft' },
    OVERDUE: { ar: 'متأخرة السداد', en: 'Overdue' },
    PENDING: { ar: 'قيد الانتظار', en: 'Pending' },
    POSTED: { ar: 'معتمد ومرحل', en: 'Posted' },
    ACTIVE: { ar: 'نشط', en: 'Active' },
    CLEAR: { ar: 'خالص', en: 'Clear' },
    CANCELLED: { ar: 'ملغاة', en: 'Cancelled' },
  };
  const found = map[key];
  return found ? renderBilingualPill(found.ar, found.en) : `<bdi dir="ltr">${escHtml(key)}</bdi>`;
}

function safeBrandLogoImgHtml(logoUrl?: string | null, alt = 'Logo'): string | null {
  const clean = String(logoUrl || '').trim();
  if (!clean) return null;
  if (/^data:image\/(?:png|jpeg|jpg|webp|svg\+xml);base64,/i.test(clean) || clean.startsWith('/')) {
    return `<img src="${escHtml(clean)}" alt="${escHtml(alt)}" style="display:block;max-width:74px;max-height:54px;width:auto;height:auto;object-fit:contain;background:transparent;border:none;" />`;
  }
  return null;
}

export function getBrandPaletteColors(brand: TenantBrandIdentity) {
  const byRole = (role: string, fallback: string) => {
    const found = brand.palette.find((p) => p.role === role);
    return safeHexColor(found?.hex, fallback);
  };
  return {
    primary: byRole('primary', '#0F766E'),
    secondary: byRole('secondary', '#134E4A'),
    accent: byRole('accent', '#D97706'),
    surfaceLight: byRole('surfaceLight', '#F8FAFC'),
    surfaceDark: byRole('surfaceDark', '#0F172A'),
    neutralMuted: byRole('neutralMuted', '#475569'),
  };
}

export function buildVectorMarkInnerSvg(
  style: BrandLogoMarkStyle,
  monogram: string,
  colors: ReturnType<typeof getBrandPaletteColors>,
  industryHint = ''
): string {
  const safeMono = escHtml((monogram || 'BR').slice(0, 3));
  const hint = industryHint.toLowerCase();

  if (style === 'emblem') {
    // Chamfered octagonal double-ring crest with cardinal accent diamonds & crisp monogram
    return `
    <polygon points="36,12 84,12 108,36 108,84 84,108 36,108 12,84 12,36" fill="none" stroke="#FFFFFF" stroke-opacity="0.88" stroke-width="2.6"/>
    <polygon points="40,19 80,19 101,40 101,80 80,101 40,101 19,80 19,40" fill="none" stroke="#FFFFFF" stroke-opacity="0.32" stroke-width="1.2" stroke-dasharray="3 3"/>
    <polygon points="60,8 64,12 60,16 56,12" fill="${colors.accent}"/>
    <polygon points="60,104 64,108 60,112 56,108" fill="${colors.accent}"/>
    <polygon points="8,60 12,56 16,60 12,64" fill="${colors.accent}"/>
    <polygon points="104,60 108,56 112,60 108,64" fill="${colors.accent}"/>
    <text x="60" y="69" text-anchor="middle" font-family="Georgia, 'Plus Jakarta Sans', serif" font-size="34" font-weight="700" letter-spacing="2" fill="#FFFFFF">${safeMono}</text>
    <line x1="42" y1="81" x2="78" y2="81" stroke="${colors.accent}" stroke-width="2.2" stroke-linecap="round"/>`;
  }

  if (style === 'symbol') {
    // Minimal Abstract Symbol — industry-aware precision vector paths (no dot-in-square)
    if (/(event|ledger|calendar|book|finance|account|ticket|audit|erp|invoice)/.test(hint)) {
      // Interlocking ledger columns + precision calendar header bar & accent bookmark ribbon
      return `
      <rect x="24" y="26" width="72" height="68" rx="10" fill="none" stroke="#FFFFFF" stroke-width="3.2"/>
      <line x1="24" y1="46" x2="96" y2="46" stroke="#FFFFFF" stroke-opacity="0.7" stroke-width="2.4"/>
      <line x1="42" y1="18" x2="42" y2="33" stroke="#FFFFFF" stroke-width="3.6" stroke-linecap="round"/>
      <line x1="78" y1="18" x2="78" y2="33" stroke="#FFFFFF" stroke-width="3.6" stroke-linecap="round"/>
      <path d="M38 61 H66 M38 74 H56" stroke="#FFFFFF" stroke-width="3.4" stroke-linecap="round"/>
      <path d="M72 56 L84 56 L84 84 L78 78 L72 84 Z" fill="${colors.accent}"/>`;
    }
    if (/(tech|ai|cloud|saas|data|soft|digital|cyber|platform|system)/.test(hint)) {
      // Paired geometric prism rings & central precision diamond node
      return `
      <path d="M30 78 L60 24 L90 78" fill="none" stroke="#FFFFFF" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>
      <path d="M40 88 L60 52 L80 88" fill="none" stroke="#FFFFFF" stroke-opacity="0.55" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>
      <polygon points="60,64 70,74 60,84 50,74" fill="${colors.accent}"/>
      <line x1="26" y1="92" x2="94" y2="92" stroke="#FFFFFF" stroke-opacity="0.35" stroke-width="2" stroke-linecap="round"/>`;
    }
    if (/(hotel|hospitality|luxury|estate|arch|build|design|interior|property)/.test(hint)) {
      // Architectural twin-arch portal with accent keystone
      return `
      <path d="M28 94 V54 C28 36 42 24 60 24 C78 24 92 36 92 54 V94" fill="none" stroke="#FFFFFF" stroke-width="3.6" stroke-linecap="round"/>
      <path d="M42 94 V58 C42 47 50 39 60 39 C70 39 78 47 78 58 V94" fill="none" stroke="#FFFFFF" stroke-opacity="0.58" stroke-width="2.6" stroke-linecap="round"/>
      <polygon points="60,16 66,26 60,34 54,26" fill="${colors.accent}"/>
      <line x1="22" y1="94" x2="98" y2="94" stroke="#FFFFFF" stroke-width="3" stroke-linecap="round"/>`;
    }
    // Default: Paired interlocking ribbon pillars with accent bevel
    return `
    <path d="M28 86 L46 28 H64 L46 86 Z" fill="#FFFFFF" fill-opacity="0.94"/>
    <path d="M56 92 L74 34 H92 L74 92 Z" fill="#FFFFFF" fill-opacity="0.45"/>
    <path d="M68 28 H92 L84 48 H60 Z" fill="${colors.accent}"/>`;
  }

  // Default ('architectural'): Architectural / Geometric Monogram with precision corner framing & split diagonal
  return `
  <path d="M16 34 V16 H34 M86 16 H104 V34 M104 86 V104 H86 M34 104 H16 V86" fill="none" stroke="#FFFFFF" stroke-opacity="0.48" stroke-width="2.4" stroke-linecap="square"/>
  <line x1="24" y1="94" x2="96" y2="26" stroke="#FFFFFF" stroke-opacity="0.16" stroke-width="1.5"/>
  <text x="60" y="71" text-anchor="middle" font-family="'Plus Jakarta Sans', 'Helvetica Neue', sans-serif" font-size="42" font-weight="800" letter-spacing="3" fill="#FFFFFF">${safeMono}</text>
  <rect x="40" y="84" width="40" height="4" rx="2" fill="${colors.accent}"/>`;
}

export function buildBrandLogoSvg(
  brand: TenantBrandIdentity,
  variant: 'primary' | 'dark' | 'monochrome' | 'mark' = 'primary',
  styleOverride?: BrandLogoMarkStyle,
  industryHint?: string
): string {
  const c = getBrandPaletteColors(brand);
  const bg = variant === 'dark' ? c.surfaceDark : variant === 'monochrome' ? '#0F172A' : c.primary;
  const markFill = variant === 'dark' ? c.primary : variant === 'monochrome' ? '#0F172A' : c.primary;
  const textCol = variant === 'dark' ? '#FFFFFF' : '#0F172A';
  const subCol = variant === 'dark' ? '#CBD5E1' : '#64748B';
  const cleanEn = cleanBrandWordmark(brand.tenantNameEn);
  const cleanAr = cleanBrandWordmark(brand.tenantNameAr);
  const sameName = cleanEn.toLowerCase() === cleanAr.toLowerCase();
  const smartMono = deriveSmartMonogram(brand.tenantNameEn, brand.tenantNameAr);
  const style: BrandLogoMarkStyle = styleOverride || brand.logoStyle || 'architectural';
  const hint = industryHint || `${brand.archetype?.en || ''} ${brand.tenantNameEn || ''}`;
  const markInner = buildVectorMarkInnerSvg(style, smartMono, c, hint);

  if (variant === 'mark') {
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120" width="240" height="240">
  <rect width="120" height="120" rx="22" fill="${bg}"/>
  <g>${markInner}</g>
</svg>`;
  }

  const subtitle = escHtml((brand.archetype?.en || 'BRAND IDENTITY').toUpperCase().slice(0, 34));

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 480 120" width="480" height="120">
  ${variant === 'dark' ? `<rect width="480" height="120" rx="16" fill="${c.surfaceDark}"/>` : ''}
  <g transform="translate(16, 16) scale(0.733)">
    <rect width="120" height="120" rx="22" fill="${markFill}"/>
    <g>${markInner}</g>
  </g>
  ${
    sameName
      ? `<text x="124" y="60" font-family="'Plus Jakarta Sans', system-ui, sans-serif" font-size="30" font-weight="800" letter-spacing="-0.4" fill="${textCol}">${escHtml(cleanEn)}</text>
  <text x="124" y="84" font-family="'Plus Jakarta Sans', system-ui, sans-serif" font-size="11.5" font-weight="600" letter-spacing="2.2" fill="${subCol}">${subtitle}</text>`
      : `<text x="124" y="56" font-family="'Plus Jakarta Sans', system-ui, sans-serif" font-size="28" font-weight="800" letter-spacing="-0.3" fill="${textCol}">${escHtml(cleanEn)}</text>
  <text x="124" y="86" font-family="'IBM Plex Sans Arabic', system-ui, sans-serif" font-size="18" font-weight="600" fill="${subCol}">${escHtml(cleanAr)}</text>`
  }
</svg>`;
}

function escCssFont(val: string): string {
  return String(val || '').replace(/['"\\;\r\n{}<>]/g, '').trim().slice(0, 64) || 'system-ui';
}

function safeHttpsHref(raw: string): string {
  const s = String(raw || '').trim();
  return /^https?:\/\//i.test(s) ? s : '#';
}

function cleanVCardVal(val: string): string {
  return String(val || '').replace(/[\r\n]+/g, ' ').trim();
}

export function buildBrandDesignTokensCss(brand: TenantBrandIdentity): string {
  const c = getBrandPaletteColors(brand);
  const cleanEn = cleanBrandWordmark(brand.tenantNameEn);
  const cleanAr = cleanBrandWordmark(brand.tenantNameAr);
  const label = cleanEn.toLowerCase() === cleanAr.toLowerCase() ? cleanEn : `${cleanEn} (${cleanAr})`;
  return `/* ${label} — Brand Design Tokens */
/* Generated on ${brand.generatedAt} */

:root {
  --brand-primary: ${c.primary};
  --brand-secondary: ${c.secondary};
  --brand-accent: ${c.accent};
  --brand-surface-light: ${c.surfaceLight};
  --brand-surface-dark: ${c.surfaceDark};
  --brand-neutral-muted: ${c.neutralMuted};

  --brand-font-display-en: '${escCssFont(brand.typography.displayEn)}', system-ui, sans-serif;
  --brand-font-body-en: '${escCssFont(brand.typography.bodyEn)}', system-ui, sans-serif;
  --brand-font-arabic: '${escCssFont(brand.typography.arabicFont)}', system-ui, sans-serif;
  --brand-font-mono: '${escCssFont(brand.typography.monoFont)}', monospace;
}
`;
}

export function buildBrandGuidelinesHtml(
  brand: TenantBrandIdentity,
  styleOverride?: BrandLogoMarkStyle,
  industryHint?: string
): string {
  const c = getBrandPaletteColors(brand);
  const style = styleOverride || brand.logoStyle || 'architectural';
  const cleanEn = cleanBrandWordmark(brand.tenantNameEn);
  const cleanAr = cleanBrandWordmark(brand.tenantNameAr);
  const displayHeading =
    cleanEn.toLowerCase() === cleanAr.toLowerCase() ? escHtml(cleanEn) : `${escHtml(cleanEn)} — ${escHtml(cleanAr)}`;
  const logoSvg = buildBrandLogoSvg(brand, 'primary', style, industryHint);
  const darkLogoSvg = buildBrandLogoSvg(brand, 'dark', style, industryHint);

  const swatchesHtml = brand.palette
    .map(
      (s) => `
      <div class="swatch">
        <div class="swatch-chip" style="background:${safeHexColor(s.hex, '#0F766E')}"></div>
        <div class="swatch-meta">
          <strong>${escHtml(s.nameEn)} · ${escHtml(s.nameAr)}</strong>
          <code>${escHtml(s.hex)}</code>
          <p>${escHtml(s.usageEn)}</p>
          <p dir="rtl">${escHtml(s.usageAr)}</p>
        </div>
      </div>`
    )
    .join('');

  const pillarsHtml = brand.messagingPillars
    .map(
      (p) => `
      <div class="card">
        <h3>${escHtml(p.pillar.en)}</h3>
        <h3 dir="rtl" class="ar">${escHtml(p.pillar.ar)}</h3>
        <p><strong>Headline:</strong> ${escHtml(p.headlineSample.en)}</p>
        <p dir="rtl" class="ar">${escHtml(p.headlineSample.ar)}</p>
        <p class="muted">${escHtml(p.proofPoint.en)} — ${escHtml(p.proofPoint.ar)}</p>
      </div>`
    )
    .join('');

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<title>${escHtml(cleanEn)} — Official Brand Identity Guidelines</title>
<style>
  * { box-sizing: border-box; }
  body { font-family: 'Plus Jakarta Sans', 'IBM Plex Sans Arabic', system-ui, sans-serif; margin: 0; background: #fff; color: #0f172a; line-height: 1.6; }
  .cover { background: ${c.surfaceDark}; color: #fff; padding: 64px 48px; border-bottom: 6px solid ${c.accent}; }
  .cover h1 { font-size: 38px; margin: 16px 0 8px; }
  .cover p { color: #cbd5e1; max-width: 680px; }
  .wrap { max-width: 1020px; margin: 0 auto; padding: 40px 32px; }
  h2 { font-size: 22px; color: ${c.primary}; border-bottom: 1px solid #e2e8f0; padding-bottom: 8px; margin-top: 40px; }
  .grid2 { display: grid; grid-template-columns: repeat(auto-fit, minmax(280px, 1fr)); gap: 20px; }
  .grid3 { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 16px; }
  .card { border: 1px solid #e2e8f0; border-radius: 12px; padding: 20px; background: #fff; }
  .swatch { border: 1px solid #e2e8f0; border-radius: 12px; overflow: hidden; }
  .swatch-chip { height: 76px; }
  .swatch-meta { padding: 12px; font-size: 13px; }
  .swatch-meta code { display: inline-block; margin: 4px 0; font-family: monospace; font-weight: 700; color: ${c.primary}; }
  .ar { font-family: 'IBM Plex Sans Arabic', Tahoma, sans-serif; }
  .muted { color: #64748b; font-size: 13px; }
  .logo-box { border: 1px solid #e2e8f0; border-radius: 12px; padding: 24px; display: flex; align-items: center; justify-content: center; }
  .logo-box.dark { background: ${c.surfaceDark}; }
  @media print { .cover { -webkit-print-color-adjust: exact; print-color-adjust: exact; } }
</style>
</head>
<body>
  <header class="cover">
    <div style="font-size:12px;letter-spacing:.08em;text-transform:uppercase;color:${c.accent};font-weight:700;">Official Brand Guidelines · دليل الهوية البصرية</div>
    <h1>${displayHeading}</h1>
    <p>${escHtml(brand.tagline.en)}</p>
    <p dir="rtl" class="ar">${escHtml(brand.tagline.ar)}</p>
    <div style="margin-top:20px;font-size:13px;color:#94a3b8;">${escHtml(brand.tenantUrl)} · Archetype: ${escHtml(brand.archetype.en)}</div>
  </header>
  <main class="wrap">
    <h2>01. Brand Core · جوهر العلامة</h2>
    <div class="grid2">
      <div class="card">
        <h3>Mission · الرسالة</h3>
        <p>${escHtml(brand.mission.en)}</p>
        <p dir="rtl" class="ar">${escHtml(brand.mission.ar)}</p>
      </div>
      <div class="card">
        <h3>Vision · الرؤية</h3>
        <p>${escHtml(brand.vision.en)}</p>
        <p dir="rtl" class="ar">${escHtml(brand.vision.ar)}</p>
      </div>
    </div>
    <div class="card" style="margin-top:16px;">
      <h3>Brand Story & Elevator Pitch</h3>
      <p>${escHtml(brand.brandStory.en)}</p>
      <p dir="rtl" class="ar">${escHtml(brand.brandStory.ar)}</p>
    </div>

    <h2>02. Logo System · نظام الشعار</h2>
    <div class="grid2">
      <div class="logo-box">${logoSvg}</div>
      <div class="logo-box dark">${darkLogoSvg}</div>
    </div>

    <h2>03. Color System · لوحة الألوان</h2>
    <div class="grid3">${swatchesHtml}</div>

    <h2>04. Typography · الخطوط المعتمدة</h2>
    <div class="card">
      <p><strong>English Display:</strong> ${escHtml(brand.typography.displayEn)} · <strong>Body:</strong> ${escHtml(brand.typography.bodyEn)}</p>
      <p><strong>Arabic Primary:</strong> ${escHtml(brand.typography.arabicFont)} · <strong>Data / Mono:</strong> ${escHtml(brand.typography.monoFont)}</p>
      <p class="muted">${escHtml(brand.typography.rationale.en)} / ${escHtml(brand.typography.rationale.ar)}</p>
    </div>

    <h2>05. Messaging Pillars · ركائز الرسائل</h2>
    <div class="grid3">${pillarsHtml}</div>

    <h2>06. Brand Governance (Do's & Don'ts)</h2>
    <div class="grid2">
      <div class="card">
        <h3 style="color:#15803d;">Do · المسموح</h3>
        <ul>${brand.usageDos.map((d) => `<li>${escHtml(d.en)} — <span class="ar">${escHtml(d.ar)}</span></li>`).join('')}</ul>
      </div>
      <div class="card">
        <h3 style="color:#be123c;">Don't · الممنوع</h3>
        <ul>${brand.usageDonts.map((d) => `<li>${escHtml(d.en)} — <span class="ar">${escHtml(d.ar)}</span></li>`).join('')}</ul>
      </div>
    </div>
  </main>
</body>
</html>`;
}

export function buildBrandedLetterheadHtml(
  brand: TenantBrandIdentity,
  overrides?: {
    recipientName?: string;
    subjectEn?: string;
    subjectAr?: string;
    bodyEn?: string;
    bodyAr?: string;
    dateStr?: string;
    logoDataUrl?: string | null;
  }
): string {
  const c = getBrandPaletteColors(brand);
  const lh = brand.brandedDocs.letterhead;
  const dateStr = overrides?.dateStr || new Date().toISOString().slice(0, 10);
  const recipient = overrides?.recipientName || 'Executive Partner / الشريك التنفيذي';
  const subjectEn = overrides?.subjectEn || lh.defaultSubject.en;
  const subjectAr = overrides?.subjectAr || lh.defaultSubject.ar;
  const bodyEn = overrides?.bodyEn || `${lh.openingParagraph.en}\n\n${lh.bodyParagraph.en}`;
  const bodyAr = overrides?.bodyAr || `${lh.openingParagraph.ar}\n\n${lh.bodyParagraph.ar}`;
  const cleanEn = cleanBrandWordmark(brand.tenantNameEn);
  const cleanAr = cleanBrandWordmark(brand.tenantNameAr);
  const sameName = cleanEn.toLowerCase() === cleanAr.toLowerCase();
  const smartMono = deriveSmartMonogram(brand.tenantNameEn, brand.tenantNameAr);
  const markInner = buildVectorMarkInnerSvg(
    brand.logoStyle || 'architectural',
    smartMono,
    c,
    `${brand.archetype?.en || ''} ${brand.tenantNameEn || ''}`
  );
  const realLogoHtml = safeBrandLogoImgHtml(overrides?.logoDataUrl, cleanEn);
  const logoVisualHtml =
    realLogoHtml ||
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120" width="52" height="52">
            <rect width="120" height="120" rx="22" fill="${c.primary}"/>
            <g>${markInner}</g>
          </svg>`;

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<title>${escHtml(cleanEn)} — Official Letterhead</title>
<style>
  @page { size: A4; margin: 18mm; }
  bdi { unicode-bidi: isolate; }
  body { font-family: 'Plus Jakarta Sans', 'IBM Plex Sans Arabic', system-ui, sans-serif; color: #0f172a; margin: 0; background: #f8fafc; }
  .sheet { max-width: 820px; margin: 24px auto; background: #fff; border: 1px solid #e2e8f0; padding: 48px; min-height: 1060px; display: flex; flex-direction: column; justify-content: space-between; }
  .top { display: table; width: 100%; border-collapse: separate; border-bottom: 3px solid ${c.primary}; padding-bottom: 18px; }
  .top-left, .top-right { display: table-cell; vertical-align: middle; }
  .top-left { width: 65%; padding-right: 16pt; }
  .top-right { width: 35%; text-align: right; font-size: 12px; color: #475569; padding-left: 16pt; }
  .brand-tbl { display: table; border-collapse: separate; }
  .brand-logo-cell, .brand-text-cell { display: table-cell; vertical-align: middle; }
  .brand-logo-cell { padding-right: 14pt; }
  .brand-title { font-size: 22px; font-weight: 800; color: ${c.primary}; }
  .brand-ar { font-size: 16px; color: #475569; }
  .meta { display: table; width: 100%; margin: 20px 0; font-size: 13px; color: #475569; background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; }
  .meta-cell { display: table-cell; padding: 10px 14px; border-right: 1px solid #e2e8f0; }
  .meta-cell:last-child { border-right: none; text-align: right; }
  .subject { background: ${c.surfaceLight}; border: 1px solid #e2e8f0; border-radius: 8px; padding: 14px 18px; margin-bottom: 24px; }
  .content { white-space: pre-line; font-size: 14px; line-height: 1.75; }
  .ar-block { margin-top: 28px; padding-top: 24px; border-top: 1px dashed #cbd5e1; direction: rtl; text-align: right; font-family: 'IBM Plex Sans Arabic', Tahoma, sans-serif; }
  .sig { margin-top: 36px; display: flex; justify-content: space-between; align-items: flex-end; }
  .footer { margin-top: 40px; padding-top: 14px; border-top: 1px solid #e2e8f0; font-size: 12px; color: #64748b; display: flex; justify-content: space-between; }
  @media print { body { background: #fff; } .sheet { margin: 0; border: none; min-height: auto; } }
</style>
</head>
<body>
  <article class="sheet">
    <div>
      <header class="top">
        <div class="top-left">
          <div class="brand-tbl">
            <div class="brand-logo-cell">${logoVisualHtml}</div>
            <div class="brand-text-cell">
              <div class="brand-title">${escHtml(cleanEn)}</div>
              ${sameName ? '' : `<div class="brand-ar" dir="rtl">${formatRtlBalancedCodes(cleanAr)}</div>`}
            </div>
          </div>
        </div>
        <div class="top-right">
          <div>${escHtml(lh.departmentLine.en)}</div>
          <div dir="rtl">${formatRtlBalancedCodes(lh.departmentLine.ar)}</div>
          <div style="color:${c.primary};font-weight:600;margin-top:4px;"><bdi dir="ltr">${escHtml(brand.tenantUrl)}</bdi></div>
        </div>
      </header>

      <div class="meta">
        <div class="meta-cell"><strong>To:</strong> ${escHtml(recipient)}</div>
        <div class="meta-cell">${formatRtlLabelValue('تاريخ الإصدار', dateStr)}</div>
      </div>

      <div class="subject">
        <div><strong>Subject:</strong> ${escHtml(subjectEn)}</div>
        <div dir="rtl" style="margin-top:4px;"><strong>الموضوع:</strong> ${formatRtlBalancedCodes(subjectAr)}</div>
      </div>

      <div class="content">
        <p>${escHtml(lh.salutation.en)}</p>
        <p>${escHtml(bodyEn)}</p>
        <p>${escHtml(lh.closingLine.en)}</p>
      </div>

      <div class="content ar-block">
        <p>${formatRtlBalancedCodes(lh.salutation.ar)}</p>
        <p>${formatRtlBalancedCodes(bodyAr)}</p>
        <p>${formatRtlBalancedCodes(lh.closingLine.ar)}</p>
      </div>

      <div class="sig">
        <div>
          <div style="font-weight:700;font-size:15px;">${escHtml(lh.signatoryName)}</div>
          <div style="font-size:13px;color:#475569;">${escHtml(lh.signatoryTitle.en)} · ${escHtml(lh.signatoryTitle.ar)}</div>
        </div>
        <div style="width:160px;border-top:1px solid #94a3b8;padding-top:6px;text-align:center;font-size:11px;color:#64748b;">
          Authorized Stamp &amp; Signature
        </div>
      </div>
    </div>

    <footer class="footer">
      <span>${escHtml(lh.footerAddress.en)}</span>
      <span dir="rtl">${escHtml(lh.footerAddress.ar)}</span>
    </footer>
  </article>
</body>
</html>`;
}

export function buildBrandedProposalHtml(brand: TenantBrandIdentity): string {
  const c = getBrandPaletteColors(brand);
  const prop = brand.brandedDocs.proposal;
  const cleanEn = cleanBrandWordmark(brand.tenantNameEn);
  const totalUsd = prop.investmentItems.reduce((sum, item) => sum + (Number(item.amountUsd) || 0), 0);

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<title>${escHtml(cleanEn)} — Commercial Proposal</title>
<style>
  body { font-family: 'Plus Jakarta Sans', 'IBM Plex Sans Arabic', system-ui, sans-serif; color: #0f172a; margin: 0; background: #fff; }
  .hero { background: ${c.surfaceDark}; color: #fff; padding: 52px 44px; border-bottom: 5px solid ${c.accent}; }
  .wrap { max-width: 900px; margin: 0 auto; padding: 36px 32px; }
  h2 { color: ${c.primary}; font-size: 20px; border-bottom: 1px solid #e2e8f0; padding-bottom: 6px; margin-top: 32px; }
  table { width: 100%; border-collapse: collapse; margin-top: 16px; }
  th, td { border-bottom: 1px solid #e2e8f0; padding: 12px 10px; text-align: left; font-size: 14px; }
  th { background: ${c.surfaceLight}; color: #334155; }
  .num { text-align: right; font-family: monospace; font-variant-numeric: tabular-nums; }
  .total { font-weight: 800; font-size: 16px; color: ${c.primary}; }
</style>
</head>
<body>
  <header class="hero">
    <div style="font-size:12px;color:${c.accent};font-weight:700;">COMMERCIAL PROPOSAL &amp; STATEMENT OF WORK · عرض فني ومالي</div>
    <h1 style="margin:12px 0 6px;font-size:32px;">${escHtml(prop.documentTitle.en)}</h1>
    <div dir="rtl" style="font-size:20px;color:#e2e8f0;">${escHtml(prop.documentTitle.ar)}</div>
    <div style="margin-top:16px;font-size:13px;color:#94a3b8;">Prepared by ${escHtml(cleanEn)} (${escHtml(brand.tenantUrl)}) · Delivery Timeline: ${prop.timelineWeeks} Weeks</div>
  </header>
  <main class="wrap">
    <h2>1. Executive Summary · الملخص التنفيذي</h2>
    <p>${escHtml(prop.executiveSummary.en)}</p>
    <p dir="rtl">${escHtml(prop.executiveSummary.ar)}</p>

    <h2>2. Scope &amp; Deliverables · نطاق العمل والمخرجات</h2>
    <ul>
      ${prop.scopeDeliverables
        .map((d) => `<li style="margin-bottom:8px;"><strong>${escHtml(d.en)}</strong><br/><span dir="rtl" style="color:#475569;">${escHtml(d.ar)}</span></li>`)
        .join('')}
    </ul>

    <h2>3. Commercial Investment · الاستثمار المالي</h2>
    <table>
      <thead>
        <tr><th>Deliverable / البند</th><th class="num">Amount (USD)</th></tr>
      </thead>
      <tbody>
        ${prop.investmentItems
          .map(
            (i) =>
              `<tr><td>${escHtml(i.item.en)}<div dir="rtl" style="font-size:12px;color:#64748b;">${escHtml(i.item.ar)}</div></td><td class="num">$${(Number(i.amountUsd) || 0).toLocaleString()}</td></tr>`
          )
          .join('')}
        <tr><td class="total">Total Investment · الإجمالي</td><td class="num total">$${totalUsd.toLocaleString()}</td></tr>
      </tbody>
    </table>

    <h2>4. Payment Terms &amp; Approval · شروط الدفع والاعتماد</h2>
    <p>${escHtml(prop.paymentTerms.en)}</p>
    <p dir="rtl">${escHtml(prop.paymentTerms.ar)}</p>
  </main>
</body>
</html>`;
}

export function buildBrandedInvoiceHtml(
  brand: TenantBrandIdentity | null,
  params: {
    tenantNameEn: string;
    tenantNameAr: string;
    tenantUrl: string;
    invoice: ClientInvoiceRecord;
    client?: PortalClientAccount | null;
    logoDataUrl?: string | null;
  }
): string {
  const c = brand
    ? getBrandPaletteColors(brand)
    : {
        primary: '#0F766E',
        secondary: '#134E4A',
        accent: '#D97706',
        surfaceLight: '#F8FAFC',
        surfaceDark: '#0F172A',
        neutralMuted: '#475569',
      };

  const subtotal = params.invoice.items.reduce(
    (sum, item) => sum + (Number(item.qty) || 1) * (Number(item.unitPriceUsd) || 0),
    0
  );
  const finalTotal = subtotal > 0 ? subtotal : params.invoice.amountUsd;
  const cleanEn = cleanBrandWordmark(params.tenantNameEn);
  const cleanAr = cleanBrandWordmark(params.tenantNameAr);
  const sameName = cleanEn.toLowerCase() === cleanAr.toLowerCase();
  const realLogoHtml = safeBrandLogoImgHtml(params.logoDataUrl, cleanEn);

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<title>Invoice ${escHtml(params.invoice.invoiceNumber)} — ${escHtml(cleanEn)}</title>
<style>
  bdi { unicode-bidi: isolate; }
  body { font-family: 'Plus Jakarta Sans', 'IBM Plex Sans Arabic', system-ui, sans-serif; color: #0f172a; margin: 0; background: #f8fafc; }
  .sheet { max-width: 820px; margin: 24px auto; background: #fff; border: 1px solid #e2e8f0; padding: 44px; }
  .hdr { display: table; width: 100%; border-collapse: separate; border-bottom: 3px solid ${c.primary}; padding-bottom: 18px; }
  .hdr-left, .hdr-right { display: table-cell; vertical-align: middle; }
  .hdr-left { width: 64%; padding-right: 16pt; }
  .hdr-right { width: 36%; text-align: right; padding-left: 16pt; }
  .brand-tbl { display: table; border-collapse: separate; }
  .brand-logo-cell, .brand-text-cell { display: table-cell; vertical-align: middle; }
  .brand-logo-cell { padding-right: 14pt; }
  .status-pill { display: inline-block; margin-top: 6px; padding: 3px 10px; border-radius: 999px; font-size: 11px; font-weight: 700; white-space: nowrap; background: #f1f5f9; border: 1px solid #cbd5e1; color: #0f172a; }
  table { width: 100%; border-collapse: collapse; margin-top: 24px; }
  th, td { border-bottom: 1px solid #e2e8f0; padding: 12px 10px; text-align: left; font-size: 14px; }
  th { background: ${c.surfaceLight}; color: #334155; }
  .num { text-align: right; font-family: monospace; font-variant-numeric: tabular-nums; }
  @media print { body { background: #fff; } .sheet { margin: 0; border: none; } }
</style>
</head>
<body>
  <article class="sheet">
    <header class="hdr">
      <div class="hdr-left">
        <div class="brand-tbl">
          ${realLogoHtml ? `<div class="brand-logo-cell">${realLogoHtml}</div>` : ''}
          <div class="brand-text-cell">
            <div style="font-size:22px;font-weight:800;color:${c.primary};">${escHtml(cleanEn)}</div>
            ${sameName ? '' : `<div dir="rtl" style="font-size:15px;color:#475569;">${formatRtlBalancedCodes(cleanAr)}</div>`}
            <div style="font-size:12px;color:#64748b;margin-top:4px;"><bdi dir="ltr">${escHtml(params.tenantUrl)}</bdi></div>
          </div>
        </div>
      </div>
      <div class="hdr-right">
        <div style="font-size:20px;font-weight:800;color:#0f172a;">${renderBilingualPill('فاتورة ضريبية / تجارية', 'INVOICE')}</div>
        <div style="font-family:monospace;font-size:14px;color:${c.primary};font-weight:700;margin-top:4px;"><bdi dir="ltr">${escHtml(params.invoice.invoiceNumber)}</bdi></div>
        <div style="font-size:12px;color:#64748b;margin-top:4px;">${formatRtlLabelValue('تاريخ الاستحقاق', params.invoice.dueDate)}</div>
        <div class="status-pill">${humanizeStatusPillHtml(params.invoice.status)}</div>
      </div>
    </header>

    <div style="display:flex;justify-content:space-between;margin-top:24px;font-size:13px;">
      <div>
        <div style="color:#64748b;font-weight:600;">Bill To · فاتورة إلى</div>
        <div style="font-size:15px;font-weight:700;margin-top:4px;">${escHtml(params.client?.companyName || 'Client Account')}</div>
        <div>${escHtml(params.client?.contactName || '')}</div>
        <div>${escHtml(params.client?.email || '')} · ${escHtml(params.client?.whatsapp || '')}</div>
      </div>
      <div style="text-align:right;">
        <div style="color:#64748b;font-weight:600;">Engagement · الخدمة</div>
        <div style="font-weight:700;margin-top:4px;">${escHtml(params.invoice.title)}</div>
      </div>
    </div>

    <table>
      <thead>
        <tr><th>Description / الوصف</th><th class="num">Qty</th><th class="num">Unit Price</th><th class="num">Line Total</th></tr>
      </thead>
      <tbody>
        ${params.invoice.items
          .map((item) => {
            const qty = Number(item.qty) || 1;
            const price = Number(item.unitPriceUsd) || 0;
            return `<tr><td>${escHtml(item.description)}</td><td class="num">${qty}</td><td class="num">$${price.toLocaleString()}</td><td class="num">$${(qty * price).toLocaleString()}</td></tr>`;
          })
          .join('')}
        <tr>
          <td colspan="3" style="text-align:right;font-weight:800;font-size:16px;color:${c.primary};">Total Due (USD) · الإجمالي المستحق</td>
          <td class="num" style="font-weight:800;font-size:16px;color:${c.primary};">$${finalTotal.toLocaleString()}</td>
        </tr>
      </tbody>
    </table>

    <div style="margin-top:32px;padding:16px;background:${c.surfaceLight};border:1px solid #e2e8f0;border-radius:8px;font-size:13px;">
      <strong>Payment Instructions · تعليمات الدفع</strong>
      <p style="margin:6px 0 0;">${escHtml(brand?.brandedDocs.invoice.paymentInstructions.en || 'Wire transfer or corporate payment link due upon receipt.')}</p>
      <p dir="rtl" style="margin:4px 0 0;color:#475569;">${escHtml(brand?.brandedDocs.invoice.paymentInstructions.ar || 'التحويل البنكي أو رابط السداد المؤسسي خلال مدة الاستحقاق.')}</p>
    </div>
  </article>
</body>
</html>`;
}

export function buildEmailSignatureHtml(brand: TenantBrandIdentity): string {
  const c = getBrandPaletteColors(brand);
  const sig = brand.brandedDocs.emailSignature;
  const cleanEn = cleanBrandWordmark(brand.tenantNameEn);
  const cleanAr = cleanBrandWordmark(brand.tenantNameAr);
  const smartMono = deriveSmartMonogram(brand.tenantNameEn, brand.tenantNameAr);
  const orgLine = cleanEn.toLowerCase() === cleanAr.toLowerCase() ? escHtml(cleanEn) : `${escHtml(cleanEn)} — ${escHtml(cleanAr)}`;
  return `<table cellpadding="0" cellspacing="0" border="0" style="font-family:Arial,Helvetica,sans-serif;color:#0f172a;border-collapse:collapse;">
  <tr>
    <td style="padding-right:16px;border-right:3px solid ${c.primary};vertical-align:top;">
      <div style="width:48px;height:48px;border-radius:10px;background:${c.primary};color:#ffffff;font-weight:800;font-size:18px;line-height:48px;text-align:center;">
        ${escHtml(smartMono)}
      </div>
    </td>
    <td style="padding-left:16px;vertical-align:top;">
      <div style="font-size:15px;font-weight:700;color:#0f172a;">${escHtml(sig.fullName)}</div>
      <div style="font-size:12px;color:#475569;margin-top:2px;">${escHtml(sig.roleTitle.en)} · ${escHtml(sig.roleTitle.ar)}</div>
      <div style="font-size:12px;font-weight:700;color:${c.primary};margin-top:4px;">${orgLine}</div>
      <div style="font-size:12px;color:#334155;margin-top:6px;">
        ${escHtml(sig.phone)} · <a href="mailto:${escHtml(sig.email)}" style="color:${c.primary};text-decoration:none;">${escHtml(sig.email)}</a> · <a href="${escHtml(safeHttpsHref(sig.website))}" style="color:${c.primary};text-decoration:none;">${escHtml(sig.website)}</a>
      </div>
      <div style="font-size:11px;color:#64748b;margin-top:6px;">${escHtml(sig.ctaLine.en)}</div>
    </td>
  </tr>
</table>`;
}

export function buildVCardContent(brand: TenantBrandIdentity): string {
  const sig = brand.brandedDocs.emailSignature;
  const cleanEn = cleanVCardVal(cleanBrandWordmark(brand.tenantNameEn));
  return [
    'BEGIN:VCARD',
    'VERSION:3.0',
    `FN:${cleanVCardVal(cleanBrandWordmark(sig.fullName))}`,
    `ORG:${cleanEn}`,
    `TITLE:${sig.roleTitle.en}`,
    `TEL;TYPE=WORK,VOICE:${sig.phone}`,
    `EMAIL;TYPE=PREF,INTERNET:${sig.email}`,
    `URL:${sig.website}`,
    `NOTE:${brand.tagline.en}`,
    'END:VCARD',
  ].join('\n');
}

export function triggerTextDownload(filename: string, content: string, mimeType = 'text/html;charset=utf-8') {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export async function downloadFullBrandKitZip(
  brand: TenantBrandIdentity,
  opts?: {
    themeId?: BrandBoardThemeId;
    isAr?: boolean;
    marketsLabel?: string;
    logoStyle?: BrandLogoMarkStyle;
    industryHint?: string;
  }
): Promise<void> {
  const zip = new JSZip();
  const cleanName = cleanBrandWordmark(brand.tenantNameEn || brand.tenantSlug || 'brand');
  const slug =
    cleanName
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 42) || 'brand';
  const style = opts?.logoStyle || brand.logoStyle || 'architectural';

  zip.file('logos/logo-primary.svg', buildBrandLogoSvg(brand, 'primary', style, opts?.industryHint));
  zip.file('logos/logo-dark-surface.svg', buildBrandLogoSvg(brand, 'dark', style, opts?.industryHint));
  zip.file('logos/logo-monochrome.svg', buildBrandLogoSvg(brand, 'monochrome', style, opts?.industryHint));
  zip.file('logos/logo-mark-square.svg', buildBrandLogoSvg(brand, 'mark', style, opts?.industryHint));

  try {
    const boardAssets = buildBrandBoardZipAssets(
      brand,
      opts?.themeId || 'editorial',
      Boolean(opts?.isAr),
      opts?.marketsLabel,
      style,
      opts?.industryHint
    );
    zip.file('boards/01-brand-board-cover.png', boardAssets.coverPngBase64, { base64: true });
    zip.file('boards/02-brand-board-system.png', boardAssets.systemPngBase64, { base64: true });
    zip.file('logos/logo-monogram-transparent-1024.png', boardAssets.monogramPngBase64, { base64: true });
  } catch {
    // non-fatal if browser canvas is unavailable
  }

  zip.file('tokens/brand-tokens.css', buildBrandDesignTokensCss(brand));
  zip.file(
    'tokens/brand-tokens.json',
    JSON.stringify(
      {
        brand: cleanName,
        brandAr: cleanBrandWordmark(brand.tenantNameAr),
        monogram: deriveSmartMonogram(brand.tenantNameEn, brand.tenantNameAr),
        logoStyle: style,
        url: brand.tenantUrl,
        palette: brand.palette,
        typography: brand.typography,
      },
      null,
      2
    )
  );

  zip.file('docs/01-brand-guidelines-book.html', buildBrandGuidelinesHtml(brand, style, opts?.industryHint));
  zip.file('docs/02-official-letterhead.html', buildBrandedLetterheadHtml(brand));
  zip.file('docs/03-commercial-proposal.html', buildBrandedProposalHtml(brand));
  zip.file(
    'docs/04-branded-invoice.html',
    buildBrandedInvoiceHtml(brand, {
      tenantNameEn: cleanName,
      tenantNameAr: cleanBrandWordmark(brand.tenantNameAr),
      tenantUrl: brand.tenantUrl,
      invoice: {
        id: 'sample',
        invoiceNumber: `${brand.brandedDocs.invoice.invoicePrefix}-1001`,
        clientId: 'sample',
        tenantSlug: brand.tenantSlug,
        title: brand.brandedDocs.proposal.documentTitle.en,
        amountUsd: brand.brandedDocs.invoice.defaultLineItems.reduce(
          (s, i) => s + i.qty * i.unitPriceUsd,
          0
        ),
        dueDate: new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10),
        status: 'sent',
        items: brand.brandedDocs.invoice.defaultLineItems.map((i) => ({
          description: `${i.description.en} / ${i.description.ar}`,
          qty: i.qty,
          unitPriceUsd: i.unitPriceUsd,
        })),
        createdAtMs: Date.now(),
      },
    })
  );
  zip.file('docs/05-email-signature.html', buildEmailSignatureHtml(brand));
  zip.file('docs/06-digital-card.vcf', buildVCardContent(brand));

  if (brand.aiHeroMockupUrl && brand.aiHeroMockupUrl.startsWith('data:image/')) {
    const base64 = brand.aiHeroMockupUrl.split(',')[1];
    if (base64) zip.file('mockups/brand-hero-visual.jpg', base64, { base64: true });
  }
  if (brand.aiStationeryMockupUrl && brand.aiStationeryMockupUrl.startsWith('data:image/')) {
    const base64 = brand.aiStationeryMockupUrl.split(',')[1];
    if (base64) zip.file('mockups/brand-stationery-kit.jpg', base64, { base64: true });
  }

  const blob = await zip.generateAsync({ type: 'blob' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${slug}-full-brand-identity-kit.zip`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
