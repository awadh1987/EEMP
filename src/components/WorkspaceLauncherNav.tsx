import React, { useEffect, useRef, useState } from 'react';
import {
  Activity,
  BookMarked,
  BookOpen,
  Briefcase,
  Building2,
  ChevronDown,
  CreditCard,
  DatabaseBackup,
  FileSignature,
  FileSpreadsheet,
  Globe,
  GraduationCap,
  Hash,
  Headphones,
  History,
  Home,
  Image as ImageIcon,
  Landmark,
  Languages,
  Layers,
  LayoutDashboard,
  LayoutGrid,
  Lock,
  LogIn,
  LogOut,
  MapPin,
  Megaphone,
  MessageSquare,
  Moon,
  Network,
  Palette,
  Plus,
  Rocket,
  Search,
  Shield,
  SlidersHorizontal,
  Sparkles,
  Sun,
  Target,
  UserCheck,
  UserCircle2,
  Users,
  X,
} from 'lucide-react';
import type { UiDictionary, UiLanguage } from '../i18n/uiStrings';
import type { ProductionProfile } from '../types/marketing';
import type {
  AdminUserProfile,
  EempBrandSettings,
  PortalRegisteredUser,
  TenantBrandIdentity,
} from '../types/enterpriseStudio';
import type {
  StudioAccentTheme,
  StudioAuroraPalette,
  StudioLightLineMode,
  StudioSurfaceTheme,
  TenantLightLineSetting,
} from '../types/endToEnd';
import { EempBrandMark } from './EempBrandMark';
import { isSafeImageDataUrl } from '../utils/imageUpload';

export type WorkspaceViewId =
  | 'home'
  | 'tenantHome'
  | 'overview'
  | 'e2ePlatform'
  | 'directAgency'
  | 'idControlHub'
  | 'studio'
  | 'graphics'
  | 'brand'
  | 'campaigns'
  | 'media'
  | 'funnel'
  | 'portal'
  | 'clientAuth'
  | 'learning'
  | 'manual'
  | 'library'
  | 'admin'
  | 'concierge'
  | 'domains'
  | 'commerce'
  | 'accounting'
  | 'commsInfra'
  | 'docsCycle'
  | 'tenantUsers'
  | 'proposalsHub'
  | 'locationsMap'
  | 'analyticsHub'
  | 'historyHub'
  | 'backupsHub'
  | 'templatesHub';

interface WorkspaceLauncherNavProps {
  workspaceView: WorkspaceViewId;
  uiLang: UiLanguage;
  t: UiDictionary;
  brandSettings: EempBrandSettings;
  productions: ProductionProfile[];
  selectedProduction: ProductionProfile;
  brandsBySlug: Record<string, TenantBrandIdentity>;
  surfaceTheme: StudioSurfaceTheme;
  accentTheme: StudioAccentTheme;
  accentOptions: Array<{ id: StudioAccentTheme; label: string; labelAr: string; swatch: string }>;
  glassEnabled: boolean;
  glassOpacity: number;
  auroraPalette: StudioAuroraPalette;
  auroraMotion: boolean;
  eempLightLineMode: StudioLightLineMode;
  activeTenantLightLineSetting: TenantLightLineSetting;
  effectiveLightLineMode: StudioLightLineMode;
  isSessionActive: boolean;
  canSwitchTenants?: boolean;
  isSuperAdmin?: boolean;
  authLoading: boolean;
  isGenerating: boolean;
  activeAdminProfile: AdminUserProfile;
  clientUser: PortalRegisteredUser | null;
  firebaseUserLabel: string | null;
  onSelectView: (view: WorkspaceViewId) => void;
  onSelectProduction: (prod: ProductionProfile) => void;
  onAddProduction: () => void;
  onOpenCommandPalette: () => void;
  onChangeUiLang: (lang: UiLanguage) => void;
  onChangeSurfaceTheme: (s: StudioSurfaceTheme) => void;
  onChangeAccentTheme: (a: StudioAccentTheme) => void;
  onChangeGlassEnabled: (v: boolean) => void;
  onChangeGlassOpacity: (n: number) => void;
  onChangeAuroraPalette: (p: StudioAuroraPalette) => void;
  onChangeAuroraMotion: (v: boolean) => void;
  onCycleNextGenTheme: () => void;
  onChangeEempLightLineMode: (mode: StudioLightLineMode) => void;
  onChangeTenantLightLineMode: (tenantSlug: string, setting: TenantLightLineSetting) => void;
  onSignIn: () => void;
  onSignOut: () => void;
  onPrimaryAction: () => void;
}

export const WorkspaceLauncherNav: React.FC<WorkspaceLauncherNavProps> = ({
  workspaceView,
  uiLang,
  t,
  brandSettings,
  productions,
  selectedProduction,
  surfaceTheme,
  accentTheme,
  accentOptions,
  glassEnabled,
  glassOpacity,
  auroraPalette,
  auroraMotion,
  eempLightLineMode,
  activeTenantLightLineSetting,
  effectiveLightLineMode,
  isSessionActive,
  canSwitchTenants = false,
  isSuperAdmin = false,
  authLoading,
  isGenerating,
  activeAdminProfile,
  clientUser,
  firebaseUserLabel,
  onSelectView,
  onSelectProduction,
  onAddProduction,
  onOpenCommandPalette,
  onChangeUiLang,
  onChangeSurfaceTheme,
  onChangeAccentTheme,
  onChangeGlassEnabled,
  onChangeGlassOpacity,
  onChangeAuroraPalette,
  onChangeAuroraMotion,
  onCycleNextGenTheme,
  onChangeEempLightLineMode,
  onChangeTenantLightLineMode,
  onSignIn,
  onSignOut,
  onPrimaryAction,
}) => {
  const isAr = uiLang === 'ar';
  const [launcherOpen, setLauncherOpen] = useState(false);
  const [tenantMenuOpen, setTenantMenuOpen] = useState(false);
  const [prefsOpen, setPrefsOpen] = useState(false);
  const [lightScope, setLightScope] = useState<'eemp' | 'tenant'>('eemp');
  const navRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const onOutsideClick = (e: MouseEvent) => {
      if (navRef.current && !navRef.current.contains(e.target as Node)) {
        setLauncherOpen(false);
        setTenantMenuOpen(false);
        setPrefsOpen(false);
      }
    };
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setLauncherOpen(false);
        setTenantMenuOpen(false);
        setPrefsOpen(false);
      }
    };
    document.addEventListener('mousedown', onOutsideClick);
    window.addEventListener('keydown', onEsc);
    return () => {
      document.removeEventListener('mousedown', onOutsideClick);
      window.removeEventListener('keydown', onEsc);
    };
  }, []);

  const jumpTo = (view: WorkspaceViewId) => {
    onSelectView(view);
    setLauncherOpen(false);
    setTenantMenuOpen(false);
    setPrefsOpen(false);
  };

  const launcherGroups: Array<{
    titleEn: string;
    titleAr: string;
    items: Array<{ id: WorkspaceViewId; label: string; icon: typeof Sparkles }>;
  }> = [
    {
      titleEn: 'End-to-End & AI Studios',
      titleAr: 'التسويق المتكامل والاستوديوهات الذكية',
      items: [
        { id: 'e2ePlatform', label: t.nav.e2ePlatform, icon: Rocket },
        { id: 'templatesHub', label: t.nav.templatesHub, icon: Layers },
        { id: 'brand', label: t.nav.brand, icon: Palette },
        { id: 'studio', label: t.nav.studio, icon: Sparkles },
        { id: 'media', label: t.nav.media, icon: Globe },
        { id: 'graphics', label: t.nav.graphics, icon: ImageIcon },
        { id: 'campaigns', label: t.nav.campaigns, icon: Megaphone },
      ],
    },
    {
      titleEn: 'Direct Agency, Deals & Maps',
      titleAr: 'العملاء المباشرون والعروض والخرائط',
      items: [
        { id: 'directAgency', label: t.nav.directAgency, icon: Building2 },
        { id: 'proposalsHub', label: t.nav.proposalsHub, icon: FileSignature },
        { id: 'portal', label: t.nav.portal, icon: Briefcase },
        { id: 'clientAuth', label: t.nav.clientAuth, icon: UserCircle2 },
        { id: 'funnel', label: t.nav.funnel, icon: Target },
        { id: 'locationsMap', label: t.nav.locationsMap, icon: MapPin },
        { id: 'concierge', label: t.nav.concierge, icon: Headphones },
      ],
    },
    {
      titleEn: 'ID Engine, Analytics & Backups',
      titleAr: 'محرك المعرفات والتحليلات والنسخ',
      items: [
        { id: 'idControlHub', label: t.nav.idControlHub, icon: Hash },
        { id: 'analyticsHub', label: t.nav.analyticsHub, icon: Activity },
        { id: 'historyHub', label: t.nav.historyHub, icon: History },
        { id: 'backupsHub', label: t.nav.backupsHub, icon: DatabaseBackup },
        { id: 'overview', label: t.nav.overview, icon: LayoutDashboard },
        { id: 'library', label: t.nav.library, icon: BookMarked },
        { id: 'home', label: t.nav.home, icon: Home },
        {
          id: 'tenantHome',
          label: isAr ? 'الصفحة الرئيسية للوكالة' : 'Agency Home Page',
          icon: Globe,
        },
      ],
    },
    {
      titleEn: 'Platform Infra, Finance & Admin',
      titleAr: 'البنية التحتية والمحاسبة والإدارة',
      items: [
        { id: 'commsInfra', label: t.nav.commsInfra, icon: MessageSquare },
        { id: 'docsCycle', label: t.nav.docsCycle, icon: FileSpreadsheet },
        { id: 'tenantUsers', label: t.nav.tenantUsers, icon: Users },
        { id: 'domains', label: t.nav.domains, icon: Network },
        { id: 'commerce', label: t.nav.commerce, icon: CreditCard },
        { id: 'accounting', label: t.nav.accounting, icon: Landmark },
        { id: 'learning', label: t.nav.learning, icon: GraduationCap },
        { id: 'manual', label: t.nav.manual, icon: BookOpen },
        ...(isSuperAdmin ? [{ id: 'admin' as WorkspaceViewId, label: t.nav.admin, icon: Shield }] : []),
      ],
    },
  ];

  // 5 clean single-line direct links (strict 3-zone top bar contract, zero stacked beams)
  const topLinks: Array<{ id: WorkspaceViewId; en: string; ar: string }> = [
    { id: 'e2ePlatform', en: 'End-to-End', ar: 'التسويق المتكامل' },
    { id: 'directAgency', en: 'Direct Quotes', ar: 'عروض مباشرة' },
    { id: 'idControlHub', en: 'ID Engine', ar: 'محرك المعرفات' },
    { id: 'proposalsHub', en: 'Proposals', ar: 'العروض' },
    { id: 'analyticsHub', en: 'Visitors', ar: 'الزوار' },
  ];

  const primaryCtaLabel =
    workspaceView === 'studio'
      ? isGenerating
        ? t.topBar.generating
        : t.topBar.generatePlan
      : workspaceView === 'templatesHub'
      ? isAr
        ? 'مولد الجرافيك'
        : 'Graphic Studio'
      : isAr
      ? 'قوالب AI'
      : 'AI Templates';

  return (
    <div ref={navRef} className="sticky top-0 z-30 no-print">
      {/* Single Clean 3-Zone Top Navigation Bar (No Left Beam, No Stacked Second Tab Bar) */}
      <header className="eemp-glass-surface h-16 bg-white/92 dark:bg-slate-900/92 backdrop-blur-md border-b border-slate-200 dark:border-slate-800 px-4 sm:px-6">
        <div className="max-w-[1400px] mx-auto h-full flex items-center justify-between gap-4 sm:gap-8">
          {/* Zone 1: Brand + Workspace Apps Launcher + Active Tenant Selector */}
          <div className="flex items-center gap-2.5 sm:gap-3.5 min-w-0 shrink-0">
            <button
              type="button"
              onClick={() => jumpTo('home')}
              className="shrink-0 text-start"
              title={isAr ? 'العودة للصفحة الرئيسية' : 'Back to Home'}
            >
              <EempBrandMark brand={brandSettings} uiLang={uiLang} size="sm" showTagline={false} />
            </button>

            <span className="text-slate-300 dark:text-slate-700 hidden sm:inline" aria-hidden="true">
              /
            </span>

            {/* Apps Mega-Menu Launcher Trigger */}
            <button
              type="button"
              onClick={() => {
                setLauncherOpen((v) => !v);
                setTenantMenuOpen(false);
                setPrefsOpen(false);
              }}
              aria-expanded={launcherOpen}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                launcherOpen
                  ? 'bg-slate-900 dark:bg-teal-700 text-white'
                  : 'text-slate-700 dark:text-slate-200 bg-slate-100/90 dark:bg-slate-800/90 hover:bg-slate-200 dark:hover:bg-slate-700'
              }`}
            >
              <LayoutGrid className="w-3.5 h-3.5 shrink-0" />
              <span>{isAr ? 'الوحدات' : 'Studio Apps'}</span>
              <ChevronDown className="w-3 h-3 opacity-70" />
            </button>

            {/* Compact Tenant Switcher Dropdown (Super-Admin only; locked badge for tenant accounts) */}
            {canSwitchTenants ? (
              <div className="relative">
                <button
                  type="button"
                  onClick={() => {
                    setTenantMenuOpen((v) => !v);
                    setLauncherOpen(false);
                    setPrefsOpen(false);
                  }}
                  aria-expanded={tenantMenuOpen}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors max-w-[155px] sm:max-w-[200px]"
                >
                  <span className="truncate">
                    {isAr ? selectedProduction.nameAr : selectedProduction.nameEn}
                  </span>
                  <ChevronDown className="w-3 h-3 shrink-0 opacity-60" />
                </button>

                {tenantMenuOpen && (
                  <div className="absolute start-0 mt-2 w-72 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-2xl p-2 z-50">
                    <div className="px-2.5 py-1.5 flex items-center justify-between text-[11px] text-slate-500">
                      <span>{isAr ? 'الوكالات المسجّلة (<slug>)' : 'Registered Agencies (<slug>)'}</span>
                      <button
                        type="button"
                        onClick={() => {
                          setTenantMenuOpen(false);
                          onAddProduction();
                        }}
                        className="inline-flex items-center gap-1 font-semibold text-teal-700 dark:text-teal-300 hover:underline"
                      >
                        <Plus className="w-3 h-3" />
                        <span>{isAr ? 'إضافة' : 'New'}</span>
                      </button>
                    </div>
                    <div className="max-h-72 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800/70">
                      {productions.map((prod) => {
                        const active = prod.slug === selectedProduction.slug;
                        return (
                          <button
                            key={prod.slug}
                            type="button"
                            onClick={() => {
                              onSelectProduction(prod);
                              setTenantMenuOpen(false);
                            }}
                            className={`w-full px-2.5 py-2 text-start rounded-lg transition-colors flex items-center justify-between gap-2 ${
                              active
                                ? 'bg-teal-50 dark:bg-teal-950/60 text-teal-900 dark:text-teal-100'
                                : 'hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300'
                            }`}
                          >
                            <div className="min-w-0">
                              <div className="text-xs font-semibold truncate">
                                {isAr ? prod.nameAr : prod.nameEn}
                              </div>
                              <div className="text-[10px] font-mono-tabular text-slate-400 truncate">
                                {prod.slug}
                              </div>
                            </div>
                            {active && (
                              <span className="text-[10px] font-semibold text-teal-700 dark:text-teal-300 shrink-0">
                                {isAr ? 'نشط' : 'Active'}
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <div
                title={isAr ? 'مساحة عمل الوكالة المربوطة بحسابك' : 'Authorized agency workspace'}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold text-teal-800 dark:text-teal-200 bg-teal-50/80 dark:bg-teal-950/40 border border-teal-200/80 dark:border-teal-800/70 rounded-lg max-w-[165px] sm:max-w-[210px]"
              >
                <Lock className="w-3 h-3 shrink-0 opacity-75" />
                <span className="truncate">
                  {isAr ? selectedProduction.nameAr : selectedProduction.nameEn}
                </span>
              </div>
            )}

            {/* Compact Role & Scope Header Badge */}
            <div
              title={
                isAr
                  ? `الدور النشط ونطاق قاعدة البيانات المعزولة: ${selectedProduction.slug}`
                  : `Active role & isolated workspace scope: ${selectedProduction.slug}`
              }
              className="hidden md:inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-semibold rounded-lg bg-slate-100 dark:bg-slate-800/90 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 shrink-0"
            >
              <span className="text-teal-700 dark:text-teal-300">
                {isSuperAdmin
                  ? isAr
                    ? '[مدير النظام العام]'
                    : '[Super-Admin]'
                  : clientUser?.role === 'tenant_admin' ||
                    clientUser?.role === 'strategist' ||
                    clientUser?.role === 'designer' ||
                    clientUser?.role === 'sales_manager'
                  ? isAr
                    ? `[إدارة الوكالة: ${selectedProduction.slug}]`
                    : `[Agency Admin: ${selectedProduction.slug}]`
                  : clientUser
                  ? isAr
                    ? `[بوابة العميل: ${selectedProduction.slug}]`
                    : `[Customer Portal: ${selectedProduction.slug}]`
                  : isAr
                  ? `[مساحة العمل: ${selectedProduction.slug}]`
                  : `[Workspace: ${selectedProduction.slug}]`}
              </span>
            </div>
          </div>

          {/* Zone 2: Clean Single-Line Text Links (No Capsules, No Wrapping) */}
          <nav
            aria-label="Primary workspace navigation"
            className="hidden lg:flex items-center gap-6 text-sm font-medium"
          >
            {topLinks.map((link) => {
              const active = workspaceView === link.id;
              return (
                <button
                  key={link.id}
                  type="button"
                  onClick={() => jumpTo(link.id)}
                  className={`whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors ${
                    active
                      ? 'border-teal-600 text-slate-950 dark:text-white font-semibold'
                      : 'border-transparent text-slate-600 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white hover:border-slate-300 dark:hover:border-slate-700'
                  }`}
                >
                  {isAr ? link.ar : link.en}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: Quick Jump + Theme/Account Popover + Single Primary CTA */}
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onOpenCommandPalette}
              title={isAr ? 'بحث سريع (⌘K)' : 'Quick Search (⌘K)'}
              aria-label={isAr ? 'بحث سريع' : 'Quick Search'}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white bg-slate-100/80 dark:bg-slate-800/80 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <Search className="w-3.5 h-3.5" />
              <kbd className="hidden sm:inline font-mono-tabular text-[10px]">⌘K</kbd>
            </button>

            <button
              type="button"
              onClick={() => onChangeUiLang(isAr ? 'en' : 'ar')}
              aria-label={isAr ? 'Switch to English' : 'التبديل للعربية'}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white bg-slate-100/80 dark:bg-slate-800/80 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <Languages className="w-3.5 h-3.5" />
              <span>{isAr ? 'EN' : 'عربي'}</span>
            </button>

            {/* 1-Click Dark / Light Theme Toggle */}
            <button
              type="button"
              onClick={onCycleNextGenTheme}
              title={
                surfaceTheme === 'light'
                  ? isAr
                    ? 'التبديل إلى المظهر الداكن'
                    : 'Switch to Dark Theme'
                  : isAr
                  ? 'التبديل إلى المظهر الفاتح'
                  : 'Switch to Light Theme'
              }
              aria-label={isAr ? 'تبديل المظهر الداكن والفاتح' : 'Toggle Dark and Light Theme'}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-100 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 rounded-lg transition-colors shrink-0"
            >
              {surfaceTheme === 'light' ? (
                <Sun className="w-3.5 h-3.5 text-teal-700 shrink-0" />
              ) : (
                <Moon className="w-3.5 h-3.5 text-teal-400 shrink-0" />
              )}
              <span className="hidden xl:inline whitespace-nowrap text-[11px]">
                {surfaceTheme === 'light'
                  ? isAr
                    ? 'فاتح'
                    : 'Light'
                  : isAr
                  ? 'داكن'
                  : 'Dark'}
              </span>
            </button>

            {/* Theme & Account Popover */}
            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setPrefsOpen((v) => !v);
                  setLauncherOpen(false);
                  setTenantMenuOpen(false);
                }}
                aria-label={isAr ? 'المظهر والحساب' : 'Theme and account settings'}
                className="inline-flex items-center gap-1.5 p-1.5 sm:px-2.5 sm:py-1.5 text-xs text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg transition-colors shrink-0"
              >
                {isSafeImageDataUrl(activeAdminProfile.avatarDataUrl) ? (
                  <img
                    src={activeAdminProfile.avatarDataUrl}
                    alt={activeAdminProfile.fullNameEn}
                    referrerPolicy="no-referrer"
                    className="w-5 h-5 rounded-full object-cover"
                  />
                ) : (
                  <SlidersHorizontal className="w-3.5 h-3.5" />
                )}
              </button>

              {prefsOpen && (
                <div className="eemp-glass-surface absolute end-0 mt-2 w-[320px] max-h-[82vh] overflow-y-auto bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl p-4 space-y-4 z-50">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                      {isAr ? 'المظهر والهوية (EEMP)' : 'EEMP Appearance'}
                    </span>
                    <button
                      type="button"
                      onClick={() => setPrefsOpen(false)}
                      className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  {/* Clean Dark & Light Theme Selector */}
                  <div className="space-y-2">
                    <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                      {isAr ? 'وضع العرض' : 'Theme Mode'}
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      {(
                        [
                          {
                            id: 'dark',
                            en: 'Dark Theme',
                            ar: 'المظهر الداكن',
                            icon: Moon,
                          },
                          {
                            id: 'light',
                            en: 'Light Theme',
                            ar: 'المظهر الفاتح',
                            icon: Sun,
                          },
                        ] as const
                      ).map((themeItem) => {
                        const IconComp = themeItem.icon;
                        const active =
                          themeItem.id === 'dark'
                            ? surfaceTheme !== 'light'
                            : surfaceTheme === 'light';
                        return (
                          <button
                            key={themeItem.id}
                            type="button"
                            onClick={() => onChangeSurfaceTheme(themeItem.id)}
                            className={`flex items-center gap-2 px-3 py-2.5 rounded-xl border text-xs font-semibold transition-all ${
                              active
                                ? 'border-teal-600 bg-teal-50 dark:bg-teal-950/50 text-teal-900 dark:text-teal-200'
                                : 'border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                            }`}
                          >
                            <IconComp className="w-4 h-4 text-teal-600 dark:text-teal-400 shrink-0" />
                            <span className="truncate">{isAr ? themeItem.ar : themeItem.en}</span>
                          </button>
                        );
                      })}
                    </div>

                    {/* Official Two-Color Brand Swatch Indicator */}
                    <div className="flex items-center justify-between px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-800 text-[11px]">
                      <span className="text-slate-600 dark:text-slate-300 font-medium">
                        {isAr ? 'هوية EEMP (لونان)' : 'EEMP Two-Color Brand'}
                      </span>
                      <div className="flex items-center gap-1.5">
                        <span
                          className="w-4 h-4 rounded-full border border-white/40 shadow-xs"
                          style={{ backgroundColor: '#0f766e' }}
                          title="Executive Teal (#0F766E)"
                        />
                        <span
                          className="w-4 h-4 rounded-full border border-slate-400/50 shadow-xs"
                          style={{ backgroundColor: '#0f172a' }}
                          title="Deep Slate (#0F172A)"
                        />
                      </div>
                    </div>
                  </div>

                  {/* Glass Transparency */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <label className="inline-flex items-center gap-1.5 text-slate-600 dark:text-slate-300 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={glassEnabled}
                          onChange={(e) => onChangeGlassEnabled(e.target.checked)}
                          className="rounded border-slate-300 text-teal-600"
                        />
                        <span>{isAr ? 'الشفافية الزجاجية' : 'Liquid Glass Transparency'}</span>
                      </label>
                      <span className="font-mono-tabular text-[11px] text-slate-400">
                        {glassEnabled ? `${100 - glassOpacity}%` : 'Off'}
                      </span>
                    </div>
                    {glassEnabled && (
                      <input
                        type="range"
                        min={48}
                        max={96}
                        value={glassOpacity}
                        onChange={(e) => onChangeGlassOpacity(Number(e.target.value))}
                        className="w-full accent-teal-600 h-1.5 rounded-lg cursor-pointer"
                      />
                    )}
                  </div>

                  {/* Optional Light-Hover & Cards Cycle Light-Line Theme (EEMP & Per-Tenant) */}
                  <div className="pt-2.5 border-t border-slate-100 dark:border-slate-800 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-medium text-slate-700 dark:text-slate-200 truncate">
                        {isAr ? 'توهج التمرير وخط البطاقات' : 'Light-Hover & Cycle Line'}
                      </span>
                      <div className="inline-flex items-center p-0.5 bg-slate-100 dark:bg-slate-800 rounded-md text-[10px] font-medium shrink-0">
                        <button
                          type="button"
                          onClick={() => setLightScope('eemp')}
                          className={`px-1.5 py-0.5 rounded transition-colors whitespace-nowrap ${
                            lightScope === 'eemp'
                              ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white'
                              : 'text-slate-500 dark:text-slate-400'
                          }`}
                        >
                          EEMP
                        </button>
                        <button
                          type="button"
                          onClick={() => setLightScope('tenant')}
                          className={`px-1.5 py-0.5 rounded transition-colors whitespace-nowrap max-w-[84px] truncate ${
                            lightScope === 'tenant'
                              ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white'
                              : 'text-slate-500 dark:text-slate-400'
                          }`}
                        >
                          {isAr ? selectedProduction.nameAr : selectedProduction.nameEn}
                        </button>
                      </div>
                    </div>

                    {lightScope === 'tenant' && (
                      <button
                        type="button"
                        onClick={() => onChangeTenantLightLineMode(selectedProduction.slug, 'inherit')}
                        className={`w-full px-2 py-1 text-[11px] font-medium rounded-md border text-start transition-colors flex items-center justify-between ${
                          activeTenantLightLineSetting === 'inherit'
                            ? 'border-teal-600 bg-teal-50/70 dark:bg-teal-950/40 text-teal-900 dark:text-teal-200'
                            : 'border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                        }`}
                      >
                        <span>{isAr ? 'اتباع ثيم EEMP الافتراضي' : 'Inherit EEMP Default'}</span>
                        <span className="font-mono-tabular text-[10px] opacity-75">
                          {eempLightLineMode === 'off'
                            ? isAr
                              ? 'إيقاف'
                              : 'Off'
                            : eempLightLineMode === 'hover_spotlight'
                            ? isAr
                              ? 'توهج'
                              : 'Hover'
                            : eempLightLineMode === 'cycle_hover'
                            ? isAr
                              ? 'دوران'
                              : 'Cycle'
                            : eempLightLineMode === 'prism_spectrum'
                            ? isAr
                              ? 'طيف متعدد'
                              : 'Prism'
                            : isAr
                            ? 'دائم'
                            : 'Always'}
                        </span>
                      </button>
                    )}

                    <div className="grid grid-cols-2 gap-1">
                      {(
                        [
                          { id: 'cycle_hover', en: 'Cycle + Hover', ar: 'خط متوهج بالتمرير', span2: false },
                          { id: 'cycle_always', en: 'Always Cycle', ar: 'خط ضوئي دائم', span2: false },
                          { id: 'hover_spotlight', en: 'Light Hover', ar: 'توهج التمرير', span2: false },
                          { id: 'off', en: 'Off (Static)', ar: 'إيقاف (ثابت)', span2: false },
                        ] as const
                      ).map((opt) => {
                        const isSelected =
                          lightScope === 'eemp'
                            ? eempLightLineMode === opt.id
                            : activeTenantLightLineSetting === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() =>
                              lightScope === 'eemp'
                                ? onChangeEempLightLineMode(opt.id)
                                : onChangeTenantLightLineMode(selectedProduction.slug, opt.id)
                            }
                            className={`px-2 py-1.5 text-[11px] font-medium rounded-md border transition-colors truncate flex items-center justify-center gap-1.5 ${
                              isSelected
                                ? 'border-teal-600 bg-teal-50/80 dark:bg-teal-950/50 text-teal-900 dark:text-teal-200'
                                : 'border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                            }`}
                          >
                            <span>{isAr ? opt.ar : opt.en}</span>
                          </button>
                        );
                      })}
                    </div>

                    <div className="text-[10px] text-slate-500 dark:text-slate-400">
                      {isAr ? 'الوضع النشط حالياً:' : 'Active now:'}{' '}
                      <span className="font-semibold text-slate-700 dark:text-slate-200">
                        {effectiveLightLineMode === 'off'
                          ? isAr
                            ? 'ثابت (بدون توهج)'
                            : 'Static (Off)'
                          : effectiveLightLineMode === 'hover_spotlight'
                          ? isAr
                            ? 'توهج التمرير التفاعلي'
                            : 'Light-Hover Spotlight'
                          : effectiveLightLineMode === 'cycle_hover'
                          ? isAr
                            ? 'توهج التمرير + خط البطاقات الدوار'
                            : 'Light-Hover + Card Cycle Line'
                          : effectiveLightLineMode === 'prism_spectrum'
                          ? isAr
                            ? 'طيف ضوئي متحرك متعدد الألوان + توهج التمرير'
                            : 'Moving 5-Color Prism Spectrum + Light-Hover'
                          : isAr
                          ? 'خط ضوئي دوار مستمر + توهج التمرير'
                          : 'Continuous Cycle Line + Light-Hover'}
                      </span>
                    </div>
                  </div>

                  {/* Accent Swatches */}
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs text-slate-500">{t.theme.accent}</span>
                    <div className="grid grid-cols-5 gap-2">
                      {accentOptions.map((item) => (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => onChangeAccentTheme(item.id)}
                          title={isAr ? item.labelAr : item.label}
                          className={`w-4 h-4 rounded-full transition-transform ${
                            accentTheme === item.id
                              ? 'ring-2 ring-offset-2 ring-slate-900 dark:ring-slate-100 dark:ring-offset-slate-900 scale-110'
                              : 'opacity-80 hover:opacity-100'
                          }`}
                          style={{ backgroundColor: item.swatch }}
                        />
                      ))}
                    </div>
                  </div>

                  {/* Account Controls */}
                  <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2">
                    {clientUser && (
                      <button
                        type="button"
                        onClick={() => jumpTo('clientAuth')}
                        className="w-full flex items-center justify-between p-2 rounded-lg bg-teal-50/70 dark:bg-teal-950/40 text-xs text-start"
                      >
                        <div className="min-w-0">
                          <div className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                            {clientUser.fullName}
                          </div>
                          <div className="text-[11px] text-teal-700 dark:text-teal-300 truncate">
                            {clientUser.companyName}
                          </div>
                        </div>
                        <span className="text-[11px] text-teal-700 dark:text-teal-300 shrink-0">
                          {isAr ? 'ملفي' : 'Profile'}
                        </span>
                      </button>
                    )}

                    {isSessionActive ? (
                      <div className="flex items-center justify-between gap-2 text-xs">
                        {isSuperAdmin ? (
                          <button
                            type="button"
                            onClick={() => jumpTo('admin')}
                            className="min-w-0 text-start hover:underline"
                          >
                            <div className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                              {firebaseUserLabel ||
                                (isAr ? activeAdminProfile.fullNameAr : activeAdminProfile.fullNameEn)}
                            </div>
                            <div className="text-[11px] text-slate-500">
                              {isAr ? 'لوحة تحكم الإدارة' : 'Admin Profile & Controls'}
                            </div>
                          </button>
                        ) : (
                          <div className="min-w-0 text-start">
                            <div className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                              {clientUser?.fullName || firebaseUserLabel || selectedProduction.nameEn}
                            </div>
                            <div className="text-[11px] text-slate-500 truncate">
                              {isAr ? 'حساب منشأة موثّق' : 'Verified Tenant Account'}
                            </div>
                          </div>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            setPrefsOpen(false);
                            onSignOut();
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg shrink-0"
                        >
                          <LogOut className="w-3.5 h-3.5" />
                          <span>{t.auth.signOut}</span>
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          setPrefsOpen(false);
                          onSignIn();
                        }}
                        disabled={authLoading}
                        className="w-full inline-flex items-center justify-center gap-1.5 px-2.5 py-2 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg"
                      >
                        <LogIn className="w-3.5 h-3.5" />
                        <span className="truncate">
                          {isAr ? 'تسجيل الدخول بحساب جوجل' : 'Sign in with Google'}
                        </span>
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Single Primary Contextual CTA */}
            <button
              type="button"
              onClick={onPrimaryAction}
              disabled={workspaceView === 'studio' && isGenerating}
              className="hidden sm:inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg transition-colors whitespace-nowrap shrink-0 disabled:opacity-60"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>{primaryCtaLabel}</span>
            </button>
          </div>
        </div>
      </header>

      {/* Clean Glanceable Studio Apps Mega-Menu Overlay (Zero Scrollbar Stacks) */}
      {launcherOpen && (
        <div className="border-b border-slate-200 dark:border-slate-800 bg-white/98 dark:bg-slate-950/98 backdrop-blur-lg shadow-2xl">
          <div className="max-w-[1400px] mx-auto px-4 sm:px-6 py-5">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
              {launcherGroups.map((group) => (
                <div key={group.titleEn} className="space-y-2">
                  <div className="text-[11px] font-semibold text-slate-400 dark:text-slate-500 px-2">
                    {isAr ? group.titleAr : group.titleEn}
                  </div>
                  <div className="space-y-0.5">
                    {group.items.map((item) => {
                      const Icon = item.icon;
                      const active = workspaceView === item.id;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => jumpTo(item.id)}
                          className={`w-full flex items-center gap-2.5 px-2.5 py-2 text-xs font-medium rounded-lg transition-colors text-start ${
                            active
                              ? 'bg-teal-700 text-white'
                              : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/80'
                          }`}
                        >
                          <Icon className="w-3.5 h-3.5 shrink-0" />
                          <span className="truncate">{item.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
