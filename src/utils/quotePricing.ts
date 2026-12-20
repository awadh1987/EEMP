import { CURRENCY_RATES } from '../data/landingDefaults';
import type { TenantServicePackageItem } from '../components/PublicSiteMediaCms';

export type QuoteCurrency = 'USD' | 'SAR' | 'AED' | 'YER';
export type QuoteBillingType = 'one_time' | 'monthly';

export const FULL_360_SERVICE_ID = 'Full 360 Marketing Retainer';

export const CORE_INCLUDED_IN_360_IDS = new Set<string>([
  'Social Media & Content',
  'Paid Ads (Meta/Google/TikTok)',
  'Video & Reels Production',
]);

export interface QuoteServiceItem {
  id: string;
  packageKey?: string;
  en: string;
  ar: string;
  billingType: QuoteBillingType;
  unitUsd: number;
  minUsd: number;
  maxUsd: number;
  isBundle360?: boolean;
  includedIn360?: boolean;
  noteEn?: string;
  noteAr?: string;
  source: 'tenant_package' | 'default_range';
}

export interface QuoteLineItemBreakdown {
  id: string;
  en: string;
  ar: string;
  billingType: QuoteBillingType;
  unitUsd: number;
  minUsd: number;
  maxUsd: number;
  effectiveUsd: number;
  includedIn360: boolean;
  isBundle360: boolean;
  noteEn?: string;
  noteAr?: string;
  source: 'tenant_package' | 'default_range';
}

export interface QuoteBreakdown {
  currency: QuoteCurrency;
  bundle360Active: boolean;
  bundleDiscountUsd: number;
  bundleDiscountPercent: number;
  includedServicesSubtotalUsd: number;
  items: QuoteLineItemBreakdown[];
  oneTimeSubtotalUsd: number;
  oneTimeMinUsd: number;
  oneTimeMaxUsd: number;
  monthlySubtotalUsd: number;
  monthlyTotalUsd: number;
  monthlyMinUsd: number;
  monthlyMaxUsd: number;
  firstMonthTotalUsd: number;
  firstMonthMinUsd: number;
  firstMonthMaxUsd: number;
  subtotalBeforeDiscountUsd: number;
  pricingSource: 'tenant_packages' | 'hybrid' | 'default_ranges';
}

export const DEFAULT_QUOTE_SERVICES: QuoteServiceItem[] = [
  {
    id: FULL_360_SERVICE_ID,
    packageKey: 'full-360-retainer',
    en: '360° Integrated Marketing Package',
    ar: 'باقة التسويق المتكاملة 360',
    billingType: 'monthly',
    unitUsd: 1800,
    minUsd: 1500,
    maxUsd: 2400,
    isBundle360: true,
    noteEn: 'Includes Social Media, Paid Ads Mgmt & Video/Reels (ad spend excluded)',
    noteAr: 'تشمل السوشيال ميديا والحملات الممولة والفيديو والريلز (لا تشمل ميزانية الإعلان)',
    source: 'default_range',
  },
  {
    id: 'Brand Identity',
    packageKey: 'brand-identity',
    en: 'Brand Identity & Print Kit',
    ar: 'الهوية التجارية والمطبوعات',
    billingType: 'one_time',
    unitUsd: 900,
    minUsd: 700,
    maxUsd: 1300,
    source: 'default_range',
  },
  {
    id: 'Website & Landing Funnel',
    packageKey: 'website-funnel',
    en: 'Websites & Landing Pages',
    ar: 'المواقع وصفحات الهبوط',
    billingType: 'one_time',
    unitUsd: 1400,
    minUsd: 1000,
    maxUsd: 2000,
    source: 'default_range',
  },
  {
    id: 'WhatsApp & CRM Automation',
    packageKey: 'whatsapp-crm',
    en: 'WhatsApp & CRM Automation Setup',
    ar: 'إعداد أتمتة واتساب وإدارة العملاء',
    billingType: 'one_time',
    unitUsd: 750,
    minUsd: 550,
    maxUsd: 1000,
    source: 'default_range',
  },
  {
    id: 'Graphic & Packaging Design',
    packageKey: 'graphic-packaging',
    en: 'Graphic & Packaging Kit',
    ar: 'تصميم الجرافيك والعبوات',
    billingType: 'one_time',
    unitUsd: 600,
    minUsd: 450,
    maxUsd: 850,
    source: 'default_range',
  },
  {
    id: 'Social Media & Content',
    packageKey: 'social-starter',
    en: 'Social Media & Content Management',
    ar: 'إدارة السوشيال ميديا والمحتوى',
    billingType: 'monthly',
    unitUsd: 450,
    minUsd: 350,
    maxUsd: 650,
    includedIn360: true,
    source: 'default_range',
  },
  {
    id: 'Paid Ads (Meta/Google/TikTok)',
    packageKey: 'growth-performance',
    en: 'Paid Ads Management (Meta · Google · TikTok)',
    ar: 'إدارة الحملات الإعلانية المدفوعة',
    billingType: 'monthly',
    unitUsd: 950,
    minUsd: 750,
    maxUsd: 1200,
    includedIn360: true,
    noteEn: 'Ad spend excluded',
    noteAr: 'لا يشمل ميزانية الإعلان',
    source: 'default_range',
  },
  {
    id: 'Video & Reels Production',
    packageKey: 'video-reels',
    en: 'Commercial Video & Reels Production',
    ar: 'إنتاج الفيديو والريلز التجاري',
    billingType: 'monthly',
    unitUsd: 800,
    minUsd: 600,
    maxUsd: 1100,
    includedIn360: true,
    source: 'default_range',
  },
];

function inferBillingType(cadence?: string, fallback: QuoteBillingType = 'monthly'): QuoteBillingType {
  const norm = (cadence || '').trim().toLowerCase();
  if (!norm) return fallback;
  if (
    norm.includes('one') ||
    norm.includes('once') ||
    norm.includes('project') ||
    norm.includes('setup') ||
    norm.includes('fixed')
  ) {
    return 'one_time';
  }
  if (norm.includes('month') || norm.includes('retainer') || norm.includes('recurring')) {
    return 'monthly';
  }
  return fallback;
}

function matchCoreServiceId(pkg: TenantServicePackageItem): string | null {
  const key = (pkg.packageKey || '').trim().toLowerCase();
  const text = `${key} ${pkg.nameEn || ''} ${pkg.nameAr || ''}`.toLowerCase();

  if (key.includes('360') || text.includes('360')) return FULL_360_SERVICE_ID;
  if (key.includes('social') || text.includes('social media') || text.includes('سوشيال')) {
    return 'Social Media & Content';
  }
  if (
    key.includes('growth-performance') ||
    key.includes('paid-ads') ||
    text.includes('paid ads') ||
    text.includes('الحملات الممولة') ||
    text.includes('الحملات الإعلانية')
  ) {
    return 'Paid Ads (Meta/Google/TikTok)';
  }
  if (key.includes('video') || key.includes('reels') || text.includes('video') || text.includes('فيديو')) {
    return 'Video & Reels Production';
  }
  if (key.includes('brand') || text.includes('brand identity') || text.includes('الهوية')) {
    return 'Brand Identity';
  }
  if (key.includes('website') || key.includes('landing') || text.includes('landing') || text.includes('المواقع')) {
    return 'Website & Landing Funnel';
  }
  if (key.includes('whatsapp') || key.includes('crm') || text.includes('whatsapp') || text.includes('واتساب')) {
    return 'WhatsApp & CRM Automation';
  }
  if (key.includes('graphic') || key.includes('packaging') || text.includes('packaging') || text.includes('الجرافيك')) {
    return 'Graphic & Packaging Design';
  }
  return null;
}

function roundToNearestTen(n: number): number {
  if (n <= 0) return 0;
  return Math.max(50, Math.round(n / 10) * 10);
}

/**
 * Merges live tenant packages from `GET /api/tenants/{slug}/public-packages`
 * into the quote calculator catalog, preserving sensible SME defaults for
 * services the tenant has not individually customized yet.
 */
export function resolveTenantQuoteCatalog(
  publicPackages?: TenantServicePackageItem[] | null
): QuoteServiceItem[] {
  const items: QuoteServiceItem[] = DEFAULT_QUOTE_SERVICES.map((svc) => ({ ...svc }));
  if (!Array.isArray(publicPackages) || publicPackages.length === 0) {
    return items;
  }

  const visiblePkgs = publicPackages.filter((p) => p && p.isVisible !== false && Number(p.priceUsd) > 0);
  const matchedIds = new Set<string>();

  for (const pkg of visiblePkgs) {
    const price = Math.round(Number(pkg.priceUsd));
    if (!Number.isFinite(price) || price <= 0) continue;

    const coreId = matchCoreServiceId(pkg);
    if (coreId) {
      const idx = items.findIndex((i) => i.id === coreId);
      if (idx !== -1 && !matchedIds.has(coreId)) {
        matchedIds.add(coreId);
        const existing = items[idx];
        items[idx] = {
          ...existing,
          packageKey: pkg.packageKey || existing.packageKey,
          billingType: inferBillingType(pkg.billingCadence, existing.billingType),
          unitUsd: price,
          minUsd: roundToNearestTen(price * 0.85),
          maxUsd: roundToNearestTen(price * 1.2),
          source: 'tenant_package',
        };
      }
      continue;
    }

    // Include any additional tenant-defined packages so agencies can offer custom services
    const customId = (pkg.nameEn || pkg.packageKey || pkg.id).trim();
    if (!customId || items.some((i) => i.id === customId)) continue;
    items.push({
      id: customId,
      packageKey: pkg.packageKey,
      en: pkg.nameEn || customId,
      ar: pkg.nameAr || pkg.nameEn || customId,
      billingType: inferBillingType(pkg.billingCadence, 'monthly'),
      unitUsd: price,
      minUsd: roundToNearestTen(price * 0.85),
      maxUsd: roundToNearestTen(price * 1.2),
      source: 'tenant_package',
    });
  }

  return items;
}

export function isBundle360Selected(selectedServices: string[]): boolean {
  return selectedServices.some(
    (s) => s === FULL_360_SERVICE_ID || s.toLowerCase().includes('360')
  );
}

/**
 * Calculates an itemized quote breakdown with:
 * - Mutual exclusivity / discount rule for the 360° Integrated Marketing Package
 *   (no double-counting of included monthly core services)
 * - Clean split between One-Time Setup and Monthly Retainer totals
 * - Combined First-Month Total
 */
export function calculateQuoteBreakdown(
  selectedServices: string[],
  catalog: QuoteServiceItem[],
  currency: QuoteCurrency = 'USD'
): QuoteBreakdown {
  const effectiveSelection =
    selectedServices.length > 0 ? selectedServices : [];
  const bundle360Active = isBundle360Selected(effectiveSelection);

  const coreIncludedCatalog = catalog.filter(
    (svc) => svc.includedIn360 || CORE_INCLUDED_IN_360_IDS.has(svc.id)
  );
  const includedServicesSubtotalUsd = coreIncludedCatalog.reduce(
    (acc, svc) => acc + svc.unitUsd,
    0
  );

  const bundleCatalogItem = catalog.find((svc) => svc.isBundle360 || svc.id === FULL_360_SERVICE_ID);

  // Determine 360° bundle rate: use tenant-configured bundle rate when available,
  // otherwise 18% off the sum of included core monthly services.
  let bundleEffectiveUsd = bundleCatalogItem?.unitUsd ?? 1800;
  if (
    bundleCatalogItem &&
    bundleCatalogItem.source !== 'tenant_package' &&
    includedServicesSubtotalUsd > 0
  ) {
    bundleEffectiveUsd = Math.min(
      bundleCatalogItem.unitUsd,
      Math.round((includedServicesSubtotalUsd * 0.82) / 10) * 10
    );
  }
  const bundleDiscountUsd =
    bundle360Active && includedServicesSubtotalUsd > bundleEffectiveUsd
      ? includedServicesSubtotalUsd - bundleEffectiveUsd
      : 0;
  const bundleDiscountPercent =
    bundle360Active && includedServicesSubtotalUsd > 0 && bundleDiscountUsd > 0
      ? Math.round((bundleDiscountUsd / includedServicesSubtotalUsd) * 100)
      : 0;

  const items: QuoteLineItemBreakdown[] = [];
  const seenIds = new Set<string>();

  // 1. Add 360° bundle row first if active, followed by its automatically included core services
  if (bundle360Active && bundleCatalogItem) {
    seenIds.add(bundleCatalogItem.id);
    items.push({
      id: bundleCatalogItem.id,
      en: bundleCatalogItem.en,
      ar: bundleCatalogItem.ar,
      billingType: 'monthly',
      unitUsd: bundleEffectiveUsd,
      minUsd: bundleCatalogItem.minUsd,
      maxUsd: bundleCatalogItem.maxUsd,
      effectiveUsd: bundleEffectiveUsd,
      includedIn360: false,
      isBundle360: true,
      noteEn: bundleCatalogItem.noteEn,
      noteAr: bundleCatalogItem.noteAr,
      source: bundleCatalogItem.source,
    });

    for (const coreSvc of coreIncludedCatalog) {
      seenIds.add(coreSvc.id);
      items.push({
        id: coreSvc.id,
        en: coreSvc.en,
        ar: coreSvc.ar,
        billingType: coreSvc.billingType,
        unitUsd: coreSvc.unitUsd,
        minUsd: coreSvc.minUsd,
        maxUsd: coreSvc.maxUsd,
        effectiveUsd: 0,
        includedIn360: true,
        isBundle360: false,
        noteEn: coreSvc.noteEn,
        noteAr: coreSvc.noteAr,
        source: coreSvc.source,
      });
    }
  }

  // 2. Add remaining selected services (one-time add-ons, or individual monthly items when 360° is off)
  for (const rawId of effectiveSelection) {
    if (seenIds.has(rawId)) continue;
    const found = catalog.find((s) => s.id === rawId);
    if (found) {
      seenIds.add(found.id);
      const isIncluded =
        bundle360Active && (found.includedIn360 || CORE_INCLUDED_IN_360_IDS.has(found.id));
      items.push({
        id: found.id,
        en: found.en,
        ar: found.ar,
        billingType: found.billingType,
        unitUsd: found.unitUsd,
        minUsd: found.minUsd,
        maxUsd: found.maxUsd,
        effectiveUsd: isIncluded ? 0 : found.unitUsd,
        includedIn360: isIncluded,
        isBundle360: Boolean(found.isBundle360),
        noteEn: found.noteEn,
        noteAr: found.noteAr,
        source: found.source,
      });
    } else {
      seenIds.add(rawId);
      items.push({
        id: rawId,
        en: rawId,
        ar: rawId,
        billingType: 'one_time',
        unitUsd: 800,
        minUsd: 650,
        maxUsd: 1000,
        effectiveUsd: 800,
        includedIn360: false,
        isBundle360: false,
        source: 'default_range',
      });
    }
  }

  let oneTimeSubtotalUsd = 0;
  let oneTimeMinUsd = 0;
  let oneTimeMaxUsd = 0;
  let monthlyTotalUsd = 0;
  let monthlyMinUsd = 0;
  let monthlyMaxUsd = 0;

  for (const item of items) {
    if (item.includedIn360) continue;
    if (item.billingType === 'one_time') {
      oneTimeSubtotalUsd += item.effectiveUsd;
      oneTimeMinUsd += item.minUsd;
      oneTimeMaxUsd += item.maxUsd;
    } else {
      monthlyTotalUsd += item.effectiveUsd;
      monthlyMinUsd += item.minUsd;
      monthlyMaxUsd += item.maxUsd;
    }
  }

  const monthlySubtotalUsd = monthlyTotalUsd + bundleDiscountUsd;
  const subtotalBeforeDiscountUsd = oneTimeSubtotalUsd + monthlySubtotalUsd;
  const firstMonthTotalUsd = oneTimeSubtotalUsd + monthlyTotalUsd;
  const firstMonthMinUsd = oneTimeMinUsd + monthlyMinUsd;
  const firstMonthMaxUsd = oneTimeMaxUsd + monthlyMaxUsd;

  const tenantCount = items.filter((i) => i.source === 'tenant_package').length;
  const pricingSource: QuoteBreakdown['pricingSource'] =
    tenantCount === 0
      ? 'default_ranges'
      : tenantCount === items.length
      ? 'tenant_packages'
      : 'hybrid';

  return {
    currency,
    bundle360Active,
    bundleDiscountUsd,
    bundleDiscountPercent,
    includedServicesSubtotalUsd,
    items,
    oneTimeSubtotalUsd,
    oneTimeMinUsd,
    oneTimeMaxUsd,
    monthlySubtotalUsd,
    monthlyTotalUsd,
    monthlyMinUsd,
    monthlyMaxUsd,
    firstMonthTotalUsd,
    firstMonthMinUsd,
    firstMonthMaxUsd,
    subtotalBeforeDiscountUsd,
    pricingSource,
  };
}

export function formatQuoteMoney(usdAmount: number, currency: QuoteCurrency = 'USD'): string {
  const fx = CURRENCY_RATES[currency] || CURRENCY_RATES.USD;
  const converted = Math.round(Number(usdAmount || 0) * fx.rate);
  if (currency === 'USD') {
    return `$${converted.toLocaleString('en-US')}`;
  }
  return `${converted.toLocaleString('en-US')} ${fx.symbol.trim()}`;
}

export function formatQuoteRange(
  minUsd: number,
  maxUsd: number,
  currency: QuoteCurrency = 'USD'
): string {
  if (minUsd <= 0 && maxUsd <= 0) return formatQuoteMoney(0, currency);
  if (minUsd === maxUsd) return formatQuoteMoney(minUsd, currency);
  return `${formatQuoteMoney(minUsd, currency)} – ${formatQuoteMoney(maxUsd, currency)}`;
}

/**
 * Formats a concise, human-readable itemized summary appended to the offer brief/notes
 * so agencies immediately see the exact one-time vs. monthly scope in the portal and exports.
 */
export function buildQuoteSummaryNote(breakdown: QuoteBreakdown, isAr: boolean): string {
  if (breakdown.items.length === 0) return '';
  const cur = breakdown.currency;
  const lines: string[] = [
    isAr ? '--- ملخص تسعير النطاق التقديري ---' : '--- Estimated Scope Quote Summary ---',
  ];
  for (const item of breakdown.items) {
    const label = isAr ? item.ar : item.en;
    const cadence =
      item.billingType === 'one_time'
        ? isAr
          ? 'لمرة واحدة'
          : 'One-time'
        : isAr
        ? 'شهرياً'
        : 'Monthly';
    if (item.includedIn360) {
      lines.push(
        `• ${label} [${cadence}]: ${isAr ? 'مشمول في باقة 360° (0$)' : 'Included in 360° ($0)'}`
      );
    } else {
      lines.push(`• ${label} [${cadence}]: ${formatQuoteMoney(item.effectiveUsd, cur)}`);
    }
  }
  if (breakdown.bundle360Active && breakdown.bundleDiscountUsd > 0) {
    lines.push(
      isAr
        ? `خصم باقة 360° (${breakdown.bundleDiscountPercent}%): -${formatQuoteMoney(breakdown.bundleDiscountUsd, cur)}/شهرياً`
        : `360° Bundle Discount (${breakdown.bundleDiscountPercent}%): -${formatQuoteMoney(breakdown.bundleDiscountUsd, cur)}/mo`
    );
  }
  lines.push(
    isAr
      ? `إعداد لمرة واحدة: ${formatQuoteMoney(breakdown.oneTimeSubtotalUsd, cur)} | اشتراك شهري: ${formatQuoteMoney(breakdown.monthlyTotalUsd, cur)}/شهرياً | إجمالي الشهر الأول: ${formatQuoteMoney(breakdown.firstMonthTotalUsd, cur)}`
      : `One-Time Setup: ${formatQuoteMoney(breakdown.oneTimeSubtotalUsd, cur)} | Monthly Retainer: ${formatQuoteMoney(breakdown.monthlyTotalUsd, cur)}/mo | First-Month Total: ${formatQuoteMoney(breakdown.firstMonthTotalUsd, cur)}`
  );
  return lines.join('\n');
}
