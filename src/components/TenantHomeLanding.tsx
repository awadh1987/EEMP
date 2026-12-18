import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Building2,
  Check,
  Globe,
  Languages,
  Lock,
  Moon,
  Sparkles,
  Sun,
  UserCircle2,
  X,
} from 'lucide-react';
import type { ProductionProfile } from '../types/marketing';
import type { StudioSurfaceTheme } from '../types/endToEnd';
import type {
  EempBrandSettings,
  StudioAdminSettings,
  TenantBrandIdentity,
} from '../types/enterpriseStudio';
import type { GeneratedGraphicAsset } from '../types/graphicStudio';
import type { OfficeLocationRecord } from '../types/dealsMaps';
import type { UiLanguage } from '../i18n/uiStrings';
import { CURRENCY_RATES } from '../data/landingDefaults';
import { HomePriceOfferSuite, type OfferPrefillPayload } from './HomePriceOfferSuite';
import { GoogleMapsContactsSection } from './GoogleMapsContactsSection';
import {
  MotionModeToggle,
  SlideIn,
  SlideMotionProvider,
  Tilt3DCard,
  type SlideDirection,
} from './SlideMotion';
import { buildWorkspaceUrls, normalizeHost, ROOT_PLATFORM_HOSTS } from '../utils/authHeaders';
import {
  INTERACTIVE_SERVICES,
  MARKET_ORDER,
  MARKET_PROFILES,
  readMarketFromUrl,
  syncMarketToUrl,
  type InteractiveServiceItem,
  type MarketCode,
} from '../data/marketAndServices';

interface TenantHomeLandingProps {
  tenant: ProductionProfile;
  allTenants: ProductionProfile[];
  tenantBrand?: TenantBrandIdentity;
  brandSettings: EempBrandSettings;
  savedGraphics: GeneratedGraphicAsset[];
  locations: OfficeLocationRecord[];
  defaultCurrency: StudioAdminSettings['defaultCurrency'];
  surfaceTheme: StudioSurfaceTheme;
  isAuthenticated: boolean;
  isSuperAdmin?: boolean;
  uiLang: UiLanguage;
  onChangeUiLang: (lang: UiLanguage) => void;
  onToggleSurfaceTheme: () => void;
  onSwitchTenant: (prod: ProductionProfile) => void;
  onBackToEempHome: () => void;
  onOpenClientPortal: () => void;
  onOpenTenantWorkspace: () => void;
}

interface StandaloneAgencyBrand {
  nameEn?: string;
  nameAr?: string;
  taglineEn?: string;
  taglineAr?: string;
  logoDataUrl?: string;
  primaryColor?: string;
  accentColor?: string;
  footerCopyrightEn?: string;
  footerCopyrightAr?: string;
  whatsapp?: string;
  email?: string;
}

export const TenantHomeLanding: React.FC<TenantHomeLandingProps> = ({
  tenant,
  allTenants,
  tenantBrand,
  brandSettings,
  savedGraphics,
  locations,
  defaultCurrency,
  surfaceTheme,
  isAuthenticated,
  isSuperAdmin = false,
  uiLang,
  onChangeUiLang,
  onToggleSurfaceTheme,
  onSwitchTenant,
  onBackToEempHome,
  onOpenClientPortal,
  onOpenTenantWorkspace,
}) => {
  const isAr = uiLang === 'ar';
  const ForwardIcon = isAr ? ArrowLeft : ArrowRight;
  const [liveBrand, setLiveBrand] = useState<StandaloneAgencyBrand | null>(null);
  const [market, setMarket] = useState<MarketCode>(() => readMarketFromUrl(defaultCurrency));
  const [currency, setCurrency] = useState<'USD' | 'SAR' | 'AED' | 'YER'>(
    () => MARKET_PROFILES[readMarketFromUrl(defaultCurrency)].currency
  );
  const [selectedServiceIds, setSelectedServiceIds] = useState<string[]>([
    'Social Media & Content',
    'Paid Ads (Meta/Google/TikTok)',
  ]);
  const [inspectedService, setInspectedService] = useState<InteractiveServiceItem | null>(null);
  const [offerPrefill, setOfferPrefill] = useState<OfferPrefillPayload | null>(null);

  useEffect(() => {
    let active = true;
    setLiveBrand(null);
    if (!tenant?.slug) return;
    fetch(`/api/tenants/${encodeURIComponent(tenant.slug)}/brand`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (active && data?.brand) {
          setLiveBrand(data.brand);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [tenant?.slug]);

  const activeMarketProfile = MARKET_PROFILES[market];
  const handleSelectMarket = (nextMarket: MarketCode) => {
    setMarket(nextMarket);
    setCurrency(MARKET_PROFILES[nextMarket].currency);
    syncMarketToUrl(nextMarket);
  };

  const formatMarketMoney = (usdAmount: number): string => {
    const fx = CURRENCY_RATES[currency] || CURRENCY_RATES.USD;
    const converted = Math.round(usdAmount * fx.rate);
    return `${fx.symbol}${converted.toLocaleString()}`;
  };

  const toggleServiceInScope = (catalogId: string) => {
    setSelectedServiceIds((prev) =>
      prev.includes(catalogId) ? prev.filter((id) => id !== catalogId) : [...prev, catalogId]
    );
  };

  const scrollToOfferAndPrefill = (payload: Omit<OfferPrefillPayload, 'version'>) => {
    setOfferPrefill({
      ...payload,
      currency: payload.currency || currency,
      countryCity: payload.countryCity || (isAr ? activeMarketProfile.citiesAr : activeMarketProfile.citiesEn),
      version: Date.now(),
    });
    const el = document.getElementById('agency-request-offer');
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const safeAgencyNameEn = liveBrand?.nameEn || tenant?.nameEn || tenant?.slug || 'Marketing Agency';
  const safeAgencyNameAr = liveBrand?.nameAr || tenant?.nameAr || safeAgencyNameEn;
  const agencyName = isAr ? safeAgencyNameAr : safeAgencyNameEn;

  const canonicalUrls = buildWorkspaceUrls({
    slug: tenant.slug,
    customDomain: tenant?.customDomain,
    subdomain: tenant?.subdomain,
  });

  const isServedOnCustomDomain =
    typeof window !== 'undefined' &&
    Boolean(normalizeHost(window.location.hostname)) &&
    !ROOT_PLATFORM_HOSTS.has(normalizeHost(window.location.hostname)) &&
    !normalizeHost(window.location.hostname).endsWith('.marketing-ye.online');

  const isEempDirectAgency = tenant.slug === 'eemp' || Boolean(tenant.isPlatformTenant);
  const isDedicatedAgencyHost =
    isServedOnCustomDomain ||
    (typeof window !== 'undefined' &&
      !isEempDirectAgency &&
      Boolean(normalizeHost(window.location.hostname)) &&
      !ROOT_PLATFORM_HOSTS.has(normalizeHost(window.location.hostname)));
  const safeGraphics = Array.isArray(savedGraphics) ? savedGraphics : [];
  const agencyGraphics = safeGraphics
    .filter((g) => g && g.tenantSlug === tenant.slug && Boolean(g.imageDataUrl))
    .slice(0, 4);

  const safeLocations = Array.isArray(locations) ? locations : [];
  const agencyLocations = safeLocations.filter((l) => l && l.tenantSlug === tenant.slug);
  const platformLocations = isEempDirectAgency
    ? safeLocations.filter((l) => l && (l.tenantSlug === '_platform' || l.tenantSlug === 'eemp'))
    : [];
  const displayLocations = agencyLocations.length > 0 ? agencyLocations : platformLocations;
  const safeMarkets = Array.isArray(tenant?.targetMarkets) ? tenant.targetMarkets.filter(Boolean) : [];
  const safeAllAgencies = Array.isArray(allTenants) ? allTenants : [tenant];

  const serviceCardDirs: SlideDirection[] = [
    'from-top-left',
    'from-top',
    'from-top-right',
    'from-bottom-left',
    'from-bottom',
    'from-bottom-right',
  ];

  return (
    <SlideMotionProvider defaultRepeatOnScroll className="overflow-x-clip">
    <div
      data-eemp-landing="true"
      dir={isAr ? 'rtl' : 'ltr'}
      className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100"
    >
      {/* 100% White-Label Single-Row Agency Header (Zero Platform/DB Leakage) */}
      <header className="sticky top-0 z-30 bg-white/95 dark:bg-[#0e0d0b]/95 backdrop-blur border-b border-slate-200 dark:border-[#242019]">
        <div className="max-w-[1360px] mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            {liveBrand?.logoDataUrl ? (
              <img
                src={liveBrand.logoDataUrl}
                alt={agencyName}
                className="w-9 h-9 rounded-xl object-cover border border-slate-200 dark:border-slate-700 shrink-0"
              />
            ) : (
              <div
                className="w-9 h-9 rounded-xl text-white font-mono-tabular text-xs font-bold inline-flex items-center justify-center shrink-0 border border-amber-500/60"
                style={{ backgroundColor: liveBrand?.primaryColor || '#0e0d0b' }}
              >
                {safeAgencyNameEn.replace(/[^A-Za-z0-9]/g, '').slice(0, 2).toUpperCase() || 'AG'}
              </div>
            )}
            <div className="min-w-0">
              <p className="text-sm font-bold text-slate-900 dark:text-[#f5f2eb] truncate">
                {agencyName}
              </p>
              <p dir="ltr" className="text-[11px] font-mono-tabular text-slate-500 dark:text-slate-400 truncate">
                {canonicalUrls.host}
              </p>
            </div>
          </div>

          <nav className="hidden xl:flex items-center gap-5 text-sm font-medium text-slate-600 dark:text-slate-300">
            <a href="#agency-services" className="hover:text-amber-600 dark:hover:text-amber-400 transition-colors whitespace-nowrap">
              {isAr ? 'الخدمات والمخرجات' : 'Services'}
            </a>
            <a href="#agency-process" className="hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap">
              {isAr ? 'آلية العمل' : 'Process'}
            </a>
            <a href="#agency-request-offer" className="hover:text-amber-600 dark:hover:text-amber-400 transition-colors whitespace-nowrap">
              {isAr ? 'طلب عرض سعر' : 'Price Offer'}
            </a>
            <a href="#agency-contacts" className="hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap">
              {isAr ? 'التواصل' : 'Contacts'}
            </a>
          </nav>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <select
              value={market}
              onChange={(e) => handleSelectMarket(e.target.value as MarketCode)}
              aria-label={isAr ? 'اختيار السوق' : 'Select market'}
              className="px-2 sm:px-2.5 py-1.5 text-xs font-semibold bg-slate-100 dark:bg-[#161411] border border-slate-200 dark:border-[#2d2820] rounded-xl text-slate-800 dark:text-slate-100 max-w-[136px]"
            >
              {MARKET_ORDER.map((code) => (
                <option key={code} value={code}>
                  {isAr ? MARKET_PROFILES[code].shortLabelAr : MARKET_PROFILES[code].shortLabelEn}
                </option>
              ))}
            </select>

            {isSuperAdmin && (
              <select
                value={tenant.slug}
                onChange={(e) => {
                  const target = safeAllAgencies.find((t) => t.slug === e.target.value);
                  if (target) onSwitchTenant(target);
                }}
                aria-label={isAr ? 'تبديل صفحة الوكالة' : 'Switch Agency Home'}
                className="hidden lg:block px-2.5 py-1.5 text-xs font-semibold bg-slate-100 dark:bg-[#161411] border border-slate-200 dark:border-[#2d2820] rounded-xl text-slate-800 dark:text-slate-100 max-w-[155px]"
              >
                {safeAllAgencies.map((t) => (
                  <option key={t.slug} value={t.slug}>
                    {isAr ? t.nameAr : t.nameEn}
                  </option>
                ))}
              </select>
            )}

            <MotionModeToggle uiLang={uiLang} />

            <button
              type="button"
              onClick={() => onChangeUiLang(isAr ? 'en' : 'ar')}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold bg-slate-100 dark:bg-[#161411] border border-slate-200 dark:border-[#2d2820] text-slate-700 dark:text-slate-200 rounded-xl whitespace-nowrap"
            >
              <Languages className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
              <span>{isAr ? 'EN' : 'عربي'}</span>
            </button>

            <button
              type="button"
              onClick={onToggleSurfaceTheme}
              aria-label={isAr ? 'تبديل المظهر' : 'Toggle theme'}
              className="hidden sm:inline-flex items-center gap-0.5 p-1 rounded-xl bg-slate-100 dark:bg-[#161411] border border-slate-200 dark:border-[#2d2820] shrink-0"
            >
              <span
                className={`w-5 h-5 rounded-lg inline-flex items-center justify-center ${
                  surfaceTheme === 'light' ? 'bg-amber-500 text-stone-950' : 'text-slate-400'
                }`}
              >
                <Sun className="w-3 h-3" />
              </span>
              <span
                className={`w-5 h-5 rounded-lg inline-flex items-center justify-center ${
                  surfaceTheme !== 'light' ? 'bg-amber-500 text-stone-950' : 'text-slate-500'
                }`}
              >
                <Moon className="w-3 h-3" />
              </span>
            </button>

            <button
              type="button"
              onClick={onOpenClientPortal}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold text-stone-950 bg-amber-500 hover:bg-amber-400 rounded-xl transition-colors whitespace-nowrap"
            >
              <UserCircle2 className="w-3.5 h-3.5" />
              <span>{isAr ? 'بوابة العميل' : 'Client Portal'}</span>
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-[1360px] mx-auto px-6">
        {/* 1. White-Label Agency Executive Hero */}
        <section className="py-10 lg:py-14 space-y-8">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
            <div className="lg:col-span-7 flex flex-col justify-between space-y-6 py-2">
              <SlideIn direction="from-top-left" immediate delayMs={40} className="space-y-4">
                <div className="inline-flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/30">
                    <Building2 className="w-3.5 h-3.5" />
                    <span>
                      {isAr
                        ? `${tenant.sectorAr || tenant.sectorEn} · ${activeMarketProfile.nameAr}`
                        : `${tenant.sectorEn} · ${activeMarketProfile.nameEn}`}
                    </span>
                  </span>
                </div>

                <h1 className="text-[clamp(2.2rem,3.8vw,3.4rem)] font-extrabold tracking-tight leading-[1.12] text-slate-950 dark:text-[#f5f2eb] text-balance">
                  {agencyName}
                </h1>

                <p className="text-base text-slate-600 dark:text-slate-400 leading-relaxed max-w-2xl">
                  {(isAr ? liveBrand?.taglineAr : liveBrand?.taglineEn) ||
                    (isAr ? tenantBrand?.tagline?.ar : tenantBrand?.tagline?.en) ||
                    (isAr ? tenant.summaryAr : tenant.summaryEn)}
                </p>
              </SlideIn>

              <SlideIn direction="from-bottom-left" immediate delayMs={150} className="flex flex-wrap items-center gap-3 pt-1">
                <a
                  href="#agency-services"
                  className="inline-flex items-center gap-2 px-6 py-3.5 text-sm font-bold text-stone-950 bg-amber-500 hover:bg-amber-400 rounded-xl transition-colors whitespace-nowrap"
                >
                  <Sparkles className="w-4 h-4" />
                  <span>{isAr ? 'اختر خدماتك واطلب عرض سعر' : 'Build Scope & Request Offer'}</span>
                </a>
                <button
                  type="button"
                  onClick={onOpenClientPortal}
                  className="inline-flex items-center gap-2 px-5 py-3.5 text-sm font-semibold text-teal-800 dark:text-teal-300 bg-teal-50 dark:bg-teal-950/50 border border-teal-200 dark:border-teal-800 hover:border-teal-500 rounded-xl transition-colors whitespace-nowrap"
                >
                  <UserCircle2 className="w-4 h-4" />
                  <span>{isAr ? 'دخول بوابة العملاء' : 'Open Client Portal'}</span>
                </button>
                <button
                  type="button"
                  onClick={onOpenTenantWorkspace}
                  className="inline-flex items-center gap-2 px-4 py-3.5 text-sm font-semibold text-slate-700 dark:text-slate-200 bg-white dark:bg-[#161411] border border-slate-300 dark:border-[#322c23] hover:border-amber-500/60 rounded-xl transition-colors whitespace-nowrap"
                >
                  {!isAuthenticated && <Lock className="w-3.5 h-3.5 shrink-0 opacity-75" />}
                  <span>{isAr ? 'مساحة الفريق' : 'Team Workspace'}</span>
                  <ForwardIcon className="w-4 h-4" />
                </button>
              </SlideIn>
            </div>

            <SlideIn direction="from-top-right" immediate delayMs={120} className="lg:col-span-5 h-full">
            <Tilt3DCard maxTiltDeg={4.5} className="h-full">
            <div className="h-full bg-white dark:bg-[#161411] border border-slate-200 dark:border-[#2a251f] rounded-2xl p-6 flex flex-col justify-between space-y-4">
              <div className="space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-amber-600 dark:text-amber-400">
                    {isAr ? 'الأسواق والعملة النشطة' : 'Active Market & Coverage'}
                  </span>
                  <span dir="ltr" className="text-xs font-mono-tabular text-slate-500 dark:text-slate-400 inline-flex items-center gap-1 truncate">
                    <Globe className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                    <span className="truncate">{canonicalUrls.host}</span>
                  </span>
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                  {isAr ? activeMarketProfile.framingAr : activeMarketProfile.framingEn}
                </p>
                <div className="flex flex-wrap gap-2">
                  {(safeMarkets.length > 0 ? safeMarkets : [isAr ? activeMarketProfile.citiesAr : activeMarketProfile.citiesEn]).map((mkt) => (
                    <span
                      key={mkt}
                      className="px-2.5 py-1 text-xs font-medium bg-slate-100 dark:bg-[#1f1b16] border border-slate-200 dark:border-[#2f2920] text-slate-700 dark:text-slate-200 rounded-md"
                    >
                      {mkt}
                    </span>
                  ))}
                </div>
              </div>
              <ul className="space-y-2.5 pt-4 border-t border-slate-200 dark:border-[#26221c] text-xs text-slate-600 dark:text-slate-300">
                {(isAr
                  ? [
                      `عروض أسعار مفصلة ورسمية بعملة ${currency} قابلة للتصدير PDF و Excel`,
                      `بوابة عملاء مخصصة (${canonicalUrls.clientPortalPath}) لمتابعة المخرجات والفواتير`,
                      'محادثة مباشرة لكل طلب مع اعتماد سريع للملفات والتصاميم',
                    ]
                  : [
                      `Itemized ${currency} quotations exportable in branded PDF & Excel`,
                      `Dedicated Client Portal (${canonicalUrls.clientPortalPath}) for deliverables & billing`,
                      'Direct per-request chat, file attachments & instant milestone approvals',
                    ]
                ).map((item, idx) => (
                  <li key={idx} className="flex items-start gap-2">
                    <Check className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>
            </Tilt3DCard>
            </SlideIn>
          </div>
        </section>

        {/* 2. Interactive Agency Service Explorer & Multi-Select Scope Builder */}
        <section
          id="agency-services"
          className="py-12 border-t border-slate-200 dark:border-slate-800 space-y-6"
        >
          <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
            <div className="space-y-1.5 max-w-2xl">
              <p className="text-xs font-semibold text-teal-700 dark:text-teal-400">
                {isAr ? `خدمات ومخرجات ${agencyName}` : `${agencyName} Services & Deliverables`}
              </p>
              <h2 className="text-2xl sm:text-3xl font-bold text-slate-900 dark:text-slate-50">
                {isAr
                  ? 'حدّد الخدمات المطلوبة لحملتك واستعرض المخرجات قبل طلب العرض'
                  : 'Select Services, Inspect Deliverables & Pre-Fill Your Tailored Offer'}
              </h2>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 bg-white dark:bg-[#161411] border border-slate-200 dark:border-[#2a251f] rounded-xl px-4 py-2.5">
              <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                {isAr
                  ? `الخدمات المختارة: ${selectedServiceIds.length}`
                  : `Selected: ${selectedServiceIds.length} service${selectedServiceIds.length === 1 ? '' : 's'}`}
              </span>
              <button
                type="button"
                onClick={() =>
                  scrollToOfferAndPrefill({
                    services: selectedServiceIds.length > 0 ? selectedServiceIds : ['Full 360 Marketing Retainer'],
                    projectTitle: isAr
                      ? `طلب خدمات تسويقية — ${agencyName}`
                      : `Marketing Campaign Scope — ${agencyName}`,
                    notes: isAr
                      ? `الخدمات المختارة لسوق ${activeMarketProfile.nameAr} (${currency}): ${selectedServiceIds.join('، ')}`
                      : `Selected services for ${activeMarketProfile.nameEn} (${currency}): ${selectedServiceIds.join(', ')}`,
                  })
                }
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-stone-950 bg-amber-500 hover:bg-amber-400 rounded-lg transition-colors"
              >
                <span>{isAr ? 'طلب عرض للخدمات المختارة' : 'Request Offer for Selected'}</span>
                <ForwardIcon className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {INTERACTIVE_SERVICES.map((svc, idx) => {
              const isSelected = selectedServiceIds.includes(svc.serviceCatalogId);
              return (
                <SlideIn
                  key={svc.id}
                  direction={serviceCardDirs[idx % serviceCardDirs.length]}
                  delayMs={idx * 60}
                  className="h-full"
                >
                <div
                  className={`h-full p-5 rounded-2xl border transition-all flex flex-col justify-between gap-4 bg-white dark:bg-[#161411] ${
                    isSelected
                      ? 'border-amber-500 ring-1 ring-amber-500/40'
                      : 'border-slate-200 dark:border-[#2a251f] hover:border-slate-300 dark:hover:border-slate-700'
                  }`}
                >
                  <div className="space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="px-2.5 py-0.5 text-[11px] font-semibold rounded-full bg-teal-50 dark:bg-teal-950/50 text-teal-700 dark:text-teal-300 border border-teal-200 dark:border-teal-800">
                        {isAr ? svc.badgeAr : svc.badgeEn}
                      </span>
                      <span className="px-2.5 py-0.5 text-[11px] font-semibold rounded-full bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800/70">
                        {isAr ? svc.pricingLabelAr : svc.pricingLabelEn}
                      </span>
                    </div>

                    <div>
                      <h3 className="text-base font-bold text-slate-900 dark:text-slate-50">
                        {isAr ? svc.titleAr : svc.titleEn}
                      </h3>
                      <p className="mt-1 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                        {isAr ? svc.taglineAr : svc.taglineEn}
                      </p>
                    </div>

                    <ul className="space-y-1.5 text-xs text-slate-700 dark:text-slate-300 pt-2 border-t border-slate-100 dark:border-[#26221c]">
                      {(isAr ? svc.deliverablesAr : svc.deliverablesEn).slice(0, 3).map((d, i) => (
                        <li key={i} className="flex items-start gap-2">
                          <Check className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400 shrink-0 mt-0.5" />
                          <span>{d}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  <div className="pt-3 border-t border-slate-100 dark:border-[#26221c] flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => setInspectedService(svc)}
                      className="text-xs font-semibold text-teal-700 dark:text-teal-400 hover:underline"
                    >
                      {isAr ? 'التفاصيل والمخرجات' : 'Inspect Deliverables'}
                    </button>
                    <button
                      type="button"
                      onClick={() => toggleServiceInScope(svc.serviceCatalogId)}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-colors ${
                        isSelected
                          ? 'bg-amber-500 text-stone-950'
                          : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700'
                      }`}
                    >
                      {isSelected && <Check className="w-3.5 h-3.5" />}
                      <span>{isSelected ? (isAr ? 'مضاف' : 'Selected') : isAr ? '+ اختر' : '+ Select'}</span>
                    </button>
                  </div>
                </div>
                </SlideIn>
              );
            })}
          </div>

          {isAuthenticated && agencyGraphics.length > 0 && (
            <div className="space-y-3 pt-4">
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                {isAr ? 'نماذج من أعمال الوكالة' : 'Selected Creative Showcase'}
              </h3>
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                {agencyGraphics.map((gfx, idx) => (
                  <SlideIn
                    key={gfx.id}
                    direction={idx % 2 === 0 ? 'flip-3d-y' : 'zoom-in'}
                    delayMs={idx * 70}
                  >
                  <Tilt3DCard maxTiltDeg={5}>
                  <div
                    className="aspect-[4/3] rounded-xl overflow-hidden border border-slate-200 dark:border-slate-800 bg-slate-900"
                  >
                    <img
                      src={gfx.imageDataUrl}
                      alt={gfx.title}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  </div>
                  </Tilt3DCard>
                  </SlideIn>
                ))}
              </div>
            </div>
          )}
        </section>

        {/* 3. 3-Step Agency Delivery Process & Direct Client Portal Strip */}
        <section
          id="agency-process"
          className="py-12 border-t border-slate-200 dark:border-slate-800 space-y-6"
        >
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {[
              {
                step: '01',
                titleEn: 'Market & Brand Review',
                titleAr: '1. دراسة السوق والعلامة التجارية',
                descEn: `We review your audience across ${activeMarketProfile.citiesEn} and prepare a transparent itemized quotation.`,
                descAr: `ندرس جمهورك في ${activeMarketProfile.citiesAr} ونجهّز عرض سعر مفصلاً وواضح المراحل.`,
              },
              {
                step: '02',
                titleEn: 'Strategy & Creative Production',
                titleAr: '2. الخطة والإنتاج الإبداعي',
                descEn: 'Our team builds your bilingual strategy, visuals, video reels, paid campaigns, and conversion assets.',
                descAr: 'ينفّذ فريقنا الخطة الثنائية والتصاميم وفيديوهات الريلز والحملات الإعلانية وصفحات التحويل.',
              },
              {
                step: '03',
                titleEn: 'Client Portal Delivery & Approval',
                titleAr: '3. التسليم والاعتماد عبر بوابة العميل',
                descEn: `Track every deliverable, chat with our team, and manage invoices inside your Client Portal (${canonicalUrls.clientPortalPath}).`,
                descAr: `تابع المخرجات وتواصل مع الفريق وأدر فواتيرك من بوابة العميل (${canonicalUrls.clientPortalPath}).`,
              },
            ].map((item, idx) => (
              <SlideIn
                key={item.step}
                direction={idx === 0 ? 'from-left' : idx === 1 ? 'perspective-rise' : 'from-right'}
                delayMs={idx * 80}
                className="h-full"
              >
              <div
                className="h-full p-5 rounded-2xl bg-white dark:bg-[#161411] border border-slate-200 dark:border-[#2a251f] space-y-2"
              >
                <span className="inline-block text-xs font-mono-tabular font-bold px-2.5 py-0.5 rounded-md bg-amber-500/15 text-amber-700 dark:text-amber-400">
                  {isAr ? `الخطوة ${item.step}` : `STEP ${item.step}`}
                </span>
                <h3 className="text-base font-bold text-slate-900 dark:text-white">
                  {isAr ? item.titleAr : item.titleEn}
                </h3>
                <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                  {isAr ? item.descAr : item.descEn}
                </p>
              </div>
              </SlideIn>
            ))}
          </div>

          <SlideIn direction="perspective-rise" delayMs={80}>
          <div className="p-5 rounded-2xl bg-slate-900 text-white border border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <h3 className="text-sm font-bold">
                {isAr ? `عميل حالي لدى ${agencyName}؟` : `Already a client with ${agencyName}?`}
              </h3>
              <p className="text-xs text-slate-300">
                {isAr
                  ? 'سجّل الدخول إلى بوابة العميل لاستعراض خططك ومخرجاتك وفواتيرك والمحادثات المباشرة.'
                  : 'Sign in to your Client Portal to review deliverables, approve campaigns, and pay invoices.'}
              </p>
            </div>
            <button
              type="button"
              onClick={onOpenClientPortal}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-bold rounded-xl bg-amber-500 hover:bg-amber-400 text-stone-950 whitespace-nowrap self-start sm:self-auto"
            >
              <UserCircle2 className="w-4 h-4" />
              <span>{isAr ? 'دخول بوابة العميل' : 'Go to Client Portal'}</span>
            </button>
          </div>
          </SlideIn>
        </section>

        {/* 4. Agency Direct Price Offer Intake (Pre-Filled by Interactive Service Builder) */}
        <HomePriceOfferSuite
          scope="tenant"
          tenantSlug={tenant.slug}
          tenantNameEn={safeAgencyNameEn}
          tenantNameAr={safeAgencyNameAr}
          uiLang={uiLang}
          defaultCurrency={currency}
          contactEmail={isEempDirectAgency ? liveBrand?.email || brandSettings?.supportEmail : liveBrand?.email || ''}
          whatsappNumber={isEempDirectAgency ? liveBrand?.whatsapp || brandSettings?.salesWhatsapp : liveBrand?.whatsapp || ''}
          sectionId="agency-request-offer"
          prefill={offerPrefill}
        />

        {/* 5. Agency Contacts & Office Locations */}
        <section
          id="agency-contacts"
          className="py-12 border-t border-slate-200 dark:border-slate-800"
        >
          <SlideIn direction="from-bottom" delayMs={60}>
          {displayLocations.length > 0 ? (
            <GoogleMapsContactsSection
              locations={displayLocations}
              productions={[tenant]}
              uiLang={uiLang}
              mode="landing"
            />
          ) : (
            <div className="p-6 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="space-y-1">
                <h3 className="text-base font-bold text-slate-900 dark:text-white">
                  {isAr ? `تواصل مع فريق ${agencyName}` : `Contact ${agencyName}`}
                </h3>
                <p className="text-xs text-slate-600 dark:text-slate-400">
                  {isAr
                    ? `نخدم العملاء في ${activeMarketProfile.citiesAr}. أرسل تفاصيل حملتك أو افتح بوابة العميل للتواصل المباشر.`
                    : `Serving clients across ${activeMarketProfile.citiesEn}. Send your campaign brief above or sign in to your Client Portal.`}
                </p>
              </div>
              <a
                href="#agency-request-offer"
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-bold text-stone-950 bg-amber-500 hover:bg-amber-400 rounded-lg whitespace-nowrap self-start sm:self-auto"
              >
                <span>{isAr ? 'أرسل طلبك الآن' : 'Send Request Now'}</span>
                <ForwardIcon className="w-3.5 h-3.5" />
              </a>
            </div>
          )}
          </SlideIn>
        </section>
      </main>

      <footer className="border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 mt-10">
        <div className="max-w-[1360px] mx-auto px-6 py-8 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-slate-500 dark:text-slate-400">
          <p>
            {(isAr ? liveBrand?.footerCopyrightAr : liveBrand?.footerCopyrightEn) ||
              `© 2026 ${agencyName}`} · <span dir="ltr">{canonicalUrls.host}</span>
          </p>
          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={onOpenClientPortal}
              className="font-semibold text-teal-700 dark:text-teal-400 hover:underline"
            >
              {isAr ? 'بوابة العميل' : 'Client Portal'}
            </button>
            {!isDedicatedAgencyHost && (
              <button
                type="button"
                onClick={onBackToEempHome}
                className="text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
              >
                {isAr ? 'الصفحة الرئيسية لـ EEMP' : 'EEMP Directory'}
              </button>
            )}
          </div>
        </div>
      </footer>

      {/* Interactive Agency Service Deliverables Modal */}
      {inspectedService && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setInspectedService(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            dir={isAr ? 'rtl' : 'ltr'}
            onClick={(e) => e.stopPropagation()}
            className="eemp-modal-pop w-full max-w-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden shadow-2xl"
          >
            <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3 bg-slate-50 dark:bg-slate-950">
              <div>
                <p className="text-[11px] font-semibold text-teal-700 dark:text-teal-300">
                  {agencyName} · {isAr ? inspectedService.badgeAr : inspectedService.badgeEn}
                </p>
                <h3 className="text-lg font-bold text-slate-900 dark:text-slate-50">
                  {isAr ? inspectedService.titleAr : inspectedService.titleEn}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setInspectedService(null)}
                aria-label={isAr ? 'إغلاق' : 'Close'}
                className="p-2 rounded-lg text-slate-500 hover:bg-slate-200/60 dark:hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-6 space-y-4">
              <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                {isAr ? inspectedService.taglineAr : inspectedService.taglineEn}
              </p>
              <div className="p-3 rounded-xl bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900/60 flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-semibold text-amber-900 dark:text-amber-200">
                  {isAr ? inspectedService.cadenceAr : inspectedService.cadenceEn}
                </span>
                <span className="font-semibold text-slate-800 dark:text-slate-100">
                  {isAr
                    ? inspectedService.indicativeRangeByMarket[market].ar
                    : inspectedService.indicativeRangeByMarket[market].en}
                </span>
              </div>
              <ul className="space-y-2 text-xs text-slate-700 dark:text-slate-300">
                {(isAr ? inspectedService.deliverablesAr : inspectedService.deliverablesEn).map((d, idx) => (
                  <li key={idx} className="flex items-start gap-2">
                    <Check className="w-4 h-4 text-teal-600 dark:text-teal-400 shrink-0 mt-0.5" />
                    <span>{d}</span>
                  </li>
                ))}
              </ul>
              <div className="flex flex-wrap items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => toggleServiceInScope(inspectedService.serviceCatalogId)}
                  className="px-4 py-2 text-xs font-semibold rounded-xl border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200"
                >
                  {selectedServiceIds.includes(inspectedService.serviceCatalogId)
                    ? isAr
                      ? 'إزالة من الاختيار'
                      : 'Remove'
                    : isAr
                    ? '+ إضافة للعرض'
                    : '+ Add to Offer'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const nextServices = selectedServiceIds.includes(inspectedService.serviceCatalogId)
                      ? selectedServiceIds
                      : [...selectedServiceIds, inspectedService.serviceCatalogId];
                    setSelectedServiceIds(nextServices);
                    const chosen = inspectedService;
                    setInspectedService(null);
                    scrollToOfferAndPrefill({
                      services: nextServices,
                      projectTitle: isAr ? `${chosen.titleAr} — ${agencyName}` : `${chosen.titleEn} — ${agencyName}`,
                      notes: isAr
                        ? `طلب عرض لخدمة ${chosen.titleAr} (${activeMarketProfile.nameAr})`
                        : `Offer inquiry for ${chosen.titleEn} (${activeMarketProfile.nameEn})`,
                    });
                  }}
                  className="inline-flex items-center gap-1.5 px-5 py-2 text-xs font-bold rounded-xl bg-amber-500 hover:bg-amber-400 text-stone-950"
                >
                  <span>{isAr ? 'تعبئة طلب عرض السعر' : 'Pre-Fill Price Offer'}</span>
                  <ForwardIcon className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
    </SlideMotionProvider>
  );
};
