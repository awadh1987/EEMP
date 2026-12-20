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
  MapPin,
  Megaphone,
  MessageSquare,
  Moon,
  Network,
  Palette,
  Rocket,
  Search,
  Shield,
  Sparkles,
  Sun,
  Target,
  UserCircle2,
  Users,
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
  | 'templatesHub'
  | 'siteCms';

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
  isClientSelfService?: boolean;
  authLoading: boolean;
  isGenerating: boolean;
  activeAdminProfile: AdminUserProfile;
  clientUser: PortalRegisteredUser | null;
  platformUserLabel: string | null;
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
  onOpenProfileDrawer?: () => void;
  onOpenBrandControlPanel?: () => void;
  onOpenAiAssistant?: () => void;
  notificationSlot?: React.ReactNode;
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
  isClientSelfService = false,
  authLoading,
  isGenerating,
  activeAdminProfile,
  clientUser,
  platformUserLabel,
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
  onOpenProfileDrawer,
  onOpenBrandControlPanel,
  onOpenAiAssistant,
  notificationSlot,
}) => {
  void canSwitchTenants;
  void productions;
  void onSelectProduction;
  void onAddProduction;
  void glassEnabled;
  void glassOpacity;
  void auroraPalette;
  void auroraMotion;
  void eempLightLineMode;
  void activeTenantLightLineSetting;
  void effectiveLightLineMode;
  void accentTheme;
  void accentOptions;
  void onChangeSurfaceTheme;
  void onChangeAccentTheme;
  void onChangeGlassEnabled;
  void onChangeGlassOpacity;
  void onChangeAuroraPalette;
  void onChangeAuroraMotion;
  void onChangeEempLightLineMode;
  void onChangeTenantLightLineMode;
  void onSignIn;
  void onSignOut;
  void onPrimaryAction;
  void authLoading;
  void isGenerating;
  const isAr = uiLang === 'ar';
  const isPortalClient = Boolean(
    isClientSelfService ||
    (!isSuperAdmin &&
      clientUser &&
      ![
        'tenant_admin',
        'agency_admin',
        'workspace_admin',
        'owner',
        'sales_manager',
        'strategist',
        'designer',
        'super_admin',
      ].includes((clientUser.role || '').trim().toLowerCase()))
  );
  const isIsolatedAgency = !isSuperAdmin && Boolean(selectedProduction?.slug && selectedProduction.slug !== 'eemp');
  const isEempHost =
    typeof window !== 'undefined' &&
    window.location.hostname.toLowerCase() === 'eemp.marketing-ye.online';
  const isSuperAdminEempWorkspace = Boolean(
    isSuperAdmin && (isEempHost || selectedProduction?.slug === 'eemp')
  );
  const [launcherOpen, setLauncherOpen] = useState(false);
  const navRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const onOutsideClick = (e: MouseEvent) => {
      if (navRef.current && !navRef.current.contains(e.target as Node)) {
        setLauncherOpen(false);
      }
    };
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setLauncherOpen(false);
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
  };

  const launcherGroups: Array<{
    titleEn: string;
    titleAr: string;
    items: Array<{ id: WorkspaceViewId; label: string; icon: typeof Sparkles }>;
  }> = isPortalClient
      ? []
      : isSuperAdmin && !isSuperAdminEempWorkspace
        ? [
          {
            titleEn: 'Platform Governance (Aggregate-Only)',
            titleAr: 'حوكمة المنصة (إشراف تجميعي فقط)',
            items: [
              { id: 'admin', label: t.nav.admin, icon: Shield },
              { id: 'domains', label: t.nav.domains, icon: Network },
              { id: 'commerce', label: t.nav.commerce, icon: CreditCard },
              { id: 'home', label: t.nav.home, icon: Home },
              { id: 'manual', label: t.nav.manual, icon: BookOpen },
            ],
          },
        ]
        : [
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
              ...(!isIsolatedAgency
                ? [
                  { id: 'overview' as WorkspaceViewId, label: t.nav.overview, icon: LayoutDashboard },
                  { id: 'home' as WorkspaceViewId, label: t.nav.home, icon: Home },
                ]
                : []),
              { id: 'library', label: t.nav.library, icon: BookMarked },
              {
                id: 'siteCms',
                label: isAr ? 'استوديو الموقع العام والميديا' : 'Public Site & Media CMS',
                icon: Palette,
              },
              {
                id: 'tenantHome',
                label: isAr ? 'الصفحة الرئيسية للوكالة' : 'Agency Home Page',
                icon: Globe,
              },
            ],
          },
          {
            titleEn: 'Workspace Networking, Finance & Team',
            titleAr: 'الويب هوك والنطاقات والمحاسبة والفريق',
            items: [
              ...(isSuperAdminEempWorkspace
                ? [{ id: 'admin' as WorkspaceViewId, label: t.nav.admin, icon: Shield }]
                : []),
              { id: 'commsInfra', label: isAr ? 'الويب هوك والنطاقات' : 'Webhooks & Domains', icon: MessageSquare },
              { id: 'docsCycle', label: t.nav.docsCycle, icon: FileSpreadsheet },
              { id: 'tenantUsers', label: isAr ? 'فريق مساحة العمل' : 'Workspace Team', icon: Users },
              { id: 'domains', label: t.nav.domains, icon: Network },
              { id: 'commerce', label: t.nav.commerce, icon: CreditCard },
              { id: 'accounting', label: t.nav.accounting, icon: Landmark },
              { id: 'learning', label: t.nav.learning, icon: GraduationCap },
              { id: 'manual', label: t.nav.manual, icon: BookOpen },
            ],
          },
        ];

  // Clean single-row core nav links inspired by trucker-ye / trading-ye (zero wrapping pills)
  const topLinks: Array<{ id: WorkspaceViewId; en: string; ar: string }> = isPortalClient
    ? []
    : isSuperAdmin && !isSuperAdminEempWorkspace
      ? [
        { id: 'admin', en: 'Governance', ar: 'حوكمة المنصة' },
        { id: 'domains', en: 'Domains Health', ar: 'صحة النطاقات' },
        { id: 'commerce', en: 'Plans & Billing', ar: 'الباقات والاشتراكات' },
        { id: 'home', en: 'Showcase', ar: 'الرئيسية' },
      ]
      : isSuperAdminEempWorkspace
        ? [
          { id: 'admin', en: 'Governance', ar: 'حوكمة المنصة' },
          { id: 'e2ePlatform', en: 'Workspace', ar: 'مساحة العمل' },
          { id: 'campaigns', en: 'Campaigns', ar: 'الحملات' },
          { id: 'portal', en: 'Client Portal', ar: 'بوابة العملاء' },
          { id: 'commsInfra', en: 'Webhooks & Domains', ar: 'الويب هوك والنطاقات' },
          { id: 'analyticsHub', en: 'Analytics', ar: 'التحليلات' },
        ]
        : [
          { id: 'e2ePlatform', en: 'Workspace', ar: 'مساحة العمل' },
          { id: 'campaigns', en: 'Campaigns', ar: 'الحملات' },
          { id: 'portal', en: 'Client Portal', ar: 'بوابة العملاء' },
          { id: 'commsInfra', en: 'Webhooks & Domains', ar: 'الويب هوك والنطاقات' },
          { id: 'analyticsHub', en: 'Analytics', ar: 'التحليلات' },
        ];

  const profileTriggerName = isSuperAdmin
    ? platformUserLabel || (isAr ? activeAdminProfile.fullNameAr : activeAdminProfile.fullNameEn)
    : clientUser?.fullName || platformUserLabel || (isAr ? 'حسابي' : 'Account');

  return (
    <div ref={navRef} className="sticky top-0 z-30 no-print">
      {/* Single Clean 3-Zone Top Navigation Bar (Trucker-YE / Trading-YE Parity) */}
      <header className="eemp-glass-surface h-16 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-b border-slate-200 dark:border-slate-800 px-3 sm:px-6">
        <div className="max-w-[1440px] mx-auto h-full flex items-center justify-between gap-2 xl:gap-4">
          {/* Zone 1: Brand + Active Scope Pill + Apps Launcher (ZERO <slug> switcher for Super Admin) */}
          <div className="flex items-center gap-1.5 sm:gap-2.5 min-w-0 shrink-0">
            <button
              type="button"
              onClick={() =>
                jumpTo(isPortalClient ? 'clientAuth' : isSuperAdmin ? 'admin' : isIsolatedAgency ? 'tenantHome' : 'home')
              }
              className="shrink-0 text-start"
              title={isPortalClient ? (isAr ? 'بوابة العميل الذاتية' : 'Client Self-Service Portal') : isAr ? 'العودة للصفحة الرئيسية' : 'Back to Home'}
            >
              <EempBrandMark brand={brandSettings} uiLang={uiLang} size="sm" showTagline={false} />
            </button>

            <span className="text-slate-300 dark:text-slate-700 hidden sm:inline" aria-hidden="true">
              /
            </span>

            {/* Single Active Scope Pill */}
            <div
              title={
                isPortalClient
                  ? isAr
                    ? `بوابة العميل المعزولة · ${selectedProduction.slug}`
                    : `Isolated Client Self-Service Portal · ${selectedProduction.slug}`
                  : isSuperAdminEempWorkspace
                    ? isAr
                      ? 'مساحة EEMP الرئيسية + حوكمة المنصة — عزل صارم لبقية الوكالات'
                      : 'Flagship EEMP Workspace + Platform Governance — strict isolation for other tenants'
                    : isSuperAdmin
                      ? isAr
                        ? 'حوكمة المنصة التجميعية فقط — بدون دخول لمساحات الوكالات'
                        : 'Aggregate Platform Governance — zero workspace entry'
                      : isAr
                        ? `مساحة عمل معزولة: ${selectedProduction.slug}`
                        : `Isolated workspace scope: ${selectedProduction.slug}`
              }
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-semibold rounded-full border max-w-[140px] xl:max-w-[175px] shrink-0 ${isSuperAdmin
                ? 'bg-slate-900 text-white border-slate-800 dark:bg-teal-950/80 dark:text-teal-200 dark:border-teal-800'
                : 'bg-teal-50/90 dark:bg-teal-950/50 text-teal-800 dark:text-teal-200 border-teal-200/80 dark:border-teal-800/80'
                }`}
            >
              {isSuperAdmin ? (
                <Shield className="w-3 h-3 shrink-0" />
              ) : (
                <Lock className="w-3 h-3 shrink-0 opacity-80" />
              )}
              <span dir={isIsolatedAgency && !isPortalClient ? 'ltr' : 'auto'} className="truncate">
                {isPortalClient
                  ? isAr
                    ? 'بوابة العميل'
                    : 'Client Portal'
                  : isSuperAdminEempWorkspace
                    ? isAr
                      ? 'EEMP · مساحة العمل'
                      : 'EEMP Workspace'
                    : isSuperAdmin
                      ? isAr
                        ? 'حوكمة المنصة'
                        : 'Platform Governance'
                      : isIsolatedAgency
                        ? selectedProduction.customDomain || selectedProduction.subdomain || selectedProduction.slug
                        : isAr
                          ? selectedProduction.nameAr
                          : selectedProduction.nameEn}
              </span>
            </div>

            {/* Apps Mega-Menu Launcher (NEVER rendered for portal client role) */}
            {!isPortalClient && (
              <button
                type="button"
                onClick={() => setLauncherOpen((v) => !v)}
                aria-expanded={launcherOpen}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 ${launcherOpen
                  ? 'bg-slate-900 dark:bg-teal-700 text-white'
                  : 'text-slate-700 dark:text-slate-200 bg-slate-100/90 dark:bg-slate-800/90 hover:bg-slate-200 dark:hover:bg-slate-700'
                  }`}
              >
                <LayoutGrid className="w-3.5 h-3.5 shrink-0" />
                <span className="hidden sm:inline">{isAr ? 'الوحدات' : 'Apps'}</span>
                <ChevronDown className="w-3 h-3 opacity-70" />
              </button>
            )}
          </div>

          {/* Zone 2: Clean Single-Line Core Navigation (NEVER rendered for portal client role) */}
          {!isPortalClient && (
            <nav
              aria-label="Primary workspace navigation"
              className="hidden xl:flex items-center justify-center gap-3 2xl:gap-5 text-xs font-medium min-w-0 flex-1 overflow-x-auto px-2"
            >
              {topLinks.map((link) => {
                const active = workspaceView === link.id;
                return (
                  <button
                    key={link.id}
                    type="button"
                    onClick={() => jumpTo(link.id)}
                    className={`whitespace-nowrap shrink-0 py-1.5 border-b-2 transition-colors ${active
                      ? 'border-teal-600 text-slate-950 dark:text-white font-semibold'
                      : 'border-transparent text-slate-600 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white hover:border-slate-300 dark:hover:border-slate-700'
                      }`}
                  >
                    {isAr ? link.ar : link.en}
                  </button>
                );
              })}
            </nav>
          )}

          {/* Zone 3: Quick Search + Locale + Theme + Single AI Launcher + User Profile Trigger */}
          <div className="flex items-center gap-1.5 shrink-0">
            {!isPortalClient && (
              <button
                type="button"
                onClick={onOpenCommandPalette}
                title={isAr ? 'بحث سريع (⌘K)' : 'Quick Search (⌘K)'}
                aria-label={isAr ? 'بحث سريع' : 'Quick Search'}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white bg-slate-100/90 dark:bg-slate-800/90 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                <Search className="w-3.5 h-3.5 shrink-0" />
                <kbd className="hidden 2xl:inline font-mono-tabular text-[10px]">⌘K</kbd>
              </button>
            )}

            <button
              type="button"
              onClick={() => onChangeUiLang(isAr ? 'en' : 'ar')}
              aria-label={isAr ? 'Switch to English' : 'التبديل للعربية'}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:text-slate-950 dark:hover:text-white bg-slate-100/90 dark:bg-slate-800/90 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <Languages className="w-3.5 h-3.5" />
              <span>{isAr ? 'EN' : 'عربي'}</span>
            </button>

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
              className="inline-flex items-center justify-center p-2 text-slate-700 dark:text-slate-100 bg-slate-100/90 dark:bg-slate-800/90 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg transition-colors shrink-0"
            >
              {surfaceTheme === 'light' ? (
                <Sun className="w-3.5 h-3.5 text-teal-700" />
              ) : (
                <Moon className="w-3.5 h-3.5 text-teal-400" />
              )}
            </button>

            {/* Single AI Assistant & Teacher Launcher (hidden in client self-service mode) */}
            {!isPortalClient && (
              <button
                type="button"
                onClick={() => {
                  if (onOpenAiAssistant) {
                    onOpenAiAssistant();
                  } else {
                    jumpTo('concierge');
                  }
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                <Sparkles className="w-3.5 h-3.5 shrink-0" />
                <span className="hidden sm:inline">{isAr ? 'المساعد AI' : 'AI Guide'}</span>
              </button>
            )}

            {notificationSlot}

            {/* Standardized User Profile Drawer Trigger */}
            <button
              type="button"
              onClick={() => onOpenProfileDrawer?.()}
              aria-label={isAr ? 'فتح الملف الشخصي' : 'Open User Profile'}
              className="inline-flex items-center gap-2 ps-1.5 pe-2.5 py-1 text-xs font-semibold text-slate-800 dark:text-slate-100 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 rounded-full transition-colors shrink-0 max-w-[135px]"
            >
              {isSuperAdmin && isSafeImageDataUrl(activeAdminProfile.avatarDataUrl) ? (
                <img
                  src={activeAdminProfile.avatarDataUrl}
                  alt={profileTriggerName}
                  referrerPolicy="no-referrer"
                  className="w-6 h-6 rounded-full object-cover shrink-0"
                />
              ) : (
                <span className="w-6 h-6 rounded-full bg-teal-700 text-white inline-flex items-center justify-center text-[11px] font-bold shrink-0">
                  {isSessionActive ? (profileTriggerName || 'U').slice(0, 1).toUpperCase() : '?'}
                </span>
              )}
              <span className="hidden md:inline truncate">
                {isSessionActive ? profileTriggerName : isAr ? 'دخول' : 'Sign In'}
              </span>
            </button>
          </div>
        </div>
      </header>

      {/* Clean Glanceable Studio Apps Mega-Menu Overlay */}
      {!isPortalClient && launcherOpen && (
        <div className="border-b border-slate-200 dark:border-slate-800 bg-white/98 dark:bg-slate-950/98 backdrop-blur-lg shadow-2xl">
          <div className="max-w-[1400px] mx-auto px-4 sm:px-6 py-5">
            <div className={`grid grid-cols-1 ${launcherGroups.length > 1 ? 'sm:grid-cols-2 lg:grid-cols-4' : 'max-w-sm'} gap-6`}>
              {launcherGroups.map((group) => (
                <div key={group.titleEn} className="space-y-2">
                  <div className="text-[11px] font-semibold text-slate-400 dark:text-slate-500 px-2">
                    {isAr ? group.titleAr : group.titleEn}
                  </div>
                  <div className="space-y-0.5">
                    {group.titleEn === 'Workspace Networking, Finance & Team' && isSessionActive && onOpenBrandControlPanel && (
                      <button
                        type="button"
                        onClick={() => {
                          setLauncherOpen(false);
                          onOpenBrandControlPanel();
                        }}
                        className="w-full flex items-center gap-2.5 px-2.5 py-2 text-xs font-semibold rounded-lg transition-colors text-start text-teal-700 dark:text-teal-300 bg-teal-50/70 dark:bg-teal-950/40 hover:bg-teal-100/80 dark:hover:bg-teal-900/50"
                      >
                        <Palette className="w-3.5 h-3.5 shrink-0" />
                        <span className="truncate">
                          {isAr ? 'ملف وهوية وشعار المنشأة' : 'Tenant Brand & Logo Control'}
                        </span>
                      </button>
                    )}
                    {group.items.map((item) => {
                      const Icon = item.icon;
                      const active = workspaceView === item.id;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => jumpTo(item.id)}
                          className={`w-full flex items-center gap-2.5 px-2.5 py-2 text-xs font-medium rounded-lg transition-colors text-start ${active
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
