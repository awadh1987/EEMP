import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Bell,
  Briefcase,
  Building2,
  Camera,
  Check,
  CheckCircle2,
  Database,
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
  MessageSquare,
  Receipt,
  Send,
  Shield,
  Trash2,
  User,
  UserPlus,
} from 'lucide-react';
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
import { normalizeHost, ROOT_PLATFORM_HOSTS } from '../utils/authHeaders';
import { EempBrandMark } from './EempBrandMark';
import { CommsChatPanel, NotificationBell, ShareMenu } from './CommsKit';
import type { TenantServicePackageItem } from './PublicSiteMediaCms';
import type { DirectPriceRequestRecord } from '../types/directAgencyIdEngine';
import {
  exportDirectProposalExcel,
  exportDirectProposalPdf,
} from '../utils/directProposalExport';
import {
  calculateQuoteBreakdown,
  formatQuoteMoney,
  resolveTenantQuoteCatalog,
  type QuoteCurrency,
} from '../utils/quotePricing';

interface ApprovedDeliverable {
  id: string;
  kind: string;
  title: string;
  approvedAt: string | null;
  payload?: { titleEn?: string; titleAr?: string; audit?: { pageTitle?: string; httpStatus?: number | null } } | null;
}

/** Approved, client_id-scoped studio deliverables (audits / plans / brand kits ...) - server derives the client from the session. */
const ApprovedStudioDeliverables: React.FC<{ tenantSlug: string; token: string; isAr: boolean }> = ({ tenantSlug, token, isAr }) => {
  const [items, setItems] = useState<ApprovedDeliverable[]>([]);
  useEffect(() => {
    let cancelled = false;
    fetch(`/api/client-portal/deliverables?tenantSlug=${encodeURIComponent(tenantSlug)}`, {
      headers: { Authorization: `Bearer ${token}`, 'X-Tenant-Slug': tenantSlug, 'X-Tenant-Auth-Slug': tenantSlug },
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!cancelled && d && Array.isArray(d.deliverables)) setItems(d.deliverables);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [tenantSlug, token]);
  return (
    <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-3 mt-6">
      <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
        {isAr ? 'مخرجات معتمدة من الوكالة لحسابك' : 'Agency-approved deliverables for your account'}
      </h2>
      {items.length === 0 ? (
        <p className="text-xs text-slate-500">
          {isAr ? 'لا توجد مخرجات معتمدة بعد.' : 'No approved deliverables yet.'}
        </p>
      ) : (
        <div className="space-y-2">
          {items.map((d) => (
            <div key={d.id} className="flex items-center justify-between gap-3 p-3 rounded-lg border border-slate-200 dark:border-slate-800 text-xs">
              <div className="min-w-0">
                <div dir="auto" className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                  {d.title || d.payload?.titleEn || d.kind}
                </div>
                <div className="text-[11px] text-slate-500 uppercase">{d.kind}</div>
              </div>
              <span className="text-[11px] text-slate-500 shrink-0">
                {d.approvedAt ? new Date(d.approvedAt).toLocaleDateString() : ''}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

// Capture deep links (?tab=rfp&thread=..) before the app rewrites the URL to /client/portal.
const PORTAL_DEEPLINK_KEY = 'eemp_portal_deeplink';
if (typeof window !== 'undefined') {
  try {
    const q = new URLSearchParams(window.location.search);
    if (q.get('tab')) {
      window.sessionStorage.setItem(
        PORTAL_DEEPLINK_KEY,
        JSON.stringify({
          tab: q.get('tab') || '',
          thread: q.get('thread') || '',
          request: q.get('request') || '',
          offer: q.get('offer') || '',
          invoice: q.get('invoice') || '',
          deliverable: q.get('deliverable') || '',
        })
      );
    }
  } catch {
    /* storage unavailable */
  }
}
import { GoogleMapsContactsSection } from './GoogleMapsContactsSection';

interface ClientPortalAccessProps {
  brandSettings: EempBrandSettings;
  productions: ProductionProfile[];
  portalState: SalesClientPortalState;
  locations?: OfficeLocationRecord[];
  activeTenant?: ProductionProfile | null;
  isTenantScopedContext?: boolean;
  initialAuthTab?: 'login' | 'register' | 'register_tenant' | 'reset';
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
  onTenantRegistered?: (tenant: ProductionProfile, user: PortalRegisteredUser, token: string) => void;
  onUserUpdated: (user: PortalRegisteredUser, nextToken?: string) => void;
  onLogout: () => void;
  onGoogleSignIn: () => Promise<unknown>;
  onOpenHome: () => void;
  onOpenSalesPortal: () => void;
  onOpenProposalsHub?: () => void;
  onOpenClientPaymentModal?: () => void;
  onUpdateDeliverableStatus?: (
    deliverableId: string,
    status: 'approved' | 'changes_requested',
    comment?: string
  ) => void;
  onNotify: (type: 'success' | 'error', text: string) => void;
}

type AuthTab = 'login' | 'register' | 'register_tenant' | 'reset';
type ProfileTab = 'profile' | 'security' | 'deliverables' | 'invoices' | 'rfp' | 'workspace';

const CLIENT_STAFF_ROLES = new Set([
  'tenant_admin',
  'agency_admin',
  'workspace_admin',
  'owner',
  'sales_manager',
  'strategist',
  'designer',
  'super_admin',
]);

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
  activeTenant = null,
  isTenantScopedContext = false,
  initialAuthTab = 'login',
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
  onTenantRegistered,
  onUserUpdated,
  onLogout,
  onGoogleSignIn,
  onOpenHome,
  onOpenSalesPortal,
  onOpenProposalsHub,
  onOpenClientPaymentModal,
  onUpdateDeliverableStatus,
  onNotify,
}) => {
  const isAr = uiLang === 'ar';
  const ArrowIcon = isAr ? ArrowLeft : ArrowRight;
  const scopedSlug = activeTenant?.slug || productions[0]?.slug || 'eemp';
  const isTenantSubdomainHost = useMemo(() => {
    if (typeof window !== 'undefined') {
      const h = normalizeHost(window.location.hostname);
      if (h && !ROOT_PLATFORM_HOSTS.has(h) && h !== 'eemp.marketing-ye.online') {
        return true;
      }
    }
    return Boolean(isTenantScopedContext && activeTenant?.slug && activeTenant.slug !== 'eemp');
  }, [isTenantScopedContext, activeTenant?.slug]);
  const isPortalClientOnly = Boolean(
    clientUser && !CLIENT_STAFF_ROLES.has((clientUser.role || '').trim().toLowerCase())
  );

  // Unauthenticated state (block register_tenant on tenant subdomains)
  const [authTab, setAuthTab] = useState<AuthTab>(
    isTenantSubdomainHost && initialAuthTab === 'register_tenant' ? 'login' : initialAuthTab
  );
  useEffect(() => {
    if (isTenantSubdomainHost && authTab === 'register_tenant') {
      setAuthTab('login');
    }
  }, [isTenantSubdomainHost, authTab]);
  const [busy, setBusy] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [authInfo, setAuthInfo] = useState<string | null>(null);

  // Login fields
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [loginTenantSlug, setLoginTenantSlug] = useState(scopedSlug);
  const [showLoginPw, setShowLoginPw] = useState(false);

  // Marketing Company (<slug>) Self-Registration fields
  const [agencySlug, setAgencySlug] = useState('');
  const [agencyNameEn, setAgencyNameEn] = useState('');
  const [agencyNameAr, setAgencyNameAr] = useState('');
  const [agencySectorEn, setAgencySectorEn] = useState('Full-Service Marketing Agency');
  const [agencyUrl, setAgencyUrl] = useState('');
  const [agencyAdminName, setAgencyAdminName] = useState('');
  const [agencyEmail, setAgencyEmail] = useState('');
  const [agencyWhatsapp, setAgencyWhatsapp] = useState('');
  const [agencyCity, setAgencyCity] = useState("Sana'a");
  const [agencyPassword, setAgencyPassword] = useState('');
  const [agencyConfirmPassword, setAgencyConfirmPassword] = useState('');
  const [agencyTier, setAgencyTier] = useState<ClientAccountTier>('growth');
  const [agencyBillingCycle, setAgencyBillingCycle] = useState<'monthly' | 'annual'>('monthly');
  const [slugCheckState, setSlugCheckState] = useState<{
    checking: boolean;
    available: boolean | null;
    reason?: string;
  }>({ checking: false, available: null });

  // Registration fields
  const [regFullName, setRegFullName] = useState('');
  const [regJobTitle, setRegJobTitle] = useState('');
  const [regCompany, setRegCompany] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regWhatsapp, setRegWhatsapp] = useState('');
  const [regCity, setRegCity] = useState('');
  const [regTenantSlug, setRegTenantSlug] = useState(scopedSlug);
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
  const [editFullNameAr, setEditFullNameAr] = useState(clientUser?.fullNameAr || '');
  const [editJobTitle, setEditJobTitle] = useState(clientUser?.jobTitle || '');
  const [editCompany, setEditCompany] = useState(clientUser?.companyName || '');
  const [editPhone, setEditPhone] = useState(clientUser?.phone || '');
  const [editWhatsapp, setEditWhatsapp] = useState(clientUser?.whatsapp || '');
  const [editCity, setEditCity] = useState(clientUser?.city || '');
  const [editBio, setEditBio] = useState(clientUser?.bio || '');
  const [editAvatar, setEditAvatar] = useState(clientUser?.avatarDataUrl || '');
  const [editLang, setEditLang] = useState<UiLanguage>(clientUser?.preferredLang || uiLang);
  const [editCurrency, setEditCurrency] = useState<'USD' | 'SAR' | 'AED' | 'YER'>(
    clientUser?.preferredCurrency || 'USD'
  );
  const [activeSessionsCount, setActiveSessionsCount] = useState<number>(1);
  const [activeSessionsList, setActiveSessionsList] = useState<
    Array<{ id: string; tenantSlug: string; isCurrent: boolean; createdAt: string | null; expiresAt: string | null }>
  >([]);
  const [ownClientPayments, setOwnClientPayments] = useState<
    Array<{
      id: number;
      paymentCode: string;
      invoiceRef: string;
      amountUsd: number;
      currency: string;
      amountLocal: number;
      paymentMethod: string;
      referenceCode: string;
      status: string;
      createdAt: string | null;
    }>
  >([]);
  const [ownRfpRequests, setOwnRfpRequests] = useState<
    Array<{
      id: number;
      requestId: string;
      customerId: string;
      projectTitle: string;
      selectedServices?: string[];
      budgetRange: string;
      estimatedUsd: number;
      currency: string;
      status: string;
      requirementsBrief: string;
      createdAt: string;
    }>
  >([]);
  const [tenantPublicPackages, setTenantPublicPackages] = useState<TenantServicePackageItem[]>([]);
  const [ownRfpMessages, setOwnRfpMessages] = useState<
    Array<{
      id: number;
      requestId: string;
      senderRole: string;
      senderName: string;
      body: string;
      createdAt: string;
    }>
  >([]);
  const [selectedRfpRequestId, setSelectedRfpRequestId] = useState<string>('');
  const [selectedThreadId, setSelectedThreadId] = useState<string>('');
  const [rfpUnread, setRfpUnread] = useState(0);

  // Deep link (pending from URL or from the notification bell) -> exact tab / thread / record.
  useEffect(() => {
    if (!clientUser) return undefined;
    const apply = (raw: string | null) => {
      if (!raw) return;
      try {
        const d = JSON.parse(raw) as Record<string, string>;
        const tabMap: Record<string, ProfileTab> = {
          rfp: 'rfp', proposals: 'rfp', billing: 'invoices', invoices: 'invoices', deliverables: 'deliverables',
        };
        const t = tabMap[d.tab || ''];
        if (t) setProfileTab(t);
        if (d.thread) setSelectedThreadId(d.thread);
        if (d.request || d.offer) setSelectedRfpRequestId(d.request || d.offer);
      } catch {
        /* ignore */
      }
    };
    apply(window.sessionStorage.getItem(PORTAL_DEEPLINK_KEY));
    window.sessionStorage.removeItem(PORTAL_DEEPLINK_KEY);
    const onEvt = (e: Event) => apply(JSON.stringify((e as CustomEvent).detail || {}));
    window.addEventListener('eemp:portal-deeplink', onEvt);
    return () => window.removeEventListener('eemp:portal-deeplink', onEvt);
  }, [clientUser]);
  const [rfpReplyDraft, setRfpReplyDraft] = useState<string>('');
  const [delivCommentById, setDelivCommentById] = useState<Record<string, string>>({});
  const [resetRequestedCode, setResetRequestedCode] = useState<string | null>(null);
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

  // Sync local form state when clientUser or activeTenant changes
  React.useEffect(() => {
    if (activeTenant?.slug) {
      setRegTenantSlug(activeTenant.slug);
      setLoginTenantSlug(activeTenant.slug);
    }
  }, [activeTenant?.slug]);

  React.useEffect(() => {
    setAuthTab(initialAuthTab);
  }, [initialAuthTab]);

  React.useEffect(() => {
    if (clientUser) {
      setEditFullName(clientUser.fullName);
      setEditFullNameAr(clientUser.fullNameAr || '');
      setEditJobTitle(clientUser.jobTitle);
      setEditCompany(clientUser.companyName);
      setEditPhone(clientUser.phone || '');
      setEditWhatsapp(clientUser.whatsapp);
      setEditCity(clientUser.city);
      setEditBio(clientUser.bio);
      setEditAvatar(clientUser.avatarDataUrl);
      setEditLang(clientUser.preferredLang);
      setEditCurrency(clientUser.preferredCurrency || 'USD');
      setEditNotifs(clientUser.notifications);
      setUpdateSecQuestion(clientUser.securityQuestion || SECURITY_QUESTIONS[0].en);
      if (clientToken) {
        const authHdrs = {
          Authorization: `Bearer ${clientToken}`,
          'X-Tenant-Slug': clientUser.tenantSlug,
          'X-Tenant-Auth-Slug': clientUser.tenantSlug,
          'X-Client-Email': clientUser.email,
        };
        fetch('/api/portal-auth/sessions', {
          headers: authHdrs,
        })
          .then((r) => (r.ok ? r.json() : null))
          .then((d) => {
            if (d && typeof d.activeCount === 'number') setActiveSessionsCount(d.activeCount);
            if (d && Array.isArray(d.sessions)) setActiveSessionsList(d.sessions);
          })
          .catch(() => {});

        fetch(`/api/tenants/${encodeURIComponent(clientUser.tenantSlug)}/client-payments`, {
          headers: authHdrs,
        })
          .then((r) => (r.ok ? r.json() : null))
          .then((d) => {
            if (d && Array.isArray(d.payments)) setOwnClientPayments(d.payments);
          })
          .catch(() => {});

        fetch(`/api/tenants/${encodeURIComponent(clientUser.tenantSlug)}/public-packages`)
          .then((r) => (r.ok ? r.json() : null))
          .then((d) => {
            if (d && Array.isArray(d.packages)) {
              setTenantPublicPackages(d.packages as TenantServicePackageItem[]);
            }
          })
          .catch(() => {});

        const normalizedRole = (clientUser.role || '').trim().toLowerCase();
        const isAgencyStaffRole = ['admin', 'tenant_admin', 'super_admin', 'owner', 'manager', 'staff'].includes(normalizedRole);
        const lookupQuery = clientUser.customerId || (!isAgencyStaffRole ? clientUser.email : '');
        if (lookupQuery) {
          fetch(
            `/api/direct/lookup?query=${encodeURIComponent(lookupQuery)}&tenantSlug=${encodeURIComponent(clientUser.tenantSlug)}`,
            { headers: authHdrs }
          )
            .then((r) => (r.ok ? r.json() : null))
            .then((d) => {
              if (d && d.found !== false && Array.isArray(d.requests)) {
                setOwnRfpRequests(d.requests);
                if (d.requests.length > 0) {
                  setSelectedRfpRequestId((prev) => prev || d.requests[0].requestId);
                }
              }
              const resolvedCid = (d && d.found !== false ? d?.customer?.customerId : '') || clientUser.customerId || '';
              if (resolvedCid) {
                fetch(
                  `/api/direct/chat?customerId=${encodeURIComponent(resolvedCid)}&tenantSlug=${encodeURIComponent(clientUser.tenantSlug)}`,
                  { headers: authHdrs }
                )
                  .then((r2) => (r2.ok ? r2.json() : null))
                  .then((d2) => {
                    if (d2 && Array.isArray(d2.messages)) setOwnRfpMessages(d2.messages);
                  })
                  .catch(() => {});
              }
            })
            .catch(() => {});
        }
      }
    }
  }, [clientUser, clientToken]);

  // Live <slug> availability check for agency registration
  React.useEffect(() => {
    const cleaned = agencySlug
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9_-]+/g, '-')
      .replace(/^-+|-+$/g, '');
    if (!cleaned || cleaned.length < 2) {
      setSlugCheckState({ checking: false, available: null });
      return;
    }
    let active = true;
    setSlugCheckState({ checking: true, available: null });
    const timer = window.setTimeout(() => {
      fetch(`/api/tenants/check-slug?slug=${encodeURIComponent(cleaned)}`)
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => {
          if (!active || !d) return;
          setSlugCheckState({
            checking: false,
            available: Boolean(d.available),
            reason: d.reason,
          });
        })
        .catch(() => {
          if (active) setSlugCheckState({ checking: false, available: null });
        });
    }, 300);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [agencySlug]);

  const portalQuoteCatalog = useMemo(
    () => resolveTenantQuoteCatalog(tenantPublicPackages),
    [tenantPublicPackages]
  );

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
    setBusy(true);
    try {
      const targetLoginSlug = isTenantScopedContext ? scopedSlug : loginTenantSlug;
      const res = await fetch('/api/portal-auth/login', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(targetLoginSlug ? { 'X-Tenant-Slug': targetLoginSlug } : {}),
        },
        body: JSON.stringify({
          email: normalizedEmail,
          password: loginPassword,
          tenantSlug: targetLoginSlug || undefined,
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

  const handleRegisterAgencySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setAuthInfo(null);
    const cleanedSlug = agencySlug
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9_-]+/g, '-')
      .replace(/^-+|-+$/g, '');
    if (!cleanedSlug || cleanedSlug.length < 2) {
      setAuthError(
        isAr
          ? 'يرجى إدخال معرّف منشأة (<slug>) صحيح باللغة الإنجليزية (حرفان على الأقل).'
          : 'Please enter a valid lowercase company slug (at least 2 characters).'
      );
      return;
    }
    if (agencyPassword !== agencyConfirmPassword) {
      setAuthError(
        isAr ? 'كلمتا المرور غير متطابقتين.' : 'Password and confirmation password do not match.'
      );
      return;
    }
    setBusy(true);
    try {
      const res = await fetch('/api/tenants/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          slug: cleanedSlug,
          nameEn: agencyNameEn.trim(),
          nameAr: agencyNameAr.trim() || agencyNameEn.trim(),
          sectorEn: agencySectorEn.trim() || 'Marketing & Growth Agency',
          sectorAr: 'شركة تسويق ونمو رقمي',
          url: agencyUrl.trim() || `https://${cleanedSlug}.marketing-ye.online/`,
          fullName: agencyAdminName.trim() || agencyNameEn.trim(),
          email: agencyEmail.trim().toLowerCase(),
          whatsapp: agencyWhatsapp.trim(),
          city: agencyCity.trim() || "Sana'a",
          password: agencyPassword,
          tier: agencyTier,
          billingCycle: agencyBillingCycle,
          preferredLang: uiLang,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || data.detail || 'Marketing company registration failed.');
      }
      setAgencyPassword('');
      setAgencyConfirmPassword('');
      if (onTenantRegistered && data.tenant) {
        onTenantRegistered(data.tenant, data.user, data.token);
      } else {
        onAuthSuccess(data.user, data.token, true);
      }
      onNotify(
        'success',
        isAr
          ? `تم إنشاء شركة التسويق (${cleanedSlug}) وتجهيز قاعدة البيانات المعزولة (${data.dbName || 'PostgreSQL'}) بنجاح.`
          : `Marketing company "${cleanedSlug}" provisioned with isolated database (${data.dbName || 'PostgreSQL'}).`
      );
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Unable to register marketing company.');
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
      const targetRegSlug = isTenantScopedContext ? scopedSlug : regTenantSlug;
      const res = await fetch('/api/portal-auth/register', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Tenant-Slug': targetRegSlug,
        },
        body: JSON.stringify({
          fullName: regFullName.trim(),
          jobTitle: regJobTitle.trim(),
          companyName: regCompany.trim(),
          email: regEmail.trim().toLowerCase(),
          whatsapp: regWhatsapp.trim(),
          city: regCity.trim(),
          tenantSlug: targetRegSlug,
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
      if (data.pendingApproval) {
        setAuthTab('login');
        setAuthInfo(
          data.message ||
            (isAr
              ? 'تم إنشاء حسابك وهو بانتظار موافقة مدير شركة التسويق.'
              : 'Account created and pending approval by the marketing company administrator.')
        );
        return;
      }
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
        headers: {
          'Content-Type': 'application/json',
          ...(isTenantScopedContext ? { 'X-Tenant-Slug': scopedSlug } : {}),
        },
        body: JSON.stringify({
          email: resetEmail.trim().toLowerCase(),
          tenantSlug: isTenantScopedContext ? scopedSlug : undefined,
        }),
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
        headers: {
          'Content-Type': 'application/json',
          ...(isTenantScopedContext ? { 'X-Tenant-Slug': scopedSlug } : {}),
        },
        body: JSON.stringify({
          email: resetEmail.trim().toLowerCase(),
          tenantSlug: isTenantScopedContext ? scopedSlug : undefined,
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

  const handleAdminAssistedReset = async () => {
    // Portal accounts reset via the security question above,
    // or a workspace admin / platform operator rotates the password (scripts/auth_bootstrap.py).
    setAuthError(null);
    setAuthInfo(
      isAr
        ? 'استخدم الاسترداد عبر سؤال الأمان أعلاه، أو اطلب من مدير الوكالة/المنصة إعادة تعيين كلمة المرور.'
        : 'Use the security-question reset above, or ask your agency/platform administrator to reset your password.'
    );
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
          ...(clientUser?.tenantSlug ? { 'X-Tenant-Slug': clientUser.tenantSlug } : {}),
        },
        body: JSON.stringify({
          fullName: editFullName.trim(),
          fullNameAr: editFullNameAr.trim(),
          jobTitle: editJobTitle.trim(),
          companyName: editCompany.trim(),
          phone: editPhone.trim(),
          whatsapp: editWhatsapp.trim(),
          city: editCity.trim(),
          bio: editBio.trim(),
          avatarDataUrl: editAvatar,
          preferredLang: editLang,
          preferredCurrency: editCurrency,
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
          headers: {
            Authorization: `Bearer ${clientToken}`,
            ...(clientUser?.tenantSlug ? { 'X-Tenant-Slug': clientUser.tenantSlug } : {}),
          },
        });
      } catch {
        // non-blocking
      }
    }
    onLogout();
  };

  const handleLogoutAllSessions = async () => {
    if (!clientToken) return;
    setBusy(true);
    try {
      await fetch('/api/portal-auth/logout-all', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${clientToken}`,
          ...(clientUser?.tenantSlug ? { 'X-Tenant-Slug': clientUser.tenantSlug } : {}),
        },
      });
      onNotify(
        'success',
        isAr ? 'تم إنهاء جميع الجلسات النشطة بنجاح.' : 'Signed out from all active sessions.'
      );
      onLogout();
    } finally {
      setBusy(false);
    }
  };

  const handleRequestSelfResetCode = async () => {
    if (!resetEmail.trim()) {
      setAuthError(isAr ? 'أدخل بريدك الإلكتروني أولاً.' : 'Please enter your email address first.');
      return;
    }
    setAuthError(null);
    setAuthInfo(null);
    setBusy(true);
    try {
      const res = await fetch('/api/portal-auth/request-reset-code', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(isTenantScopedContext ? { 'X-Tenant-Slug': scopedSlug } : {}),
        },
        body: JSON.stringify({
          email: resetEmail.trim(),
          tenantSlug: isTenantScopedContext ? scopedSlug : undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Unable to process reset request.');
      setResetRequestedCode(null);
      setResetRecoveryCode('');
      setResetHasAdminCode(true);
      setResetMethod('recovery_code');
      setResetStep('confirm');
      setAuthInfo(
        data.message ||
          (isAr
            ? 'إذا كان البريد مسجلاً، فقد تم تسجيل طلب إعادة التعيين لمدة 15 دقيقة. يرجى الحصول على الرمز عبر قناتك الموثّقة أو مسؤول مساحة العمل.'
            : 'If a portal account matches this email, a 15-minute password reset request has been registered. Obtain your reset code via your verified delivery channel or workspace administrator.')
      );
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Unable to generate reset code.');
    } finally {
      setBusy(false);
    }
  };

  // =========================================================================
  // AUTHENTICATED CLIENT USER PROFILE & SELF-SERVICE HUB
  // =========================================================================
  if (clientUser) {
    const linkedTenant =
      productions.find((p) => p.slug === clientUser.tenantSlug) || productions[0];
    const ownEmailLower = clientUser.email.trim().toLowerCase();
    const ownCustomerId = (clientUser.customerId || '').trim().toLowerCase();
    const ownClientIds = new Set(
      portalState.clients
        .filter((c) => {
          if ((c.tenantSlug || '').trim().toLowerCase() !== clientUser.tenantSlug.trim().toLowerCase()) {
            return false;
          }
          const cEmail = (c.email || '').trim().toLowerCase();
          const cId = (c.id || '').trim().toLowerCase();
          return cEmail === ownEmailLower || (Boolean(ownCustomerId) && cId === ownCustomerId);
        })
        .map((c) => c.id)
    );
    const scopedDeliverables = portalState.deliverables.filter((d) => {
      if (d.tenantSlug !== clientUser.tenantSlug) return false;
      if (!isPortalClientOnly) return true;
      return ownClientIds.has(d.clientId) || (Boolean(ownCustomerId) && d.clientId.toLowerCase() === ownCustomerId);
    });
    const scopedInvoices = portalState.invoices.filter((i) => {
      if (i.tenantSlug !== clientUser.tenantSlug) return false;
      if (!isPortalClientOnly) return true;
      return ownClientIds.has(i.clientId) || (Boolean(ownCustomerId) && i.clientId.toLowerCase() === ownCustomerId);
    });

    const postClientCommsEvent = async (event: string, refId: string, summary: string) => {
      if (!clientToken) return;
      await fetch('/api/comms/events', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${clientToken}`,
          'X-Tenant-Slug': clientUser.tenantSlug,
          'X-Tenant-Auth-Slug': clientUser.tenantSlug,
        },
        body: JSON.stringify({ tenantSlug: clientUser.tenantSlug, event, refId, summary }),
      }).catch(() => undefined);
    };

    const handleClientRfpStatus = async (reqId: string, nextStatus: 'accepted' | 'revision_requested') => {
      if (!clientToken) return;
      setBusy(true);
      try {
        const res = await fetch(`/api/direct/requests/${encodeURIComponent(reqId)}`, {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${clientToken}`,
            'X-Tenant-Slug': clientUser.tenantSlug,
            'X-Tenant-Auth-Slug': clientUser.tenantSlug,
          },
          body: JSON.stringify({ tenantSlug: clientUser.tenantSlug, status: nextStatus }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || data.detail || 'Update failed.');
        if (data.request) {
          setOwnRfpRequests((prev) =>
            prev.map((r) => (r.requestId === reqId ? { ...r, status: data.request.status } : r))
          );
        }
        onNotify(
          'success',
          nextStatus === 'accepted'
            ? isAr
              ? 'تم اعتماد العرض بنجاح.'
              : 'Proposal approved successfully.'
            : isAr
            ? 'تم إرسال طلب التعديل إلى الوكالة.'
            : 'Revision request sent to the agency.'
        );
      } catch (err) {
        onNotify('error', err instanceof Error ? err.message : 'Unable to update request.');
      } finally {
        setBusy(false);
      }
    };

    const handleSendOwnRfpMessage = async (e: React.FormEvent) => {
      e.preventDefault();
      if (!clientToken || !rfpReplyDraft.trim()) return;
      const cid = clientUser.customerId || ownRfpRequests[0]?.customerId || '';
      if (!cid) {
        onNotify(
          'error',
          isAr ? 'لا يوجد معرّف عميل مرتبط بالمحادثة بعد.' : 'No customer ID linked to this thread yet.'
        );
        return;
      }
      setBusy(true);
      try {
        const res = await fetch('/api/direct/chat', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${clientToken}`,
            'X-Tenant-Slug': clientUser.tenantSlug,
            'X-Tenant-Auth-Slug': clientUser.tenantSlug,
          },
          body: JSON.stringify({
            tenantSlug: clientUser.tenantSlug,
            customerId: cid,
            requestId: selectedRfpRequestId,
            body: rfpReplyDraft.trim(),
          }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || data.detail || 'Message send failed.');
        if (data.message) {
          setOwnRfpMessages((prev) => [...prev, data.message]);
        }
        setRfpReplyDraft('');
        onNotify('success', isAr ? 'تم إرسال رسالتك إلى فريق الوكالة.' : 'Message sent to your agency team.');
      } catch (err) {
        onNotify('error', err instanceof Error ? err.message : 'Failed to send message.');
      } finally {
        setBusy(false);
      }
    };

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
                  <span>{isAr ? 'بوابة العميل الذاتية المعزولة' : 'Isolated Client Self-Service Portal'}</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono-tabular uppercase text-teal-700 dark:text-teal-300 font-semibold">
                    {clientUser.tier}
                  </span>
                  {clientUser.customerId && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span dir="ltr" className="font-mono-tabular text-[11px] text-slate-500 dark:text-slate-400">
                        {clientUser.customerId}
                      </span>
                    </>
                  )}
                </div>
                <h1 dir="auto" className="text-xl font-bold tracking-tight text-slate-900 dark:text-slate-100 truncate">
                  {clientUser.fullName}
                </h1>
                <p dir="auto" className="text-xs text-slate-600 dark:text-slate-400 truncate">
                  {[clientUser.jobTitle, clientUser.companyName, clientUser.email].filter(Boolean).join(' · ')}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {clientToken && !isPortalClientOnly && (
                <NotificationBell
                  lang={isAr ? 'ar' : 'en'}
                  tenantSlug={clientUser.tenantSlug}
                  headers={{
                    Authorization: `Bearer ${clientToken}`,
                    'X-Tenant-Auth-Slug': clientUser.tenantSlug,
                  }}
                  onOpenNotification={(n) => {
                    const sp = (() => {
                      try {
                        return new URL(n.deepLink).searchParams;
                      } catch {
                        return new URLSearchParams();
                      }
                    })();
                    window.dispatchEvent(
                      new CustomEvent('eemp:portal-deeplink', {
                        detail: {
                          tab: sp.get('tab') || (n.refType === 'invoice' ? 'invoices' : n.refType === 'deliverable' ? 'deliverables' : 'rfp'),
                          thread: n.threadId || sp.get('thread') || '',
                          request: sp.get('request') || (n.refType === 'rfp' ? n.refId : ''),
                        },
                      })
                    );
                  }}
                />
              )}
              {!isPortalClientOnly && onOpenProposalsHub && (
                <button
                  type="button"
                  onClick={onOpenProposalsHub}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-teal-800 dark:text-teal-200 bg-teal-50 dark:bg-teal-950/60 border border-teal-200 dark:border-teal-800 hover:bg-teal-100 dark:hover:bg-teal-900/60 rounded-lg transition-colors whitespace-nowrap"
                >
                  <FileSignature className="w-3.5 h-3.5" />
                  <span>{isAr ? 'العروض ومحادثة RFP والعقود' : 'Proposals, RFP Chat & E-Sign'}</span>
                </button>
              )}
              {!isPortalClientOnly && (
                <button
                  type="button"
                  onClick={onOpenSalesPortal}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg transition-colors whitespace-nowrap"
                >
                  <Briefcase className="w-3.5 h-3.5" />
                  <span>{isAr ? 'فتح بوابة المخرجات والفواتير' : 'Open Client Deliverables'}</span>
                </button>
              )}
              {isPortalClientOnly && onOpenClientPaymentModal && (
                <button
                  type="button"
                  onClick={onOpenClientPaymentModal}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg transition-colors whitespace-nowrap"
                >
                  <Receipt className="w-3.5 h-3.5" />
                  <span>{isAr ? 'دفع فاتورة / رفع إيصال' : 'Pay Invoice / Upload Receipt'}</span>
                </button>
              )}
              <button
                type="button"
                onClick={handleLogoutClick}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg transition-colors whitespace-nowrap"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>{isAr ? 'تسجيل الخروج' : 'Sign Out'}</span>
              </button>
              <button
                type="button"
                onClick={() => void handleLogoutAllSessions()}
                disabled={busy}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 hover:bg-rose-100 rounded-lg transition-colors whitespace-nowrap"
                title={isAr ? `الجلسات النشطة: ${activeSessionsCount}` : `Active sessions: ${activeSessionsCount}`}
              >
                <span>
                  {isAr
                    ? `إنهاء كل الجلسات (${activeSessionsCount})`
                    : `Sign Out All (${activeSessionsCount})`}
                </span>
              </button>
            </div>
          </div>

          {/* Profile Sub-Tabs */}
          <div className="flex flex-wrap items-center gap-1.5 pt-5 mt-5 border-t border-slate-100 dark:border-slate-800">
            {(isPortalClientOnly
              ? ([
                  { id: 'profile', icon: User, en: 'Profile & Company', ar: 'الملف والشركة' },
                  {
                    id: 'security',
                    icon: KeyRound,
                    en: 'Password & Sessions',
                    ar: 'كلمة المرور والجلسات',
                  },
                  {
                    id: 'deliverables',
                    icon: FileCheck2,
                    en: `My Deliverables (${scopedDeliverables.length})`,
                    ar: `مخرجاتي (${scopedDeliverables.length})`,
                  },
                  {
                    id: 'invoices',
                    icon: Receipt,
                    en: `Invoices & Receipts (${scopedInvoices.length + ownClientPayments.length})`,
                    ar: `الفواتير والإيصالات (${scopedInvoices.length + ownClientPayments.length})`,
                  },
                  {
                    id: 'rfp',
                    icon: MessageSquare,
                    en: `RFP & Contracts (${ownRfpRequests.length})`,
                    ar: `طلبات العروض والعقود (${ownRfpRequests.length})`,
                  },
                ] as const)
              : ([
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
                ] as const)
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
                    {isAr ? 'الاسم الكامل (إنجليزي)' : 'Full Name (EN)'}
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
                    {isAr ? 'الاسم الكامل (عربي)' : 'Full Name (Arabic)'}
                  </label>
                  <input
                    type="text"
                    dir="rtl"
                    value={editFullNameAr}
                    onChange={(e) => setEditFullNameAr(e.target.value)}
                    placeholder="الاسم بالعربية"
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-slate-500 mb-1">
                    {isAr ? 'رقم الهاتف' : 'Phone Number'}
                  </label>
                  <input
                    type="text"
                    value={editPhone}
                    onChange={(e) => setEditPhone(e.target.value)}
                    placeholder="+967 / +966..."
                    className="w-full px-3 py-2 font-mono-tabular bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-slate-500 mb-1">
                    {isAr ? 'العملة المفضلة' : 'Preferred Currency'}
                  </label>
                  <select
                    value={editCurrency}
                    onChange={(e) => setEditCurrency(e.target.value as 'USD' | 'SAR' | 'AED' | 'YER')}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                  >
                    <option value="USD">USD ($)</option>
                    <option value="SAR">SAR (ريال سعودي)</option>
                    <option value="AED">AED (درهم إماراتي)</option>
                    <option value="YER">YER (ريال يمني)</option>
                  </select>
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

            {/* Active Sessions Panel */}
            <div className="lg:col-span-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {isAr ? `الجلسات النشطة (${activeSessionsCount})` : `Active Sessions (${activeSessionsCount})`}
                </h3>
                <button
                  type="button"
                  onClick={() => void handleLogoutAllSessions()}
                  disabled={busy}
                  className="px-3 py-1.5 text-xs font-semibold text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 rounded-lg hover:bg-rose-100"
                >
                  {isAr ? 'إنهاء جميع الجلسات' : 'Revoke All Sessions'}
                </button>
              </div>
              {activeSessionsList.length === 0 ? (
                <p className="text-xs text-slate-500">
                  {isAr ? 'الجلسة الحالية نشطة ومشفرة.' : 'Current encrypted session is active.'}
                </p>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                  {activeSessionsList.map((s) => (
                    <div
                      key={s.id}
                      className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 text-xs"
                    >
                      <div className="min-w-0">
                        <div className="font-mono-tabular font-semibold text-slate-900 dark:text-slate-100">
                          {s.id} {s.isCurrent ? (isAr ? '· الحالية' : '· Current') : ''}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {s.createdAt ? new Date(s.createdAt).toLocaleString() : ''}
                        </div>
                      </div>
                      <span className="text-[10px] font-mono-tabular uppercase px-2 py-0.5 rounded bg-teal-50 dark:bg-teal-950/60 text-teal-700 dark:text-teal-300">
                        {s.tenantSlug}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* CLIENT SELF-SERVICE DELIVERABLES TAB */}
        {profileTab === 'deliverables' && isPortalClientOnly && (
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {isAr ? 'مخرجاتي والاعتمادات' : 'My Deliverables & Approvals'}
              </h2>
              <span className="text-xs font-mono-tabular text-slate-500">
                {scopedDeliverables.length}
              </span>
            </div>
            {scopedDeliverables.length === 0 ? (
              <p className="text-xs text-slate-500">
                {isAr
                  ? 'لا توجد مخرجات مسجلة لحسابك حالياً. عند نشر أي خطة أو تصميم لحسابك سيظهر هنا للاعتماد.'
                  : 'No deliverables are assigned to your account yet. Deliverables published for your account will appear here for approval.'}
              </p>
            ) : (
              <div className="space-y-3">
                {scopedDeliverables.map((d) => (
                  <div
                    key={d.id}
                    className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 space-y-3"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div dir="auto" className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                          {isAr ? d.titleAr : d.titleEn}
                        </div>
                        <p dir="auto" className="text-xs text-slate-500 mt-0.5">
                          {d.summary}
                        </p>
                      </div>
                      <span className="text-[11px] font-mono-tabular uppercase px-2.5 py-1 rounded-full bg-teal-50 dark:bg-teal-950/60 text-teal-700 dark:text-teal-300 font-semibold shrink-0">
                        {d.status.replace('_', ' ')}
                      </span>
                    </div>
                    {onUpdateDeliverableStatus && (
                      <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                        <input
                          type="text"
                          dir="auto"
                          value={delivCommentById[d.id] ?? d.clientComment ?? ''}
                          onChange={(e) =>
                            setDelivCommentById((prev) => ({ ...prev, [d.id]: e.target.value }))
                          }
                          placeholder={isAr ? 'ملاحظات الاعتماد أو التعديل...' : 'Approval or revision note...'}
                          className="flex-1 min-w-[200px] px-3 py-1.5 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            { onUpdateDeliverableStatus(d.id, 'approved', delivCommentById[d.id] || ''); void postClientCommsEvent('deliverable.approved', d.id, d.titleEn); }
                          }
                          className="px-3 py-1.5 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg"
                        >
                          {isAr ? 'اعتماد المخرج' : 'Approve'}
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            { onUpdateDeliverableStatus(d.id, 'changes_requested', delivCommentById[d.id] || ''); void postClientCommsEvent('deliverable.rejected', d.id, d.titleEn); }
                          }
                          className="px-3 py-1.5 text-xs font-semibold text-amber-800 dark:text-amber-200 bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800 rounded-lg"
                        >
                          {isAr ? 'طلب تعديل' : 'Request Revision'}
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {profileTab === 'deliverables' && isPortalClientOnly && clientToken && (
          <ApprovedStudioDeliverables tenantSlug={clientUser.tenantSlug} token={clientToken} isAr={isAr} />
        )}

        {/* CLIENT SELF-SERVICE INVOICES & RECEIPTS TAB */}
        {profileTab === 'invoices' && isPortalClientOnly && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {isAr ? 'فواتيري' : 'My Invoices'}
                </h2>
                {onOpenClientPaymentModal && (
                  <button
                    type="button"
                    onClick={onOpenClientPaymentModal}
                    className="px-3 py-1.5 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg"
                  >
                    {isAr ? 'سداد / رفع إيصال' : 'Pay / Upload Receipt'}
                  </button>
                )}
              </div>
              {scopedInvoices.length === 0 ? (
                <p className="text-xs text-slate-500">
                  {isAr ? 'لا توجد فواتير مسجلة لحسابك بعد.' : 'No invoices issued for your account yet.'}
                </p>
              ) : (
                <div className="space-y-2.5">
                  {scopedInvoices.map((inv) => (
                    <div
                      key={inv.id}
                      className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3 text-xs"
                    >
                      <div>
                        <div dir="auto" className="font-semibold text-slate-900 dark:text-slate-100">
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

            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {isAr ? 'إيصالات الدفع المرسلة' : 'My Payment Receipts'}
                </h2>
                <Receipt className="w-4 h-4 text-slate-400" />
              </div>
              {ownClientPayments.length === 0 ? (
                <p className="text-xs text-slate-500">
                  {isAr ? 'لم يتم رفع أي إيصالات دفع بعد.' : 'No payment receipts submitted yet.'}
                </p>
              ) : (
                <div className="space-y-2.5">
                  {ownClientPayments.map((p) => (
                    <div
                      key={p.id}
                      className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3 text-xs"
                    >
                      <div className="min-w-0">
                        <div className="font-mono-tabular font-semibold text-slate-900 dark:text-slate-100">
                          {p.paymentCode} · {p.invoiceRef}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {p.paymentMethod} {p.referenceCode ? `· Ref: ${p.referenceCode}` : ''}
                        </div>
                      </div>
                      <div className="text-end font-mono-tabular shrink-0">
                        <div className="font-bold text-slate-900 dark:text-slate-100">
                          ${p.amountUsd.toLocaleString()}
                        </div>
                        <div className="text-[11px] uppercase text-teal-700 dark:text-teal-300">
                          {p.status.replace('_', ' ')}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* CLIENT SELF-SERVICE RFP & CONTRACT THREADS TAB */}
        {profileTab === 'rfp' && isPortalClientOnly && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {isAr ? 'طلبات العروض والعقود الخاصة بي' : 'My RFP Requests & Proposals'}
                </h2>
                <span className="text-xs font-mono-tabular text-slate-500">{ownRfpRequests.length}</span>
              </div>
              {ownRfpRequests.length === 0 ? (
                <p className="text-xs text-slate-500">
                  {isAr
                    ? 'لا توجد طلبات عروض أو عقود مسجلة لحسابك حتى الآن.'
                    : 'No RFP requests or contracts are linked to your account yet.'}
                </p>
              ) : (
                <div className="space-y-3">
                  {ownRfpRequests.map((req) => {
                    const reqCur: QuoteCurrency =
                      req.currency === 'SAR' || req.currency === 'AED' || req.currency === 'YER'
                        ? req.currency
                        : 'USD';
                    const reqServices = Array.isArray(req.selectedServices) ? req.selectedServices : [];
                    const reqBreakdown =
                      reqServices.length > 0
                        ? calculateQuoteBreakdown(reqServices, portalQuoteCatalog, reqCur)
                        : null;
                    const exportRecord: DirectPriceRequestRecord = {
                      id: req.id,
                      requestId: req.requestId,
                      customerId: req.customerId || clientUser.customerId || '',
                      tenantSlug: clientUser.tenantSlug,
                      operationId: '',
                      proposalId: '',
                      projectTitle: req.projectTitle,
                      serviceCategories: reqServices,
                      selectedServices: reqServices,
                      estimatedUsd: req.estimatedUsd,
                      quoteBreakdown: reqBreakdown || undefined,
                      requirementsBrief: req.requirementsBrief,
                      targetAudience: '',
                      budgetRange: req.budgetRange,
                      currency: reqCur,
                      deadlineDate: '',
                      status: (req.status as DirectPriceRequestRecord['status']) || 'submitted',
                      proposalTitleEn: req.projectTitle,
                      proposalTitleAr: req.projectTitle,
                      proposalSummaryEn: req.requirementsBrief,
                      proposalSummaryAr: req.requirementsBrief,
                      proposalLineItems: [],
                      proposalDeliverables: [],
                      proposalSubtotal: reqBreakdown?.subtotalBeforeDiscountUsd || req.estimatedUsd || 0,
                      proposalDiscount: reqBreakdown?.bundleDiscountUsd || 0,
                      proposalTax: 0,
                      proposalTotal: reqBreakdown?.firstMonthTotalUsd || req.estimatedUsd || 0,
                      proposalValidUntil: '30 Days',
                      proposalSubmittedAt: null,
                      customerDecisionNotes: '',
                      createdAt: req.createdAt,
                      updatedAt: req.createdAt,
                    };

                    return (
                    <div
                      key={req.requestId}
                      onClick={() => {
                        setSelectedThreadId('');
                        setSelectedRfpRequestId(req.requestId);
                      }}
                      className={`p-3.5 rounded-xl border cursor-pointer space-y-2.5 transition-colors ${
                        selectedRfpRequestId === req.requestId
                          ? 'border-teal-600 bg-teal-50/40 dark:bg-teal-950/30'
                          : 'border-slate-200 dark:border-slate-800'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono-tabular text-[11px] text-teal-700 dark:text-teal-300 font-semibold">
                          {req.requestId}
                        </span>
                        <span className="text-[11px] font-mono-tabular uppercase text-slate-500">
                          {req.status}
                        </span>
                      </div>
                      <div dir="auto" className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                        {req.projectTitle}
                      </div>

                      {reqBreakdown && (
                        <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-800/70 border border-slate-200/80 dark:border-slate-700/80 space-y-2">
                          <div className="grid grid-cols-3 gap-1.5 text-[10px]">
                            <div className="p-1.5 rounded bg-white dark:bg-slate-900 border border-slate-200/70 dark:border-slate-700/70">
                              <div className="text-slate-500 dark:text-slate-400">
                                {isAr ? 'لمرة واحدة' : 'One-Time'}
                              </div>
                              <div className="font-mono-tabular font-bold text-slate-900 dark:text-slate-100">
                                {formatQuoteMoney(reqBreakdown.oneTimeSubtotalUsd, reqCur)}
                              </div>
                            </div>
                            <div className="p-1.5 rounded bg-white dark:bg-slate-900 border border-slate-200/70 dark:border-slate-700/70">
                              <div className="text-slate-500 dark:text-slate-400">
                                {isAr ? 'شهرياً' : 'Monthly'}
                              </div>
                              <div className="font-mono-tabular font-bold text-teal-700 dark:text-teal-300">
                                {formatQuoteMoney(reqBreakdown.monthlyTotalUsd, reqCur)}
                                {isAr ? '/ش' : '/mo'}
                              </div>
                            </div>
                            <div className="p-1.5 rounded bg-white dark:bg-slate-900 border border-slate-200/70 dark:border-slate-700/70">
                              <div className="text-slate-500 dark:text-slate-400">
                                {isAr ? 'الشهر الأول' : 'Month 1'}
                              </div>
                              <div className="font-mono-tabular font-bold text-slate-900 dark:text-slate-100">
                                {formatQuoteMoney(reqBreakdown.firstMonthTotalUsd, reqCur)}
                              </div>
                            </div>
                          </div>

                          <div className="space-y-1">
                            {reqBreakdown.items.map((it) => (
                              <div
                                key={it.id}
                                className="flex items-center justify-between gap-2 text-[11px] text-slate-700 dark:text-slate-300"
                              >
                                <span className="truncate flex items-center gap-1.5">
                                  <span className="truncate">{isAr ? it.ar : it.en}</span>
                                  <span
                                    className={`px-1 py-0.5 rounded text-[9px] font-semibold shrink-0 ${
                                      it.billingType === 'one_time'
                                        ? 'bg-amber-100 dark:bg-amber-950/70 text-amber-800 dark:text-amber-300'
                                        : 'bg-teal-100 dark:bg-teal-950/70 text-teal-800 dark:text-teal-300'
                                    }`}
                                  >
                                    {it.billingType === 'one_time'
                                      ? isAr
                                        ? 'لمرة واحدة'
                                        : 'One-time'
                                      : isAr
                                      ? 'شهرياً'
                                      : 'Monthly'}
                                  </span>
                                </span>
                                <span className="font-mono-tabular font-semibold shrink-0">
                                  {it.includedIn360
                                    ? isAr
                                      ? 'مشمول 360° (0$)'
                                      : 'Incl. 360° ($0)'
                                    : `${formatQuoteMoney(it.effectiveUsd, reqCur)}${it.billingType === 'monthly' ? (isAr ? '/ش' : '/mo') : ''}`}
                                </span>
                              </div>
                            ))}
                            {reqBreakdown.bundle360Active && reqBreakdown.bundleDiscountUsd > 0 && (
                              <div className="flex items-center justify-between gap-2 text-[10px] font-semibold text-emerald-700 dark:text-emerald-400 pt-1 border-t border-slate-200/70 dark:border-slate-700/70">
                                <span>
                                  {isAr
                                    ? `خصم باقة 360° (${reqBreakdown.bundleDiscountPercent}%)`
                                    : `360° Bundle Discount (${reqBreakdown.bundleDiscountPercent}%)`}
                                </span>
                                <span className="font-mono-tabular">
                                  -{formatQuoteMoney(reqBreakdown.bundleDiscountUsd, reqCur)}
                                  {isAr ? '/ش' : '/mo'}
                                </span>
                              </div>
                            )}
                          </div>
                        </div>
                      )}

                      {req.requirementsBrief && (
                        <p dir="auto" className="text-[11px] text-slate-500 line-clamp-2">
                          {req.requirementsBrief}
                        </p>
                      )}
                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={(e) => {
                            e.stopPropagation();
                            void handleClientRfpStatus(req.requestId, 'accepted');
                          }}
                          className="px-2.5 py-1 text-[11px] font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg"
                        >
                          {isAr ? 'اعتماد العرض' : 'Approve Proposal'}
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={(e) => {
                            e.stopPropagation();
                            void handleClientRfpStatus(req.requestId, 'revision_requested');
                          }}
                          className="px-2.5 py-1 text-[11px] font-semibold text-amber-800 dark:text-amber-200 bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800 rounded-lg"
                        >
                          {isAr ? 'طلب تعديل' : 'Request Revision'}
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            exportDirectProposalPdf(exportRecord);
                          }}
                          className="px-2 py-1 text-[11px] font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg"
                        >
                          PDF
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            exportDirectProposalExcel(exportRecord);
                          }}
                          className="px-2 py-1 text-[11px] font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg"
                        >
                          Excel
                        </button>
                        <span onClick={(e) => e.stopPropagation()}>
                          <ShareMenu
                            lang={isAr ? 'ar' : 'en'}
                            tenantSlug={clientUser.tenantSlug}
                            headers={{ Authorization: `Bearer ${clientToken}`, 'X-Tenant-Auth-Slug': clientUser.tenantSlug }}
                            refType="offer"
                            refId={req.requestId}
                            threadId={req.requestId}
                            customerId={clientUser.customerId || req.customerId || ''}
                            onNotify={onNotify}
                            compact
                          />
                        </span>
                      </div>
                    </div>
                  );
                  })}
                </div>
              )}
            </div>

            <div className="lg:col-span-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 flex flex-col justify-between space-y-4">
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {isAr ? 'محادثة RFP والعقود' : 'RFP & Contract Thread'}
                  </h2>
                  {selectedRfpRequestId && (
                    <span className="font-mono-tabular text-[11px] text-slate-500">
                      {selectedRfpRequestId}
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-2 flex-wrap">
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedThreadId('');
                      setSelectedRfpRequestId('');
                    }}
                    className={`px-2.5 py-1 text-[11px] rounded-full border ${!selectedRfpRequestId && !selectedThreadId ? 'bg-teal-700 text-white border-teal-700' : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'}`}
                  >
                    {isAr ? 'استفسار عام' : 'General inquiry'}
                  </button>
                  {rfpUnread > 0 && (
                    <span className="min-w-[18px] h-[18px] px-1 rounded-full bg-rose-600 text-white text-[10px] font-bold inline-flex items-center justify-center">
                      {rfpUnread}
                    </span>
                  )}
                </div>
              </div>
              <CommsChatPanel
                lang={isAr ? 'ar' : 'en'}
                viewer="client"
                tenantSlug={clientUser.tenantSlug}
                headers={{
                  Authorization: `Bearer ${clientToken}`,
                  'X-Tenant-Auth-Slug': clientUser.tenantSlug,
                }}
                customerId={clientUser.customerId || ownRfpRequests[0]?.customerId || ''}
                threadId={selectedThreadId || selectedRfpRequestId}
                requestId={selectedRfpRequestId}
                contactName={clientUser.fullName}
                onNotify={onNotify}
                onUnreadChange={setRfpUnread}
              />
            </div>
          </div>
        )}

        {/* TENANT WORKSPACE SNAPSHOT TAB (Agency Staff only) */}
        {profileTab === 'workspace' && !isPortalClientOnly && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {isAr ? 'المخرجات والاعتمادات المرتبطة بمنصتك' : 'Deliverables & Approvals'}
                </h2>
                <span className="text-xs font-mono-tabular text-slate-500">
                  {scopedDeliverables.length}
                </span>
              </div>
              {scopedDeliverables.length === 0 ? (
                <p className="text-xs text-slate-500">
                  {isAr
                    ? 'لا توجد مخرجات بانتظار الاعتماد حالياً. افتح بوابة المبيعات والعملاء للاطلاع الكامل.'
                    : 'No pending deliverables yet. Open the full Sales & Client Portal to inspect all assets.'}
                </p>
              ) : (
                <div className="space-y-2.5">
                  {scopedDeliverables.map((d) => (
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
              {scopedInvoices.length === 0 ? (
                <p className="text-xs text-slate-500">
                  {isAr ? 'لا توجد فواتير مسجلة لهذه المنشأة بعد.' : 'No invoices issued for this workspace yet.'}
                </p>
              ) : (
                <div className="space-y-2.5">
                  {scopedInvoices.map((inv) => (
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

        {!isPortalClientOnly && locations.length > 0 && (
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
                {isTenantScopedContext && activeTenant?.slug && activeTenant.slug !== 'eemp'
                  ? isAr
                    ? `بوابة عملاء ${brandSettings.brandNameAr}`
                    : `${brandSettings.brandNameEn} Client Portal`
                  : isAr
                  ? 'بوابة عملاء منصة التسويق المتكاملة'
                  : 'Client Portal Access & Self-Service'}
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

            {(brandSettings.supportEmail || brandSettings.salesWhatsapp) && (
              <div className="pt-4 border-t border-slate-100 dark:border-slate-800 text-xs text-slate-500 flex flex-wrap items-center justify-between gap-2">
                {brandSettings.supportEmail && <span>{brandSettings.supportEmail}</span>}
                {brandSettings.salesWhatsapp && (
                  <span className="font-mono-tabular">{brandSettings.salesWhatsapp}</span>
                )}
              </div>
            )}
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
                          ? `الحساب (${authGateNotice.unauthorizedEmail}) غير مرتبط بمساحة عمل منشأة. سجّل الخروج ثم ادخل بحساب مصرح به.`
                          : `The signed-in account (${authGateNotice.unauthorizedEmail}) is not assigned to an organization workspace. Sign out and sign in with an authorized account.`}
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
                        : 'Authentication Required for Internal Control Panels & Organization Workspaces'}
                    </p>
                    <p className="mt-0.5 opacity-90">
                      {authGateNotice.requestedTenantName
                        ? isAr
                          ? `مساحة عمل «${authGateNotice.requestedTenantName}» محمية. يرجى تسجيل الدخول بحساب المنشأة أو الحساب المصرح به للمتابعة.`
                          : `The workspace for "${authGateNotice.requestedTenantName}" is protected. Please sign in with your authorized tenant or agency account to continue.`
                        : isAr
                        ? 'يرجى تسجيل الدخول بحساب المنشأة أو الحساب المصرح به للمتابعة.'
                        : 'Please sign in with your authorized tenant or agency account to continue.'}
                    </p>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Mode Tabs */}
          {isTenantScopedContext && activeTenant && (
            <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 rounded-xl bg-teal-50 dark:bg-teal-950/40 border border-teal-200 dark:border-teal-800 text-xs">
              <div className="flex items-center gap-2">
                <Building2 className="w-4 h-4 text-teal-700 dark:text-teal-400 shrink-0" />
                <span className="font-semibold text-teal-900 dark:text-teal-100">
                  {isAr
                    ? `بوابة عملاء معزولة لـ: ${activeTenant.nameAr} (${activeTenant.slug})`
                    : `Isolated Client Portal: ${activeTenant.nameEn} (${activeTenant.slug})`}
                </span>
              </div>
              <span dir="ltr" className="inline-flex items-center gap-1 font-mono-tabular text-[11px] text-teal-700 dark:text-teal-300">
                <Database className="w-3 h-3" />
                {`eemp_tenant_${activeTenant.slug.replace(/[^a-z0-9]+/gi, '_')}`}
              </span>
            </div>
          )}

          <div
            className={`grid ${
              isTenantSubdomainHost ? 'grid-cols-3' : 'grid-cols-2 sm:grid-cols-4'
            } gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-xl text-xs font-medium`}
          >
            {(
              [
                { id: 'login', icon: LogIn, en: 'Login', ar: 'تسجيل الدخول' },
                { id: 'register', icon: UserPlus, en: 'Customer Signup', ar: 'حساب عميل' },
                ...(!isTenantSubdomainHost
                  ? [{ id: 'register_tenant' as const, icon: Building2, en: 'Register a company', ar: 'تسجيل شركة' }]
                  : []),
                { id: 'reset', icon: KeyRound, en: 'Reset PW', ar: 'استعادة' },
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
                {!isTenantScopedContext && (
                  <div>
                    <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                      {isAr ? 'شركة التسويق / المنشأة (<slug>)' : 'Marketing Company / Workspace (<slug>)'}
                    </label>
                    <select
                      value={loginTenantSlug}
                      onChange={(e) => setLoginTenantSlug(e.target.value)}
                      className="w-full px-3.5 py-2.5 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                    >
                      {productions.map((p) => (
                        <option key={p.slug} value={p.slug}>
                          {isAr ? `${p.nameAr} (${p.slug})` : `${p.nameEn} (${p.slug})`}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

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

              <button
                type="submit"
                disabled={busy || authLoading}
                className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 text-sm font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg transition-colors disabled:opacity-60"
              >
                <LogIn className="w-4 h-4" />
                <span>{busy ? (isAr ? 'جاري الدخول...' : 'Signing in...') : isAr ? 'تسجيل الدخول' : 'Sign In'}</span>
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
                    {isAr ? 'المنصة / المنشأة المرتبطة' : 'Marketing Company / Workspace (<slug>)'}
                  </label>
                  <select
                    value={isTenantScopedContext ? scopedSlug : regTenantSlug}
                    onChange={(e) => setRegTenantSlug(e.target.value)}
                    disabled={isTenantScopedContext}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg disabled:opacity-75"
                  >
                    {productions.map((p) => (
                      <option key={p.slug} value={p.slug}>
                        {isAr ? `${p.nameAr} (${p.slug})` : `${p.nameEn} (${p.slug})`}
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
                className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 text-sm font-semibold btn-brand-primary rounded-lg transition-colors disabled:opacity-60"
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

          {/* MARKETING COMPANY (<slug>) SELF-REGISTRATION FORM (EEMP Root Hosts Only) */}
          {authTab === 'register_tenant' && !isTenantSubdomainHost && (
            <form onSubmit={handleRegisterAgencySubmit} className="space-y-4">
              <div className="space-y-1">
                <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
                  {isAr
                    ? 'تسجيل شركة تسويق جديدة (<slug>)'
                    : 'Register Your Marketing Company (<slug>)'}
                </h2>
                <p className="text-xs text-slate-500">
                  {isAr
                    ? 'أنشئ مساحة عمل مستقلة لوكالتك مع نطاق فرعي مسبق (<slug>.marketing-ye.online) أو نطاقك المخصص المباشر وقاعدة بيانات PostgreSQL وبوابة عملاء (/client/portal).'
                    : 'Launch an isolated marketing agency workspace with prefix subdomain (<slug>.marketing-ye.online) or direct custom domain, dedicated PostgreSQL database, and isolated client portal (/client/portal).'}
                </p>
              </div>

              {agencySlug.trim() && (
                <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-[11px] font-mono-tabular space-y-1 text-slate-600 dark:text-slate-300">
                  <div>
                    <span className="text-slate-400">Agency Home URL: </span>
                    <span className="text-teal-700 dark:text-teal-400">
                      https://{agencySlug.trim().toLowerCase().replace(/[^a-z0-9_-]+/g, '-').replace(/^-+|-+$/g, '') || 'your-agency'}.marketing-ye.online/
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-400">Client Portal: </span>
                    <span>
                      https://{agencySlug.trim().toLowerCase().replace(/[^a-z0-9_-]+/g, '-').replace(/^-+|-+$/g, '') || 'your-agency'}.marketing-ye.online/client/portal
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-400">Isolated PostgreSQL DB: </span>
                    <span className="text-amber-600 dark:text-amber-400">
                      eemp_tenant_{(agencySlug.trim().toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '') || 'your_agency').slice(0, 48)}
                    </span>
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div>
                  <label className="block text-slate-600 dark:text-slate-300 mb-1">
                    {isAr ? 'معرّف الوكالة (<slug>) *' : 'Agency Slug (<slug>) *'}
                  </label>
                  <input
                    type="text"
                    required
                    dir="ltr"
                    value={agencySlug}
                    onChange={(e) => setAgencySlug(e.target.value.toLowerCase())}
                    placeholder="nova-marketing"
                    className="w-full px-3 py-2 font-mono-tabular bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                  />
                  {slugCheckState.checking && (
                    <p className="text-[11px] text-slate-400 mt-1">{isAr ? 'جاري فحص التوفر...' : 'Checking slug availability...'}</p>
                  )}
                  {!slugCheckState.checking && slugCheckState.available === true && (
                    <p className="text-[11px] text-emerald-600 dark:text-emerald-400 mt-1 font-medium">
                      {isAr ? '✓ المعرّف متاح وجاهز للتسجيل' : '✓ Slug is available'}
                    </p>
                  )}
                  {!slugCheckState.checking && slugCheckState.available === false && (
                    <p className="text-[11px] text-rose-600 dark:text-rose-400 mt-1 font-medium">
                      {slugCheckState.reason || (isAr ? 'المعرّف غير متاح أو محجوز' : 'Slug unavailable or reserved')}
                    </p>
                  )}
                </div>
                <div>
                  <label className="block text-slate-600 dark:text-slate-300 mb-1">
                    {isAr ? 'اسم شركة التسويق (إنجليزي) *' : 'Marketing Company Name (EN) *'}
                  </label>
                  <input
                    type="text"
                    required
                    value={agencyNameEn}
                    onChange={(e) => {
                      const val = e.target.value;
                      setAgencyNameEn(val);
                      if (!agencySlug) {
                        setAgencySlug(
                          val
                            .toLowerCase()
                            .replace(/[^a-z0-9]+/g, '-')
                            .replace(/^-+|-+$/g, '')
                            .slice(0, 40)
                        );
                      }
                    }}
                    placeholder="Nova Growth Marketing"
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-slate-600 dark:text-slate-300 mb-1">
                    {isAr ? 'اسم شركة التسويق (عربي)' : 'Company Name (AR)'}
                  </label>
                  <input
                    type="text"
                    value={agencyNameAr}
                    onChange={(e) => setAgencyNameAr(e.target.value)}
                    placeholder="نوفا للتسويق الرقمي"
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-slate-600 dark:text-slate-300 mb-1">
                    {isAr ? 'التخصص / القطاع' : 'Agency Sector / Specialty'}
                  </label>
                  <input
                    type="text"
                    value={agencySectorEn}
                    onChange={(e) => setAgencySectorEn(e.target.value)}
                    placeholder="Performance Marketing & Branding"
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-slate-600 dark:text-slate-300 mb-1">
                    {isAr ? 'اسم مدير الشركة *' : 'Agency Admin Full Name *'}
                  </label>
                  <input
                    type="text"
                    required
                    value={agencyAdminName}
                    onChange={(e) => setAgencyAdminName(e.target.value)}
                    placeholder={isAr ? 'أحمد المنصور' : 'Ahmed Al-Mansoor'}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-slate-600 dark:text-slate-300 mb-1">
                    {isAr ? 'البريد الإلكتروني للمدير *' : 'Admin Work Email *'}
                  </label>
                  <input
                    type="email"
                    required
                    value={agencyEmail}
                    onChange={(e) => setAgencyEmail(e.target.value)}
                    placeholder="founder@novamarketing.com"
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-slate-600 dark:text-slate-300 mb-1">
                    {isAr ? 'رقم واتساب الشركة' : 'Company WhatsApp'}
                  </label>
                  <input
                    type="text"
                    value={agencyWhatsapp}
                    onChange={(e) => setAgencyWhatsapp(e.target.value)}
                    placeholder="+967 / +966..."
                    className="w-full px-3 py-2 font-mono-tabular bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-slate-600 dark:text-slate-300 mb-1">
                    {isAr ? 'الموقع الإلكتروني (اختياري)' : 'Website URL (Optional)'}
                  </label>
                  <input
                    type="url"
                    dir="ltr"
                    value={agencyUrl}
                    onChange={(e) => setAgencyUrl(e.target.value)}
                    placeholder="https://your-agency.com"
                    className="w-full px-3 py-2 font-mono-tabular bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-slate-600 dark:text-slate-300 mb-1">
                    {isAr ? 'كلمة المرور * (8 أحرف + رقم)' : 'Admin Password * (8+ chars & number)'}
                  </label>
                  <input
                    type="password"
                    required
                    minLength={8}
                    value={agencyPassword}
                    onChange={(e) => setAgencyPassword(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-slate-600 dark:text-slate-300 mb-1">
                    {isAr ? 'تأكيد كلمة المرور *' : 'Confirm Password *'}
                  </label>
                  <input
                    type="password"
                    required
                    minLength={8}
                    value={agencyConfirmPassword}
                    onChange={(e) => setAgencyConfirmPassword(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-slate-600 dark:text-slate-300 mb-1">
                    {isAr ? 'الباقة (تشمل 30 يوماً تجريبياً للباقات المدفوعة)' : 'Subscription Tier (30-Day Trial on Paid Plans)'}
                  </label>
                  <select
                    value={agencyTier}
                    onChange={(e) => setAgencyTier(e.target.value as ClientAccountTier)}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                  >
                    <option value="free">{isAr ? 'مجاني ($0/شهرياً)' : 'Free Agency Sandbox ($0/mo)'}</option>
                    <option value="starter">{isAr ? 'الانطلاق ($79/شهرياً · تجربة 30 يوماً)' : 'Starter ($79/mo · 30-Day Free Trial)'}</option>
                    <option value="growth">{isAr ? 'النمو ($199/شهرياً · تجربة 30 يوماً)' : 'Growth ($199/mo · 30-Day Free Trial)'}</option>
                    <option value="enterprise">{isAr ? 'المؤسسات ($499/شهرياً · تجربة 30 يوماً)' : 'Enterprise ($499/mo · 30-Day Free Trial)'}</option>
                  </select>
                </div>
                <div>
                  <label className="block text-slate-600 dark:text-slate-300 mb-1">
                    {isAr ? 'دورة الفوترة' : 'Billing Cycle'}
                  </label>
                  <select
                    value={agencyBillingCycle}
                    onChange={(e) => setAgencyBillingCycle(e.target.value as 'monthly' | 'annual')}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                  >
                    <option value="monthly">{isAr ? 'شهري (Monthly)' : 'Monthly'}</option>
                    <option value="annual">{isAr ? 'سنوي (توفير 20%)' : 'Annual (Save 20%)'}</option>
                  </select>
                </div>
              </div>

              <button
                type="submit"
                disabled={busy || slugCheckState.available === false}
                className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 text-sm font-semibold text-stone-950 bg-amber-500 hover:bg-amber-400 rounded-lg transition-colors disabled:opacity-60"
              >
                <Building2 className="w-4 h-4" />
                <span>
                  {busy
                    ? isAr
                      ? 'جاري إنشاء المنشأة وقاعدة البيانات...'
                      : 'Provisioning Workspace & Isolated DB...'
                    : isAr
                    ? 'إنشاء شركة التسويق والدخول لمساحة العمل'
                    : 'Provision Marketing Company & Enter Workspace'}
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
                      onClick={() => void handleRequestSelfResetCode()}
                      disabled={busy}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2.5 text-xs font-semibold text-stone-950 bg-amber-500 hover:bg-amber-400 rounded-lg disabled:opacity-60"
                    >
                      <KeyRound className="w-3.5 h-3.5" />
                      <span>{isAr ? 'إنشاء رمز إعادة تعيين (15 دقيقة)' : 'Get 15-Min Reset Code'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleAdminAssistedReset}
                      disabled={busy}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg"
                    >
                      <Mail className="w-3.5 h-3.5" />
                      <span>{isAr ? 'طلب إعادة تعيين عبر المسؤول' : 'Ask an admin to reset'}</span>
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
