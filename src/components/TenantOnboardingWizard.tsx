import React, { useCallback, useEffect, useState } from 'react';
import {
  Building2,
  Check,
  CheckCircle2,
  Copy,
  Database,
  Globe,
  Loader2,
  Palette,
  Plus,
  Rocket,
  Server,
  ShieldCheck,
  Sparkles,
  Trash2,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import type { ProductionProfile } from '../types/marketing';
import type { UiLanguage } from '../i18n/uiStrings';
import type { WorkspaceViewId } from './WorkspaceLauncherNav';
import { TenantDatabaseManagerModal, type TenantDatabaseStatus } from './TenantDatabaseManagerModal';
import { buildWorkspaceUrls } from '../utils/authHeaders';

interface TenantOnboardingWizardProps {
  isOpen: boolean;
  tenant: ProductionProfile;
  authHeaders: Record<string, string>;
  uiLang: UiLanguage;
  onClose: () => void;
  onNavigateView: (view: WorkspaceViewId) => void;
  onNotify: (type: 'success' | 'error', text: string) => void;
  onTenantUpdated?: () => void;
}

type StepNum = 1 | 2 | 3 | 4 | 5 | 6;

const TENANT_ROLES = [
  { id: 'tenant_admin', en: 'Tenant Admin', ar: 'مدير الوكالة' },
  { id: 'strategist', en: 'Marketing Strategist', ar: 'استراتيجي تسويق' },
  { id: 'designer', en: 'Creative Designer', ar: 'مصمم إبداعي' },
  { id: 'sales_manager', en: 'Sales Manager', ar: 'مدير مبيعات' },
  { id: 'client_viewer', en: 'Client Viewer', ar: 'مشاهد عميل' },
] as const;

export const TenantOnboardingWizard: React.FC<TenantOnboardingWizardProps> = ({
  isOpen,
  tenant,
  authHeaders,
  uiLang,
  onClose,
  onNavigateView,
  onNotify,
  onTenantUpdated,
}) => {
  const isAr = uiLang === 'ar';
  const [step, setStep] = useState<StepNum>(1);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [dbModalOpen, setDbModalOpen] = useState(false);

  // Step 1: Brand state
  const [brandNameEn, setBrandNameEn] = useState(tenant.nameEn);
  const [brandNameAr, setBrandNameAr] = useState(tenant.nameAr);
  const [taglineEn, setTaglineEn] = useState(tenant.summaryEn || '');
  const [taglineAr, setTaglineAr] = useState(tenant.summaryAr || '');
  const [primaryColor, setPrimaryColor] = useState('#0f766e');
  const [accentColor, setAccentColor] = useState('#f59e0b');
  const [brandWhatsapp, setBrandWhatsapp] = useState('');
  const [brandEmail, setBrandEmail] = useState('');
  const [savingBrand, setSavingBrand] = useState(false);
  const [brandSaved, setBrandSaved] = useState(false);

  // Step 2: Domain & DNS
  const [customDomain, setCustomDomain] = useState(tenant.customDomain || '');
  const [dnsStatus, setDnsStatus] = useState<string>('verified');
  const [dnsNote, setDnsNote] = useState<string>('');
  const [verifyingDns, setVerifyingDns] = useState(false);

  // Step 3: DB Status
  const [dbStatus, setDbStatus] = useState<TenantDatabaseStatus | null>(null);
  const [loadingDb, setLoadingDb] = useState(false);

  // Step 4: Team Users
  const [teamUsers, setTeamUsers] = useState<Array<{ id: string; fullName: string; email: string; role?: string; status: string }>>([]);
  const [newMemberName, setNewMemberName] = useState('');
  const [newMemberEmail, setNewMemberEmail] = useState('');
  const [newMemberRole, setNewMemberRole] = useState('strategist');
  const [newMemberPassword, setNewMemberPassword] = useState('');
  const [addingMember, setAddingMember] = useState(false);

  // Step 5: Marketing Customers & Portal Onboarding Mode
  const [customers, setCustomers] = useState<Array<{ customerId: string; companyName: string; email: string; industry: string; websiteUrl: string }>>([]);
  const [portalOnboardingMode, setPortalOnboardingMode] = useState<'open' | 'pending_approval'>('open');
  const [savingOnboardingMode, setSavingOnboardingMode] = useState(false);
  const [custCompany, setCustCompany] = useState('');
  const [custContact, setCustContact] = useState('');
  const [custEmail, setCustEmail] = useState('');
  const [custWebsite, setCustWebsite] = useState('');
  const [custIndustry, setCustIndustry] = useState('');
  const [addingCust, setAddingCust] = useState(false);

  const loadWizardData = useCallback(async () => {
    if (!tenant?.slug) return;
    const hdrs = { ...authHeaders, 'X-Tenant-Slug': tenant.slug };
    setLoadingDb(true);
    try {
      const [brandRes, dbRes, usersRes, custRes, setRes] = await Promise.allSettled([
        fetch(`/api/tenants/${encodeURIComponent(tenant.slug)}/brand`),
        fetch(`/api/tenants/${encodeURIComponent(tenant.slug)}/database/status`, { headers: hdrs }),
        fetch(`/api/tenants/${encodeURIComponent(tenant.slug)}/users`, { headers: hdrs }),
        fetch(`/api/tenants/${encodeURIComponent(tenant.slug)}/customers`, { headers: hdrs }),
        fetch(`/api/tenants/${encodeURIComponent(tenant.slug)}/settings`, { headers: hdrs }),
      ]);
      if (brandRes.status === 'fulfilled' && brandRes.value.ok) {
        const b = await brandRes.value.json();
        if (b?.brand) {
          setBrandNameEn(b.brand.nameEn || tenant.nameEn);
          setBrandNameAr(b.brand.nameAr || tenant.nameAr);
          setTaglineEn(b.brand.taglineEn || tenant.summaryEn || '');
          setTaglineAr(b.brand.taglineAr || tenant.summaryAr || '');
          setPrimaryColor(b.brand.primaryColor || '#0f766e');
          setAccentColor(b.brand.accentColor || '#f59e0b');
          setBrandWhatsapp(b.brand.whatsapp || '');
          setBrandEmail(b.brand.email || '');
          if (b.brand.updatedAt) setBrandSaved(true);
        }
      }
      if (dbRes.status === 'fulfilled' && dbRes.value.ok) {
        const d = await dbRes.value.json();
        setDbStatus(d);
      }
      if (usersRes.status === 'fulfilled' && usersRes.value.ok) {
        const u = await usersRes.value.json();
        setTeamUsers(Array.isArray(u.users) ? u.users : []);
      }
      if (custRes.status === 'fulfilled' && custRes.value.ok) {
        const c = await custRes.value.json();
        setCustomers(Array.isArray(c.customers) ? c.customers : []);
      }
      if (setRes.status === 'fulfilled' && setRes.value.ok) {
        const s = await setRes.value.json();
        if (s?.portalOnboardingMode === 'pending_approval' || s?.portalOnboardingMode === 'open') {
          setPortalOnboardingMode(s.portalOnboardingMode);
        }
      }
    } finally {
      setLoadingDb(false);
    }
  }, [tenant, authHeaders]);

  useEffect(() => {
    if (isOpen) {
      setCustomDomain(tenant.customDomain || '');
      void loadWizardData();
    }
  }, [isOpen, tenant.customDomain, loadWizardData]);

  if (!isOpen) return null;

  const canonicalUrls = buildWorkspaceUrls({
    slug: tenant.slug,
    customDomain: customDomain || tenant.customDomain,
    subdomain: tenant.subdomain,
  });
  const homeUrl = canonicalUrls.homeUrl;
  const portalUrl = canonicalUrls.clientPortalUrl;
  const subdomainUrl = canonicalUrls.host;

  const completedSteps = [
    brandSaved || Boolean(brandNameEn.trim()),
    dnsStatus === 'verified' || Boolean(subdomainUrl),
    Boolean(dbStatus?.dbName),
    teamUsers.length > 0,
    customers.length > 0,
    brandSaved && customers.length > 0,
  ].filter(Boolean).length;
  const completionPct = Math.round((completedSteps / 6) * 100);

  const copyText = (key: string, val: string) => {
    navigator.clipboard?.writeText(val).catch(() => {});
    setCopiedKey(key);
    window.setTimeout(() => setCopiedKey(null), 1600);
  };

  const handleSaveBrand = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingBrand(true);
    try {
      const res = await fetch(`/api/tenants/${encodeURIComponent(tenant.slug)}/brand`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          ...authHeaders,
          'X-Tenant-Slug': tenant.slug,
        },
        body: JSON.stringify({
          nameEn: brandNameEn.trim(),
          nameAr: brandNameAr.trim() || brandNameEn.trim(),
          taglineEn: taglineEn.trim(),
          taglineAr: taglineAr.trim() || taglineEn.trim(),
          primaryColor,
          accentColor,
          whatsapp: brandWhatsapp.trim(),
          email: brandEmail.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || data.detail || 'Failed to save brand.');
      setBrandSaved(true);
      onTenantUpdated?.();
      onNotify('success', isAr ? 'تم حفظ هوية المنشأة المستقلة في قاعدة بياناتها المعزولة.' : 'Standalone tenant brand saved to its isolated DB.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Unable to save brand.');
    } finally {
      setSavingBrand(false);
    }
  };

  const handleVerifyDomain = async () => {
    setVerifyingDns(true);
    try {
      const res = await fetch(`/api/tenants/${encodeURIComponent(tenant.slug)}/domain/verify`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...authHeaders,
          'X-Tenant-Slug': tenant.slug,
        },
        body: JSON.stringify({ customDomain: customDomain.trim() }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || data.detail || 'DNS verification failed.');
      setDnsStatus(data.dnsStatus || 'pending_dns');
      setDnsNote(data.note || '');
      onTenantUpdated?.();
      onNotify('success', data.note || 'DNS verification check completed.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'DNS check failed.');
    } finally {
      setVerifyingDns(false);
    }
  };

  const handleAddTeamMember = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newMemberName.trim() || !newMemberEmail.trim()) return;
    setAddingMember(true);
    try {
      const res = await fetch(`/api/tenants/${encodeURIComponent(tenant.slug)}/users`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...authHeaders,
          'X-Tenant-Slug': tenant.slug,
        },
        body: JSON.stringify({
          fullName: newMemberName.trim(),
          email: newMemberEmail.trim(),
          role: newMemberRole,
          password: newMemberPassword.trim() || undefined,
          preferredLang: uiLang,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || data.detail || 'Failed to add user.');
      setNewMemberName('');
      setNewMemberEmail('');
      setNewMemberPassword('');
      onNotify('success', isAr ? 'تمت إضافة عضو الفريق في قاعدة بيانات الوكالة المعزولة.' : 'Team member created inside isolated agency DB.');
      void loadWizardData();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Unable to add team member.');
    } finally {
      setAddingMember(false);
    }
  };

  const handleDeleteTeamMember = async (userId: string) => {
    try {
      const res = await fetch(`/api/tenants/${encodeURIComponent(tenant.slug)}/users/${encodeURIComponent(userId)}`, {
        method: 'DELETE',
        headers: { ...authHeaders, 'X-Tenant-Slug': tenant.slug },
      });
      if (!res.ok) throw new Error('Unable to remove user.');
      setTeamUsers((prev) => prev.filter((u) => u.id !== userId));
      onNotify('success', isAr ? 'تم حذف المستخدم من المنشأة.' : 'User removed from tenant.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Delete failed.');
    }
  };

  const handleAddCustomer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!custCompany.trim() || !custEmail.trim()) return;
    setAddingCust(true);
    try {
      const res = await fetch(`/api/tenants/${encodeURIComponent(tenant.slug)}/customers`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...authHeaders,
          'X-Tenant-Slug': tenant.slug,
        },
        body: JSON.stringify({
          companyName: custCompany.trim(),
          contactName: custContact.trim() || custCompany.trim(),
          email: custEmail.trim(),
          websiteUrl: custWebsite.trim(),
          industry: custIndustry.trim() || 'Marketing Client',
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || data.detail || 'Failed to add customer.');
      setCustCompany('');
      setCustContact('');
      setCustEmail('');
      setCustWebsite('');
      setCustIndustry('');
      onNotify('success', isAr ? 'تمت إضافة عميل التسويق بنجاح.' : 'Marketing customer added to tenant directory.');
      void loadWizardData();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Unable to add customer.');
    } finally {
      setAddingCust(false);
    }
  };

  const STEPS: Array<{ id: StepNum; icon: typeof Palette; en: string; ar: string }> = [
    { id: 1, icon: Palette, en: '1. Brand Kit', ar: '١. هوية الوكالة' },
    { id: 2, icon: Globe, en: '2. Domain & Slug', ar: '٢. النطاق والمعرّف' },
    { id: 3, icon: Database, en: '3. Database & BYO-DB', ar: '٣. قاعدة البيانات' },
    { id: 4, icon: Users, en: '4. Team & Roles', ar: '٤. الفريق والصلاحيات' },
    { id: 5, icon: UserPlus, en: '5. Customers', ar: '٥. عملاء التسويق' },
    { id: 6, icon: Rocket, en: '6. Launch & Share', ar: '٦. الإطلاق والمشاركة' },
  ];

  return (
    <>
      <div
        className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-4"
        role="dialog"
        aria-modal="true"
      >
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl max-w-4xl w-full max-h-[92vh] overflow-y-auto shadow-2xl">
          {/* Header */}
          <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4 sticky top-0 bg-white/95 dark:bg-slate-900/95 backdrop-blur z-10">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-xl bg-amber-500/15 border border-amber-500/40 flex items-center justify-center text-amber-600 dark:text-amber-400 shrink-0">
                <Sparkles className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <h2 className="text-base font-bold text-slate-900 dark:text-slate-100 truncate">
                  {isAr
                    ? `معالج تهيئة شركة التسويق (6 خطوات) · ${tenant.nameAr}`
                    : `6-Step Marketing Agency Onboarding Wizard · ${tenant.nameEn}`}
                </h2>
                <div className="flex items-center gap-3 mt-1">
                  <div className="w-36 h-1.5 bg-slate-200 dark:bg-slate-800 rounded-full overflow-hidden">
                    <div className="h-full bg-teal-600 transition-all" style={{ width: `${completionPct}%` }} />
                  </div>
                  <span className="text-[11px] font-mono-tabular font-semibold text-teal-700 dark:text-teal-300">
                    {completionPct}% {isAr ? 'مكتمل' : 'Complete'}
                  </span>
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="p-2 text-slate-500 hover:text-slate-900 dark:hover:text-white rounded-lg"
              aria-label="Close wizard"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Step Tabs */}
          <div className="px-6 pt-4 pb-2 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2 text-xs">
            {STEPS.map((s) => {
              const Icon = s.icon;
              const active = step === s.id;
              return (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => setStep(s.id)}
                  className={`flex items-center gap-1.5 px-3 py-2 rounded-xl border font-semibold transition-colors ${
                    active
                      ? 'bg-teal-700 text-white border-teal-700'
                      : 'bg-slate-50 dark:bg-slate-950 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-800 hover:border-teal-600'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">{isAr ? s.ar : s.en}</span>
                </button>
              );
            })}
          </div>

          <div className="p-6 space-y-5">
            {/* STEP 1: AGENCY PROFILE & BRAND KIT */}
            {step === 1 && (
              <form onSubmit={handleSaveBrand} className="space-y-4">
                <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs">
                  <p className="font-bold text-slate-900 dark:text-white">
                    {isAr ? 'لماذا هذه الخطوة مهمة؟' : 'Why this matters'}
                  </p>
                  <p className="text-slate-600 dark:text-slate-400 mt-0.5">
                    {isAr
                      ? 'يُحفظ شعارك وألوانك ونصوصك داخل قاعدة بيانات شركتك المعزولة لتظهر بهويتك البيضاء الكاملة على صفحتك وبوابة عملائك.'
                      : 'Your brand name, colors, and contacts are stored in your isolated DB so your landing page, client portal, and exports are 100% white-labeled.'}
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <div>
                    <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                      {isAr ? 'اسم الوكالة (إنجليزي)' : 'Agency Name (English)'}
                    </label>
                    <input
                      type="text"
                      required
                      value={brandNameEn}
                      onChange={(e) => setBrandNameEn(e.target.value)}
                      className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                      {isAr ? 'اسم الوكالة (عربي)' : 'Agency Name (Arabic)'}
                    </label>
                    <input
                      type="text"
                      value={brandNameAr}
                      onChange={(e) => setBrandNameAr(e.target.value)}
                      className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                      {isAr ? 'الشعار اللفظي (إنجليزي)' : 'Tagline (English)'}
                    </label>
                    <input
                      type="text"
                      value={taglineEn}
                      onChange={(e) => setTaglineEn(e.target.value)}
                      className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                      {isAr ? 'الشعار اللفظي (عربي)' : 'Tagline (Arabic)'}
                    </label>
                    <input
                      type="text"
                      value={taglineAr}
                      onChange={(e) => setTaglineAr(e.target.value)}
                      className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                      {isAr ? 'اللون الأساسي' : 'Primary Brand Color'}
                    </label>
                    <div className="flex items-center gap-2">
                      <input type="color" value={primaryColor} onChange={(e) => setPrimaryColor(e.target.value)} className="h-9 w-12 rounded border border-slate-300" />
                      <input type="text" dir="ltr" value={primaryColor} onChange={(e) => setPrimaryColor(e.target.value)} className="flex-1 px-3 py-2 font-mono-tabular bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg" />
                    </div>
                  </div>
                  <div>
                    <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                      {isAr ? 'اللون الثانوي' : 'Accent Color'}
                    </label>
                    <div className="flex items-center gap-2">
                      <input type="color" value={accentColor} onChange={(e) => setAccentColor(e.target.value)} className="h-9 w-12 rounded border border-slate-300" />
                      <input type="text" dir="ltr" value={accentColor} onChange={(e) => setAccentColor(e.target.value)} className="flex-1 px-3 py-2 font-mono-tabular bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg" />
                    </div>
                  </div>
                  <div>
                    <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                      {isAr ? 'واتساب الوكالة' : 'Agency WhatsApp'}
                    </label>
                    <input type="text" dir="ltr" value={brandWhatsapp} onChange={(e) => setBrandWhatsapp(e.target.value)} placeholder="+967..." className="w-full px-3 py-2 font-mono-tabular bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg" />
                  </div>
                  <div>
                    <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                      {isAr ? 'بريد التواصل' : 'Support / Sales Email'}
                    </label>
                    <input type="email" dir="ltr" value={brandEmail} onChange={(e) => setBrandEmail(e.target.value)} placeholder="hello@agency.com" className="w-full px-3 py-2 font-mono-tabular bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg" />
                  </div>
                </div>

                <div className="flex items-center justify-between pt-2">
                  <button
                    type="submit"
                    disabled={savingBrand}
                    className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-xl disabled:opacity-60"
                  >
                    {savingBrand ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />}
                    <span>{isAr ? 'حفظ هوية الوكالة' : 'Save Standalone Brand'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setStep(2)}
                    className="px-4 py-2 text-xs font-semibold bg-slate-100 dark:bg-slate-800 rounded-xl"
                  >
                    {isAr ? 'التالي: النطاق ←' : 'Next: Domain →'}
                  </button>
                </div>
              </form>
            )}

            {/* STEP 2: DOMAIN & SLUG ROUTING */}
            {step === 2 && (
              <div className="space-y-4 text-xs">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-1">
                    <p className="text-slate-500">{isAr ? 'رابط الصفحة الرئيسية' : 'Canonical Tenant Home'}</p>
                    <p dir="ltr" className="font-mono-tabular font-bold text-teal-700 dark:text-teal-300 break-all">{homeUrl}</p>
                  </div>
                  <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-1">
                    <p className="text-slate-500">{isAr ? 'النطاق الفرعي الجاهز' : 'Subdomain Route'}</p>
                    <p dir="ltr" className="font-mono-tabular font-bold text-slate-900 dark:text-white break-all">{subdomainUrl}</p>
                  </div>
                </div>

                <div className="space-y-2">
                  <label className="block font-semibold text-slate-700 dark:text-slate-300">
                    {isAr ? 'نطاق مخصص اختياري (Custom Domain)' : 'Optional Custom Domain'}
                  </label>
                  <div className="flex flex-wrap gap-2">
                    <input
                      type="text"
                      dir="ltr"
                      value={customDomain}
                      onChange={(e) => setCustomDomain(e.target.value)}
                      placeholder="marketing.your-agency.com"
                      className="flex-1 min-w-[220px] px-3 py-2 font-mono-tabular bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                    />
                    <button
                      type="button"
                      onClick={handleVerifyDomain}
                      disabled={verifyingDns}
                      className="inline-flex items-center gap-1.5 px-4 py-2 font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg disabled:opacity-60"
                    >
                      {verifyingDns ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <ShieldCheck className="w-3.5 h-3.5" />}
                      <span>{isAr ? 'حفظ وفحص DNS' : 'Save & Verify DNS'}</span>
                    </button>
                  </div>
                  <div className="p-3 rounded-xl bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 space-y-1">
                    <p className="font-bold text-amber-900 dark:text-amber-200">
                      {isAr ? 'إعدادات DNS المطلوبة للنطاق المخصص:' : 'DNS Setup Guide (Custom Domain):'}{' '}
                      <span className="ms-1 px-2 py-0.5 rounded bg-white dark:bg-slate-900 font-mono-tabular">
                        {dnsStatus === 'verified' ? 'Verified' : 'Pending DNS'}
                      </span>
                    </p>
                    <p dir="ltr" className="font-mono-tabular text-[11px] text-amber-800 dark:text-amber-300">
                      CNAME {customDomain || 'marketing.your-agency.com'} → marketing-ye.online · TXT _eemp-verify → eemp-tenant={tenant.slug}
                    </p>
                    {dnsNote && <p className="text-[11px] text-slate-600 dark:text-slate-300">{dnsNote}</p>}
                  </div>
                </div>

                <div className="flex justify-between pt-2">
                  <button type="button" onClick={() => setStep(1)} className="px-4 py-2 bg-slate-100 dark:bg-slate-800 rounded-xl font-medium">
                    {isAr ? 'السابق' : 'Back'}
                  </button>
                  <button type="button" onClick={() => setStep(3)} className="px-4 py-2 bg-teal-700 text-white rounded-xl font-semibold">
                    {isAr ? 'التالي: قاعدة البيانات ←' : 'Next: Database →'}
                  </button>
                </div>
              </div>
            )}

            {/* STEP 3: DATABASE & BYO-DB */}
            {step === 3 && (
              <div className="space-y-4 text-xs">
                <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-4">
                  <div className="space-y-1">
                    <p className="font-bold text-sm text-slate-900 dark:text-white flex items-center gap-2">
                      <Database className="w-4 h-4 text-teal-600" />
                      <span>
                        {loadingDb
                          ? isAr ? 'جاري فحص قاعدة البيانات...' : 'Checking isolated database...'
                          : dbStatus?.dbName || `eemp_tenant_${tenant.slug}`}
                      </span>
                    </p>
                    <p className="text-slate-600 dark:text-slate-400">
                      {isAr
                        ? `الوضع: ${dbStatus?.dbMode === 'external' ? 'خادم PostgreSQL خارجي' : 'معزولة مدارة'} · إجمالي الصفوف: ${dbStatus?.totalRows ?? 0}`
                        : `Mode: ${dbStatus?.dbMode === 'external' ? 'External BYO-DB' : 'Managed Isolated PostgreSQL'} · Total rows: ${dbStatus?.totalRows ?? 0}`}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setDbModalOpen(true)}
                    className="inline-flex items-center gap-2 px-4 py-2.5 font-semibold text-stone-950 bg-amber-500 hover:bg-amber-400 rounded-xl"
                  >
                    <Server className="w-4 h-4" />
                    <span>{isAr ? 'النسخ الاحتياطي أو الترحيل لخادمك (BYO-DB)' : 'Backup SQL / Migrate to Your Server (BYO-DB)'}</span>
                  </button>
                </div>

                <div className="flex justify-between pt-2">
                  <button type="button" onClick={() => setStep(2)} className="px-4 py-2 bg-slate-100 dark:bg-slate-800 rounded-xl font-medium">
                    {isAr ? 'السابق' : 'Back'}
                  </button>
                  <button type="button" onClick={() => setStep(4)} className="px-4 py-2 bg-teal-700 text-white rounded-xl font-semibold">
                    {isAr ? 'التالي: الفريق والصلاحيات ←' : 'Next: Team & Roles →'}
                  </button>
                </div>
              </div>
            )}

            {/* STEP 4: TEAM & RBAC */}
            {step === 4 && (
              <div className="space-y-4 text-xs">
                <form onSubmit={handleAddTeamMember} className="grid grid-cols-1 sm:grid-cols-5 gap-2">
                  <input
                    type="text"
                    required
                    value={newMemberName}
                    onChange={(e) => setNewMemberName(e.target.value)}
                    placeholder={isAr ? 'اسم الموظف' : 'Full Name'}
                    className="px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                  />
                  <input
                    type="email"
                    required
                    value={newMemberEmail}
                    onChange={(e) => setNewMemberEmail(e.target.value)}
                    placeholder="team@agency.com"
                    className="px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                  />
                  <select
                    value={newMemberRole}
                    onChange={(e) => setNewMemberRole(e.target.value)}
                    className="px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                  >
                    {TENANT_ROLES.map((r) => (
                      <option key={r.id} value={r.id}>
                        {isAr ? r.ar : r.en}
                      </option>
                    ))}
                  </select>
                  <input
                    type="password"
                    value={newMemberPassword}
                    onChange={(e) => setNewMemberPassword(e.target.value)}
                    placeholder={isAr ? 'كلمة مرور (اختياري)' : 'Password (optional)'}
                    className="px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                  />
                  <button
                    type="submit"
                    disabled={addingMember}
                    className="inline-flex items-center justify-center gap-1.5 px-3 py-2 font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg disabled:opacity-60"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>{isAr ? 'إضافة' : 'Invite'}</span>
                  </button>
                </form>

                <div className="border border-slate-200 dark:border-slate-800 rounded-xl divide-y divide-slate-100 dark:divide-slate-800 max-h-48 overflow-y-auto">
                  {teamUsers.length === 0 ? (
                    <p className="p-4 text-center text-slate-500">
                      {isAr ? 'لا يوجد مستخدمون إضافيون بعد — أضف فريقك أعلاه.' : 'No team users yet — invite your first strategist, designer, or sales rep above.'}
                    </p>
                  ) : (
                    teamUsers.map((u) => (
                      <div key={u.id} className="px-4 py-2.5 flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <p className="font-semibold text-slate-900 dark:text-white truncate">{u.fullName}</p>
                          <p className="text-[11px] text-slate-500 truncate">{u.email} · {u.role || 'client'}</p>
                        </div>
                        <button
                          type="button"
                          onClick={() => void handleDeleteTeamMember(u.id)}
                          className="p-1.5 text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 rounded-lg"
                          title={isAr ? 'حذف' : 'Remove'}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))
                  )}
                </div>

                <div className="flex justify-between pt-2">
                  <button type="button" onClick={() => setStep(3)} className="px-4 py-2 bg-slate-100 dark:bg-slate-800 rounded-xl font-medium">
                    {isAr ? 'السابق' : 'Back'}
                  </button>
                  <button type="button" onClick={() => setStep(5)} className="px-4 py-2 bg-teal-700 text-white rounded-xl font-semibold">
                    {isAr ? 'التالي: عملاء التسويق ←' : 'Next: Customers →'}
                  </button>
                </div>
              </div>
            )}

            {/* STEP 5: MARKETING CUSTOMERS */}
            {step === 5 && (
              <div className="space-y-4 text-xs">
                <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="font-bold text-slate-900 dark:text-white">
                      {isAr ? 'وضع تسجيل عملاء البوابة (/tenants/<slug>/portal)' : 'Client Portal Self-Registration Mode'}
                    </p>
                    <p className="text-[11px] text-slate-500 mt-0.5">
                      {isAr
                        ? 'اختر بين التفعيل الفوري للعملاء الجدد أو انتظار موافقة مدير الوكالة.'
                        : 'Choose whether new marketing customers activate immediately (Open) or require Tenant Admin approval.'}
                    </p>
                  </div>
                  <div className="inline-flex items-center gap-1 p-1 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg">
                    {(['open', 'pending_approval'] as const).map((mode) => (
                      <button
                        key={mode}
                        type="button"
                        disabled={savingOnboardingMode}
                        onClick={async () => {
                          setSavingOnboardingMode(true);
                          try {
                            const res = await fetch(`/api/tenants/${encodeURIComponent(tenant.slug)}/settings`, {
                              method: 'PATCH',
                              headers: {
                                'Content-Type': 'application/json',
                                ...authHeaders,
                                'X-Tenant-Slug': tenant.slug,
                              },
                              body: JSON.stringify({ portalOnboardingMode: mode }),
                            });
                            if (res.ok) {
                              setPortalOnboardingMode(mode);
                              onNotify(
                                'success',
                                isAr
                                  ? `تم تحديث وضع تسجيل بوابة العملاء إلى: ${mode === 'open' ? 'مفتوح (فوري)' : 'بموافقة الإدارة'}.`
                                  : `Portal onboarding mode set to: ${mode === 'open' ? 'Open (Instant)' : 'Pending Admin Approval'}.`
                              );
                            }
                          } finally {
                            setSavingOnboardingMode(false);
                          }
                        }}
                        className={`px-2.5 py-1 rounded-md font-semibold transition-colors ${
                          portalOnboardingMode === mode
                            ? 'bg-teal-700 text-white'
                            : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                        }`}
                      >
                        {mode === 'open'
                          ? isAr
                            ? 'مفتوح (فوري)'
                            : 'Open (Instant)'
                          : isAr
                          ? 'بموافقة المدير'
                          : 'Pending Approval'}
                      </button>
                    ))}
                  </div>
                </div>
                <form onSubmit={handleAddCustomer} className="grid grid-cols-1 sm:grid-cols-5 gap-2">
                  <input type="text" required value={custCompany} onChange={(e) => setCustCompany(e.target.value)} placeholder={isAr ? 'اسم شركة العميل *' : 'Customer Company *'} className="px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg" />
                  <input type="text" value={custContact} onChange={(e) => setCustContact(e.target.value)} placeholder={isAr ? 'اسم المسؤول' : 'Contact Name'} className="px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg" />
                  <input type="email" required value={custEmail} onChange={(e) => setCustEmail(e.target.value)} placeholder="client@company.com" className="px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg" />
                  <input type="url" dir="ltr" value={custWebsite} onChange={(e) => setCustWebsite(e.target.value)} placeholder="https://client.com" className="px-3 py-2 font-mono-tabular bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg" />
                  <button type="submit" disabled={addingCust} className="inline-flex items-center justify-center gap-1.5 px-3 py-2 font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg disabled:opacity-60">
                    <Plus className="w-3.5 h-3.5" />
                    <span>{isAr ? 'إضافة عميل' : 'Add Client'}</span>
                  </button>
                </form>

                <div className="border border-slate-200 dark:border-slate-800 rounded-xl divide-y divide-slate-100 dark:divide-slate-800 max-h-52 overflow-y-auto">
                  {customers.length === 0 ? (
                    <p className="p-4 text-center text-slate-500">
                      {isAr ? 'لا يوجد عملاء تسويق بعد — أضف أول عميل أعلاه أو شارك رابط بوابة العملاء.' : 'No marketing customers yet — add your first client above or share your portal link.'}
                    </p>
                  ) : (
                    customers.map((c) => (
                      <div key={c.customerId} className="px-4 py-2.5 flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <p className="font-semibold text-slate-900 dark:text-white truncate">{c.companyName}</p>
                          <p className="text-[11px] text-slate-500 truncate">{c.email} · {c.websiteUrl || c.industry}</p>
                        </div>
                        <span dir="ltr" className="font-mono-tabular text-[10px] px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 shrink-0">
                          {c.customerId}
                        </span>
                      </div>
                    ))
                  )}
                </div>

                <div className="flex justify-between pt-2">
                  <button type="button" onClick={() => setStep(4)} className="px-4 py-2 bg-slate-100 dark:bg-slate-800 rounded-xl font-medium">
                    {isAr ? 'السابق' : 'Back'}
                  </button>
                  <button type="button" onClick={() => setStep(6)} className="px-4 py-2 bg-teal-700 text-white rounded-xl font-semibold">
                    {isAr ? 'التالي: الإطلاق والمشاركة ←' : 'Next: Launch & Share →'}
                  </button>
                </div>
              </div>
            )}

            {/* STEP 6: LAUNCH FIRST CAMPAIGN & SHARE PORTAL */}
            {step === 6 && (
              <div className="space-y-4 text-xs">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2">
                    <p className="font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                      <Building2 className="w-4 h-4 text-amber-500" />
                      <span>{isAr ? 'رابط الصفحة الرئيسية وطلب العروض' : 'Shareable Agency Home & Offer Page'}</span>
                    </p>
                    <p dir="ltr" className="font-mono-tabular text-teal-700 dark:text-teal-300 break-all">{homeUrl}</p>
                    <button
                      type="button"
                      onClick={() => copyText('home', homeUrl)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg font-semibold"
                    >
                      {copiedKey === 'home' ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                      <span>{copiedKey === 'home' ? (isAr ? 'تم النسخ' : 'Copied') : isAr ? 'نسخ الرابط' : 'Copy Link'}</span>
                    </button>
                  </div>

                  <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2">
                    <p className="font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                      <Users className="w-4 h-4 text-teal-600" />
                      <span>{isAr ? 'رابط بوابة العملاء المعزولة' : 'Isolated Marketing Customer Portal'}</span>
                    </p>
                    <p dir="ltr" className="font-mono-tabular text-teal-700 dark:text-teal-300 break-all">{portalUrl}</p>
                    <button
                      type="button"
                      onClick={() => copyText('portal', portalUrl)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg font-semibold"
                    >
                      {copiedKey === 'portal' ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                      <span>{copiedKey === 'portal' ? (isAr ? 'تم النسخ' : 'Copied') : isAr ? 'نسخ الرابط' : 'Copy Portal Link'}</span>
                    </button>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onNavigateView('studio');
                    }}
                    className="px-4 py-2.5 font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-xl"
                  >
                    {isAr ? 'إنشاء أول خطة تسويقية' : 'Generate First Marketing Plan'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onNavigateView('graphics');
                    }}
                    className="px-4 py-2.5 font-semibold bg-slate-100 dark:bg-slate-800 rounded-xl"
                  >
                    {isAr ? 'مولد الجرافيك' : 'Open Graphic Studio'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onNavigateView('portal');
                    }}
                    className="px-4 py-2.5 font-semibold bg-amber-500 text-stone-950 hover:bg-amber-400 rounded-xl"
                  >
                    {isAr ? 'فتح إدارة العملاء والعروض' : 'Open Client Management'}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      <TenantDatabaseManagerModal
        isOpen={dbModalOpen}
        tenantSlug={tenant.slug}
        tenantName={isAr ? tenant.nameAr : tenant.nameEn}
        authHeaders={authHeaders}
        uiLang={uiLang}
        onClose={() => setDbModalOpen(false)}
        onNotify={onNotify}
        onStatusChanged={() => {
          void loadWizardData();
          onTenantUpdated?.();
        }}
      />
    </>
  );
};
