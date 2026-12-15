import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Bell,
  Camera,
  Check,
  Copy,
  KeyRound,
  Lock,
  LogOut,
  RefreshCw,
  Shield,
  Trash2,
  UserCheck,
  Users,
} from 'lucide-react';
import type {
  AdminUserProfile,
  EempBrandSettings,
  PortalRegisteredUser,
} from '../types/enterpriseStudio';
import type { UiLanguage } from '../i18n/uiStrings';
import { isSafeImageDataUrl, processUploadedImageFile } from '../utils/imageUpload';

interface AdminProfilePanelProps {
  adminProfile: AdminUserProfile;
  brandSettings: EempBrandSettings;
  adminToken: string | null;
  authHeaders?: Record<string, string>;
  uiLang: UiLanguage;
  onUpdateProfile: (next: AdminUserProfile) => void;
  onSetAdminToken: (token: string | null) => void;
  onAuditEvent: (action: string, details: string, severity?: 'info' | 'warning' | 'critical') => void;
  onNotify: (type: 'success' | 'error', text: string) => void;
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'AD';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export const AdminProfilePanel: React.FC<AdminProfilePanelProps> = ({
  adminProfile,
  brandSettings,
  adminToken,
  authHeaders,
  uiLang,
  onUpdateProfile,
  onSetAdminToken,
  onAuditEvent,
  onNotify,
}) => {
  const isAr = uiLang === 'ar';
  const avatarInputRef = useRef<HTMLInputElement | null>(null);

  // Server-backed Admin Security Auth status
  const [authStatus, setAuthStatus] = useState<{
    configured: boolean;
    source: 'env' | 'claimed' | 'unclaimed';
    authenticated: boolean;
  }>({ configured: false, source: 'unclaimed', authenticated: Boolean(adminToken) });
  const [passcodeInput, setPasscodeInput] = useState('');
  const [confirmPasscodeInput, setConfirmPasscodeInput] = useState('');
  const [curAdminPasscode, setCurAdminPasscode] = useState('');
  const [newAdminPasscode, setNewAdminPasscode] = useState('');
  const [authBusy, setAuthBusy] = useState(false);

  // Registered portal clients fetched from server once Admin session is active
  const [portalUsers, setPortalUsers] = useState<PortalRegisteredUser[]>([]);
  const [loadingUsers, setLoadingUsers] = useState(false);
  const [issuedRecovery, setIssuedRecovery] = useState<{
    email: string;
    code: string;
    expiresAtMs: number;
  } | null>(null);

  const patchProfile = (patch: Partial<AdminUserProfile>) => {
    onUpdateProfile({
      ...adminProfile,
      ...patch,
      lastUpdatedMs: Date.now(),
    });
  };

  const fetchAdminStatus = useCallback(async () => {
    try {
      const statusHeaders: Record<string, string> = { ...(authHeaders || {}) };
      if (adminToken && !statusHeaders.Authorization) {
        statusHeaders.Authorization = `Bearer ${adminToken}`;
      }
      const res = await fetch('/api/admin-auth/status', {
        headers: statusHeaders,
      });
      if (res.ok) {
        const data = await res.json();
        setAuthStatus({
          configured: Boolean(data.configured),
          source: data.source || 'unclaimed',
          authenticated: Boolean(data.authenticated),
        });
      }
    } catch {
      // non-blocking
    }
  }, [adminToken, authHeaders]);

  const fetchPortalUsers = useCallback(async () => {
    if (!adminToken) return;
    setLoadingUsers(true);
    try {
      const res = await fetch('/api/portal-auth/admin/users', {
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      if (res.status === 401) {
        onSetAdminToken(null);
        return;
      }
      if (res.ok) {
        const data = await res.json();
        setPortalUsers(Array.isArray(data.users) ? data.users : []);
      }
    } catch {
      // ignore transient network error
    } finally {
      setLoadingUsers(false);
    }
  }, [adminToken, onSetAdminToken]);

  useEffect(() => {
    void fetchAdminStatus();
  }, [fetchAdminStatus]);

  useEffect(() => {
    if (adminToken) {
      void fetchPortalUsers();
    }
  }, [adminToken, fetchPortalUsers]);

  const handleAvatarUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const dataUrl = await processUploadedImageFile(file, {
        maxDim: 256,
        squareCrop: true,
        quality: 0.88,
      });
      patchProfile({ avatarDataUrl: dataUrl });
      onAuditEvent('admin.avatar_updated', 'Updated administrator profile picture.');
      onNotify('success', isAr ? 'تم تحديث صورة المدير بنجاح.' : 'Admin profile picture updated.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Unable to upload avatar.');
    }
  };

  const handleClaimOrLoginAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!passcodeInput.trim()) return;
    if (!authStatus.configured && passcodeInput !== confirmPasscodeInput) {
      onNotify(
        'error',
        isAr ? 'رمز الأمان وتأكيده غير متطابقين.' : 'Passcode and confirmation do not match.'
      );
      return;
    }

    setAuthBusy(true);
    try {
      const endpoint = authStatus.configured ? '/api/admin-auth/login' : '/api/admin-auth/claim';
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ passcode: passcodeInput.trim() }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Admin authentication failed.');
      onSetAdminToken(data.token);
      setPasscodeInput('');
      setConfirmPasscodeInput('');
      onAuditEvent(
        authStatus.configured ? 'admin.vault_unlocked' : 'admin.passcode_claimed',
        authStatus.configured
          ? 'Unlocked Admin Security Vault.'
          : 'Claimed first-run Admin Security Passcode.'
      );
      onNotify(
        'success',
        authStatus.configured
          ? isAr
            ? 'تم فتح خزنة أمان الإدارة بنجاح.'
            : 'Admin Security Vault unlocked.'
          : isAr
          ? 'تم إعداد رمز الأمان الإداري وفتح الخزنة.'
          : 'Admin passcode claimed and Security Vault unlocked.'
      );
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Admin authentication failed.');
    } finally {
      setAuthBusy(false);
    }
  };

  const handleChangeAdminPasscode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adminToken) return;
    setAuthBusy(true);
    try {
      const res = await fetch('/api/admin-auth/change-passcode', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({
          currentPasscode: curAdminPasscode,
          newPasscode: newAdminPasscode,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Unable to change admin passcode.');
      onSetAdminToken(data.token);
      setCurAdminPasscode('');
      setNewAdminPasscode('');
      onAuditEvent('admin.passcode_rotated', 'Rotated Admin Security Passcode.', 'warning');
      onNotify('success', isAr ? 'تم تحديث رمز أمان الإدارة.' : 'Admin security passcode updated.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Unable to update admin passcode.');
    } finally {
      setAuthBusy(false);
    }
  };

  const handleLockAdminVault = async () => {
    if (adminToken) {
      try {
        await fetch('/api/admin-auth/logout', {
          method: 'POST',
          headers: { Authorization: `Bearer ${adminToken}` },
        });
      } catch {
        // non-blocking
      }
    }
    onSetAdminToken(null);
    setPortalUsers([]);
    setIssuedRecovery(null);
    onNotify('success', isAr ? 'تم إقفال جلسة أمان الإدارة.' : 'Admin security session locked.');
  };

  const handleTogglePortalUserStatus = async (user: PortalRegisteredUser) => {
    if (!adminToken) return;
    const nextStatus = user.status === 'active' ? 'suspended' : 'active';
    try {
      const res = await fetch(`/api/portal-auth/admin/users/${user.id}/status`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({ status: nextStatus }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Unable to update user status.');
      setPortalUsers((prev) => prev.map((u) => (u.id === user.id ? data.user : u)));
      onAuditEvent(
        'portal_user.status_changed',
        `Set client portal account ${user.email} status to ${nextStatus}`,
        'warning'
      );
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to update client status.');
    }
  };

  const handleIssueRecoveryCode = async (user: PortalRegisteredUser) => {
    if (!adminToken) return;
    try {
      const res = await fetch(`/api/portal-auth/admin/users/${user.id}/recovery-code`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Unable to issue recovery code.');
      setIssuedRecovery({
        email: data.email,
        code: data.recoveryCode,
        expiresAtMs: data.expiresAtMs,
      });
      onAuditEvent(
        'portal_user.recovery_code_issued',
        `Issued 30-min one-time password recovery code for ${user.email}`,
        'warning'
      );
      onNotify(
        'success',
        isAr
          ? `تم إصدار رمز استرداد لمرة واحدة للعميل ${user.email}`
          : `Issued one-time recovery code for ${user.email}.`
      );
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to issue recovery code.');
    }
  };

  return (
    <section className="space-y-6">
      {/* Executive Admin Identity Header & Editor */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-8 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-slate-100 dark:border-slate-800">
            <div className="flex items-center gap-4 min-w-0">
              <div className="relative shrink-0">
                {isSafeImageDataUrl(adminProfile.avatarDataUrl) ? (
                  <img
                    src={adminProfile.avatarDataUrl}
                    alt={adminProfile.fullNameEn}
                    referrerPolicy="no-referrer"
                    className="w-16 h-16 rounded-2xl object-cover border border-slate-200 dark:border-slate-700"
                  />
                ) : (
                  <div
                    className="w-16 h-16 rounded-2xl flex items-center justify-center text-white text-lg font-bold"
                    style={{ backgroundColor: brandSettings.primaryColorHex || '#0f766e' }}
                  >
                    {getInitials(adminProfile.fullNameEn)}
                  </div>
                )}
                <button
                  type="button"
                  onClick={() => avatarInputRef.current?.click()}
                  title={isAr ? 'تحديث صورة المدير' : 'Upload admin picture'}
                  className="absolute -bottom-1.5 -end-1.5 w-7 h-7 rounded-full bg-slate-900 dark:bg-teal-700 text-white flex items-center justify-center border-2 border-white dark:border-slate-900 hover:opacity-90"
                >
                  <Camera className="w-3.5 h-3.5" />
                </button>
                <input
                  ref={avatarInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={handleAvatarUpload}
                  className="hidden"
                />
              </div>

              <div className="min-w-0">
                <div className="text-xs font-medium text-teal-700 dark:text-teal-300">
                  {isAr ? 'ملف المدير التنفيذي العام (Super Admin)' : 'Executive Super Admin Profile'}
                </div>
                <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100 truncate">
                  {isAr ? adminProfile.fullNameAr : adminProfile.fullNameEn}
                </h2>
                <p className="text-xs text-slate-500 truncate">
                  {isAr ? adminProfile.titleAr : adminProfile.titleEn} · {adminProfile.email}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              {adminProfile.avatarDataUrl && (
                <button
                  type="button"
                  onClick={() => patchProfile({ avatarDataUrl: '' })}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs text-rose-600 bg-rose-50 dark:bg-rose-950/30 rounded-lg hover:bg-rose-100"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>{isAr ? 'حذف الصورة' : 'Remove Photo'}</span>
                </button>
              )}
              <select
                value={adminProfile.availability}
                onChange={(e) =>
                  patchProfile({
                    availability: e.target.value as AdminUserProfile['availability'],
                  })
                }
                className="px-3 py-1.5 text-xs font-medium bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg"
              >
                <option value="available">{isAr ? 'متاح للاعتماد' : 'Available'}</option>
                <option value="in_review">{isAr ? 'في مراجعة تنفيذية' : 'In Executive Review'}</option>
                <option value="dnd">{isAr ? 'عدم الإزعاج' : 'Do Not Disturb'}</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
            <div>
              <label className="block text-slate-500 mb-1">Full Name (English)</label>
              <input
                type="text"
                value={adminProfile.fullNameEn}
                onChange={(e) => patchProfile({ fullNameEn: e.target.value })}
                className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-slate-500 mb-1">الاسم الكامل (العربية)</label>
              <input
                type="text"
                dir="rtl"
                value={adminProfile.fullNameAr}
                onChange={(e) => patchProfile({ fullNameAr: e.target.value })}
                className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg font-arabic"
              />
            </div>
            <div>
              <label className="block text-slate-500 mb-1">Executive Title (English)</label>
              <input
                type="text"
                value={adminProfile.titleEn}
                onChange={(e) => patchProfile({ titleEn: e.target.value })}
                className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-slate-500 mb-1">المسمى التنفيذي (العربية)</label>
              <input
                type="text"
                dir="rtl"
                value={adminProfile.titleAr}
                onChange={(e) => patchProfile({ titleAr: e.target.value })}
                className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg font-arabic"
              />
            </div>
            <div>
              <label className="block text-slate-500 mb-1">
                {isAr ? 'البريد الرسمي للمدير' : 'Admin Email'}
              </label>
              <input
                type="email"
                value={adminProfile.email}
                onChange={(e) => patchProfile({ email: e.target.value })}
                className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-slate-500 mb-1">
                {isAr ? 'رقم واتساب التنفيذي' : 'Direct WhatsApp'}
              </label>
              <input
                type="text"
                value={adminProfile.whatsapp}
                onChange={(e) => patchProfile({ whatsapp: e.target.value })}
                className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg font-mono-tabular"
              />
            </div>
            <div>
              <label className="block text-slate-500 mb-1">
                {isAr ? 'الموقع الجغرافي / المقر' : 'Office Location / Region'}
              </label>
              <input
                type="text"
                value={adminProfile.location}
                onChange={(e) => patchProfile({ location: e.target.value })}
                className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-slate-500 mb-1">
                {isAr ? 'التوقيع الرقمي (للوثائق والفواتير)' : 'Digital Signature (Docs & Invoices)'}
              </label>
              <input
                type="text"
                value={adminProfile.digitalSignature}
                onChange={(e) => patchProfile({ digitalSignature: e.target.value })}
                className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg italic"
              />
            </div>
            <div>
              <label className="block text-slate-500 mb-1">Executive Bio (English)</label>
              <textarea
                rows={2}
                value={adminProfile.bioEn}
                onChange={(e) => patchProfile({ bioEn: e.target.value })}
                className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-slate-500 mb-1">النبذة التنفيذية (العربية)</label>
              <textarea
                rows={2}
                dir="rtl"
                value={adminProfile.bioAr}
                onChange={(e) => patchProfile({ bioAr: e.target.value })}
                className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg font-arabic"
              />
            </div>
          </div>
        </div>

        {/* Right: Admin Governance Preferences & Security Policies */}
        <div className="lg:col-span-4 space-y-6">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
              <Bell className="w-4 h-4 text-teal-700 dark:text-teal-300" />
              <span>{isAr ? 'إشعارات وسياسات الأمان' : 'Alerts & Security Policy'}</span>
            </div>

            <div className="space-y-2.5 text-xs">
              {(
                [
                  ['notifyOnNewRegistration', 'Alert on new client registration', 'تنبيه عند تسجيل عميل جديد'],
                  ['notifyOnSalesInquiry', 'Alert on sales tier inquiry', 'تنبيه عند طلب باقة مبيعات'],
                  ['notifyOnDeliverableApproval', 'Alert on client approval/review', 'تنبيه عند اعتماد مخرجات عميل'],
                  ['twoFactorEnforced', 'Enforce 2FA policy for admins', 'تفعيل سياسة التحقق الثنائي للإدارة'],
                ] as const
              ).map(([key, en, ar]) => (
                <label
                  key={key}
                  className="flex items-center justify-between gap-2 py-1.5 cursor-pointer"
                >
                  <span className="text-slate-700 dark:text-slate-300">{isAr ? ar : en}</span>
                  <input
                    type="checkbox"
                    checked={adminProfile[key]}
                    onChange={(e) => patchProfile({ [key]: e.target.checked })}
                    className="rounded border-slate-300 text-teal-700 focus:ring-teal-600"
                  />
                </label>
              ))}

              <div className="pt-2 border-t border-slate-100 dark:border-slate-800">
                <label className="block text-slate-500 mb-1">
                  {isAr ? 'مدة انتهاء الجلسة الإدارية (دقائق)' : 'Admin Session Timeout (minutes)'}
                </label>
                <select
                  value={adminProfile.sessionTimeoutMinutes}
                  onChange={(e) =>
                    patchProfile({ sessionTimeoutMinutes: Number(e.target.value) || 120 })
                  }
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg font-mono-tabular"
                >
                  <option value={30}>30 min</option>
                  <option value={60}>60 min</option>
                  <option value={120}>120 min</option>
                  <option value={480}>8 hours</option>
                </select>
              </div>
            </div>
          </div>

          {/* Admin Security Vault & Passcode Control */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
                <Lock className="w-4 h-4 text-teal-700 dark:text-teal-300" />
                <span>{isAr ? 'خزنة أمان الإدارة' : 'Admin Security Vault'}</span>
              </div>
              {adminToken && (
                <button
                  type="button"
                  onClick={handleLockAdminVault}
                  className="inline-flex items-center gap-1 text-xs text-slate-500 hover:text-rose-600"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>{isAr ? 'إقفال' : 'Lock'}</span>
                </button>
              )}
            </div>

            {!adminToken ? (
              <form onSubmit={handleClaimOrLoginAdmin} className="space-y-3 text-xs">
                <p className="text-slate-500 leading-relaxed">
                  {authStatus.configured
                    ? isAr
                      ? 'أدخل رمز الأمان الإداري لفتح سجل العملاء المسجلين وإصدار رموز الاسترداد.'
                      : 'Enter your server-verified admin passcode to manage registered client accounts and issue password recovery codes.'
                    : isAr
                    ? 'الإعداد الأول: قم بتعيين رمز أمان إداري قوي (8 أحرف + رقم) لحماية إدارة حسابات العملاء.'
                    : 'First-run setup: claim a strong admin passcode (8+ chars with a number) to lock and protect server-side client account controls.'}
                </p>
                <input
                  type="password"
                  required
                  minLength={8}
                  value={passcodeInput}
                  onChange={(e) => setPasscodeInput(e.target.value)}
                  placeholder={
                    authStatus.configured
                      ? isAr
                        ? 'رمز الأمان الإداري'
                        : 'Enter admin passcode'
                      : isAr
                      ? 'اختر رمز أمان إداري جديد'
                      : 'Choose new admin passcode (e.g. EempAdmin2026)'
                  }
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                />
                {!authStatus.configured && (
                  <input
                    type="password"
                    required
                    minLength={8}
                    value={confirmPasscodeInput}
                    onChange={(e) => setConfirmPasscodeInput(e.target.value)}
                    placeholder={isAr ? 'تأكيد رمز الأمان الإداري' : 'Confirm admin passcode'}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                  />
                )}
                <button
                  type="submit"
                  disabled={authBusy}
                  className="w-full inline-flex items-center justify-center gap-2 py-2 px-3 font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg disabled:opacity-60"
                >
                  <Shield className="w-3.5 h-3.5" />
                  <span>
                    {authStatus.configured
                      ? isAr
                        ? 'فتح خزنة الإدارة'
                        : 'Unlock Admin Vault'
                      : isAr
                      ? 'تعيين رمز الإدارة والفتح'
                      : 'Claim Admin Passcode'}
                  </span>
                </button>
              </form>
            ) : (
              <div className="space-y-3 text-xs">
                <div className="flex items-center gap-2 text-emerald-700 dark:text-emerald-400 font-medium">
                  <UserCheck className="w-4 h-4" />
                  <span>
                    {isAr ? 'جلسة الإدارة موثّقة ونشطة' : 'Verified Admin Session Active'}
                  </span>
                </div>
                {authStatus.source === 'claimed' && (
                  <form
                    onSubmit={handleChangeAdminPasscode}
                    className="space-y-2 pt-2 border-t border-slate-100 dark:border-slate-800"
                  >
                    <div className="font-medium text-slate-700 dark:text-slate-300">
                      {isAr ? 'تحديث رمز أمان الإدارة' : 'Rotate Admin Passcode'}
                    </div>
                    <input
                      type="password"
                      required
                      value={curAdminPasscode}
                      onChange={(e) => setCurAdminPasscode(e.target.value)}
                      placeholder={isAr ? 'الرمز الحالي' : 'Current passcode'}
                      className="w-full px-3 py-1.5 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                    />
                    <input
                      type="password"
                      required
                      minLength={8}
                      value={newAdminPasscode}
                      onChange={(e) => setNewAdminPasscode(e.target.value)}
                      placeholder={isAr ? 'الرمز الجديد (8 أحرف + رقم)' : 'New passcode (8+ chars + num)'}
                      className="w-full px-3 py-1.5 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                    />
                    <button
                      type="submit"
                      disabled={authBusy}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg"
                    >
                      <Check className="w-3.5 h-3.5" />
                      <span>{isAr ? 'تغيير الرمز' : 'Update Passcode'}</span>
                    </button>
                  </form>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Registered Client Portal Users Directory (Server-Backed) */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Users className="w-4 h-4 text-teal-700 dark:text-teal-300" />
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {isAr
                  ? `حسابات بوابة العملاء المسجّلة ذاتياً (${portalUsers.length})`
                  : `Registered Public Client Portal Accounts (${portalUsers.length})`}
              </h3>
              <p className="text-xs text-slate-500">
                {isAr
                  ? 'راقب الحسابات المسجلة من صفحة التسجيل العامة، أو أوقف الحساب مؤقتاً، أو أصدر رمز استرداد لكلمة المرور.'
                  : 'Monitor self-registered client accounts, suspend or reactivate access, and issue 30-minute one-time password recovery codes.'}
              </p>
            </div>
          </div>

          {adminToken && (
            <button
              type="button"
              onClick={fetchPortalUsers}
              disabled={loadingUsers}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loadingUsers ? 'animate-spin' : ''}`} />
              <span>{isAr ? 'تحديث القائمة' : 'Refresh Directory'}</span>
            </button>
          )}
        </div>

        {issuedRecovery && (
          <div className="p-4 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900 flex flex-wrap items-center justify-between gap-3 text-xs">
            <div>
              <div className="font-semibold text-amber-900 dark:text-amber-200">
                {isAr ? 'رمز استرداد كلمة المرور لمرة واحدة (صالح 30 دقيقة):' : 'One-Time Recovery Code (valid 30 minutes):'}
              </div>
              <div className="mt-1 flex items-center gap-2">
                <span className="text-slate-600 dark:text-slate-300">{issuedRecovery.email}</span>
                <span className="font-mono-tabular font-bold text-sm px-2.5 py-0.5 rounded bg-white dark:bg-slate-900 border border-amber-300 dark:border-amber-800 text-slate-900 dark:text-white">
                  {issuedRecovery.code}
                </span>
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                void navigator.clipboard.writeText(issuedRecovery.code);
                onNotify('success', isAr ? 'تم نسخ رمز الاسترداد.' : 'Recovery code copied.');
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 font-medium text-amber-900 dark:text-amber-200 bg-white dark:bg-slate-900 border border-amber-300 dark:border-amber-800 rounded-lg"
            >
              <Copy className="w-3.5 h-3.5" />
              <span>{isAr ? 'نسخ الرمز' : 'Copy Code'}</span>
            </button>
          </div>
        )}

        {!adminToken ? (
          <div className="p-6 text-center rounded-xl border border-dashed border-slate-200 dark:border-slate-800 text-xs text-slate-500">
            {isAr
              ? 'قم بفتح خزنة أمان الإدارة في البطاقة المجاورة لعرض وإدارة حسابات العملاء المسجلين.'
              : 'Unlock the Admin Security Vault above to view and manage self-registered client portal accounts.'}
          </div>
        ) : portalUsers.length === 0 ? (
          <div className="p-6 text-center rounded-xl border border-dashed border-slate-200 dark:border-slate-800 text-xs text-slate-500">
            {isAr
              ? 'لا توجد حسابات عملاء مسجلة بعد. يمكن لأي عميل إنشاء حساب من صفحة تسجيل العملاء العامة.'
              : 'No registered client portal accounts yet. Clients can register anytime via the Client Sign In / Register page.'}
          </div>
        ) : (
          <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-xl">
            <table className="w-full text-xs text-start">
              <thead className="bg-slate-50 dark:bg-slate-950 text-slate-500 border-b border-slate-200 dark:border-slate-800">
                <tr>
                  <th className="py-2.5 px-3 text-start">{isAr ? 'العميل' : 'Client User'}</th>
                  <th className="py-2.5 px-3 text-start">{isAr ? 'الشركة والمنصة' : 'Company & Tenant'}</th>
                  <th className="py-2.5 px-3 text-start">{isAr ? 'الحالة' : 'Status'}</th>
                  <th className="py-2.5 px-3 text-start">{isAr ? 'آخر دخول' : 'Last Login'}</th>
                  <th className="py-2.5 px-3 text-end">{isAr ? 'إجراءات الإدارة' : 'Admin Controls'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {portalUsers.map((u) => (
                  <tr key={u.id}>
                    <td className="py-2.5 px-3">
                      <div className="flex items-center gap-2.5">
                        {isSafeImageDataUrl(u.avatarDataUrl) ? (
                          <img
                            src={u.avatarDataUrl}
                            alt={u.fullName}
                            referrerPolicy="no-referrer"
                            className="w-8 h-8 rounded-lg object-cover border border-slate-200 dark:border-slate-700 shrink-0"
                          />
                        ) : (
                          <div className="w-8 h-8 rounded-lg bg-slate-200 dark:bg-slate-800 flex items-center justify-center text-[11px] font-bold text-slate-700 dark:text-slate-300 shrink-0">
                            {getInitials(u.fullName)}
                          </div>
                        )}
                        <div>
                          <div className="font-semibold text-slate-900 dark:text-slate-100">
                            {u.fullName}
                          </div>
                          <div className="text-[11px] text-slate-500 font-mono-tabular">
                            {u.email}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="py-2.5 px-3">
                      <div className="font-medium text-slate-800 dark:text-slate-200">
                        {u.companyName}
                      </div>
                      <div className="text-[11px] text-slate-500 font-mono-tabular">
                        {u.tenantSlug} · {u.tier}
                      </div>
                    </td>
                    <td className="py-2.5 px-3">
                      <span
                        className={`font-mono-tabular font-semibold uppercase text-[11px] ${
                          u.status === 'active'
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : 'text-rose-600 dark:text-rose-400'
                        }`}
                      >
                        {u.status}
                      </span>
                    </td>
                    <td className="py-2.5 px-3 font-mono-tabular text-slate-500 whitespace-nowrap">
                      {new Date(u.lastLoginAtMs).toLocaleDateString()}
                    </td>
                    <td className="py-2.5 px-3 text-end">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleIssueRecoveryCode(u)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-teal-800 dark:text-teal-200 bg-teal-50 dark:bg-teal-950/50 border border-teal-200 dark:border-teal-800 rounded-md hover:bg-teal-100"
                        >
                          <KeyRound className="w-3 h-3" />
                          <span>{isAr ? 'رمز استرداد' : 'Recovery Code'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleTogglePortalUserStatus(u)}
                          className="px-2.5 py-1 text-[11px] font-medium text-slate-700 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-md"
                        >
                          {u.status === 'active'
                            ? isAr
                              ? 'إيقاف'
                              : 'Suspend'
                            : isAr
                            ? 'تفعيل'
                            : 'Activate'}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </section>
  );
};
