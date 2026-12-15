import React from 'react';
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
} from 'lucide-react';
import type { ProductionProfile } from '../types/marketing';
import type {
  EempBrandSettings,
  StudioAdminSettings,
  TenantBrandIdentity,
} from '../types/enterpriseStudio';
import type { GeneratedGraphicAsset } from '../types/graphicStudio';
import type { OfficeLocationRecord } from '../types/dealsMaps';
import type { UiLanguage } from '../i18n/uiStrings';
import { HomePriceOfferSuite } from './HomePriceOfferSuite';
import { GoogleMapsContactsSection } from './GoogleMapsContactsSection';

interface TenantHomeLandingProps {
  tenant: ProductionProfile;
  allTenants: ProductionProfile[];
  tenantBrand?: TenantBrandIdentity;
  brandSettings: EempBrandSettings;
  savedGraphics: GeneratedGraphicAsset[];
  locations: OfficeLocationRecord[];
  defaultCurrency: StudioAdminSettings['defaultCurrency'];
  surfaceTheme: string;
  isAuthenticated?: boolean;
  uiLang: UiLanguage;
  onChangeUiLang: (lang: UiLanguage) => void;
  onToggleSurfaceTheme: () => void;
  onSwitchTenant: (prod: ProductionProfile) => void;
  onBackToEempHome: () => void;
  onOpenClientPortal: () => void;
  onOpenTenantWorkspace: () => void;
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
  isAuthenticated = false,
  uiLang,
  onChangeUiLang,
  onToggleSurfaceTheme,
  onSwitchTenant,
  onBackToEempHome,
  onOpenClientPortal,
  onOpenTenantWorkspace,
}) => {
  const isAr = uiLang === 'ar';
  const BackIcon = isAr ? ArrowRight : ArrowLeft;
  const ForwardIcon = isAr ? ArrowLeft : ArrowRight;

  const tenantName = isAr ? tenant.nameAr : tenant.nameEn;
  const host = tenant.url.replace(/^https?:\/\//, '').replace(/\/.*$/, '');
  const tenantGraphics = savedGraphics
    .filter((g) => g.tenantSlug === tenant.slug && Boolean(g.imageDataUrl))
    .slice(0, 4);

  const tenantLocations = locations.filter((l) => l.tenantSlug === tenant.slug);
  const platformLocations = locations.filter((l) => l.tenantSlug === '_platform');
  const displayLocations = tenantLocations.length > 0 ? tenantLocations : platformLocations;

  return (
    <div
      data-eemp-landing="true"
      className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100"
    >
      {/* Standardized Public Tenant Home Header — Reference Obsidian & Amber Layout */}
      <header className="sticky top-0 z-30 bg-white/95 dark:bg-[#0e0d0b]/95 backdrop-blur border-b border-slate-200 dark:border-[#242019]">
        <div className="max-w-[1360px] mx-auto px-6 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={onBackToEempHome}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:border-amber-500/50 bg-slate-100 dark:bg-[#161411] border border-slate-200 dark:border-[#2d2820] rounded-xl transition-colors shrink-0"
            >
              <BackIcon className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
              <span className="hidden sm:inline">{isAr ? 'الرئيسية EEMP' : 'EEMP Home'}</span>
            </button>

            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-9 h-9 rounded-xl bg-[#0e0d0b] text-amber-400 font-mono-tabular text-xs font-bold inline-flex items-center justify-center shrink-0 border border-amber-500/75">
                {tenant.nameEn.replace(/[^A-Za-z0-9]/g, '').slice(0, 2).toUpperCase()}
              </div>
              <div className="min-w-0">
                <p className="text-sm font-bold text-slate-900 dark:text-[#f5f2eb] truncate">
                  {tenantName}
                </p>
                <p dir="ltr" className="text-[11px] font-mono-tabular text-slate-500 dark:text-slate-400 truncate">
                  {host}
                </p>
              </div>
            </div>
          </div>

          <nav className="hidden lg:flex items-center gap-6 text-sm font-medium text-slate-600 dark:text-slate-300">
            <a href="#tenant-request-offer" className="hover:text-amber-600 dark:hover:text-amber-400 transition-colors">
              {isAr ? 'طلب عرض سعر' : 'Price Offer'}
            </a>
            <a href="#tenant-services" className="hover:text-amber-600 dark:hover:text-amber-400 transition-colors">
              {isAr ? 'الخدمات والمزايا' : 'Services'}
            </a>
            <a href="#tenant-contacts" className="hover:text-amber-600 dark:hover:text-amber-400 transition-colors">
              {isAr ? 'الخريطة والتواصل' : 'Contacts & Map'}
            </a>
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            <select
              value={tenant.slug}
              onChange={(e) => {
                const target = allTenants.find((t) => t.slug === e.target.value);
                if (target) onSwitchTenant(target);
              }}
              aria-label={isAr ? 'تبديل صفحة المنشأة' : 'Switch Tenant Home'}
              className="hidden md:block px-2.5 py-1.5 text-xs font-semibold bg-slate-100 dark:bg-[#161411] border border-slate-200 dark:border-[#2d2820] rounded-xl text-slate-800 dark:text-slate-100 max-w-[160px]"
            >
              {allTenants.map((t) => (
                <option key={t.slug} value={t.slug}>
                  {isAr ? t.nameAr : t.nameEn}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={() => onChangeUiLang(isAr ? 'en' : 'ar')}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold bg-slate-100 dark:bg-[#161411] border border-slate-200 dark:border-[#2d2820] text-slate-700 dark:text-slate-200 rounded-xl"
            >
              <Languages className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
              <span>{isAr ? 'EN' : 'عربي'}</span>
            </button>

            <button
              type="button"
              onClick={onOpenClientPortal}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold text-stone-950 bg-amber-500 hover:bg-amber-400 rounded-xl transition-colors whitespace-nowrap"
            >
              <UserCircle2 className="w-3.5 h-3.5" />
              <span>{isAr ? 'بوابة العملاء' : 'Client Portal'}</span>
            </button>
          </div>
        </div>

        {/* Sub-Bar: Direct Customer Link + Theme Switch */}
        <div className="border-t border-slate-200/80 dark:border-[#201c16] bg-slate-50/90 dark:bg-[#11100d]/95">
          <div className="max-w-[1360px] mx-auto px-6 py-2 flex items-center justify-between gap-4 text-xs text-slate-500 dark:text-slate-400 overflow-hidden">
            <div className="flex flex-wrap items-center gap-x-5 gap-y-1 min-w-0">
              <a href="#tenant-request-offer" className="hover:text-amber-600 dark:hover:text-amber-400 font-medium whitespace-nowrap">
                {isAr ? `حساب عميل مباشر لدى ${tenantName}` : `Direct Customer Account · ${tenantName}`}
              </a>
              <button
                type="button"
                onClick={onOpenTenantWorkspace}
                className="inline-flex items-center gap-1 hover:text-amber-600 dark:hover:text-amber-400 font-medium whitespace-nowrap"
              >
                {!isAuthenticated && <Lock className="w-3 h-3 shrink-0 opacity-75" />}
                <span>{isAr ? 'مساحة عمل الفريق' : 'Team Workspace'}</span>
              </button>
            </div>
            <button
              type="button"
              onClick={onToggleSurfaceTheme}
              aria-label={isAr ? 'تبديل المظهر' : 'Toggle theme'}
              className="inline-flex items-center gap-1 p-1 rounded-lg bg-white dark:bg-[#1a1713] border border-slate-200 dark:border-[#2f2920] shrink-0"
            >
              <span
                className={`w-5 h-5 rounded-md inline-flex items-center justify-center ${
                  surfaceTheme === 'light' ? 'bg-amber-500 text-stone-950' : 'text-slate-400'
                }`}
              >
                <Sun className="w-3 h-3" />
              </span>
              <span
                className={`w-5 h-5 rounded-md inline-flex items-center justify-center ${
                  surfaceTheme !== 'light' ? 'bg-amber-500 text-stone-950' : 'text-slate-500'
                }`}
              >
                <Moon className="w-3 h-3" />
              </span>
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-[1360px] mx-auto px-6">
        {/* 1. Standardized Tenant Public Hero */}
        <section className="py-10 lg:py-14">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
            <div className="lg:col-span-7 flex flex-col justify-between space-y-6 py-2">
              <div className="space-y-4">
                <p className="text-xs sm:text-sm font-semibold text-amber-600 dark:text-amber-400 inline-flex items-center gap-2">
                  <Building2 className="w-3.5 h-3.5" />
                  <span>
                    {isAr
                      ? `الصفحة الرئيسية الرسمية · ${tenant.sectorAr}`
                      : `Official Tenant Home · ${tenant.sectorEn}`}
                  </span>
                </p>

                <h1 className="text-[clamp(2.25rem,3.8vw,3.45rem)] font-extrabold tracking-tight leading-[1.12] text-slate-950 dark:text-[#f5f2eb] text-balance">
                  {tenantName}
                </h1>

                <p className="text-base text-slate-600 dark:text-slate-400 leading-relaxed max-w-2xl">
                  {(isAr ? tenantBrand?.tagline?.ar : tenantBrand?.tagline?.en) ||
                    (isAr ? tenant.summaryAr : tenant.summaryEn)}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-3 pt-2">
                <a
                  href="#tenant-request-offer"
                  className="inline-flex items-center gap-2 px-6 py-3.5 text-sm font-bold text-stone-950 bg-amber-500 hover:bg-amber-400 rounded-xl transition-colors whitespace-nowrap"
                >
                  <Sparkles className="w-4 h-4" />
                  <span>
                    {isAr
                      ? `اطلب عرض سعر مباشر من ${tenantName}`
                      : `Request Direct Price Offer`}
                  </span>
                </a>
                <button
                  type="button"
                  onClick={onOpenTenantWorkspace}
                  className="inline-flex items-center gap-2 px-6 py-3.5 text-sm font-semibold text-slate-800 dark:text-slate-100 bg-white dark:bg-[#161411] border border-slate-300 dark:border-[#322c23] hover:border-amber-500/60 rounded-xl transition-colors whitespace-nowrap"
                >
                  {!isAuthenticated && <Lock className="w-3.5 h-3.5 shrink-0 opacity-75" />}
                  <span>{isAr ? 'دخول مساحة عمل الفريق' : 'Team Workspace'}</span>
                  <ForwardIcon className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="lg:col-span-5 bg-white dark:bg-[#161411] border border-slate-200 dark:border-[#2a251f] rounded-2xl p-6 flex flex-col justify-between space-y-4">
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-amber-600 dark:text-amber-400">
                    {isAr ? 'نطاقات وأسواق العمل' : 'Markets & Presence'}
                  </span>
                  <span dir="ltr" className="text-xs font-mono-tabular text-slate-500 dark:text-slate-400 inline-flex items-center gap-1">
                    <Globe className="w-3.5 h-3.5 text-amber-500" />
                    {host}
                  </span>
                </div>
                <div className="flex flex-wrap gap-2">
                  {tenant.targetMarkets.map((mkt) => (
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
                      `حساب عميل مباشر خاص بـ ${tenantName} فور إرسال طلب عرض السعر`,
                      'عروض أسعار رسمية بصيغ PDF و Excel مع اعتماد إلكتروني',
                      'دردشة مباشرة لكل طلب مع دعم الصور والملفات والكاميرا',
                    ]
                  : [
                      `Instant Direct Customer Account registered with ${tenantName}`,
                      'Official itemized quotations with PDF & Excel export',
                      'Dedicated In-App Chat per price offer request with attachments',
                    ]
                ).map((item, idx) => (
                  <li key={idx} className="flex items-start gap-2">
                    <Check className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </section>

        {/* 2. TENANT DIRECT CUSTOMER ACCOUNT & REQUEST FOR PRICE OFFER SUITE */}
        <HomePriceOfferSuite
          scope="tenant"
          tenantSlug={tenant.slug}
          tenantNameEn={tenant.nameEn}
          tenantNameAr={tenant.nameAr}
          uiLang={uiLang}
          defaultCurrency={defaultCurrency}
          contactEmail={brandSettings.supportEmail}
          whatsappNumber={brandSettings.salesWhatsapp}
          sectionId="tenant-request-offer"
        />

        {/* 3. Tenant Services & Creative Gallery (if any) */}
        <section
          id="tenant-services"
          className="py-14 border-t border-slate-200 dark:border-slate-800 space-y-6"
        >
          <div className="space-y-1">
            <p className="text-xs font-semibold text-teal-700 dark:text-teal-400">
              {isAr ? 'خدمات وحلول المنشأة' : 'Tenant Solutions & Deliverables'}
            </p>
            <h2 className="text-2xl font-bold text-slate-900 dark:text-slate-50">
              {isAr ? `ماذا نقدم لعملائنا في ${tenantName}` : `What ${tenantName} Delivers`}
            </h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            {(isAr
              ? [
                  {
                    title: 'عروض أسعار مخصصة وسريعة',
                    desc: 'نستقبل متطلباتك ونعد عرض سعر مفصل مع جدول زمني واضح وقابل للتصدير بصيغة PDF و Excel.',
                  },
                  {
                    title: 'تواصل مباشر لكل طلب',
                    desc: 'غرفة محادثة داخلية مخصصة لكل عرض سعر مع إمكانية إرسال المستندات والصور مباشرة.',
                  },
                  {
                    title: 'تنفيذ متكامل ومتابعة واضحة',
                    desc: 'حساب عميل مباشر دائم يتيح لك متابعة كل طلباتك واعتماد العقود والمخرجات بسهولة.',
                  },
                ]
              : [
                  {
                    title: 'Tailored Itemized Quotations',
                    desc: 'Submit your goals and receive a clear, itemized proposal exportable in branded PDF and Excel.',
                  },
                  {
                    title: 'Dedicated Request-Level Chat',
                    desc: 'Every price offer request gets its own persistent in-app chat supporting PDFs, photos, and camera scans.',
                  },
                  {
                    title: 'Permanent Direct Customer Portal',
                    desc: 'Manage multiple requests, review quotes, and approve contracts under one permanent Customer ID.',
                  },
                ]
            ).map((card, i) => (
              <div
                key={i}
                className="p-6 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-2"
              >
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">{card.title}</h3>
                <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                  {card.desc}
                </p>
              </div>
            ))}
          </div>

          {isAuthenticated && tenantGraphics.length > 0 && (
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 pt-2">
              {tenantGraphics.map((gfx) => (
                <div
                  key={gfx.id}
                  className="aspect-[4/3] rounded-xl overflow-hidden border border-slate-200 dark:border-slate-800 bg-slate-900"
                >
                  <img
                    src={gfx.imageDataUrl}
                    alt={gfx.title}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                </div>
              ))}
            </div>
          )}
        </section>

        {/* 4. Tenant Contacts & Google Maps */}
        <section
          id="tenant-contacts"
          className="py-14 border-t border-slate-200 dark:border-slate-800"
        >
          <GoogleMapsContactsSection
            locations={displayLocations}
            productions={[tenant]}
            uiLang={uiLang}
            mode="landing"
          />
        </section>
      </main>

      <footer className="border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 mt-10">
        <div className="max-w-[1360px] mx-auto px-6 py-8 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-slate-500 dark:text-slate-400">
          <p>
            © 2026 {tenantName} · {isAr ? 'مدعوم بواسطة EEMP' : 'Powered by EEMP'}
          </p>
          <button
            type="button"
            onClick={onBackToEempHome}
            className="font-semibold text-teal-700 dark:text-teal-400 hover:underline"
          >
            {isAr ? 'العودة إلى الرئيسية EEMP' : 'Back to EEMP Main Home'}
          </button>
        </div>
      </footer>
    </div>
  );
};
