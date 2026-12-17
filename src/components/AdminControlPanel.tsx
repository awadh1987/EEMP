import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  Building2,
  Check,
  CheckCircle2,
  Copy,
  CreditCard,
  Database,
  Download,
  ExternalLink,
  Globe,
  Loader2,
  Lock,
  LogOut,
  Palette,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Server,
  Shield,
  ShieldCheck,
  Tag,
  Trash2,
  Upload,
  UserCircle2,
  Users,
} from 'lucide-react';
import type { ProductionProfile } from '../types/marketing';
import type {
  AdminUserProfile,
  ClientAccountTier,
  LandingPageCmsConfig,
  SalesTierPackage,
  SalesClientPortalState,
  StudioAdminSettings,
  StudioRole,
  StudioTeamMember,
  TenantGovernanceConfig,
} from '../types/enterpriseStudio';
import type {
  StudioAccentTheme,
  StudioLightLineMode,
  StudioSurfaceTheme,
  TenantLightLineSetting,
} from '../types/endToEnd';
import type { UiLanguage } from '../i18n/uiStrings';
import {
  DEFAULT_ADMIN_PROFILE,
  DEFAULT_LANDING_CONFIG,
  DEFAULT_EEMP_BRAND_SETTINGS,
} from '../data/landingDefaults';
import { triggerTextDownload } from '../utils/brandDocExport';
import { isSafeImageDataUrl } from '../utils/imageUpload';
import { AdminProfilePanel } from './AdminProfilePanel';
import { EempBrandSettingsPanel } from './EempBrandSettingsPanel';
import { TenantDatabaseManagerModal } from './TenantDatabaseManagerModal';
import { PLATFORM_SUPER_ADMIN_EMAIL } from '../firebase';

interface PlatformTenantAdminRecord {
  slug: string;
  nameEn: string;
  nameAr: string;
  url: string;
  customDomain: string;
  subdomain: string;
  dbName: string;
  dbStatus: string;
  dbMode: string;
  dbHost: string;
  dbPort: number;
  dbUser: string;
  sslMode: string;
  dnsStatus: string;
  migrationStatus: string;
  lastBackupAt: string | null;
  lastVerifiedAt: string | null;
  ownerEmail: string;
  isPlatformTenant: boolean;
  isActive: boolean;
  homePath: string;
  portalPath: string;
}

interface AdminControlPanelProps {
  productions: ProductionProfile[];
  adminSettings: StudioAdminSettings;
  portalState: SalesClientPortalState;
  adminToken: string | null;
  authHeaders?: Record<string, string>;
  stats: {
    savedPlans: number;
    brands: number;
    mediaKits: number;
    adsKits: number;
    funnels: number;
    leads: number;
    learningHubs: number;
    manuals: number;
  };
  currentUserEmail: string;
  isAuthenticatedAdmin: boolean;
  authUserEmail: string;
  isAnonymousSession?: boolean;
  authLoading?: boolean;
  uiLang: UiLanguage;
  surfaceTheme: StudioSurfaceTheme;
  accentTheme: StudioAccentTheme;
  accentOptions: { id: StudioAccentTheme; label: string; labelAr: string; swatch: string }[];
  eempLightLineMode: StudioLightLineMode;
  tenantLightLineOverrides: Record<string, TenantLightLineSetting>;
  onUpdateAdminSettings: (next: StudioAdminSettings) => void;
  onSetAdminToken: (token: string | null) => void;
  onSignInWithGoogle: () => Promise<unknown> | void;
  onSignOut: () => Promise<unknown> | void;
  onChangeUiLang: (lang: UiLanguage) => void;
  onChangeSurfaceTheme: (surface: StudioSurfaceTheme) => void;
  onChangeAccentTheme: (accent: StudioAccentTheme) => void;
  onChangeEempLightLineMode: (mode: StudioLightLineMode) => void;
  onChangeTenantLightLineMode: (tenantSlug: string, setting: TenantLightLineSetting) => void;
  onOpenAddProduction: () => void;
  onOpenLandingPage: () => void;
  onOpenTenantWorkspace?: (slug: string) => void;
  onRefreshTenants?: () => void;
  onExportFullBackup: () => void;
  onImportFullBackup: (jsonText: string) => void;
  onAuditEvent: (action: string, details: string, severity?: 'info' | 'warning' | 'critical') => void;
  onNotify: (type: 'success' | 'error', text: string) => void;
}

type AdminTab = 'overview' | 'tenants' | 'domains' | 'databases' | 'profile' | 'landing' | 'branding' | 'rbac' | 'audit';

const ROLE_LABELS: Record<StudioRole, { en: string; ar: string }> = {
  super_admin: { en: 'Super Admin', ar: 'مدير النظام العام' },
  marketing_strategist: { en: 'Marketing Strategist', ar: 'استراتيجي تسويق' },
  sales_manager: { en: 'Sales & Account Manager', ar: 'مدير المبيعات والعملاء' },
  brand_designer: { en: 'Brand Director', ar: 'مدير الهوية البصرية' },
  client_viewer: { en: 'Client Portal Viewer', ar: 'مشاهد بوابة العميل' },
};

function sanitizeCsvCell(val: string): string {
  const s = String(val ?? '');
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return `"${safe.replace(/"/g, '""')}"`;
}

export const AdminControlPanel: React.FC<AdminControlPanelProps> = ({
  productions,
  adminSettings,
  portalState,
  adminToken,
  authHeaders,
  stats,
  currentUserEmail,
  isAuthenticatedAdmin,
  authUserEmail,
  isAnonymousSession = false,
  authLoading = false,
  uiLang,
  surfaceTheme,
  accentTheme,
  accentOptions,
  eempLightLineMode,
  tenantLightLineOverrides,
  onUpdateAdminSettings,
  onSetAdminToken,
  onSignInWithGoogle,
  onSignOut,
  onChangeUiLang,
  onChangeSurfaceTheme,
  onChangeAccentTheme,
  onChangeEempLightLineMode,
  onChangeTenantLightLineMode,
  onOpenAddProduction,
  onOpenLandingPage,
  onOpenTenantWorkspace,
  onRefreshTenants,
  onExportFullBackup,
  onImportFullBackup,
  onAuditEvent,
  onNotify,
}) => {
  const isAr = uiLang === 'ar';
  const [activeTab, setActiveTab] = useState<AdminTab>('overview');
  const [auditSearch, setAuditSearch] = useState('');
  const [tenantSearch, setTenantSearch] = useState('');
  const [liveTenants, setLiveTenants] = useState<PlatformTenantAdminRecord[]>([]);
  const [loadingLiveTenants, setLoadingLiveTenants] = useState(false);
  const [healthInfo, setHealthInfo] = useState<{ status: string; database?: string; user?: string } | null>(null);
  const [dbModalTarget, setDbModalTarget] = useState<{ slug: string; name: string } | null>(null);
  const [verifyingSlug, setVerifyingSlug] = useState<string | null>(null);
  const [togglingSlug, setTogglingSlug] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [memberName, setMemberName] = useState('');
  const [memberEmail, setMemberEmail] = useState('');
  const [memberRole, setMemberRole] = useState<StudioRole>('marketing_strategist');
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const loadPlatformAdminData = useCallback(async () => {
    setLoadingLiveTenants(true);
    try {
      const [tRes, hRes] = await Promise.allSettled([
        fetch('/api/platform/tenants', { headers: authHeaders || {} }),
        fetch('/health'),
      ]);
      if (tRes.status === 'fulfilled' && tRes.value.ok) {
        const td = await tRes.value.json();
        if (Array.isArray(td.tenants)) {
          setLiveTenants(td.tenants);
        }
      }
      if (hRes.status === 'fulfilled' && hRes.value.ok) {
        setHealthInfo(await hRes.value.json());
      }
    } finally {
      setLoadingLiveTenants(false);
    }
  }, [authHeaders]);

  useEffect(() => {
    if (isAuthenticatedAdmin && !isAnonymousSession && (authUserEmail || '').trim().toLowerCase() === PLATFORM_SUPER_ADMIN_EMAIL) {
      void loadPlatformAdminData();
    }
  }, [isAuthenticatedAdmin, isAnonymousSession, authUserEmail, loadPlatformAdminData]);

  const handleToggleTenantStatus = async (slug: string, currentActive: boolean) => {
    setTogglingSlug(slug);
    try {
      const res = await fetch(`/api/platform/tenants/${encodeURIComponent(slug)}/status`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', ...(authHeaders || {}) },
        body: JSON.stringify({ isActive: !currentActive }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || data.detail || 'Failed to update status.');
      onNotify(
        'success',
        isAr
          ? `تم ${!currentActive ? 'تفعيل' : 'تعليق'} المنشأة (${slug}).`
          : `Tenant "${slug}" ${!currentActive ? 'activated' : 'suspended'}.`
      );
      await loadPlatformAdminData();
      onRefreshTenants?.();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Status update failed.');
    } finally {
      setTogglingSlug(null);
    }
  };

  const handleVerifyTenantDns = async (slug: string, customDomain?: string) => {
    setVerifyingSlug(slug);
    try {
      const res = await fetch(`/api/tenants/${encodeURIComponent(slug)}/domain/verify`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(authHeaders || {}), 'X-Tenant-Slug': slug },
        body: JSON.stringify({ customDomain: customDomain || '' }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || data.detail || 'DNS verify failed.');
      onNotify('success', data.note || `DNS status: ${data.dnsStatus}`);
      await loadPlatformAdminData();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'DNS check failed.');
    } finally {
      setVerifyingSlug(null);
    }
  };

  const copyAdminText = (key: string, val: string) => {
    navigator.clipboard?.writeText(val).catch(() => {});
    setCopiedKey(key);
    window.setTimeout(() => setCopiedKey(null), 1500);
  };

  const filteredLiveTenants = useMemo(() => {
    const q = tenantSearch.trim().toLowerCase();
    const source =
      liveTenants.length > 0
        ? liveTenants
        : productions.map((p) => ({
            slug: p.slug,
            nameEn: p.nameEn,
            nameAr: p.nameAr,
            url: p.url,
            customDomain: p.customDomain || '',
            subdomain: p.subdomain || `${p.slug}.marketing-ye.online`,
            dbName: p.dbName || `eemp_tenant_${p.slug.replace(/[^a-z0-9]+/gi, '_')}`,
            dbStatus: p.dbStatus || 'isolated_db',
            dbMode: 'managed',
            dbHost: 'localhost',
            dbPort: 5432,
            dbUser: 'eemp_user',
            sslMode: 'prefer',
            dnsStatus: 'verified',
            migrationStatus: 'managed_ready',
            lastBackupAt: null,
            lastVerifiedAt: null,
            ownerEmail: p.isPlatformTenant ? PLATFORM_SUPER_ADMIN_EMAIL : '',
            isPlatformTenant: Boolean(p.isPlatformTenant),
            isActive: true,
            homePath: p.customDomain ? '/' : `/${p.slug}`,
            portalPath: p.customDomain ? '/client/portal' : `/${p.slug}/client/portal`,
          }));
    if (!q) return source;
    return source.filter(
      (t) =>
        t.slug.toLowerCase().includes(q) ||
        t.nameEn.toLowerCase().includes(q) ||
        t.nameAr.toLowerCase().includes(q) ||
        t.customDomain.toLowerCase().includes(q)
    );
  }, [liveTenants, productions, tenantSearch]);

  const managedDbCount = filteredLiveTenants.filter((t) => t.dbMode !== 'external').length;
  const externalDbCount = filteredLiveTenants.filter((t) => t.dbMode === 'external').length;
  const activeDomainsCount = filteredLiveTenants.filter((t) => t.customDomain || t.subdomain).length;

  const landingCfg: LandingPageCmsConfig = adminSettings.landingPageConfig || DEFAULT_LANDING_CONFIG;
  const adminProfile: AdminUserProfile = adminSettings.adminProfile || DEFAULT_ADMIN_PROFILE;
  const brandSettings = adminSettings.brandSettings || DEFAULT_EEMP_BRAND_SETTINGS;

  const updateLandingConfig = (patch: Partial<LandingPageCmsConfig>) => {
    onUpdateAdminSettings({
      ...adminSettings,
      landingPageConfig: {
        ...landingCfg,
        ...patch,
      },
    });
  };

  const updateSalesTier = (tierId: string, patch: Partial<SalesTierPackage>) => {
    const nextTiers = landingCfg.salesTiers.map((tier) =>
      tier.id === tierId ? { ...tier, ...patch } : tier
    );
    updateLandingConfig({ salesTiers: nextTiers });
  };

  const updateSalesTierLimits = (
    tierId: string,
    limitPatch: Partial<SalesTierPackage['limits']>
  ) => {
    const nextTiers = landingCfg.salesTiers.map((tier) =>
      tier.id === tierId
        ? { ...tier, limits: { ...tier.limits, ...limitPatch } }
        : tier
    );
    updateLandingConfig({ salesTiers: nextTiers });
  };

  const handleSetFeaturedTier = (tierId: string) => {
    const nextTiers = landingCfg.salesTiers.map((tier) => ({
      ...tier,
      featured: tier.id === tierId,
    }));
    updateLandingConfig({ salesTiers: nextTiers });
    onAuditEvent('landing.featured_tier_changed', `Marked sales tier ${tierId} as featured`);
  };

  const handleAddSalesTier = () => {
    const newTier: SalesTierPackage = {
      id: `tier_${Date.now()}`,
      tierKey: 'growth',
      nameEn: 'Custom Agency Tier',
      nameAr: 'باقة مخصصة للوكالات',
      audienceEn: 'Tailored retainers for regional marketing operations.',
      audienceAr: 'باقة مرنة مخصصة للعمليات التسويقية الإقليمية.',
      monthlyPriceUsd: 950,
      featured: false,
      ctaLabelEn: 'Select Custom Tier',
      ctaLabelAr: 'اختيار الباقة المخصصة',
      limits: {
        tenants: 'Up to 3 brands',
        aiCreditsPerMonth: '300 AI generations / mo',
        videoExportsPerMonth: '10 AI 720p videos / mo',
        clientPortals: '3 client portals',
      },
      featuresEn: [
        'Full Brand Identity & 5 Branded Docs',
        'Multi-Campaign Ad & Media Studio',
        'Dedicated Sales & Client Portal',
      ],
      featuresAr: [
        'هوية بصرية كاملة مع 5 وثائق رسمية',
        'استوديو الحملات والإعلانات والوسائط',
        'بوابة مبيعات وعملاء مخصصة',
      ],
    };
    updateLandingConfig({ salesTiers: [...landingCfg.salesTiers, newTier] });
    onAuditEvent('landing.tier_added', `Added new sales tier ${newTier.id}`);
    onNotify('success', isAr ? 'تمت إضافة باقة مبيعات جديدة.' : 'Added a new sales tier.');
  };

  const handleRemoveSalesTier = (tierId: string) => {
    if (landingCfg.salesTiers.length <= 1) {
      onNotify(
        'error',
        isAr ? 'يجب الإبقاء على باقة مبيعات واحدة على الأقل.' : 'At least one sales tier must remain.'
      );
      return;
    }
    updateLandingConfig({
      salesTiers: landingCfg.salesTiers.filter((t) => t.id !== tierId),
    });
    onAuditEvent('landing.tier_removed', `Removed sales tier ${tierId}`, 'warning');
  };

  const handleResetLandingDefaults = () => {
    onUpdateAdminSettings({
      ...adminSettings,
      landingPageConfig: DEFAULT_LANDING_CONFIG,
    });
    onAuditEvent('landing.reset_defaults', 'Reset Home Landing Page & Sales Tiers to defaults', 'warning');
    onNotify(
      'success',
      isAr ? 'تمت استعادة الإعدادات الافتراضية للصفحة الرئيسية والباقات.' : 'Landing page & sales tiers reset to defaults.'
    );
  };

  const storageKb = useMemo(() => {
    try {
      let bytes = 0;
      for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i);
        if (key) {
          bytes += (key.length + (localStorage.getItem(key)?.length || 0)) * 2;
        }
      }
      return Math.round(bytes / 1024);
    } catch {
      return 0;
    }
  }, [stats, portalState, adminSettings]);

  const totalMrr = useMemo(
    () =>
      portalState.clients
        .filter((c) => c.status === 'active' || c.status === 'renewal_due')
        .reduce((sum, c) => sum + (Number(c.monthlyRetainerUsd) || 0), 0),
    [portalState.clients]
  );

  const getTenantConfig = (slug: string): TenantGovernanceConfig => {
    return (
      adminSettings.tenantConfigs[slug] || {
        tenantSlug: slug,
        enabled: true,
        planTier: 'enterprise',
        monthlyAiQuota: 500,
        aiCallsUsed: 24,
        customDomain: '',
        modules: {
          marketingPlans: true,
          brandGenerator: true,
          multiCampaignsAds: true,
          mediaVideoAi: true,
          funnelsCrm: true,
          salesClientPortal: true,
          publicLearning: true,
          userManuals: true,
        },
      }
    );
  };

  const updateTenantConfig = (slug: string, patch: Partial<TenantGovernanceConfig>) => {
    const current = getTenantConfig(slug);
    const updated: TenantGovernanceConfig = { ...current, ...patch };
    onUpdateAdminSettings({
      ...adminSettings,
      tenantConfigs: {
        ...adminSettings.tenantConfigs,
        [slug]: updated,
      },
    });
    onAuditEvent('tenant.governance_updated', `Updated governance config for tenant ${slug}`);
  };

  const toggleTenantModule = (
    slug: string,
    modKey: keyof TenantGovernanceConfig['modules']
  ) => {
    const current = getTenantConfig(slug);
    updateTenantConfig(slug, {
      modules: { ...current.modules, [modKey]: !current.modules[modKey] },
    });
  };

  const handleAddTeamMember = (e: React.FormEvent) => {
    e.preventDefault();
    if (!memberName.trim() || !memberEmail.trim()) return;
    const member: StudioTeamMember = {
      id: `usr_${Date.now()}`,
      name: memberName.trim(),
      email: memberEmail.trim().toLowerCase(),
      role: memberRole,
      assignedTenants: ['*'],
      active: true,
      lastActiveMs: Date.now(),
    };
    onUpdateAdminSettings({
      ...adminSettings,
      teamMembers: [...adminSettings.teamMembers, member],
    });
    setMemberName('');
    setMemberEmail('');
    onAuditEvent('rbac.member_added', `Added ${member.email} as ${member.role}`);
    onNotify('success', isAr ? 'تمت إضافة عضو الفريق بنجاح.' : 'Team member added.');
  };

  const handleChangeMemberRole = (id: string, role: StudioRole) => {
    onUpdateAdminSettings({
      ...adminSettings,
      teamMembers: adminSettings.teamMembers.map((m) => (m.id === id ? { ...m, role } : m)),
    });
    onAuditEvent('rbac.role_changed', `Changed member ${id} role to ${role}`, 'warning');
  };

  const handleToggleMemberActive = (id: string) => {
    onUpdateAdminSettings({
      ...adminSettings,
      teamMembers: adminSettings.teamMembers.map((m) =>
        m.id === id ? { ...m, active: !m.active } : m
      ),
    });
  };

  const handleRemoveMember = (id: string) => {
    onUpdateAdminSettings({
      ...adminSettings,
      teamMembers: adminSettings.teamMembers.filter((m) => m.id !== id),
    });
    onAuditEvent('rbac.member_removed', `Removed team member ${id}`, 'warning');
  };

  const handleToggleRolePermission = (
    role: StudioRole,
    perm: keyof StudioAdminSettings['rolePermissions']['super_admin']
  ) => {
    if (role === 'super_admin' && perm === 'accessAdminPanel') return; // Prevent self-lockout
    onUpdateAdminSettings({
      ...adminSettings,
      rolePermissions: {
        ...adminSettings.rolePermissions,
        [role]: {
          ...adminSettings.rolePermissions[role],
          [perm]: !adminSettings.rolePermissions[role][perm],
        },
      },
    });
    onAuditEvent('rbac.permission_toggled', `Toggled ${perm} for role ${role}`, 'warning');
  };

  const filteredAuditLogs = useMemo(() => {
    const q = auditSearch.trim().toLowerCase();
    if (!q) return adminSettings.auditLogs;
    return adminSettings.auditLogs.filter(
      (ev) =>
        ev.action.toLowerCase().includes(q) ||
        ev.details.toLowerCase().includes(q) ||
        ev.actor.toLowerCase().includes(q) ||
        ev.tenantSlug.toLowerCase().includes(q)
    );
  }, [adminSettings.auditLogs, auditSearch]);

  const handleExportAuditCsv = () => {
    const header = ['Timestamp', 'Actor', 'Role', 'Tenant', 'Action', 'Severity', 'Details'].join(
      ','
    );
    const rows = filteredAuditLogs.map((ev) =>
      [
        new Date(ev.timestampMs).toISOString(),
        ev.actor,
        ev.role,
        ev.tenantSlug,
        ev.action,
        ev.severity,
        ev.details,
      ]
        .map(sanitizeCsvCell)
        .join(',')
    );
    triggerTextDownload(
      `eemp-studio-audit-log-${new Date().toISOString().slice(0, 10)}.csv`,
      [header, ...rows].join('\n'),
      'text/csv;charset=utf-8'
    );
  };

  const handleBackupFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        onImportFullBackup(reader.result);
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const normalizedAuthEmail = (authUserEmail || '').trim().toLowerCase();
  const hasSuperAdminAccess = Boolean(
    isAuthenticatedAdmin &&
      !isAnonymousSession &&
      normalizedAuthEmail === PLATFORM_SUPER_ADMIN_EMAIL
  );

  if (!hasSuperAdminAccess) {
    const isWrongAccount = Boolean(normalizedAuthEmail) && normalizedAuthEmail !== PLATFORM_SUPER_ADMIN_EMAIL;
    return (
      <div
        dir={isAr ? 'rtl' : 'ltr'}
        className="max-w-2xl mx-auto my-8 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-8 shadow-sm space-y-6"
      >
        <div className="flex items-start gap-4">
          <div className="w-12 h-12 rounded-xl bg-amber-500/15 border border-amber-500/40 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
            <Lock className="w-6 h-6" />
          </div>
          <div className="space-y-1.5">
            <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700">
              <Shield className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
              <span>{isAr ? 'لوحة تحكم مدير النظام العام (مغلقة)' : 'Platform Super-Admin Console (Locked)'}</span>
            </div>
            <h2 className="text-xl font-bold text-slate-900 dark:text-white">
              {isAr
                ? 'مطلوب تسجيل الدخول بحساب مدير النظام العام'
                : 'Super-Admin Authentication Required'}
            </h2>
            <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              {isAr
                ? `الوصول إلى لوحة التحكم وإعدادات المنصة والنسخ الاحتياطي مقصور حصرياً على حساب مدير النظام العام المعتمد (${PLATFORM_SUPER_ADMIN_EMAIL}). لا يُسمح بوضع الضيف أو الحسابات الأخرى.`
                : `Access to the EEMP Admin Control Panel, platform governance, and full backups is strictly restricted to the authorized super-admin account (${PLATFORM_SUPER_ADMIN_EMAIL}). Anonymous, guest, and non-admin sessions are blocked.`}
            </p>
          </div>
        </div>

        {(isWrongAccount || isAnonymousSession) && (
          <div className="rounded-xl border border-rose-200 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/30 p-4 text-sm text-rose-800 dark:text-rose-200 space-y-1">
            <p className="font-semibold">
              {isWrongAccount
                ? isAr
                  ? 'الحساب الحالي غير مصرح له بالدخول'
                  : 'Current account is not authorized'
                : isAr
                ? 'جلسة الضيف / مجهول الهوية غير مسموح بها'
                : 'Guest / Anonymous session is not permitted'}
            </p>
            <p className="text-xs opacity-90">
              {isWrongAccount
                ? isAr
                  ? `مسجل الدخول حالياً بحساب: ${authUserEmail}`
                  : `Currently signed in as: ${authUserEmail}`
                : isAr
                ? 'يرجى تسجيل الخروج من وضع الضيف وتسجيل الدخول بحساب Google المعتمد.'
                : 'Please sign in with the authorized Google account to unlock platform administration.'}
            </p>
          </div>
        )}

        <div className="flex flex-wrap items-center gap-3 pt-1">
          <button
            type="button"
            disabled={authLoading}
            onClick={() => {
              void onSignInWithGoogle();
            }}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-teal-700 hover:bg-teal-800 disabled:opacity-60 text-white text-sm font-semibold transition-colors"
          >
            <Shield className="w-4 h-4" />
            <span>
              {authLoading
                ? isAr
                  ? 'جاري تسجيل الدخول...'
                  : 'Signing in...'
                : isAr
                ? `تسجيل الدخول بحساب Google (${PLATFORM_SUPER_ADMIN_EMAIL})`
                : `Sign in with Google (${PLATFORM_SUPER_ADMIN_EMAIL})`}
            </span>
          </button>

          {(isWrongAccount || isAnonymousSession) && (
            <button
              type="button"
              onClick={() => {
                void onSignOut();
              }}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 text-sm font-semibold border border-slate-200 dark:border-slate-700 transition-colors"
            >
              <LogOut className="w-4 h-4" />
              <span>{isAr ? 'تسجيل الخروج' : 'Sign Out'}</span>
            </button>
          )}

          <button
            type="button"
            onClick={onOpenLandingPage}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white hover:bg-slate-50 dark:bg-slate-900 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300 text-sm font-medium border border-slate-200 dark:border-slate-700 transition-colors"
          >
            <span>{isAr ? 'العودة للرئيسية' : 'Back to Home'}</span>
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-start gap-3.5 min-w-0">
            {isSafeImageDataUrl(adminProfile.avatarDataUrl) ? (
              <img
                src={adminProfile.avatarDataUrl}
                alt={adminProfile.fullNameEn}
                referrerPolicy="no-referrer"
                className="w-12 h-12 rounded-xl object-cover border border-slate-200 dark:border-slate-700 shrink-0 mt-0.5"
              />
            ) : (
              <div
                className="w-12 h-12 rounded-xl flex items-center justify-center text-white font-bold text-sm shrink-0 mt-0.5"
                style={{ backgroundColor: brandSettings.primaryColorHex || '#0f766e' }}
              >
                {brandSettings.shortCode || 'EEMP'}
              </div>
            )}
            <div className="space-y-1 min-w-0">
              <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                <span>
                  {isAr
                    ? 'مركز القيادة الإدارية لمنصة التسويق المتكاملة (EEMP)'
                    : 'End-to-End Marketing Platform (EEMP) Governance Console'}
                </span>
                <span aria-hidden="true">·</span>
                <span className="font-mono-tabular">
                  {adminProfile.email || currentUserEmail || 'EEMP Admin'}
                </span>
              </div>
              <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
                {isAr ? 'ملف الإدارة ولوحة التحكم الكاملة' : 'Admin Profile, EEMP Brand & Control Panel'}
              </h1>
              <p className="text-sm text-slate-600 dark:text-slate-400">
                {isAr
                  ? 'إدارة ملف المدير التنفيذي، وإعدادات هوية EEMP، وحسابات العملاء المسجلين، والصفحة الرئيسية، والمنشآت، والصلاحيات، والنسخ الاحتياطي.'
                  : 'Manage your executive admin profile, EEMP brand identity & UI, registered client portal users, landing page sales tiers, tenants, RBAC, and audit logs.'}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onOpenLandingPage}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-teal-800 dark:text-teal-200 bg-teal-50 dark:bg-teal-950/50 border border-teal-200 dark:border-teal-800/70 hover:bg-teal-100 dark:hover:bg-teal-900/50 rounded-lg transition-colors whitespace-nowrap"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              <span>{isAr ? 'معاينة الصفحة الرئيسية' : 'Preview Landing Page'}</span>
            </button>
            <button
              type="button"
              onClick={onExportFullBackup}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg transition-colors whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{isAr ? 'نسخ احتياطي JSON' : 'Export Backup JSON'}</span>
            </button>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg transition-colors whitespace-nowrap"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>{isAr ? 'استعادة نسخة' : 'Restore Backup'}</span>
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept="application/json"
              onChange={handleBackupFileChange}
              className="hidden"
            />
          </div>
        </div>

        {/* Compact Top Status Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-slate-100 dark:border-slate-800 text-xs">
          <div className="flex flex-wrap items-center gap-3">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 font-semibold">
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>
                {healthInfo?.status === 'ok'
                  ? isAr
                    ? `الخدمة نشطة (${healthInfo.database || 'eemp_db'})`
                    : `API & PostgreSQL Active (${healthInfo.database || 'eemp_db'})`
                  : isAr
                  ? 'لوحة تحكم مدير النظام العام'
                  : 'Super-Admin Control Plane'}
              </span>
            </span>
            <span className="text-slate-500 font-mono-tabular">
              {filteredLiveTenants.length} {isAr ? 'شركات تسويق' : 'Tenants'} · {managedDbCount} Managed / {externalDbCount} BYO-DB
            </span>
          </div>
          <button
            type="button"
            onClick={() => void loadPlatformAdminData()}
            disabled={loadingLiveTenants}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loadingLiveTenants ? 'animate-spin' : ''}`} />
            <span>{isAr ? 'تحديث البيانات الحية' : 'Refresh Live Telemetry'}</span>
          </button>
        </div>
      </section>

      {/* ENTERPRISE 2-COLUMN SHELL: LEFT SIDEBAR + MAIN CONTENT */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <aside className="lg:col-span-3 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-3 space-y-1 lg:sticky lg:top-20">
          <p className="px-3 py-2 text-[11px] font-bold uppercase tracking-wider text-slate-400">
            {isAr ? 'إدارة المنصة العامة' : 'Super-Admin Console'}
          </p>
          {(
            [
              { id: 'overview', icon: Activity, en: 'Overview', ar: 'نظرة عامة' },
              { id: 'tenants', icon: Building2, en: `Tenants Registry (${filteredLiveTenants.length})`, ar: `سجل شركات التسويق (${filteredLiveTenants.length})` },
              { id: 'domains', icon: Globe, en: 'Domains & Routing', ar: 'النطاقات والتوجيه' },
              { id: 'databases', icon: Database, en: 'Databases & Migrations', ar: 'قواعد البيانات والترحيل' },
              { id: 'profile', icon: Users, en: 'Global Users & Access', ar: 'المستخدمون والصلاحيات' },
              { id: 'landing', icon: CreditCard, en: 'Plans, Tiers & Billing', ar: 'الباقات والأسعار والعملات' },
              { id: 'branding', icon: Palette, en: 'Platform Brand & CMS', ar: 'هوية المنصة والواجهة' },
              { id: 'rbac', icon: Shield, en: `Operators RBAC (${adminSettings.teamMembers.length})`, ar: `فريق الإدارة (${adminSettings.teamMembers.length})` },
              { id: 'audit', icon: Lock, en: 'Health, Backups & Audit', ar: 'الصحة والنسخ وسجل التدقيق' },
            ] as const
          ).map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`w-full flex items-center gap-2.5 px-3 py-2.5 text-xs font-semibold rounded-xl transition-colors text-start ${
                  active
                    ? 'bg-teal-700 text-white shadow-xs'
                    : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span className="truncate">{isAr ? tab.ar : tab.en}</span>
              </button>
            );
          })}
        </aside>

        <div className="lg:col-span-9 space-y-6 min-w-0">

      {/* TAB: DOMAINS & ROUTING */}
      {activeTab === 'domains' && (
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-5">
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              {isAr ? 'النطاقات الفرعية والنطاقات المخصصة وحالة DNS' : 'Tenant Subdomains, Custom Domains & DNS Routing'}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {isAr
                ? 'كل وكالة تسويق تحصل على نطاق فرعي مسبق <slug>.marketing-ye.online ومسار /<slug>/client/portal، أو نطاق مخصص مباشر بدون بادئة (agencybrand.com/client/portal).'
                : 'Every marketing agency gets <slug>.marketing-ye.online + /<slug>/client/portal, or a direct custom domain without prefix (agencybrand.com/client/portal).'}
            </p>
          </div>

          <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-xl">
            <table className="w-full text-xs text-start">
              <thead className="bg-slate-50 dark:bg-slate-950 text-slate-500 border-b border-slate-200 dark:border-slate-800">
                <tr>
                  <th className="px-4 py-3 text-start">{isAr ? 'الشركة (<slug>)' : 'Tenant (<slug>)'}</th>
                  <th className="px-4 py-3 text-start">{isAr ? 'النطاق الفرعي' : 'Subdomain'}</th>
                  <th className="px-4 py-3 text-start">{isAr ? 'النطاق المخصص' : 'Custom Domain'}</th>
                  <th className="px-4 py-3 text-start">{isAr ? 'حالة DNS / SSL' : 'DNS / SSL'}</th>
                  <th className="px-4 py-3 text-start">{isAr ? 'إجراء' : 'Action'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredLiveTenants.map((t) => (
                  <tr key={t.slug}>
                    <td className="px-4 py-3">
                      <p className="font-bold text-slate-900 dark:text-white">{isAr ? t.nameAr : t.nameEn}</p>
                      <p dir="ltr" className="font-mono-tabular text-[11px] text-slate-500">{t.homePath}</p>
                    </td>
                    <td dir="ltr" className="px-4 py-3 font-mono-tabular text-teal-700 dark:text-teal-300">
                      {t.subdomain}
                    </td>
                    <td dir="ltr" className="px-4 py-3 font-mono-tabular text-slate-600 dark:text-slate-300">
                      {t.customDomain || '—'}
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full font-semibold ${
                          t.dnsStatus === 'verified'
                            ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300'
                            : 'bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300'
                        }`}
                      >
                        <ShieldCheck className="w-3 h-3" />
                        {t.dnsStatus === 'verified' ? 'Verified · TLS' : 'Pending DNS'}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <button
                        type="button"
                        disabled={verifyingSlug === t.slug}
                        onClick={() => void handleVerifyTenantDns(t.slug, t.customDomain)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 font-semibold bg-slate-100 dark:bg-slate-800 hover:bg-teal-700 hover:text-white rounded-lg transition-colors"
                      >
                        {verifyingSlug === t.slug ? <Loader2 className="w-3 h-3 animate-spin" /> : <RefreshCw className="w-3 h-3" />}
                        <span>{isAr ? 'فحص DNS' : 'Verify DNS'}</span>
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* TAB: DATABASES & BYO-DB MIGRATIONS */}
      {activeTab === 'databases' && (
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-5">
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              {isAr ? 'قواعد بيانات المنشآت المعزولة والترحيل الخارجي (BYO-DB)' : 'Isolated PostgreSQL Databases & BYO-DB Migrations'}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {isAr
                ? 'لوحة التحكم (eemp_db) + قاعدة مستقلة لكل شركة تسويق (eemp_tenant_<slug>) مع إمكانية التصدير أو الترحيل لخادم العميل.'
                : 'Control Plane (eemp_db) + dedicated isolated PostgreSQL DB per agency (eemp_tenant_<slug>) with verified external BYO-DB migration.'}
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
            <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
              <p className="text-slate-500">{isAr ? 'قاعدة لوحة التحكم' : 'Control Plane DB'}</p>
              <p dir="ltr" className="font-mono-tabular font-bold text-sm text-teal-700 dark:text-teal-300 mt-1">eemp_db</p>
            </div>
            <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
              <p className="text-slate-500">{isAr ? 'قواعد مدارة معزولة' : 'Managed Isolated DBs'}</p>
              <p className="font-mono-tabular font-bold text-sm text-slate-900 dark:text-white mt-1">{managedDbCount}</p>
            </div>
            <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
              <p className="text-slate-500">{isAr ? 'قواعد خارجية (BYO-DB)' : 'External BYO-DBs'}</p>
              <p className="font-mono-tabular font-bold text-sm text-amber-600 dark:text-amber-400 mt-1">{externalDbCount}</p>
            </div>
          </div>

          <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-xl">
            <table className="w-full text-xs text-start">
              <thead className="bg-slate-50 dark:bg-slate-950 text-slate-500 border-b border-slate-200 dark:border-slate-800">
                <tr>
                  <th className="px-4 py-3 text-start">{isAr ? 'المنشأة' : 'Tenant'}</th>
                  <th className="px-4 py-3 text-start">{isAr ? 'قاعدة البيانات' : 'Database'}</th>
                  <th className="px-4 py-3 text-start">{isAr ? 'الوضع' : 'Mode'}</th>
                  <th className="px-4 py-3 text-start">{isAr ? 'آخر نسخة' : 'Last Backup'}</th>
                  <th className="px-4 py-3 text-start">{isAr ? 'إدارة' : 'Manage'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredLiveTenants.map((t) => (
                  <tr key={t.slug}>
                    <td className="px-4 py-3 font-bold text-slate-900 dark:text-white">
                      {isAr ? t.nameAr : t.nameEn} <span dir="ltr" className="font-mono-tabular text-slate-400 font-normal">({t.slug})</span>
                    </td>
                    <td dir="ltr" className="px-4 py-3 font-mono-tabular text-teal-700 dark:text-teal-300">
                      {t.dbName}
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`px-2 py-0.5 rounded-full font-semibold ${
                          t.dbMode === 'external'
                            ? 'bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300'
                            : 'bg-teal-50 dark:bg-teal-950/50 text-teal-700 dark:text-teal-300'
                        }`}
                      >
                        {t.dbMode === 'external' ? 'External BYO-DB' : 'Managed Isolated'}
                      </span>
                    </td>
                    <td className="px-4 py-3 font-mono-tabular text-slate-500">
                      {t.lastBackupAt ? new Date(t.lastBackupAt).toLocaleDateString() : '—'}
                    </td>
                    <td className="px-4 py-3">
                      <button
                        type="button"
                        onClick={() => setDbModalTarget({ slug: t.slug, name: isAr ? t.nameAr : t.nameEn })}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg"
                      >
                        <Server className="w-3.5 h-3.5" />
                        <span>{isAr ? 'فحص / نسخ / ترحيل' : 'Inspect / Backup / Migrate'}</span>
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* TAB 1: EXECUTIVE OVERVIEW */}
      {activeTab === 'overview' && (
        <section className="space-y-6">
          <div className="grid grid-cols-2 lg:grid-cols-3 gap-4">
            {[
              {
                en: 'Active Marketing Agencies',
                ar: 'شركات التسويق النشطة',
                val: filteredLiveTenants.filter((t) => t.isActive).length,
              },
              {
                en: 'Total Marketing Customers',
                ar: 'إجمالي عملاء التسويق',
                val: portalState.clients.length,
              },
              {
                en: 'Managed / External DBs',
                ar: 'قواعد البيانات (مدارة / خارجية)',
                val: `${managedDbCount} / ${externalDbCount}`,
              },
              {
                en: 'Active Domains & Routes',
                ar: 'النطاقات والمسارات النشطة',
                val: activeDomainsCount,
              },
              {
                en: 'Monthly Retainer MRR',
                ar: 'الإيراد الشهري المتكرر',
                val: `$${totalMrr.toLocaleString()}`,
              },
              {
                en: 'Platform API Health',
                ar: 'حالة خادم المنصة',
                val: healthInfo?.status === 'ok' ? (isAr ? 'نشط 100%' : 'Active · Healthy') : 'Checking...',
              },
            ].map((kpi, idx) => (
              <div
                key={idx}
                className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5"
              >
                <div className="text-xs text-slate-500 dark:text-slate-400">
                  {isAr ? kpi.ar : kpi.en}
                </div>
                <div className="text-2xl font-bold font-mono-tabular text-slate-900 dark:text-slate-100 mt-1">
                  {kpi.val}
                </div>
              </div>
            ))}
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
            <div className="flex items-center gap-2">
              <Database className="w-4 h-4 text-teal-700 dark:text-teal-300" />
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {isAr ? 'جرد الأصول المولّدة عبر الاستوديو' : 'Studio Asset Inventory'}
              </h2>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 text-xs">
              {[
                { en: 'Saved Marketing Plans', ar: 'خطط التسويق المحفوظة', v: stats.savedPlans },
                { en: 'Tenant Brand Kits', ar: 'الهويات المؤسسية', v: stats.brands },
                { en: 'Media & Video Kits', ar: 'حزم الميديا والفيديو', v: stats.mediaKits },
                { en: 'Paid Ads Kits', ar: 'حزم الإعلانات المدفوعة', v: stats.adsKits },
                { en: 'Funnels & Landing Pages', ar: 'الأقماع والصفحات', v: stats.funnels },
                { en: 'CRM Pipeline Leads', ar: 'عملاء CRM المحتملون', v: stats.leads },
                { en: 'Public Learning Hubs', ar: 'أكاديميات التعليم', v: stats.learningHubs },
                { en: 'User Manuals', ar: 'أدلة المستخدم', v: stats.manuals },
              ].map((row, idx) => (
                <div
                  key={idx}
                  className="p-3.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800"
                >
                  <div className="text-slate-500 dark:text-slate-400">
                    {isAr ? row.ar : row.en}
                  </div>
                  <div className="text-lg font-bold font-mono-tabular text-slate-900 dark:text-slate-100 mt-1">
                    {row.v}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* TAB 2: TENANT GOVERNANCE & LIVE REGISTRY */}
      {activeTab === 'tenants' && (
        <section className="space-y-5">
          {/* Live PostgreSQL Marketing Company Tenants Registry */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-slate-900 dark:text-white">
                  {isAr ? 'سجل شركات التسويق المسجّلة (<slug>)' : 'Registered Marketing Company Tenants (<slug>)'}
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  {isAr
                    ? 'تحكم بحالة المنشأة وقاعدة بياناتها المعزولة، افتح مساحة عملها بنقرة، أو انسخ رابط بوابة عملائها.'
                    : 'Search, activate/suspend, inspect DB mode, open any tenant workspace, or copy its isolated client portal URL.'}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute start-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={tenantSearch}
                    onChange={(e) => setTenantSearch(e.target.value)}
                    placeholder={isAr ? 'بحث بالمعرّف أو الاسم...' : 'Search slug or name...'}
                    className="ps-8 pe-3 py-1.5 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                  />
                </div>
                <button
                  type="button"
                  onClick={onOpenAddProduction}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>{isAr ? 'إضافة شركة تسويق' : 'Provision Tenant'}</span>
                </button>
              </div>
            </div>

            <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-xl">
              <table className="w-full text-xs text-start">
                <thead className="bg-slate-50 dark:bg-slate-950 text-slate-500 border-b border-slate-200 dark:border-slate-800">
                  <tr>
                    <th className="px-4 py-3 text-start">{isAr ? 'الشركة (<slug>)' : 'Agency (<slug>)'}</th>
                    <th className="px-4 py-3 text-start">{isAr ? 'الحالة' : 'Status'}</th>
                    <th className="px-4 py-3 text-start">{isAr ? 'قاعدة البيانات' : 'DB Mode'}</th>
                    <th className="px-4 py-3 text-start">{isAr ? 'إجراءات سريعة' : 'Quick Actions'}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {filteredLiveTenants.map((t) => {
                    const portalFullUrl = t.customDomain
                      ? `https://${t.customDomain}/client/portal`
                      : `https://${t.slug}.marketing-ye.online/client/portal`;
                    return (
                      <tr key={t.slug}>
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-2">
                            <span className="font-bold text-slate-900 dark:text-white">{isAr ? t.nameAr : t.nameEn}</span>
                            {t.isPlatformTenant && (
                              <span className="px-1.5 py-0.5 text-[10px] font-bold bg-amber-500/20 text-amber-700 dark:text-amber-300 rounded">
                                Flagship
                              </span>
                            )}
                          </div>
                          <p dir="ltr" className="font-mono-tabular text-[11px] text-slate-500">{t.slug} · {t.dbName}</p>
                        </td>
                        <td className="px-4 py-3">
                          <span
                            className={`px-2 py-0.5 rounded-full font-semibold ${
                              t.isActive
                                ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300'
                                : 'bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300'
                            }`}
                          >
                            {t.isActive ? (isAr ? 'نشط' : 'Active') : isAr ? 'معلّق' : 'Suspended'}
                          </span>
                        </td>
                        <td className="px-4 py-3">
                          <button
                            type="button"
                            onClick={() => setDbModalTarget({ slug: t.slug, name: isAr ? t.nameAr : t.nameEn })}
                            className="inline-flex items-center gap-1 px-2 py-1 font-mono-tabular text-[11px] bg-slate-100 dark:bg-slate-800 hover:bg-teal-700 hover:text-white rounded-lg transition-colors"
                          >
                            <Database className="w-3 h-3" />
                            <span>{t.dbMode === 'external' ? 'BYO-DB' : 'Managed'}</span>
                          </button>
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex flex-wrap items-center gap-1.5">
                            {onOpenTenantWorkspace && (
                              <button
                                type="button"
                                onClick={() => onOpenTenantWorkspace(t.slug)}
                                className="px-2.5 py-1 font-semibold bg-teal-700 text-white hover:bg-teal-800 rounded-lg"
                              >
                                {isAr ? 'فتح مساحة العمل' : 'Open Workspace'}
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => copyAdminText(`portal_${t.slug}`, portalFullUrl)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg"
                            >
                              {copiedKey === `portal_${t.slug}` ? <Check className="w-3 h-3 text-emerald-600" /> : <Copy className="w-3 h-3" />}
                              <span>{isAr ? 'نسخ رابط البوابة' : 'Copy Portal URL'}</span>
                            </button>
                            {!t.isPlatformTenant && (
                              <button
                                type="button"
                                disabled={togglingSlug === t.slug}
                                onClick={() => void handleToggleTenantStatus(t.slug, t.isActive)}
                                className="px-2.5 py-1 font-medium border border-slate-200 dark:border-slate-700 rounded-lg hover:border-rose-500"
                              >
                                {t.isActive ? (isAr ? 'تعليق' : 'Suspend') : isAr ? 'تفعيل' : 'Activate'}
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {isAr
                  ? 'حوكمة المنشآت وتفعيل الوحدات والحصص'
                  : 'Per-Tenant Governance, Quotas & Module Controls'}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {isAr
                  ? 'تحكم بحالة كل منصة، باقة الاشتراك، حصة استدعاءات الذكاء الاصطناعي، والوحدات المتاحة.'
                  : 'Configure workspace status, tier, monthly AI credit limits, and enabled modules for each production.'}
              </p>
            </div>
            <button
              type="button"
              onClick={onOpenAddProduction}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{isAr ? 'إضافة منشأة / عميل منصة' : 'Add Tenant / Production'}</span>
            </button>
          </div>

          <div className="space-y-4">
            {productions.map((prod) => {
              const cfg = getTenantConfig(prod.slug);
              return (
                <div
                  key={prod.slug}
                  className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 space-y-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                        {prod.nameEn} · <span className="font-arabic">{prod.nameAr}</span>
                      </div>
                      <div className="text-xs font-mono-tabular text-slate-500" dir="ltr">
                        {prod.url}
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <select
                        value={cfg.planTier}
                        onChange={(e) =>
                          updateTenantConfig(prod.slug, {
                            planTier: e.target.value as ClientAccountTier,
                          })
                        }
                        className="px-2.5 py-1 text-xs bg-slate-100 dark:bg-slate-800 rounded-lg"
                      >
                        <option value="starter">Starter</option>
                        <option value="growth">Growth</option>
                        <option value="enterprise">Enterprise</option>
                      </select>
                      <div className="inline-flex items-center gap-1.5 text-xs">
                        <span className="text-slate-500">{isAr ? 'حصة AI:' : 'AI Quota:'}</span>
                        <input
                          type="number"
                          min={50}
                          max={10000}
                          step={50}
                          value={cfg.monthlyAiQuota}
                          onChange={(e) =>
                            updateTenantConfig(prod.slug, {
                              monthlyAiQuota: Math.max(50, Number(e.target.value) || 500),
                            })
                          }
                          className="w-20 px-2 py-1 text-xs font-mono-tabular bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded"
                        />
                      </div>
                      <button
                        type="button"
                        onClick={() => updateTenantConfig(prod.slug, { enabled: !cfg.enabled })}
                        className={`px-3 py-1 text-xs font-medium rounded-lg ${
                          cfg.enabled
                            ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300'
                            : 'bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300'
                        }`}
                      >
                        {cfg.enabled ? (isAr ? 'مفعّل' : 'Active') : isAr ? 'موقوف' : 'Suspended'}
                      </button>
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-1.5 pt-2 border-t border-slate-100 dark:border-slate-800">
                    {(
                      [
                        ['marketingPlans', 'Plans', 'الخطط'],
                        ['brandGenerator', 'Brand & Docs', 'الهوية'],
                        ['multiCampaignsAds', 'Ads', 'الإعلانات'],
                        ['mediaVideoAi', 'Media & Video', 'الميديا'],
                        ['funnelsCrm', 'Funnels CRM', 'الأقماع'],
                        ['salesClientPortal', 'Client Portal', 'بوابة العميل'],
                        ['publicLearning', 'Learning', 'التعليم'],
                        ['userManuals', 'Manuals', 'الأدلة'],
                      ] as const
                    ).map(([k, en, ar]) => {
                      const on = cfg.modules[k];
                      return (
                        <button
                          key={k}
                          type="button"
                          onClick={() => toggleTenantModule(prod.slug, k)}
                          className={`px-2.5 py-1 text-[11px] font-medium rounded-md border transition-colors ${
                            on
                              ? 'border-teal-600 bg-teal-50/70 dark:bg-teal-950/40 text-teal-800 dark:text-teal-200'
                              : 'border-slate-200 dark:border-slate-800 text-slate-400 line-through'
                          }`}
                        >
                          {isAr ? ar : en}
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
          </div>
        </section>
      )}

      {/* TAB 3: TEAM & RBAC */}
      {activeTab === 'rbac' && (
        <section className="space-y-6">
          {/* Team Members */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
            <div className="flex items-center gap-2">
              <Users className="w-4 h-4 text-teal-700 dark:text-teal-300" />
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {isAr ? 'أعضاء فريق الاستوديو والأدوار' : 'Studio Operators & Team Roles'}
              </h2>
            </div>

            <form
              onSubmit={handleAddTeamMember}
              className="grid grid-cols-1 md:grid-cols-4 gap-2.5"
            >
              <input
                type="text"
                required
                value={memberName}
                onChange={(e) => setMemberName(e.target.value)}
                placeholder={isAr ? 'الاسم الكامل' : 'Full Name'}
                className="px-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
              />
              <input
                type="email"
                required
                value={memberEmail}
                onChange={(e) => setMemberEmail(e.target.value)}
                placeholder={isAr ? 'البريد الإلكتروني' : 'Email Address'}
                className="px-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
              />
              <select
                value={memberRole}
                onChange={(e) => setMemberRole(e.target.value as StudioRole)}
                className="px-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
              >
                {(Object.keys(ROLE_LABELS) as StudioRole[]).map((r) => (
                  <option key={r} value={r}>
                    {isAr ? ROLE_LABELS[r].ar : ROLE_LABELS[r].en}
                  </option>
                ))}
              </select>
              <button
                type="submit"
                className="px-3 py-2 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg"
              >
                {isAr ? 'إضافة عضو' : 'Add Operator'}
              </button>
            </form>

            <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl">
              {adminSettings.teamMembers.map((m) => (
                <div
                  key={m.id}
                  className="px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs"
                >
                  <div>
                    <div className="font-semibold text-slate-900 dark:text-slate-100">{m.name}</div>
                    <div className="text-slate-500 font-mono-tabular">{m.email}</div>
                  </div>
                  <div className="flex items-center gap-2">
                    <select
                      value={m.role}
                      onChange={(e) => handleChangeMemberRole(m.id, e.target.value as StudioRole)}
                      className="px-2 py-1 bg-slate-100 dark:bg-slate-800 rounded"
                    >
                      {(Object.keys(ROLE_LABELS) as StudioRole[]).map((r) => (
                        <option key={r} value={r}>
                          {isAr ? ROLE_LABELS[r].ar : ROLE_LABELS[r].en}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={() => handleToggleMemberActive(m.id)}
                      className={`px-2.5 py-1 rounded font-medium ${
                        m.active
                          ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300'
                          : 'bg-slate-100 dark:bg-slate-800 text-slate-500'
                      }`}
                    >
                      {m.active ? (isAr ? 'نشط' : 'Active') : isAr ? 'موقوف' : 'Paused'}
                    </button>
                    {m.role !== 'super_admin' && (
                      <button
                        type="button"
                        onClick={() => handleRemoveMember(m.id)}
                        aria-label="Remove member"
                        className="p-1 text-slate-400 hover:text-rose-600"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Role Permission Matrix */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {isAr ? 'مصفوفة صلاحيات الأدوار (RBAC)' : 'Role Permission Matrix (RBAC)'}
            </h3>
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-start">
                <thead className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                  <tr>
                    <th className="py-2 px-3 text-start">{isAr ? 'الدور' : 'Role'}</th>
                    <th className="py-2 px-3 text-center">{isAr ? 'توليد AI' : 'Generate AI'}</th>
                    <th className="py-2 px-3 text-center">{isAr ? 'إدارة الهوية' : 'Manage Brands'}</th>
                    <th className="py-2 px-3 text-center">{isAr ? 'النشر الاجتماعي' : 'Publish Social'}</th>
                    <th className="py-2 px-3 text-center">{isAr ? 'العملاء والفواتير' : 'Clients & Billing'}</th>
                    <th className="py-2 px-3 text-center">{isAr ? 'لوحة الإدارة' : 'Admin Console'}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {(Object.keys(ROLE_LABELS) as StudioRole[]).map((role) => {
                    const perms = adminSettings.rolePermissions[role];
                    return (
                      <tr key={role}>
                        <td className="py-2.5 px-3 font-medium text-slate-900 dark:text-slate-100">
                          {isAr ? ROLE_LABELS[role].ar : ROLE_LABELS[role].en}
                        </td>
                        {(
                          [
                            'generateAi',
                            'manageBrands',
                            'publishSocial',
                            'manageClientsBilling',
                            'accessAdminPanel',
                          ] as const
                        ).map((pk) => (
                          <td key={pk} className="py-2.5 px-3 text-center">
                            <button
                              type="button"
                              onClick={() => handleToggleRolePermission(role, pk)}
                              className={`px-2.5 py-1 rounded text-[11px] font-mono-tabular font-semibold ${
                                perms[pk]
                                  ? 'bg-teal-50 dark:bg-teal-950/60 text-teal-700 dark:text-teal-300'
                                  : 'bg-slate-100 dark:bg-slate-800 text-slate-400'
                              }`}
                            >
                              {perms[pk] ? 'ALLOW' : 'DENY'}
                            </button>
                          </td>
                        ))}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </section>
      )}

      {/* TAB: ADMIN PROFILE & SECURITY VAULT */}
      {activeTab === 'profile' && (
        <AdminProfilePanel
          adminProfile={adminProfile}
          brandSettings={brandSettings}
          adminToken={adminToken}
          authHeaders={authHeaders}
          uiLang={uiLang}
          onUpdateProfile={(nextProfile) =>
            onUpdateAdminSettings({ ...adminSettings, adminProfile: nextProfile })
          }
          onSetAdminToken={onSetAdminToken}
          onAuditEvent={onAuditEvent}
          onNotify={onNotify}
        />
      )}

      {/* TAB 4: EEMP BRAND SETTINGS, THEMES & FEATURE FLAGS */}
      {activeTab === 'branding' && (
        <EempBrandSettingsPanel
          adminSettings={adminSettings}
          productions={productions}
          uiLang={uiLang}
          surfaceTheme={surfaceTheme}
          accentTheme={accentTheme}
          accentOptions={accentOptions}
          eempLightLineMode={eempLightLineMode}
          tenantLightLineOverrides={tenantLightLineOverrides}
          onUpdateAdminSettings={onUpdateAdminSettings}
          onChangeUiLang={onChangeUiLang}
          onChangeSurfaceTheme={onChangeSurfaceTheme}
          onChangeAccentTheme={onChangeAccentTheme}
          onChangeEempLightLineMode={onChangeEempLightLineMode}
          onChangeTenantLightLineMode={onChangeTenantLightLineMode}
          onAuditEvent={onAuditEvent}
          onNotify={onNotify}
        />
      )}

      {/* TAB 5: AUDIT LOG */}
      {activeTab === 'audit' && (
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="relative flex-1 min-w-[220px]">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute start-3 top-2.5" />
              <input
                type="text"
                value={auditSearch}
                onChange={(e) => setAuditSearch(e.target.value)}
                placeholder={isAr ? 'بحث في سجل التدقيق...' : 'Filter audit events...'}
                className="w-full ps-8 pe-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
              />
            </div>
            <button
              type="button"
              onClick={handleExportAuditCsv}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{isAr ? 'تصدير CSV' : 'Export Audit CSV'}</span>
            </button>
          </div>

          <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-xl">
            <table className="w-full text-xs text-start">
              <thead className="bg-slate-50 dark:bg-slate-950 text-slate-500 border-b border-slate-200 dark:border-slate-800">
                <tr>
                  <th className="py-2.5 px-3 text-start">{isAr ? 'الوقت' : 'Timestamp'}</th>
                  <th className="py-2.5 px-3 text-start">{isAr ? 'المنفّذ' : 'Actor'}</th>
                  <th className="py-2.5 px-3 text-start">{isAr ? 'الإجراء' : 'Action'}</th>
                  <th className="py-2.5 px-3 text-start">{isAr ? 'التفاصيل' : 'Details'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredAuditLogs.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="p-6 text-center text-slate-500">
                      {isAr ? 'لا توجد أحداث مطابقة.' : 'No matching audit events.'}
                    </td>
                  </tr>
                ) : (
                  filteredAuditLogs.slice(0, 60).map((ev) => (
                    <tr key={ev.id}>
                      <td className="py-2 px-3 font-mono-tabular text-slate-500 whitespace-nowrap">
                        {new Date(ev.timestampMs).toLocaleString()}
                      </td>
                      <td className="py-2 px-3 text-slate-700 dark:text-slate-300">{ev.actor}</td>
                      <td className="py-2 px-3 font-mono-tabular font-semibold text-teal-700 dark:text-teal-300">
                        {ev.action}
                      </td>
                      <td className="py-2 px-3 text-slate-600 dark:text-slate-400">{ev.details}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* TAB: LANDING PAGE & SALES TIERS CMS */}
      {activeTab === 'landing' && (
        <section className="space-y-6">
          {/* Visibility & Publishing Controls */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {isAr
                    ? 'التحكم بالصفحة الرئيسية وأقسام العرض'
                    : 'Home Landing Page Visibility & Sections'}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  {isAr
                    ? 'كل تعديل هنا ينعكس فوراً على الصفحة الرئيسية العامة وقسم باقات المبيعات.'
                    : 'Every change here updates the live Home Landing Page, Media Studio showcase, and Sales Tiers immediately.'}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleResetLandingDefaults}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>{isAr ? 'استعادة الافتراضي' : 'Reset Defaults'}</span>
                </button>
                <button
                  type="button"
                  onClick={onOpenLandingPage}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>{isAr ? 'فتح الصفحة الرئيسية الآن' : 'Open Live Landing Page'}</span>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
              {(
                [
                  ['enabled', 'Default Entry Page', 'صفحة الدخول الافتراضية'],
                  ['showMediaShowcase', 'Media Studio Showcase', 'استوديو الوسائط والإنتاج'],
                  ['showLivePortfolio', 'Live Tenants Portfolio', 'محفظة المشاريع الحية'],
                  ['showSalesTiers', 'Sales Tiers & Pricing', 'باقات المبيعات والأسعار'],
                  ['showLeadCapture', 'Onboarding Inquiry Form', 'نموذج طلب الباقة والانضمام'],
                ] as const
              ).map(([key, en, ar]) => {
                const active = landingCfg[key];
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => updateLandingConfig({ [key]: !active })}
                    className={`flex flex-col items-start justify-between gap-2 p-3 rounded-xl border text-start transition-colors ${
                      active
                        ? 'border-teal-600/60 bg-teal-50/50 dark:bg-teal-950/30'
                        : 'border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/40'
                    }`}
                  >
                    <span className="text-xs font-medium text-slate-800 dark:text-slate-200">
                      {isAr ? ar : en}
                    </span>
                    <span
                      className={`text-[11px] font-mono-tabular font-semibold ${
                        active ? 'text-emerald-700 dark:text-emerald-400' : 'text-slate-400'
                      }`}
                    >
                      {active ? (isAr ? 'مفعّل' : 'VISIBLE') : isAr ? 'مخفي' : 'HIDDEN'}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Bilingual Hero Copy & Commercial Contact */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5">
            <div className="flex items-center gap-2">
              <Globe className="w-4 h-4 text-teal-700 dark:text-teal-300" />
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {isAr
                  ? 'نصوص الواجهة الرئيسية ثنائية اللغة وبيانات التواصل'
                  : 'Bilingual Hero Copy & Commercial Contact'}
              </h2>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 text-xs">
              <div>
                <label className="block text-slate-500 mb-1">Hero Eyebrow (English)</label>
                <input
                  type="text"
                  value={landingCfg.heroEyebrowEn}
                  onChange={(e) => updateLandingConfig({ heroEyebrowEn: e.target.value })}
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-slate-500 mb-1">العنوان التمهيدي (العربية)</label>
                <input
                  type="text"
                  dir="rtl"
                  value={landingCfg.heroEyebrowAr}
                  onChange={(e) => updateLandingConfig({ heroEyebrowAr: e.target.value })}
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg font-arabic"
                />
              </div>

              <div>
                <label className="block text-slate-500 mb-1">Hero Headline (English)</label>
                <input
                  type="text"
                  value={landingCfg.heroHeadlineEn}
                  onChange={(e) => updateLandingConfig({ heroHeadlineEn: e.target.value })}
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-slate-500 mb-1">العنوان الرئيسي (العربية)</label>
                <input
                  type="text"
                  dir="rtl"
                  value={landingCfg.heroHeadlineAr}
                  onChange={(e) => updateLandingConfig({ heroHeadlineAr: e.target.value })}
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg font-arabic"
                />
              </div>

              <div>
                <label className="block text-slate-500 mb-1">Hero Subheadline (English)</label>
                <textarea
                  rows={2}
                  value={landingCfg.heroSubheadlineEn}
                  onChange={(e) => updateLandingConfig({ heroSubheadlineEn: e.target.value })}
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-slate-500 mb-1">الوصف التنفيذي (العربية)</label>
                <textarea
                  rows={2}
                  dir="rtl"
                  value={landingCfg.heroSubheadlineAr}
                  onChange={(e) => updateLandingConfig({ heroSubheadlineAr: e.target.value })}
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg font-arabic"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-500 mb-1">Primary CTA (EN)</label>
                  <input
                    type="text"
                    value={landingCfg.primaryCtaEn}
                    onChange={(e) => updateLandingConfig({ primaryCtaEn: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-slate-500 mb-1">Secondary CTA (EN)</label>
                  <input
                    type="text"
                    value={landingCfg.secondaryCtaEn}
                    onChange={(e) => updateLandingConfig({ secondaryCtaEn: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-500 mb-1">زر الإجراء الرئيسي (AR)</label>
                  <input
                    type="text"
                    dir="rtl"
                    value={landingCfg.primaryCtaAr}
                    onChange={(e) => updateLandingConfig({ primaryCtaAr: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg font-arabic"
                  />
                </div>
                <div>
                  <label className="block text-slate-500 mb-1">زر الإجراء الثانوي (AR)</label>
                  <input
                    type="text"
                    dir="rtl"
                    value={landingCfg.secondaryCtaAr}
                    onChange={(e) => updateLandingConfig({ secondaryCtaAr: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg font-arabic"
                  />
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-4 border-t border-slate-100 dark:border-slate-800 text-xs">
              <div>
                <label className="block text-slate-500 mb-1">
                  {isAr ? 'البريد التجاري الرسمي' : 'Official Sales Email'}
                </label>
                <input
                  type="email"
                  value={landingCfg.contactEmail}
                  onChange={(e) => updateLandingConfig({ contactEmail: e.target.value })}
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-slate-500 mb-1">
                  {isAr ? 'رقم واتساب المبيعات' : 'Sales WhatsApp Number'}
                </label>
                <input
                  type="text"
                  value={landingCfg.whatsappNumber}
                  onChange={(e) => updateLandingConfig({ whatsappNumber: e.target.value })}
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg font-mono-tabular"
                />
              </div>
              <div>
                <label className="block text-slate-500 mb-1">
                  {isAr ? 'نسبة خصم الاشتراك السنوي (%)' : 'Annual Billing Discount (%)'}
                </label>
                <input
                  type="number"
                  min={0}
                  max={50}
                  value={landingCfg.annualDiscountPercent}
                  onChange={(e) =>
                    updateLandingConfig({
                      annualDiscountPercent: Math.max(0, Math.min(50, Number(e.target.value) || 0)),
                    })
                  }
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg font-mono-tabular"
                />
              </div>
            </div>
          </div>

          {/* Sales Tiers & Pricing Packages Manager */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Tag className="w-4 h-4 text-teal-700 dark:text-teal-300" />
                <div>
                  <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {isAr
                      ? 'مدير باقات المبيعات والأسعار (Sales Tiers)'
                      : 'Sales Tiers & Commercial Packages Manager'}
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {isAr
                      ? 'عدّل الأسعار، حدود الحصص، المميزات بالعربية والإنجليزية، والباقة الموصى بها.'
                      : 'Configure pricing, AI/video quotas, bilingual deliverables, and the recommended package.'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={handleAddSalesTier}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{isAr ? 'إضافة باقة مبيعات' : 'Add Sales Tier'}</span>
              </button>
            </div>

            <div className="space-y-5">
              {landingCfg.salesTiers.map((tier, idx) => (
                <div
                  key={tier.id}
                  className={`rounded-xl border p-5 space-y-4 ${
                    tier.featured
                      ? 'border-teal-600/70 bg-teal-50/20 dark:bg-teal-950/15'
                      : 'border-slate-200 dark:border-slate-800 bg-slate-50/40 dark:bg-slate-950/30'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-200/80 dark:border-slate-800">
                    <div className="flex items-center gap-2.5">
                      <span className="text-xs font-mono-tabular font-semibold text-slate-400">
                        {String(idx + 1).padStart(2, '0')}.
                      </span>
                      <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                        {isAr ? tier.nameAr : tier.nameEn}
                      </span>
                      <span className="text-xs font-mono-tabular text-teal-700 dark:text-teal-300">
                        ${tier.monthlyPriceUsd.toLocaleString()}/mo
                      </span>
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleSetFeaturedTier(tier.id)}
                        className={`px-2.5 py-1 text-xs font-medium rounded-lg border transition-colors ${
                          tier.featured
                            ? 'bg-teal-700 text-white border-teal-700'
                            : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-teal-600'
                        }`}
                      >
                        {tier.featured
                          ? isAr
                            ? 'الباقة الموصى بها'
                            : 'Featured Tier'
                          : isAr
                          ? 'تعيين كموصى بها'
                          : 'Set as Featured'}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleRemoveSalesTier(tier.id)}
                        className="p-1.5 text-slate-400 hover:text-rose-600 rounded-lg"
                        title={isAr ? 'حذف الباقة' : 'Remove tier'}
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-4 gap-3 text-xs">
                    <div>
                      <label className="block text-slate-500 mb-1">Tier Name (EN)</label>
                      <input
                        type="text"
                        value={tier.nameEn}
                        onChange={(e) => updateSalesTier(tier.id, { nameEn: e.target.value })}
                        className="w-full px-3 py-2 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block text-slate-500 mb-1">اسم الباقة (AR)</label>
                      <input
                        type="text"
                        dir="rtl"
                        value={tier.nameAr}
                        onChange={(e) => updateSalesTier(tier.id, { nameAr: e.target.value })}
                        className="w-full px-3 py-2 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg font-arabic"
                      />
                    </div>
                    <div>
                      <label className="block text-slate-500 mb-1">
                        {isAr ? 'السعر الشهري (USD)' : 'Monthly Price (USD)'}
                      </label>
                      <input
                        type="number"
                        min={0}
                        step={10}
                        value={tier.monthlyPriceUsd}
                        onChange={(e) =>
                          updateSalesTier(tier.id, {
                            monthlyPriceUsd: Math.max(0, Number(e.target.value) || 0),
                          })
                        }
                        className="w-full px-3 py-2 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg font-mono-tabular"
                      />
                    </div>
                    <div>
                      <label className="block text-slate-500 mb-1">
                        {isAr ? 'مستوى ربط بوابة العميل' : 'Portal Account Tier Mapping'}
                      </label>
                      <select
                        value={tier.tierKey}
                        onChange={(e) =>
                          updateSalesTier(tier.id, {
                            tierKey: e.target.value as ClientAccountTier,
                          })
                        }
                        className="w-full px-3 py-2 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                      >
                        <option value="starter">Starter</option>
                        <option value="growth">Growth</option>
                        <option value="enterprise">Enterprise</option>
                      </select>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                    <div>
                      <label className="block text-slate-500 mb-1">Audience Subtitle (EN)</label>
                      <input
                        type="text"
                        value={tier.audienceEn}
                        onChange={(e) => updateSalesTier(tier.id, { audienceEn: e.target.value })}
                        className="w-full px-3 py-2 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block text-slate-500 mb-1">وصف الجمهور المستهدف (AR)</label>
                      <input
                        type="text"
                        dir="rtl"
                        value={tier.audienceAr}
                        onChange={(e) => updateSalesTier(tier.id, { audienceAr: e.target.value })}
                        className="w-full px-3 py-2 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg font-arabic"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-xs">
                    <div>
                      <label className="block text-slate-500 mb-1">
                        {isAr ? 'حد المنشآت' : 'Tenants Limit'}
                      </label>
                      <input
                        type="text"
                        value={tier.limits.tenants}
                        onChange={(e) =>
                          updateSalesTierLimits(tier.id, { tenants: e.target.value })
                        }
                        className="w-full px-3 py-2 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block text-slate-500 mb-1">
                        {isAr ? 'رصيد الذكاء الاصطناعي' : 'AI Credits Limit'}
                      </label>
                      <input
                        type="text"
                        value={tier.limits.aiCreditsPerMonth}
                        onChange={(e) =>
                          updateSalesTierLimits(tier.id, { aiCreditsPerMonth: e.target.value })
                        }
                        className="w-full px-3 py-2 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block text-slate-500 mb-1">
                        {isAr ? 'تصدير الفيديو' : 'Video Exports Limit'}
                      </label>
                      <input
                        type="text"
                        value={tier.limits.videoExportsPerMonth}
                        onChange={(e) =>
                          updateSalesTierLimits(tier.id, { videoExportsPerMonth: e.target.value })
                        }
                        className="w-full px-3 py-2 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block text-slate-500 mb-1">
                        {isAr ? 'بوابات العملاء' : 'Client Portals Limit'}
                      </label>
                      <input
                        type="text"
                        value={tier.limits.clientPortals}
                        onChange={(e) =>
                          updateSalesTierLimits(tier.id, { clientPortals: e.target.value })
                        }
                        className="w-full px-3 py-2 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                    <div>
                      <label className="block text-slate-500 mb-1">
                        Features English (one per line)
                      </label>
                      <textarea
                        rows={4}
                        value={tier.featuresEn.join('\n')}
                        onChange={(e) =>
                          updateSalesTier(tier.id, {
                            featuresEn: e.target.value
                              .split('\n')
                              .map((s) => s.trim())
                              .filter(Boolean),
                          })
                        }
                        className="w-full px-3 py-2 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block text-slate-500 mb-1">
                        المميزات بالعربية (سطر لكل ميزة)
                      </label>
                      <textarea
                        rows={4}
                        dir="rtl"
                        value={tier.featuresAr.join('\n')}
                        onChange={(e) =>
                          updateSalesTier(tier.id, {
                            featuresAr: e.target.value
                              .split('\n')
                              .map((s) => s.trim())
                              .filter(Boolean),
                          })
                        }
                        className="w-full px-3 py-2 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg font-arabic"
                      />
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>
      )}
        </div>
      </div>

      {dbModalTarget && (
        <TenantDatabaseManagerModal
          isOpen={Boolean(dbModalTarget)}
          tenantSlug={dbModalTarget.slug}
          tenantName={dbModalTarget.name}
          authHeaders={authHeaders || {}}
          uiLang={uiLang}
          onClose={() => setDbModalTarget(null)}
          onNotify={onNotify}
          onStatusChanged={() => {
            void loadPlatformAdminData();
          }}
        />
      )}
    </div>
  );
};
