import React, { useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Bell,
  Briefcase,
  Camera,
  Check,
  CheckCircle2,
  Eye,
  EyeOff,
  FileCheck2,
  FileSignature,
  KeyRound,
  Languages,
  Lock,
  LogIn,
  LogOut,
  Mail,
  Receipt,
  Shield,
  Trash2,
  User,
  UserPlus,
} from 'lucide-react';
import { sendPasswordResetEmail } from 'firebase/auth';
import { auth, PLATFORM_SUPER_ADMIN_EMAIL } from '../firebase';
import type { ProductionProfile } from '../types/marketing';
import type {
  ClientAccountTier,
  EempBrandSettings,
  PortalRegisteredUser,
  SalesClientPortalState,
} from '../types/enterpriseStudio';
import type { OfficeLocationRecord } from '../types/dealsMaps';
import type { UiLanguage } from '../i18n/uiStrings';
import { isSafeImageDataUrl, processUploadedImageFile } from '../utils/imageUpload';
import { EempBrandMark } from './EempBrandMark';
import { GoogleMapsContactsSection } from './GoogleMapsContactsSection';

interface ClientPortalAccessProps {
  brandSettings: EempBrandSettings;
  productions: ProductionProfile[];
  portalState: SalesClientPortalState;
  locations?: OfficeLocationRecord[];
  clientUser: PortalRegisteredUser | null;
  clientToken: string | null;
  uiLang: UiLanguage;
  authGateNotice?: {
    requestedView?: string;
    requestedTenantName?: string;
    unauthorizedEmail?: string;
  } | null;
  googleAuthError?: string | null;
  authLoading?: boolean;
  onClearGoogleAuthError?: () => void;
  onSignOutGoogle?: () => Promise<void> | void;
  onChangeUiLang: (lang: UiLanguage) => void;
  onAuthSuccess: (user: PortalRegisteredUser, token: string, isNewRegistration?: boolean) => void;
  onUserUpdated: (user: PortalRegisteredUser, nextToken?: string) => void;
  onLogout: () => void;
  onGoogleSignIn: () => Promise<unknown>;
  onOpenHome: () => void;
  onOpenSalesPortal: () => void;
  onOpenProposalsHub?: () => void;
  onNotify: (type: 'success' | 'error', text: string) => void;
}

type AuthTab = 'login' | 'register' | 'reset';
type ProfileTab = 'profile' | 'security' | 'workspace';

const SECURITY_QUESTIONS = [
  {
    en: 'What was the name of your first company or school?',
    ar: 'ما اسم أول شركة عملت بها أو أول مدرسة التحقت بها؟',
  },
  {
    en: 'In what city were you born?',
    ar: 'في أي مدينة وُلدت؟',
  },
  {
    en: 'What is your favorite childhood book or film?',
    ar: 'ما هو كتابك أو فيلمك المفضل في الطفولة؟',
  },
  {
    en: 'What is the name of your oldest sibling or close mentor?',
    ar: 'ما اسم أكبر إخوتك أو معلمك المقرب؟',
  },
  {
    en: 'What was the model of your first mobile phone or car?',
    ar: 'ما طراز أول هاتف أو سيارة امتلكتها؟',
  },
];

function evaluatePasswordStrength(pw: string): {
  score: number;
  labelEn: string;
  labelAr: string;
  colorClass: string;
} {
  let score = 0;
  if (pw.length >= 8) score += 1;
  if (/[A-Z]/.test(pw) && /[a-z]/.test(pw)) score += 1;
  if (/[0-9]/.test(pw)) score += 1;
  if (/[^A-Za-z0-9]/.test(pw) || pw.length >= 12) score += 1;

  if (score <= 1) {
    return { score, labelEn: 'Weak', labelAr: 'ضعيفة', colorClass: 'bg-rose-500' };
  }
  if (score === 2) {
    return { score, labelEn: 'Fair', labelAr: 'متوسطة', colorClass: 'bg-amber-500' };
  }
  if (score === 3) {
    return { score, labelEn: 'Good', labelAr: 'جيدة', colorClass: 'bg-teal-600' };
  }
  return { score, labelEn: 'Strong', labelAr: 'قوية جداً', colorClass: 'bg-emerald-600' };
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'MC';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export const ClientPortalAccess: React.FC<ClientPortalAccessProps> = ({
  brandSettings,
  productions,
  portalState,
  locations = [],
  clientUser,
  clientToken,
  uiLang,
  authGateNotice = null,
  googleAuthError = null,
  authLoading = false,
  onClearGoogleAuthError,
  onSignOutGoogle,
  onChangeUiLang,
  onAuthSuccess,
  onUserUpdated,
  onLogout,
  onGoogleSignIn,
  onOpenHome,
  onOpenSalesPortal,
  onOpenProposalsHub,
  onNotify,
}) => {
  const isAr = uiLang === 'ar';
  const ArrowIcon = isAr ? ArrowLeft : ArrowRight;

  // Unauthenticated state
  const [authTab, setAuthTab] = useState<AuthTab>('login');
  const [busy, setBusy] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [authInfo, setAuthInfo] = useState<string | null>(null);

  // Login fields
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [showLoginPw, setShowLoginPw] = useState(false);

  // Registration fields
  const [regFullName, setRegFullName] = useState('');
  const [regJobTitle, setRegJobTitle] = useState('');
  const [regCompany, setRegCompany] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regWhatsapp, setRegWhatsapp] = useState('');
  const [regCity, setRegCity] = useState('');
  const [regTenantSlug, setRegTenantSlug] = useState(productions[0]?.slug || 'oxengl');
  const [regTier, setRegTier] = useState<ClientAccountTier>('growth');
  const [regPassword, setRegPassword] = useState('');
  const [regConfirmPassword, setRegConfirmPassword] = useState('');
  const [showRegPw, setShowRegPw] = useState(false);
  const [regQuestion, setRegQuestion] = useState(SECURITY_QUESTIONS[0].en);
  const [regAnswer, setRegAnswer] = useState('');
  const [regAvatar, setRegAvatar] = useState('');
  const regAvatarInputRef = useRef<HTMLInputElement | null>(null);

  // Self Password Reset state
  const [resetEmail, setResetEmail] = useState('');
  const [resetStep, setResetStep] = useState<'lookup' | 'confirm'>('lookup');
  const [resetLookupQuestion, setResetLookupQuestion] = useState('');
  const [resetHasAdminCode, setResetHasAdminCode] = useState(false);
  const [resetMethod, setResetMethod] = useState<'question' | 'recovery_code'>('question');
  const [resetAnswer, setResetAnswer] = useState('');
  const [resetRecoveryCode, setResetRecoveryCode] = useState('');
  const [resetNewPassword, setResetNewPassword] = useState('');
  const [resetConfirmPassword, setResetConfirmPassword] = useState('');

  // Authenticated Profile state
  const [profileTab, setProfileTab] = useState<ProfileTab>('profile');
  const [editFullName, setEditFullName] = useState(clientUser?.fullName || '');
  const [editJobTitle, setEditJobTitle] = useState(clientUser?.jobTitle || '');
  const [editCompany, setEditCompany] = useState(clientUser?.companyName || '');
  const [editWhatsapp, setEditWhatsapp] = useState(clientUser?.whatsapp || '');
  const [editCity, setEditCity] = useState(clientUser?.city || '');
  const [editBio, setEditBio] = useState(clientUser?.bio || '');
  const [editAvatar, setEditAvatar] = useState(clientUser?.avatarDataUrl || '');
  const [editLang, setEditLang] = useState<UiLanguage>(clientUser?.preferredLang || uiLang);
  const [editNotifs, setEditNotifs] = useState(
    clientUser?.notifications || {
      emailUpdates: true,
      whatsappAlerts: true,
      invoiceReminders: true,
      campaignReports: true,
    }
  );
  const profileAvatarInputRef = useRef<HTMLInputElement | null>(null);

  // Change password & recovery question update state (authenticated)
  const [curPw, setCurPw] = useState('');
  const [newPw, setNewPw] = useState('');
  const [confirmNewPw, setConfirmNewPw] = useState('');
  const [updateSecQuestion, setUpdateSecQuestion] = useState(
    clientUser?.securityQuestion || SECURITY_QUESTIONS[0].en
  );
  const [updateSecAnswer, setUpdateSecAnswer] = useState('');

  // Sync local form state when clientUser changes
  React.useEffect(() => {
    if (clientUser) {
      setEditFullName(clientUser.fullName);
      setEditJobTitle(clientUser.jobTitle);
      setEditCompany(clientUser.companyName);
      setEditWhatsapp(clientUser.whatsapp);
      setEditCity(clientUser.city);
      setEditBio(clientUser.bio);
      setEditAvatar(clientUser.avatarDataUrl);
      setEditLang(clientUser.preferredLang);
      setEditNotifs(clientUser.notifications);
      setUpdateSecQuestion(clientUser.securityQuestion || SECURITY_QUESTIONS[0].en);
    }
  }, [clientUser]);

  const regStrength = useMemo(() => evaluatePasswordStrength(regPassword), [regPassword]);
  const resetStrength = useMemo(
    () => evaluatePasswordStrength(resetNewPassword),
    [resetNewPassword]
  );
  const changePwStrength = useMemo(() => evaluatePasswordStrength(newPw), [newPw]);

  const handleAvatarUpload = async (
    e: React.ChangeEvent<HTMLInputElement>,
    setter: (val: string) => void
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const dataUrl = await processUploadedImageFile(file, {
        maxDim: 256,
        squareCrop: true,
        quality: 0.86,
      });
      setter(dataUrl);
      onNotify('success', isAr ? 'تم تجهيز الصورة الشخصية.' : 'Profile picture ready.');
    } catch (err) {
      onNotify(
        'error',
        err instanceof Error ? err.message : 'Unable to process profile picture.'
      );
    }
  };

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setAuthInfo(null);
    onClearGoogleAuthError?.();
    const normalizedEmail = loginEmail.trim().toLowerCase();
    if (normalizedEmail === PLATFORM_SUPER_ADMIN_EMAIL) {
      setAuthError(
        isAr
          ? `حساب مدير النظام العام (${PLATFORM_SUPER_ADMIN_EMAIL}) يسجّل الدخول عبر زر «المتابعة بحساب جوجل» أدناه وليس بكلمة مرور محلية.`
          : `Platform Super-Admin (${PLATFORM_SUPER_ADMIN_EMAIL}) signs in via "Continue with Google" below rather than a local client-portal password.`
      );
      return;
    }
    setBusy(true);
    try {
      const res = await fetch('/api/portal-auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: loginEmail.trim(),
          password: loginPassword,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || data.detail || 'Sign-in failed.');
      }
      setLoginPassword('');
      onAuthSuccess(data.user, data.token, false);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Unable to sign in.');
    } finally {
      setBusy(false);
    }
  };

  const handleGoogleSignInClick = async () => {
    setAuthError(null);
    setAuthInfo(null);
    onClearGoogleAuthError?.();
    setBusy(true);
    try {
      await onGoogleSignIn();
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Google sign-in failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleRegisterSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setAuthInfo(null);
    if (regPassword !== regConfirmPassword) {
      setAuthError(
        isAr ? 'كلمتا المرور غير متطابقتين.' : 'Password and confirmation password do not match.'
      );
      return;
    }
    setBusy(true);
    try {
      const res = await fetch('/api/portal-auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fullName: regFullName.trim(),
          jobTitle: regJobTitle.trim(),
          companyName: regCompany.trim(),
          email: regEmail.trim(),
          whatsapp: regWhatsapp.trim(),
          city: regCity.trim(),
          tenantSlug: regTenantSlug,
          tier: regTier,
          password: regPassword,
          securityQuestion: regQuestion,
          securityAnswer: regAnswer.trim(),
          avatarDataUrl: regAvatar,
          preferredLang: uiLang,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Registration failed.');
      }
      setRegPassword('');
      setRegConfirmPassword('');
      setRegAnswer('');
      onAuthSuccess(data.user, data.token, true);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Unable to create account.');
    } finally {
      setBusy(false);
    }
  };

  const handleResetLookup = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setAuthInfo(null);
    setBusy(true);
    try {
      const res = await fetch('/api/portal-auth/reset-lookup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: resetEmail.trim() }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Account lookup failed.');
      }
      setResetLookupQuestion(data.securityQuestion || SECURITY_QUESTIONS[0].en);
      setResetHasAdminCode(Boolean(data.hasAdminRecoveryCode));
      setResetMethod(data.hasAdminRecoveryCode ? 'recovery_code' : 'question');
      setResetStep('confirm');
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Unable to locate account.');
    } finally {
      setBusy(false);
    }
  };

  const handleResetConfirm = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setAuthInfo(null);
    if (resetNewPassword !== resetConfirmPassword) {
      setAuthError(
        isAr ? 'كلمتا المرور الجديدتان غير متطابقتين.' : 'New passwords do not match.'
      );
      return;
    }
    setBusy(true);
    try {
      const res = await fetch('/api/portal-auth/reset-confirm', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: resetEmail.trim(),
          securityAnswer: resetMethod === 'question' ? resetAnswer.trim() : '',
          recoveryCode: resetMethod === 'recovery_code' ? resetRecoveryCode.trim() : '',
          newPassword: resetNewPassword,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Password reset failed.');
      }
      setResetAnswer('');
      setResetRecoveryCode('');
      setResetNewPassword('');
      setResetConfirmPassword('');
      setResetStep('lookup');
      onAuthSuccess(data.user, data.token, false);
      onNotify(
        'success',
        isAr
          ? 'تم إعادة تعيين كلمة المرور وتسجيل دخولك بنجاح.'
          : 'Password reset complete and you are now signed in.'
      );
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Password reset failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleFirebaseEmailReset = async () => {
    if (!resetEmail.trim()) {
      setAuthError(
        isAr ? 'أدخل بريدك الإلكتروني أولاً.' : 'Please enter your email address first.'
      );
      return;
    }
    setAuthError(null);
    setBusy(true);
    try {
      await sendPasswordResetEmail(auth, resetEmail.trim());
      setAuthInfo(
        isAr
          ? 'تم إرسال رابط إعادة تعيين كلمة المرور إلى بريدك الإلكتروني عبر Firebase.'
          : 'Firebase password reset link sent to your email inbox.'
      );
    } catch (err) {
      setAuthError(
        err instanceof Error
          ? err.message
          : 'Unable to send Firebase reset email (use Security Question self-reset above for EEMP portal accounts).'
      );
    } finally {
      setBusy(false);
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!clientToken) return;
    setBusy(true);
    try {
      const res = await fetch('/api/portal-auth/profile', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${clientToken}`,
        },
        body: JSON.stringify({
          fullName: editFullName.trim(),
          jobTitle: editJobTitle.trim(),
          companyName: editCompany.trim(),
          whatsapp: editWhatsapp.trim(),
          city: editCity.trim(),
          bio: editBio.trim(),
          avatarDataUrl: editAvatar,
          preferredLang: editLang,
          notifications: editNotifs,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to save profile.');
      onUserUpdated(data.user);
      if (editLang !== uiLang) {
        onChangeUiLang(editLang);
      }
      onNotify(
        'success',
        isAr ? 'تم حفظ ملفك الشخصي والصورة بنجاح.' : 'Profile and picture saved successfully.'
      );
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Profile update failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!clientToken) return;
    if (newPw !== confirmNewPw) {
      onNotify(
        'error',
        isAr ? 'كلمتا المرور الجديدتان غير متطابقتين.' : 'New passwords do not match.'
      );
      return;
    }
    setBusy(true);
    try {
      const res = await fetch('/api/portal-auth/change-password', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${clientToken}`,
        },
        body: JSON.stringify({
          currentPassword: curPw,
          newPassword: newPw,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Unable to change password.');
      setCurPw('');
      setNewPw('');
      setConfirmNewPw('');
      onUserUpdated(data.user, data.token);
      onNotify(
        'success',
        isAr
          ? 'تم تحديث كلمة المرور بنجاح وتأمين الجلسة.'
          : 'Password updated and session refreshed securely.'
      );
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Password change failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleUpdateSecurityQuestion = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!clientToken || !updateSecAnswer.trim()) return;
    setBusy(true);
    try {
      const res = await fetch('/api/portal-auth/profile', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${clientToken}`,
        },
        body: JSON.stringify({
          securityQuestion: updateSecQuestion,
          securityAnswer: updateSecAnswer.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Unable to update recovery question.');
      setUpdateSecAnswer('');
      onUserUpdated(data.user);
      onNotify(
        'success',
        isAr
          ? 'تم تحديث سؤال وإجابة الاسترداد الذاتي لكلمة المرور.'
          : 'Self-reset security question and answer updated.'
      );
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Update failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleLogoutClick = async () => {
    if (clientToken) {
      try {
        await fetch('/api/portal-auth/logout', {
          method: 'POST',
          headers: { Authorization: `Bearer ${clientToken}` },
        });
      } catch {
        // non-blocking
      }
    }
    onLogout();
  };

  // =========================================================================
  // AUTHENTICATED CLIENT USER PROFILE & SELF-SERVICE HUB
  // =========================================================================
  if (clientUser) {
    const linkedTenant =
      productions.find((p) => p.slug === clientUser.tenantSlug) || productions[0];
    const tenantDeliverables = portalState.deliverables.filter(
      (d) => d.tenantSlug === clientUser.tenantSlug
    );
    const tenantInvoices = portalState.invoices.filter(
      (i) => i.tenantSlug === clientUser.tenantSlug
    );

    return (
      <div className="space-y-6">
        {/* Profile Header Card */}
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6">
          <div className="flex flex-wrap items-center justify-between gap-5">
            <div className="flex items-center gap-4 min-w-0">
              <div className="relative shrink-0">
                {isSafeImageDataUrl(editAvatar) ? (
                  <img
                    src={editAvatar}
                    alt={clientUser.fullName}
                    referrerPolicy="no-referrer"
                    className="w-16 h-16 rounded-2xl object-cover border border-slate-200 dark:border-slate-700"
                  />
                ) : (
                  <div
                    className="w-16 h-16 rounded-2xl flex items-center justify-center text-white text-lg font-bold tracking-tight"
                    style={{ backgroundColor: brandSettings.primaryColorHex || '#0f766e' }}
                  >
                    {getInitials(clientUser.fullName)}
                  </div>
                )}
                <button
                  type="button"
                  onClick={() => profileAvatarInputRef.current?.click()}
                  title={isAr ? 'تغيير الصورة الشخصية' : 'Upload profile picture'}
                  className="absolute -bottom-1.5 -end-1.5 w-7 h-7 rounded-full bg-slate-900 dark:bg-teal-700 text-white flex items-center justify-center border-2 border-white dark:border-slate-900 hover:opacity-90"
                >
                  <Camera className="w-3.5 h-3.5" />
                </button>
                <input
                  ref={profileAvatarInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={(e) => handleAvatarUpload(e, setEditAvatar)}
                  className="hidden"
                />
              </div>

              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                  <span>{isAr ? 'حساب بوابة العميل الموثّق' : 'Verified Client Portal Account'}</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono-tabular uppercase text-teal-700 dark:text-teal-300 font-semibold">
                    {clientUser.tier}
                  </span>
                </div>
                <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-slate-100 truncate">
                  {clientUser.fullName}
                </h1>
                <p className="text-xs text-slate-600 dark:text-slate-400 truncate">
                  {clientUser.jobTitle} · {clientUser.companyName} · {clientUser.email}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {onOpenProposalsHub && (
                <button
                  type="button"
                  onClick={onOpenProposalsHub}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-teal-800 dark:text-teal-200 bg-teal-50 dark:bg-teal-950/60 border border-teal-200 dark:border-teal-800 hover:bg-teal-100 dark:hover:bg-teal-900/60 rounded-lg transition-colors whitespace-nowrap"
                >
                  <FileSignature className="w-3.5 h-3.5" />
                  <span>{isAr ? 'العروض ومحادثة RFP والعقود' : 'Proposals, RFP Chat & E-Sign'}</span>
                </button>
              )}
              <button
                type="button"
                onClick={onOpenSalesPortal}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg transition-colors whitespace-nowrap"
              >
                <Briefcase className="w-3.5 h-3.5" />
                <span>{isAr ? 'فتح بوابة المخرجات والفواتير' : 'Open Client Deliverables'}</span>
              </button>
              <button
                type="button"
                onClick={handleLogoutClick}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg transition-colors whitespace-nowrap"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>{isAr ? 'تسجيل الخروج' : 'Sign Out'}</span>
              </button>
            </div>
          </div>

          {/* Profile Sub-Tabs */}
          <div className="flex flex-wrap items-center gap-1.5 pt-5 mt-5 border-t border-slate-100 dark:border-slate-800">
            {(
              [
                { id: 'profile', icon: User, en: 'Profile & Picture', ar: 'الملف الشخصي والصورة' },
                {
                  id: 'security',
                  icon: KeyRound,
                  en: 'Password & Self-Reset Security',
                  ar: 'كلمة المرور والاسترداد الذاتي',
                },
                {
                  id: 'workspace',
                  icon: FileCheck2,
                  en: `My Tenant Snapshot (${linkedTenant ? (isAr ? linkedTenant.nameAr : linkedTenant.nameEn) : clientUser.tenantSlug})`,
                  ar: `ملخص منصتي (${linkedTenant ? linkedTenant.nameAr : clientUser.tenantSlug})`,
                },
              ] as const
            ).map((tab) => {
              const Icon = tab.icon;
              const active = profileTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setProfileTab(tab.id)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-slate-900 dark:bg-teal-700 text-white'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{isAr ? tab.ar : tab.en}</span>
                </button>
              );
            })}
          </div>
        </section>

        {/* PROFILE TAB */}
        {profileTab === 'profile' && (
          <form
            onSubmit={handleSaveProfile}
            className="grid grid-cols-1 lg:grid-cols-12 gap-6"
          >
            <div className="lg:col-span-8 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5">
              <div className="flex items-center justify-between gap-4">
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {isAr ? 'البيانات الشخصية ومعلومات الشركة' : 'Personal & Company Profile'}
                </h2>
                <span className="text-xs text-slate-500 font-mono-tabular">
                  {isAr ? 'آخر دخول:' : 'Last login:'}{' '}
                  {new Date(clientUser.lastLoginAtMs).toLocaleDateString()}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                <div>
                  <label className="block text-slate-500 mb-1">
                    {isAr ? 'الاسم الكامل' : 'Full Name'}
                  </label>
                  <input
                    type="text"
                    value={editFullName}
                    onChange={(e) => setEditFullName(e.target.value)}
                    required
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-slate-500 mb-1">
                    {isAr ? 'المسمى الوظيفي' : 'Job Title'}
                  </label>
                  <input
                    type="text"
                    value={editJobTitle}
                    onChange={(e) => setEditJobTitle(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-slate-500 mb-1">
                    {isAr ? 'اسم الشركة / الجهة' : 'Company / Organization'}
                  </label>
                  <input
                    type="text"
                    value={editCompany}
                    onChange={(e) => setEditCompany(e.target.value)}
                    required
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-slate-500 mb-1">
                    {isAr ? 'رقم واتساب / الهاتف' : 'WhatsApp / Direct Phone'}
                  </label>
                  <input
                    type="text"
                    value={editWhatsapp}
                    onChange={(e) => setEditWhatsapp(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg font-mono-tabular"
                  />
                </div>
                <div>
                  <label className="block text-slate-500 mb-1">
                    {isAr ? 'المدينة / الدولة' : 'City / Region'}
                  </label>
                  <input
                    type="text"
                    value={editCity}
                    onChange={(e) => setEditCity(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-slate-500 mb-1">
                    {isAr ? 'لغة البوابة المفضلة' : 'Preferred Portal Language'}
                  </label>
                  <select
                    value={editLang}
                    onChange={(e) => setEditLang(e.target.value as UiLanguage)}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                  >
                    <option value="en">English (LTR)</option>
                    <option value="ar">العربية (RTL)</option>
                  </select>
                </div>
              </div>

              <div className="text-xs">
                <label className="block text-slate-500 mb-1">
                  {isAr ? 'نبذة تعريفية وملاحظات الحساب' : 'Executive Bio & Account Notes'}
                </label>
                <textarea
                  rows={3}
                  value={editBio}
                  onChange={(e) => setEditBio(e.target.value)}
                  placeholder={
                    isAr
                      ? 'اكتب نبذة مختصرة عن دورك وأهداف حملاتك التسويقية...'
                      : 'Share a short summary of your role, markets, or approval preferences...'
                  }
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                />
              </div>

              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="submit"
                  disabled={busy}
                  className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg disabled:opacity-60"
                >
                  <Check className="w-3.5 h-3.5" />
                  <span>{busy ? (isAr ? 'جاري الحفظ...' : 'Saving...') : isAr ? 'حفظ تغييرات الملف' : 'Save Profile Changes'}</span>
                </button>
              </div>
            </div>

            <div className="lg:col-span-4 space-y-6">
              {/* Profile Picture Studio */}
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {isAr ? 'الصورة الشخصية' : 'Profile Picture'}
                </h3>
                <div className="flex items-center gap-4">
                  {isSafeImageDataUrl(editAvatar) ? (
                    <img
                      src={editAvatar}
                      alt={editFullName}
                      referrerPolicy="no-referrer"
                      className="w-20 h-20 rounded-2xl object-cover border border-slate-200 dark:border-slate-700"
                    />
                  ) : (
                    <div
                      className="w-20 h-20 rounded-2xl flex items-center justify-center text-white text-xl font-bold"
                      style={{ backgroundColor: brandSettings.primaryColorHex || '#0f766e' }}
                    >
                      {getInitials(editFullName)}
                    </div>
                  )}
                  <div className="space-y-2 text-xs">
                    <button
                      type="button"
                      onClick={() => profileAvatarInputRef.current?.click()}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 font-medium text-white bg-slate-900 dark:bg-teal-700 hover:opacity-90 rounded-lg"
                    >
                      <Camera className="w-3.5 h-3.5" />
                      <span>{isAr ? 'رفع صورة جديدة' : 'Upload Photo'}</span>
                    </button>
                    {editAvatar && (
                      <button
                        type="button"
                        onClick={() => setEditAvatar('')}
                        className="flex items-center gap-1 text-rose-600 hover:underline"
                      >
                        <Trash2 className="w-3 h-3" />
                        <span>{isAr ? 'إزالة الصورة' : 'Remove Photo'}</span>
                      </button>
                    )}
                    <p className="text-[11px] text-slate-500">
                      {isAr
                        ? 'PNG أو JPG أو WebP — يُقص تلقائياً 256×256.'
                        : 'PNG, JPG, or WebP — auto-cropped to 256×256.'}
                    </p>
                  </div>
                </div>
              </div>

              {/* Notification Preferences */}
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-3">
                <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
                  <Bell className="w-4 h-4 text-teal-700 dark:text-teal-300" />
                  <span>{isAr ? 'تفضيلات التنبيهات' : 'Notification Preferences'}</span>
                </div>
                {(
                  [
                    ['emailUpdates', 'Email deliverable alerts', 'تنبيهات البريد للمخرجات'],
                    ['whatsappAlerts', 'WhatsApp campaign updates', 'تحديثات الحملات عبر واتساب'],
                    ['invoiceReminders', 'Invoice & billing notices', 'تذكير الفواتير والدفعات'],
                    ['campaignReports', 'Weekly performance summaries', 'ملخصات الأداء الأسبوعية'],
                  ] as const
                ).map(([key, en, ar]) => (
                  <label
                    key={key}
                    className="flex items-center justify-between gap-3 py-1.5 text-xs cursor-pointer"
                  >
                    <span className="text-slate-700 dark:text-slate-300">{isAr ? ar : en}</span>
                    <input
                      type="checkbox"
                      checked={editNotifs[key]}
                      onChange={(e) =>
                        setEditNotifs((prev) => ({ ...prev, [key]: e.target.checked }))
                      }
                      className="rounded border-slate-300 text-teal-700 focus:ring-teal-600"
                    />
                  </label>
                ))}
              </div>
            </div>
          </form>
        )}

        {/* SECURITY & SELF PASSWORD RESET TAB */}
        {profileTab === 'security' && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <form
              onSubmit={handleChangePassword}
              className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4"
            >
              <div className="flex items-center gap-2">
                <Lock className="w-4 h-4 text-teal-700 dark:text-teal-300" />
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {isAr ? 'تغيير كلمة المرور الذاتي' : 'Self-Service Password Change'}
                </h2>
              </div>
              <p className="text-xs text-slate-500">
                {isAr
                  ? 'يتم تشفير كلمة المرور باستخدام scrypt على الخادم مع تجديد رمز الجلسة فوراً.'
                  : 'Passwords are salted and hashed with scrypt on the server, rotating active session tokens immediately.'}
              </p>

              <div className="space-y-3 text-xs">
                <div>
                  <label className="block text-slate-500 mb-1">
                    {isAr ? 'كلمة المرور الحالية' : 'Current Password'}
                  </label>
                  <input
                    type="password"
                    value={curPw}
                    onChange={(e) => setCurPw(e.target.value)}
                    required
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-slate-500 mb-1">
                    {isAr ? 'كلمة المرور الجديدة (8 أحرف وأرقام)' : 'New Password (8+ chars with number)'}
                  </label>
                  <input
                    type="password"
                    value={newPw}
                    onChange={(e) => setNewPw(e.target.value)}
                    required
                    minLength={8}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                  />
                  {newPw && (
                    <div className="mt-1.5 flex items-center gap-2">
                      <div className="flex-1 h-1.5 bg-slate-200 dark:bg-slate-800 rounded-full overflow-hidden">
                        <div
                          className={`h-full transition-all ${changePwStrength.colorClass}`}
                          style={{ width: `${(changePwStrength.score / 4) * 100}%` }}
                        />
                      </div>
                      <span className="text-[11px] font-medium text-slate-600 dark:text-slate-300">
                        {isAr ? changePwStrength.labelAr : changePwStrength.labelEn}
                      </span>
                    </div>
                  )}
                </div>
                <div>
                  <label className="block text-slate-500 mb-1">
                    {isAr ? 'تأكيد كلمة المرور الجديدة' : 'Confirm New Password'}
                  </label>
                  <input
                    type="password"
                    value={confirmNewPw}
                    onChange={(e) => setConfirmNewPw(e.target.value)}
                    required
                    minLength={8}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={busy}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg disabled:opacity-60"
              >
                <KeyRound className="w-3.5 h-3.5" />
                <span>{isAr ? 'تحديث كلمة المرور' : 'Update Password'}</span>
              </button>
            </form>

            <form
              onSubmit={handleUpdateSecurityQuestion}
              className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4"
            >
              <div className="flex items-center gap-2">
                <Shield className="w-4 h-4 text-teal-700 dark:text-teal-300" />
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {isAr ? 'إعدادات الاسترداد الذاتي لكلمة المرور' : 'Self Password Reset Recovery Question'}
                </h2>
              </div>
              <p className="text-xs text-slate-500">
                {isAr
                  ? 'يُستخدم سؤال الأمان لاستعادة كلمة المرور ذاتياً دون الحاجة لانتظار الدعم.'
                  : 'Used to verify your identity during self-service password reset if you ever lose access.'}
              </p>

              <div className="space-y-3 text-xs">
                <div>
                  <label className="block text-slate-500 mb-1">
                    {isAr ? 'سؤال الأمان' : 'Security Question'}
                  </label>
                  <select
                    value={updateSecQuestion}
                    onChange={(e) => setUpdateSecQuestion(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                  >
                    {SECURITY_QUESTIONS.map((q, i) => (
                      <option key={i} value={q.en}>
                        {isAr ? q.ar : q.en}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-slate-500 mb-1">
                    {isAr ? 'إجابة الاسترداد الجديدة' : 'New Recovery Answer'}
                  </label>
                  <input
                    type="text"
                    value={updateSecAnswer}
                    onChange={(e) => setUpdateSecAnswer(e.target.value)}
                    required
                    placeholder={isAr ? 'أدخل الإجابة الجديدة...' : 'Enter new recovery answer...'}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={busy}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-slate-800 dark:text-slate-100 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg"
              >
                <Check className="w-3.5 h-3.5" />
                <span>{isAr ? 'تحديث سؤال الاسترداد' : 'Save Recovery Question'}</span>
              </button>
            </form>
          </div>
        )}

        {/* TENANT WORKSPACE SNAPSHOT TAB */}
        {profileTab === 'workspace' && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {isAr ? 'المخرجات والاعتمادات المرتبطة بمنصتك' : 'Deliverables & Approvals'}
                </h2>
                <span className="text-xs font-mono-tabular text-slate-500">
                  {tenantDeliverables.length}
                </span>
              </div>
              {tenantDeliverables.length === 0 ? (
                <p className="text-xs text-slate-500">
                  {isAr
                    ? 'لا توجد مخرجات بانتظار الاعتماد حالياً. افتح بوابة المبيعات والعملاء للاطلاع الكامل.'
                    : 'No pending deliverables yet. Open the full Sales & Client Portal to inspect all assets.'}
                </p>
              ) : (
                <div className="space-y-2.5">
                  {tenantDeliverables.map((d) => (
                    <div
                      key={d.id}
                      className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                          {isAr ? d.titleAr : d.titleEn}
                        </div>
                        <div className="text-[11px] text-slate-500 truncate">{d.summary}</div>
                      </div>
                      <span className="text-[11px] font-mono-tabular uppercase text-teal-700 dark:text-teal-300 shrink-0">
                        {d.status.replace('_', ' ')}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {isAr ? 'الفواتير والعقود' : 'Invoices & Retainers'}
                </h2>
                <Receipt className="w-4 h-4 text-slate-400" />
              </div>
              {tenantInvoices.length === 0 ? (
                <p className="text-xs text-slate-500">
                  {isAr ? 'لا توجد فواتير مسجلة لهذه المنشأة بعد.' : 'No invoices issued for this tenant yet.'}
                </p>
              ) : (
                <div className="space-y-2.5">
                  {tenantInvoices.map((inv) => (
                    <div
                      key={inv.id}
                      className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3 text-xs"
                    >
                      <div>
                        <div className="font-semibold text-slate-900 dark:text-slate-100">
                          {inv.invoiceNumber} · {inv.title}
                        </div>
                        <div className="text-[11px] text-slate-500 font-mono-tabular">
                          Due {inv.dueDate}
                        </div>
                      </div>
                      <div className="text-end font-mono-tabular">
                        <div className="font-bold text-slate-900 dark:text-slate-100">
                          ${inv.amountUsd.toLocaleString()}
                        </div>
                        <div className="text-[11px] uppercase text-teal-700 dark:text-teal-300">
                          {inv.status}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {locations.length > 0 && (
          <GoogleMapsContactsSection
            locations={locations}
            productions={productions}
            uiLang={uiLang}
            mode="landing"
            defaultTenantSlug={clientUser.tenantSlug}
          />
        )}
      </div>
    );
  }

  // =========================================================================
  // PUBLIC REGISTRATION, LOGIN & SELF PASSWORD RESET PORTAL
  // =========================================================================
  return (
    <div
      data-eemp-landing="true"
      className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col"
    >
      {/* Clean 3-Zone Portal Top Bar */}
      <header className="h-16 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 px-6 flex items-center justify-between gap-4">
        <button type="button" onClick={onOpenHome} className="shrink-0">
          <EempBrandMark brand={brandSettings} uiLang={uiLang} size="sm" />
        </button>

        <div className="flex items-center gap-4 text-xs">
          <button
            type="button"
            onClick={() => onChangeUiLang(isAr ? 'en' : 'ar')}
            className="inline-flex items-center gap-1.5 text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white font-medium"
          >
            <Languages className="w-3.5 h-3.5" />
            <span>{isAr ? 'English' : 'العربية'}</span>
          </button>
          <button
            type="button"
            onClick={onOpenHome}
            className="text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white font-medium"
          >
            {isAr ? 'العودة للرئيسية' : 'Back to Home'}
          </button>
        </div>
      </header>

      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-10 grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Left: EEMP Portal Identity & Value Brief */}
        <section className="lg:col-span-5 space-y-6 lg:sticky lg:top-8">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-7 space-y-6">
            <EempBrandMark brand={brandSettings} uiLang={uiLang} size="lg" showTagline />

            <div className="space-y-2">
              <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-50">
                {isAr ? 'بوابة عملاء منصة التسويق المتكاملة' : 'Client Portal Access & Self-Service'}
              </h1>
              <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                {isAr ? brandSettings.portalWelcomeAr : brandSettings.portalWelcomeEn}
              </p>
            </div>

            <div className="space-y-3 pt-4 border-t border-slate-100 dark:border-slate-800 text-xs">
              {(
                [
                  [
                    'Instant Public Registration',
                    'تسجيل فوري للعملاء الجدد مع صورة شخصية وربط تلقائي بالمنصة',
                  ],
                  [
                    'Self-Service Password Reset',
                    'إعادة تعيين ذاتية آمنة لكلمة المرور عبر سؤال الأمان أو رمز الاسترداد',
                  ],
                  [
                    'Live Deliverables, Brand Kits & Billing',
                    'اعتماد الخطط والميديا وتحميل الهوية البصرية ومتابعة الفواتير',
                  ],
                ] as const
              ).map(([en, ar], i) => (
                <div key={i} className="flex items-start gap-2.5">
                  <CheckCircle2 className="w-4 h-4 text-teal-700 dark:text-teal-400 shrink-0 mt-0.5" />
                  <span className="text-slate-700 dark:text-slate-300">{isAr ? ar : en}</span>
                </div>
              ))}
            </div>

            <div className="pt-4 border-t border-slate-100 dark:border-slate-800 text-xs text-slate-500 flex flex-wrap items-center justify-between gap-2">
              <span>{brandSettings.supportEmail}</span>
              <span className="font-mono-tabular">{brandSettings.salesWhatsapp}</span>
            </div>
          </div>
        </section>

        {/* Right: Auth Card (Sign In | Create Account | Self Password Reset) */}
        <section className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 sm:p-8 space-y-6">
          {authGateNotice && (
            <div className="space-y-3">
              {authGateNotice.unauthorizedEmail ? (
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-4 py-3 text-xs rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 text-rose-800 dark:text-rose-200">
                  <div className="flex items-start gap-2.5">
                    <Shield className="w-4 h-4 shrink-0 mt-0.5" />
                    <div>
                      <p className="font-semibold">
                        {isAr
                          ? 'الحساب غير مخوّل لدخول مساحات عمل المنشآت'
                          : 'Account Not Authorized for Workspace Access'}
                      </p>
                      <p className="mt-0.5 opacity-90">
                        {isAr
                          ? `الحساب (${authGateNotice.unauthorizedEmail}) غير مرتبط بمساحة عمل منشأة أو بصلاحية مدير النظام. سجّل الخروج ثم ادخل بحساب مصرح به.`
                          : `The signed-in Google account (${authGateNotice.unauthorizedEmail}) is not assigned to an EEMP tenant workspace or super-admin role. Sign out and sign in with an authorized account.`}
                      </p>
                    </div>
                  </div>
                  {onSignOutGoogle && (
                    <button
                      type="button"
                      onClick={() => void onSignOutGoogle()}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-rose-700 hover:bg-rose-800 rounded-lg shrink-0 self-start sm:self-center"
                    >
                      <LogOut className="w-3.5 h-3.5" />
                      <span>{isAr ? 'تسجيل الخروج' : 'Sign Out'}</span>
                    </button>
                  )}
                </div>
              ) : (
                <div className="flex items-start gap-2.5 px-4 py-3 text-xs rounded-xl bg-amber-50 dark:bg-amber-950/35 border border-amber-200 dark:border-amber-800/80 text-amber-900 dark:text-amber-100">
                  <Lock className="w-4 h-4 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
                  <div>
                    <p className="font-semibold">
                      {isAr
                        ? 'يلزم تسجيل الدخول للوصول إلى لوحات التحكم ومساحات عمل المنشآت'
                        : 'Authentication Required for Internal Control Panels & Tenant Workspaces'}
                    </p>
                    <p className="mt-0.5 opacity-90">
                      {authGateNotice.requestedTenantName
                        ? isAr
                          ? `مساحة عمل «${authGateNotice.requestedTenantName}» محمية. يرجى تسجيل الدخول بحساب المنشأة أو حساب جوجل المصرح به للمتابعة.`
                          : `The workspace for "${authGateNotice.requestedTenantName}" is protected. Sign in with your Tenant Portal credentials or authorized Google account to continue.`
                        : isAr
                        ? 'يرجى تسجيل الدخول بحساب بوابة المنشأة أو حساب جوجل المصرح به لفتح لوحات التحكم.'
                        : 'Please sign in with your Tenant Portal credentials or authorized Google account to open the control panels.'}
                    </p>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Mode Tabs */}
          <div className="grid grid-cols-3 gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-xl text-xs font-medium">
            {(
              [
                { id: 'login', icon: LogIn, en: 'Sign In', ar: 'تسجيل الدخول' },
                { id: 'register', icon: UserPlus, en: 'Create Account', ar: 'إنشاء حساب' },
                { id: 'reset', icon: KeyRound, en: 'Reset Password', ar: 'استعادة كلمة المرور' },
              ] as const
            ).map((tab) => {
              const Icon = tab.icon;
              const active = authTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => {
                    setAuthTab(tab.id);
                    setAuthError(null);
                    setAuthInfo(null);
                  }}
                  className={`inline-flex items-center justify-center gap-1.5 py-2.5 px-2 rounded-lg transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">{isAr ? tab.ar : tab.en}</span>
                </button>
              );
            })}
          </div>

          {(authError || googleAuthError) && (
            <div className="flex items-start gap-2.5 px-4 py-3 text-xs rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 text-rose-800 dark:text-rose-200">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span className="leading-relaxed">{authError || googleAuthError}</span>
            </div>
          )}

          {authInfo && (
            <div className="flex items-start gap-2.5 px-4 py-3 text-xs rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 text-emerald-800 dark:text-emerald-200">
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{authInfo}</span>
            </div>
          )}

          {/* LOGIN FORM */}
          {authTab === 'login' && (
            <form onSubmit={handleLoginSubmit} className="space-y-4">
              <div className="space-y-1">
                <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
                  {isAr ? 'تسجيل الدخول إلى بوابة العميل' : 'Sign in to your Client Account'}
                </h2>
                <p className="text-xs text-slate-500">
                  {isAr
                    ? 'أدخل بريدك الإلكتروني وكلمة المرور للوصول إلى ملفك ومخرجاتك.'
                    : 'Enter your registered client email and password to open your profile and deliverables.'}
                </p>
              </div>

              <div className="space-y-3 text-xs">
                <div>
                  <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                    {isAr ? 'البريد الإلكتروني' : 'Email Address'}
                  </label>
                  <input
                    type="email"
                    required
                    value={loginEmail}
                    onChange={(e) => setLoginEmail(e.target.value)}
                    placeholder="client@company.com"
                    className="w-full px-3.5 py-2.5 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="font-medium text-slate-700 dark:text-slate-300">
                      {isAr ? 'كلمة المرور' : 'Password'}
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        setResetEmail(loginEmail);
                        setAuthTab('reset');
                        setAuthError(null);
                      }}
                      className="text-teal-700 dark:text-teal-300 hover:underline font-medium"
                    >
                      {isAr ? 'نسيت كلمة المرور؟ استعادة ذاتية' : 'Forgot password? Self-reset'}
                    </button>
                  </div>
                  <div className="relative">
                    <input
                      type={showLoginPw ? 'text' : 'password'}
                      required
                      value={loginPassword}
                      onChange={(e) => setLoginPassword(e.target.value)}
                      placeholder="••••••••"
                      className="w-full px-3.5 py-2.5 pe-10 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
                    />
                    <button
                      type="button"
                      onClick={() => setShowLoginPw((v) => !v)}
                      aria-label="Toggle password visibility"
                      className="absolute end-3 top-2.5 text-slate-400 hover:text-slate-600"
                    >
                      {showLoginPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>
              </div>

              <div className="p-3.5 rounded-xl bg-teal-50/70 dark:bg-teal-950/35 border border-teal-200/80 dark:border-teal-800/70 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
                <div className="flex items-start gap-2 text-teal-900 dark:text-teal-100">
                  <Shield className="w-4 h-4 shrink-0 mt-0.5 text-teal-700 dark:text-teal-400" />
                  <p className="leading-relaxed">
                    {isAr
                      ? `مدير النظام العام (${PLATFORM_SUPER_ADMIN_EMAIL}) يسجّل الدخول عبر Google فقط، وليس عبر كلمة مرور بوابة العملاء.`
                      : `Platform Super-Admin (${PLATFORM_SUPER_ADMIN_EMAIL}) signs in via Google only — not with a local client-portal password.`}
                  </p>
                </div>
                <button
                  type="button"
                  disabled={busy || authLoading}
                  onClick={() => void handleGoogleSignInClick()}
                  className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg transition-colors whitespace-nowrap shrink-0 disabled:opacity-60"
                >
                  <LogIn className="w-3.5 h-3.5" />
                  <span>
                    {busy || authLoading
                      ? isAr
                        ? 'جاري الفتح...'
                        : 'Connecting...'
                      : isAr
                      ? 'دخول الإدارة بـ Google'
                      : 'Admin Google Sign-In'}
                  </span>
                </button>
              </div>

              {loginEmail.trim().toLowerCase() === PLATFORM_SUPER_ADMIN_EMAIL && (
                <div className="flex items-start gap-2 px-3.5 py-2.5 text-xs rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-amber-900 dark:text-amber-100">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
                  <span>
                    {isAr
                      ? `البريد ${PLATFORM_SUPER_ADMIN_EMAIL} مخصص لمدير النظام. اضغط «المتابعة بحساب جوجل» أدناه للدخول مباشرة.`
                      : `${PLATFORM_SUPER_ADMIN_EMAIL} is the Platform Super-Admin account. Click "Continue with Google" below to sign in.`}
                  </span>
                </div>
              )}

              <button
                type="submit"
                disabled={busy || authLoading}
                className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 text-sm font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg transition-colors disabled:opacity-60"
              >
                <LogIn className="w-4 h-4" />
                <span>{busy ? (isAr ? 'جاري الدخول...' : 'Signing in...') : isAr ? 'تسجيل الدخول' : 'Sign In'}</span>
              </button>

              <div className="relative py-2">
                <div className="absolute inset-0 flex items-center">
                  <div className="w-full border-t border-slate-200 dark:border-slate-800" />
                </div>
                <div className="relative flex justify-center text-[11px] uppercase">
                  <span className="bg-white dark:bg-slate-900 px-2.5 text-slate-400">
                    {isAr ? 'أو' : 'or'}
                  </span>
                </div>
              </div>

              <button
                type="button"
                disabled={busy || authLoading}
                onClick={() => void handleGoogleSignInClick()}
                className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 text-xs font-semibold text-slate-800 dark:text-slate-100 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 rounded-lg transition-colors disabled:opacity-60"
              >
                <LogIn className="w-3.5 h-3.5 text-teal-700 dark:text-teal-400" />
                <span>
                  {busy || authLoading
                    ? isAr
                      ? 'جاري تسجيل الدخول بحساب جوجل...'
                      : 'Signing in with Google...'
                    : isAr
                    ? 'المتابعة بحساب جوجل (للمدير العام والمستخدمين المصرح لهم)'
                    : 'Continue with Google Account (Super-Admin & Authorized Users)'}
                </span>
              </button>

              <p className="text-center text-xs text-slate-500 pt-1">
                {isAr ? 'ليس لديك حساب عميل بعد؟ ' : "Don't have a client account yet? "}
                <button
                  type="button"
                  onClick={() => setAuthTab('register')}
                  className="font-semibold text-teal-700 dark:text-teal-300 hover:underline"
                >
                  {isAr ? 'إنشاء حساب مجاني' : 'Create an account'}
                </button>
              </p>
            </form>
          )}

          {/* PUBLIC REGISTRATION FORM */}
          {authTab === 'register' && (
            <form onSubmit={handleRegisterSubmit} className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
                    {isAr ? 'تسجيل حساب عميل جديد' : 'Public Client Portal Registration'}
                  </h2>
                  <p className="text-xs text-slate-500">
                    {isAr
                      ? 'أنشئ حسابك مع صورتك الشخصية وسؤال الاسترداد الذاتي لكلمة المرور.'
                      : 'Create your account with a profile picture and self-reset security question.'}
                  </p>
                </div>

                {/* Inline Avatar Upload during Registration */}
                <div className="flex items-center gap-3">
                  {isSafeImageDataUrl(regAvatar) ? (
                    <img
                      src={regAvatar}
                      alt="Profile preview"
                      referrerPolicy="no-referrer"
                      className="w-12 h-12 rounded-xl object-cover border border-slate-200 dark:border-slate-700"
                    />
                  ) : (
                    <div
                      className="w-12 h-12 rounded-xl flex items-center justify-center text-white text-sm font-bold"
                      style={{ backgroundColor: brandSettings.primaryColorHex || '#0f766e' }}
                    >
                      {getInitials(regFullName || 'MC')}
                    </div>
                  )}
                  <button
                    type="button"
                    onClick={() => regAvatarInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg"
                  >
                    <Camera className="w-3.5 h-3.5" />
                    <span>{isAr ? 'صورة شخصية' : 'Add Photo'}</span>
                  </button>
                  <input
                    ref={regAvatarInputRef}
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    onChange={(e) => handleAvatarUpload(e, setRegAvatar)}
                    className="hidden"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div>
                  <label className="block text-slate-600 dark:text-slate-300 mb-1">
                    {isAr ? 'الاسم الكامل *' : 'Full Name *'}
                  </label>
                  <input
                    type="text"
                    required
                    value={regFullName}
                    onChange={(e) => setRegFullName(e.target.value)}
                    placeholder={isAr ? 'مثال: سالم العتيبي' : 'e.g. Eng. Tariq Al-Mansoor'}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-slate-600 dark:text-slate-300 mb-1">
                    {isAr ? 'اسم الشركة / الجهة *' : 'Company / Organization *'}
                  </label>
                  <input
                    type="text"
                    required
                    value={regCompany}
                    onChange={(e) => setRegCompany(e.target.value)}
                    placeholder={isAr ? 'شركة أفق للتجارة' : 'Horizon Trading Group'}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-slate-600 dark:text-slate-300 mb-1">
                    {isAr ? 'البريد الإلكتروني الرسمي *' : 'Work Email *'}
                  </label>
                  <input
                    type="email"
                    required
                    value={regEmail}
                    onChange={(e) => setRegEmail(e.target.value)}
                    placeholder="name@company.com"
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-slate-600 dark:text-slate-300 mb-1">
                    {isAr ? 'المسمى الوظيفي' : 'Job Title'}
                  </label>
                  <input
                    type="text"
                    value={regJobTitle}
                    onChange={(e) => setRegJobTitle(e.target.value)}
                    placeholder={isAr ? 'مدير التسويق' : 'Marketing Director'}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-slate-600 dark:text-slate-300 mb-1">
                    {isAr ? 'رقم واتساب' : 'WhatsApp Number'}
                  </label>
                  <input
                    type="text"
                    value={regWhatsapp}
                    onChange={(e) => setRegWhatsapp(e.target.value)}
                    placeholder="+966 / +967..."
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg font-mono-tabular"
                  />
                </div>
                <div>
                  <label className="block text-slate-600 dark:text-slate-300 mb-1">
                    {isAr ? 'المدينة' : 'City'}
                  </label>
                  <input
                    type="text"
                    value={regCity}
                    onChange={(e) => setRegCity(e.target.value)}
                    placeholder={isAr ? 'الرياض / صنعاء / دبي' : 'Riyadh / Sanaa / Dubai'}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-slate-600 dark:text-slate-300 mb-1">
                    {isAr ? 'المنصة / المنشأة المرتبطة' : 'Primary Platform / Tenant'}
                  </label>
                  <select
                    value={regTenantSlug}
                    onChange={(e) => setRegTenantSlug(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                  >
                    {productions.map((p) => (
                      <option key={p.slug} value={p.slug}>
                        {isAr ? p.nameAr : p.nameEn}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-slate-600 dark:text-slate-300 mb-1">
                    {isAr ? 'الباقة المطلوبة' : 'Selected Plan Tier'}
                  </label>
                  <select
                    value={regTier}
                    onChange={(e) => setRegTier(e.target.value as ClientAccountTier)}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                  >
                    <option value="starter">EEMP Starter Studio</option>
                    <option value="growth">EEMP Growth Media &amp; Ads</option>
                    <option value="enterprise">EEMP Enterprise Command</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs pt-2 border-t border-slate-100 dark:border-slate-800">
                <div>
                  <label className="block text-slate-600 dark:text-slate-300 mb-1">
                    {isAr ? 'كلمة المرور (8 أحرف + رقم) *' : 'Password (8+ chars + number) *'}
                  </label>
                  <div className="relative">
                    <input
                      type={showRegPw ? 'text' : 'password'}
                      required
                      minLength={8}
                      value={regPassword}
                      onChange={(e) => setRegPassword(e.target.value)}
                      className="w-full px-3 py-2 pe-9 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                    />
                    <button
                      type="button"
                      onClick={() => setShowRegPw((v) => !v)}
                      className="absolute end-2.5 top-2 text-slate-400"
                    >
                      {showRegPw ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                    </button>
                  </div>
                  {regPassword && (
                    <div className="mt-1.5 flex items-center gap-2">
                      <div className="flex-1 h-1.5 bg-slate-200 dark:bg-slate-800 rounded-full overflow-hidden">
                        <div
                          className={`h-full transition-all ${regStrength.colorClass}`}
                          style={{ width: `${(regStrength.score / 4) * 100}%` }}
                        />
                      </div>
                      <span className="text-[11px] text-slate-500">
                        {isAr ? regStrength.labelAr : regStrength.labelEn}
                      </span>
                    </div>
                  )}
                </div>
                <div>
                  <label className="block text-slate-600 dark:text-slate-300 mb-1">
                    {isAr ? 'تأكيد كلمة المرور *' : 'Confirm Password *'}
                  </label>
                  <input
                    type="password"
                    required
                    minLength={8}
                    value={regConfirmPassword}
                    onChange={(e) => setRegConfirmPassword(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs pt-2 border-t border-slate-100 dark:border-slate-800">
                <div>
                  <label className="block text-slate-600 dark:text-slate-300 mb-1">
                    {isAr ? 'سؤال الأمان للاسترداد الذاتي *' : 'Self-Reset Security Question *'}
                  </label>
                  <select
                    value={regQuestion}
                    onChange={(e) => setRegQuestion(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                  >
                    {SECURITY_QUESTIONS.map((q, idx) => (
                      <option key={idx} value={q.en}>
                        {isAr ? q.ar : q.en}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-slate-600 dark:text-slate-300 mb-1">
                    {isAr ? 'إجابة الأمان *' : 'Security Answer *'}
                  </label>
                  <input
                    type="text"
                    required
                    value={regAnswer}
                    onChange={(e) => setRegAnswer(e.target.value)}
                    placeholder={isAr ? 'إجابة تتذكرها لاحقاً' : 'Memorable answer for self-reset'}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={busy}
                className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 text-sm font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg transition-colors disabled:opacity-60"
              >
                <UserPlus className="w-4 h-4" />
                <span>
                  {busy
                    ? isAr
                      ? 'جاري إنشاء الحساب...'
                      : 'Creating Account...'
                    : isAr
                    ? 'إنشاء حساب العميل والدخول'
                    : 'Create Client Account & Enter Portal'}
                </span>
              </button>
            </form>
          )}

          {/* SELF PASSWORD RESET FLOW */}
          {authTab === 'reset' && (
            <div className="space-y-4">
              <div className="space-y-1">
                <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
                  {isAr ? 'إعادة تعيين كلمة المرور ذاتياً' : 'Self-Service Password Reset'}
                </h2>
                <p className="text-xs text-slate-500">
                  {isAr
                    ? 'تحقق من هويتك عبر سؤال الأمان أو رمز الاسترداد الصادر من الإدارة لتعيين كلمة مرور جديدة فوراً.'
                    : 'Verify your identity via your personal security question or an admin-issued recovery code to set a new password immediately.'}
                </p>
              </div>

              {resetStep === 'lookup' ? (
                <form onSubmit={handleResetLookup} className="space-y-4 text-xs">
                  <div>
                    <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                      {isAr ? 'البريد الإلكتروني المسجّل' : 'Registered Account Email'}
                    </label>
                    <input
                      type="email"
                      required
                      value={resetEmail}
                      onChange={(e) => setResetEmail(e.target.value)}
                      placeholder="client@company.com"
                      className="w-full px-3.5 py-2.5 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                    />
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="submit"
                      disabled={busy}
                      className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg disabled:opacity-60"
                    >
                      <span>{busy ? (isAr ? 'جاري التحقق...' : 'Looking up...') : isAr ? 'متابعة الاستعادة الذاتية' : 'Continue Self-Reset'}</span>
                      <ArrowIcon className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={handleFirebaseEmailReset}
                      disabled={busy}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg"
                    >
                      <Mail className="w-3.5 h-3.5" />
                      <span>{isAr ? 'إرسال رابط عبر البريد (Firebase)' : 'Send Email Reset Link'}</span>
                    </button>
                  </div>
                </form>
              ) : (
                <form onSubmit={handleResetConfirm} className="space-y-4 text-xs">
                  <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
                    <span className="font-mono-tabular text-slate-700 dark:text-slate-300">
                      {resetEmail}
                    </span>
                    <button
                      type="button"
                      onClick={() => setResetStep('lookup')}
                      className="text-teal-700 dark:text-teal-300 hover:underline"
                    >
                      {isAr ? 'تغيير البريد' : 'Change email'}
                    </button>
                  </div>

                  <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
                    <button
                      type="button"
                      onClick={() => setResetMethod('question')}
                      className={`py-1.5 rounded-md font-medium ${
                        resetMethod === 'question'
                          ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white'
                          : 'text-slate-500'
                      }`}
                    >
                      {isAr ? 'سؤال الأمان الشخصي' : 'Security Question'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setResetMethod('recovery_code')}
                      className={`py-1.5 rounded-md font-medium ${
                        resetMethod === 'recovery_code'
                          ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white'
                          : 'text-slate-500'
                      }`}
                    >
                      {isAr ? 'رمز استرداد الإدارة' : 'Admin Recovery Code'}
                      {resetHasAdminCode ? ' ✓' : ''}
                    </button>
                  </div>

                  {resetMethod === 'question' ? (
                    <div className="space-y-2">
                      <div className="text-slate-500">
                        {isAr ? 'سؤال الأمان الخاص بك:' : 'Your Security Question:'}
                      </div>
                      <div className="p-3 rounded-lg bg-teal-50/60 dark:bg-teal-950/30 border border-teal-200 dark:border-teal-900 font-medium text-slate-900 dark:text-slate-100">
                        {resetLookupQuestion}
                      </div>
                      <input
                        type="text"
                        required
                        value={resetAnswer}
                        onChange={(e) => setResetAnswer(e.target.value)}
                        placeholder={isAr ? 'أدخل إجابتك هنا...' : 'Enter your security answer...'}
                        className="w-full px-3.5 py-2.5 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                      />
                    </div>
                  ) : (
                    <div>
                      <label className="block text-slate-600 dark:text-slate-300 mb-1">
                        {isAr ? 'رمز الاسترداد لمرة واحدة (من لوحة الإدارة)' : 'One-Time Recovery Code (from Admin Panel)'}
                      </label>
                      <input
                        type="text"
                        required
                        value={resetRecoveryCode}
                        onChange={(e) => setResetRecoveryCode(e.target.value)}
                        placeholder="EEMP-A1B2C3"
                        className="w-full px-3.5 py-2.5 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg font-mono-tabular uppercase"
                      />
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-slate-100 dark:border-slate-800">
                    <div>
                      <label className="block text-slate-600 dark:text-slate-300 mb-1">
                        {isAr ? 'كلمة المرور الجديدة *' : 'New Password *'}
                      </label>
                      <input
                        type="password"
                        required
                        minLength={8}
                        value={resetNewPassword}
                        onChange={(e) => setResetNewPassword(e.target.value)}
                        className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                      />
                      {resetNewPassword && (
                        <div className="mt-1.5 flex items-center gap-2">
                          <div className="flex-1 h-1.5 bg-slate-200 dark:bg-slate-800 rounded-full overflow-hidden">
                            <div
                              className={`h-full ${resetStrength.colorClass}`}
                              style={{ width: `${(resetStrength.score / 4) * 100}%` }}
                            />
                          </div>
                          <span className="text-[11px] text-slate-500">
                            {isAr ? resetStrength.labelAr : resetStrength.labelEn}
                          </span>
                        </div>
                      )}
                    </div>
                    <div>
                      <label className="block text-slate-600 dark:text-slate-300 mb-1">
                        {isAr ? 'تأكيد كلمة المرور *' : 'Confirm New Password *'}
                      </label>
                      <input
                        type="password"
                        required
                        minLength={8}
                        value={resetConfirmPassword}
                        onChange={(e) => setResetConfirmPassword(e.target.value)}
                        className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                      />
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={busy}
                    className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 text-sm font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg disabled:opacity-60"
                  >
                    <KeyRound className="w-4 h-4" />
                    <span>
                      {busy
                        ? isAr
                          ? 'جاري التحديث...'
                          : 'Resetting...'
                        : isAr
                        ? 'تأكيد إعادة التعيين والدخول'
                        : 'Confirm Password Reset & Sign In'}
                    </span>
                  </button>
                </form>
              )}
            </div>
          )}
        </section>
      </main>

      {locations.length > 0 && (
        <div className="max-w-6xl w-full mx-auto px-4 sm:px-6 pb-12">
          <GoogleMapsContactsSection
            locations={locations}
            productions={productions}
            uiLang={uiLang}
            mode="landing"
          />
        </div>
      )}
    </div>
  );
};
