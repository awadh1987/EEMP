import React, { useEffect, useState } from 'react';
import {
  Briefcase,
  Building2,
  CheckCircle2,
  Globe,
  KeyRound,
  Languages,
  Lock,
  LogIn,
  LogOut,
  Moon,
  Save,
  Shield,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Sun,
  UserCircle2,
  Users,
  Webhook,
  X,
} from 'lucide-react';
import type { UiLanguage } from '../i18n/uiStrings';
import type { ProductionProfile } from '../types/marketing';
import type { AdminUserProfile, PortalRegisteredUser } from '../types/enterpriseStudio';
import type { StudioAccentTheme, StudioSurfaceTheme } from '../types/endToEnd';
import type { WorkspaceViewId } from './WorkspaceLauncherNav';
import { isSafeImageDataUrl } from '../utils/imageUpload';

export type ProfileIdentityKind = 'super_admin' | 'workspace_staff' | 'client_portal' | 'visitor';

interface UserProfileDrawerProps {
  open: boolean;
  onClose: () => void;
  uiLang: UiLanguage;
  isSuperAdmin: boolean;
  isSessionActive: boolean;
  authLoading: boolean;
  selectedProduction: ProductionProfile;
  activeAdminProfile: AdminUserProfile;
  clientUser: PortalRegisteredUser | null;
  firebaseUserLabel: string | null;
  firebaseUserEmail?: string | null;
  authHeaders?: Record<string, string>;
  surfaceTheme: StudioSurfaceTheme;
  accentTheme: StudioAccentTheme;
  accentOptions: Array<{ id: StudioAccentTheme; label: string; labelAr: string; swatch: string }>;
  onChangeUiLang: (lang: UiLanguage) => void;
  onChangeSurfaceTheme: (s: StudioSurfaceTheme) => void;
  onChangeAccentTheme: (a: StudioAccentTheme) => void;
  onNavigateView: (view: WorkspaceViewId) => void;
  onSignIn: () => void;
  onSignOut: () => void;
  onNotify?: (type: 'success' | 'error', text: string) => void;
}

export const UserProfileDrawer: React.FC<UserProfileDrawerProps> = ({
  open,
  onClose,
  uiLang,
  isSuperAdmin,
  isSessionActive,
  authLoading,
  selectedProduction,
  activeAdminProfile,
  clientUser,
  firebaseUserLabel,
  firebaseUserEmail,
  authHeaders,
  surfaceTheme,
  accentTheme,
  accentOptions,
  onChangeUiLang,
  onChangeSurfaceTheme,
  onChangeAccentTheme,
  onNavigateView,
  onSignIn,
  onSignOut,
  onNotify,
}) => {
  const isAr = uiLang === 'ar';
  const [activeTab, setActiveTab] = useState<'identity' | 'preferences' | 'security'>('identity');
  const [fullName, setFullName] = useState(clientUser?.fullName || '');
  const [companyName, setCompanyName] = useState(clientUser?.companyName || '');
  const [phone, setPhone] = useState(clientUser?.whatsapp || '');
  const [savingProfile, setSavingProfile] = useState(false);

  useEffect(() => {
    setFullName(clientUser?.fullName || '');
    setCompanyName(clientUser?.companyName || '');
    setPhone(clientUser?.whatsapp || '');
  }, [clientUser]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const staffRoles = new Set(['tenant_admin', 'workspace_admin', 'owner', 'strategist', 'designer', 'sales_manager']);
  const identityKind: ProfileIdentityKind = isSuperAdmin
    ? 'super_admin'
    : !isSessionActive
    ? 'visitor'
    : clientUser && staffRoles.has((clientUser.role || '').toLowerCase())
    ? 'workspace_staff'
    : clientUser
    ? 'client_portal'
    : 'workspace_staff';

  const displayName =
    identityKind === 'super_admin'
      ? firebaseUserLabel || (isAr ? activeAdminProfile.fullNameAr : activeAdminProfile.fullNameEn)
      : identityKind === 'visitor'
      ? isAr
        ? 'زائر المنصة'
        : 'Platform Visitor'
      : clientUser?.fullName || firebaseUserLabel || (isAr ? selectedProduction.nameAr : selectedProduction.nameEn);

  const displayEmail =
    identityKind === 'super_admin'
      ? firebaseUserEmail || activeAdminProfile.email
      : clientUser?.email || firebaseUserEmail || '';

  const roleBadgeLabel =
    identityKind === 'super_admin'
      ? isAr
        ? 'مدير المنصة العام (إشراف تجميعي)'
        : 'Platform Super Admin (Aggregate)'
      : identityKind === 'workspace_staff'
      ? isAr
        ? `إدارة وفريق الوكالة · ${selectedProduction.slug}`
        : `Workspace Admin & Staff · ${selectedProduction.slug}`
      : identityKind === 'client_portal'
      ? isAr
        ? `عميل بوابة · ${selectedProduction.nameAr}`
        : `Client Portal · ${selectedProduction.nameEn}`
      : isAr
      ? 'وضع الزائر'
      : 'Visitor Mode';

  const jump = (view: WorkspaceViewId) => {
    onNavigateView(view);
    onClose();
  };

  const handleSavePortalProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!clientUser) return;
    setSavingProfile(true);
    try {
      const res = await fetch('/api/portal-auth/profile', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          ...(authHeaders || {}),
        },
        body: JSON.stringify({
          fullName: fullName.trim(),
          companyName: companyName.trim(),
          whatsapp: phone.trim(),
        }),
      });
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: string; detail?: string };
        onNotify?.('error', data.error || data.detail || (isAr ? 'تعذر تحديث الملف الشخصي' : 'Failed to update profile'));
        return;
      }
      onNotify?.('success', isAr ? 'تم تحديث بيانات ملفك الشخصي بنجاح.' : 'Profile updated successfully.');
    } catch {
      onNotify?.('error', isAr ? 'تعذر الاتصال بالخادم.' : 'Network error while saving profile.');
    } finally {
      setSavingProfile(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-slate-950/50 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label={isAr ? 'الملف الشخصي وإعدادات الحساب' : 'User Profile & Account Drawer'}
    >
      <div className="flex-1" onClick={onClose} aria-hidden="true" />
      <aside
        dir={isAr ? 'rtl' : 'ltr'}
        className="w-full max-w-[440px] h-full bg-white dark:bg-slate-950 border-s border-slate-200 dark:border-slate-800 shadow-2xl flex flex-col overflow-hidden"
      >
        {/* Top Identity Header */}
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-900/80 flex items-start justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-11 h-11 rounded-2xl bg-teal-700 text-white flex items-center justify-center font-bold text-base shrink-0 overflow-hidden shadow-xs">
              {identityKind === 'super_admin' && isSafeImageDataUrl(activeAdminProfile.avatarDataUrl) ? (
                <img
                  src={activeAdminProfile.avatarDataUrl}
                  alt={displayName}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              ) : (
                <span>{(displayName || 'U').slice(0, 1).toUpperCase()}</span>
              )}
            </div>
            <div className="min-w-0">
              <h2
                dir="auto"
                style={{ unicodeBidi: 'plaintext' }}
                className="text-sm font-bold text-slate-900 dark:text-white truncate"
              >
                {displayName}
              </h2>
              {displayEmail && (
                <div
                  dir="auto"
                  style={{ unicodeBidi: 'plaintext' }}
                  className="text-[11px] text-slate-500 dark:text-slate-400 truncate"
                >
                  {displayEmail}
                </div>
              )}
              <span className="mt-1 inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-teal-50 dark:bg-teal-950/70 text-teal-800 dark:text-teal-200 border border-teal-200/80 dark:border-teal-800">
                {identityKind === 'super_admin' ? (
                  <Shield className="w-3 h-3 shrink-0" />
                ) : (
                  <Lock className="w-3 h-3 shrink-0" />
                )}
                <span className="truncate">{roleBadgeLabel}</span>
              </span>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={isAr ? 'إغلاق' : 'Close'}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-200/60 dark:hover:bg-slate-800"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Visitor-only View */}
        {identityKind === 'visitor' ? (
          <div className="flex-1 overflow-y-auto p-5 space-y-5">
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60 p-4 space-y-3">
              <div className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
                <UserCircle2 className="w-5 h-5 text-teal-600" />
                <span>{isAr ? 'ابدأ رحلتك في EEMP' : 'Sign In or Onboard'}</span>
              </div>
              <p
                dir="auto"
                style={{ unicodeBidi: 'plaintext' }}
                className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed"
              >
                {isAr
                  ? 'سجّل الدخول للوصول إلى مساحة عمل وكالتك أو بوابة العملاء المعزولة وإعدادات النطاق والويب هوك.'
                  : 'Sign in to access your isolated agency workspace or client portal, campaigns, and custom settings.'}
              </p>
              <div className="grid grid-cols-1 gap-2 pt-1">
                <button
                  type="button"
                  disabled={authLoading}
                  onClick={() => {
                    onClose();
                    onSignIn();
                  }}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold transition-colors disabled:opacity-60"
                >
                  <LogIn className="w-4 h-4" />
                  <span>{isAr ? 'تسجيل الدخول بحساب جوجل' : 'Sign in with Google'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => jump('clientAuth')}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold transition-colors"
                >
                  <KeyRound className="w-4 h-4 text-teal-600" />
                  <span>{isAr ? 'دخول / تسجيل بوابة الوكالة والعميل' : 'Workspace & Client Portal Login'}</span>
                </button>
              </div>
            </div>

            {/* Quick Language & Theme for Visitors */}
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 p-4 space-y-3">
              <div className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                {isAr ? 'اللغة والمظهر' : 'Language & Appearance'}
              </div>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => onChangeUiLang(isAr ? 'en' : 'ar')}
                  className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  <Languages className="w-3.5 h-3.5 text-teal-600" />
                  <span>{isAr ? 'English' : 'العربية'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => onChangeSurfaceTheme(surfaceTheme === 'light' ? 'dark' : 'light')}
                  className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  {surfaceTheme === 'light' ? <Moon className="w-3.5 h-3.5 text-teal-600" /> : <Sun className="w-3.5 h-3.5 text-amber-400" />}
                  <span>{surfaceTheme === 'light' ? (isAr ? 'داكن' : 'Dark') : isAr ? 'فاتح' : 'Light'}</span>
                </button>
              </div>
            </div>
          </div>
        ) : (
          <>
            {/* Sub-Tabs */}
            <div className="px-4 pt-3 pb-2 border-b border-slate-200 dark:border-slate-800 flex items-center gap-1.5">
              {(
                [
                  { id: 'identity', icon: UserCircle2, en: 'Identity & Shortcuts', ar: 'الهوية والاختصارات' },
                  { id: 'preferences', icon: SlidersHorizontal, en: 'Preferences', ar: 'التفضيلات' },
                  { id: 'security', icon: ShieldCheck, en: 'Security', ar: 'الأمان والجلسة' },
                ] as const
              ).map((tab) => {
                const Icon = tab.icon;
                const active = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setActiveTab(tab.id)}
                    className={`flex-1 inline-flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-xl text-[11px] font-semibold transition-colors ${
                      active
                        ? 'bg-teal-700 text-white'
                        : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">{isAr ? tab.ar : tab.en}</span>
                  </button>
                );
              })}
            </div>

            {/* Body */}
            <div className="flex-1 overflow-y-auto p-5 space-y-5">
              {activeTab === 'identity' && (
                <>
                  {/* SUPER ADMIN IDENTITY SECTION (NO <slug> SWITCHER!) */}
                  {identityKind === 'super_admin' && (
                    <div className="space-y-3">
                      <div className="rounded-2xl border border-teal-200 dark:border-teal-800 bg-teal-50/70 dark:bg-teal-950/40 p-4 space-y-2">
                        <div className="flex items-center gap-2 text-xs font-bold text-teal-900 dark:text-teal-200">
                          <Shield className="w-4 h-4 shrink-0" />
                          <span>
                            {isAr ? 'حوكمة المنصة المعزولة (تجميعي فقط)' : 'Platform Governance Identity (Aggregate-Only)'}
                          </span>
                        </div>
                        <p
                          dir="auto"
                          style={{ unicodeBidi: 'plaintext' }}
                          className="text-[11px] text-teal-800/90 dark:text-teal-200/80 leading-relaxed"
                        >
                          {isAr
                            ? 'بصفتك المدير العام للمنصة، يمكنك متابعة المؤشرات التجميعية وحالة الباقات وDNS فقط، مع حجب كامل لمساحات عمل الوكالات ومفاتيح الويب هوك وبيانات عملائها.'
                            : 'As Platform Super Admin, oversight is strictly aggregate-only (status, tier, DNS/billing health). Access to isolated agency workspaces, client PII, and agency webhook secrets is blocked.'}
                        </p>
                      </div>

                      <div className="space-y-2">
                        <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                          {isAr ? 'روابط حوكمة المنصة' : 'Governance Controls'}
                        </div>
                        <button
                          type="button"
                          onClick={() => jump('admin')}
                          className="w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-900 text-xs font-semibold text-slate-800 dark:text-slate-100"
                        >
                          <span className="inline-flex items-center gap-2">
                            <ShieldCheck className="w-4 h-4 text-teal-600" />
                            <span>{isAr ? 'لوحة حوكمة المنصة وسجل التدقيق' : 'Platform Governance & Audit Log'}</span>
                          </span>
                          <span className="text-[10px] text-teal-700 dark:text-teal-300">{isAr ? 'فتح' : 'Open'}</span>
                        </button>
                      </div>
                    </div>
                  )}

                  {/* WORKSPACE / AGENCY OWNER & STAFF SECTION */}
                  {identityKind === 'workspace_staff' && (
                    <div className="space-y-3">
                      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60 p-4 space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-2 text-xs font-bold text-slate-900 dark:text-white">
                            <Building2 className="w-4 h-4 text-teal-600" />
                            <span dir="auto" style={{ unicodeBidi: 'plaintext' }}>
                              {isAr ? selectedProduction.nameAr : selectedProduction.nameEn}
                            </span>
                          </span>
                          <span className="px-2 py-0.5 rounded-md bg-slate-200/80 dark:bg-slate-800 text-[10px] font-mono text-slate-700 dark:text-slate-300">
                            {selectedProduction.slug}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400">
                          {isAr
                            ? 'مساحة عمل معزولة بالكامل. مفاتيح الويب هوك وإعدادات النطاق المخصص مرئية لمشرفي هذه المساحة فقط.'
                            : 'Isolated workspace scope. Webhook signing secrets and custom domain controls are restricted exclusively to this workspace.'}
                        </p>
                      </div>

                      <div className="space-y-2">
                        <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                          {isAr ? 'اختصارات إدارة مساحة العمل' : 'Workspace Admin Shortcuts'}
                        </div>
                        <button
                          type="button"
                          onClick={() => jump('commerce')}
                          className="w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl border border-amber-200 dark:border-amber-800/80 bg-amber-50/50 dark:bg-amber-950/30 hover:bg-amber-100/60 dark:hover:bg-amber-950/50 text-xs font-semibold text-slate-900 dark:text-slate-100"
                        >
                          <span className="inline-flex items-center gap-2">
                            <Sparkles className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                            <span>{isAr ? 'شحن رصيد الذكاء الاصطناعي والأسعار' : 'Prepaid AI Credits & Pricing'}</span>
                          </span>
                          <span className="text-[10px] text-amber-700 dark:text-amber-300 font-bold">{isAr ? 'فتح' : 'Open'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => jump('commsInfra')}
                          className="w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-900 text-xs font-semibold text-slate-800 dark:text-slate-100"
                        >
                          <span className="inline-flex items-center gap-2">
                            <Webhook className="w-4 h-4 text-teal-600" />
                            <span>{isAr ? 'الويب هوك والنطاق المخصص' : 'Webhooks & Custom Domains'}</span>
                          </span>
                          <span className="text-[10px] text-teal-700 dark:text-teal-300">{isAr ? 'إدارة' : 'Manage'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => jump('tenantUsers')}
                          className="w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-900 text-xs font-semibold text-slate-800 dark:text-slate-100"
                        >
                          <span className="inline-flex items-center gap-2">
                            <Users className="w-4 h-4 text-teal-600" />
                            <span>{isAr ? 'فريق مساحة العمل والصلاحيات' : 'Workspace Team & RBAC'}</span>
                          </span>
                          <span className="text-[10px] text-teal-700 dark:text-teal-300">{isAr ? 'فتح' : 'Open'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => jump('portal')}
                          className="w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-900 text-xs font-semibold text-slate-800 dark:text-slate-100"
                        >
                          <span className="inline-flex items-center gap-2">
                            <Briefcase className="w-4 h-4 text-teal-600" />
                            <span>{isAr ? 'بوابة عملاء الوكالة' : 'Agency Client Portal'}</span>
                          </span>
                          <span className="text-[10px] text-teal-700 dark:text-teal-300">{isAr ? 'فتح' : 'Open'}</span>
                        </button>
                      </div>
                    </div>
                  )}

                  {/* CLIENT / PORTAL USER SECTION */}
                  {identityKind === 'client_portal' && (
                    <div className="space-y-4">
                      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60 p-4 space-y-1.5">
                        <div className="flex items-center gap-2 text-xs font-bold text-slate-900 dark:text-white">
                          <Globe className="w-4 h-4 text-teal-600" />
                          <span>
                            {isAr
                              ? `مزوّد الخدمة المرتبط: ${selectedProduction.nameAr}`
                              : `Linked Provider: ${selectedProduction.nameEn}`}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400">
                          {isAr
                            ? 'بياناتك وطلباتك وحملاتك معزولة تماماً عن أي عملاء آخرين.'
                            : 'Your account, orders, and campaign creatives are strictly isolated from all other clients.'}
                        </p>
                      </div>

                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={() => jump('portal')}
                          className="flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-900 text-xs font-semibold text-slate-800 dark:text-slate-100"
                        >
                          <Briefcase className="w-3.5 h-3.5 text-teal-600" />
                          <span>{isAr ? 'طلباتي وحملاتي' : 'Orders & Campaigns'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => jump('clientAuth')}
                          className="flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-900 text-xs font-semibold text-slate-800 dark:text-slate-100"
                        >
                          <KeyRound className="w-3.5 h-3.5 text-teal-600" />
                          <span>{isAr ? 'حساب البوابة' : 'Portal Account'}</span>
                        </button>
                      </div>

                      {clientUser && (
                        <form onSubmit={handleSavePortalProfile} className="space-y-3 pt-2 border-t border-slate-200 dark:border-slate-800">
                          <div className="text-xs font-bold text-slate-800 dark:text-slate-100">
                            {isAr ? 'تحديث بياناتي' : 'Update My Details'}
                          </div>
                          <div>
                            <label className="block text-[11px] font-medium text-slate-500 mb-1">
                              {isAr ? 'الاسم الكامل' : 'Full Name'}
                            </label>
                            <input
                              type="text"
                              dir="auto"
                              value={fullName}
                              onChange={(e) => setFullName(e.target.value)}
                              className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-white"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] font-medium text-slate-500 mb-1">
                              {isAr ? 'الشركة / النشاط' : 'Company'}
                            </label>
                            <input
                              type="text"
                              dir="auto"
                              value={companyName}
                              onChange={(e) => setCompanyName(e.target.value)}
                              className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-white"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] font-medium text-slate-500 mb-1">
                              {isAr ? 'واتساب / الهاتف' : 'WhatsApp / Phone'}
                            </label>
                            <input
                              type="text"
                              dir="auto"
                              value={phone}
                              onChange={(e) => setPhone(e.target.value)}
                              className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-white"
                            />
                          </div>
                          <button
                            type="submit"
                            disabled={savingProfile}
                            className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold disabled:opacity-60"
                          >
                            <Save className="w-3.5 h-3.5" />
                            <span>{savingProfile ? (isAr ? 'جاري الحفظ...' : 'Saving...') : isAr ? 'حفظ التغييرات' : 'Save Changes'}</span>
                          </button>
                        </form>
                      )}
                    </div>
                  )}
                </>
              )}

              {activeTab === 'preferences' && (
                <div className="space-y-4">
                  <div className="space-y-2">
                    <div className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                      {isAr ? 'اللغة والاتجاه' : 'Language & Direction'}
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => onChangeUiLang('ar')}
                        className={`px-3 py-2.5 rounded-xl border text-xs font-semibold ${
                          isAr
                            ? 'border-teal-600 bg-teal-50 dark:bg-teal-950/50 text-teal-900 dark:text-teal-200'
                            : 'border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        العربية (RTL)
                      </button>
                      <button
                        type="button"
                        onClick={() => onChangeUiLang('en')}
                        className={`px-3 py-2.5 rounded-xl border text-xs font-semibold ${
                          !isAr
                            ? 'border-teal-600 bg-teal-50 dark:bg-teal-950/50 text-teal-900 dark:text-teal-200'
                            : 'border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        English (LTR)
                      </button>
                    </div>
                  </div>

                  <div className="space-y-2">
                    <div className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                      {isAr ? 'وضع المظهر' : 'Theme Mode'}
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => onChangeSurfaceTheme('dark')}
                        className={`flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl border text-xs font-semibold ${
                          surfaceTheme !== 'light'
                            ? 'border-teal-600 bg-teal-50 dark:bg-teal-950/50 text-teal-900 dark:text-teal-200'
                            : 'border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        <Moon className="w-4 h-4 text-teal-600" />
                        <span>{isAr ? 'داكن' : 'Dark'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onChangeSurfaceTheme('light')}
                        className={`flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl border text-xs font-semibold ${
                          surfaceTheme === 'light'
                            ? 'border-teal-600 bg-teal-50 dark:bg-teal-950/50 text-teal-900 dark:text-teal-200'
                            : 'border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        <Sun className="w-4 h-4 text-teal-600" />
                        <span>{isAr ? 'فاتح' : 'Light'}</span>
                      </button>
                    </div>
                  </div>

                  <div className="space-y-2">
                    <div className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                      {isAr ? 'لون التمييز' : 'Accent Color'}
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {accentOptions.map((item) => (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => onChangeAccentTheme(item.id)}
                          title={isAr ? item.labelAr : item.label}
                          className={`w-7 h-7 rounded-full transition-transform ${
                            accentTheme === item.id
                              ? 'ring-2 ring-offset-2 ring-slate-900 dark:ring-white dark:ring-offset-slate-950 scale-110'
                              : 'opacity-80 hover:opacity-100'
                          }`}
                          style={{ backgroundColor: item.swatch }}
                        />
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {activeTab === 'security' && (
                <div className="space-y-4">
                  <div className="rounded-2xl border border-emerald-200 dark:border-emerald-900 bg-emerald-50/70 dark:bg-emerald-950/30 p-4 space-y-2">
                    <div className="flex items-center gap-2 text-xs font-bold text-emerald-900 dark:text-emerald-200">
                      <CheckCircle2 className="w-4 h-4 shrink-0" />
                      <span>{isAr ? 'حالة الجلسة والعزل نشطة' : 'Session & Isolation Verified'}</span>
                    </div>
                    <ul className="text-[11px] text-emerald-800 dark:text-emerald-200/90 space-y-1">
                      <li>
                        • {isAr ? 'نطاق المصادقة:' : 'Auth Scope:'}{' '}
                        <strong>
                          {identityKind === 'super_admin'
                            ? isAr
                              ? 'حوكمة المنصة التجميعية فقط'
                              : 'Aggregate Platform Governance Only'
                            : selectedProduction.slug}
                        </strong>
                      </li>
                      <li>
                        • {isAr ? 'الحماية:' : 'Protection:'}{' '}
                        {identityKind === 'super_admin'
                          ? isAr
                            ? 'مصادقة Firebase + MFA (حجب مساحات الوكالات)'
                            : 'Firebase Auth + MFA (Workspace Isolation Enforced)'
                          : isAr
                          ? 'جلسة مشفرة ومقيّدة بمساحة العمل'
                          : 'Workspace-scoped encrypted session'}
                      </li>
                    </ul>
                  </div>

                  {identityKind !== 'super_admin' && (
                    <button
                      type="button"
                      onClick={() => jump('clientAuth')}
                      className="w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-900 text-xs font-semibold text-slate-800 dark:text-slate-100"
                    >
                      <span className="inline-flex items-center gap-2">
                        <KeyRound className="w-4 h-4 text-teal-600" />
                        <span>{isAr ? 'تغيير كلمة المرور وإدارة الجلسات' : 'Password & Active Sessions'}</span>
                      </span>
                      <span className="text-[10px] text-teal-700 dark:text-teal-300">{isAr ? 'فتح' : 'Open'}</span>
                    </button>
                  )}

                  {identityKind === 'super_admin' && (
                    <button
                      type="button"
                      onClick={() => jump('admin')}
                      className="w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-900 text-xs font-semibold text-slate-800 dark:text-slate-100"
                    >
                      <span className="inline-flex items-center gap-2">
                        <Sparkles className="w-4 h-4 text-teal-600" />
                        <span>{isAr ? 'مراجعة سجل التدقيق العام' : 'Inspect Platform Audit Trail'}</span>
                      </span>
                      <span className="text-[10px] text-teal-700 dark:text-teal-300">{isAr ? 'فتح' : 'Open'}</span>
                    </button>
                  )}
                </div>
              )}
            </div>

            {/* Footer Sign Out */}
            <div className="p-4 border-t border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/70">
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onSignOut();
                }}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 hover:bg-rose-100 dark:hover:bg-rose-950/70 text-xs font-semibold transition-colors"
              >
                <LogOut className="w-4 h-4" />
                <span>{isAr ? 'تسجيل الخروج' : 'Sign Out'}</span>
              </button>
            </div>
          </>
        )}
      </aside>
    </div>
  );
};
