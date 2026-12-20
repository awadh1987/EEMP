import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  CheckCircle2,
  Loader2,
  Lock,
  Plus,
  Search,
  Shield,
  Trash2,
  UserCircle2,
  Users,
} from 'lucide-react';
import { useActionGuard } from '../hooks/useActionGuard';
import { resolveTenantScopePolicy } from '../utils/authHeaders';
import { isSafeImageDataUrl } from '../utils/imageUpload';
import type {
  BrandedFeedbackState,
  PlatformOpsSnapshot,
  PlatformUserProfile,
  TenantUserRole,
  UserRolePermissions,
} from '../types/platformOps';
import type { UiLanguage } from '../i18n/uiStrings';

interface TenantUsersHubProps {
  uiLang: UiLanguage;
  snapshot: PlatformOpsSnapshot;
  selectedTenantSlug: string;
  isolatedAgencySlug?: string | null;
  isSuperAdmin?: boolean;
  onSnapshotUpdated: (next: PlatformOpsSnapshot) => void;
  onFeedback: (state: BrandedFeedbackState | null) => void;
  onNotify: (type: 'success' | 'error', text: string) => void;
}

const ROLE_LABELS: Record<TenantUserRole, { en: string; ar: string }> = {
  super_admin: { en: 'Super Admin', ar: 'مدير عام للمنصة' },
  tenant_owner: { en: 'Tenant Owner', ar: 'مالك المنشأة' },
  marketing_manager: { en: 'Marketing Manager', ar: 'مدير التسويق' },
  finance_officer: { en: 'Finance Officer', ar: 'مسؤول المحاسبة' },
  support_agent: { en: 'Support & Comms', ar: 'خدمة العملاء والتواصل' },
  client_viewer: { en: 'Client Viewer', ar: 'مشاهد (عميل)' },
};

const DEFAULT_PERMS: UserRolePermissions = {
  canManageUsers: false,
  canManageChannels: true,
  canManageWebhooks: false,
  canManageDomains: false,
  canImportExportDocs: true,
  canViewAccounting: false,
  canLaunchCampaigns: true,
};

export const TenantUsersHub: React.FC<TenantUsersHubProps> = ({
  uiLang,
  snapshot,
  selectedTenantSlug,
  isolatedAgencySlug = null,
  isSuperAdmin = false,
  onSnapshotUpdated,
  onFeedback,
  onNotify,
}) => {
  const isAr = uiLang === 'ar';
  const { runGuarded, isBusy } = useActionGuard();
  const avatarInputRef = useRef<HTMLInputElement | null>(null);

  const scopePolicy = useMemo(
    () =>
      resolveTenantScopePolicy({
        isolatedAgencySlug,
        isSuperAdmin,
        activeTenantSlug: selectedTenantSlug,
      }),
    [isolatedAgencySlug, isSuperAdmin, selectedTenantSlug]
  );

  const scopedTenants = useMemo(() => {
    if (scopePolicy.canSwitchTenants) return snapshot.tenants;
    return snapshot.tenants.filter((t) => t.slug === scopePolicy.lockedSlug);
  }, [snapshot.tenants, scopePolicy]);

  const [tenantFilter, setTenantFilter] = useState<string>(
    scopePolicy.lockedSlug || 'all'
  );
  const [searchQuery, setSearchQuery] = useState('');
  const [editingUserId, setEditingUserId] = useState<number | 'new'>('new');

  // Full User Profile Form State
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [userTenantSlug, setUserTenantSlug] = useState<string>(
    scopePolicy.lockedSlug || selectedTenantSlug || '_platform'
  );

  useEffect(() => {
    if (!scopePolicy.canSwitchTenants && scopePolicy.lockedSlug) {
      setTenantFilter(scopePolicy.lockedSlug);
      setUserTenantSlug(scopePolicy.lockedSlug);
    }
  }, [scopePolicy.canSwitchTenants, scopePolicy.lockedSlug]);

  const effectiveTenantFilter = scopePolicy.canSwitchTenants
    ? tenantFilter
    : scopePolicy.lockedSlug || selectedTenantSlug || 'eemp';

  const effectiveUserTenantSlug = scopePolicy.canSwitchTenants
    ? userTenantSlug
    : scopePolicy.lockedSlug || selectedTenantSlug || 'eemp';

  const lockedTenantLabel = useMemo(() => {
    const slug = scopePolicy.lockedSlug || selectedTenantSlug || 'eemp';
    const match = scopedTenants.find((t) => t.slug === slug);
    return match ? (isAr ? match.nameAr : match.nameEn) : slug;
  }, [scopedTenants, scopePolicy.lockedSlug, selectedTenantSlug, isAr]);
  const [role, setRole] = useState<TenantUserRole>('marketing_manager');
  const [status, setStatus] = useState<'active' | 'invited' | 'suspended'>('active');
  const [phone, setPhone] = useState('');
  const [whatsapp, setWhatsapp] = useState('');
  const [jobTitle, setJobTitle] = useState('');
  const [department, setDepartment] = useState('Marketing');
  const [locale, setLocale] = useState<'en' | 'ar'>('en');
  const [avatarUrl, setAvatarUrl] = useState('');
  const [mfaEnabled, setMfaEnabled] = useState(false);
  const [permissions, setPermissions] = useState<UserRolePermissions>(DEFAULT_PERMS);

  const filteredUsers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return snapshot.users.filter((u) => {
      if (effectiveTenantFilter !== 'all' && u.tenantSlug !== effectiveTenantFilter) return false;
      if (!q) return true;
      return (
        u.fullName.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        u.department.toLowerCase().includes(q) ||
        u.role.toLowerCase().includes(q)
      );
    });
  }, [snapshot.users, effectiveTenantFilter, searchQuery]);

  const loadUserIntoEditor = (user: PlatformUserProfile) => {
    setEditingUserId(user.id);
    setFullName(user.fullName);
    setEmail(user.email);
    setUserTenantSlug(scopePolicy.lockedSlug || user.tenantSlug);
    setRole(user.role);
    setStatus(user.status);
    setPhone(user.phone);
    setWhatsapp(user.whatsapp);
    setJobTitle(user.jobTitle);
    setDepartment(user.department);
    setLocale(user.locale);
    setAvatarUrl(user.avatarUrl);
    setMfaEnabled(user.mfaEnabled);
    setPermissions(user.permissions);
  };

  const resetNewUser = () => {
    setEditingUserId('new');
    setFullName('');
    setEmail('');
    setUserTenantSlug(
      scopePolicy.lockedSlug ||
        (tenantFilter === 'all' ? selectedTenantSlug || '_platform' : tenantFilter)
    );
    setRole('marketing_manager');
    setStatus('active');
    setPhone('');
    setWhatsapp('');
    setJobTitle('');
    setDepartment('Marketing');
    setLocale(uiLang);
    setAvatarUrl('');
    setMfaEnabled(false);
    setPermissions(DEFAULT_PERMS);
  };

  const handleAvatarUpload = (file: File) => {
    if (!file.type.startsWith('image/') || file.size > 1.5 * 1024 * 1024) {
      onNotify(
        'error',
        isAr ? 'اختر صورة بحد أقصى 1.5 ميجابايت.' : 'Please choose an image under 1.5 MB.'
      );
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      if (isSafeImageDataUrl(result)) setAvatarUrl(result);
    };
    reader.readAsDataURL(file);
  };

  const handleSaveUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!fullName.trim() || !email.trim()) return;

    await runGuarded('save_tenant_user', async () => {
      onFeedback({
        visible: true,
        phase: 'saving',
        titleEn: editingUserId === 'new' ? 'Creating Tenant User' : 'Updating User Profile',
        titleAr: editingUserId === 'new' ? 'جاري إنشاء حساب المستخدم' : 'جاري تحديث ملف المستخدم',
        detailEn: `Saving RBAC permissions and profile in PostgreSQL for ${email}.`,
        detailAr: `حفظ الصلاحيات والملف الشخصي في PostgreSQL للحساب ${email}.`,
        progress: 72,
      });
      try {
        const isNew = editingUserId === 'new';
        const url = isNew ? '/api/platform/users' : `/api/platform/users/${editingUserId}`;
        const idemKey = `user-${effectiveUserTenantSlug}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
        const res = await fetch(url, {
          method: isNew ? 'POST' : 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            'X-Tenant-Slug': effectiveUserTenantSlug,
            'Idempotency-Key': idemKey,
          },
          body: JSON.stringify({
            tenantSlug: effectiveUserTenantSlug,
            fullName,
            email,
            role,
            status,
            phone,
            whatsapp,
            jobTitle,
            department,
            locale,
            avatarUrl,
            mfaEnabled,
            permissions,
          }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Failed to save user.');
        onSnapshotUpdated(data.snapshot);
        if (isNew) resetNewUser();
        onFeedback(null);
        onNotify(
          'success',
          isAr ? 'تم حفظ ملف المستخدم والصلاحيات بنجاح.' : 'User profile & RBAC permissions saved.'
        );
      } catch (err) {
        onFeedback({
          visible: true,
          phase: 'error',
          titleEn: 'Save Failed',
          titleAr: 'تعذر الحفظ',
          detailEn: err instanceof Error ? err.message : 'Unable to save user profile.',
        });
      }
    });
  };

  const handleDeleteUser = async (id: number) => {
    await runGuarded(`del_user_${id}`, async () => {
      const res = await fetch(`/api/platform/users/${id}`, { method: 'DELETE' });
      const data = await res.json();
      if (res.ok && data.snapshot) {
        onSnapshotUpdated(data.snapshot);
        if (editingUserId === id) resetNewUser();
        onNotify('success', isAr ? 'تم حذف المستخدم.' : 'User removed from workspace.');
      }
    });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div className="space-y-1.5">
          <p className="text-xs font-semibold text-teal-700 dark:text-teal-300">
            {isAr
              ? 'محرك تعدد المستخدمين لكل منشأة · الصلاحيات والملفات الشخصية'
              : 'Multi-User RBAC Engine · Per-Tenant Teams & Full User Profiles'}
          </p>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-50">
            {isAr ? 'إدارة المستخدمين والملفات الشخصية' : 'Tenant Users & Profile Control Panel'}
          </h1>
        </div>

        <button
          type="button"
          onClick={resetNewUser}
          className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg transition-colors whitespace-nowrap self-start lg:self-auto"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>{isAr ? 'إضافة مستخدم جديد' : 'Add Tenant User'}</span>
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left: User Directory Table */}
        <div className="lg:col-span-7 eemp-light-card eemp-glass-surface rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden flex flex-col">
          <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center gap-3">
            <div className="relative flex-1 min-w-[180px]">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute top-1/2 -translate-y-1/2 start-3" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={isAr ? 'ابحث بالاسم أو البريد...' : 'Search by name, email, or role...'}
                className="w-full ps-8 pe-3 py-1.5 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg"
              />
            </div>

            {scopePolicy.canSwitchTenants ? (
              <select
                value={tenantFilter}
                onChange={(e) => setTenantFilter(e.target.value)}
                className="px-3 py-1.5 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg"
              >
                <option value="all">{isAr ? 'جميع المنشآت' : 'All Tenants'}</option>
                <option value="_platform">{isAr ? 'إدارة المنصة (EEMP)' : 'EEMP Platform Core'}</option>
                {scopedTenants.map((t) => (
                  <option key={t.slug} value={t.slug}>
                    {isAr ? t.nameAr : t.nameEn}
                  </option>
                ))}
              </select>
            ) : (
              <span className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-lg">
                <Lock className="w-3 h-3 text-teal-600 dark:text-teal-400 shrink-0" />
                <span>{lockedTenantLabel}</span>
              </span>
            )}
          </div>

          <div className="divide-y divide-slate-100 dark:divide-slate-800 flex-1">
            {filteredUsers.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-500">
                <Users className="w-6 h-6 mx-auto mb-2 text-slate-400" />
                {isAr ? 'لا يوجد مستخدمون مطابقون للبحث.' : 'No users match this filter.'}
              </div>
            ) : (
              filteredUsers.map((u) => {
                const selected = editingUserId === u.id;
                return (
                  <div
                    key={u.id}
                    onClick={() => loadUserIntoEditor(u)}
                    className={`p-4 flex items-center justify-between gap-3 cursor-pointer transition-colors ${
                      selected
                        ? 'bg-teal-50/70 dark:bg-teal-950/40'
                        : 'hover:bg-slate-50/80 dark:hover:bg-slate-800/50'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      {isSafeImageDataUrl(u.avatarUrl) ? (
                        <img
                          src={u.avatarUrl}
                          alt={u.fullName}
                          referrerPolicy="no-referrer"
                          className="w-10 h-10 rounded-full object-cover border border-slate-200 dark:border-slate-700 shrink-0"
                        />
                      ) : (
                        <div className="w-10 h-10 rounded-full bg-slate-900 dark:bg-teal-800 text-white text-xs font-bold flex items-center justify-center shrink-0">
                          {u.fullName.slice(0, 2).toUpperCase()}
                        </div>
                      )}
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                          {u.fullName}
                        </p>
                        <p className="text-xs text-slate-500 truncate" dir="ltr">
                          {u.email}
                        </p>
                        <p className="text-[11px] text-slate-400 font-mono-tabular">
                          {isAr ? ROLE_LABELS[u.role]?.ar : ROLE_LABELS[u.role]?.en} · {u.tenantSlug}
                          {u.mfaEnabled ? ' · MFA' : ''}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <span
                        className={`text-[11px] font-semibold ${
                          u.status === 'active'
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : u.status === 'suspended'
                            ? 'text-red-600 dark:text-red-400'
                            : 'text-amber-600'
                        }`}
                      >
                        {u.status}
                      </span>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleDeleteUser(u.id);
                        }}
                        aria-label="Delete user"
                        className="p-1.5 text-slate-400 hover:text-red-600 rounded"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* Right: Full User Profile & RBAC Control Panel */}
        <form
          onSubmit={handleSaveUser}
          className="lg:col-span-5 eemp-light-card eemp-glass-surface p-6 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4"
        >
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <UserCircle2 className="w-4 h-4 text-teal-700 dark:text-teal-300" />
              <span>
                {editingUserId === 'new'
                  ? isAr
                    ? 'إنشاء ملف مستخدم جديد'
                    : 'Create Tenant User Profile'
                  : isAr
                  ? 'لوحة تحكم الملف الشخصي والصلاحيات'
                  : 'User Profile & RBAC Control Panel'}
              </span>
            </h2>
          </div>

          {/* Profile Picture Upload */}
          <div className="flex items-center gap-4 pb-3 border-b border-slate-100 dark:border-slate-800">
            {isSafeImageDataUrl(avatarUrl) ? (
              <img
                src={avatarUrl}
                alt={fullName || 'Avatar'}
                referrerPolicy="no-referrer"
                className="w-14 h-14 rounded-full object-cover border border-slate-200 dark:border-slate-700"
              />
            ) : (
              <div className="w-14 h-14 rounded-full bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-slate-500">
                <UserCircle2 className="w-7 h-7" />
              </div>
            )}
            <div className="space-y-1">
              <input
                ref={avatarInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) handleAvatarUpload(file);
                }}
              />
              <button
                type="button"
                onClick={() => avatarInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg"
              >
                <Camera className="w-3.5 h-3.5" />
                <span>{isAr ? 'رفع صورة الملف الشخصي' : 'Upload Profile Photo'}</span>
              </button>
              <p className="text-[11px] text-slate-400">PNG, JPG, WebP · Max 1.5MB</p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                {isAr ? 'الاسم الكامل' : 'Full Name'}
              </label>
              <input
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                {isAr ? 'البريد الإلكتروني' : 'Work Email'}
              </label>
              <input
                type="email"
                required
                dir="ltr"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                {isAr ? 'المنشأة (Tenant)' : 'Assigned Tenant'}
              </label>
              {scopePolicy.canSwitchTenants ? (
                <select
                  value={userTenantSlug}
                  onChange={(e) => setUserTenantSlug(e.target.value)}
                  className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg"
                >
                  <option value="_platform">EEMP Platform Core</option>
                  {scopedTenants.map((t) => (
                    <option key={t.slug} value={t.slug}>
                      {isAr ? t.nameAr : t.nameEn}
                    </option>
                  ))}
                </select>
              ) : (
                <div className="w-full px-3 py-2 text-xs font-semibold bg-slate-100 dark:bg-slate-800/80 text-slate-800 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-lg flex items-center gap-1.5">
                  <Lock className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400 shrink-0" />
                  <span className="truncate">{lockedTenantLabel}</span>
                </div>
              )}
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                {isAr ? 'الدور الوظيفي' : 'Role'}
              </label>
              <select
                value={role}
                onChange={(e) => setRole(e.target.value as TenantUserRole)}
                className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg"
              >
                {(Object.keys(ROLE_LABELS) as TenantUserRole[]).map((r) => (
                  <option key={r} value={r}>
                    {isAr ? ROLE_LABELS[r].ar : ROLE_LABELS[r].en}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                {isAr ? 'رقم الجوال' : 'Mobile Phone'}
              </label>
              <input
                type="text"
                dir="ltr"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+967770000101"
                className="w-full px-3 py-2 text-xs font-mono-tabular bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                {isAr ? 'واتساب' : 'WhatsApp'}
              </label>
              <input
                type="text"
                dir="ltr"
                value={whatsapp}
                onChange={(e) => setWhatsapp(e.target.value)}
                placeholder="+967770000101"
                className="w-full px-3 py-2 text-xs font-mono-tabular bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                {isAr ? 'المسمى الوظيفي' : 'Job Title'}
              </label>
              <input
                type="text"
                value={jobTitle}
                onChange={(e) => setJobTitle(e.target.value)}
                className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                {isAr ? 'حالة الحساب' : 'Account Status'}
              </label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as typeof status)}
                className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg"
              >
                <option value="active">{isAr ? 'نشط' : 'Active'}</option>
                <option value="invited">{isAr ? 'مدعو' : 'Invited'}</option>
                <option value="suspended">{isAr ? 'موقوف' : 'Suspended'}</option>
              </select>
            </div>
          </div>

          {/* Granular Permissions Matrix */}
          <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2">
            <div className="flex items-center justify-between">
              <p className="text-xs font-bold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                <Shield className="w-3.5 h-3.5 text-teal-700 dark:text-teal-300" />
                <span>{isAr ? 'الصلاحيات التفصيلية' : 'Granular Access Permissions'}</span>
              </p>
              <label className="inline-flex items-center gap-1.5 text-xs cursor-pointer">
                <input
                  type="checkbox"
                  checked={mfaEnabled}
                  onChange={(e) => setMfaEnabled(e.target.checked)}
                  className="rounded border-slate-300 text-teal-600"
                />
                <span>{isAr ? 'تفعيل MFA' : 'Require MFA'}</span>
              </label>
            </div>

            <div className="grid grid-cols-2 gap-2 text-xs">
              {(
                [
                  { key: 'canManageUsers', en: 'Manage Users', ar: 'إدارة المستخدمين' },
                  { key: 'canManageChannels', en: 'Comms Channels', ar: 'قنوات التواصل' },
                  { key: 'canManageWebhooks', en: 'Webhooks', ar: 'الويب هوك' },
                  { key: 'canManageDomains', en: 'Custom Domains', ar: 'النطاقات المخصصة' },
                  { key: 'canImportExportDocs', en: 'PDF / Excel Cycle', ar: 'استيراد وتصدير الملفات' },
                  { key: 'canViewAccounting', en: 'Accounting Ledger', ar: 'النظام المحاسبي' },
                  { key: 'canLaunchCampaigns', en: 'Launch Campaigns', ar: 'إطلاق الحملات' },
                ] as Array<{ key: keyof UserRolePermissions; en: string; ar: string }>
              ).map((perm) => (
                <label
                  key={perm.key}
                  className="flex items-center gap-2 text-slate-700 dark:text-slate-300 cursor-pointer"
                >
                  <input
                    type="checkbox"
                    checked={permissions[perm.key]}
                    onChange={(e) =>
                      setPermissions((prev) => ({
                        ...prev,
                        [perm.key]: e.target.checked,
                      }))
                    }
                    className="rounded border-slate-300 text-teal-600"
                  />
                  <span className="truncate">{isAr ? perm.ar : perm.en}</span>
                </label>
              ))}
            </div>
          </div>

          <button
            type="submit"
            disabled={isBusy('save_tenant_user')}
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg disabled:opacity-50"
          >
            {isBusy('save_tenant_user') ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <CheckCircle2 className="w-3.5 h-3.5" />
            )}
            <span>
              {editingUserId === 'new'
                ? isAr
                  ? 'إنشاء المستخدم في PostgreSQL'
                  : 'Create User in PostgreSQL'
                : isAr
                ? 'حفظ تعديلات الملف الشخصي'
                : 'Save Profile Changes'}
            </span>
          </button>
        </form>
      </div>
    </div>
  );
};
